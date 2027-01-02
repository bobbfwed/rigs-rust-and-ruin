// The player's account as the page uses it: when the part for it is downloaded, and when it may work. What is synced, and how, is in
// src/account. No DOM here; main.ts and the controller tell it what happens.
//
// An account may have several profiles (src/profiles), each with saves of its own. This page syncs those of its player; signing out and deleting the account are about all of them.
//
// Two things are special. The service (Firebase) is a large download, so it comes only for players who have an account, open the panel or open
// the list of public rooms, which is kept in the same place; until then a stand-in takes its place. And while a battle runs nothing is synced, since going through all saves takes longer than a frame has.

import { CAMPAIGN_KEY, Campaign, DESIGNS_KEY } from '../campaign';
import { ASKED_KEY, LEDGER_KEY } from '../account/ledger';
import { peopleDoc, readPeople, savesOf, without } from '../account/people';
import type { AccountState, AccountSyncOptions, Done } from '../account/sync';
import { AccountSync, NAME_KEY } from '../account/sync';
import type { AccountService, CloudSaves, Person, ProviderId, RoomList, SignIn } from '../account/types';
import { letGo } from '../profiles/keys';
import type { Slot } from '../profiles/keys';
import type { Profiles } from '../profiles/profiles';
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
  /** The players who share this device. (Without them there is one.) */
  profiles?: Profiles;
  /** Loads the page anew: it belongs to another player now. */
  restart?: () => void;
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
    update: (uid, change, slot) => this.there().then(s => s.saves.update(uid, change, slot)).then(() => this.calm()),
    erase: (uid) => this.there().then(s => s.saves.erase(uid)),
    drop: (uid, slot, people) => this.there().then(s => s.saves.drop(uid, slot, people)),
    people: (uid) => this.there().then(s => s.saves.people(uid)),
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
    const { profiles } = host;
    this.sync = new AccountSync({
      service: profiles ? { ...this.parts(), saves: savesOf(this.service.saves, profiles, profiles.slot, () => this.restart()) } : this.service, campaign, store, names, settings, stats, scheduler: this.timers, playing: host.playing, onName: host.onName,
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

  private parts(): AccountService { return { signIn: this.service.signIn, saves: this.service.saves, rooms: this.service.rooms }; }
  /** What this page still has to say is not for the place where it was any more. */
  private restart(): void { letGo(); this.host.restart?.(); }

  // ---------------------------------------------------------------- several profiles

  /** Everything of this player is on its way to the account, if it can be: before another one plays. At most `ms`. */
  async flush(ms = 4000): Promise<void> {
    if (this.sync.state.person === null) return;
    this.sync.hidden();
    const end = this.host.scheduler.now() + ms;
    await new Promise<void>((done) => {
      const look = (): boolean => { if (this.sync.state.status === 'syncing' && this.host.scheduler.now() < end) return false; done(); return true; };
      if (look()) return;
      const off = this.sync.subscribe(() => { if (look()) off(); });
      this.host.scheduler.setTimeout(() => { off(); done(); }, ms);
    });
  }
  /** Signs out, as `AccountSync.signOut`, and does for every other profile of the account what that does for the one that plays. */
  async signOut(o: { lose?: boolean; keep?: boolean } = {}): Promise<Done> {
    const { profiles } = this.host, uid = this.person?.uid ?? profiles?.uid ?? null;
    if (!profiles || uid === null || this.sync.state.status === 'foreign') return this.sync.signOut(o);
    const others = profiles.ofAccount(uid).filter(slot => slot !== profiles.slot);
    for (const slot of others) { const sync = this.other(slot), r = await sync.signOut(o); sync.stop(); if (!r.ok) return r; }
    const r = await this.sync.signOut(o);
    if (!r.ok) return r;
    // (Taken off with the account: the list goes back to the one place that is always there.)
    if (!o.keep) for (const slot of others) profiles.drop(slot);
    const mine = profiles.slot;
    profiles.leaveAccount();
    if (!o.keep && mine !== '') { profiles.drop(mine); this.restart(); }
    return r;
  }
  /** Straight from a click. */
  deleteAccount(provider: ProviderId): Promise<Done> {
    const { profiles } = this.host;
    return this.sync.deleteAccount(provider).then((r) => { if (r.ok) profiles?.leaveAccount(); return r; });
  }
  /** Deletes a profile that does not play just now, here and in the account. */
  async dropProfile(slot: Slot): Promise<Done> {
    const { profiles } = this.host, { person } = this;
    if (!profiles || slot === '' || slot === profiles.slot) return { ok: false, code: 'FAILED' };
    const p = profiles.all.find(q => q.slot === slot);
    if (!p) return { ok: true };
    if (p.away || (profiles.uid !== null && profiles.ofAccount(profiles.uid).includes(slot))) {
      // (It would come back from the account at the next sync.)
      if (!person || person.uid !== profiles.uid) return { ok: false, code: 'EXPIRED' };
      if (this.deps.online?.() === false) return { ok: false, code: 'OFFLINE' };
      try {
        await this.service.saves.drop(person.uid, slot, (doc) => {
          const people = readPeople(doc);
          return people && peopleDoc(people.list[slot]?.born === p.born ? without(people, slot) : { ...people, gone: [...people.gone, p.born] });
        });
      } catch (e) { return { ok: false, code: e instanceof AccountError ? e.code : 'FAILED' }; }
    }
    profiles.drop(slot);
    return { ok: true };
  }
  /** Syncing for a profile that does not play: the same rules over its own store, without any say in who is signed in. */
  private other(slot: Slot): AccountSync {
    const profiles = this.host.profiles!, store = profiles.storeOf(slot), { person } = this;
    const signIn: SignIn = { ...this.service.signIn, watch: (fn) => { fn(person); return () => undefined; }, signOut: () => Promise.resolve() };
    const sync = new AccountSync({
      service: { ...this.parts(), signIn, saves: savesOf(this.service.saves, profiles, slot, () => this.restart()) },
      campaign: new Campaign(store, this.host.campaign.ids), store, names: store, settings: new SettingsBook(store), stats: new StatsBook(store), scheduler: this.host.scheduler,
      ...(this.deps.online ? { online: this.deps.online } : {}), ...(this.deps.lock ? { lock: this.deps.lock } : {}),
    });
    sync.start();
    return sync;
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
    try { if ((this.host.profiles?.uid ?? null) !== null || this.host.store.get(LEDGER_KEY) !== null || this.host.store.get(ASKED_KEY) !== null) this.load(); } catch { /* the storage is blocked: no account here */ }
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
