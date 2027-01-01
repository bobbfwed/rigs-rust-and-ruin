// The player's account as the page uses it: when the part for it is downloaded, and when it may work. What is synced, and how, is in
// src/account. No DOM here; main.ts and the controller tell it what happens.
//
// Two things are special. The service (Firebase) is a large download, so it comes only for players who have an account, open the panel or open
// the list of public rooms, which is kept in the same place; until then a stand-in takes its place. And while a battle runs nothing is synced, since going through all saves takes longer than a frame has.

import type { Campaign } from '../campaign';
import { CAMPAIGN_KEY, DESIGNS_KEY } from '../campaign';
import { ASKED_KEY, LEDGER_KEY } from '../account/ledger';
import type { AccountState, AccountSyncOptions } from '../account/sync';
import { AccountSync, NAME_KEY } from '../account/sync';
import type { AccountService, CloudSaves, Person, RoomList, SignIn } from '../account/types';
import { AccountError } from '../account/types';
import type { Scheduler } from '../session/scheduler';
import type { KeyStore } from '../session/store';
import { SETTINGS_KEY, SettingsBook } from '../settings';
import { STATS_KEY, StatsBook } from '../stats';

/** What the page has to give, where there are accounts. */
export interface AccountDeps {
  /** Downloads the service, once; may be asked again after it has failed. */
  load: () => Promise<AccountService>;
  online?: () => boolean;
  lock?: NonNullable<AccountSyncOptions['lock']>;
}
export interface AccountHost {
  campaign: Campaign;
  /** Where the campaign is, and where the player's name is. */
  store: KeyStore;
  names: KeyStore;
  /** The page's settings. (Without them those in the store are synced, but the page hears of it only when it looks there.) */
  settings?: SettingsBook;
  /** The same of the statistics. */
  stats?: StatsBook;
  scheduler: Scheduler;
  /** The mission whose last build must stay as it is now. */
  playing: () => string | null;
  /** A battle is being shown: no work that can wait. */
  busy: () => boolean;
  /** The name on this device is another one now ('': none). */
  onName: (name: string) => void;
}

/** idle: not asked for yet. loading: on its way, or it has not said yet who is signed in. failed: no download; it is tried again. */
export type ServicePhase = 'idle' | 'loading' | 'ready' | 'failed';

type Listener = (person: Person | null) => void;

/** Stands where the service will be. Once that is there everything goes straight to it, so the window for signing in still opens from the click. */
class StandIn implements AccountService {
  private real: AccountService | null = null;
  private readonly waiting = new Map<Listener, (() => void) | null>();
  /** `calm`: resolves when no battle is being shown. */
  constructor(private readonly calm: () => Promise<void>) {}

  open(real: AccountService): void {
    this.real = real;
    for (const listener of [...this.waiting.keys()]) this.waiting.set(listener, real.signIn.watch(listener));
  }
  private there(): Promise<AccountService> { return this.real ? Promise.resolve(this.real) : Promise.reject(new AccountError('OFFLINE', 'not downloaded yet')); }

  readonly signIn: SignIn = {
    watch: (listener) => {
      this.waiting.set(listener, this.real?.signIn.watch(listener) ?? null);
      return () => { this.waiting.get(listener)?.(); this.waiting.delete(listener); };
    },
    // (These two open a window: no detour by way of a promise.)
    signIn: (provider) => this.real?.signIn.signIn(provider) ?? Promise.reject(new AccountError('OFFLINE', 'not downloaded yet')),
    confirm: (provider) => this.real?.signIn.confirm(provider) ?? Promise.reject(new AccountError('OFFLINE', 'not downloaded yet')),
    prepare: () => { this.real?.signIn.prepare(); },
    signOut: () => this.there().then(s => s.signIn.signOut()),
    deletePerson: () => this.there().then(s => s.signIn.deletePerson()),
  };
  readonly saves: CloudSaves = {
    // (An answer that comes in the middle of a battle is taken in after it: going through the saves once more would cost frames.)
    update: (uid, change) => this.there().then(s => s.saves.update(uid, change)).then(() => this.calm()),
    erase: (uid) => this.there().then(s => s.saves.erase(uid)),
  };
  readonly rooms: RoomList = {
    put: (uid, room) => this.there().then(s => s.rooms.put(uid, room)),
    remove: (uid) => this.there().then(s => s.rooms.remove(uid)),
    find: (since) => this.there().then(s => s.rooms.find(since)),
  };
}

interface Timer { run: () => void; handle: unknown }

/** Timers that wait for the end of a battle when they are due in the middle of it. */
class CalmTimers implements Scheduler {
  private readonly due = new Set<Timer>();
  constructor(private readonly inner: Scheduler, private readonly busy: () => boolean) {}

  now(): number { return this.inner.now(); }
  setTimeout(run: () => void, ms: number): Timer {
    const t: Timer = { run, handle: null };
    t.handle = this.inner.setTimeout(() => { if (this.busy()) this.due.add(t); else run(); }, ms);
    return t;
  }
  clearTimeout(handle: unknown): void {
    const t = handle as Timer;
    this.inner.clearTimeout(t.handle);
    this.due.delete(t);
  }
  /** What had to wait. (One of them may call off another.) */
  calm(): void { for (const t of [...this.due]) if (this.due.delete(t)) t.run(); }
}

export class Accounts {
  readonly sync: AccountSync;
  private readonly service = new StandIn(() => (this.host.busy() ? new Promise(r => { this.answers.push(r); }) : Promise.resolve()));
  /** Answers of the service that wait for the end of a battle. */
  private answers: (() => void)[] = [];
  private readonly timers: CalmTimers;
  private readonly listeners = new Set<() => void>();
  private phase_: ServicePhase = 'idle';
  /** Who is signed in, as the service said last. */
  private person: Person | null = null;
  /** Somebody may be about to sign in: the window has to open at once then (SignIn.prepare). */
  private signingIn = false;
  /** What the page told during a battle, for afterwards. */
  private readonly later = new Set<'shown' | 'networkBack'>();

  constructor(private readonly deps: AccountDeps, private readonly host: AccountHost) {
    const { campaign, store, names, settings = new SettingsBook(host.store), stats = new StatsBook(host.store) } = host;
    this.timers = new CalmTimers(host.scheduler, host.busy);
    this.sync = new AccountSync({
      service: this.service, campaign, store, names, settings, stats, scheduler: this.timers, playing: host.playing, onName: host.onName,
      ...(deps.online ? { online: deps.online } : {}), ...(deps.lock ? { lock: deps.lock } : {}),
    });
    this.sync.subscribe(() => this.tell());
    campaign.subscribe(() => this.sync.changed());
    settings.subscribe((part) => { if (part) this.sync.changed(); });
    this.sync.start();
    // Ready once it has said who is signed in: only then is a click on a provider sure to open its window.
    this.service.signIn.watch((person) => {
      this.person = person;
      if (this.phase_ === 'ready') { this.tell(); return; }
      if (this.signingIn && !person) this.service.signIn.prepare();
      this.setPhase('ready');
    });
  }

  /** The list of public rooms. Everything fails with OFFLINE until the service is there (`load`). */
  get rooms(): RoomList { return this.service.rooms; }
  /** The number of whoever is signed in now, or null. */
  get uid(): string | null { return this.person?.uid ?? null; }

  get state(): AccountState { return this.sync.state; }
  get phase(): ServicePhase { return this.phase_; }
  /** Called after every change of `state` or `phase`; the result ends it. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private tell(): void { for (const listener of [...this.listeners]) listener(); }
  private setPhase(phase: ServicePhase): void { this.phase_ = phase; this.tell(); }

  /** Downloads the service, unless it is there or on its way. `forList`: only for the list of public rooms, not to sign in. */
  load(forList = false): void {
    if (!forList && !this.signingIn) {
      this.signingIn = true;
      if (this.phase_ === 'ready' && !this.person) this.service.signIn.prepare();
    }
    if (this.phase_ === 'loading' || this.phase_ === 'ready') return;
    this.setPhase('loading');
    this.deps.load().then(real => this.service.open(real), () => this.setPhase('failed'));
  }
  /** The service for the list of public rooms: resolves when it is there. */
  forList(): Promise<void> {
    this.load(true);
    return new Promise((done, failed) => {
      const look = (): boolean => {
        if (this.phase_ === 'ready') done(); else if (this.phase_ === 'failed') failed(new AccountError('OFFLINE', 'no download')); else return false;
        return true;
      };
      if (look()) return;
      const off = this.subscribe(() => { if (look()) off(); });
    });
  }
  /** The same, but only if this device belongs to an account, or was about to. */
  loadIfOurs(): void {
    try { if (this.host.store.get(LEDGER_KEY) !== null || this.host.store.get(ASKED_KEY) !== null) this.load(); } catch { /* the storage is blocked: no account here */ }
  }

  // ---------------------------------------------------------------- what the page tells

  /** A battle may be over: what had to wait is done now. */
  calm(): void {
    if (this.host.busy()) return;
    for (const go of this.answers.splice(0)) go();
    for (const what of [...this.later]) if (this.later.delete(what)) this[what]();
    this.timers.calm();
  }
  shown(): void {
    if (this.host.busy()) { this.later.add('shown'); return; }
    this.loadIfOurs();
    this.sync.shown();
  }
  networkBack(): void {
    if (this.host.busy()) { this.later.add('networkBack'); return; }
    this.loadIfOurs();
    this.sync.networkBack();
  }
  /** (Also in the middle of a battle: there may be no later.) */
  hidden(): void { this.calm(); this.sync.hidden(); }
  /** Another tab has written this key (null: all are gone). At once, or this page would bring back what the player has taken off the device there. */
  storage(key: string | null): void {
    if (key !== null && ![LEDGER_KEY, CAMPAIGN_KEY, DESIGNS_KEY, NAME_KEY, SETTINGS_KEY, STATS_KEY].includes(key)) return;
    if (key === null || key === NAME_KEY) this.host.onName(this.host.names.get(NAME_KEY) ?? '');
    this.sync.storageChanged();
    if (key === LEDGER_KEY && !this.host.busy()) this.loadIfOurs();
  }
}
