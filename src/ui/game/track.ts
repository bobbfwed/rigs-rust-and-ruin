// Where the guns will be at every moment of the coming battle: the player's own plan is run alone in the
// background, a few milliseconds per frame, and the places are kept. The aim starts from there.

import { LOST, rigMass, rigTilt } from '../../sim/physics';
import { combatDone, startRehearsal, stepCombat } from '../../sim/index';
import type { Combat, JointKey, MatchState, Plan, Rehearsal } from '../../sim/index';

import { bentBy } from './building';
import { Film } from './film';
import { ShotLog } from './shotLog';

/** How a run ended: where the Core was, how the rig lay, and whether it was lost on the way. */
export interface End { x: number; y: number; tilt: number; ticks: number; lost: 'fell' | 'broken' | null }

type Places = ReadonlyMap<JointKey, { x: number; y: number }>;
interface Growing { begin: Places; last: Places | null; film: Film | null; mass: number; log: ShotLog; lost: End['lost']; r: Rehearsal; x: number[]; y: number[]; tilt: number[]; parts: { at: JointKey; joint: number; x: number[]; y: number[] }[]; done: boolean }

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
    const g: Growing = { begin: this.joints(), last: null, film: this.filmed ? new Film(c, seat) : null, mass: rigMass(c.world, index), log: new ShotLog(c, seat, () => ''), lost: null, x: [], y: [], tilt: [], parts: rig.parts.map(p => ({ at: p.at, joint: c.world.rigKeys[index]!.get(p.at)!, x: [], y: [] })), done: false, r: null as never };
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
    this.now.last = this.joints();
    this.c = null;
    return true;
  }

  private joints(): Places {
    const w = this.c!.world;
    return new Map([...w.rigKeys[this.c!.rigOf[this.seat]!]!].map(([k, j]) => [k, { x: w.jx[j]!, y: w.jy[j]! }]));
  }

  private note(): void {
    const c = this.c!, g = this.now!, w = c.world;
    const r = c.rigOf[this.seat]!;
    const core = w.rigCore[r]!;
    g.x.push(w.jx[core]!); g.y.push(w.jy[core]!); g.tilt.push(rigTilt(w, r));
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

  /** How far these joints have moved against the cradle in a finished run: how much the legs have given way. */
  bent(feet: readonly JointKey[]): number { const g = this.now; return g?.last ? bentBy(feet, k => g.begin.get(k), k => g.last!.get(k)) : 0; }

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
