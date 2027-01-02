// The app controller: every decision the app shell makes, with no DOM access, so it runs in Vitest. It
// knows the current screen, who this device is (name and device token), the room it is in (through
// OnlineRoom), and how to word every failure. Views read `state`, call methods, and re-render on
// `subscribe`.
//
// Everything external is injected: transports, storage, clipboard, downloads, the page address, the
// clock and the rules.

import type { JoinErrorKind, Transport } from '../net/conn';
import { JoinError } from '../net/conn';
import { CODE_LETTERS, codeFromLocation, inviteLink, normalizeCode, openCodeFromLocation, openLink } from '../net/roomCode';
import type { OnlineOptions, OnlineStatus } from '../online/onlineRoom';
import { HOST_DEVICE_TEXT, OnlineRoom, REMOVED_PUBLIC_TEXT, REPLACED_TEXT, nameTakenText } from '../online/onlineRoom';
import type { BotLevel } from '../session/botLevels';
import { DEFAULT_BOT_LEVEL } from '../session/botLevels';
import type { ActResult, ChatRefusal, ChatSend } from '../session/clientSession';
import { LOBBY_HOLD_MS } from '../session/hostSession';
import type { SayId } from '../session/phrases';
import type { ChatEntry, Room, RoomSettings, SeatColor, Team } from '../session/room';
import { NAME_MAX, botRoleOf, cleanName, inMatch, sameName, seatBotLevel } from '../session/room';
import type { GameRules } from '../session/rules';
import type { Scheduler } from '../session/scheduler';
import { realScheduler } from '../session/scheduler';
import { chooseSuccessor } from '../session/seating';
import { onTheWay } from '../session/shownRoom';
import type { KeyStore } from '../session/store';
import { releaseOf, sameRelease, versionDisplay, versionMismatchText } from '../session/versionText';
import type { BuildOp, LiveAct, Plan } from '../sim/types';
import { Campaign, sectionIndex } from '../campaign';
import { PARTS, SettingsBook } from '../settings';
import { DaysCounter, StatsBook, StatsDesk, VisitCounter } from '../stats';
import type { VisitDeps } from '../stats';
import type { DaysDeps } from '../stats/days';
import { MISSIONS } from '../sim/missions/index';
import type { Done } from '../account/sync';
import type { Slot } from '../profiles/keys';
import type { Profiles } from '../profiles/profiles';
import type { AccountDeps } from './account';
import { Accounts } from './account';
import type { FullScreen } from './fullScreen';
import type { Tried } from './missionDesk';
import { MissionDesk } from './missionDesk';
import type { ReportDeps } from './reportDesk';
import { ReportDesk } from './reportDesk';
import { VisitWatch } from './visitWatch';
import type { Found } from './publicList';
import { Listing, RoomFinder, entryOf, stirOf } from './publicList';
import type { SoloSummary } from './soloSave';
import { SoloSave } from './soloSave';

/** The pages of the start menu. */
export type MenuPage = 'main' | 'single' | 'multi';
export type Screen = 'menu' | 'campaign' | 'public' | 'lobby' | 'game';
/** 'public': the internet, but only by way of the one relay (net/peer.ts). */
export type TransportKind = 'internet' | 'public' | 'local' | 'solo';

/** A bet, and the match it is for. */
interface OwnBet { code: string; seed: number; on: number }

export interface AppLocation {
  /** `location.search`, e.g. "?join=ABCDE&t=local". */
  search: string;
  /** The page address without query or fragment, used to build invite links. */
  base: string;
}

export interface AppDeps {
  /** A transport of the given kind. 'solo' must need no network (an in-memory hub). */
  transport(kind: TransportKind): Transport;
  /** Where this device keeps its name and device token. */
  identity: KeyStore;
  /** Where it keeps the campaign (left out: in the same place), and the ids of all missions in order (left out: those of the game). */
  progress?: KeyStore;
  missions?: readonly string[];
  rules: GameRules;
  location: AppLocation;
  appVersion: string;
  /** Write text to the clipboard; reject when not allowed. Absent: the link is shown instead. */
  clipboard?: (text: string) => Promise<void>;
  /** Hand the browser a file to save. */
  download?: (name: string, text: string) => void;
  scheduler?: Scheduler;
  /** 32 hexadecimal characters; defaults to the platform's cryptographic random source. */
  randomToken?: () => string;
  /** Overrides for every OnlineRoom (tests shorten retries and timeouts). */
  online?: Partial<OnlineOptions>;
  /** True when the device knows it has no connection (navigator.onLine === false). */
  isOffline?: () => boolean;
  /** Full screen on phones (fullScreen.ts). */
  fullScreen?: FullScreen;
  /** How the sums of a day get to the maker of the game (src/stats/days.ts). Left out: nothing is counted for that. */
  days?: Pick<DaysDeps, 'send' | 'phone'>;
  /** The same for the record of a visit (src/stats/visit.ts), and for reports of problems (reportDesk.ts). Left out: there are none. */
  visit?: Pick<VisitDeps, 'send' | 'device' | 'from' | 'turn'>;
  report?: ReportDeps;
  /** The players who share this device (src/profiles). Left out: there is one, and nothing of it is to be seen. */
  profiles?: Profiles;
  /** Loads the page anew, for another player. */
  reload?: () => void;
  /** The player's account (account.ts). Left out: there are none, and nothing of them is to be seen. */
  account?: AccountDeps;
  /** The time a server has, for the list of public rooms: the clock of a device may be wrong. Left out: that of the scheduler. */
  serverNow?: () => Promise<number>;
}

export interface LinkBox { title: string; text: string; hint: string }

export interface AppState {
  name: string;
  /** A room code to show in the join boxes (from `?join=` or typed). */
  joinCode: string;
  /** Which menu field to focus first (from `?join=`). */
  focus: 'join' | null;
  transportKind: 'internet' | 'local';
  busy: string | null;
  error: string | null;
  /** The error is that the host runs another version: the menu offers to refresh the page. */
  errorReload: boolean;
  notice: string | null;
  linkBox: LinkBox | null;
  online: OnlineRoom | null;
  /**
   * The room's connection status (null with no room). Kept in the state so that a change of it is a
   * change of the state: views redraw on that even when the room itself did not change.
   */
  connection: OnlineStatus | null;
  solo: boolean;
  /** The list of missions is open; without a room it is the screen. */
  list: boolean;
  /** ... and of it the missions of this section (its place, from 0); null: the sections themselves. */
  section: number | null;
  /** The public rooms are open; without a room they are the screen. With `invite` it is one room, from a link: nothing is asked of the list then. */
  publicOpen: boolean;
  invite: string | null;
  /** The relay for public rooms did not answer: the page offers a room with a code. */
  relayDown: boolean;
  installAvailable: boolean;
  /** How to install on this browser when it offers no install button, or null. */
  installNote: string | null;
  /** The panel of the account is open. */
  accountOpen: boolean;
  /** ... and that of the profiles. */
  profilesOpen: boolean;
  /** Which page of the start menu is shown. */
  menu: MenuPage;
  /** The settings are open, over whatever screen there is. */
  settingsOpen: boolean;
  /** The form for reporting a problem is open, over whatever screen there is. */
  reportOpen: boolean;
}

export interface Banner {
  kind: 'sending' | 'reconnecting' | 'taking-over' | 'lost' | 'closed';
  text: string;
  actions: ('host-copy' | 'menu' | 'reload' | 'rejoin' | 'play-here')[];
}

export const NAME_KEY = 'rrr.name';
export const TOKEN_KEY = 'rrr.token';
const NOTICE_MS = 5000;
/** After the last key in the name field the others hear of the new name. */
const NAME_SEND_MS = 700;

// ── Words ────────────────────────────────────────────────────────────────────────

export function joinErrorMessage(kind: JoinErrorKind, code: string | null, detail?: string): string {
  switch (kind) {
    case 'no-room':
      return code ? `There is no room with the code ${code}. Check the code, or ask the host whether the room is still open.`
        : 'There is no room with that code.';
    case 'broker-unreachable':
      return 'Could not reach the matchmaking service. Check your internet connection and try again.';
    case 'no-route':
      return 'Found the room, but could not connect to the host. A router, firewall, or VPN is usually in the way. '
        + 'Try a different network (a phone on mobile data, for example), or open the network check page.';
    case 'no-relay':
      return NO_RELAY_TEXT;
    case 'timeout':
      return 'The connection timed out. Try again; if it keeps happening, open the network check page.';
    case 'code-taken':
      return 'That room code is already in use. Try again for a new code.';
    case 'version':
      return detail || 'The host runs another version of the game. Everyone refresh the page, then join again.';
    case 'other':
      return detail || 'Could not connect.';
  }
}

/** Never a direct connection instead: strangers would learn each other's internet address. */
export const NO_RELAY_TEXT = 'The relay that public rooms run over does not answer at the moment. Try again later, or play with friends in a room with a code.';

/** The list, or an invite link, was older than the room lived. */
export const ROOM_GONE_TEXT = 'This room is no longer there. Pick another one, or open one yourself.';

/** Plain words for any failure while hosting or joining. */
export function connectErrorMessage(e: unknown, code: string | null): string {
  if (e instanceof JoinError) return joinErrorMessage(e.kind, code, e.message);
  if (e instanceof Error && e.message) return e.message;
  return 'Something went wrong while connecting.';
}

const CLOSED_TEXT: Record<string, string> = {
  full: 'The room is full.',
  ended: 'The host ended the room.',
  replaced: REPLACED_TEXT,
  invalid: 'The host did not accept this player name or device.',
  'host-device': HOST_DEVICE_TEXT,
};

/** Said on the host's device when someone was turned away for running another version of the game. */
export function refusedVersionText(name: string, theirs: string | null, mine: string): string {
  if (theirs && sameRelease(theirs, mine)) {
    return `${name} could not join: their copy of ${versionDisplay(mine).text} differs from yours. Everyone refresh the page, then join again.`;
  }
  const v = theirs ? `version ${versionDisplay(theirs).text}` : 'an older version';
  return `${name} could not join: their game is ${v} and yours is ${versionDisplay(mine).text}. Everyone refresh the page, then join again.`;
}

/** Said once to a page that came back to the lobby after its seat's hold ran out (a newcomer again). */
export const REJOINED_FRESH_TEXT = `You were away for more than ${Math.round(LOBBY_HOLD_MS / 1000)} seconds, so you joined again. Press Ready when you are set.`;
/** While this page joins again by itself because its link stopped answering. */
export const NOT_CONNECTED_TEXT = 'Not connected. Joining again…';
/** While a request has waited a second or more for the host's answer. */
export const SENDING_TEXT = 'Sending…';
/** While players wait for a host whose page is hidden (its phone locked or switched apps). */
export const HOST_HIDDEN_TEXT = 'Lost the connection to the host, whose screen is off or in another app. Waiting for the host to come back…';
/** On a host that cannot show it still holds the room (wakeHold.ts). */
export const HOST_OFFLINE_TEXT = 'Not connected. The match waits until the connection is back.';
export const FIXED_TEXT = 'This battle ended differently on your device. The host\'s result counts.';

/** Said to a player the host removed (it is not a ban). */
export function kickedText(room: Room | null): string {
  const again = `You can join again with the room code${room?.code ? ` ${room.code}` : ''}.`;
  return inMatch(room) ? `The host removed you from this match; a bot plays your seat. ${again}` : `The host removed you from this room. ${again}`;
}

/** The connection banner for a room, or null while all is well. */
export function connectionBanner(online: OnlineRoom, appVersion = 'dev'): Banner | null {
  const room = online.client.room;
  switch (online.status) {
    case 'online':
      if (online.waitingForConnection) return { kind: 'reconnecting', text: HOST_OFFLINE_TEXT, actions: [] };
      return online.client.sending ? { kind: 'sending', text: SENDING_TEXT, actions: [] } : null;
    case 'reconnecting': {
      if (online.quiet) return { kind: 'reconnecting', text: NOT_CONNECTED_TEXT, actions: [] };
      if (online.client.hostHidden && online.client.hostLeavingAt === null) return { kind: 'reconnecting', text: HOST_HIDDEN_TEXT, actions: [] };
      const next = room ? chooseSuccessor(room) : null;
      const name = next !== null ? room?.seats[next]?.name : undefined;
      const who = next !== null && next === online.client.seat ? 'you will take over as host' : name ? `${name} will take over` : 'another player will take over';
      return { kind: 'reconnecting', text: `Lost the connection to the host. Reconnecting… If the host has left, ${who}.`, actions: [] };
    }
    case 'taking-over':
      return { kind: 'taking-over', text: 'The host left. You are taking over as host…', actions: [] };
    case 'lost':
      return {
        kind: 'lost',
        text: 'Could not reach anyone hosting this room. This device still holds it as it was; you can host it from this copy.',
        actions: room && online.client.seat !== null ? ['host-copy', 'menu'] : ['menu'],
      };
    case 'closed': {
      const why = online.closedWhy;
      const mine = online.client.seat !== null ? room?.seats[online.client.seat]?.name ?? null : null;
      const text = why === 'kicked' ? (room?.public ? REMOVED_PUBLIC_TEXT : kickedText(room))
        : why === 'version' ? versionMismatchText(online.client.hostApp, appVersion)
          : why === 'name-taken' ? nameTakenText(mine)
            : (why && CLOSED_TEXT[why]) || 'The room closed.';
      return {
        kind: 'closed', text,
        actions: why === 'version' ? ['reload', 'menu'] : why === 'kicked' && !room?.public ? ['rejoin', 'menu']
          : why === 'replaced' || why === 'name-taken' ? ['play-here', 'menu'] : ['menu'],
      };
    }
  }
}

/** Five code letters from whatever was typed or pasted (an invite link gives its code). */
export function cleanCodeInput(text: string): string {
  const full = normalizeCode(text);
  if (full) return full;
  let out = '';
  for (const ch of text.toUpperCase()) {
    if (CODE_LETTERS.includes(ch)) out += ch;
    if (out.length === 5) break;
  }
  return out;
}

/** The page's own address: origin and path only (no query such as ?debug, no fragment). */
export function pageAddress(base: string): string {
  try {
    const url = new URL(base);
    return url.origin + url.pathname;
  } catch {
    return base.replace(/[?#].*$/, '');
  }
}

/**
 * An invite link: the page plus ?join=CODE. A room on the same-browser transport (tabs of one
 * browser, for testing) keeps t=local, since its invite only works that way.
 */
export function inviteUrl(base: string, code: string, sameBrowser: boolean): string {
  const link = inviteLink(pageAddress(base), code);
  return sameBrowser ? `${link}&t=local` : link;
}

export function makeDeviceToken(): string {
  const a = new Uint8Array(16);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}

// ── Controller ─────────────────────────────────────────────────────────────────────

export class AppController {
  state: AppState;
  readonly token: string;

  private readonly deps: AppDeps;
  private readonly sched: Scheduler;
  private readonly listeners = new Set<() => void>();
  private offRoom: (() => void)[] = [];
  private readonly chatRefusedListeners = new Set<(r: ChatRefusal) => void>();
  private noticeTimer: unknown = null;
  private installer: (() => void) | null = null;
  /** The newest log line this page has shown (or found when it joined): newer ones become notices. */
  private lastLog = 0;
  private lastFixed: string | null = null;
  /** The page is hidden now (another app or tab, the screen off). */
  private hidden = false;
  /** The solo match kept on this device (soloSave.ts). */
  private readonly soloSave: SoloSave;
  /** The campaign on this device, and the mission being played. */
  readonly campaign: Campaign;
  private readonly desk: MissionDesk;
  /** Volumes, keys, buttons (src/settings). */
  readonly settings: SettingsBook;
  /** What the player has done so far, and the count of the match that runs (src/stats). */
  readonly stats: StatsDesk;
  /** What this device adds to the sums of the day, or null where nobody counts. */
  readonly days: DaysCounter | null;
  /** The record of this visit, or null where nobody counts; and the reports of problems, or null where they lead nowhere. */
  readonly visit: VisitCounter | null;
  readonly reports: ReportDesk | null;
  /** Why a room could not be reached the last time. */
  lastFailure: JoinErrorKind | null = null;
  /** The player's account, or null where there are none. */
  readonly accounts: Accounts | null;
  /** The name the room was last told, and the wait for the end of typing. */
  private sentName: string | null = null;
  private nameTimer: unknown = null;
  /** The list of public rooms, and the own room in it. Null where there are no accounts: it is kept in the same place. */
  private readonly finder: RoomFinder | null;
  private readonly lister: Listing | null;
  /** The browser said that this page is going away. */
  private gone = false;
  /** The question about somebody else's saves was put once already. */
  private foreignAsked = false;

  constructor(deps: AppDeps) {
    this.deps = deps;
    this.soloSave = new SoloSave(deps.identity, deps.rules, deps.appVersion);
    this.sched = deps.scheduler ?? realScheduler;
    const store = deps.progress ?? deps.identity;
    this.campaign = new Campaign(store, deps.missions ?? MISSIONS.map(m => m.id));
    this.campaign.subscribe(() => this.emit());
    this.desk = new MissionDesk(this.campaign, store);
    this.settings = new SettingsBook(store);
    this.settings.subscribe(() => this.emit());
    // (A mission that is not open yet, played by its address, brings no cogs: then all of them count as there.)
    this.stats = new StatsDesk(new StatsBook(store), id => (this.desk.book === this.campaign ? this.campaign.mission(id).cogs : 15));
    this.stats.book.subscribe(() => this.emit());
    this.days = deps.days ? new DaysCounter({ ...deps.days, store, sched: this.sched }) : null;
    this.stats.book.counted = (more): void => this.days?.add(more);
    this.days?.plan();
    this.visit = deps.visit ? new VisitCounter({
      ...deps.visit, store, sched: this.sched, app: releaseOf(deps.appVersion), signedIn: (): boolean => this.signedIn,
      settings: (): string[] => [...PARTS.filter(p => this.settings.changed(p)), ...(this.settings.now.touch.rim ? [] : ['rim'])],
      since: (): string | null => { const day = this.stats.book.totals.since; return day ? new Date(day * 86_400_000).toISOString().slice(0, 10) : null; },
    }) : null;
    if (this.visit) { const watch = new VisitWatch(this.visit, this); this.subscribe(() => watch.look()); this.desk.onTried = (t, kept): void => watch.tried(t, kept); }
    this.reports = deps.report ? new ReportDesk(deps.report, store, this.sched, deps.appVersion) : null;
    const savedName = cleanName(deps.identity.get(NAME_KEY) ?? '').slice(0, NAME_MAX);
    let token = deps.identity.get(TOKEN_KEY) ?? '';
    if (!/^[0-9a-f]{32}$/.test(token)) {
      token = (deps.randomToken ?? makeDeviceToken)();
      deps.identity.set(TOKEN_KEY, token);
    }
    this.token = token;
    deps.fullScreen?.subscribe(() => this.emit());
    const joinCode = codeFromLocation(deps.location.search) ?? '', invite = openCodeFromLocation(deps.location.search);
    this.state = {
      name: savedName,
      joinCode,
      focus: joinCode ? 'join' : null,
      transportKind: new URLSearchParams(deps.location.search).get('t') === 'local' ? 'local' : 'internet',
      busy: null, error: null, errorReload: false, notice: null, linkBox: null,
      online: null, connection: null, solo: false, list: false, section: null, publicOpen: invite !== null, invite, relayDown: false, installAvailable: false, installNote: null, accountOpen: false, profilesOpen: false,
      menu: joinCode ? 'multi' : 'main', settingsOpen: false, reportOpen: false,
    };
    deps.profiles?.subscribe(() => this.emit());
    this.accounts = deps.account ? new Accounts(deps.account, {
      ...(deps.profiles ? { profiles: deps.profiles } : {}), ...(deps.reload ? { restart: deps.reload } : {}),
      campaign: this.campaign, settings: this.settings, stats: this.stats.book, store, names: deps.identity, scheduler: this.sched,
      playing: (): string | null => this.desk.id,
      busy: (): boolean => this.room?.phase === 'battle' && !this.paused && !this.hidden,
      onName: (name): void => { this.state = { ...this.state, name: cleanName(name).slice(0, NAME_MAX) }; this.sendName(); this.emit(); },
    }) : null;
    const { accounts, sched } = this, changed = (): void => this.emit(), uid = (): string | null => accounts?.uid ?? null;
    this.finder = accounts && new RoomFinder({
      list: accounts.rooms, app: deps.appVersion, sched, changed, serverNow: deps.serverNow ?? ((): Promise<number> => Promise.resolve(sched.now())),
      ready: (): Promise<void> => accounts.forList(), shown: (): boolean => !this.hidden,
    });
    this.lister = accounts && new Listing({ list: accounts.rooms, sched, uid, store: deps.identity, changed });
    this.accounts?.subscribe(() => { this.askForeign(); this.emit(); });
  }

  // ── Plumbing ────────────────────────────────────────────────────────────────────

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private emit(): void {
    this.accounts?.calm();
    this.keepPublic();
    for (const fn of [...this.listeners]) fn();
  }

  private set(patch: Partial<AppState>): void {
    // The offer to refresh belongs to the version error only.
    if ('error' in patch && !('errorReload' in patch)) patch = { ...patch, errorReload: false };
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  get screen(): Screen {
    const room = this.room;
    return !room ? (this.state.publicOpen ? 'public' : this.state.list ? 'campaign' : 'menu') : room.phase === 'lobby' ? 'lobby' : 'game';
  }

  /** The room as the screens show it: what the host last said, with this player's own changes that it has not answered yet (shownRoom.ts). */
  get room(): Room | null { return this.state.online?.client.shownRoom ?? null; }
  /** What the host last said, and nothing else: for everything that is kept, or told to somebody. */
  private get hostsRoom(): Room | null { return this.state.online?.client.room ?? null; }
  get fullScreen(): FullScreen | null { return this.deps.fullScreen ?? null; }
  get mySeat(): number | null { return this.state.online?.client.seat ?? null; }
  get isHost(): boolean { return this.mySeat !== null && this.mySeat === this.room?.hostSeat; }
  get banner(): Banner | null {
    return this.state.online ? connectionBanner(this.state.online, this.deps.appVersion) : null;
  }

  /** Milliseconds until a host-clock deadline. */
  msLeft(deadline: number | null): number | null {
    return this.state.online ? this.state.online.client.msLeft(deadline) : null;
  }

  notify(text: string): void {
    if (this.noticeTimer !== null) this.sched.clearTimeout(this.noticeTimer);
    this.noticeTimer = this.sched.setTimeout(() => {
      this.noticeTimer = null;
      if (this.state.notice === text) this.set({ notice: null });
    }, NOTICE_MS);
    this.set({ notice: text });
  }

  dismissError(): void { this.set({ error: null }); }
  dismissLinkBox(): void { this.set({ linkBox: null }); }

  // ── Identity ────────────────────────────────────────────────────────────────────

  setName(raw: string): void {
    const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, NAME_MAX);
    this.deps.identity.set(NAME_KEY, name.trim());
    this.state = { ...this.state, name };
    this.accounts?.sync.changed();
    // No emit: the name field owns its text while the player types.
    if (this.nameTimer !== null) this.sched.clearTimeout(this.nameTimer);
    this.nameTimer = this.inOnlineLobby ? this.sched.setTimeout(() => this.sendName(), NAME_SEND_MS) : null;
  }

  /** In a lobby with others: the only place where the name can be changed for them. */
  private get inOnlineLobby(): boolean { return this.room?.phase === 'lobby' && !this.state.solo && this.mySeat !== null; }

  /** The others in the lobby see the name as it is now. (At once when the field is left, and a moment after the last key: not every keyboard says when it closes.) */
  sendName(): void {
    if (this.nameTimer !== null) this.sched.clearTimeout(this.nameTimer);
    this.nameTimer = null;
    const { online } = this.state, name = this.playName;
    if (!online || !this.inOnlineLobby || this.sentName === name) return;
    this.sentName = name;
    // (A refusal, or no answer: the next change or leaving the field tries again.)
    void online.client.setName(name).then(r => { if (!r.ok && this.sentName === name) this.sentName = null; });
  }

  /**
   * What a player is called who has typed nothing: always the same on one device. With a number, since a room gives a seat back by its
   * name as well, and two strangers called "Player" would be taken for one.
   */
  get spareName(): string { return `Player ${100 + parseInt(this.token.slice(0, 6), 16) % 900}`; }
  /** The name for a room. */
  get playName(): string { return cleanName(this.state.name).slice(0, NAME_MAX).trim() || this.spareName; }

  setJoinCode(text: string): string {
    const open = openCodeFromLocation(/\?\S*/.exec(text)?.[0] ?? '');
    if (open) { this.set({ publicOpen: true, invite: open, error: null }); return ''; } // (a link to a public room)
    const code = cleanCodeInput(text);
    this.state = { ...this.state, joinCode: code };
    return code;
  }

  // ── Install hint ───────────────────────────────────────────────────────────────

  /** Called by the install shell when the browser offers (or withdraws) installing. */
  setInstaller(fn: (() => void) | null): void {
    this.installer = fn;
    this.set({ installAvailable: fn !== null });
  }

  install(): void {
    const fn = this.installer;
    this.setInstaller(null);
    fn?.();
  }

  /** A short "how to install" note for browsers that never offer an install button (see install.ts). */
  setInstallNote(text: string | null): void { this.set({ installNote: text }); }
  dismissInstall(): void { this.set({ installAvailable: false, installNote: null }); }

  // ── The profiles ────────────────────────────────────────────────────────────────

  get profiles(): Profiles | null { return this.deps.profiles ?? null; }
  openProfiles(): void { if (this.profiles && !this.room) this.set({ profilesOpen: true, accountOpen: false }); }
  closeProfiles(): void { if (this.state.profilesOpen) this.set({ profilesOpen: false }); }
  /** Another player takes over: what this one has goes to the account first, if there is one, and then the page is loaded anew. */
  async switchProfile(slot: Slot): Promise<boolean> {
    const p = this.profiles;
    if (!p || this.room || this.state.busy || slot === p.slot || !p.all.some(q => q.slot === slot)) return false;
    this.set({ busy: 'Changing the player…' });
    await this.accounts?.flush();
    if (this.room || !p.use(slot)) { this.set({ busy: null }); return false; }
    this.deps.reload?.();
    return true;
  }
  /** Somebody new, who plays from now on. What is wrong with the name, or null. */
  addProfile(raw: string): string | null {
    const p = this.profiles, name = cleanName(raw).slice(0, NAME_MAX);
    if (!p || this.room || this.state.busy) return 'Not now.';
    if (name === '') return 'Type a name first.';
    if (p.all.some(q => sameName(q.name, name))) return 'There is a profile of that name already.';
    const slot = p.create(name);
    if (slot === null) return 'There is no room for another profile. Delete one first.';
    void this.switchProfile(slot);
    return null;
  }
  async dropProfile(slot: Slot): Promise<Done> {
    const p = this.profiles;
    if (!p || slot === p.slot) return { ok: false, code: 'FAILED' };
    const done = this.accounts ? await this.accounts.dropProfile(slot) : { ok: true as const };
    if (done.ok && !this.accounts) p.drop(slot);
    return done;
  }

  // ── The account ─────────────────────────────────────────────────────────────────

  /** Opens its panel; signing in needs the service, so that is fetched now. */
  openAccount(): void {
    if (!this.accounts || (this.room && this.room.phase !== 'lobby')) return;
    this.set({ accountOpen: true });
    this.accounts.load();
  }
  closeAccount(): void { if (this.state.accountOpen) this.set({ accountOpen: false }); }

  /** The saves here are somebody else's: the only thing about accounts that comes up by itself, once, and never in a room. */
  private askForeign(): void {
    if (this.accounts?.state.status !== 'foreign') { this.foreignAsked = false; return; }
    if (this.foreignAsked || this.room || this.state.busy) return;
    this.foreignAsked = true;
    this.openAccount();
  }

  /** The start menu is there and nothing else: no room, no form half filled in, nothing on its way. */
  get idle(): boolean { const s = this.state; return this.screen === 'menu' && s.busy === null && s.joinCode === '' && !s.settingsOpen && !s.reportOpen && !s.accountOpen && !s.profilesOpen && s.linkBox === null && s.menu === 'main' && this.over.size === 0; }

  // ── The menu and the settings ───────────────────────────────────────────────────

  openMenu(page: MenuPage): void { if (!this.state.busy) this.set({ menu: page, error: null, focus: null }); }
  /** From any screen. A solo battle waits meanwhile. */
  openSettings(): void {
    this.hold('settings', true);
    this.set({ settingsOpen: true });
  }
  closeSettings(): void {
    if (!this.state.settingsOpen) return;
    this.set({ settingsOpen: false });
    this.hold('settings', false);
  }
  /** From any screen, also in place of the settings. A solo battle waits meanwhile, as it does for those. */
  openReport(): void {
    if (!this.reports || this.state.reportOpen) return;
    this.hold('report', true);
    this.set({ reportOpen: true, settingsOpen: false });
    this.hold('settings', false);
  }
  closeReport(): void {
    if (!this.state.reportOpen) return;
    this.set({ reportOpen: false });
    this.hold('report', false);
  }

  // ── Rooms ───────────────────────────────────────────────────────────────────────

  private options(kind: TransportKind, name: string): OnlineOptions {
    return {
      transport: this.deps.transport(kind), ...(kind === 'public' ? { publicRoom: true } : {}), name, token: this.token, rules: this.deps.rules, appVersion: this.deps.appVersion,
      ...(this.deps.scheduler ? { scheduler: this.deps.scheduler } : {}),
      ...this.deps.online,
    };
  }

  private attach(online: OnlineRoom, solo: boolean): void {
    this.detach();
    this.lastLog = online.client.room?.log.at(-1)?.id ?? 0;
    this.lastFixed = null;
    this.sentName = this.playName;
    this.offRoom = [
      online.subscribe(() => this.onRoomChange()),
      online.runner.subscribe(() => this.emit()),
      // The host hears who was turned away for running another version of the game.
      online.onVersionRefused(r => this.notify(refusedVersionText(r.name, r.app, this.deps.appVersion))),
      online.client.onChatRefused(r => { for (const fn of [...this.chatRefusedListeners]) fn(r); }),
    ];
    this.stats.look(online.client.room, online.client.seat, solo); // (it may be in the middle of a battle)
    this.set({ online, connection: online.status, solo, busy: null, error: null, accountOpen: false });
    this.keepSolo();
  }

  private detach(): void {
    for (const off of this.offRoom) off();
    this.offRoom = [];
    // (What lay over that match is not in the way of the next one.)
    this.over.clear();
    this.heldByMenu = false;
  }

  private onRoomChange(): void {
    const o = this.state.online;
    const connection = o?.status ?? null;
    if (connection !== this.state.connection) this.state = { ...this.state, connection };
    if (o?.client.takeRejoinedFresh()) this.notify(REJOINED_FRESH_TEXT);
    this.showNews(o?.client.room ?? null);
    this.desk.look(o?.client.room ?? null);
    const was = this.stats.last;
    this.stats.look(o?.client.room ?? null, this.mySeat, this.state.solo);
    // (What a match has brought goes to the account when it is over, not after every round.)
    if (o?.client.room?.phase === 'finished' && this.stats.last !== was) this.accounts?.sync.missionOver();
    // (The planning time may begin while the page is hidden: a battle ended meanwhile.)
    if (this.hidden) this.pauseSolo();
    this.keepSolo();
    // (Signing in is for the lobby; a match that starts does not wait for it.)
    if (this.state.accountOpen && this.room && this.room.phase !== 'lobby') this.state = { ...this.state, accountOpen: false };
    this.emit();
  }

  /** New lines of the room's log (a player dropped, came back, took over as host ...) become one notice. */
  private showNews(room: Room | null): void {
    if (!room) return;
    const last = room.log.at(-1)?.id ?? 0;
    // (Fewer lines than before: a new host carries on from a copy a line behind.)
    const news = room.log.filter(e => e.id > this.lastLog).map(e => e.text);
    this.lastLog = last;
    const fixed = this.state.online?.client.fixed?.battle ?? null;
    if (fixed !== this.lastFixed) { this.lastFixed = fixed; if (fixed) news.push(FIXED_TEXT); }
    if (news.length > 0) this.notify(news.slice(-3).join(' '));
  }

  private async connect(busy: string, code: string | null, fn: () => Promise<OnlineRoom>, solo = false): Promise<OnlineRoom | null> {
    if (this.state.busy) return null;
    this.set({ busy, error: null, relayDown: false });
    try {
      const online = await fn();
      this.attach(online, solo);
      return online;
    } catch (e) {
      this.lastFailure = e instanceof JoinError ? e.kind : 'other';
      // (A wrong code, or another version, is no fault of the connection.)
      if (this.lastFailure !== 'no-room' && this.lastFailure !== 'version') this.visit?.failed(this.lastFailure);
      this.set({ busy: null, error: connectErrorMessage(e, code), errorReload: e instanceof JoinError && e.kind === 'version', relayDown: e instanceof JoinError && e.kind === 'no-relay' });
      return null;
    }
  }

  async host(): Promise<void> {
    if (this.needsConnection('Hosting a game')) return;
    const name = this.playName;
    await this.connect('Opening a room…', null, () => OnlineRoom.host(this.options(this.state.transportKind, name)));
  }

  async join(text?: string): Promise<void> {
    const name = this.playName;
    const code = normalizeCode(text ?? this.state.joinCode);
    if (!code) {
      this.set({ error: 'A room code is five letters (there is no I or O).', focus: 'join' });
      return;
    }
    this.state = { ...this.state, joinCode: code };
    if (this.needsConnection('Joining a game')) return;
    this.fullScreen?.begin();
    await this.connect(`Joining ${code}…`, code, () => OnlineRoom.join({ ...this.options(this.state.transportKind, name), code }));
  }

  // ── Public rooms ────────────────────────────────────────────────────────────────

  /** Whether this page can show the list, and take a room into it. */
  get hasPublic(): boolean { return this.finder !== null; }
  /** What the list has shown so far. */
  get found(): Found | null { return this.finder?.found ?? null; }
  get listing(): Pick<Listing, 'state' | 'error'> | null { return this.lister; }
  /** The room this page is in is a public one. */
  get isPublic(): boolean { return this.room?.public === true; }
  /** Somebody is signed in, so this page may open a public room. */
  get signedIn(): boolean { return this.accounts?.uid != null; }

  /** The list (also from an invitation to one of the rooms). */
  openPublic(): void { if (!this.state.busy && !this.room && this.finder) this.set({ publicOpen: true, invite: null, error: null, relayDown: false, focus: null }); }
  closePublic(): void { if (!this.state.busy) this.set({ publicOpen: false, invite: null, error: null, relayDown: false }); }
  refreshPublic(): void { this.finder?.press(); }
  /** The own room had been taken out of the list because nothing happened in it. */
  listAgain(): void { this.lister?.again(); }

  async hostPublic(): Promise<void> {
    if (!this.signedIn) { this.openAccount(); return; }
    if (this.needsConnection('Hosting a game', 'public')) return;
    this.fullScreen?.begin();
    await this.connect('Opening a public room…', null, () => OnlineRoom.host(this.options('public', this.playName)));
  }
  async joinPublic(text: string): Promise<void> {
    const code = normalizeCode(text);
    if (!code || this.needsConnection('Joining a game', 'public')) return;
    this.fullScreen?.begin();
    const gone = (e: unknown): never => { throw e instanceof JoinError && e.kind === 'no-room' ? new JoinError('other', ROOM_GONE_TEXT) : e; };
    // (Not there any more, or full by now: the list was old.)
    if (!await this.connect('Joining the room…', null, () => OnlineRoom.join({ ...this.options('public', this.playName), code }).catch(gone))) this.refreshPublic();
  }

  /** The list is asked for only while it is on the screen, and says what this page hosts. */
  private keepPublic(): void {
    if (!this.finder) return;
    if (this.screen === 'public' && this.state.invite === null) this.finder.start(); else this.finder.stop();
    const room = this.isHost && !this.gone && this.state.online?.status === 'online' ? this.hostsRoom : null, entry = entryOf(room, this.deps.appVersion);
    this.lister!.follow(entry, !entry && room?.public === true && room.phase === 'lobby', stirOf(room));
  }

  /** A match against bots on this device only: the same host session on an in-memory link, bots in every other seat. */
  async solo(): Promise<void> {
    const name = this.playName;
    this.fullScreen?.begin();
    const online = await this.connect('Setting up…', null, () => OnlineRoom.host(this.options('solo', name)), true);
    if (!online) return;
    // Nobody waits for a solo player: no time limit to begin with.
    await online.client.configure({ planMs: 0 });
    await this.fillSolo();
  }

  /** The solo match kept from before this page was opened (or left in the lobby since), for the menu. */
  get savedSolo(): SoloSummary | null { return this.soloSave.summary; }
  dropSolo(): void { this.soloSave.drop(); this.emit(); }

  /** Go on with the kept solo match, from the planning phase of its round with the full planning time. */
  async continueSolo(): Promise<void> {
    const kept = this.soloSave.kept;
    if (!kept || this.state.busy) return;
    this.fullScreen?.begin();
    const { room, seat, plan } = kept;
    const online = await this.connect('Setting up…', null, async () => {
      const o = await OnlineRoom.host({ ...this.options('solo', room.seats[seat]!.name), copy: { room, seat, kept: true } });
      if (plan) o.client.setDraft(plan);
      return o;
    }, true);
    if (!online) this.dropSolo(); // (it would fail the next time as well)
  }

  /** What has to be kept of a solo match in case this page goes. */
  private keepSolo(): void {
    if (this.state.solo && this.mission === null) this.soloSave.follow(this.hostsRoom, this.mySeat, this.client?.draft ?? null, this.hidden);
  }

  private async fillSolo(): Promise<void> {
    const client = this.client;
    const room = client?.room;
    if (!client || room?.phase !== 'lobby') return;
    for (const s of room.seats) if (s.kind === 'open') await client.setSeat(s.index, 'bot', DEFAULT_BOT_LEVEL);
  }

  // ── The campaign ────────────────────────────────────────────────────────────────

  /** The mission being played, or null. */
  get mission(): string | null { return this.room?.match?.mission ?? null; }
  /** The campaign as the mission being played counts in it (missionDesk.ts), and the last try at it. */
  get book(): Campaign { return this.desk.book; }
  get tried(): Tried | null { return this.desk.last; }

  openCampaign(): void { if (this.state.busy || this.room) return; this.campaign.refresh(); this.set({ list: true, section: null, error: null, focus: null }); }
  closeCampaign(): void { this.set({ list: false, section: null, error: null }); }
  /** Its missions, or with null back to the sections. */
  openSection(section: number | null): void { if (this.state.list && !this.room) this.set({ section, error: null, focus: null }); }

  /** Play a mission: from the list, or straight from another one. `anyway`: also one that is not open yet. */
  async playMission(id: string, anyway = false): Promise<void> {
    if (this.state.busy || !this.campaign.ids.includes(id) || !(anyway || this.campaign.isOpen(id) || this.book.isOpen(id))) return;
    if (this.mission !== null) {
      this.giveUpTry();
      this.desk.begin(id);
      this.state = { ...this.state, section: Math.max(0, sectionIndex(id)) };
      this.accounts?.sync.missionOver();
      this.state.online?.hostSession?.playMission(id);
      return;
    }
    if (this.room) return;
    this.fullScreen?.begin();
    this.desk.begin(id);
    this.state = { ...this.state, list: true, section: Math.max(0, sectionIndex(id)) };
    // (Nobody needs a name to play alone.)
    const name = cleanName(this.state.name).slice(0, NAME_MAX).trim() || 'You';
    if (!await this.connect('Setting up…', null, () => OnlineRoom.host({ ...this.options('solo', name), mission: id }), true)) { this.desk.end(); this.accounts?.sync.missionOver(); }
  }
  /** A mission by the page's address (`?mission=s1m05`), for trying things out. One that is not open leaves no trace in the campaign. */
  async playFromAddress(): Promise<void> {
    const id = new URLSearchParams(this.deps.location.search).get('mission');
    if (id !== null) await this.playMission(id, true);
  }

  /** Back to building, in the middle of a try. One that is won already is seen to its end instead, or nobody would hear of it: then false. */
  retryMission(): boolean {
    const o = this.state.online, run = o?.runner;
    if (!o || this.mission === null || this.room?.phase !== 'battle') return false;
    const now = run?.battle ? this.deps.rules.missionResult?.(run.battle) : undefined;
    if (now?.won) { run!.skip(); return false; }
    this.giveUpTry();
    this.fullScreen?.goOn();
    return o.hostSession?.retryMission() ?? false;
  }
  /** Write down what the running try has come to. */
  private giveUpTry(): void {
    const battle = this.state.online?.runner.battle;
    const now = this.room?.phase === 'battle' && battle ? this.deps.rules.missionResult?.(battle) : undefined;
    if (now) this.desk.gaveUp(now);
    this.stats.stop(now);
  }

  /** The page is hidden or closed, perhaps for good: a try that is won already is not lost with it. */
  private keepWin(): void {
    const battle = this.state.online?.runner.battle;
    const now = this.mission !== null && this.room?.phase === 'battle' && battle ? this.deps.rules.missionResult?.(battle) : undefined;
    if (now) this.desk.mayGo(now);
  }
  /** The mission has changed, and only this can still be built of what was kept: it counts as the player's own once they change it. */
  patchedBuild(build: readonly BuildOp[]): void { this.desk.patch(build); }

  /** One level up, for the Back of a phone: from a battle to building, from there to the list, from the list to the menu. False: nothing to do. */
  goBack(): boolean {
    if (this.state.reportOpen) { this.closeReport(); return true; }
    if (this.state.settingsOpen) { this.closeSettings(); return true; }
    if (this.state.accountOpen) { this.closeAccount(); return true; }
    if (this.state.profilesOpen) { this.closeProfiles(); return true; }
    if (this.mission !== null) { if (this.room?.phase === 'battle') this.retryMission(); else this.leave(); return true; }
    if (this.room) return false;
    if (!this.state.list && !this.state.publicOpen) { if (this.state.menu === 'main') return false; this.openMenu('main'); return true; }
    if (this.state.publicOpen) this.closePublic(); else if (this.state.section !== null) this.openSection(null); else this.closeCampaign();
    return true;
  }

  /** Progress and designs as a file to keep, and back from one: says in plain words what it brought. */
  saveCampaign(): void {
    const name = this.campaign.exportName(), text = this.campaign.exportText();
    if (this.deps.download) this.deps.download(name, text);
    else this.set({ linkBox: { title: 'Your campaign', text, hint: 'Saving a file is not available here. Select the text and copy it by hand.' } });
  }
  loadCampaign(text: unknown): { ok: boolean; text: string } {
    const got = this.campaign.importText(text);
    return got.ok ? { ok: true, text: got.text } : { ok: false, text: got.message };
  }

  /** Leave the room on purpose and go back to the menu (from a mission: to the list). A solo room ends; a host hands over. */
  leave(): void {
    const { online, solo } = this.state, mission = this.mission !== null;
    if (mission) { this.giveUpTry(); this.desk.end(); } else { if (solo) this.soloSave.end(); this.stats.stop(); }
    this.detach();
    online?.leave(solo ? { endRoom: true } : {});
    this.set({ online: null, connection: null, solo: false, error: null, linkBox: null, focus: null });
    // (A build of this mission that came from the account meanwhile had to wait.)
    if (mission || online?.client.room?.match) this.accounts?.sync.missionOver();
    this.askForeign();
  }

  /** After the host removed this player: join the same room again (they get their seat back). */
  async rejoin(): Promise<void> {
    const code = this.state.online?.code ?? null;
    this.leave();
    if (code) await this.join(code);
  }

  /** On a page told "You joined from another tab or device": play on this page instead. */
  async playHere(): Promise<void> { this.fullScreen?.begin(); await this.state.online?.playHere(); }

  /** After the room was lost: host the last room this device holds, under a new code. */
  async hostFromMyCopy(): Promise<void> {
    const online = this.state.online;
    const room = online?.client.room ?? null;
    const seat = online?.client.seat ?? null;
    if (!online || !room || seat === null) return;
    const name = room.seats[seat]!.name;
    this.detach();
    online.leave();
    this.set({ online: null, connection: null });
    // (A public room stays one, and so on the relay.)
    const kind = room.public ? 'public' : this.state.transportKind;
    if (this.needsConnection('Hosting a game', kind)) return;
    this.fullScreen?.begin();
    const host = (o: { code?: string }): Promise<OnlineRoom> => OnlineRoom.host({ ...this.options(kind, name), ...o, copy: { room, seat } });
    // (In a public room the players are known by marks that belong to its code: with another one nobody would get their seat back by themselves.
    // So the old code is tried first; a fresh one only when somebody else has it.)
    await this.connect('Opening a room…', null, () => kind !== 'public' ? host({})
      : host({ code: online.code }).catch((e: unknown) => { if (e instanceof JoinError && e.kind === 'code-taken') return host({}); throw e; }));
  }

  /** True (with the error shown) when the room needs the internet and this device is offline. */
  private needsConnection(what: string, kind: TransportKind = this.state.transportKind): boolean {
    if (kind === 'local' || !this.deps.isOffline?.()) return false;
    this.set({ error: `${what} needs an internet connection, and this device is offline. Single Player works without one.` });
    return true;
  }

  // ── Chat ────────────────────────────────────────────────────────────────────────

  /** Whether this screen has the chat: an online room, in every phase. Never in a solo match or on the menu. */
  get chatAvailable(): boolean { return !this.state.solo && this.room !== null; }
  /** Whether chat messages can be sent now (connected to the host). */
  get chatConnected(): boolean {
    const o = this.state.online;
    return !!o && o.status === 'online' && o.client.status === 'joined';
  }

  /** `toTeam`: only this player's own team gets it. */
  sendChat(text: string, toTeam = false): ChatSend {
    return this.chatAvailable ? this.client?.sendChat(text, toTeam && this.teamChat) ?? 'offline' : 'offline';
  }
  /** In a public room: one of the phrases or emoji (phrases.ts), the only things that can be said there. */
  say(id: SayId, toTeam = false): ChatSend {
    return this.chatAvailable ? this.client?.say(id, toTeam && this.teamChat) ?? 'offline' : 'offline';
  }
  /** Whether there is a team to write to. */
  get teamChat(): boolean { return this.teams && this.chatAvailable && this.mySeat !== null; }

  /** Chat messages of ours the host refused. Follows whichever room is open. */
  onChatRefused(fn: (r: ChatRefusal) => void): () => void {
    this.chatRefusedListeners.add(fn);
    return () => { this.chatRefusedListeners.delete(fn); };
  }

  /**
   * A chat message this device's player sent: one the host confirmed as ours, or one from our seat
   * under our seat's name (a person who takes over a seat is not the one who wrote before).
   */
  isOwnChat(e: ChatEntry): boolean {
    if (onTheWay(e)) return true;
    const client = this.client;
    if (!client) return false;
    if (client.ownChat.has(e.id)) return true;
    if (e.seat === null || e.seat !== client.seat) return false;
    const name = client.room?.seats[e.seat]?.name;
    return name !== undefined && sameName(name, e.name);
  }

  // ── Lobby and match ─────────────────────────────────────────────────────────────

  private get client(): OnlineRoom['client'] | null { return this.state.online?.client ?? null; }
  /** The plan as this page has it, sent or not. */
  get draft(): Plan | null { return this.client?.draft ?? null; }

  private async command(p: Promise<ActResult> | null | undefined): Promise<boolean> {
    if (!p) return false;
    const res = await p;
    if (!res.ok) { this.set({ error: res.error.message }); return false; }
    return true;
  }

  /** In the lobby: to start. While planning: the plan is final (`plan`, or the last draft). */
  setReady(ready: boolean, plan?: Plan): Promise<boolean> { this.sendName(); return this.command(this.client?.setReady(ready, plan)); }
  /** The plan as the player has it now (the client session sends it at most once per second). */
  setDraft(plan: Plan): void { this.client?.setDraft(plan); if (this.mission !== null) this.desk.draft(plan.build); }
  setColor(color: SeatColor): Promise<boolean> { return this.command(this.client?.setColor(color)); }
  /** The room plays in teams. */
  get teams(): boolean { return this.room?.settings.teams === true; }
  /** Lobby, with teams: the host moves any seat, a player their own. */
  setTeam(seat: number, team: Team): Promise<boolean> { return this.command(this.client?.setTeam(seat, team)); }
  /** Do something in the running battle (eject and steer the Core; in live rounds everything). What cannot be does nothing. */
  live(act: LiveAct): void { this.client?.act(act); }
  kick(seat: number): Promise<boolean> { return this.command(this.client?.kick(seat)); }
  start(): Promise<boolean> { this.sendName(); this.fullScreen?.begin(); return this.command(this.client?.start()); }
  assign(waitingId: string, seat: number): Promise<boolean> { return this.command(this.client?.assign(waitingId, seat)); }
  /** The host puts a bot in a seat (an open seat, or an absent player's). */
  seatToBot(seat: number, level: BotLevel = DEFAULT_BOT_LEVEL): Promise<boolean> { return this.command(this.client?.setSeat(seat, 'bot', level)); }
  openSeat(seat: number): Promise<boolean> { return this.command(this.client?.setSeat(seat, 'open')); }
  /** The host changes the level of the bot that plays, or will play, a seat. */
  setBotLevel(seat: number, level: BotLevel): Promise<boolean> {
    const room = this.room;
    const s = room?.seats[seat];
    if (!room || !s || !botRoleOf(room, s) || seatBotLevel(s) === level) return Promise.resolve(false);
    return this.command(this.client?.setBotLevel(seat, level));
  }
  /** After a finished match: the host takes everyone still there back to the lobby of this room. */
  playAgain(): Promise<boolean> { return this.command(this.client?.again()); }

  /** Take a seat back from the host's stand-in bot. */
  takeSeatBack(): Promise<boolean> {
    const seat = this.mySeat;
    return this.command(seat === null ? null : this.client?.setAutopilot(seat, false));
  }

  /**
   * A knocked-out player's bet on who wins the match; the page remembers it until the round is over. It shows at once. (The host keeps it to
   * itself until then, so it is not in any room: what waits for its answer is kept here.)
   */
  async bet(on: number): Promise<boolean> {
    const room = this.hostsRoom, seat = this.mySeat;
    // (What the host will refuse is not shown.)
    if (!room?.match || seat === null || room.match.rigs[seat]?.alive !== false) return this.command(this.client?.bet(on));
    const bet: OwnBet = { code: room.code, seed: room.match.seed, on };
    this.betsAsked.push(bet);
    this.emit();
    const ok = await this.command(this.client?.bet(on));
    this.betsAsked = this.betsAsked.filter(b => b !== bet);
    if (ok) this.betOn = bet;
    this.emit();
    return ok;
  }

  /** The last bet the host took, and those it has not answered yet. */
  private betOn: OwnBet | null = null;
  private betsAsked: OwnBet[] = [];

  /** The seat this player has bet on, or null. */
  get myBet(): number | null {
    const room = this.room, seat = this.mySeat;
    if (!room?.match || seat === null) return null;
    const b = [this.betOn, ...this.betsAsked].filter(x => x?.code === room.code && x.seed === room.match!.seed).at(-1);
    const on = b ? b.on : room.bets?.filter(x => x.seat === seat).at(-1)?.on;
    return on !== undefined && room.match.rigs[on]?.alive ? on : null;
  }

  async configure(patch: Partial<RoomSettings>): Promise<boolean> {
    const ok = await this.command(this.client?.configure(patch));
    if (ok && this.state.solo) await this.fillSolo();
    return ok;
  }

  /** The player does not want to watch the running battle to its end. */
  skipBattle(): void { this.state.online?.runner.skip(); }

  /** Battles that ended differently in another browser, kept by the host (hostSession.ts). */
  get divergenceCount(): number { return this.state.online?.hostSession?.records.length ?? 0; }

  /** Save the host's records of differing battles as a file, to run them again later. */
  saveDivergence(): void {
    const records = this.state.online?.hostSession?.records ?? [];
    const last = records.at(-1);
    if (!last) return;
    const name = `rrr-battle-${last.code}-round-${last.round}.json`;
    const text = JSON.stringify(records);
    if (this.deps.download) this.deps.download(name, text);
    else this.set({ linkBox: { title: 'Battle record', text, hint: 'Saving a file is not available here. Select the text and copy it by hand.' } });
  }

  inviteText(): string {
    const online = this.state.online;
    if (online && this.isPublic) return openLink(pageAddress(this.deps.location.base), online.code);
    return online ? inviteUrl(this.deps.location.base, online.code, this.state.transportKind === 'local') : '';
  }

  async copyInvite(): Promise<void> {
    const text = this.inviteText();
    if (!text) return;
    if (this.deps.clipboard) {
      try {
        await this.deps.clipboard(text);
        this.notify('Invite link copied. Send it to the other players.');
        return;
      } catch { /* fall through to the text box */ }
    }
    this.set({ linkBox: { title: 'Invite link', text, hint: 'Copying is not available here. Select the text and copy it by hand.' } });
  }

  // ── The page ────────────────────────────────────────────────────────────────────

  /** The page was hidden or shown again (main.ts): see OnlineRoom.setPageHidden. */
  pageVisibility(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) this.keepWin();
    if (!this.state.solo) this.state.online?.setPageHidden(hidden);
    else if (hidden) { this.pauseSolo(); this.keepSolo(); }
    if (hidden) this.visit?.hide(); else this.visit?.show();
    if (hidden) { this.accounts?.hidden(); this.days?.hidden(); } else { this.accounts?.shown(); this.finder?.look(); }
  }

  /**
   * The browser says the page is going away (`pagehide`), or is back after that (`pageshow`): see
   * OnlineRoom.setPageLeaving.
   */
  pageLeaving(leaving: boolean): void {
    if (leaving) { this.hidden = true; this.keepWin(); }
    this.gone = leaving;
    this.keepPublic();
    if (!this.state.solo) this.state.online?.setPageLeaving(leaving);
    else if (leaving) { this.pauseSolo(); this.keepSolo(); }
    if (leaving) { this.accounts?.hidden(); this.visit?.leave(); }
  }

  // ── Pausing a solo match ─────────────────────────────────────────────────────────

  /**
   * A solo match whose planning time or battle runs stands still while its page is hidden, so the time cannot
   * run out, nor the rig be shot at, unseen. It stays paused when the player comes back, until they press Resume. A match with other
   * people goes on.
   */
  private pauseSolo(): void {
    if (this.state.solo) this.state.online?.hostSession?.setPaused(true);
  }

  /** What lies over the game just now and holds a solo match: it goes on by itself when the last of it is closed. */
  private readonly over = new Set<string>();
  /** The match stands still because of that, and not because the page was hidden. */
  private heldByMenu = false;
  /**
   * A menu, the settings or anything else over the game is opened or closed. (Also the time for planning is held, where it has a limit: else the battle
   * would begin behind it.) With other people nothing stands still.
   */
  hold(what: string, on: boolean): void {
    if (on === this.over.has(what)) return;
    if (on) {
      this.over.add(what);
      if (this.state.solo && this.state.online?.hostSession?.setPaused(true)) this.heldByMenu = true;
      return;
    }
    this.over.delete(what);
    if (this.over.size > 0 || !this.heldByMenu) return;
    this.heldByMenu = false;
    // (Hidden meanwhile: then Resume is asked for, as always.)
    if (!this.hidden) this.state.online?.hostSession?.setPaused(false);
  }
  /** Paused by a menu that is open: that says so itself, and no box for it is needed. */
  get held(): boolean { return this.heldByMenu && this.paused; }
  /** Something runs that a menu would hold: then its button is a pause button. */
  get canPause(): boolean { const r = this.room; return this.state.solo && !!r && (r.phase === 'battle' || (r.phase === 'planning' && (r.deadline !== null || r.paused === true))); }

  /** The solo match on screen is paused. */
  get paused(): boolean { return this.state.solo && this.room?.paused === true && !this.waits; }
  /** The battle of a mission is there, but nothing in it moves before the player does something. */
  get waits(): boolean { return this.state.solo && this.room?.waits === true; }
  /** The player has done something: a mission that waits for that begins. */
  firstMove(): void { if (this.waits) this.state.online?.hostSession?.setPaused(false); }

  /** Play on after a pause: the planning time starts again in full, a battle goes on from the same tick. */
  resume(): void { this.fullScreen?.goOn(); this.heldByMenu = false; this.state.online?.hostSession?.setPaused(false); }

  /** The browser came back online or its network changed (main.ts): a host checks its room code. */
  networkChanged(): void { this.state.online?.networkChanged(); this.accounts?.networkBack(); this.reports?.networkBack(); }

  /** A request of this player has waited a second or more for the host's answer. */
  get sending(): boolean {
    const o = this.state.online;
    return !!o && o.status === 'online' && o.client.sending;
  }

  /** A match is on screen and running: the screen should stay on (see wakeLock.ts). */
  get wantsScreenOn(): boolean { return inMatch(this.room) && !this.paused; }
}
