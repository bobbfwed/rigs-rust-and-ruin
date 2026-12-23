// Where the guns will be at every moment of the coming battle: the player's own plan is run alone in the
// background, a few milliseconds per frame, and the places are kept. The aim starts from there.

import { LOST, grounded, rigMass, rigTilt } from '../../sim/physics';
import { COMBAT_TICKS, combatDone, startRehearsal, stepCombat } from '../../sim/index';
import type { Combat, JointKey, MatchState, Plan, Rehearsal } from '../../sim/index';

import { Film } from './film';
import { ShotLog } from './shotLog';

/** Tipped this far, in degrees, a rig is lying down. */
const OVER = 75;

/** The tick at which a rig that jumps at `at` is on the ground again, or null. `air`: 1 for each tick off the ground. */
export function landingOf(air: ArrayLike<number>, at: number): number | null {
  let t = at;
  // The jets push for a moment before the wheels leave the ground.
  while (t < air.length && t < at + 60 && air[t] === 0) t++;
  if (t >= air.length || air[t] === 0) return null;
  // Touching with one wheel for a tick or two is not a landing.
  for (; t + 3 < air.length; t++) if (air[t] === 0 && air[t + 1] === 0 && air[t + 2] === 0) return t;
  return null;
}

/** How a run ended: where the Core was, how the rig lay, and whether it was lost on the way. */
export interface End { x: number; y: number; tilt: number; ticks: number; lost: 'fell' | 'broken' | null }

interface Growing { film: Film | null; mass: number; log: ShotLog; lost: End['lost']; r: Rehearsal; air: number[]; spent: number[]; x: number[]; y: number[]; tilt: number[]; parts: { at: JointKey; joint: number; x: number[]; y: number[] }[]; done: boolean }

/** `why` there is no landing: the hop was too weak to lift the rig, or it does not come down again in this battle. */
export interface Jump { happens: boolean; lands: number | null; why: 'weak' | 'gone' | null }

export class MotionTrack {
  private now: Growing | null = null;
  /** The last finished run: used until the new one has come as far. */
  private old: Growing | null = null;
  private c: Combat | null = null;
  private seat = 0;
  /** Ticks after which a run ends, for a look at the start only. */
  private most = Infinity;

  /** `filmed`: every moment is kept for the playhead. */
  constructor(private readonly filmed = false) {}

  /** `fresh`: something was built, so the places kept so far are of another rig. */
  start(state: MatchState, seat: number, plan: Plan, fresh: boolean, most = Infinity): void {
    this.most = most;
    if (fresh) this.old = null;
    else if (this.now && (!this.old || this.now.done || this.now.r.ticks > this.old.r.ticks)) this.old = this.now;
    this.seat = seat;
    const c = this.c = startRehearsal(state, seat, plan);
    const index = c.rigOf[seat]!;
    const rig = c.rigs[seat]!;
    const g: Growing = { film: this.filmed ? new Film(c, seat) : null, mass: rigMass(c.world, index), log: new ShotLog(c, seat, () => ''), lost: null, air: [], spent: [], x: [], y: [], tilt: [], parts: rig.parts.map(p => ({ at: p.at, joint: c.world.rigKeys[index]!.get(p.at)!, x: [], y: [] })), done: false, r: null as never };
    // The rules take a finished rehearsal; its lists may as well still be growing.
    g.r = {
      rig, ticks: 0, x: g.x as unknown as Float32Array, y: g.y as unknown as Float32Array, tilt: g.tilt as unknown as Int16Array,
      parts: new Map(g.parts.map(p => [p.at, { x: p.x as unknown as Float32Array, y: p.y as unknown as Float32Array }])),
      alive: true, coreOut: false, broken: 0,
    };
    this.now = g;
    this.note();
  }

  get busy(): boolean { return this.c !== null; }

  /** Works for at most `ms`. True when it has just finished. */
  work(ms: number): boolean {
    const c = this.c;
    if (!c || !this.now) return false;
    const until = performance.now() + ms;
    while (!combatDone(c) && c.tick < this.most) {
      stepCombat(c);
      this.now.log.take();
      this.now.film?.take();
      this.note();
      if (performance.now() >= until) return false;
    }
    this.now.done = true;
    this.c = null;
    return true;
  }

  private note(): void {
    const c = this.c!, g = this.now!, w = c.world;
    const r = c.rigOf[this.seat]!;
    const core = w.rigCore[r]!;
    g.x.push(w.jx[core]!); g.y.push(w.jy[core]!); g.tilt.push(rigTilt(w, r));
    g.air.push(grounded(w, r) ? 0 : 1);
    g.spent.push(c.runs.find(q => q.seat === this.seat)?.spent ?? 0);
    for (const p of g.parts) { p.x.push(w.jx[p.joint]!); p.y.push(w.jy[p.joint]!); }
    if (w.rigAlive[r] === 0) g.lost ??= w.rigLost[r] === LOST.FALL ? 'fell' : 'broken';
    g.r.ticks = g.x.length - 1;
  }

  /**
   * Where a shot of the plan flew in the run: through the ground that is left after the plan's own shots before it.
   * (The others are not in the run, so it goes on where it would have struck one of them.) Null: not known yet.
   */
  flown(part: JointKey, at: number): readonly number[] | null { return this.now?.done ? this.now.log.flown(part, at) : null; }

  /** The last place of a finished run, or null. */
  end(): End | null {
    const g = this.now;
    return g?.done ? { x: g.x.at(-1)!, y: g.y.at(-1)!, tilt: g.tilt.at(-1)!, ticks: g.r.ticks, lost: g.lost } : null;
  }

  /** The film to show a tick from; `old`: of the plan before the last change, until the new run has come that far. */
  film(tick: number): { film: Film; old: boolean } | null {
    const now = this.now?.film, old = this.old?.film;
    if (now && (this.now!.done || now.ticks >= tick)) return { film: now, old: false };
    return old ? { film: old, old: true } : now ? { film: now, old: false } : null;
  }
  /** How far the run has come, and whether the battle ends there. */
  get come(): { ticks: number; done: boolean } { return { ticks: this.now?.r.ticks ?? 0, done: this.now?.done ?? false }; }
  get mass(): number { return this.now?.mass ?? 300; }

  /** The run to take the place at a tick from, or null while there is none. */
  upTo(tick: number): Rehearsal | null {
    if (this.now && (this.now.done || this.now.r.ticks >= tick)) return this.now.r;
    return (this.old ?? this.now)?.r ?? null;
  }

  /** Where a jump at `at` ends: the tick it lands (null: not within this run), and whether it happens at all. */
  jump(at: number): Jump | null {
    const of = (g: Growing | null): Jump | null => {
      if (!g || g.r.ticks < at + 1) return null;
      const happens = g.spent[at + 1]! > g.spent[at]!;
      const lands = happens ? landingOf(g.air, at) : null;
      const flew = g.air.slice(at, at + 60).some(a => a !== 0);
      // Less than a second before the end nothing can be said about a rig that is still on the ground. (A run
      // that is over sooner has come to rest.)
      const enough = g.r.ticks >= at + 60 || (g.done && g.r.ticks < COMBAT_TICKS);
      const why = !happens || lands !== null ? null : flew ? (g.done ? 'gone' : null) : enough ? 'weak' : null;
      return { happens, lands, why };
    };
    // While the new run has not come to the landing, the last one stands in, or the picture would flicker.
    const now = of(this.now);
    return now && (now.lands !== null || now.why !== null || !now.happens || this.now!.done) ? now : of(this.old) ?? now;
  }

  /** The tick between `from` and `to` at which the rig is lying on its side or its roof for the first time, or null. */
  falls(from: number, to: number): number | null {
    const r = this.upTo(to);
    if (!r) return null;
    for (let i = Math.max(0, from); i <= Math.min(to, r.ticks); i++) if (Math.abs(r.tilt[i]!) >= OVER) return i;
    return null;
  }

  /** Where a part (or the Core: null) is at a tick, and how far the rig has tipped over by then. */
  place(part: JointKey | null, tick: number): { x: number; y: number; tilt: number } | null {
    const r = this.upTo(tick);
    if (!r) return null;
    const i = Math.max(0, Math.min(r.ticks, Math.round(tick)));
    const p = part === null ? r : r.parts.get(part);
    return p ? { x: p.x[i]!, y: p.y[i]!, tilt: r.tilt[i]! } : null;
  }

  stop(): void { this.c = null; this.now = null; this.old = null; }
}
