// A rehearsal that can be taken back. The autopilots (drive.ts, fly.ts) try things out in it: they set a mark, do
// something, look at what came of it, and go back to the mark if it was no good. What they did is written down as orders,
// which the battle repeats exactly. The orders of the player (shots, braces, guards) are in it from the start.

import { COMBAT_TICKS, GYRO_TICKS, fuelNow, gearOf, groundOf, startRehearsal, stepCombat } from '../sim/index';
import type { BuildOp, Carve, Combat, MatchState, Order, Rig } from '../sim/index';
import { copyGround, fallAway } from '../sim/ground';
import { grounded, rigTilt } from '../sim/physics';
import { shapeOf } from '../sim/place';
import type { Shape } from '../sim/place';
import { carveTerrain } from '../sim/terrain';
import type { Terrain } from '../sim/terrain';

/** What is worked out here; everything else is the player's. */
export type Move = Extract<Order, { t: 'drive' | 'hop' | 'burn' | 'tilt' | 'level' }>;
export const isMove = (o: Order): o is Move => o.t === 'drive' || o.t === 'hop' || o.t === 'burn' || o.t === 'tilt' || o.t === 'level';

/** It looks at the rig and changes its mind this often, in ticks: the shortest bar there is. */
export const LOOK = 6;

/** Work between two pauses, in ticks times joints and beams: under a millisecond on a desktop computer. */
const SLICE = 700;

/** The work is used up (`Trial.cap`): a safety net under all the loops that try things out. */
export class Spent extends Error {}

export interface Mark {
  readonly c: Combat;
  readonly moves: readonly Move[];
  readonly x: readonly number[];
  readonly y: readonly number[];
  readonly tilt: readonly number[];
  readonly air: readonly boolean[];
}

type Bag = Record<string, unknown>;

/** Fields that never change while a battle runs, or that are looked after separately (the ground). */
const SHARED = new Set(['before', 'rigs', 'rigOf', 'terrain', 'rigKeys', 'orders']);

function copyOf(v: unknown): unknown {
  if (typeof v !== 'object' || v === null) return v;
  if (ArrayBuffer.isView(v)) return (v as Uint8Array).slice();
  if (Array.isArray(v)) return v.map(copyOf);
  if (v instanceof Map) return new Map([...(v as Map<unknown, unknown>)].map(([k, x]) => [k, copyOf(x)]));
  if (v instanceof Set) return new Set(v as Set<unknown>);
  const out: Bag = {};
  for (const k of Object.keys(v)) {
    const x = (v as Bag)[k];
    // (Orders themselves are never changed, only the list of them.)
    out[k] = k === 'orders' ? (x as Order[]).slice() : SHARED.has(k) ? x : copyOf(x);
  }
  return out;
}

export class Trial {
  c: Combat;
  readonly rig: Rig;
  readonly shape: Shape;
  /** The rig in the world, and its Core. */
  readonly r: number;
  readonly core: number;
  moves: Move[] = [];
  /** The Core at every tick, and how the rig lies (degrees, clockwise above 0). */
  x: number[] = [];
  y: number[] = [];
  tilt: number[] = [];
  air: boolean[] = [];
  /** Beams and parts: what a tick of it costs. */
  readonly size: number;
  /** Ticks times size, so far. */
  work = 0;
  /** More work than this is an error of an autopilot: `step` then throws `Spent`. */
  cap = Infinity;
  private slice = 0;

  constructor(readonly state: MatchState, readonly seat: number, build: BuildOp[], others: readonly Order[], moves: readonly Move[] = [], auto?: false) {
    this.c = startRehearsal(state, seat, { build, orders: [...others.filter((o) => !isMove(o)), ...moves], ...(auto === false ? { auto } : {}) });
    this.rig = this.c.rigs[seat]!;
    this.shape = shapeOf(this.rig);
    this.r = this.c.rigOf[seat]!;
    this.core = this.c.world.rigCore[this.r]!;
    this.size = this.rig.beams.length + this.rig.parts.length + 20;
    // It does not end before the autopilot says so.
    this.run.lastEnd = Infinity;
    this.note();
  }

  get run(): Combat['runs'][number] { return this.c.runs[0]!; }
  get tick(): number { return this.c.tick; }
  get px(): number { return this.c.world.jx[this.core]!; }
  get py(): number { return this.c.world.jy[this.core]!; }
  get vx(): number { return this.c.world.jvx[this.core]!; }
  get vy(): number { return this.c.world.jvy[this.core]!; }
  /** Height of the ground that it stands on. */
  get foot(): number { return this.py + this.shape.bottom; }
  get lean(): number { return this.tilt[this.tilt.length - 1]!; }
  get on(): boolean { return !this.air[this.air.length - 1]!; }
  get fuel(): number { return fuelNow(this.c, this.seat); }
  /** The Core is there and in its cradle. */
  get whole(): boolean { return this.c.world.rigAlive[this.r] !== 0 && this.c.world.rigOut[this.r] === 0; }
  get broken(): number {
    const w = this.c.world;
    let n = 0;
    for (let b = w.rigB0[this.r]!; b < w.rigB1[this.r]!; b++) if (w.bBroken[b] !== 0) n++;
    return n;
  }
  /** Whether the player has told it to brace at a tick: then it neither drives nor hops. */
  braced(at: number): boolean {
    for (const o of this.run.orders) if (o.t === 'brace' && o.at <= at && at < o.at + o.len) return true;
    return false;
  }

  private note(): void {
    const w = this.c.world;
    this.x.push(w.jx[this.core]!);
    this.y.push(w.jy[this.core]!);
    this.tilt.push(-rigTilt(w, this.r) + 0);
    this.air.push(!grounded(w, this.r));
  }

  /** When it last did something of a kind. */
  last(kind: Move['t']): number | undefined {
    for (let i = this.moves.length - 1; i >= 0; i--) if (this.moves[i]!.t === kind) return this.moves[i]!.at;
    return undefined;
  }

  /** Until when gyro or jets are busy with an order to set it level: no `tilt` may begin before that (`checkPlan`). */
  get busy(): number { return gearOf(this.rig).id === 'legs' ? 0 : (this.last('level') ?? -GYRO_TICKS) + GYRO_TICKS; }

  /** An order from this moment on. Before the shots of the same tick, as `checkPlan` sorts them. */
  give(o: Move): void {
    const { run } = this;
    let i = run.next;
    while (i < run.orders.length && run.orders[i]!.at === o.at && isMove(run.orders[i]!)) i++;
    run.orders.splice(i, 0, o);
    this.moves.push(o);
  }

  /** Ticks go by; true: time for a pause. */
  step(n = 1): boolean {
    if (this.work > this.cap) throw new Spent();
    // (Nothing moves any more once the battle is over. Whoever still waits for something then has to pause, and does not wait for ever.)
    if (this.c.done) { this.work += this.size; return true; }
    for (let k = 0; k < n && !this.c.done; k++) {
      stepCombat(this.c);
      this.note();
      this.work += this.size;
      this.slice += this.size;
    }
    if (this.slice < SLICE) return false;
    this.slice = 0;
    return true;
  }

  /** Grounds with the holes of some moment, never changed themselves. */
  private readonly grounds: { holes: Carve[]; t: Terrain }[] = [];
  /** The ground with these holes in it, to go on digging in. */
  private groundWith(holes: readonly Carve[]): Terrain {
    if (holes.length === 0) return copyGround(groundOf(this.state));
    let g = this.grounds.find((k) => sameHoles(k.holes, holes));
    if (!g) {
      const t = copyGround(groundOf(this.state));
      for (const h of holes) { if (h.shape === 'fall') fallAway(t, h); else carveTerrain(t, h); }
      g = { holes: holes.slice(), t };
      this.grounds.push(g);
      if (this.grounds.length > 3) this.grounds.shift();
    }
    return copyGround(g.t);
  }

  mark(): Mark {
    return { c: copyOf(this.c) as Combat, moves: this.moves.slice(), x: this.x.slice(), y: this.y.slice(), tilt: this.tilt.slice(), air: this.air.slice() };
  }

  back(m: Mark): void {
    const { terrain, newCarves } = this.c.world;
    const same = sameHoles(newCarves, m.c.world.newCarves);
    this.c = copyOf(m.c) as Combat;
    // The ground is one for all marks. Holes made since then are undone by making the earlier ones anew.
    if (same) this.c.world.terrain = terrain;
    else {
      this.c.world.terrain = this.groundWith(m.c.world.newCarves);
      this.work += 8 * SLICE;
      this.slice += 8 * SLICE;
    }
    this.moves = m.moves.slice();
    this.x = m.x.slice();
    this.y = m.y.slice();
    this.tilt = m.tilt.slice();
    this.air = m.air.slice();
    // (About what the copying takes.)
    this.work += 5 * this.size;
    this.slice += 5 * this.size;
  }
}

function sameHoles(a: readonly Carve[], b: readonly Carve[]): boolean {
  return a.length === b.length && a.every((h, i) => { const k = b[i]!; return h.shape === k.shape && h.x === k.x && h.y === k.y && h.x2 === k.x2 && h.y2 === k.y2 && h.r === k.r && h.n === k.n; });
}

/** Bars of a kind that follow on each other become one. */
export function joined(moves: readonly Move[]): Move[] {
  const out: Move[] = [];
  const last: Partial<Record<Move['t'], Move>> = {};
  for (const o of moves) {
    const p = last[o.t];
    if (p && 'len' in o && 'len' in p && p.at + p.len >= o.at && (o.t !== 'drive' || (p as typeof o).dir === o.dir) && (o.t !== 'tilt' || (p as typeof o).to === o.to)) {
      p.len = Math.max(p.len, o.at + o.len - p.at);
      continue;
    }
    const q = { ...o };
    out.push(q);
    last[o.t] = q;
  }
  return out.filter((o) => o.at < COMBAT_TICKS);
}
