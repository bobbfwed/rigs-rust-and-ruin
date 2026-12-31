// Driving and hopping to a place, tried out in a rehearsal (trial.ts). The way comes from ways.ts; here it is driven. Where there is
// more than one thing to do (how to take a leap, a drop, a bump that holds the rig) it sets a mark, tries one after the
// other, and goes back to the last mark that has something left to try when nothing works out from there on.

import { COMBAT_TICKS, GRAVITY, GYRO_TICKS, HOP_FULL_MASS, HOP_RELOAD, HOP_SPEED, flies, gearOf, groundOf } from '../sim/index';
import { cosDeg, sinDeg } from '../sim/fixed';
import { rigMass } from '../sim/physics';
import { RUN_UP } from './pilot';
import { LOOK } from './trial';
import type { Mark, Trial } from './trial';
import { HOP, WALK, reachSteps, wayTo } from './ways';
import type { Legs, Way } from './ways';

/** Why a place is missed. `lost`: the ways that were tried are no good. */
export type Miss = 'time' | 'way' | 'fuel' | 'fall' | 'place';

export interface Goal {
  /** Where the Core is to stand, and the node of the floor (ways.ts) below it. */
  x: number;
  node: number;
}

/** So near to the place, to each side, counts as there. */
export const NEAR = 25;
/** It aims at this. */
const EXACT = 11;
/** Leaning further than this for good is lying. */
const LIES = 62;
/** Places looked at between two pauses of a search for a way, and what a search counts as work. */
const PLACES = 60;
const SEARCH = 8000;

interface State {
  way: Way;
  /** How far along the way it is. */
  at: number;
  hopAt: number;
  levelAt: number;
  /** Where it was when it last got on, and when. */
  markX: number;
  markY: number;
  markAt: number;
  /** Nodes whose edge has been decided on. */
  done: number;
  asked: number;
  freed: number;
}

interface Leap { angle: number; power: number }

type Try = () => Generator<void, boolean>;
interface Choice {
  m: Mark;
  s: State;
  left: Try[];
  at: number;
  /** What was left of the way then. */
  left0: number;
  /** What worked, but broke something or led the wrong way, and with how many tries left it is taken all the same. */
  best?: { m: Mark; s: State; lost: number };
  enough: number;
}

export interface Options {
  /** The tick by which it has to be there, and the work it may do altogether (`Trial.work`). */
  until: number;
  limit: number;
  /** Gyro or side jets keep it level all the way. */
  hold: boolean;
  /** How fast it drives, and whether it may be left standing at a place. */
  speed: number;
  keep: (x: number, y: number) => boolean;
  /** It stands nowhere without its gyro (or jets), so it is enough if it does with it. */
  propped: boolean;
}

export interface Safe { m: Mark; left: number }

export class Driver {
  private s: State;
  private readonly choices: Choice[] = [];
  private readonly broken0: number;
  /** It only stands there now: then the end of the battle is no trouble. */
  private rests = false;
  /** It flies, so it does not hop. */
  private readonly wings: boolean;
  /** It has push-off legs. */
  private readonly kicks: boolean;
  /** Places where it stood well, the furthest on last. */
  readonly safe: Safe[] = [];
  /** What went wrong last, and how far along the way. */
  private last: Miss = 'way';
  private lost = false;
  /** Of many tries each may fail in its own way. If one found that there is no way on, that is the reason, not that another one fell or ran out of time trying. */
  get why(): Miss { return (this.last === 'fall' || this.last === 'time') && this.lost ? 'way' : this.last; }
  set why(to: Miss) { this.lost ||= to === 'way'; this.last = to; }
  failedAt = -1;

  constructor(private readonly t: Trial, private readonly legs: Legs, private readonly goal: Goal, way: Way, private readonly opt: Options) {
    this.s = { way, at: 0, hopAt: t.last('hop') ?? -HOP_RELOAD, levelAt: t.last('level') ?? (gearOf(t.rig).id === 'legs' ? -1 : -GYRO_TICKS), markX: t.px, markY: t.py, markAt: t.tick, done: -1, asked: 0, freed: 0 };
    this.broken0 = t.broken;
    this.wings = flies(t.c, t.seat);
    this.kicks = gearOf(t.rig).id === 'legs';
  }

  get way(): Way { return this.s.way; }

  /** Drives there. True: it stands there. */
  *drive(): Generator<void, boolean> {
    for (;;) {
      const what = yield* this.on();
      if (what === 'there') return true;
      if (what === 'time') { this.why = 'time'; return false; }
      if (what === 'bad') this.failedAt = Math.max(this.failedAt, this.s.at);
      if (!(yield* this.next())) return false;
    }
  }

  /** Whether it has stood still since it was at x, y, a tick ago or longer. (Its own shots may push it about; then it only has to be on its wheels.) */
  private stands(x: number, y: number, since: number): boolean {
    const { t } = this;
    if (this.wrecked() || Math.abs(t.lean) > 45) return false;
    const shoved = t.run.orders.some((o) => (o.t === 'fire' || o.t === 'overcharge') && o.at >= since && o.at < t.tick);
    return shoved || (Math.abs(t.px - x) < 2 * NEAR && Math.abs(t.py - y) < 2 * NEAR);
  }

  /** Stands there until a tick. False: it does not; it has rolled off or fallen over. */
  *stand(until: number): Generator<void, boolean> {
    const { t } = this;
    this.rests = true;
    const x = t.px, y = t.py, since = t.tick;
    while (t.tick < until && !t.c.done && !this.wrecked()) yield* this.look(0);
    return this.stands(x, y, since);
  }

  /** Stands there for the rest of the battle, also once the gyro has let go of it (unless it is `propped`). */
  *stay(): Generator<void, boolean> {
    const { t, s } = this;
    this.rests = true;
    const x = t.px, y = t.py, since = t.tick;
    for (let k = 0, still = 0; k < 30 && still < 4 && !t.c.done && !this.wrecked(); k++) {
      const wasX = t.px, wasY = t.py;
      yield* this.look(0);
      still = t.on && Math.abs(t.px - wasX) + Math.abs(t.py - wasY) < 0.4 ? still + 1 : 0;
    }
    if (!this.stands(x, y, since)) return false;
    if (!this.opt.propped) {
      const m = t.mark();
      t.run.levelUntil = t.tick;
      t.run.tiltUntil = t.tick;
      for (let k = 0; k < 90 && !t.c.done; k++) if (t.step()) yield;
      const good = this.stands(x, y, since);
      t.back(m);
      if (!good) return false;
    }
    // It is held level to the end all the same: others shoot.
    const free = Math.max(t.tick, t.busy);
    if (this.wings && free < COMBAT_TICKS - LOOK) t.moves.push({ t: 'tilt', at: free, len: COMBAT_TICKS - free, to: 0 });
    if (this.opt.hold && !this.kicks && !this.wings) for (let at = Math.max(t.tick, s.levelAt + GYRO_TICKS); at < COMBAT_TICKS; at += GYRO_TICKS) t.moves.push({ t: 'level', at });
    return true;
  }

  /** The next thing to try, at the last place that has one left. */
  private *next(): Generator<void, boolean> {
    for (;;) {
      const c = this.choices[this.choices.length - 1];
      if (!c || this.t.work > this.opt.limit) return false;
      const go = c.left.shift();
      if (!go) { this.choices.pop(); continue; }
      this.t.back(c.m);
      this.s = { ...c.s };
      const broken = this.t.broken;
      if (yield* go()) {
        const lost = (this.t.broken - broken) * 150 + Math.max(0, this.left() - c.left0 - 40);
        if (lost === 0) return true;
        // It works, but something broke, or it has further to go now: perhaps the next way to do it is better.
        if (!c.best || lost < c.best.lost) c.best = { m: this.t.mark(), s: { ...this.s }, lost };
      } else this.failedAt = Math.max(this.failedAt, c.at);
      if (c.best && c.left.length <= c.enough) {
        const { m, s } = c.best;
        delete c.best;
        this.t.back(m);
        this.s = { ...s };
        return true;
      }
    }
  }

  private choose(left: Try[]): 'choose' {
    this.choices.push({ m: this.t.mark(), s: { ...this.s }, left, at: this.s.at, left0: this.left(), enough: Math.max(0, left.length - 4) });
    return 'choose';
  }

  // --- one look after the other ---------------------------------------------------------------------------

  private *look(dir: -1 | 0 | 1): Generator<void> {
    const { t } = this;
    if (dir !== 0 && t.tick < COMBAT_TICKS) t.give({ t: 'drive', at: t.tick, len: LOOK, dir });
    this.level();
    for (let k = 0; k < LOOK; k++) if (t.step()) yield;
  }

  /** The gyro keeps it level with the ground, also with that where it will come down. */
  private level(): void {
    const { t, s } = this;
    if (this.opt.hold && this.wings) {
      // (An order to level it would keep the gyro busy when it is to lean and fly off.)
      if (t.tick < COMBAT_TICKS && t.tick >= t.busy) t.give({ t: 'tilt', at: t.tick, len: LOOK, to: 0 });
      return;
    }
    if (!this.opt.hold || t.tick >= COMBAT_TICKS) return;
    if (this.kicks) {
      // Nothing holds it on the ground. In the air the gyro of the cradle brings it down on its wheels.
      if (!t.on && t.air[t.air.length - LOOK] === true) t.give({ t: 'tilt', at: t.tick, len: LOOK, to: 0 });
      return;
    }
    if (t.tick < s.levelAt + GYRO_TICKS) return;
    t.give({ t: 'level', at: t.tick });
    s.levelAt = t.tick;
  }

  /** It leans too far to drive on: push-off legs can set it up again, if they are loaded. */
  private *getUp(): Generator<void> {
    const { t, s } = this;
    if (!this.kicks || !t.on || Math.abs(t.lean) < 38 || t.tick >= COMBAT_TICKS || (s.levelAt >= 0 && t.tick < s.levelAt + gearOf(t.rig).reload)) return;
    t.give({ t: 'level', at: t.tick });
    s.levelAt = t.tick;
    for (let k = 0; k < 24 && (k < 6 || Math.abs(t.lean) > 14 || !t.on); k++) yield* this.look(0);
    this.here();
  }

  /** It got on: from here the time counts anew until it is taken to be held by something. */
  private here(): void {
    const { t, s } = this;
    s.markX = t.px;
    s.markY = t.py;
    s.markAt = t.tick;
  }

  /** Something from which there is no way on. */
  private wrecked(): boolean {
    const { t } = this;
    if (!t.whole || (t.c.done && !this.rests) || t.broken > this.broken0 + 2 + t.size * 0.05) { this.why = 'fall'; return true; }
    const n = t.tilt.length;
    if (Math.abs(t.lean) > LIES && t.on && n > 24 && Math.abs(t.tilt[n - 20]!) > LIES) { this.why = 'fall'; return true; }
    return false;
  }

  /** How far it is along the way. False: it is somewhere else. */
  private locate(): boolean {
    const { t, s } = this;
    const { way } = s;
    const { px, foot } = t;
    let near = Infinity;
    let to = s.at;
    const last = way.x.length - 1;
    for (let j = s.at; j <= Math.min(last, s.at + 14); j++) {
      const d = Math.abs(way.x[j]! - px) + 0.8 * Math.abs(way.y[j]! - foot) + (j - s.at) * 2;
      if (d < near) { near = d; to = j; }
    }
    if (near < 90) s.at = to;
    return near < 110;
  }

  /** What is left of the way, as the search for it counts (about units of driving, a leap much more). */
  private left(): number {
    const { way, at } = this.s;
    const last = way.x.length - 1;
    return at < last ? way.cost[last]! - way.cost[at]! : Math.abs(this.goal.x - this.t.px);
  }

  private dirAt(at: number): 1 | -1 {
    const { way } = this.s;
    const last = way.x.length - 1;
    if (at >= last) return this.goal.x >= this.t.px ? 1 : -1;
    return way.x[at + 1]! >= way.x[at]! ? 1 : -1;
  }

  /** Drives on until it is there, or something has to be decided, or goes wrong. */
  private *on(): Generator<void, 'there' | 'time' | 'bad' | 'choose'> {
    const { t, s } = this;
    for (;;) {
      yield* this.getUp();
      if (this.wrecked()) return 'bad';
      if (t.work > this.opt.limit) return 'bad';
      if (t.tick >= this.opt.until) return 'time';
      if (t.on && !this.locate() && !(yield* this.again())) { this.why = 'way'; return 'bad'; }
      const { way, at } = s;
      const last = way.x.length - 1;
      const dir = this.dirAt(at);
      const x = t.px;
      const v = t.vx * dir;
      if (t.on && Math.abs(t.lean) < 22) this.keepSafe();
      // The next edge that is more than driving.
      let j = at + 1;
      while (j <= last && way.how[j] === WALK && this.dirAt(j - 1) === dir) j++;
      if (j <= last && way.how[j] !== WALK) {
        const gap = (way.x[j - 1]! - x) * dir;
        if (j > s.done && gap < 70 + Math.max(0, v) * 0.5 && t.on) {
          s.done = j;
          return this.choose(way.how[j] === HOP ? this.leaps(j) : this.drops(j));
        }
      } else if (j > last) {
        const gap = (this.goal.x - x) * dir;
        if (gap < 24 + Math.max(0, v) * 0.45 && t.on) return yield* this.halt();
      }
      if (t.braced(t.tick)) { s.markAt = t.tick; yield* this.look(0); continue; }
      yield* this.look(dir);
      const far = Math.abs(t.px - s.markX) + Math.abs(t.py - s.markY);
      if (far > 16 || !t.on) this.here(); else if (t.tick - s.markAt >= 42) {
        this.why = 'way';
        if (s.freed >= 6) return 'bad';
        s.freed++;
        s.markAt = t.tick;
        return this.choose(this.frees(dir));
      }
    }
  }

  private keepSafe(): void {
    const { t, safe } = this;
    if (!this.opt.keep(t.px, t.foot)) return;
    const left = this.left();
    const p = safe[safe.length - 1];
    if (p && left > p.left - 60) return;
    safe.push({ m: t.mark(), left });
    if (safe.length > 8) safe.splice(1, 1);
  }

  /** It came down somewhere else: the way from here, if there is one. */
  private *again(): Generator<void, boolean> {
    const { t, s } = this;
    if (s.asked >= 5) return false;
    s.asked++;
    const reach = yield* reachSteps(groundOf(t.state), t.px, t.foot - 6, this.legs, new Set(), PLACES);
    t.work += SEARCH;
    const way = wayTo(reach, this.goal.node);
    if (!way) return false;
    s.way = way;
    s.at = 0;
    s.done = -1;
    return true;
  }

  // --- the end -----------------------------------------------------------------------------------------------

  /** Brakes so that it comes to stand on the place, and nudges it there if it does not quite. */
  *halt(): Generator<void, 'there' | 'time' | 'bad' | 'choose'> {
    const { t, goal } = this;
    const dir: 1 | -1 = goal.x >= t.px ? 1 : -1;
    for (let k = 0; k < 14; k++) {
      const m = t.mark();
      const s = { ...this.s };
      yield* this.rest(60);
      if (this.wrecked()) return 'bad';
      const over = (t.px - goal.x) * dir;
      if (over > -EXACT) break;
      if (Math.abs(t.vx) < 1 && over > -EXACT * 2 && k > 6) break;
      // Not there yet: a little longer.
      const was = t.px;
      t.back(m);
      this.s = s;
      if (t.tick >= this.opt.until) return 'time';
      yield* this.look(dir);
      if (k > 5 && Math.abs(t.px - was) < 2) break;
    }
    for (let k = 0; k < 4 && Math.abs(t.px - goal.x) > EXACT; k++) if (!(yield* this.nudge())) break;
    yield* this.rest(90);
    if (this.wrecked()) return 'bad';
    if (Math.abs(t.px - goal.x) <= NEAR && t.on && Math.abs(t.lean) < 50) {
      if (t.tick > COMBAT_TICKS) return 'time';
      return 'there';
    }
    this.why = 'place';
    return 'bad';
  }

  /** Lets it roll out until it stands, but no longer than so many ticks. */
  private *rest(most: number): Generator<void> {
    const { t } = this;
    for (let k = 0, still = 0; k < most && still < 2; k += LOOK) {
      const x = t.px, y = t.py;
      yield* this.look(0);
      still = t.on && Math.abs(t.px - x) + Math.abs(t.py - y) < 0.7 ? still + 1 : 0;
    }
  }

  /** A short push toward the place: the length that comes nearest. */
  private *nudge(): Generator<void, boolean> {
    const { t, goal } = this;
    const m = t.mark();
    const s = { ...this.s };
    const from = t.px;
    const dir: 1 | -1 = goal.x >= from ? 1 : -1;
    let best = -1;
    let miss = Math.abs(goal.x - from) - 2;
    for (let n = 1; n <= 7; n++) {
      if (n > 1) { t.back(m); this.s = { ...s }; }
      for (let k = 0; k < n; k++) yield* this.look(dir);
      yield* this.rest(48);
      const d = Math.abs(t.px - goal.x);
      if (d < miss && !this.wrecked()) { miss = d; best = n; }
      if ((t.px - goal.x) * dir > 0) break;
    }
    t.back(m);
    this.s = { ...s };
    if (best < 0) return false;
    for (let k = 0; k < best; k++) yield* this.look(dir);
    yield* this.rest(48);
    return true;
  }

  // --- leaps, drops and bumps ----------------------------------------------------------------------------------

  /** Ways to take a leap: from the edge, from before it, with a run-up, higher or flatter. */
  private leaps(j: number): Try[] {
    const go = (off: number, run: number, pick: number): Try => () => this.leap(j, off, run, pick);
    return [go(-6, 0, 0), go(-6, 0, 1), go(-26, 0, 0), go(-6, 110, 0), go(4, 0, 2), go(-14, 60, 1), go(-40, 0, 1), go(-6, 170, 2)];
  }

  private *leap(j: number, off: number, run: number, pick: number): Generator<void, boolean> {
    const { t, s } = this;
    const { way } = s;
    const dir: 1 | -1 = way.x[j]! >= way.x[j - 1]! ? 1 : -1;
    const edge = way.x[j - 1]!;
    const past = (): number => (t.px - edge) * dir;
    // (The way turns round here: first to where the leap begins.)
    for (let k = 0; k < 40 && past() > 24; k++) {
      if (this.wrecked()) return false;
      yield* this.look(dir > 0 ? -1 : 1);
    }
    if (run > 0) {
      const from = t.tick;
      while (past() > -run && t.tick < from + 130 && !this.wrecked()) {
        const x = t.px;
        yield* this.look(dir > 0 ? -1 : 1);
        if (t.tick > from + 40 && Math.abs(t.px - x) < 1) break;
      }
    }
    // Up to the edge; if the jets are not ready then, or there is too little fuel, it waits before it, with room for a run-up.
    let ready = false;
    let backs = 25;
    let held = 0;
    for (let k = 0; k < 110 && !ready; k++) {
      if (this.wrecked() || t.tick >= this.opt.until) return false;
      const least = this.leastPower(way.x[j]! - edge, way.y[j]! - way.y[j - 1]!);
      if (least < 0) { this.why = 'way'; return false; }
      const waits = Math.max(s.hopAt + HOP_RELOAD - t.tick, t.fuel < least ? 60 : 0);
      const v = Math.max(0, t.vx * dir);
      if (past() >= off && t.on) {
        if (waits <= 0) { ready = true; break; }
        if (t.fuel < least) this.why = 'fuel';
        yield* this.look(backs-- > 0 ? (dir > 0 ? -1 : 1) : 0);
      } else if (waits > 0 && -past() < v * 0.45 + 120 && waits > (-past() / Math.max(60, v)) * 60 + 10) {
        if (t.fuel < least) this.why = 'fuel';
        yield* this.look(0);
        if (-past() < 90 && backs-- > 0) yield* this.look(dir > 0 ? -1 : 1);
        else if (Math.abs(t.vx) < 3) { const n = Math.min(10, Math.ceil(waits / LOOK)); for (let i = 0; i < n; i++) yield* this.look(0); }
      } else {
        const x = t.px;
        yield* this.look(t.braced(t.tick) ? 0 : dir);
        held = Math.abs(t.px - x) < 0.6 ? held + 1 : 0;
        // Something holds it short of the edge: then from here, if that is near enough.
        if (held > 8) { if (waits > 0 || past() < -70 || !t.on) { this.why = 'way'; return false; } ready = true; }
      }
    }
    if (!ready) return false;
    const list = this.hops(way.x[j]! - t.px, way.y[j]! - t.foot, dir);
    if (list.length === 0) { this.why = 'way'; return false; }
    const h = list[Math.min(pick, list.length - 1)]!;
    if (pick > 0 && pick >= list.length) return false;
    return yield* this.jump(h, dir, j);
  }

  /** One hop and the landing, `to`: the node beyond the leap. True: it stands on its wheels, and there is a way on. */
  private *jump(h: Leap, dir: 1 | -1, to: number): Generator<void, boolean> {
    const { t, s } = this;
    if (this.wings || t.tick >= COMBAT_TICKS - 40 || t.tick < s.hopAt + HOP_RELOAD || t.fuel < h.power) return false;
    t.give({ t: 'hop', at: t.tick, angle: dir > 0 ? h.angle : 180 - h.angle, power: h.power });
    s.hopAt = t.tick;
    return yield* this.land(dir, to);
  }

  /** Until it is on the ground again and steady. */
  private *land(dir: 1 | -1, to: number): Generator<void, boolean> {
    const { t, s } = this;
    const from = t.tick;
    const was = this.left();
    for (let on = 0; on < 3;) {
      yield* this.look(dir);
      if (this.wrecked()) return false;
      on = t.on && t.tick - from > 14 ? on + 1 : 0;
      if (t.tick - from > 260) return false;
    }
    yield* this.getUp();
    if (Math.abs(t.lean) > 48) { this.why = 'fall'; return false; }
    this.here();
    const { way } = s;
    if (this.locate() && s.at >= Math.min(to, way.x.length - 1) && Math.abs(way.y[s.at]! - t.foot) < 45) return true;
    // Somewhere else: is there a way from there? (With as much of it left as before the leap was for nothing.)
    return (yield* this.again()) && Math.abs(this.left() - was) > 100;
  }

  /** Over an edge: straight on, slowly, or with a small hop. */
  private drops(j: number): Try[] {
    const { s, t } = this;
    const dir: 1 | -1 = s.way.x[j]! >= s.way.x[j - 1]! ? 1 : -1;
    const edge = s.way.x[j - 1]!;
    const over = (slow: boolean): Try => () => this.drop(j, dir, edge, slow);
    const hop = (angle: number, power: number): Try => () => this.hopOff(j, dir, edge, angle, power);
    return t.shape.right - t.shape.left > 130 ? [hop(55, 40), over(false), hop(48, 55), over(true)] : [over(false), over(true), hop(55, 40), hop(70, 30)];
  }

  private *drop(j: number, dir: 1 | -1, edge: number, slow: boolean): Generator<void, boolean> {
    const { t, s } = this;
    if (slow) for (let k = 0; k < 20 && Math.abs(t.vx) > 4; k++) yield* this.look(0);
    let x = t.px;
    let held = 0;
    for (let k = 0; k < 60; k++) {
      if (this.wrecked() || t.tick >= this.opt.until) return false;
      yield* this.look(slow && Math.abs(t.vx) > 50 && t.on ? 0 : dir);
      // Off the edge, or on something lower already.
      if (!t.on && (t.px - edge) * dir > -40) return yield* this.land(dir, j);
      if (t.foot > s.way.y[j - 1]! + 40) { this.locate(); return true; }
      held = Math.abs(t.px - x) < 1 ? held + 1 : 0;
      x = t.px;
      if (held > 8) { this.why = 'way'; return false; }
    }
    return false;
  }

  private *hopOff(j: number, dir: 1 | -1, edge: number, angle: number, power: number): Generator<void, boolean> {
    const { t, s } = this;
    const half = Math.min(this.legs.half * 0.5, 40);
    for (let k = 0; k < 40 && ((t.px - edge) * dir < -half || t.tick < s.hopAt + HOP_RELOAD); k++) {
      if (this.wrecked() || !t.on) return false;
      yield* this.look((t.px - edge) * dir < -half ? dir : 0);
    }
    return yield* this.jump({ angle, power }, dir, j);
  }

  /** Something holds it: over it, or back and at it again with more speed. */
  private frees(dir: 1 | -1): Try[] {
    const { way, at } = this.s;
    const x = this.t.px;
    const hop = (angle: number, power: number): Try => () => this.hopFree(dir, x, at, angle, power);
    const back = (ticks: number): Try => () => this.backFree(dir, x, ticks);
    const kick: Try = () => this.kickFree(dir, x);
    const first = this.kicks ? [kick] : [];
    // (If there is a leap to come, the fuel is better kept for that.)
    let leap = false;
    for (let j = at + 1; j < Math.min(way.how.length, at + 50); j++) if (way.how[j] === HOP) leap = true;
    return leap ? [...first, back(42), hop(66, 40), hop(66, 60), back(84), hop(78, 85), hop(55, 90)] : [...first, hop(66, 60), back(42), hop(78, 85), hop(55, 90), back(84)];
  }

  /** Drives on until it is past what held it at x. */
  private *past(dir: 1 | -1, x: number, most: number): Generator<void, boolean> {
    const { t } = this;
    for (const from = t.tick; t.tick < from + most;) {
      yield* this.look(dir);
      if (this.wrecked()) return false;
      if ((t.px - x) * dir > 34 && t.on) { this.here(); return this.locate() || (yield* this.again()); }
    }
    return false;
  }

  private *hopFree(dir: 1 | -1, x: number, at: number, angle: number, power: number): Generator<void, boolean> {
    const { t, s } = this;
    for (let k = 0; k < 40 && (t.tick < s.hopAt + HOP_RELOAD || t.fuel < power); k++) yield* this.look(0);
    return t.on && (yield* this.jump({ angle, power }, dir, at)) && (t.px - x) * dir > 20;
  }

  private *backFree(dir: 1 | -1, x: number, ticks: number): Generator<void, boolean> {
    const { t } = this;
    for (const from = t.tick; t.tick < from + ticks && !this.wrecked();) yield* this.look(dir > 0 ? -1 : 1);
    return yield* this.past(dir, x, ticks + 90);
  }

  /** The legs lift it out and carry it on, as long as the engine runs. */
  private *kickFree(dir: 1 | -1, x: number): Generator<void, boolean> {
    const { t, s } = this;
    if ((s.levelAt >= 0 && t.tick < s.levelAt + gearOf(t.rig).reload) || t.tick >= COMBAT_TICKS - 120) return false;
    t.give({ t: 'level', at: t.tick });
    s.levelAt = t.tick;
    return yield* this.past(dir, x, 130);
  }

  // --- how to hop -----------------------------------------------------------------------------------------------

  /** Hops that come down on a place, the best first, really different ones. */
  private hops(dx: number, dy: number, dir: 1 | -1): Leap[] {
    return hopsTo(this.t, dx * dir, dy, this.t.vx * dir, Math.min(100, this.t.fuel));
  }

  private power = new Map<string, number>();
  /** The least power that gets it over an edge at all, with a run-up; -1: none does. */
  private leastPower(dx: number, dy: number): number {
    const key = `${dx},${dy}`;
    const old = this.power.get(key);
    if (old !== undefined) return old;
    const all = hopsTo(this.t, Math.abs(dx), dy, Math.min(RUN_UP, this.opt.speed * 0.9), 100, true);
    const p = all.length === 0 ? -1 : Math.max(20, Math.min(...all.map((h) => h.power)));
    this.power.set(key, p);
    return p;
  }
}

/** Hops from here to a place so far ahead and so far down (below 0: up), at a speed ahead: the best first. */
export function hopsTo(t: Trial, ahead: number, dy: number, v: number, most: number, all = false): Leap[] {
  const w = t.c.world;
  const g = w.gravity;
  const mass = rigMass(w, t.r);
  const lift = mass > HOP_FULL_MASS ? HOP_FULL_MASS / mass : 1;
  const found: { angle: number; power: number; score: number }[] = [];
  for (let power = g < 0.8 * GRAVITY ? 15 : 25; power <= most; power += 5) {
    for (let angle = 40; angle <= 88; angle += 4) {
      const push = (HOP_SPEED * lift * power) / 100;
      const ux = v + cosDeg(angle) * push;
      const uy = sinDeg(angle) * push - g * 0.07;
      const under = uy * uy + 2 * g * dy;
      if (uy <= 0 || under <= 0 || ux <= 5) continue;
      const time = (uy + Math.sqrt(under)) / g;
      const land = ux * time - ahead;
      if (land < 0 || land > 140) continue;
      const lipT = Math.max(0, ahead - 12) / ux;
      const lipUp = uy * lipT - (g * lipT * lipT) / 2 + dy;
      if (dy < -10 && lipUp < 6) continue;
      found.push({ angle, power, score: power * 0.6 + Math.abs(land - 40) * 0.5 + Math.max(0, 14 - lipUp) });
    }
  }
  found.sort((a, b) => a.score - b.score || a.power - b.power || a.angle - b.angle);
  if (all) return found;
  const out: Leap[] = [];
  for (const h of found) {
    if (out.every((o) => Math.abs(o.angle - h.angle) + Math.abs(o.power - h.power) > 14)) out.push({ angle: h.angle, power: h.power });
    if (out.length >= 4) break;
  }
  return out;
}
