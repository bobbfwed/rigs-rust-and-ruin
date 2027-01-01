// Keeps the saves of this device and those of the player's account the same: when it syncs, what the page can say about it, and signing in and out.
// What is decided about the saves is in merge.ts and ledger.ts. No DOM; the page tells it what happens. How it works: docs/accounts.md.

import type { Campaign } from '../campaign';
import { CAMPAIGN_KEY, DESIGNS_KEY } from '../campaign';
import type { Scheduler } from '../session/scheduler';
import { realScheduler } from '../session/scheduler';
import type { KeyStore } from '../session/store';
import type { SettingsBook } from '../settings';
import { PARTS, SETTINGS_KEY } from '../settings';
import type { StatsBook } from '../stats';
import { STATS_KEY } from '../stats';
import type { Asked, Copy, Ledger, PartTexts, Versions } from './ledger';
import { ASKED_KEY, ITEMS, LEDGER_KEY, NAME, canWait, entryFor, hereOf, isCount, keyOf, loadLedger, newLedger, note, pendingOf, resultsMark, saveAsked, saveLedger, statsMark, versionName } from './ledger';
import type { Introduced, Merged } from './merge';
import { hasSaves, introduce, isEmpty, mergeSaves, noteSince, readName, renamed, settle, withSeen } from './merge';
import type { AccountErrorCode, AccountService, CloudDocs, Person, ProviderId } from './types';
import { AccountError } from './types';

/** Where the player's name is (the same as in src/app/controller.ts; a test compares them). */
export const NAME_KEY = 'rrr.name';

const MINUTE = 60_000;
/** After a change by the player it is written down, and sent unless it can wait (`canWait`). */
const QUIET_MS = 3000;
/** Last builds and settings change all the time, and the free limit is for all players together: for these alone it asks so long after the last request. */
const BUILDS_MS = MINUTE;
/** When the page is shown again: not more often than this. */
const SHOWN_MS = 30_000;
/** After one error, after two, and so on. */
const AGAIN_MS = [MINUTE, 2 * MINUTE, 5 * MINUTE, 15 * MINUTE] as const;
/** When the free limit of the service is used up. */
const FULL_MS = 60 * MINUTE;

/**
 * out: nobody is signed in. unknown: somebody was, and the service has not answered yet. waiting: it did not work, see `error`. expired: this is the
 * copy of an account, and the player has to sign in again. foreign: the copy on this device is another person's, and nothing happens until the
 * player decides (`replaceForeign`, `leaveForeign`). erased: the saves in the account are deleted, or may be; nothing is sent there until
 * the player decides (`deleteAccount` once more, `keepAccount`, or `signOut`).
 */
export type AccountStatus = 'out' | 'unknown' | 'syncing' | 'synced' | 'waiting' | 'expired' | 'foreign' | 'erased';
export interface AccountState {
  status: AccountStatus;
  person: Person | null;
  /** When this device last heard from the account; null: never. */
  syncedAt: number | null;
  /** What went wrong the last time, and when it is tried again (null: not by itself). */
  error: { code: AccountErrorCode; nextTry: number | null } | null;
  /** Designs in the account that have no room on this device. */
  waitingRigs: number;
  /** There is something here that the account does not have yet. (Not said of statistics alone: they wait for the end of the match.) */
  dirty: boolean;
}
/**
 * UNSYNCED: something would be lost, `why` it could not be synced (null: it was changed in the last moment, or there is no room for it in the account).
 * UNCHECKED: nobody is signed in, or the account did not answer, so nobody knows whether the account still has the saves of this device; it is for the player to say what becomes of them.
 * EMPTY: the account has no saves that could take the place of those on this device.
 */
export type Done = { ok: true } | { ok: false; code: AccountErrorCode | 'UNCHECKED' | 'EMPTY' } | { ok: false; code: 'UNSYNCED'; why: AccountErrorCode | null };

export interface AccountSyncOptions {
  service: AccountService;
  campaign: Campaign;
  /** The store of the campaign; the ledger is there, too. */
  store: KeyStore;
  /** The store of the player's name. */
  names: KeyStore;
  /** The player's settings, in the store of the campaign. (They tell the page by themselves when something came from the account.) */
  settings: Pick<SettingsBook, 'partText' | 'take' | 'refresh'>;
  /** The player's statistics, in the same store. */
  stats: Pick<StatsBook, 'text' | 'take' | 'refresh'>;
  scheduler?: Scheduler;
  online?: () => boolean;
  /** Runs it when no other tab is at it, and waits for that if need be. */
  lock?: <T>(run: () => Promise<T>) => Promise<T>;
  /** The mission whose last build must not be replaced now. The page calls `missionOver` when it is over. */
  playing?: () => string | null;
  /** The name on the device is another one now ('': none). */
  onName?: (name: string) => void;
}

/** A request on its way. When it is `over`, nothing it brings has any effect. */
interface Attempt { over: boolean; stop: () => void }
interface Look { ledger: Ledger | 'newer' | null; copy: Copy; versions: Versions | null }

const codeOf = (e: unknown): AccountErrorCode => (e instanceof AccountError ? e.code : 'FAILED');
const OK: Done = { ok: true };
/** Of a sync. Null: all went well. */
type Outcome = AccountErrorCode | 'EMPTY' | null;

export class AccountSync {
  private readonly sched: Scheduler;
  private readonly listeners = new Set<() => void>();
  private now_: AccountState = { status: 'out', person: null, syncedAt: null, error: null, waitingRigs: 0, dirty: false };
  private unwatch: (() => void) | null = null;

  private person: Person | null = null;
  /** The service has said who is signed in. */
  private answered = false;
  /** It wants this person to sign in again. */
  private expired = false;
  /** Whose copy it was when this page last looked. */
  private owner: string | null = null;
  private error: AccountState['error'] = null;
  private errors = 0;
  /** No request by itself before this time. */
  private hold = 0;
  private lastTry: number | null = null;

  /** What the account does not have, and what of it was tried and has to wait (no room, or a newer version of the game keeps the document). */
  private pending: string[] = [];
  private tried = new Set<string>();
  /** The mission whose build in the account was not taken because it was being played. */
  private heldBack: string | null = null;

  private turn: Promise<unknown> = Promise.resolve();
  private running: Promise<unknown> | null = null;
  private attempt: Attempt | null = null;
  /** After this request at once the next one: the page may not live much longer. */
  private again = false;
  /** Signing out, or deleting the account. */
  private leaving = false;
  /** The account that is being deleted (also in the ledger, unless the store is full). */
  private erasing: string | null = null;
  /** This class is changing the campaign itself. */
  private busy = false;
  private looseName = false;
  /** Designs of this page were not in the store when it last looked. */
  private loose = false;
  /** Keys of the designs that the page had when it last looked. */
  private had: ReadonlySet<string> = new Set();
  private quiet: unknown = null;
  private retry: unknown = null;
  /** For what can wait. */
  private late: unknown = null;

  constructor(private readonly o: AccountSyncOptions) { this.sched = o.scheduler ?? realScheduler; }

  get state(): AccountState { return this.now_; }
  /** Called after every change of `state`; the result ends it. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  // ---------------------------------------------------------------- what the page tells

  /** Once, before the player can do anything. */
  start(): void {
    if (this.unwatch) return;
    this.look();
    this.emit();
    this.unwatch = this.o.service.signIn.watch(person => this.meet(person, false));
  }
  stop(): void {
    this.unwatch?.();
    this.unwatch = null;
    this.attempt?.stop();
    this.clearTimers();
  }

  /** The page is visible again. */
  shown(): void {
    this.look();
    const last = Math.max(this.lastTry ?? -Infinity, this.now_.syncedAt ?? -Infinity), now = this.sched.now();
    // (A last time that lies ahead comes from a clock that was put right.)
    if (this.mayAsk() && (now - last >= SHOWN_MS || now < last)) void this.sync();
    else if (this.fresh().length > 0) this.soon();
    this.emit();
  }
  /** The page is hidden, perhaps for good. */
  hidden(): void {
    if (!this.person && this.owner === null) return;
    this.look();
    if (this.fresh().length > 0 && !this.expired) this.atOnce();
    this.emit();
  }
  /** The player has ended a mission, and `playing` says so already; or a match is over, or left, and its statistics are counted. */
  missionOver(): void {
    if (!this.person && this.owner === null) return;
    this.look();
    if ((this.fresh().length > 0 || this.waitsForMission()) && !this.error) this.atOnce();
    this.emit();
  }
  private atOnce(): void {
    if (!this.mayAsk()) return;
    this.again = this.running !== null;
    void this.sync();
  }
  networkBack(): void { if (this.mayAsk()) void this.sync(); }
  /** The player has changed something: progress, a build, a design, the name, or a setting. May be called too often. */
  changed(): void {
    if (this.busy || (!this.person && this.owner === null)) return;
    // (The store did not take everything. What it has now is written down at once: later nobody could tell a design that never fitted from a deleted one.)
    if (this.loose) this.look();
    this.soon();
  }
  /** Another tab has written something with a key of this game. */
  storageChanged(): void {
    // (Quiet: two tabs that each have something the full store does not take would else wake each other for ever.)
    this.look(true);
    this.emit();
  }

  // ---------------------------------------------------------------- what the player does

  /** Straight from a click. */
  signIn(provider: ProviderId): Promise<Done> {
    // (Nothing may be awaited before this, or the browser blocks the window.)
    return this.o.service.signIn.signIn(provider).then(person => { this.meet(person, true); return OK; }, this.no);
  }

  /**
   * Signs out and takes the player's copy off this device. Refuses if something would be lost by that, or might be (UNSYNCED, UNCHECKED), unless the player
   * has said what they want: `lose` it, or `keep` it here as the copy of a player without an account.
   */
  signOut({ lose = false, keep = false }: { lose?: boolean; keep?: boolean } = {}): Promise<Done> {
    const told = lose || keep;
    if (told) this.attempt?.stop();
    return this.leave(async () => {
      if (!this.person && this.owner === null) return OK;
      this.look();
      if (!told && !this.person) return { ok: false, code: 'UNCHECKED' };
      let why: Outcome = null;
      // Also if there is nothing to send: the account may have been deleted on another device, and then this copy is the only one.
      if (!told && this.ownCopy()) { why = await this.syncNow(false, null); this.look(); }
      const own = this.ownCopy();
      if (own && !told && this.pending.length > 0) return { ok: false, code: 'UNSYNCED', why: why === 'EMPTY' ? null : why };
      // No answer, whatever the reason: nobody knows whether the account still has what is here.
      if (own && !told && why !== null && why !== 'EMPTY') return { ok: false, code: 'UNCHECKED' };
      if (this.person) {
        await this.o.service.signIn.signOut();
        this.person = null;
        this.look();
        // (Changed while the service was at it: the copy stays, as after a sign-in that has run out.)
        if (own && !told && this.pending.length > 0) return { ok: false, code: 'UNSYNCED', why: null };
      }
      if (keep) this.dropLedger();
      else if (own) this.clearCopy();
      else if (this.erased()) this.dropLedger();
      return OK;
    });
  }

  /**
   * 'foreign': the account's saves take the place of those on this device. These are only touched once the others are here, and not at all if there are none
   * (EMPTY): after an account was deleted and made anew this may be the only copy.
   */
  replaceForeign(): Promise<Done> { return this.foreign(() => this.syncNow(true, null)); }
  /** 'foreign': the saves on this device go into the account that is signed in, as at the first time on a device. (What fails now is tried again by itself.) */
  adoptForeign(): Promise<Done> {
    return this.foreign(() => {
      this.look();
      if (this.person && this.owner !== null && this.owner !== this.person.uid) this.dropLedger();
      return this.syncNow(false, null);
    });
  }
  private foreign(run: () => Promise<Outcome>): Promise<Done> {
    if (this.now_.status !== 'foreign') return Promise.resolve(OK);
    const done = this.inTurn(async (): Promise<Done> => { const why = await run(); return why ? { ok: false, code: why } : OK; }).catch(this.no);
    this.running = done;
    this.emit();
    return done.finally(() => { this.running = null; this.emit(); });
  }
  /** 'foreign': the copy on this device stays as it is, and who is signed in is signed out again. */
  leaveForeign(): Promise<Done> { return this.now_.status === 'foreign' ? this.signOut() : Promise.resolve(OK); }

  /** Loads what the window of `deleteAccount` needs, when the page offers the button. */
  prepareWindow(): void { try { this.o.service.signIn.prepare?.(); } catch { /* then the click loads it */ } }
  /** Straight from a click. Deletes the saves in the account, and then the account. The copy on this device stays. */
  deleteAccount(provider: ProviderId): Promise<Done> {
    const person = this.person;
    if (!person) return Promise.resolve({ ok: false, code: 'EXPIRED' });
    return this.o.service.signIn.confirm(provider).then(() => this.leave(async () => {
      if (this.person?.uid !== person.uid) return { ok: false, code: 'EXPIRED' };
      if (this.o.online?.() === false) return { ok: false, code: 'OFFLINE' };
      const { ledger } = this.look();
      const own = ledger === null || (ledger !== 'newer' && ledger.uid === person.uid);
      // From here on nothing may bring the saves back there, whatever goes wrong and whichever tab is asked.
      this.erasing = person.uid;
      if (own) { saveLedger(this.o.store, { ...(ledger ?? newLedger(person.uid)), erased: true }); this.look(); }
      try {
        await this.o.service.saves.erase(person.uid);
        await this.o.service.signIn.deletePerson();
      } catch (e) {
        this.error = { code: codeOf(e), nextTry: null };
        throw e;
      }
      this.person = this.erasing = null;
      if (own) this.dropLedger();
      return OK;
    }), this.no);
  }
  /** 'erased': the account shall stay after all, and gets the saves of this device again. */
  async keepAccount(): Promise<Done> {
    const { ledger } = this.look();
    if (!this.person || !this.erased()) return OK;
    this.erasing = null;
    if (ledger && ledger !== 'newer' && ledger.erased) {
      // (No sync has ended here yet, so what the account may still have is not known.)
      if (ledger.synced === 0 || ledger.first) this.dropLedger();
      else if (!saveLedger(this.o.store, { ...ledger, erased: false, filled: false })) return { ok: false, code: 'FAILED' };
    }
    this.error = null;
    this.look();
    await this.sync();
    return this.error ? { ok: false, code: (this.error as { code: AccountErrorCode }).code } : OK;
  }

  // ---------------------------------------------------------------- who is signed in

  private readonly no = (e: unknown): Done => ({ ok: false, code: codeOf(e) });

  private meet(person: Person | null, signedIn: boolean): void {
    const same = this.answered && this.person?.uid === person?.uid, again = signedIn && (this.expired || this.error !== null);
    this.answered = true;
    this.person = person;
    if (!same || again) {
      this.attempt?.stop();
      this.clearTimers();
      this.error = null;
      this.errors = this.hold = 0;
      this.expired = false;
    }
    if (this.leaving) return;
    const { ledger } = this.look();
    // The account is deleted, or was about to be: the copy is that of a player without one.
    if (ledger && ledger !== 'newer' && ledger.erased && ledger.uid !== person?.uid) this.dropLedger();
    if (person && (!same || again)) void this.sync();
    this.emit();
  }

  /** One thing after the other, in this page and in all tabs. */
  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const lock = this.o.lock ?? (<R>(go: () => Promise<R>): Promise<R> => go());
    const done = this.turn.then(() => lock(run));
    this.turn = done.catch(() => undefined);
    return done;
  }
  private leave(run: () => Promise<Done>): Promise<Done> {
    return this.inTurn(async () => {
      this.leaving = true;
      this.clearTimers();
      this.emit();
      try { return await run(); } catch (e) { return this.no(e); } finally {
        this.leaving = false;
        this.look();
        this.emit();
        // (Still signed in: what waits is not forgotten.)
        if (this.fresh().length > 0 && this.mayAsk()) this.soon();
      }
    }).catch(this.no);
  }

  // ---------------------------------------------------------------- the copy on this device

  private copy(): Copy {
    let name: string | null = null;
    try { name = readName(this.o.names.get(NAME_KEY)); } catch { /* blocked */ }
    const copy = this.o.campaign.copy(), had = this.had, settings: PartTexts = {};
    // (As with the name, what counts is what is stored: this page may not have heard yet what another tab has changed.)
    this.o.settings.refresh();
    this.o.stats.refresh();
    for (const p of PARTS) { const text = this.o.settings.partText(p); if (text !== null) settings[p] = text; }
    this.loose = copy.loose.designs;
    this.had = new Set(copy.designs.map(d => keyOf(d.name)));
    return { ...copy, name, looseName: this.looseName, settings, stats: this.o.stats.text(), had };
  }

  /**
   * Reads everything again, since other tabs write it, too, and writes down what the player has changed. If the copy is no longer whose it was,
   * another tab has signed out: what this page still knows of it is forgotten. `quiet`: see `note`.
   */
  private look(quiet = false): Look {
    // (First, because it may tell the page, and that may lead back here.)
    this.o.settings.refresh();
    this.o.stats.refresh();
    const found = loadLedger(this.o.store);
    if (found !== 'newer') {
      const owner = found?.uid ?? null, was = this.owner;
      this.owner = owner;
      if (was !== null && was !== owner) { this.attempt?.stop(); this.startOver(); }
    }
    if (found === null && !this.person) { this.pending = []; return { ledger: null, copy: this.copy(), versions: null }; }
    const copy = this.copy();
    if (found === 'newer' || found === null || found.first) {
      // (Before the first sync all of it is new.)
      this.pending = pendingOf(note(copy, newLedger(''), 0).versions, newLedger(''), copy);
      return { ledger: found, copy, versions: null };
    }
    const { ledger, versions } = note(copy, found, this.sched.now(), quiet);
    saveLedger(this.o.store, ledger);
    this.pending = pendingOf(versions, ledger, copy);
    return { ledger, copy, versions };
  }

  /** What is new since it was last tried. */
  private fresh(): string[] { return this.pending.filter(p => !this.tried.has(p)); }
  private readLedger(): Ledger | null { const l = loadLedger(this.o.store); return l === 'newer' ? null : l; }
  private erased(): boolean { return this.readLedger()?.erased === true || (this.erasing !== null && this.erasing === this.person?.uid); }
  /** The copy is that of who is signed in, or was. */
  private ownCopy(): boolean { return this.owner !== null && !this.erased() && (!this.person || this.person.uid === this.owner); }

  private startOver(): void {
    this.looseName = false;
    // (Also what the store did not take, and is only in the memory of this page.)
    for (const key of [LEDGER_KEY, ASKED_KEY, SETTINGS_KEY, STATS_KEY]) this.o.store.forget?.(key);
    this.o.settings.refresh();
    // (Numbers that a full store never took are only in the book, which sees no change in the store then. What is stored now may be the next person's already.)
    if (this.o.store.get(STATS_KEY) === null) this.o.stats.take(null); else this.o.stats.refresh();
    this.o.names.forget?.(NAME_KEY);
    this.had = new Set();
    this.tried.clear();
    this.heldBack = null;
    this.quietly(() => this.o.campaign.restart());
    this.o.onName?.(this.copy().name ?? '');
  }
  private quietly(run: () => void): void {
    const was = this.busy;
    this.busy = true;
    try { run(); } finally { this.busy = was; }
  }
  /** The saves first: a ledger without them is taken for a device that has lost them, but saves without a ledger for those of whoever signs in next. */
  private clearCopy(): void {
    this.o.store.remove(CAMPAIGN_KEY);
    this.o.store.remove(DESIGNS_KEY);
    this.o.names.remove(NAME_KEY);
    this.o.settings.take({ sound: null, keys: null, pad: null, touch: null });
    this.o.stats.take(null);
    this.dropLedger();
    this.startOver();
  }
  private dropLedger(): void {
    this.o.store.remove(LEDGER_KEY);
    this.o.store.remove(ASKED_KEY);
    this.owner = this.erasing = null;
    this.pending = [];
    this.tried.clear();
  }

  // ---------------------------------------------------------------- syncing

  private mayAsk(): boolean { return this.person !== null && !this.leaving && !this.erased() && this.sched.now() >= this.hold && (this.owner === null || this.owner === this.person.uid); }

  private sync(): Promise<unknown> {
    if (this.running) return this.running;
    const seen = this.readLedger()?.synced ?? 0;
    this.running = this.inTurn(() => this.syncNow(false, seen)).catch(e => { this.failed(codeOf(e)); }).finally(() => {
      this.running = null;
      const again = this.again;
      this.again = false;
      if (this.fresh().length > 0 && !this.error && this.mayAsk()) { if (again) void this.sync(); else this.soon(); }
      this.emit();
    });
    this.emit();
    return this.running;
  }

  /** Only while it is this page's turn. Null: all went well, or there is nothing to do. `seen`: the last sync when this one was asked for; another one since then is as good. */
  private async syncNow(replace: boolean, seen: number | null): Promise<Outcome> {
    const { ledger, copy, versions } = this.look(), person = this.person;
    if (!person) return null;
    this.clearTimers();
    if (ledger === 'newer') return this.failed('FAILED');
    if (this.erased() || (ledger && ledger.uid !== person.uid && !replace)) return null;
    const start = this.sched.now();
    if (seen !== null && ledger && !ledger.first && ledger.synced !== seen && this.fresh().length === 0 && this.heldBack === null) return this.succeeded();
    if (this.o.online?.() === false) return this.failed('OFFLINE');

    const { ids } = this.o.campaign, playing = this.o.playing?.() ?? null;
    this.lastTry = start;
    const old = replace || ledger?.first ? null : ledger, mine: Copy = replace ? nothingOf(copy) : copy;
    // (The answer may be lost. Then this is how the device knows its own rigs again.)
    const asked = replace ? null : saveAsked(this.o.store, person.uid, mine, old ? versions : null);
    let docs: CloudDocs = {}, known: Introduced | null = null, sending = versions, gone = false, empty = false;
    let stopped = (): void => undefined;
    const stop = new Promise<void>(r => { stopped = r; });
    const attempt: Attempt = { over: false, stop: () => { attempt.over = true; stopped(); } };
    this.attempt = attempt;
    // May be called more than once, and works from the copy as it was at the start. What the player does meanwhile is found in `apply`.
    const change = (found: CloudDocs): CloudDocs => {
      docs = {};
      gone = old?.filled === true && isEmpty(found);
      empty = replace && !hasSaves(found);
      if (attempt.over || gone || empty) return {};
      known = old ? null : introduce(mine, found, start, asked);
      let from = mine;
      if (known) {
        from = renamed(mine, known.names, found);
        sending = known.versions = noteSince(from, known, start);
      } else ({ copy: from, versions: sending } = settle(mine, versions!, found, asked));
      const { write } = mergeSaves(from, sending!, found, ids, playing);
      docs = { ...found, ...write };
      return write;
    };
    try {
      await Promise.race([this.o.service.saves.update(person.uid, change), stop]);
    } catch (e) {
      return attempt.over ? null : this.failed(codeOf(e));
    } finally {
      if (this.attempt === attempt) this.attempt = null;
    }
    // Signed out meanwhile, here or in another tab, or signed in as somebody else, or the account is being deleted.
    const current = this.look().ledger;
    if (attempt.over || current === 'newer' || this.person?.uid !== person.uid || (current?.uid ?? null) !== (ledger?.uid ?? null) || this.erased()) return null;
    if (gone) {
      // Another device has deleted them. This one does not bring them back by itself.
      this.erasing = person.uid;
      if (current) saveLedger(this.o.store, { ...current, erased: true });
      return null;
    }
    if (empty) return 'EMPTY';
    const sent = namesOf(sending!, mine);
    if (replace) this.clearCopy();
    if (!this.apply(person.uid, docs, known, asked, start)) return this.failed('FAILED');
    this.tried = new Set(this.pending.filter(p => sent.has(p)));
    return this.succeeded();
  }
  private succeeded(): null {
    this.error = null;
    this.errors = this.hold = 0;
    this.expired = false;
    return null;
  }

  /**
   * Brings what the account has now into the copy as it is now. The same rules once more: so nothing the player has done during the request is lost.
   * The page may be closed after each of the steps. False: the ledger cannot be kept, and then the device stays as it was.
   */
  private apply(uid: string, docs: CloudDocs, known: Introduced | null, asked: Asked | null, start: number): boolean {
    const { store, campaign } = this.o, now = this.sched.now(), found = this.readLedger();
    let copy = this.copy(), old = found && !found.first ? found : newLedger(uid), versions: Versions;
    if (known) {
      copy = renamed(copy, known.names, docs);
      versions = noteSince(copy, known, now);
    } else {
      ({ ledger: old, versions } = note(copy, old, now));
      ({ copy, versions } = settle(copy, versions, docs, asked));
    }
    const playing = this.o.playing?.() ?? null;
    const m = mergeSaves(copy, versions, docs, campaign.ids, playing);

    // 1. What is about to be written. At the first time that is not for the rules (a page that is closed now starts from the beginning, which loses nothing):
    //    it says whose copy this will be, and holds the room for the ledger. Saves of an account must never lie here without the name of their owner.
    const done = { synced: Math.max(now, start, 1), filled: !isEmpty(docs), waiting: m.waiting };
    if (!saveLedger(store, { ...ledgerAfter(old, m, null), ...(known ? { ...done, first: true, results: resultsMark(m.progress), stats: statsMark({ ...copy, stats: m.stats }) } : {}) })) return false;
    // 2. The saves.
    this.quietly(() => campaign.take(m.progress, m.designs));
    const renamedTo = m.name !== null && m.name !== copy.name ? m.name : null;
    if (renamedTo !== null) { try { this.looseName = !this.o.names.set(NAME_KEY, renamedTo); } catch { this.looseName = true; } }
    const parts = PARTS.filter(p => m.settings[p] !== undefined && m.settings[p] !== copy.settings[p]);
    if (parts.length > 0) this.o.settings.take(Object.fromEntries(parts.map(p => [p, m.settings[p]])));
    if (m.stats !== null && m.stats !== copy.stats) this.o.stats.take(m.stats);
    // 3. That they are there.
    const after = this.copy();
    const ledger: Ledger = {
      ...ledgerAfter(old, m, after), ...done, first: false, results: m.resultsThere ? resultsMark(after.progress) : old.results, stats: m.statsThere ? statsMark(after) : old.stats,
    };
    const kept = saveLedger(store, ledger);
    if (kept && store.get(ASKED_KEY) !== null) store.remove(ASKED_KEY);
    this.owner = this.readLedger()?.uid ?? null;
    this.pending = pendingOf(m.versions, ledger, after);
    this.heldBack = m.heldBack ? playing : null;
    if (renamedTo !== null) this.o.onName?.(renamedTo);
    return kept;
  }

  private failed(code: AccountErrorCode): AccountErrorCode {
    this.clearTimers();
    if (code === 'EXPIRED') {
      this.expired = true;
      this.error = { code, nextTry: null };
      return code;
    }
    const wait = code === 'FULL' ? FULL_MS : AGAIN_MS[Math.min(this.errors, AGAIN_MS.length - 1)]!, nextTry = this.sched.now() + wait;
    this.errors++;
    this.error = { code, nextTry };
    this.hold = code === 'FULL' ? nextTry : 0;
    this.retry = this.sched.setTimeout(() => { this.retry = null; this.hold = 0; if (this.mayAsk()) void this.sync(); }, wait);
    return code;
  }

  /** Once the player has stopped changing things for a moment. */
  private soon(): void {
    if (this.quiet !== null) this.sched.clearTimeout(this.quiet);
    this.quiet = this.sched.setTimeout(() => {
      this.quiet = null;
      this.lookAndSend();
    }, QUIET_MS);
  }
  private lookAndSend(): void {
    this.look();
    const fresh = this.fresh().filter(p => !isCount(p));
    // (After an error the next try has its time already.)
    if (this.mayAsk() && !this.error) {
      if (this.waitsForMission() || fresh.some(p => !canWait(p))) void this.sync();
      else if (fresh.length > 0) this.sendLater();
    }
    this.emit();
  }
  private sendLater(): void {
    if (this.late !== null) return;
    const now = this.sched.now(), last = Math.max(this.lastTry ?? 0, this.readLedger()?.synced ?? 0);
    if (last > now || now - last >= BUILDS_MS) { void this.sync(); return; }
    // (Another tab may have asked meanwhile. Then the minute begins anew.)
    this.late = this.sched.setTimeout(() => { this.late = null; this.lookAndSend(); }, last + BUILDS_MS - now);
  }
  private waitsForMission(): boolean { return this.heldBack !== null && this.heldBack !== (this.o.playing?.() ?? null); }
  private clearTimers(): void {
    for (const t of [this.quiet, this.retry, this.late]) if (t !== null) this.sched.clearTimeout(t);
    this.quiet = this.retry = this.late = null;
  }

  // ---------------------------------------------------------------- for the page

  private status(): AccountStatus {
    if (this.leaving) return 'syncing';
    if (!this.answered) return this.owner === null ? 'out' : 'unknown';
    if (!this.person) return this.owner === null ? 'out' : 'expired';
    if (this.running) return 'syncing';
    if (this.owner !== null && this.owner !== this.person.uid) return 'foreign';
    if (this.erased()) return 'erased';
    if (this.expired) return 'expired';
    // (Not once yet: it is about to begin.)
    return this.error ? 'waiting' : this.owner === null || this.readLedger()?.first ? 'syncing' : 'synced';
  }
  private emit(): void {
    const ledger = this.readLedger();
    const next: AccountState = { status: this.status(), person: this.person, syncedAt: (!ledger?.first && ledger?.synced) || null, error: this.error, waitingRigs: ledger?.waiting ?? 0, dirty: this.pending.some(p => !isCount(p)) };
    if (JSON.stringify(next) === JSON.stringify(this.now_)) return;
    this.now_ = next;
    for (const listener of [...this.listeners]) listener();
  }
}

/** The ledger once `m` is on the device. `after`: the copy then, which knows what the store did not take; null: it is not written yet. */
function ledgerAfter(old: Ledger, m: Merged, after: Copy | null): Ledger {
  const entries: Ledger['entries'] = { builds: new Map(), designs: new Map(), profile: new Map() }, there = after && hereOf(after).profile.marks;
  for (const kind of ITEMS) {
    // (Whether the store took the settings is seen from what is in it now.)
    const loose = (key: string): boolean => !after || (kind === 'builds' ? after.loose.builds.includes(key) : kind === 'designs' ? after.loose.designs
      : key === NAME ? after.looseName : there?.get(key) !== m.versions.profile.get(key)?.mark);
    if (!m.read[kind]) for (const [key, e] of old.entries[kind]) entries[kind].set(key, e);
    for (const key of m.skipped[kind]) { const e = old.entries[kind].get(key); if (e) entries[kind].set(key, e); }
    for (const [key, v] of m.versions[kind]) { const e = entryFor(old.entries[kind].get(key), v, loose(key)); if (e) entries[kind].set(key, e); }
  }
  return { ...old, entries: withSeen(entries, m.seen) };
}
/** The names `pendingOf` would give to what was sent. */
function namesOf(versions: Versions, copy: Copy): Set<string> {
  return new Set([...ITEMS.flatMap(kind => [...versions[kind]].map(([key, v]) => versionName(kind, key, v))), `results ${resultsMark(copy.progress)}`, `stats ${statsMark(copy)}`]);
}
/** A device without any saves. */
const nothingOf = (copy: Copy): Copy => ({ ...copy, progress: { missions: {} }, designs: [], known: false, unread: { builds: [], designs: [] }, name: null, settings: {}, stats: null });
