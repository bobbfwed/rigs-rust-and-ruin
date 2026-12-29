// Standing a rig on the ground: level, free of the ground and of the other rigs, as near as possible to
// where its Core is. Used when a match starts, when rigs are jacked upright after a battle, and once
// more at the start of a battle, because a rig may have grown while it was planned.

import { CORE_R, CRADLE_HALF, JOINT_R, PARTS, SAMPLE_SPACING, isWheel, materialIndex, partIndex, MATERIALS, CORE_MASS } from './constants';
import { groundGap, solidAt } from './terrain';
import type { Terrain } from './terrain';
import { CELL, GRID, jointX, jointY } from './types';
import type { Rig } from './types';

const BAND = 10;
/** Free space kept between two rigs. */
const BETWEEN = 8;

/** The outline of a rig around its Core, for testing places. */
export interface Shape {
  /** Points to keep out of the ground, lowest first: x, y, radius. */
  pts: Float64Array;
  /** Lowest point of the rig in each strip of BAND units: x and y. */
  under: Float64Array;
  /** Widest reach to the left and right in each strip of height, from `band0` down. */
  band0: number;
  lo: Float64Array;
  hi: Float64Array;
  top: number;
  bottom: number;
  left: number;
  right: number;
  /** Where its weight is, sideways. */
  centre: number;
}

export function shapeOf(rig: Rig): Shape {
  const pts: number[] = [];
  const add = (x: number, y: number, r: number): void => { pts.push(x, y, r); };
  let mass = CORE_MASS + (rig.ballast ?? 0);
  let moment = 0;
  add(0, 0, CORE_R);
  const h = CRADLE_HALF * GRID;
  for (const x of [-h, 0, h]) for (const y of [-h, 0, h]) if (x !== 0 || y !== 0) add(x, y, JOINT_R);
  for (const b of rig.beams) {
    const ax = jointX(b.a) * GRID, ay = jointY(b.a) * GRID, bx = jointX(b.b) * GRID, by = jointY(b.b) * GRID;
    const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
    const m = len * MATERIALS[materialIndex(b.mat)]!.mass;
    mass += m;
    moment += (m * (ax + bx)) / 2;
    const n = Math.max(1, Math.ceil(len / SAMPLE_SPACING));
    for (let i = 0; i <= n; i++) add(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, JOINT_R);
  }
  for (const p of rig.parts) if (isWheel(p.kind)) add(jointX(p.at) * GRID, jointY(p.at) * GRID, PARTS[partIndex(p.kind)]!.r);

  const n = pts.length / 3;
  const order = Array.from({ length: n }, (_, i) => i);
  const low = (i: number): number => pts[i * 3 + 1]! + pts[i * 3 + 2]!;
  order.sort((i, j) => low(j) - low(i) || i - j);
  const sorted = new Float64Array(n * 3);
  let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
  order.forEach((i, k) => {
    const x = pts[i * 3]!, y = pts[i * 3 + 1]!, r = pts[i * 3 + 2]!;
    sorted[k * 3] = x; sorted[k * 3 + 1] = y; sorted[k * 3 + 2] = r;
    top = Math.min(top, y - r); bottom = Math.max(bottom, y + r);
    left = Math.min(left, x - r); right = Math.max(right, x + r);
  });
  const band0 = Math.floor(top / BAND);
  const bands = Math.floor(bottom / BAND) - band0 + 1;
  const lo = new Float64Array(bands).fill(Infinity);
  const hi = new Float64Array(bands).fill(-Infinity);
  const cols = Math.floor((right - left) / BAND) + 1;
  const colX = new Float64Array(cols);
  const colY = new Float64Array(cols).fill(-Infinity);
  for (let k = 0; k < n; k++) {
    const x = sorted[k * 3]!, y = sorted[k * 3 + 1]!, r = sorted[k * 3 + 2]!;
    for (let b = Math.floor((y - r) / BAND); b <= Math.floor((y + r) / BAND); b++) {
      lo[b - band0] = Math.min(lo[b - band0]!, x - r);
      hi[b - band0] = Math.max(hi[b - band0]!, x + r);
    }
    const c = Math.floor((x - left) / BAND);
    if (y + r > colY[c]!) { colY[c] = y + r; colX[c] = x; }
  }
  const under: number[] = [];
  for (let c = 0; c < cols; c++) if (colY[c]! > -Infinity) under.push(colX[c]!, colY[c]!);
  return { pts: sorted, under: Float64Array.from(under), band0, lo, hi, top, bottom, left, right, centre: moment / mass };
}

export interface Placed {
  x: number;
  y: number;
  shape: Shape;
}

/** Whether two rigs reach into each other. */
export function rigsMeet(a: Placed, b: Placed): boolean {
  if (a.y + a.shape.top > b.y + b.shape.bottom + BETWEEN || b.y + b.shape.top > a.y + a.shape.bottom + BETWEEN) return false;
  const shift = (a.y - b.y) / BAND;
  for (let i = 0; i < a.shape.lo.length; i++) {
    if (a.shape.lo[i] === Infinity) continue;
    const at = Math.floor(i + a.shape.band0 + shift) - b.shape.band0;
    for (let k = at - 1; k <= at + 1; k++) {
      if (k < 0 || k >= b.shape.lo.length || b.shape.lo[k] === Infinity) continue;
      if (a.x + a.shape.lo[i]! < b.x + b.shape.hi[k]! + BETWEEN && a.x + a.shape.hi[i]! > b.x + b.shape.lo[k]! - BETWEEN) return true;
    }
  }
  return false;
}

function free(t: Terrain, s: Shape, x: number, y: number): boolean {
  const { pts } = s;
  for (let i = 0; i < pts.length; i += 3) {
    const px = x + pts[i]!;
    const py = y + pts[i + 1]!;
    const r = pts[i + 2]! - 0.5;
    if (solidAt(t, px, py + r) || solidAt(t, px, py - r)) return false;
    if (r > 4 && (solidAt(t, px - r, py) || solidAt(t, px + r, py) || solidAt(t, px - r * 0.7, py + r * 0.7) || solidAt(t, px + r * 0.7, py + r * 0.7))) return false;
  }
  return true;
}

/** At least this far in every direction there is no ground near any point of a rig. */
function airBelow(t: Terrain, s: Shape, x: number, y: number): number {
  const { pts } = s;
  let least = Infinity;
  for (let i = 0; i < pts.length; i += 3) {
    const gap = groundGap(t, x + pts[i]!, y + pts[i + 1]!) - pts[i + 2]!;
    if (gap < least) least = gap;
    if (least < 2 * LIFT_STEP) return 0;
  }
  return least;
}

/** How far the ground is below a point, up to `most`. */
function gapBelow(t: Terrain, x: number, y: number, most: number): number {
  for (let d = 0; d < most; d += 2) if (solidAt(t, x, y + d)) return d;
  return most;
}

const STEP_X = 8;
const NEAR = 420;
const STEP_FAR = 40;
const LIFT_STEP = 4;
const LIFT_MAX = 420;
/** What counts against a place, in units of sideways distance. */
const LIFT_COST = 0.6;
const DROP_COST = 0.25;
const SLOPE_COST = 160;
const TIPPING_COST = 130;

/**
 * The best place for a rig near (x, y), or null if the whole map has none. `allowed` can rule places out
 * by where the Core would be.
 */
export function findPlace(t: Terrain, s: Shape, x: number, y: number, others: readonly Placed[], allowed: (x: number, y: number) => boolean = () => true): { x: number; y: number } | null {
  const wide = t.w * CELL;
  const deep = t.h * CELL;
  let best: { x: number; y: number } | null = null;
  let bestCost = Infinity;
  const look = (cx: number): void => {
    const far = Math.abs(cx - x);
    if (far >= bestCost || cx + s.left < 4 || cx + s.right > wide - 4) return;
    let cy = y;
    let lift = 0;
    while (!free(t, s, cx, cy)) {
      lift += LIFT_STEP;
      cy = y - lift;
      if (lift > LIFT_MAX || far + lift * LIFT_COST >= bestCost) return;
    }
    // Down again until it stands on something, through open air in leaps.
    while (free(t, s, cx, cy + LIFT_STEP)) {
      cy += LIFT_STEP * Math.max(1, Math.floor(airBelow(t, s, cx, cy + LIFT_STEP) / LIFT_STEP));
      if (cy + s.top > deep || far + Math.max(0, cy - y) * DROP_COST >= bestCost) return;
    }
    while (free(t, s, cx, cy + 1)) cy += 1;
    cy = Math.round(cy) + 0;
    let cost = far + Math.max(0, y - cy) * LIFT_COST + Math.max(0, cy - y) * DROP_COST;
    if (cost >= bestCost || !allowed(cx, cy)) return;
    // What it stands on to the left and to the right of its weight: level is best, one side in the air is bad.
    let lGap = 60, rGap = 60, lX = -20, rX = 20;
    for (let i = 0; i < s.under.length; i += 2) {
      const ux = s.under[i]!;
      const uy = cy + s.under[i + 1]!;
      if (uy < cy + s.bottom - 60) continue;
      const g = gapBelow(t, cx + ux, uy, 60);
      if (ux < s.centre - 4 && g < lGap) { lGap = g; lX = ux; }
      if (ux > s.centre + 4 && g < rGap) { rGap = g; rX = ux; }
    }
    if (lGap >= 60 || rGap >= 60) cost += TIPPING_COST;
    else cost += (Math.abs(lGap - rGap) / Math.max(20, rX - lX)) * SLOPE_COST;
    if (cost >= bestCost) return;
    const here: Placed = { x: cx, y: cy, shape: s };
    for (const o of others) if (rigsMeet(here, o)) return;
    bestCost = cost;
    best = { x: cx, y: cy };
  };
  x = Math.round(x) + 0;
  y = Math.round(y) + 0;
  look(x);
  for (let d = STEP_X; d <= NEAR && d < bestCost; d += STEP_X) {
    look(x - d);
    look(x + d);
  }
  if (best === null) {
    for (let d = NEAR + STEP_FAR; d <= wide && d < bestCost; d += STEP_FAR) {
      look(x - d);
      look(x + d);
    }
  }
  return best;
}
