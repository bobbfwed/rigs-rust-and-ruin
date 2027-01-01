// The list of public rooms as the page uses it (docs/public-rooms.md): looking at it, and keeping the own room in it. The service is free
// up to a number of reads and writes a day for all players together, so the list is asked for only while it is on the screen, and the
// room is written down only when something about it changed, and as a sign of life. No DOM here.

import type { AccountErrorCode, FoundRoom, ListedRoom, RoomList } from '../account/types';
import { AccountError } from '../account/types';
import { readRoom } from '../account/roomList';
import type { Room } from '../session/room';
import type { Scheduler } from '../session/scheduler';
import type { KeyStore } from '../session/store';

/** A host's page says so often that it is still there. */
export const SIGN_MS = 90_000;
/** After so long without a sign a room is taken for gone: two may be lost, or late because the page is in the background. */
export const STALE_MS = 4 * 60_000;
/** While it is on the screen the list is asked for again so often ... */
export const LOOK_MS = 20_000;
/** ... and after so many times less often, because somebody may have walked away ... */
export const LOOKS_MOST = 15;
export const SLOW_LOOK_MS = 60_000;
/** ... and so long after the last press, or after the list was opened, not at all. */
export const LOOK_FOR_MS = 60 * 60_000;
/** The button does not ask more often than this. */
export const PRESS_MS = 2_000;
/** Changes of the own room are written down this far apart. */
export const PUT_GAP_MS = 5_000;
/** After a failure the own room is tried again: soon if the network was away, later if the service refuses. */
export const RETRY_MS = 30_000;
export const REFUSED_MS = 10 * 60_000;
/** A lobby in which nothing has changed for this long is taken out of the list: its page may be forgotten, and would write all day. */
export const IDLE_MS = 60 * 60_000;

const codeOf = (e: unknown): AccountErrorCode => (e instanceof AccountError ? e.code : 'FAILED');

// ── Looking ────────────────────────────────────────────────────────────────────

export interface Found {
  /** Rooms that can be joined: those that were shown already where they were, then the others, the newest sign of life first. */
  rooms: readonly FoundRoom[];
  /** How many run another version of the game. */
  others: number;
  /** Something was found out already; until then there is nothing to show. */
  known: boolean;
  asking: boolean;
  error: AccountErrorCode | null;
  /** It does not ask by itself any more, until somebody presses the button. */
  resting: boolean;
}

export interface FinderDeps {
  list: RoomList;
  app: string;
  sched: Scheduler;
  /** The time as the service has it, about: the clock of a device may be wrong. */
  serverNow: () => Promise<number>;
  /** Downloads the service if need be; resolves when it can be asked, rejects when it cannot be loaded. */
  ready: () => Promise<void>;
  /** The page can be seen. */
  shown: () => boolean;
  changed: () => void;
}

export class RoomFinder {
  found: Found = { rooms: [], others: 0, known: false, asking: false, error: null, resting: false };
  private open = false;
  private timer: unknown = null;
  private looks = 0;
  /** When the list was opened, or the button last pressed. */
  private since = 0;
  private lastAsked = -Infinity;
  private round = 0;

  constructor(private readonly deps: FinderDeps) {}

  /** The list is on the screen. */
  start(): void {
    if (this.open) return;
    this.open = true;
    this.looks = 0;
    this.since = this.deps.sched.now();
    // (Going out and in again does not ask again: what was found a moment ago still stands.)
    const wait = this.lastAsked + LOOK_MS - this.deps.sched.now();
    if (this.found.known && wait > 0) { this.found = { ...this.found, resting: false }; this.again(wait); } else void this.ask();
  }
  stop(): void {
    this.open = false;
    this.round++;
    this.stopTimer();
    if (this.found.asking) { this.found = { ...this.found, asking: false }; this.lastAsked = -Infinity; }
  }
  /** The button. */
  press(): void {
    if (!this.open || this.found.asking || this.deps.sched.now() - this.lastAsked < PRESS_MS) return;
    this.looks = 0;
    this.since = this.deps.sched.now();
    void this.ask();
  }
  /** The page can be seen again, after the time to ask had come. */
  look(): void { if (this.open && this.timer === null && !this.found.asking && !this.found.resting) void this.ask(); }
  private again(ms: number): void {
    this.timer = this.deps.sched.setTimeout(() => { this.timer = null; if (this.deps.shown()) void this.ask(); }, ms);
  }

  private stopTimer(): void { this.deps.sched.clearTimeout(this.timer); this.timer = null; }

  private async ask(): Promise<void> {
    const round = ++this.round, { sched } = this.deps;
    this.stopTimer();
    this.lastAsked = sched.now();
    this.found = { ...this.found, asking: true, resting: false };
    this.deps.changed();
    let next: Partial<Found>;
    try {
      const [now] = await Promise.all([this.deps.serverNow(), this.deps.ready()]);
      if (round !== this.round) return;
      const all = (await this.deps.list.find(now - STALE_MS)).map(readRoom).filter((r): r is FoundRoom => r !== null && now - r.at < STALE_MS);
      // (Two entries with one code both stay: after a hand-over there is one of each host, and somebody may have written down another's room
      // falsely. Which one is right cannot be told from here, and both lead into the real room; to leave one out could hide it.)
      // The list comes anew by itself: a room that is shown stays where it is, or its Join would change hands just as somebody presses it.
      const was = this.found.rooms, place = (r: FoundRoom): number => { const i = was.findIndex(o => o.code === r.code && o.host === r.host); return i < 0 ? was.length : i; };
      const rooms = all.filter(r => r.app === this.deps.app).map((r, i) => ({ r, i, at: place(r) })).sort((a, b) => a.at - b.at || a.i - b.i).map(x => x.r);
      const others = new Set(all.filter(r => r.app !== this.deps.app && !rooms.some(o => o.code === r.code)).map(r => r.code)).size;
      next = { rooms, others, error: null };
    } catch (e) { next = { rooms: [], others: 0, error: codeOf(e) }; }
    if (round !== this.round) return;
    this.looks++;
    // (A service that refuses is not asked again by itself: that would only use up more.)
    const gap = this.looks < LOOKS_MOST ? LOOK_MS : SLOW_LOOK_MS;
    const resting = sched.now() + gap - this.since > LOOK_FOR_MS || (next.error != null && next.error !== 'OFFLINE');
    this.found = { ...this.found, ...next, known: true, asking: false, resting };
    if (!resting) this.again(gap);
    this.deps.changed();
  }
}

// ── The own room ───────────────────────────────────────────────────────────────

/** Null: no public room of this page that belongs in the list. signed-out: it would, but there the host needs an account. idle: taken out after IDLE_MS. */
export type ListingState = 'listed' | 'idle' | 'sending' | 'signed-out' | 'full' | 'failed' | null;

export interface ListingDeps {
  list: RoomList;
  sched: Scheduler;
  uid: () => string | null;
  /** Remembers that something of this device stands in the list, in case the page goes before it is taken out. */
  store: KeyStore;
  changed: () => void;
}
export const LISTED_KEY = 'rrr.listed';

/** What the list says about a room, or null when it does not belong there (any more): only a lobby with a free seat. */
export function entryOf(room: Room | null, app: string): ListedRoom | null {
  if (!room?.public || room.phase !== 'lobby') return null;
  const free = room.seats.filter(s => s.kind === 'open').length;
  if (free === 0) return null;
  const { map, live, teams, gravity, payout } = room.settings;
  return { code: room.code, host: room.seats[room.hostSeat]!.name, app, map, live, teams, gravity, payout, seats: room.seats.length, taken: room.seats.length - free };
}

/** What shows that somebody is in a public lobby: another text than before. (Not whether links are up: those come and go by themselves.) Null: no such lobby. */
export function stirOf(room: Room | null): string | null {
  if (!room?.public || room.phase !== 'lobby') return null;
  return JSON.stringify([room.code, room.settings, room.seats.map(s => [s.kind, s.name, s.color, s.team, s.ready]), room.chat.at(-1)?.id ?? 0]);
}

export class Listing {
  /** Why the last try failed. */
  error: AccountErrorCode | null = null;
  private wanted: ListedRoom | null = null;
  private full = false;
  /** What stands in the list now, for whom, and since when; null: nothing. */
  private there: { uid: string; text: string; at: number } | null = null;
  private busy = false;
  private lastUid: string | null = null;
  /** After a failure: not before this. For the whole page, not for one room: a limit that is used up is so for the next room, too. */
  private notBefore = -Infinity;
  /** When something was last written down, also if it was taken out since. */
  private lastPut = -Infinity;
  private timer: unknown = null;
  private stir: string | null = null;
  private stirred = 0;
  private idle = false;

  /** What an older page of this device may have left in the list: "<whose> <when>". */
  private left: string | null;

  constructor(private readonly deps: ListingDeps) { this.left = deps.store.get(LISTED_KEY); }

  get state(): ListingState {
    if (this.full) return 'full';
    if (!this.wanted) return null;
    if (this.deps.uid() === null) return 'signed-out';
    if (this.idle) return 'idle';
    if (this.error) return 'failed';
    return this.there?.text ? 'listed' : 'sending';
  }

  /** Called after every change: what belongs in the list now. "full": it is in the lobby, but nobody else fits in. `stir`: see stirOf. */
  follow(entry: ListedRoom | null, full = false, stir: string | null = null): void {
    const uid = this.deps.uid();
    if (stir !== this.stir || uid !== this.lastUid) {
      // (A room that has been taken out stays out until somebody presses the button, or there is another lobby.)
      if (stir === null || this.stir === null || uid !== this.lastUid) this.idle = false;
      this.stir = stir;
      this.stirred = this.deps.sched.now();
    }
    const same = JSON.stringify(entry) === JSON.stringify(this.wanted) && uid === this.lastUid;
    // (A sign-in that had run out says nothing about the next one. Every other wait stays, also for another room.)
    if (uid !== this.lastUid && this.error === 'EXPIRED') { this.error = null; this.notBefore = -Infinity; }
    this.lastUid = uid;
    this.wanted = entry;
    this.full = full;
    if (!same || this.timer === null) this.go();
  }

  /** The button: into the list again, after it had been taken out because nothing happened. */
  again(): void {
    if (!this.idle) return;
    this.idle = false;
    this.stirred = this.deps.sched.now();
    this.go();
    this.deps.changed();
  }

  /** An older page of this device went without taking its room out: that is done now. (Another tab that hosts at this moment gives its signs of life.) */
  private leftOver(uid: string | null): boolean {
    if (this.left === null) return false;
    const [whose, at] = this.left.split(' ');
    return uid !== null && whose === uid && !(Math.abs(this.deps.sched.now() - Number(at)) < STALE_MS);
  }

  private go(): void {
    const { sched } = this.deps, now = sched.now(), uid = this.deps.uid();
    if (this.busy) return; // (looks again when that is done)
    sched.clearTimeout(this.timer);
    this.timer = null;
    const idleAt = this.stirred + IDLE_MS;
    if (this.wanted && now >= idleAt) this.idle = true;
    if (!this.wanted || this.idle) {
      if (!this.there) {
        if (now >= this.notBefore && this.leftOver(uid)) void this.run(() => this.deps.list.remove(uid!), () => this.out(), false);
        return;
      }
      // Out at once. Without an answer, or signed out meanwhile, it is gone from the list when no more signs of life come.
      const { uid: whose } = this.there;
      this.there = null;
      if (whose === uid) void this.run(() => this.deps.list.remove(whose), () => this.out(), false);
      return;
    }
    if (uid === null) { this.there = null; return; }
    const text = JSON.stringify(this.wanted), stands = this.there?.text === text && this.there.uid === uid;
    const due = Math.max(this.notBefore, this.lastPut + PUT_GAP_MS, stands ? this.there!.at + SIGN_MS : -Infinity);
    if (due > now) {
      this.timer = sched.setTimeout(() => {
        const was = this.idle;
        this.timer = null;
        this.go();
        if (this.idle !== was) this.deps.changed();
      }, Math.min(due, idleAt) - now);
      return;
    }
    const entry = this.wanted;
    // (Written down as there before the answer: if that gets lost, the room may stand there all the same.)
    this.there = { uid, text: '', at: now };
    this.lastPut = now;
    this.left = `${uid} ${now}`;
    this.deps.store.set(LISTED_KEY, this.left);
    void this.run(() => this.deps.list.put(uid, entry), () => { this.there = { uid, text, at: now }; }, true);
  }

  private out(): void { this.left = null; this.deps.store.remove(LISTED_KEY); }

  /** `put`: only that something could be written down shows that the wait is over; taking out has a limit of its own. */
  private async run(work: () => Promise<void>, good: () => void, put: boolean): Promise<void> {
    this.busy = true;
    try {
      await work();
      if (put) { this.error = null; this.notBefore = -Infinity; }
      good();
    } catch (e) {
      const why = codeOf(e), until = this.deps.sched.now() + (why === 'OFFLINE' || why === 'EXPIRED' ? RETRY_MS : REFUSED_MS);
      if (until >= this.notBefore) { this.error = why; this.notBefore = until; }
    }
    this.busy = false;
    this.go();
    this.deps.changed();
  }
}
