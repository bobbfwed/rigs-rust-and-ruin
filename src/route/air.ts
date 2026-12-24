// Finding a way through the air: how far it is from every place of a map to the nearest ground, and the quickest way
// between two places that keeps a rig clear of it. Flown by fly.ts.

import { groundGap, solidAt } from '../sim/terrain';
import type { Terrain } from '../sim/terrain';
import { CELL } from '../sim/types';

/** Width of a cell of the air. */
export const AIR = 20;
/** Nobody flies higher than this: there the thrusters fade. */
const TOP = 190;
/** So near the sides of the map the wind pushes a rig back. */
const SIDES = 200;

export interface Air {
  cols: number;
  rows: number;
  /** Units from the middle of a cell to the nearest ground, about; 0 inside it. */
  gap: Float32Array;
}

const known = new WeakMap<Terrain, Air>();

/** Whether there is any ground in the cell round a point. In nine looks, 6 or 7 apart also from those of the next cell: a girder is thinner than a cell. */
function anySolid(t: Terrain, x: number, y: number): boolean {
  for (let dy = -7; dy <= 7; dy += 7) for (let dx = -7; dx <= 7; dx += 7) if (solidAt(t, x + dx, y + dy)) return true;
  return false;
}

/** The air over a ground, worked out once, in steps of some rows. */
export function* airSteps(t: Terrain): Generator<void, Air> {
  const old = known.get(t);
  if (old) return old;
  const cols = Math.floor((t.w * CELL) / AIR);
  const rows = Math.floor((t.h * CELL) / AIR);
  const gap = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * AIR;
      const y = (r + 0.5) * AIR;
      const free = groundGap(t, x, y) > AIR || !anySolid(t, x, y);
      gap[r * cols + c] = free ? 4000 : 0;
    }
    if (r % 4 === 3) yield;
  }
  const near = AIR;
  const slant = AIR * Math.SQRT2;
  const relax = (i: number, j: number, d: number): void => { const v = gap[j]! + d; if (v < gap[i]!) gap[i] = v; };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c > 0) relax(i, i - 1, near);
      if (r > 0) {
        relax(i, i - cols, near);
        if (c > 0) relax(i, i - cols - 1, slant);
        if (c < cols - 1) relax(i, i - cols + 1, slant);
      }
    }
    if (r % 20 === 19) yield;
  }
  for (let r = rows - 1; r >= 0; r--) {
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      if (c < cols - 1) relax(i, i + 1, near);
      if (r < rows - 1) {
        relax(i, i + cols, near);
        if (c < cols - 1) relax(i, i + cols + 1, slant);
        if (c > 0) relax(i, i + cols - 1, slant);
      }
    }
    if (r % 20 === 0) yield;
  }
  const air = { cols, rows, gap };
  known.set(t, air);
  return air;
}

/** How far the nearest ground is, about; off the map 0, above it far. */
export function clearAt(a: Air, x: number, y: number): number {
  const c = Math.floor(x / AIR);
  const r = Math.floor(y / AIR);
  if (c < 0 || c >= a.cols || r >= a.rows) return 0;
  return a.gap[Math.max(0, r) * a.cols + c]!;
}

/** Whether a rig that needs so much room can go straight from one place to another. */
export function openAir(a: Air, x0: number, y0: number, x1: number, y1: number, need: number): boolean {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / AIR));
  for (let k = 1; k <= n; k++) if (clearAt(a, x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n) < need) return false;
  return true;
}

export interface AirReach {
  air: Air;
  /** By cell of every second row and column (`wide` of them in a row): cost in units of open air, and the cell before. */
  wide: number;
  cost: Float32Array;
  prev: Int32Array;
}

const STEP = 2;
/** Cells looked at between two pauses. */
const PAUSE = 700;

/**
 * The quickest ways through the air from a place to everywhere, or until `to` is reached. `need`: the room a rig needs to each side of
 * its middle. Close to where it begins it may do with less. Close to the ground it goes slower, so that costs more.
 */
export function* airFrom(a: Air, x: number, y: number, need: number, to: { x: number; y: number } | null, most = Infinity): Generator<void, AirReach> {
  const wide = Math.floor(a.cols / STEP);
  const high = Math.floor(a.rows / STEP);
  const size = AIR * STEP;
  const cost = new Float32Array(wide * high).fill(Infinity);
  const prev = new Int32Array(wide * high).fill(-1);
  const done = new Uint8Array(wide * high);
  const out: AirReach = { air: a, wide, cost, prev };
  const cellOf = (px: number, py: number): number => Math.max(0, Math.min(high - 1, Math.floor(py / size))) * wide + Math.max(0, Math.min(wide - 1, Math.floor(px / size)));
  const start = cellOf(x, y);
  const goal = to ? cellOf(to.x, to.y) : -1;
  // Buckets instead of a heap: every step costs at least 40.
  const WIDTH = 40;
  const buckets: number[][] = [[start]];
  cost[start] = 0;
  let count = 0;
  for (let b = 0; b < buckets.length; b++) {
    const list = buckets[b];
    if (!list) continue;
    if (b * WIDTH > most) break;
    for (let i = 0; i < list.length; i++) {
      const n = list[i]!;
      if (done[n]) continue;
      done[n] = 1;
      if (n === goal) return out;
      if (++count % PAUSE === 0) yield;
      const c = n % wide;
      const r = (n - c) / wide;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const cc = c + dc;
        const rr = r + dr;
        if (cc < 0 || cc >= wide || rr < 0 || rr >= high) continue;
        const m = rr * wide + cc;
        if (done[m]) continue;
        const px = (cc + 0.5) * size;
        const py = (rr + 0.5) * size;
        if (py < TOP && dr <= 0) continue;
        const room = clearAt(a, px, py);
        const close = Math.abs(px - x) < 90 && Math.abs(py - y) < 90;
        if (room < need && !(close && room > 24) && m !== goal) continue;
        const tight = 1.5 * Math.max(0, Math.min(1, (need + 120 - room) / 120));
        const edge = px < SIDES || px > a.cols * AIR - SIDES ? 1 : 0;
        const v = cost[n]! + size * (dr !== 0 && dc !== 0 ? Math.SQRT2 : 1) * (1 + tight + edge);
        if (v >= cost[m]!) continue;
        cost[m] = v;
        prev[m] = n;
        const k = Math.floor(v / WIDTH);
        (buckets[k] ??= []).push(m);
      }
    }
  }
  return out;
}

/** The cost of the cell a place lies in. */
export function airCost(r: AirReach, x: number, y: number): number {
  const c = Math.floor(x / (AIR * STEP));
  const row = Math.max(0, Math.floor(y / (AIR * STEP)));
  const n = row * r.wide + c;
  return c >= 0 && c < r.wide && n < r.cost.length ? r.cost[n]! : Infinity;
}

/** The corners of the way to a place, x and y in turns, straight wherever there is room for it. Null: there is none. */
export function airWay(r: AirReach, x0: number, y0: number, x1: number, y1: number, need: number): number[] | null {
  const size = AIR * STEP;
  if (airCost(r, x1, y1) === Infinity) return null;
  const pts: number[] = [];
  for (let n = Math.max(0, Math.floor(y1 / size)) * r.wide + Math.floor(x1 / size); n >= 0; n = r.prev[n]!) pts.unshift(((n % r.wide) + 0.5) * size, (Math.floor(n / r.wide) + 0.5) * size);
  pts[0] = x0; pts[1] = y0;
  if (pts.length < 4) pts.push(x1, y1);
  pts[pts.length - 2] = x1; pts[pts.length - 1] = y1;
  const out = [x0, y0];
  for (let i = 0; i < pts.length - 2;) {
    let k = i + 2;
    // The furthest corner that it sees from here, with some air to spare.
    for (let j = pts.length - 2; j > k; j -= 2) if (openAir(r.air, pts[i]!, pts[i + 1]!, pts[j]!, pts[j + 1]!, need + 14)) { k = j; break; }
    out.push(pts[k]!, pts[k + 1]!);
    i = k;
  }
  return out;
}
