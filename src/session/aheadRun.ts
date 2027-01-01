// Keeps the own rig ahead of the battle on this page, so that what its player does shows at once ("client-side prediction").
//
// The battle itself waits for the host: an act is put in order there and comes back, which takes a third of a second and more over a slow
// relay. So a copy of the own rig (sim/ahead.ts) runs on by itself, as many ticks ahead of the battle as an act needs to get
// to the host in time. Every act counts there at once, and the host is asked for that very tick. Nearly always it grants it: then the
// battle later does exactly what has been shown. Whenever it does not (an act came too late or was refused, somebody hit or
// shoved the rig, the ground gave way), the copy takes the rig over from the battle and runs ahead once more, with the acts the host
// has not dealt with yet. Nothing ever goes the other way, from the copy into the battle.

import { TICK_RATE } from '../sim/types';
import type { LiveInput } from '../sim/types';
import type { ClientSession, WaitingAct } from './clientSession';
import type { AheadRules, GameRules } from './rules';

/** So many ticks early an act should be at the host: room for an uneven link. */
export const SPARE = 3;
/** The rig never runs further ahead of the battle than this: when the host falls silent, it stops as well. The lead stays below it; a slow relay on a bad day needs 50. */
export const AHEAD_MOST = 84;
const LEAD_MOST = 70;
/** To get into step the rig runs by this share faster or slower than usual, which nobody sees. */
const HASTE = 0.2;
/** Further out of step than this it jumps. */
const JUMP = 40;
/** The lead gets smaller when for so long every message was so many ticks earlier than it has to be. */
const CALM_MS = 2500;
const CALM_SPARE = 3;
/** Running ahead once more takes at most this share of the time of the page, and never comes sooner than after so many ticks. */
const SHARE = 0.2;
/** That long it works on it between two pictures, in ms; a large rig on a phone takes several. Until it is done the picture shows the one before. */
const SLICE_MS = 3;
/** So many ticks it does in any case, or it would never catch up. */
const SLICE_TICKS = 4;
const AGAIN_TICKS = 2;
/** What the rig was like at the last ticks it ran; longer than it can be ahead. */
const MARKS = 256;

/**
 * What happened to the copy: it has begun and run ahead; did a tick; begins once more from the battle beside the one that is shown (`back`,
 * `redo`), did a tick there (`retick`), and has taken its place (`again`); or is given up.
 */
export type AheadNews = 'begin' | 'tick' | 'back' | 'retick' | 'again' | 'end';

export class AheadRun<B> {
  /** The own rig ahead of the battle; null while nothing is ahead. */
  mine: B | null = null;
  /** The same once more from the battle, on its way to where `mine` is, and then in its place. */
  redo: B | null = null;
  /** Ticks it has run. */
  at = 0;
  /** So many ticks it is to be ahead of the picture of the battle. */
  lead = 0;
  on: ((news: AheadNews) => void) | null = null;
  /** For tools and tests: how often it was taken over again, and the time that took. */
  readonly stats = { again: 0, ms: 0, early: 0, heard: 0, late: 0 };

  private battle: B | null = null;
  private seat = -1;
  /** Whoever is in it: the own rig, and those close to it. */
  private seats: readonly number[] = [];
  /** Of `redo`: the ticks it has run, who is in it, its place in the list of acts, and how long it has taken; and the one it will replace, to be used again. */
  private redoAt = 0;
  private redoSeats: readonly number[] = [];
  private redoNext = 0;
  private redoFresh = false;
  private redoMs = 0;
  private readonly redoGave = new Set<WaitingAct>();
  private old: B | null = null;
  private pos = 0;
  private last = 0;
  private marks = new Float64Array(MARKS);
  private redoMarks = new Float64Array(MARKS);
  private dirty = false;
  private overruled = 0;
  private againAt = 0;
  private againTick = 0;
  /** No other change of the lead before this: what comes until then was sent before the last one. */
  private settled = 0;
  private least = Infinity;
  private leastFrom = 0;
  private readonly rules: AheadRules<B>;

  constructor(private readonly client: ClientSession, private readonly all: GameRules<B>, private readonly now: () => number, private readonly work: () => number) {
    this.rules = all.ahead!;
  }

  /** From now on, for the rig of this seat. `ticks`: how far the battle has run; `due`: how far its picture should be. */
  begin(battle: B, seat: number, ticks: number, due: number, lag: number, acts: readonly LiveInput[], next: number): boolean {
    this.end();
    if (Number.isNaN(this.rules.mark(battle, seat))) return false;
    this.seats = this.rules.company(battle, null, seat);
    this.mine = this.rules.start(battle, seat, this.seats);
    if (!this.mine) return false;
    this.battle = battle;
    this.seat = seat;
    this.at = ticks;
    this.lead = Math.min(LEAD_MOST, Math.ceil((this.client.roundTrip * TICK_RATE) / 1000) + lag + SPARE);
    this.pos = Math.max(ticks, Math.min(due + this.lead, ticks + AHEAD_MOST));
    this.last = this.now();
    this.dirty = false;
    this.overruled = this.client.overruled;
    this.settled = this.last + this.client.roundTrip + 100;
    this.least = Infinity;
    this.leastFrom = this.last;
    this.againTick = ticks;
    this.marks.fill(NaN);
    this.run(Math.floor(this.pos), ticks, acts, next, -1, null);
    this.on?.('begin');
    return true;
  }

  end(): void {
    if (!this.mine) return;
    this.mine = null;
    this.redo = null;
    this.old = null;
    this.battle = null;
    this.on?.('end');
  }

  /** How far the picture is between its last tick and this one, 0 to 1. */
  get part(): number { return Math.max(0, Math.min(1, this.pos - this.at)); }

  /** The battle has done a tick: is the rig where it was shown? */
  ran(battle: B, ticks: number): void {
    if (!this.mine) return;
    if (Number.isNaN(this.rules.mark(battle, this.seat))) { this.end(); return; }
    if (ticks > this.at || this.marks[ticks % MARKS] !== this.markOf(battle, this.seats)) this.dirty = true;
    // (Overtaken, or wrong already: from the start again.)
    if (this.redo && (ticks > this.redoAt || this.redoMarks[ticks % MARKS] !== this.markOf(battle, this.redoSeats))) this.redo = null;
  }

  /** So many ticks early was our last message at the host. */
  heard(early: number): void {
    this.stats.early = early;
    this.stats.heard++;
    if (early < 0) this.stats.late++;
    const now = this.now();
    if (now < this.settled) return;
    this.least = Math.min(this.least, early);
    let by = 0;
    if (early < SPARE - 1) by = SPARE - early;
    else if (now - this.leastFrom >= CALM_MS) by = this.least > SPARE + CALM_SPARE ? -Math.ceil((this.least - SPARE) / 2) : 0;
    else return;
    this.least = Infinity;
    this.leastFrom = now;
    if (by === 0) return;
    const was = this.lead;
    this.lead = Math.max(1, Math.min(LEAD_MOST, this.lead + by));
    // (Until the rig is in step with it, and a message from there has been to the host and back.)
    this.settled = now + (Math.abs(this.lead - was) / HASTE) * (1000 / TICK_RATE) + this.client.roundTrip + 100;
  }

  /** Time has gone by. `acts` from place `next` on have not been given to the battle yet; `upTo`: every act up to this tick is known. */
  advance(battle: B, ticks: number, due: number, acts: readonly LiveInput[], next: number, upTo: number): void {
    if (!this.mine || battle !== this.battle) return;
    const now = this.now(), ms = Math.max(0, now - this.last), step = (ms * TICK_RATE) / 1000;
    this.last = now;
    const goal = Math.max(ticks, Math.min(due + this.lead, ticks + AHEAD_MOST)), off = goal - this.pos - step;
    this.pos = Math.abs(off) > JUMP || ms > 250 ? goal : this.pos + step + Math.max(-HASTE * step, Math.min(HASTE * step, off));
    // (Time does not run backward for it, except when the battle itself has begun anew.)
    this.pos = Math.max(this.at < ticks + AHEAD_MOST + JUMP ? this.at : ticks, Math.min(this.pos, ticks + AHEAD_MOST));
    if (this.client.overruled !== this.overruled) { this.overruled = this.client.overruled; this.dirty = true; this.redo = null; }
    // An act the host should have dealt with by now has not got there in time: it will count later than shown.
    if (this.client.waiting.some(w => w.at <= upTo)) this.dirty = true;
    // Somebody has come close, or has gone.
    const near = this.rules.company(battle, this.mine, this.seat);
    if (!same(near, this.seats)) this.dirty = true;
    const behind = this.at < ticks;
    if (this.dirty && (behind || (!this.redo && ticks >= this.againTick + AGAIN_TICKS && now >= this.againAt))) {
      this.dirty = false;
      this.againTick = ticks;
      const t = this.work();
      if (this.old && same(near, this.seats)) this.rules.take(this.old, battle); else this.old = this.rules.start(battle, this.seat, near);
      this.redo = this.old;
      this.old = null;
      this.redoSeats = near;
      this.redoAt = ticks;
      this.redoNext = next;
      this.redoFresh = true;
      this.redoGave.clear();
      this.redoMarks.fill(NaN);
      this.redoMarks[ticks % MARKS] = this.markOf(this.redo!, near);
      this.redoMs = this.work() - t;
      this.on?.('back');
    }
    if (this.redo) this.catchUp(ticks, acts, upTo, behind);
    this.run(Math.floor(this.pos), ticks, acts, next, upTo, 'tick');
    this.client.askEarly();
  }

  /** The next one runs to where `mine` is, a few ticks between two pictures, and takes its place. `all`: at once. */
  private catchUp(ticks: number, acts: readonly LiveInput[], upTo: number, all: boolean): void {
    const c = this.redo!, t = this.work(), to = Math.max(ticks, Math.min(this.at, ticks + AHEAD_MOST));
    for (let n = 0; this.redoAt < to && (all || n < SLICE_TICKS || this.work() - t < SLICE_MS); n++) {
      while (this.redoNext < acts.length && acts[this.redoNext]!.tick <= this.redoAt) {
        // (One for a tick it has done already came from the host in the meantime: it has had that as an act that waits.)
        const a = acts[this.redoNext++]!;
        if (a.seat === this.seat && (a.tick === this.redoAt || this.redoFresh)) this.give(c, a.act, this.redoAt);
      }
      this.redoFresh = false;
      for (const w of this.client.waiting) if (!this.redoGave.has(w) && this.countsAt(w, upTo, ticks) <= this.redoAt) { this.redoGave.add(w); this.give(c, w.act, this.redoAt); }
      this.rules.step(c);
      this.redoMarks[++this.redoAt % MARKS] = this.markOf(c, this.redoSeats);
      this.on?.('retick');
    }
    this.redoMs += this.work() - t;
    if (this.redoAt < to) return;
    this.old = same(this.seats, this.redoSeats) ? this.mine : null;
    this.mine = c;
    this.redo = null;
    this.seats = this.redoSeats;
    this.at = this.redoAt;
    [this.marks, this.redoMarks] = [this.redoMarks, this.marks];
    this.stats.again++;
    this.stats.ms += this.redoMs;
    this.againAt = this.last + this.redoMs / SHARE;
    this.on?.('again');
  }

  /** Runs on to a tick. `news`: what to say after each one. */
  private run(to: number, ticks: number, acts: readonly LiveInput[], next: number, upTo: number, news: AheadNews | null): void {
    const c = this.mine;
    while (c && this.at < to) {
      // First what the host has put in order, then what it has not seen yet. What is late counts from the first tick it still can.
      for (let i = next; i < acts.length && acts[i]!.tick <= this.at; i++) if (acts[i]!.seat === this.seat && (acts[i]!.tick === this.at || this.at === ticks)) this.give(c, acts[i]!.act, this.at);
      for (const w of this.client.waiting) if (this.countsAt(w, upTo, ticks) === this.at) this.give(c, w.act, this.at);
      this.rules.step(c);
      this.at++;
      this.marks[this.at % MARKS] = this.markOf(c, this.seats);
      if (news) this.on?.(news);
    }
  }
  /** Of everybody in it. */
  private markOf(c: B, seats: readonly number[]): number { let s = 0; for (const q of seats) { const m = this.rules.mark(c, q); s += Number.isNaN(m) ? q : m; } return s; }
  private countsAt(w: WaitingAct, upTo: number, ticks: number): number { return Math.max(w.at, upTo + 1, ticks); }
  private give(c: B, raw: unknown, tick: number): void {
    const act = this.all.readLive(raw);
    if (act) this.all.giveLive(c, { tick, seat: this.seat, act });
  }
}

const same = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
