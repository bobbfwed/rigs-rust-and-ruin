// Finding a way over the ground. The map is cut into columns; in each column every floor with room above it
// is a node. From one to the next a rig can drive, drop, hop or be winched on; the cheapest way to every place it can
// reach is found once per plan. The pilot (pilot.ts) then drives it in a rehearsal, which has the last word.

import { groundGap, solidAt } from '../sim/terrain';
import type { Terrain } from '../sim/terrain';
import { CELL } from '../sim/types';

/** Width of a column. */
export const COL = 20;
/** Floors with less air above them are left out. */
const LEAST_ROOM = 60;
const MOST_ROOM = 460;

export interface Floors {
  cols: number;
  /** Nodes of column c: from first[c] up to first[c + 1], the highest first. */
  first: Int32Array;
  x: Float32Array;
  y: Float32Array;
  /** Free height above, up to MOST_ROOM, and how thick the ground is below, up to 400. */
  room: Float32Array;
  thick: Float32Array;
  /** How far it is along the floor to the nearest edge with a deep drop, up to 200. */
  brink: Float32Array;
}

const known = new WeakMap<Terrain, Floors>();

/** The floors of a ground. The same for every bot of a round, so it is kept. */
export function floorsOf(t: Terrain): Floors {
  const old = known.get(t);
  if (old) return old;
  const deep = t.h * CELL;
  const cols = Math.floor((t.w * CELL) / COL);
  const first = new Int32Array(cols + 1);
  const x: number[] = [];
  const y: number[] = [];
  const room: number[] = [];
  const thick: number[] = [];
  for (let c = 0; c < cols; c++) {
    first[c] = x.length;
    const cx = (c + 0.5) * COL;
    let air = -400;
    let solid = false;
    let open = -1;
    for (let yy = 0; yy < deep; ) {
      const s = solidAt(t, cx, yy);
      if (s && !solid) {
        // Back to where it began.
        let top = yy;
        while (top > air && top > yy - 6 && solidAt(t, cx, top - 1)) top--;
        if (top - air >= LEAST_ROOM) {
          open = x.length;
          x.push(cx); y.push(top); room.push(Math.min(MOST_ROOM, top - air)); thick.push(400);
        } else open = -1;
        solid = true;
      } else if (!s && solid) {
        if (open >= 0) thick[open] = Math.min(400, yy - y[open]!);
        air = yy;
        solid = false;
      }
      yy += s ? 6 : Math.max(6, Math.floor(groundGap(t, cx, yy)));
    }
  }
  first[cols] = x.length;
  const f = { cols, first, x: Float32Array.from(x), y: Float32Array.from(y), room: Float32Array.from(room), thick: Float32Array.from(thick), brink: new Float32Array(x.length).fill(200) };
  // From node to node along the floor, both ways, until it ends.
  for (let n = 0; n < f.x.length; n++) {
    for (const dir of [1, -1]) {
      let at = n;
      for (let k = 1; k <= 10; k++) {
        const c = Math.floor(f.x[n]! / COL) + dir * k;
        let on = -1;
        let wall = false;
        if (c >= 0 && c < cols) for (let b = first[c]!; b < first[c + 1]!; b++) {
          const down = f.y[b]! - f.y[at]!;
          if (down > -26 && down < 60) { on = b; break; }
          if (down <= -26 && down + f.thick[b]! > 0) wall = true;
        }
        if (on >= 0) { at = on; continue; }
        // A wall at the end is no danger.
        if (!wall && !solidAt(t, f.x[at]! + dir * COL, f.y[at]! - 20)) f.brink[n] = Math.min(f.brink[n]!, (k - 1) * COL);
        break;
      }
    }
  }
  known.set(t, f);
  return f;
}

/** What a rig can do, as far as its way is concerned. */
export interface Legs {
  /** From the ground up to its top, and its half width. */
  tall: number;
  half: number;
  /** Whether it can hop this far to the side and this far up. */
  hop: (dx: number, up: number) => boolean;
  /** How many columns ahead and how far up leaps are looked for. Missing: as far as the longest go under the normal gravity. */
  leap?: { cols: number; up: number };
  /** The deepest drop it takes. */
  drop: number;
  /**
   * Its outline: pairs of how far to the side of its middle and how high above the ground, for a rig that stands level. With
   * it, a way through a place where a corner would touch a roof or a ledge costs more, also on a slope.
   */
  outline?: Float32Array;
  /** The steepest way up that its wheels manage to the left and to the right, as height per width. Missing: what most rigs do. */
  up?: readonly [number, number];
  /** Only what it gets done in this battle: no help from the winch, and leaps are looked at closely. */
  alone?: true;
  /** Ways that cost more are of no use. */
  most?: number;
  /** What it costs more to go to a node, for places where it was held before. */
  toll?: ReadonlyMap<number, number>;
}

/** Outline points lower than this do not count: there the ground itself is, with its bumps. */
const CLEARANCE = 18;

/** The outline of a rig from its shape, as `Legs` has it. */
export function outlineOf(s: { band0: number; lo: Float64Array; hi: Float64Array; bottom: number }): Float32Array {
  const out: number[] = [];
  for (let i = 0; i < s.lo.length; i++) {
    if (s.lo[i] === Infinity) continue;
    // (Strips of ten units, see `shapeOf`.)
    const up = s.bottom - (s.band0 + i + 0.5) * 10;
    if (up < CLEARANCE) continue;
    out.push(s.lo[i]!, up);
    if (s.hi[i]! > s.lo[i]! + 6) out.push(s.hi[i]!, up);
  }
  return Float32Array.from(out);
}

export const WALK = 0;
export const DROP = 1;
export const HOP = 2;
export const PUSH = 3;

export interface Reach {
  floors: Floors;
  /** The node the rig stands on, or -1. */
  start: number;
  /** Cheapest cost to every node (about units of driving), the node before it and how it gets from there. */
  cost: Float32Array;
  prev: Int32Array;
  how: Uint8Array;
  /** 2 for a node on which the rig does not fit as it stands (with `Legs.outline`, for nodes that it can reach). */
  fits: Uint8Array;
}

/** The node whose floor is next below a point. */
export function nodeUnder(f: Floors, x: number, y: number): number {
  const c = Math.max(0, Math.min(f.cols - 1, Math.floor(x / COL)));
  for (let k = 0; k < 4; k++) {
    for (const cc of k === 0 ? [c] : [c - k, c + k]) {
      if (cc < 0 || cc >= f.cols) continue;
      for (let n = f.first[cc]!; n < f.first[cc + 1]!; n++) if (f.y[n]! > y - 10 && f.y[n]! < y + 260) return n;
    }
  }
  return -1;
}

const COST_HOP = 650;
const COST_PUSH = 1900;
/** Through a place where it does not fit as it stands: only if there is no other way. */
const COST_TIGHT = 1000;
/** Steepest way up and down, as height per width. */
const UP = 0.78;
const DOWN = 1.15;

/** The cheapest way from a place to everywhere it can reach, without leaping off from the nodes that are shut. */
export function reachFrom(t: Terrain, x: number, y: number, legs: Legs, shut: ReadonlySet<number> = new Set()): Reach {
  const steps = reachSteps(t, x, y, legs, shut, Infinity);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** The same with a pause after every so many places, for a bot that thinks while the battle runs. */
export function* reachSteps(t: Terrain, x: number, y: number, legs: Legs, shut: ReadonlySet<number>, every: number): Generator<void, Reach> {
  const f = floorsOf(t);
  const n = f.x.length;
  const cost = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const how = new Uint8Array(n);
  const done = new Uint8Array(n);
  const start = nodeUnder(f, x, y);
  const fits = new Uint8Array(n);
  const out: Reach = { floors: f, start, cost, prev, how, fits };
  if (start < 0) return out;
  // A plain binary heap of [cost, node].
  const heapC: number[] = [];
  const heapN: number[] = [];
  const push = (c: number, node: number): void => {
    let i = heapC.length;
    heapC.push(c); heapN.push(node);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapC[p]! < c || (heapC[p] === c && heapN[p]! <= node)) break;
      heapC[i] = heapC[p]!; heapN[i] = heapN[p]!;
      i = p;
    }
    heapC[i] = c; heapN[i] = node;
  };
  const pop = (): number => {
    const top = heapN[0]!;
    const c = heapC.pop()!;
    const node = heapN.pop()!;
    const len = heapC.length;
    if (len > 0) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= len) break;
        if (k + 1 < len && (heapC[k + 1]! < heapC[k]! || (heapC[k + 1] === heapC[k] && heapN[k + 1]! < heapN[k]!))) k++;
        if (heapC[k]! > c || (heapC[k] === c && heapN[k]! >= node)) break;
        heapC[i] = heapC[k]!; heapN[i] = heapN[k]!;
        i = k;
      }
      heapC[i] = c; heapN[i] = node;
    }
    return top;
  };
  const outline = legs.outline;
  const leap = legs.leap ?? { cols: 12, up: 90 };
  const most = legs.most ?? Infinity;
  const toll = legs.toll;
  const foot = Math.max(1, Math.round((legs.half * 0.7) / COL));
  /** The height of the floor so many columns to one side, as long as it goes on without a step; else that of the node. */
  const beside = (a: number, dir: number): { dx: number; y: number } => {
    let at = f.y[a]!;
    let far = 0;
    const col = Math.floor(f.x[a]! / COL);
    for (let k = 1; k <= foot; k++) {
      const c = col + dir * k;
      if (c < 0 || c >= f.cols) break;
      let y = NaN;
      for (let b = f.first[c]!; b < f.first[c + 1]!; b++) if (Math.abs(f.y[b]! - at) < DOWN * COL + 4) { y = f.y[b]!; break; }
      if (y !== y) break;
      at = y;
      far = k;
    }
    return { dx: far * COL * dir, y: at };
  };
  /** Whether the whole rig fits where it would stand on a node, tilted as the ground is. */
  const tight = (a: number): boolean => {
    if (!outline) return false;
    if (fits[a] === 0) {
      const l = beside(a, -1);
      const r = beside(a, 1);
      const wide = r.dx - l.dx;
      const x = f.x[a]!;
      const rise = wide > 0 ? (r.y - l.y) / wide : 0;
      const len = Math.sqrt(1 + rise * rise);
      const cos = 1 / len;
      const sin = rise / len;
      // It stands on its ends, or on a hump between them.
      const base = Math.min(f.y[a]!, l.y - l.dx * rise);
      let ok = 1;
      for (let i = 0; i < outline.length; i += 2) {
        const dx = outline[i]!;
        const up = outline[i + 1]!;
        if (solidAt(t, x + dx * cos + up * sin, base + dx * sin - up * cos)) { ok = 2; break; }
      }
      fits[a] = ok;
    }
    return fits[a] === 2;
  };
  const relax = (from: number, to: number, add: number, kind: number): void => {
    if (cost[from]! + add >= cost[to]!) return;
    if (tight(to)) add += COST_TIGHT * (kind === WALK ? 0.4 : 1);
    if (toll) add += toll.get(to) ?? 0;
    const c = cost[from]! + add;
    if (c < cost[to]!) {
      cost[to] = c; prev[to] = from; how[to] = kind;
      push(c, to);
    }
  };
  // On a slope it needs a little more room than it is tall.
  const tall = Math.min(MOST_ROOM - 20, Math.max(LEAST_ROOM, legs.tall * 1.1));
  const span = Math.max(2, Math.min(4, Math.round((legs.half * 1.2) / COL)));
  const clear = (ax: number, ay: number, bx: number, by: number, lift: number): boolean => {
    // (By the longer side.)
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / 16));
    for (let k = 1; k < steps; k++) if (solidAt(t, ax + ((bx - ax) * k) / steps, ay + ((by - ay) * k) / steps - lift)) return false;
    return true;
  };
  /** Whether nothing is in the way of a leap, 28 above the higher end at its top. In short steps, so that it does not slip through a thin floor. */
  const arc = (ax: number, ay: number, bx: number, by: number): boolean => {
    const top = Math.min(ay, by) - 28;
    const rise = Math.sqrt(ay - top);
    const at = rise / (rise + Math.sqrt(by - top));
    const steps = Math.ceil((Math.abs(bx - ax) + ay + by - 2 * top) / 7);
    for (let k = 1; k < steps; k++) {
      const s = k / steps;
      const q = (s - at) / at;
      if (solidAt(t, ax + (bx - ax) * s, top + (ay - top) * q * q)) return false;
    }
    return true;
  };
  cost[start] = 0;
  push(0, start);
  let count = 0;
  while (heapC.length > 0) {
    const a = pop();
    if (done[a]) continue;
    done[a] = 1;
    if (cost[a]! > most) break;
    if (++count >= every) { count = 0; yield; }
    const ax = f.x[a]!;
    const ay = f.y[a]!;
    const col = Math.floor(ax / COL);
    for (const dir of [1, -1]) {
      let walked = false;
      const steep = legs.up ? legs.up[dir > 0 ? 1 : 0]! : UP;
      // Wheels bridge small holes: also straight to the next columns but one.
      for (let k = 1; k <= span; k++) {
        const c = col + dir * k;
        if (c < 0 || c >= f.cols) break;
        for (let b = f.first[c]!; b < f.first[c + 1]!; b++) {
          const up = ay - f.y[b]!;
          if (up > steep * k * COL + 3 || -up > DOWN * k * COL + 3 || f.room[b]! < tall) continue;
          if (k > 1 && !clear(ax, ay, f.x[b]!, f.y[b]!, 6)) continue;
          if (k === 1) walked = true;
          relax(a, b, k * COL + (k > 1 ? 14 : 0) + Math.max(0, up) * 1.2 + (k > 1 ? 0 : Math.abs(up) > 14 ? 10 : 0), WALK);
        }
      }
      // A hop: over a gap, or up onto something. Also from the middle of a slope.
      if (!shut.has(a)) {
        for (let k = 2; k <= leap.cols; k++) {
          const c = col + dir * k;
          if (c < 0 || c >= f.cols) break;
          for (let b = f.first[c]!; b < f.first[c + 1]!; b++) {
            const up = ay - f.y[b]!;
            const add = k * COL + COST_HOP + Math.max(0, up) * 2 + Math.max(0, -up - 120) * 1.5;
            if (cost[a]! + add >= cost[b]! || up > leap.up || up < -260 || f.room[b]! < tall) continue;
            if (!legs.hop(k * COL, up)) continue;
            if (legs.alone) {
              if (!arc(ax, ay - 12, f.x[b]!, f.y[b]! - 12)) continue;
            } else {
              // Roughly, for what lies some battles ahead: over the middle at the height of the hop. A thin floor in between may be gone by then.
              const mx = (ax + f.x[b]!) / 2;
              const my = Math.min(ay, f.y[b]!) - 40;
              if (!clear(ax, ay - 12, mx, my, 0) || !clear(mx, my, f.x[b]!, f.y[b]! - 12, 0)) continue;
            }
            relax(a, b, add, HOP);
          }
        }
      }
      if (walked) continue;
      // Over an edge.
      for (let k = 1; k <= 5; k++) {
        const c = col + dir * k;
        if (c < 0 || c >= f.cols) break;
        let hit = false;
        for (let b = f.first[c]!; b < f.first[c + 1]!; b++) {
          const deep = f.y[b]! - ay;
          if (deep < DOWN * k * COL) { if (deep > -30) hit = true; continue; }
          if (deep > legs.drop || f.room[b]! < Math.min(MOST_ROOM - 10, deep + 40) || !clear(ax, ay - 20, f.x[b]!, ay - 20, 0)) break;
          relax(a, b, k * COL + 60 + deep * 0.5 + Math.max(0, deep - 160) * 2.5, DROP);
          break;
        }
        if (hit) break;
      }
      if (legs.alone) continue;
      // (Only a wall holds it: over an edge it would simply fall.)
      if (!solidAt(t, ax + dir * 16, ay - 14) && !solidAt(t, ax + dir * 30, ay - 24)) continue;
      // Held by a wall: after a battle of pushing against it the winch carries it to the nearest place beyond.
      for (let k = 6; k <= 20; k++) {
        const c = col + dir * k;
        if (c < 0 || c >= f.cols) break;
        let onto = -1;
        for (let b = f.first[c]!; b < f.first[c + 1]! && onto < 0; b++) {
          const up = ay - f.y[b]!;
          if (up <= 280 && up >= -100 && f.room[b]! >= tall + 20) onto = b;
        }
        if (onto < 0) continue;
        relax(a, onto, k * COL + COST_PUSH, PUSH);
        break;
      }
    }
  }
  return out;
}

/** About how many ticks it takes to every node, for a rig that drives so many units a second. `pull`: the share of the normal gravity, for leaps and drops. */
export function ticksTo(r: Reach, speed: number, pull = 1): Float32Array {
  const { floors: f, cost, prev, how } = r;
  const out = new Float32Array(cost.length).fill(Infinity);
  const order = Array.from(cost.keys()).filter((n) => cost[n]! < Infinity).sort((a, b) => cost[a]! - cost[b]! || a - b);
  for (const n of order) {
    const p = prev[n]!;
    if (p < 0) { out[n] = 0; continue; }
    const wide = Math.abs(f.x[n]! - f.x[p]!);
    const up = f.y[p]! - f.y[n]!;
    out[n] = out[p]! + (how[n] === HOP ? 110 / pull : how[n] === DROP ? 50 + Math.sqrt(Math.max(0, -up) / pull) * 3 : how[n] === PUSH ? Infinity : ((wide + Math.max(0, up) * 1.5) / speed) * 60);
  }
  return out;
}

export interface Way {
  x: number[];
  y: number[];
  how: number[];
  nodes: number[];
  /** Cost from the start to each node. */
  cost: number[];
}

/** The nodes from the start to a place, or null if there is no way. */
export function wayTo(r: Reach, to: number): Way | null {
  if (to < 0 || r.cost[to] === Infinity) return null;
  const nodes: number[] = [];
  for (let n = to; n >= 0; n = r.prev[n]!) nodes.push(n);
  nodes.reverse();
  return { x: nodes.map((n) => r.floors.x[n]!), y: nodes.map((n) => r.floors.y[n]!), how: nodes.map((n) => r.how[n]!), nodes, cost: nodes.map((n) => r.cost[n]!) };
}
