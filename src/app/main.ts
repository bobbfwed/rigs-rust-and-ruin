// App entry point: builds the real dependencies (transports, storage, clipboard, downloads, the page
// address), creates the controller, mounts the views, and sets up the install shell (service worker,
// "Update ready" notice, install hint).

import './style.css';
import '../ui/app.css';
import type { Transport } from '../net/conn';
import { localTransport } from '../net/local';
import { createMemoryHub } from '../net/memory';
import { peerTransport } from '../net/peer';
import { keepRelayChecked } from '../net/relayCheck';
import { accountsPossible, loadAccounts } from '../account/load';
import { ACCOUNT_CONFIG, accountPlace } from '../account/config';
import { CAMPAIGN_KEY, DESIGNS_KEY } from '../campaign';
import { gameRules } from '../session/gameRules';
import type { KeyStore } from '../session/store';
import { letGo, plainOf, playAs } from '../profiles/keys';
import { PROFILES_KEY, Profiles } from '../profiles/profiles';
import { localStorageStore, sessionStorageStore, slotStore } from '../session/store';
import { artSeen } from '../ui/backdrop';
import { mountApp } from '../ui/mount';
import { daysRequest } from '../stats';
import { plainError } from '../stats/device';
import { parcelFields } from '../stats/reports';
import type { Base } from '../stats/slots';
import { putSomewhere } from '../stats/slots';
import { ErrorLog, askDevice, cameFrom } from './deviceFacts';
import { myTurn, startVisit } from './visitPage';
import type { AppDeps } from './controller';
import type { AccountDeps } from './account';
import type { TransportKind } from './controller';
import { AppController, TOKEN_KEY } from './controller';
import { BackKey } from './backKey';
import { FullScreen } from './fullScreen';
import { installAdvice } from './install';
import { registerServiceWorker, watchInstall } from './pwa';
import type { WakeSentinel } from './wakeLock';
import { ScreenKeeper } from './wakeLock';

/** Who plays here (src/profiles). Known before anything else is read from the device. Not with a player in every tab. */
const profiles = new URLSearchParams(window.location.search).get('t') === 'local' ? null : new Profiles({ device: slotStore(''), of: slotStore });
if (profiles) playAs(profiles.slot);
const whose = profiles?.mine.born;

const params = new URLSearchParams(window.location.search);
/** With ?debug&ahead=off the own rig waits for the host like everything else, to compare the two (tools/ahead.mjs). */
const rules = { ...gameRules };
if (params.has('debug') && params.get('ahead') === 'off') delete rules.ahead;

function transport(kind: TransportKind): Transport {
  if (kind === 'solo') return createMemoryHub().transport();
  if (kind === 'local') return localTransport();
  return peerTransport(kind === 'public' ? { publicRooms: true } : {});
}

/** How far the clock of this device is off, by the server that this page came from. Asked once, and only for the list of public rooms. */
let clockOff: number | null = null;
async function serverNow(): Promise<number> {
  if (clockOff === null) {
    try {
      const said = Date.parse((await fetch(window.location.pathname, { method: 'HEAD', cache: 'no-store' })).headers.get('date') ?? '');
      if (Number.isFinite(said)) clockOff = said - Date.now();
    } catch { /* not to be had: the device's own clock */ }
  }
  return Date.now() + (clockOff ?? 0);
}

/**
 * Name and device token. With the same-browser transport (`?t=local`, for testing) every tab is a
 * different player, so both are kept per tab.
 */
function identityStore(): KeyStore {
  const shared = localStorageStore();
  if (params.get('t') !== 'local') return shared;
  const tab = sessionStorageStore();
  return {
    get: (k): string | null => tab.get(k) ?? (k === TOKEN_KEY ? null : shared.get(k)),
    set: (k, v): boolean => tab.set(k, v),
    remove: (k): void => tab.remove(k),
  };
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Running as the installed app. */
const standalone = (): boolean => window.matchMedia?.('(display-mode: standalone)').matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;

// ── Full screen: only for fingers, and only in a browser's tab ──
const page = document.documentElement;
const orientation = window.screen.orientation as (ScreenOrientation & { lock?: (to: string) => Promise<void> }) | undefined;
// (Asked once, now: later "display-mode: fullscreen" is also true because the page itself fills the screen.)
const mayFill = document.fullscreenEnabled === true && typeof page.requestFullscreen === 'function'
  && window.matchMedia('(pointer: coarse)').matches && !standalone() && !window.matchMedia('(display-mode: fullscreen)').matches;
const fullScreen = new FullScreen({
  ...(mayFill ? { request: (): Promise<void> => page.requestFullscreen({ navigationUI: 'hide' }) } : {}),
  ...(document.fullscreenEnabled === true && typeof page.requestFullscreen === 'function' ? { turn: (): Promise<void> => page.requestFullscreen({ navigationUI: 'hide' }) } : {}),
  exit: (): Promise<void> => document.exitFullscreen(),
  ...(typeof orientation?.lock === 'function' ? { lock: (): Promise<void> => orientation.lock!('landscape') } : {}),
  active: (): boolean => !!document.fullscreenElement,
  visible: (): boolean => document.visibilityState === 'visible',
  now: (): number => performance.now(),
  store: localStorageStore(),
});
document.addEventListener('fullscreenchange', () => fullScreen.changed());
if (standalone()) {
  fullScreen.keepTurned();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fullScreen.keepTurned(); });
}

/** The player's account. Not with a player in every tab: they would all be the same person there. */
function account(): { account?: AccountDeps } {
  if (!accountsPossible() || params.get('t') === 'local') return {};
  // (Missing in old browsers, and on a page without https.)
  const locks = navigator.locks as LockManager | undefined;
  return {
    account: {
      load: () => loadAccounts(),
      online: () => navigator.onLine !== false,
      ...(locks ? { lock: <T>(run: () => Promise<T>): Promise<T> => locks.request('rrr-account', () => run()) as Promise<T> } : {}),
    },
  };
}

// The last mistakes of the program: for the record of a visit and for reports of problems.
const errors = new ErrorLog(plainError);
window.addEventListener('error', (e) => errors.add(e.error ?? e.message, `@${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => errors.add(e.reason));

/**
 * What is sent to the maker of the game (docs/statistics.md). Only from the published page: not from one under development, in a check, or in a copy
 * that somebody runs elsewhere.
 */
const published = !!ACCOUNT_CONFIG && import.meta.env.PROD && window.location.hostname === 'bobbfwed.github.io' && !params.has('debug') && params.get('t') !== 'local' && !navigator.webdriver;
/** Whoever tells every page to keep to itself is not counted. */
const keepsToItself = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

/** The sums of a day, visits, and reports of problems. While developing they go to the stand-in on this computer, if the address asks for it (?account=emulator), and else nowhere. */
function toMaker(): Pick<AppDeps, 'days' | 'visit' | 'report'> {
  const place = accountPlace(), stand = place?.emulators;
  if (!place || (!stand && !published)) return {};
  const base: Base = { project: place.config.projectId, key: place.config.apiKey, ...(stand ? { host: `http://${stand.host}:${stand.firestore}` } : {}) };
  // (`last`: goes out even if the page is closed right now. Browsers allow that only for little.)
  const post = (last: boolean) => async (url: string, body: string): Promise<number> =>
    (await fetch(url, { method: 'POST', body, keepalive: last, credentials: 'omit', referrerPolicy: 'strict-origin' })).status;
  const device = askDevice(standalone, () => artSeen.now);
  return {
    ...(keepsToItself ? {} : { days: {
      phone: window.matchMedia('(pointer: coarse)').matches,
      send: async (add): Promise<'ok' | 'refused'> => {
        const { url, body } = daysRequest(base.project, base.key, add, base.host), status = await post(true)(url, body);
        if (status >= 500) throw new Error(`days: ${status}`);
        return status < 300 ? 'ok' : 'refused';
      },
    }, visit: {
      device, turn: myTurn, from: cameFrom(window.location.search, document.referrer, window.location.href),
      send: ({ day, data }) => putSomewhere(base, 'visits', day, { v: 1, data }, post(true)),
    } }),
    report: {
      device, errors: () => errors.last,
      send: p => putSomewhere(base, 'reports', new Date().toISOString().slice(0, 10), parcelFields(p), post(false)),
    },
  };
}

const ctrl = new AppController({
  ...account(),
  ...toMaker(),
  transport,
  serverNow,
  identity: identityStore(),
  ...(profiles ? { profiles } : {}),
  reload: (): void => window.location.reload(),
  // (Two tabs with a player each, for testing, have a campaign each.)
  ...(params.get('t') === 'local' ? {} : { progress: localStorageStore() }),
  rules,
  appVersion: __APP_VERSION__,
  location: { search: window.location.search, base: window.location.origin + window.location.pathname },
  download,
  isOffline: (): boolean => navigator.onLine === false,
  fullScreen,
  ...(navigator.clipboard ? { clipboard: (text: string): Promise<void> => navigator.clipboard.writeText(text) } : {}),
});
// For scripted browser checks: the live controller.
if (import.meta.env.DEV || params.has('debug')) (window as unknown as { __app: AppController }).__app = ctrl;

const root = document.getElementById('app');
if (root) mountApp(root, ctrl, __APP_VERSION__);
errors.heard = (text): void => ctrl.visit?.error(text);
startVisit(ctrl);
void ctrl.playFromAddress();
// Another tab has written down something of the campaign.
window.addEventListener('storage', (e) => {
  // (There, the player of this page was deleted or has got another place.)
  if (profiles && (e.key === null || e.key === PROFILES_KEY) && !profiles.all.some(p => p.slot === profiles.slot && p.born === whose)) { letGo(); window.location.reload(); return; }
  const key = e.key === null ? null : plainOf(profiles?.slot ?? '', e.key);
  if (e.key !== null && key === null) return; // (of another player)
  if (key === null || key === CAMPAIGN_KEY || key === DESIGNS_KEY) ctrl.campaign.refresh();
  ctrl.settings.refresh();
  ctrl.stats.book.refresh();
  ctrl.accounts?.storage(key);
});
// A device that belongs to an account syncs once the page can be seen.
if (ctrl.accounts) requestAnimationFrame(() => setTimeout(() => ctrl.accounts?.loadIfOurs(), 0));
keepRelayChecked(); // quietly, so that hosting or joining later need not wait for it

// The Back of a phone does not throw anybody out of a match.
const backKey = new BackKey({
  push: (): void => { window.history.pushState(null, ''); },
  holds: (): boolean => ctrl.room !== null || ctrl.screen === 'campaign' || ctrl.screen === 'public' || ctrl.state.menu !== 'main' || ctrl.state.accountOpen || ctrl.state.profilesOpen || ctrl.state.settingsOpen || ctrl.state.reportOpen,
  up: (): boolean => ctrl.goBack(),
  tell: (): void => ctrl.notify('Still here. To leave, use Leave in the menu.'),
});
ctrl.subscribe(() => backKey.look());
window.addEventListener('popstate', () => backKey.back());

// A host tells the players its page is hidden (they wait longer for it before anyone takes over); a
// player's page shown again checks that its link still answers.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') fullScreen.hidden();
  ctrl.pageVisibility(document.visibilityState === 'hidden');
});
// The page is being closed, or a phone puts it to sleep (the browser says the same for both): a host says
// goodbye, and the others take over within seconds unless it is back before that. This listener comes
// before the one of the same-browser link (net/local.ts), which closes its links on the same event.
window.addEventListener('pagehide', () => ctrl.pageLeaving(true));
window.addEventListener('pageshow', () => {
  ctrl.pageLeaving(false);
  ctrl.pageVisibility(document.visibilityState === 'hidden');
});
// A network risk: back online, or another kind of network (where the browser tells). A host checks that
// it still holds its room code. (Phones report 'change' for every new speed estimate; those do not count.)
window.addEventListener('online', () => ctrl.networkChanged());
const connection = (navigator as Navigator & { connection?: EventTarget & { type?: string; effectiveType?: string } }).connection;
const kindOfNetwork = (): string => `${connection?.type ?? ''}/${connection?.effectiveType ?? ''}`;
let networkKind = kindOfNetwork();
connection?.addEventListener?.('change', () => {
  if (kindOfNetwork() === networkKind) return;
  networkKind = kindOfNetwork();
  ctrl.networkChanged();
});

// ── Installing: the browser's install button, or a "how to install" note, or nothing when installed ──
const install = { prompt: null as (() => void) | null, installed: false };
const showInstall = (): void => {
  const advice = installAdvice({
    standalone: standalone(), promptAvailable: install.prompt !== null, installed: install.installed,
    userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints ?? 0,
  });
  ctrl.setInstaller(advice?.kind === 'button' ? install.prompt : null);
  ctrl.setInstallNote(advice?.kind === 'note' ? advice.text : null);
};
watchInstall((fn) => {
  install.prompt = fn;
  if (fn === null) install.installed = true; // appinstalled
  showInstall();
});
showInstall();

// ── Keep the screen on during a match ──
const wakeLock = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeSentinel> } }).wakeLock;
const keeper = new ScreenKeeper({
  ...(wakeLock ? { request: (): Promise<WakeSentinel> => wakeLock.request('screen') } : {}),
  visible: (): boolean => document.visibilityState === 'visible',
});
ctrl.subscribe(() => keeper.setWanted(ctrl.wantsScreenOn));
document.addEventListener('visibilitychange', () => keeper.onVisibility());

if (import.meta.env.PROD) {
  window.addEventListener('load', () => {
    registerServiceWorker(() => ctrl.idle).catch((err: unknown) => {
      // eslint-disable-next-line no-console
      console.warn('Service worker registration failed', err);
    });
  });
}
