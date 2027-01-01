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
const AGAIN_TICKS = 2;
/** What the rig was like at the last ticks it ran; longer than it can be ahead. */
const MARKS = 256;

/**
 * What happened to the copy: it has begun and run ahead; did a tick; was taken over from the battle (`back`), did a tick it had done before
 * (`retick`), and is where it was (`again`); or is given up.
 */
export type AheadNews = 'begin' | 'tick' | 'back' | 'retick' | 'again' | 'end';

export class AheadRun<B> {
  /** The own rig ahead of the battle; null while nothing is ahead. */
  mine: B | null = null;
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
  private pos = 0;
  private last = 0;
  private readonly marks = new Float64Array(MARKS);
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
    this.battle = null;
    this.on?.('end');
  }

  /** How far the picture is between its last tick and this one, 0 to 1. */
  get part(): number { return Math.max(0, Math.min(1, this.pos - this.at)); }

  /** The battle has done a tick: is the rig where it was shown? */
  ran(battle: B, ticks: number): void {
    if (!this.mine) return;
    if (Number.isNaN(this.rules.mark(battle, this.seat))) { this.end(); return; }
    const mark = this.markOf(battle);
    if (ticks > this.at || this.marks[ticks % MARKS] !== mark) this.dirty = true;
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
    if (this.client.overruled !== this.overruled) { this.overruled = this.client.overruled; this.dirty = true; }
    // An act the host should have dealt with by now has not got there in time: it will count later than shown.
    if (this.client.waiting.some(w => w.at <= upTo)) this.dirty = true;
    // Somebody has come close, or has gone.
    const near = this.rules.company(battle, this.mine, this.seat), company = near.length !== this.seats.length || near.some((s, i) => s !== this.seats[i]) ? near : null;
    if (company) this.dirty = true;
    const behind = this.at < ticks;
    if (this.dirty && (behind || (ticks >= this.againTick + AGAIN_TICKS && now >= this.againAt))) {
      this.dirty = false;
      this.againTick = ticks;
      const t = this.work(), to = Math.max(ticks, Math.min(this.at, ticks + AHEAD_MOST));
      if (company) { this.seats = company; this.mine = this.rules.start(battle, this.seat, company)!; } else this.rules.take(this.mine, battle);
      this.at = ticks;
      this.marks.fill(NaN);
      this.marks[ticks % MARKS] = this.markOf(this.mine);
      this.on?.('back');
      this.run(to, ticks, acts, next, upTo, 'retick');
      const took = this.work() - t;
      this.stats.again++;
      this.stats.ms += took;
      this.againAt = now + took / SHARE;
      this.on?.('again');
    }
    this.run(Math.floor(this.pos), ticks, acts, next, upTo, 'tick');
    this.client.askEarly();
  }

  /** Runs on to a tick. `news`: what to say after each one. */
  private run(to: number, ticks: number, acts: readonly LiveInput[], next: number, upTo: number, news: AheadNews | null): void {
    const c = this.mine;
    while (c && this.at < to) {
      // First what the host has put in order, then what it has not seen yet. What is late counts from the first tick it still can.
      for (let i = next; i < acts.length && acts[i]!.tick <= this.at; i++) if (acts[i]!.seat === this.seat && (acts[i]!.tick === this.at || this.at === ticks)) this.give(c, acts[i]!.act);
      for (const w of this.client.waiting) if (this.countsAt(w, upTo, ticks) === this.at) this.give(c, w.act);
      this.rules.step(c);
      this.at++;
      this.marks[this.at % MARKS] = this.markOf(c);
      if (news) this.on?.(news);
    }
  }
  /** Of everybody in it. */
  private markOf(c: B): number { let s = 0; for (const q of this.seats) { const m = this.rules.mark(c, q); s += Number.isNaN(m) ? q : m; } return s; }
  private countsAt(w: WaitingAct, upTo: number, ticks: number): number { return Math.max(w.at, upTo + 1, ticks); }
  private give(c: B, raw: unknown): void {
    const act = this.all.readLive(raw);
    if (act) this.all.giveLive(c, { tick: this.at, seat: this.seat, act });
  }
}
