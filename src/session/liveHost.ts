// The host's part of what is done by hand during a battle. A page sends an act; the host puts it in order: it
// gets the first tick nobody can have run yet, goes into the battle's list (BattleInfo.live) and out to every
// page, which applies it at exactly that tick. With every message, and about PULSE_MS apart when there are
// none, goes the promise `upTo`: all acts up to this tick are known to you. No page runs beyond the last
// promise (battleRun.ts), so all of them compute the same battle however late a message is.
//
// In live rounds the bots' acts are made here too, from the battle as the host's own page runs it.

import type { LiveAct, LiveInput } from '../sim/types';
import { TICK_RATE } from '../sim/types';
import type { BotLevel } from './botLevels';
import type { HostMsg, LiveAsk, LiveSeen } from './protocol';
import type { Room, Seat } from './room';
import { onlyHostPlays, seatBotLevel, stillIn } from './room';
import type { GameRules, LivePilot } from './rules';
import { MAX_BATTLE_TICKS } from './rules';
import type { Scheduler } from './scheduler';

/** Ticks the pictures run behind the host's clock when several people play, and when one plays alone. */
export const LIVE_LAG = 7;
export const SOLO_LAG = 1;
/** Time between two promises (about 4 ticks). */
export const PULSE_MS = 60;
/** A hidden page's timers run once a second: the host then promises, and stamps, this many ticks further ahead. */
export const HIDDEN_AHEAD = 75;
/** Acts per second and seat, and how many may come at once (after a hiccup of the link), in planned and in live rounds. */
export const LIVE_RATE = { planned: { perSecond: 14, burst: 24 }, live: { perSecond: 40, burst: 80 } } as const;
/** Acts kept of one battle; far more than people and bots make. */
const LIVE_MAX = 15_000;
/** Holding acts kept back per seat while it is over its limit. */
const HELD_BACK_MAX = 16;
/** A page may ask for a tick so far ahead of the first free one; it needs two or three, for an uneven link. */
export const ASK_MOST = 15;

/** What an act sets until the next one of the same kind (then only the newest matters), or null for one that happens once. */
export function holdKey(a: LiveAct): string | null {
  switch (a.t) {
    case 'steer': case 'drive': case 'brace': case 'level': case 'auto': case 'lean': case 'burn': return a.t;
    case 'guard': return `guard ${String(a.part)}`;
    default: return null;
  }
}

/** The act that ends what `a` holds; null for one that holds nothing. (Balancing is on at rest: whoever takes a seat over begins with it.) */
function letGoOf(a: LiveAct): LiveAct | null {
  switch (a.t) {
    case 'steer': return { t: 'steer', x: 0 };
    case 'drive': return { t: 'drive', dir: 0 };
    case 'brace': return { t: 'brace', on: false };
    case 'level': return { t: 'level', on: false };
    case 'auto': return { t: 'auto', on: true };
    case 'lean': return { t: 'lean', to: null };
    case 'burn': return { t: 'burn', on: false };
    case 'guard': return { t: 'guard', part: a.part, on: false };
    default: return null;
  }
}
/** Whether `a` is itself such an act. */
function atRest(a: LiveAct): boolean {
  switch (a.t) {
    case 'steer': return a.x === 0;
    case 'drive': return a.dir === 0;
    case 'brace': case 'level': case 'burn': case 'guard': return !a.on;
    case 'auto': return a.on;
    case 'lean': return a.to === null;
    default: return true;
  }
}

export interface LiveHostDeps {
  rules: GameRules;
  /** The host's clock, which may stand still, and the page's timers. */
  now(): number;
  timers: Scheduler;
  /** To every other page. */
  send(msg: HostMsg): void;
  complain(what: string, e?: unknown): void;
}

interface Bucket { tokens: number; at: number; back: Map<string, LiveAct> }
/** An act that waits for the tick it was asked for; without `act` only its number counts (it is not valid, or over the limit). */
interface InLine { tick: number; seat: number; act: LiveAct | null; n: number }
type Driver = 'person' | 'bot' | 'nobody';

export class LiveHost {
  /** The battle on hand; null outside one. */
  private room: Room | null = null;
  private id: string | null = null;
  /** The last promise, and how far this page itself has run the battle. */
  private upTo = -1;
  private ran = 0;
  /** Nothing more comes, from anybody: the pages may run to the end as fast as they like. */
  private closed = false;
  /** Seats whose player gave up acting in this battle. */
  private readonly quiet = new Set<number>();
  private readonly buckets = new Map<number, Bucket>();
  private readonly drivers = new Map<number, Driver>();
  /** By seat, what is held now, by kind (holdKey). */
  private readonly holding = new Map<number, Map<string, LiveAct>>();
  private readonly bots = new Map<number, { level: BotLevel; pilot: LivePilot | null }>();
  private botSeats: Seat[] = [];
  private people = 0;
  private out: LiveInput[] = [];
  /** Acts for ticks still to come, by seat; within a seat in the order in which they came. */
  private readonly line = new Map<number, InLine[]>();
  /** By seat: number of the last act dealt with, and how early the last message was. And which of them have news. */
  private readonly seen = new Map<number, { last: number; early: number }>();
  private readonly news = new Set<number>();
  private timer: unknown = null;
  private hidden = false;
  /** A solo match stands still (Room.paused): no promises, no acts, until it goes on. */
  private still = false;

  constructor(private readonly deps: LiveHostDeps) {}

  /** The lag for a battle that begins in this room. */
  static lagFor(room: Room): number { return onlyHostPlays(room) ? SOLO_LAG : LIVE_LAG; }

  /**
   * The room changed. With `taken`, this page has just taken it over from another host. `known`: the
   * battle's start is right by this clock. `unknown`: nobody can say how far the others have run it, so nobody acts any more in it.
   */
  follow(room: Room, taken: 'known' | 'unknown' | null = null): void {
    const b = room.phase === 'battle' ? room.battle : null;
    if (!b) { if (this.id !== null) this.stop(); return; }
    this.room = room;
    if (b.id !== this.id) {
      this.stop();
      this.room = room;
      this.id = b.id;
      this.closed = taken === 'unknown';
      this.upTo = b.live.length > 0 ? b.live.at(-1)!.tick - 1 : -1;
      // Taken over: the old host may have promised, hidden or saying goodbye, that much more than its clock said.
      if (taken === 'known') this.upTo = Math.max(this.upTo, Math.min(MAX_BATTLE_TICKS - 1, this.clock() + HIDDEN_AHEAD));
      // Controls that were held then are let go: whoever comes back presses them again, and a new bot starts at rest.
      for (const i of b.live) this.hold(i.seat, i.act);
      if (!this.closed) for (const seat of [...this.holding.keys()]) this.letGo(seat);
    }
    this.assign(room);
    this.stand(room.paused === true);
    if (this.still) return;
    if (!this.closed && this.people === 0 && this.botSeats.length === 0) { this.closed = true; this.flush(); }
    if (this.timer === null && !this.closed) this.pulse();
  }

  /**
   * The match stands still, or goes on. What a person holds is let go at once: the hand is off the glass when the page
   * is hidden. The bots keep what they hold: they see nothing of the pause, and the battle goes on as without it.
   */
  private stand(on: boolean): void {
    if (on === this.still) return;
    if (on) {
      this.deps.timers.clearTimeout(this.timer);
      this.timer = null;
      if (!this.closed) for (const [seat, d] of this.drivers) if (d === 'person') { this.line.delete(seat); this.letGo(seat, true); this.buckets.delete(seat); }
    }
    this.still = on;
  }

  stop(): void {
    this.still = false;
    this.deps.timers.clearTimeout(this.timer);
    this.timer = null;
    this.room = null;
    this.id = null;
    this.upTo = -1;
    this.ran = 0;
    this.closed = false;
    this.people = 0;
    this.botSeats = [];
    this.out = [];
    for (const m of [this.quiet, this.buckets, this.drivers, this.holding, this.bots, this.line, this.seen, this.news]) m.clear();
  }

  setHidden(hidden: boolean): void { this.hidden = hidden; if (this.timer !== null) this.flush(); }

  /** Nobody steers: this page may run ahead of the clock, and the bots' acts follow its battle. */
  get free(): boolean { return this.closed || this.people === 0; }

  /** For one page that has just been given the whole room: how far it may run. */
  promise(): HostMsg | null {
    return this.id === null ? null : { t: 'live', battle: this.id, inputs: [], upTo: Math.max(0, this.closed ? MAX_BATTLE_TICKS : this.upTo) };
  }

  /** Acts of a seated person. `ask`: for which ticks (protocol.ts). */
  person(seat: number, battle: string, raw: readonly unknown[], ask?: LiveAsk): void {
    if (battle !== this.id || this.closed || this.still) return;
    if (this.drivers.get(seat) !== 'person') {
      // Nothing of it counts, and the page that shows it already has to hear that.
      if (ask && raw.length > 0) { this.seen.set(seat, { last: ask.from + raw.length - 1, early: 0 }); this.news.add(seat); }
      return;
    }
    const bucket = this.bucket(seat);
    if (ask) {
      const s = this.seen.get(seat) ?? { last: 0, early: 0 };
      s.early = Math.max(-999, Math.min(999, (ask.at[0] ?? ask.now) - this.edge() - 1));
      this.seen.set(seat, s);
      this.news.add(seat);
    }
    raw.forEach((r, i) => {
      const act = this.deps.rules.readLive(r);
      const key = act && holdKey(act), free = bucket.tokens >= 1;
      if (act && free) {
        bucket.tokens--;
        if (key !== null) bucket.back.delete(key);
      } else if (act && key !== null && (bucket.back.has(key) || bucket.back.size < HELD_BACK_MAX)) bucket.back.set(key, act);
      this.inLine(seat, free ? act : null, ask?.at[i], ask ? ask.from + i : 0);
    });
    this.flush();
  }

  /** An act gets the tick it was asked for, if nobody can have run that yet, and never one before an earlier act of the same seat. Until then it waits here. */
  private inLine(seat: number, act: LiveAct | null, at: number | undefined, n: number): void {
    const first = this.edge() + 1, q = this.line.get(seat) ?? [];
    this.release(first);
    const tick = Math.max(first, Math.min(first + ASK_MOST, at ?? first), q.at(-1)?.tick ?? 0);
    if (tick <= first && q.length === 0) { this.settle({ tick, seat, act, n }); return; }
    q.push({ tick, seat, act, n });
    this.line.set(seat, q);
  }

  /** Acts whose tick has come go into the list: everything up to `to`, in the order of the ticks. */
  private release(to: number): void {
    for (;;) {
      let next: InLine[] | null = null;
      for (const q of this.line.values()) if (q.length > 0 && q[0]!.tick <= to && (!next || q[0]!.tick < next[0]!.tick)) next = q;
      if (!next) return;
      this.settle(next.shift()!);
    }
  }
  private settle(a: InLine): void {
    if (a.act) this.put(a.seat, a.act, a.tick);
    const s = this.seen.get(a.seat);
    if (!s || a.n === 0) return;
    s.last = a.n;
    this.news.add(a.seat);
  }

  /** This page is about to run the battle on: what counts by now has to be in the list. */
  ready(): void { if (this.id !== null && !this.still && !this.closed) this.release(this.edge()); }

  /** A player gives up acting in this battle. */
  giveUp(seat: number, battle: string): void {
    if (battle !== this.id || !this.room || this.quiet.has(seat)) return;
    this.quiet.add(seat);
    this.follow(this.room);
    this.flush();
  }

  /** How many ticks this page has run of the battle. */
  get reached(): number { return this.ran; }

  /** This page has run the battle so far; in live rounds the bots look at it and act. */
  ranTo(battle: unknown, ticks: number): void {
    this.ran = ticks;
    if (this.closed) return;
    for (const s of this.botSeats) {
      const pilot = this.pilot(s);
      if (!pilot) continue;
      try {
        for (const raw of pilot.think(battle)) {
          const act = this.deps.rules.readLive(raw);
          if (act) this.give(s.index, act);
        }
      } catch (e) {
        this.deps.complain('a bot failed in the battle', e);
        this.bots.set(s.index, { level: seatBotLevel(s), pilot: null });
        this.letGo(s.index);
      }
    }
  }

  /** Send what has come together, and the promise if it has grown. */
  flush(pulse = false): void {
    if (this.id === null || this.still) return; // (standing still, the clock says nothing)
    const upTo = this.closed ? MAX_BATTLE_TICKS : this.edge();
    if (!this.closed) this.release(upTo);
    if (this.out.length === 0 && upTo <= this.upTo && (!pulse || this.news.size === 0)) return;
    this.upTo = Math.max(this.upTo, upTo);
    const inputs = this.out;
    this.out = [];
    const seen = [...this.news].flatMap((seat): LiveSeen[] => { const s = this.seen.get(seat); return s ? [[seat, s.last, s.early]] : []; });
    this.news.clear();
    this.deps.send({ t: 'live', battle: this.id, inputs, upTo: this.upTo, ...(seen.length > 0 ? { seen } : {}) });
  }

  private clock(): number { return Math.floor(((this.deps.now() - this.room!.battle!.at) * TICK_RATE) / 1000); }

  /** The last tick somebody may have run by now. */
  private edge(): number {
    return Math.min(MAX_BATTLE_TICKS - 1, Math.max(this.upTo, this.ran, this.clock() + (this.hidden ? HIDDEN_AHEAD : 0)));
  }

  private give(seat: number, act: LiveAct): void {
    const tick = this.edge() + 1;
    this.release(tick); // (ticks in the list never go down)
    this.put(seat, act, tick);
  }

  private put(seat: number, act: LiveAct, at: number): void {
    const live = this.room!.battle!.live;
    if (live.length >= LIVE_MAX) return;
    const input: LiveInput = { tick: Math.max(at, live.at(-1)?.tick ?? 0), seat, act };
    live.push(input);
    this.out.push(input);
    this.hold(seat, act);
  }

  /** `hand`: only what a finger holds. Balancing is a switch, and stays as it was set. */
  private letGo(seat: number, hand = false): void {
    for (const act of [...this.holding.get(seat)?.values() ?? []]) if (!hand || act.t !== 'auto') this.give(seat, letGoOf(act)!);
  }

  private hold(seat: number, act: LiveAct): void {
    const key = holdKey(act);
    if (key === null) return;
    const held = this.holding.get(seat) ?? new Map<string, LiveAct>();
    if (atRest(act)) held.delete(key); else held.set(key, act);
    this.holding.set(seat, held);
  }

  /** Who acts for each seat now. Controls somebody held go back to rest when they change hands. */
  private assign(room: Room): void {
    this.people = 0;
    this.botSeats = [];
    for (const s of room.seats) {
      const out = this.quiet.has(s.index) || room.battle!.done.includes(s.index);
      let now: Driver = 'nobody';
      if (stillIn(room, s.index)) {
        if (s.kind === 'bot' || (s.kind === 'human' && s.autopilot)) {
          if (room.match!.live && this.deps.rules.liveBot) { now = 'bot'; this.botSeats.push(s); }
        } else if (s.kind === 'human' && !out) {
          this.people++; // (also one who is away for a moment, and may come back)
          if (s.connected) now = 'person';
        }
      }
      const before = this.drivers.get(s.index);
      this.drivers.set(s.index, now);
      if (before === undefined || before === now) continue;
      if (now === 'bot') this.bots.delete(s.index);
      // What the one before still had in line is not for the one who has the seat now.
      // (But what somebody did just before they skipped or lost the link still counts.)
      const left = this.line.get(s.index) ?? [];
      this.line.delete(s.index);
      this.seen.delete(s.index);
      if (now === 'nobody' && !this.closed) for (const a of left) if (a.act) this.give(s.index, a.act);
      if (this.closed) continue;
      this.letGo(s.index);
      this.buckets.delete(s.index);
    }
  }

  private pilot(s: Seat): LivePilot | null {
    const level = seatBotLevel(s);
    const have = this.bots.get(s.index);
    if (have?.level === level) return have.pilot;
    this.letGo(s.index); // (a new pilot takes everything to be at rest)
    const pilot = this.deps.rules.liveBot!(s.index, level);
    this.bots.set(s.index, { level, pilot });
    return pilot;
  }

  private bucket(seat: number): Bucket {
    const { perSecond, burst } = this.room!.match!.live ? LIVE_RATE.live : LIVE_RATE.planned;
    const now = this.deps.timers.now();
    const b = this.buckets.get(seat) ?? { tokens: burst, at: now, back: new Map<string, LiveAct>() };
    b.tokens = Math.min(burst, b.tokens + (Math.max(0, now - b.at) * perSecond) / 1000);
    b.at = now;
    this.buckets.set(seat, b);
    return b;
  }

  private pulse(): void {
    this.timer = this.deps.timers.setTimeout(() => {
      this.timer = null;
      if (this.id === null || this.closed) return;
      try {
        for (const [seat, b] of this.buckets) {
          if (b.back.size === 0 || this.bucket(seat).tokens < b.back.size) continue;
          b.tokens -= b.back.size;
          for (const act of b.back.values()) this.inLine(seat, act, undefined, 0);
          b.back.clear();
        }
        this.flush(true);
      } finally { this.pulse(); }
    }, PULSE_MS);
  }
}
