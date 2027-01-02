// The ground: a grid of cells, each of one material. It is always built from "map + seed + list of
// holes" and from nothing else, so every browser has the same ground and the saved state stays small.
//
// What the rest of the game uses:
//   buildTerrain(map, seed, carves)   the ground of a map with all holes made so far
//   carveTerrain(t, carve)            one more hole; afterwards t.rx0..t.ry1 is the changed rectangle
//                                     (world units) and t.fall* describes ground that came loose
//   density(t, x, y)                  0 (open air) to 25 (deep inside); the surface is where it is
//                                     12.5. Also leaves the slope in t.gx, t.gy. All contact uses this
//                                     smoothed field, so slopes made of square cells feel smooth.
//   solidAt, surfaceBelow, rayGround  helpers for placing rigs and for shells
//
// Loose ground: after each hole, ground that no longer hangs on an anchor, the bottom or a side of
// the map, and has open air under it, crumbles: its cells are removed and the physics lets a few
// stones fall in its place. It is not put back down as ground, because then the ground would depend
// on the physics and could no longer be rebuilt from the list of holes. A loose piece with ground
// close below a good part of its underside (the roof of a tunnel) stays, unless it is a crumb: in this flat picture it looks cut off, but
// it would be held from behind. Only pieces of fewer than LOOSE_LIMIT cells are found (the search
// stops there to stay cheap); a bigger piece counts as held.

import { AIR, ANCHOR, DIRT, GIRDER, GROUND_GIVES, LOOSE_LIMIT, ROCK, RUBBLE_MAX } from './constants';
import { noise1, noise2 } from './fixed';
import { CELL } from './types';
import type { Carve, RuinKind } from './types';

/**
 * One piece of a map, of one material: either everything between a top line and a bottom line, or
 * (with `outline`) everything inside a closed line, which can overhang, lean and curl as it likes.
 */
export interface MapPiece {
  mat: number;
  /** The top edge as x, y, x, y ... with rising x. Straight lines between the points. */
  top: number[];
  /** The bottom edge, over the same span. */
  bottom: number[];
  /** How far wind and weather moved the underside, in units (the top gets less than half of it). 0 for built things. */
  rough: number;
  /** For dirt: below this depth it is rock. 0: dirt all the way. */
  skin: number;
  /**
   * The corners of a closed shape as x, y, x, y ..., either way round. Then `top` and `bottom` only
   * say from which x to which x the shape is painted (all of it, normally): a piece whose `top` has
   * no width paints nothing, which is how the drawing code leaves a cave out.
   */
  outline?: number[];
  /** With `outline`: how far from a corner the rounding starts, in units. Flat stretches stay flat. */
  round?: number;
  /** With `outline`: openings right through the shape, where the sky shows (a cave shows its back wall). */
  holes?: number[][];
}

/** The safe area during one round, in world units. */
export interface RuinStep {
  left: number;
  right: number;
  /** Everything below this height is lost (the water, on a map that floods). */
  floor: number;
}

/**
 * The halves of a map are never equally good, and with teams that is not evened out by some of either side
 * having the better starts.
 */
export interface TeamStarts {
  /** Instead of `picks`, for some numbers of players. */
  picks?: Readonly<Record<number, readonly number[]>>;
  /** Instead of `extra`, from 3 players on. Set by bot matches (`tools/match.mjs --teams`), see `extraFor` in maps.ts. */
  extra: HalfMoney;
  /** The same for live rounds, where other things count: everybody is under way at once and shoots while driving. */
  live: HalfMoney;
}

/** The extra money of every player of the western and of the eastern team: up to six players in all, and seven or eight. */
export interface HalfMoney {
  few: readonly [west: number, east: number];
  many: readonly [west: number, east: number];
}

export interface MapDef {
  id: string;
  name: string;
  /** Size in world units. */
  w: number;
  h: number;
  ruin: RuinKind;
  /** Painted in order; a piece of AIR cuts a cave. */
  pieces: MapPiece[];
  /** Where rigs start: x, y pairs for 8 seats. A rig is set down on the ground below the point. */
  starts: number[];
  /** For fewer players: which of the eight starts are used, by number of players. See `startsFor` in maps.ts. */
  picks?: Readonly<Record<number, readonly number[]>>;
  /** Extra money for those with the long way or the ruin close by, for each start used, by number of players (missing: none). Everybody is told. */
  extra?: Readonly<Record<number, readonly number[]>>;
  /** What is different in a match of two teams, one on each side of the map. */
  teams?: TeamStarts;
  /** The safe area at the start of round 1, 2, 3 ...; the last one stays. During a battle it moves on to the next. */
  ruinPlan?: readonly RuinStep[];
  /** Where the last dry ground is, if that is not halfway between the borders: there those go who know of nobody (`middleX` in ruin.ts). */
  middle?: number;
}

/** While loose ground is searched for, the state of a cell is kept in the spare bits of its material. */
const MAT_BITS = 31;
const SEEN = 32;
const HELD = 64;
const LOOSE = 96;

/** Cells per side of a coarse block, used to skip empty sky quickly. */
const BLOCK = 4;

export interface Terrain {
  /** Size in cells. */
  w: number;
  h: number;
  /** Material of each cell, row by row. */
  mat: Uint8Array;
  /** Solid cells among the 5 x 5 around each cell: 0 to 25. */
  den: Uint8Array;
  /**
   * For each coarse block of 4 x 4 cells: how many blocks away the nearest ground was when the map
   * was built (0: in this block). Holes only take ground away, so this never overstates the distance,
   * which is all that the callers need: it only says where work can be skipped.
   */
  far: Uint8Array;
  bw: number;
  bh: number;
  /** Slope of the density at the last `density` call, per unit. Points into the ground. */
  gx: number;
  gy: number;
  /** The rectangle changed by the last hole, in world units (x1 and y1 not included). */
  rx0: number;
  ry0: number;
  rx1: number;
  ry1: number;
  /** Ground that came loose with the last hole: number of cells, and a few points inside it. */
  fallCells: number;
  fallCount: number;
  fallX: Float64Array;
  fallY: Float64Array;
  /** Number of holes made, for the hash. */
  holes: number;
  queue: Int32Array;
  trail: Int32Array;
  /** A few rows of work space for the smoothing. */
  scratch: Uint8Array;
}

function poly(pts: number[], x: number): number {
  const n = pts.length;
  if (x <= pts[0]!) return pts[1]!;
  for (let i = 2; i < n; i += 2) {
    const x1 = pts[i]!;
    if (x <= x1) {
      const x0 = pts[i - 2]!;
      const y0 = pts[i - 1]!;
      const y1 = pts[i + 1]!;
      return x1 > x0 ? y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) : y1;
    }
  }
  return pts[n - 1]!;
}

/** Points along the outline are at most this far apart, so that weather can move them. */
const OUTLINE_STEP = 9;

/**
 * Turns the corners of a closed shape into a fine line: corners rounded, the whole thing roughened by
 * noise (floors a third as much as walls and ceilings, so that wheels like them). Adds x, y pairs to `out`.
 */
function traceOutline(pts: number[], round: number, rough: number, hollow: boolean, seed: number, out: number[]): void {
  const n = pts.length / 2;
  const line: number[] = [];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const bx = pts[i * 2]!;
    const by = pts[i * 2 + 1]!;
    const h = ((i + n - 1) % n) * 2;
    const k = ((i + 1) % n) * 2;
    const ax = pts[h]!;
    const ay = pts[h + 1]!;
    const cx = pts[k]!;
    const cy = pts[k + 1]!;
    area += bx * cy - cx * by;
    const la = Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
    const lc = Math.sqrt((cx - bx) * (cx - bx) + (cy - by) * (cy - by));
    if (la === 0 || lc === 0) continue;
    // Rounded from ra before the corner to rc after it; at most half way to the next corner.
    const ra = Math.min(round, la / 2) / la;
    const rc = Math.min(round, lc / 2) / lc;
    const px = bx + (ax - bx) * ra;
    const py = by + (ay - by) * ra;
    const qx = bx + (cx - bx) * rc;
    const qy = by + (cy - by) * rc;
    const bend = Math.max(1, Math.ceil((la * ra + lc * rc) / OUTLINE_STEP));
    for (let s = 0; s <= bend; s++) {
      const f = s / bend;
      const g = 1 - f;
      line.push(px * g * g + bx * 2 * f * g + qx * f * f, py * g * g + by * 2 * f * g + qy * f * f);
    }
    // The straight stretch up to where the next corner's rounding starts.
    const rn = Math.min(round, lc / 2) / lc;
    const run = lc * (1 - rc - rn);
    const steps = Math.floor(run / OUTLINE_STEP);
    for (let s = 1; s <= steps; s++) {
      const f = rc + ((1 - rc - rn) * s) / (steps + 1);
      line.push(bx + (cx - bx) * f, by + (cy - by) * f);
    }
  }
  const m = line.length / 2;
  if (rough <= 0) {
    for (let i = 0; i < line.length; i++) out.push(line[i]!);
    return;
  }
  // A floor is where the shape's outside points up; inside a hollow it points down.
  const out1 = (area > 0 ? 1 : -1) * (hollow ? -1 : 1);
  for (let i = 0; i < m; i++) {
    const x = line[i * 2]!;
    const y = line[i * 2 + 1]!;
    const a = ((i + m - 2) % m) * 2;
    const b = ((i + 2) % m) * 2;
    const dx = line[b]! - line[a]!;
    const dy = line[b + 1]! - line[a + 1]!;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) {
      out.push(x, y);
      continue;
    }
    const nx = dy / len;
    const ny = -dx / len;
    // 1 on level floors, 0 on walls, below 0 on ceilings (y points down).
    const up = -ny * out1;
    const k = up > 0.6 ? 0.3 : up > 0.1 ? 1 - ((up - 0.1) * 0.7) / 0.5 : 1;
    const d = rough * k * (0.68 * noise2(x / 74, y / 74, seed) + 0.32 * noise2(x / 23, y / 23, seed + 1));
    out.push(x + nx * d, y + ny * d);
  }
}

function fillOutline(t: Terrain, p: MapPiece, seed: number): void {
  const w = t.w;
  const h = t.h;
  const mat = t.mat;
  const cx0 = Math.max(0, Math.floor(p.top[0]! / CELL));
  const cx1 = Math.min(w, Math.ceil(p.top[p.top.length - 2]! / CELL));
  if (cx0 >= cx1) return;
  const round = p.round ?? 0;
  const loops: number[][] = [];
  const main: number[] = [];
  traceOutline(p.outline!, round, p.rough, p.mat === AIR, seed, main);
  loops.push(main);
  for (const hole of p.holes ?? []) {
    const line: number[] = [];
    traceOutline(hole, round, p.rough, true, seed, line);
    loops.push(line);
  }
  // Where the lines cross the middle of each row of cells: counted first, then filed row by row.
  const first = new Int32Array(h + 1);
  let xs = new Float64Array(0);
  const fill = new Int32Array(h);
  for (let pass = 0; pass < 2; pass++) {
    for (const line of loops) {
      const n = line.length;
      let x0 = line[n - 2]!;
      let y0 = line[n - 1]!;
      for (let i = 0; i < n; i += 2) {
        const x1 = line[i]!;
        const y1 = line[i + 1]!;
        const lo = Math.max(0, Math.ceil(Math.min(y0, y1) / CELL - 0.5));
        const hi = Math.min(h, Math.ceil(Math.max(y0, y1) / CELL - 0.5));
        if (pass === 0) {
          for (let r = lo; r < hi; r++) first[r + 1]!++;
        } else {
          for (let r = lo; r < hi; r++) xs[fill[r]!++] = x0 + ((x1 - x0) * ((r + 0.5) * CELL - y0)) / (y1 - y0);
        }
        x0 = x1;
        y0 = y1;
      }
    }
    if (pass === 0) {
      for (let r = 0; r < h; r++) {
        first[r + 1]! += first[r]!;
        fill[r] = first[r]!;
      }
      xs = new Float64Array(first[h]!);
    }
  }
  // How far down each column has been painted without a gap, for the rock under the dirt.
  const skinned = p.mat === DIRT && p.skin > 0;
  const lastRow = new Int32Array(skinned ? w : 0).fill(-9);
  const run = new Int32Array(skinned ? w : 0);
  const skin = new Int32Array(skinned ? w : 0);
  if (skinned) for (let cx = cx0; cx < cx1; cx++) skin[cx] = Math.round((p.skin * (1 + 0.4 * noise1((cx * CELL) / 37, seed + 4))) / CELL);
  for (let r = 0; r < h; r++) {
    const a = first[r]!;
    const b = first[r + 1]!;
    for (let i = a + 1; i < b; i++) {
      const v = xs[i]!;
      let j = i - 1;
      while (j >= a && xs[j]! > v) {
        xs[j + 1] = xs[j]!;
        j--;
      }
      xs[j + 1] = v;
    }
    const row = r * w;
    for (let i = a; i + 1 < b; i += 2) {
      const from = Math.max(cx0, Math.ceil(xs[i]! / CELL - 0.5));
      const to = Math.min(cx1, Math.ceil(xs[i + 1]! / CELL - 0.5));
      if (from >= to) continue;
      if (p.mat === AIR) {
        for (let c = row + from; c < row + to; c++) if (mat[c] !== ANCHOR) mat[c] = AIR;
      } else if (skinned) {
        for (let cx = from; cx < to; cx++) {
          const deep = lastRow[cx] === r - 1 ? run[cx]! + 1 : 1;
          lastRow[cx] = r;
          run[cx] = deep;
          mat[row + cx] = deep > skin[cx]! ? ROCK : DIRT;
        }
      } else {
        mat.fill(p.mat, row + from, row + to);
      }
    }
  }
}

function fillPiece(t: Terrain, p: MapPiece, seed: number, index: number): void {
  if (p.outline) {
    fillOutline(t, p, seed + index * 7919);
    return;
  }
  const w = t.w;
  const h = t.h;
  const xa = p.top[0]!;
  const xb = p.top[p.top.length - 2]!;
  const cx0 = Math.max(0, Math.floor(xa / CELL));
  const cx1 = Math.min(w, Math.ceil(xb / CELL));
  const s1 = seed + index * 7919;
  const mat = t.mat;
  for (let cx = cx0; cx < cx1; cx++) {
    const x = (cx + 0.5) * CELL;
    let yt = poly(p.top, x);
    let yb = poly(p.bottom, x);
    if (p.rough > 0) {
      // Fade the roughness out toward the ends, so pieces still meet where the map says.
      const edge = Math.min(1, Math.min(x - xa, xb - x) / 40);
      const k = p.rough * edge;
      // Tops are worn smooth enough to drive on; undersides stay craggy.
      yt += k * 0.4 * (noise1(x / 97, s1) + 0.25 * noise1(x / 41, s1 + 1));
      yb += (k * (noise1(x / 53, s1 + 2) + 0.5 * noise1(x / 17, s1 + 3))) / 1.5;
    }
    let cy0 = Math.round(yt / CELL);
    let cy1 = Math.round(yb / CELL);
    if (cy0 < 0) cy0 = 0;
    if (cy1 > h) cy1 = h;
    let skin = 1 << 30;
    if (p.mat === DIRT && p.skin > 0) skin = cy0 + Math.round((p.skin * (1 + 0.4 * noise1(x / 37, s1 + 4))) / CELL);
    for (let cy = cy0; cy < cy1; cy++) {
      const i = cy * w + cx;
      if (p.mat === AIR && mat[i] === ANCHOR) continue;
      mat[i] = cy >= skin ? ROCK : p.mat;
    }
  }
}

/** Recomputes the smoothed density for the cells of a rectangle (in cells, x1 and y1 not included). */
export function blurRect(t: Terrain, x0: number, y0: number, x1: number, y1: number): void {
  const w = t.w;
  const h = t.h;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > w) x1 = w;
  if (y1 > h) y1 = h;
  const width = x1 - x0;
  if (width <= 0 || y1 <= y0) return;
  const mat = t.mat;
  const den = t.den;
  // For each row, how many of the five cells around each column are solid; the last five rows of that
  // go round in a ring, and `sum` is their total. So one pass is enough, with six rows of work space.
  const ring = t.scratch;
  const sum = width * 5;
  ring.fill(0, 0, width * 6);
  for (let y = y0 - 2; y < y1 + 2; y++) {
    const at = ((y + 5) % 5) * width;
    if (y >= 0 && y < h) {
      const row = y * w;
      let s = 0;
      for (let x = x0 - 2; x < x0 + 2; x++) if (x >= 0 && x < w && mat[row + x] !== 0) s++;
      // The columns whose five cells all lie on the map, and the few at its sides.
      const safe = Math.min(x1, w - 2);
      for (let x = x0, k = 0; x < x1; x++, k++) {
        if (x < safe ? mat[row + x + 2] !== 0 : x + 2 < w && mat[row + x + 2] !== 0) s++;
        ring[sum + k] = ring[sum + k]! - ring[at + k]! + s;
        ring[at + k] = s;
        if (x >= 2 && mat[row + x - 2] !== 0) s--;
      }
    } else {
      for (let k = 0; k < width; k++) {
        ring[sum + k] = ring[sum + k]! - ring[at + k]!;
        ring[at + k] = 0;
      }
    }
    if (y >= y0 + 2) den.set(ring.subarray(sum, sum + width), (y - 2) * w + x0);
  }
}

/** How far every block is from the nearest ground. */
export function buildFar(t: Terrain): void {
  const { w, h, bw, bh, mat, far } = t;
  far.fill(255);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    const brow = Math.floor(y / BLOCK) * bw;
    for (let bx = 0; bx < bw; bx++) {
      if (far[brow + bx] === 0) continue;
      const end = Math.min(w, (bx + 1) * BLOCK);
      for (let x = bx * BLOCK; x < end; x++) if (mat[row + x] !== 0) { far[brow + bx] = 0; break; }
    }
  }
  // Two sweeps give the distance in blocks (counting diagonal steps as one).
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const i = by * bw + bx;
      let d = far[i]!;
      if (bx > 0 && far[i - 1]! + 1 < d) d = far[i - 1]! + 1;
      if (by > 0) {
        if (far[i - bw]! + 1 < d) d = far[i - bw]! + 1;
        if (bx > 0 && far[i - bw - 1]! + 1 < d) d = far[i - bw - 1]! + 1;
        if (bx < bw - 1 && far[i - bw + 1]! + 1 < d) d = far[i - bw + 1]! + 1;
      }
      far[i] = d;
    }
  }
  for (let by = bh - 1; by >= 0; by--) {
    for (let bx = bw - 1; bx >= 0; bx--) {
      const i = by * bw + bx;
      let d = far[i]!;
      if (bx < bw - 1 && far[i + 1]! + 1 < d) d = far[i + 1]! + 1;
      if (by < bh - 1) {
        if (far[i + bw]! + 1 < d) d = far[i + bw]! + 1;
        if (bx < bw - 1 && far[i + bw + 1]! + 1 < d) d = far[i + bw + 1]! + 1;
        if (bx > 0 && far[i + bw - 1]! + 1 < d) d = far[i + bw - 1]! + 1;
      }
      far[i] = d;
    }
  }
}

/** Empty ground of a size in world units. Used by buildTerrain, and directly by tests. */
export function emptyTerrain(wUnits: number, hUnits: number): Terrain {
  const w = Math.ceil(wUnits / CELL);
  const h = Math.ceil(hUnits / CELL);
  const bw = Math.ceil(w / BLOCK);
  const bh = Math.ceil(h / BLOCK);
  return {
    w, h,
    mat: new Uint8Array(w * h),
    den: new Uint8Array(w * h),
    far: new Uint8Array(bw * bh),
    bw, bh,
    gx: 0, gy: 0,
    rx0: 0, ry0: 0, rx1: 0, ry1: 0,
    fallCells: 0,
    fallCount: 0,
    fallX: new Float64Array(RUBBLE_MAX),
    fallY: new Float64Array(RUBBLE_MAX),
    holes: 0,
    queue: new Int32Array(LOOSE_LIMIT + 8),
    trail: new Int32Array(LOOSE_LIMIT * 4 + 32),
    scratch: new Uint8Array(w * 6),
  };
}

/** Call after writing cells of `mat` by hand (tests, tools): makes the smoothed density fit again. */
export function finishTerrain(t: Terrain): void {
  blurRect(t, 0, 0, t.w, t.h);
  buildFar(t);
}

/** The ground of a map with every hole in `carves` made, in order. */
export function buildTerrain(map: MapDef, seed: number, carves: readonly Carve[]): Terrain {
  const t = emptyTerrain(map.w, map.h);
  for (let i = 0; i < map.pieces.length; i++) fillPiece(t, map.pieces[i]!, seed, i);
  // The holes do not need the smoothed density, so it is made once at the end.
  for (let i = 0; i < carves.length; i++) carveCells(t, carves[i]!);
  finishTerrain(t);
  return t;
}

/**
 * Smoothed density at a point in world units: 0 in open air, 25 deep inside, 12.5 at the surface.
 * Leaves its slope per unit in t.gx and t.gy (pointing into the ground).
 */
export function density(t: Terrain, x: number, y: number): number {
  const fx = x / CELL - 0.5;
  const fy = y / CELL - 0.5;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  if (ix < 0 || iy < 0 || ix >= t.w - 1 || iy >= t.h - 1) {
    t.gx = 0;
    t.gy = 0;
    return 0;
  }
  const den = t.den;
  const i = iy * t.w + ix;
  const d00 = den[i]!;
  const d10 = den[i + 1]!;
  const d01 = den[i + t.w]!;
  const d11 = den[i + t.w + 1]!;
  if (d00 + d10 + d01 + d11 === 0) {
    t.gx = 0;
    t.gy = 0;
    return 0;
  }
  const tx = fx - ix;
  const ty = fy - iy;
  const top = d00 + (d10 - d00) * tx;
  const bot = d01 + (d11 - d01) * tx;
  t.gx = ((d10 - d00) * (1 - ty) + (d11 - d01) * ty) / CELL;
  t.gy = (bot - top) / CELL;
  return top + (bot - top) * ty;
}

/** The ground is at least this far from the point, in units. Cheap, and never too large. */
export function groundGap(t: Terrain, x: number, y: number): number {
  let bx = Math.floor(x / (CELL * BLOCK));
  let by = Math.floor(y / (CELL * BLOCK));
  // A point outside the map is no nearer to any ground than the edge beside it.
  if (bx < 0) bx = 0;
  else if (bx >= t.bw) bx = t.bw - 1;
  if (by < 0) by = 0;
  else if (by >= t.bh) by = t.bh - 1;
  const d = t.far[by * t.bw + bx]!;
  return d <= 1 ? 0 : (d - 1) * (CELL * BLOCK);
}

/** True inside the ground (by the smoothed surface that contact uses). */
export function solidAt(t: Terrain, x: number, y: number): boolean {
  return density(t, x, y) > 12.5;
}

/** Material of the cell at a point; AIR outside the map. */
export function materialAt(t: Terrain, x: number, y: number): number {
  const cx = Math.floor(x / CELL);
  const cy = Math.floor(y / CELL);
  if (cx < 0 || cy < 0 || cx >= t.w || cy >= t.h) return AIR;
  return t.mat[cy * t.w + cx]!;
}

/** Height of the first ground at or below (x, y), or -1 if there is none down to the bottom. */
export function surfaceBelow(t: Terrain, x: number, y: number): number {
  const bottom = t.h * CELL;
  let yy = y;
  if (solidAt(t, x, yy)) return yy;
  while (yy < bottom) {
    if (solidAt(t, x, yy + 1)) {
      // Close in on the surface to a fraction of a unit.
      let lo = yy;
      let hi = yy + 1;
      for (let k = 0; k < 6; k++) {
        const mid = (lo + hi) / 2;
        if (solidAt(t, x, mid)) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    yy += 1;
  }
  return -1;
}

/**
 * Where the straight path from (x0, y0) to (x1, y1) first enters the ground: 0 to 1 along the
 * path, or -1 if it stays in the air.
 */
export function rayGround(t: Terrain, x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.sqrt(dx * dx + dy * dy);
  const steps = Math.max(1, Math.ceil(len));
  for (let k = 0; k <= steps; k++) {
    const f = k / steps;
    const x = x0 + dx * f;
    const y = y0 + dy * f;
    const gap = groundGap(t, x, y);
    if (gap > 6) {
      // Nothing within reach: skip ahead by a little less than the free distance.
      k += Math.floor(gap * (steps / len)) - 6;
      continue;
    }
    if (density(t, x, y) > 12.5) return f;
  }
  return -1;
}

/** A loose piece with ground this close below it (in cells) counts as held, if it is no crumb. */
const PROP_CELLS = 10;
/** A loose piece of fewer cells is a crumb and always falls: as much as a cradle covers (40 x 40 units). Hanging in the air it only got in the way of rigs. */
const CRUMB_CELLS = 400;

// How ragged the edge of each shape is, as a share of its radius.
const RAGGED = [0.12, 0.24, 0.14, 0.05];
// A round crater in dirt gets sloping sides (loose earth slides in), so wheels can climb out.
// The sides run at about 32 degrees (small holes: 24, so that the smallest wheel runs through them) and meet the
// round bottom where it has the same slope. On a hillside they follow the hill, or its upper side would be a wall.
// Each: how far the sides reach and where they begin, as shares of the radius, and how steep they are.
const SLUMP = { reach: 1.9, start: 0.53, slope: 0.62 };
const SLUMP_SMALL = { reach: 2.44, start: 0.41, slope: 0.45 };
/** Holes up to this radius are small: cannon, bomblets, pellets. */
const SMALL_HOLE = 20;
/** The steepest hillside that the sides follow. */
const SLUMP_LIE = 0.7;

function shapeIndex(shape: Carve['shape']): number {
  return shape === 'blast' ? 0 : shape === 'bore' ? 1 : shape === 'scoop' ? 2 : 3;
}

/** The row of the surface in a column near a row: up out of the ground, or down onto it; -1 if there is none within `most` rows. */
function surfaceRow(t: Terrain, cx: number, cy: number, most: number): number {
  if (cx < 0 || cx >= t.w) return -1;
  let y = Math.max(0, Math.min(t.h - 1, cy));
  const up = t.mat[y * t.w + cx] !== AIR;
  for (let k = 0; k <= most; k++) {
    const next = up ? y - 1 : y + 1;
    if (next < 0 || next >= t.h) return -1;
    if ((t.mat[next * t.w + cx] === AIR) === up) return up ? y : next;
    y = next;
  }
  return -1;
}

/** How much the ground falls from left to right over so many units to both sides of a hole; 0 where that cannot be said (in a cave, at a cliff). */
function lieOf(t: Terrain, c: Carve, wide: number): number {
  const far = Math.round(wide / CELL);
  if (far < 1) return 0;
  const cx = Math.floor(c.x / CELL);
  const cy = Math.floor(c.y / CELL);
  const left = surfaceRow(t, cx - far, cy, far);
  const right = surfaceRow(t, cx + far, cy, far);
  return left < 0 || right < 0 ? 0 : Math.max(-SLUMP_LIE, Math.min(SLUMP_LIE, (right - left) / (2 * far)));
}

/** The cells that `sinkRoof` has changed: columns and rows, the last ones not included. Nothing: x0 is not below x1. */
const sunk = { x0: 0, y0: 0, x1: 0, y1: 0 };
function noteSunk(x: number, y0: number, y1: number): void {
  if (x < sunk.x0) sunk.x0 = x;
  if (x + 1 > sunk.x1) sunk.x1 = x + 1;
  if (y0 < sunk.y0) sunk.y0 = y0;
  if (y1 > sunk.y1) sunk.y1 = y1;
}

/** The roof over a slot sinks in where it is thinner than this many times the radius of the slot: the less, the thinner it is. */
const ROOF = 8;
/** The steepest that the rim of its mouth stays, as height per width. */
const RIM_SLOPE = 0.75;
/** So many columns to each side, for every unit of the slot's radius, the rim is looked at. */
const RIM_WIDE = 6;

/**
 * A slot shot flat into the ground leaves a thin crust over a tunnel mouth, in which a wheel would wedge. Such a roof does not
 * hold: it sinks into the slot, all the way where it ends, less and less where it gets thicker. So the ground over it
 * only sags. Through a ridge or a cliff, with much ground above, the slot stays open. What it changed is in `sunk` afterwards.
 */
function sinkRoof(t: Terrain, c: Carve, x0: number, x1: number, y1: number): void {
  const { w, mat } = t;
  const most = Math.round((c.r * ROOF) / CELL);
  const sx = c.x2 - c.x;
  const sy = c.y2 - c.y;
  const wide = sx < 0 ? -sx : sx;
  sunk.x0 = w;
  sunk.y0 = t.h;
  sunk.x1 = 0;
  sunk.y1 = 0;
  if (wide < c.r * 2) return;
  // How high the slot can be in one column.
  const high = Math.ceil((c.r * 2 * 1.2 * Math.sqrt(sx * sx + sy * sy)) / wide / CELL) + 2;
  for (let cx = x0; cx < x1; cx++) {
    const f = ((cx + 0.5) * CELL - c.x) / sx;
    if (f < 0 || f > 1) continue;
    const mid = Math.floor((c.y + sy * f) / CELL);
    if (mid <= most + 4 || mid >= y1 || mid >= t.h - high - 1 || mat[mid * w + cx] !== AIR) continue;
    let roof = mid;
    while (roof > mid - high && mat[(roof - 1) * w + cx] === AIR) roof--;
    let floor = mid + 1;
    while (floor < mid + high && mat[floor * w + cx] === AIR) floor++;
    const gap = floor - roof;
    // Open to the sky already, or no slot.
    if (gap > high || mat[(roof - 1) * w + cx] === AIR || mat[floor * w + cx] === AIR) continue;
    let sky = roof - 1;
    let firm = false;
    for (; sky >= 0 && roof - sky <= most + 1; sky--) {
      const m = mat[sky * w + cx]!;
      if (m === AIR) break;
      if (m === GIRDER || m === ANCHOR) firm = true;
    }
    const thick = roof - 1 - sky;
    if (firm || sky < 0 || thick > most || mat[sky * w + cx] !== AIR) continue;
    const sink = Math.round(gap * (1 - thick / (most + 1)));
    if (sink < 1) continue;
    for (let y = floor - 1 - (gap - sink); y > sky; y--) mat[y * w + cx] = y - sink > sky ? mat[(y - sink) * w + cx]! : AIR;
    noteSunk(cx, sky + 1, floor);
  }
  // The rim round the mouth slides in as well, if it is only a step and not the face of a cliff.
  const from = Math.floor(c.x / CELL);
  const step = Math.round((c.r * 4) / CELL);
  for (const dir of [-1, 1]) {
    let h = surfaceRow(t, from, Math.floor(c.y / CELL), step);
    for (let k = 1; h >= 0 && k <= c.r * RIM_WIDE; k++) {
      const cx = from + dir * k;
      const row = surfaceRow(t, cx, Math.round(h), step);
      const least = h - RIM_SLOPE;
      if (row < 0) break;
      for (let y = row; y < Math.round(least); y++) {
        const m = mat[y * w + cx]!;
        if (m === ANCHOR || m === GIRDER) return;
        mat[y * w + cx] = AIR;
        noteSunk(cx, y, y + 1);
      }
      h = Math.max(row, least);
    }
  }
}

/** Removes the cells of one hole and tidies up. Returns the changed rectangle in t.rx0.. (in cells here). */
function carveCells(t: Terrain, c: Carve): boolean {
  const w = t.w;
  const h = t.h;
  const mat = t.mat;
  const shape = shapeIndex(c.shape);
  const rag = RAGGED[shape]!;
  const r = c.r;
  t.fallCells = 0;
  t.fallCount = 0;
  t.holes++;
  if (!(r > 0)) return false;
  const reach = r * (1 + rag);
  const slide = r <= SMALL_HOLE ? SLUMP_SMALL : SLUMP;
  /** How much the ground falls from left to right around the hole. */
  let lie = 0;
  let ux0: number;
  let ux1: number;
  let uy0: number;
  let uy1: number;
  if (shape === 0) {
    lie = lieOf(t, c, r * slide.reach);
    const more = (lie < 0 ? -lie : lie) * reach * slide.reach;
    ux0 = c.x - reach * slide.reach;
    ux1 = c.x + reach * slide.reach;
    uy0 = c.y - reach - more;
    uy1 = c.y + reach + more;
  } else if (shape === 2) {
    ux0 = c.x - reach;
    ux1 = c.x + reach;
    lie = lieOf(t, c, r);
    const more = (lie < 0 ? -lie : lie) * reach;
    uy0 = c.y - reach * 0.45 - more;
    uy1 = c.y + reach * 0.45 + more;
  } else {
    ux0 = Math.min(c.x, c.x2) - reach;
    ux1 = Math.max(c.x, c.x2) + reach;
    uy0 = Math.min(c.y, c.y2) - reach;
    uy1 = Math.max(c.y, c.y2) + reach;
  }
  let x0 = Math.max(0, Math.floor(ux0 / CELL));
  let x1 = Math.min(w, Math.ceil(ux1 / CELL) + 1);
  let y0 = Math.max(0, Math.floor(uy0 / CELL));
  let y1 = Math.min(h, Math.ceil(uy1 / CELL) + 1);
  if (x0 >= x1 || y0 >= y1) return false;

  const sx = c.x2 - c.x;
  const sy = c.y2 - c.y;
  const sl2 = sx * sx + sy * sy;
  // Bumps of the edge are broad on a round crater (so its sides stay climbable), finer on the other shapes.
  const lattice = Math.max(3, r / CELL / (shape === 0 ? 1.5 : 2.5));
  const seed = c.n | 0;
  let removed = 0;
  for (let cy = y0; cy < y1; cy++) {
    const y = (cy + 0.5) * CELL;
    const dy = y - c.y;
    for (let cx = x0; cx < x1; cx++) {
      const i = cy * w + cx;
      const m = mat[i]!;
      if (m === AIR || m === ANCHOR) continue;
      const x = (cx + 0.5) * CELL;
      const dx = x - c.x;
      // Distance from the shape's middle, as a share of its radius: inside is below 1.
      let d: number;
      if (shape === 0) {
        d = Math.sqrt(dx * dx + dy * dy) / r;
      } else if (shape === 2) {
        // It lies along the hillside: a level one would leave a wall on its upper side.
        const ey = (dy - lie * dx) / 0.42;
        d = Math.sqrt(dx * dx + ey * ey) / r;
      } else {
        let f = sl2 > 0 ? (dx * sx + dy * sy) / sl2 : 0;
        if (f < 0) f = 0;
        else if (f > 1) f = 1;
        const px = dx - sx * f;
        const py = dy - sy * f;
        d = Math.sqrt(px * px + py * py) / r;
      }
      const give = GROUND_GIVES[m]!;
      let hit = false;
      if (d <= give * (1 - rag)) {
        hit = true;
      } else {
        const slump = shape === 0 && m === DIRT;
        if (d <= give * (1 + rag) || (slump && d <= slide.reach * (1 + rag) * 1.3)) {
          const lim = 1 + rag * noise2(cx / lattice, cy / lattice, seed);
          if (d <= give * lim) {
            hit = true;
          } else if (slump) {
            const ax = dx < 0 ? -dx : dx;
            const rr = r * lim;
            const low = dy - lie * dx;
            hit = ax >= slide.start * rr && ax <= slide.reach * rr && low >= -0.5 * rr && low <= slide.slope * (slide.reach * rr - ax);
          }
        }
      }
      if (hit) {
        mat[i] = AIR;
        removed++;
      }
    }
  }
  if (removed === 0) return false;

  if (shape === 3) {
    sinkRoof(t, c, x0, x1, y1);
    // Roof and rim reach further than the slot itself.
    if (sunk.x0 < sunk.x1) {
      x0 = Math.min(x0, sunk.x0);
      y0 = Math.min(y0, sunk.y0);
      x1 = Math.max(x1, sunk.x1);
      y1 = Math.max(y1, sunk.y1);
    }
  }

  // Tidy the edges: nothing thinner than three cells is left standing, and no pit narrower than three.
  x0 = Math.max(0, x0 - 3);
  y0 = Math.max(0, y0 - 3);
  x1 = Math.min(w, x1 + 3);
  y1 = Math.min(h, y1 + 3);
  const solid = (x: number, y: number): boolean => x < 0 || y < 0 || x >= w || y >= h || mat[y * w + x] !== AIR;
  for (let pass = 0; pass < 2; pass++) {
    for (let cy = y0; cy < y1; cy++) {
      for (let cx = x0; cx < x1; cx++) {
        const i = cy * w + cx;
        const m = mat[i]!;
        if (m === AIR || m === ANCHOR) continue;
        const l = solid(cx - 1, cy);
        const rgt = solid(cx + 1, cy);
        const u = solid(cx, cy - 1);
        const dn = solid(cx, cy + 1);
        const thinH = (!l && !rgt) || (!l && !solid(cx + 2, cy)) || (!rgt && !solid(cx - 2, cy));
        const thinV = (!u && !dn) || (!u && !solid(cx, cy + 2)) || (!dn && !solid(cx, cy - 2));
        if (thinH || thinV) mat[i] = AIR;
      }
    }
  }
  const full = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && mat[y * w + x] !== AIR;
  // Pits are filled from their floor upward (so a deep one fills completely); a narrow gap with
  // open air below it is a chimney and stays.
  for (let cy = y1 - 1; cy >= y0; cy--) {
    for (let cx = x0; cx < x1; cx++) {
      const i = cy * w + cx;
      if (mat[i] !== AIR || !full(cx, cy + 1)) continue;
      const l = full(cx - 1, cy);
      const rgt = full(cx + 1, cy);
      if ((l && rgt) || (l && full(cx + 2, cy)) || (rgt && full(cx - 2, cy))) {
        const from = l ? mat[i - 1]! : mat[i + 1]!;
        mat[i] = from === ANCHOR || from === GIRDER ? DIRT : from;
      }
    }
  }

  // Ground that hangs on nothing any more crumbles.
  const queue = t.queue;
  const trail = t.trail;
  let trailN = 0;
  let fx0 = w;
  let fy0 = h;
  let fx1 = 0;
  let fy1 = 0;
  const sx0 = Math.max(0, x0 - 1);
  const sy0 = Math.max(0, y0 - 1);
  const sx1 = Math.min(w, x1 + 1);
  const sy1 = Math.min(h, y1 + 1);
  for (let cy = sy0; cy < sy1 && trailN + LOOSE_LIMIT < trail.length; cy++) {
    for (let cx = sx0; cx < sx1; cx++) {
      const s = cy * w + cx;
      if (mat[s] === AIR || mat[s]! > MAT_BITS) continue;
      // Only cells at an edge can be the start of a loose piece.
      if (full(cx - 1, cy) && full(cx + 1, cy) && full(cx, cy - 1) && full(cx, cy + 1)) continue;
      if (trailN + LOOSE_LIMIT >= trail.length) break;
      let head = 0;
      let tail = 0;
      let held = false;
      queue[tail++] = s;
      mat[s] = mat[s]! | SEEN;
      while (head < tail && !held) {
        const i = queue[head++]!;
        const qx = i % w;
        const qy = (i - qx) / w;
        if ((mat[i]! & MAT_BITS) === ANCHOR || qy === h - 1 || qx === 0 || qx === w - 1) {
          held = true;
          break;
        }
        for (let k = 0; k < 4; k++) {
          const j = k === 0 ? i - 1 : k === 1 ? i + 1 : k === 2 ? i - w : i + w;
          if (k === 2 && qy === 0) continue;
          const mj = mat[j]!;
          if (mj === AIR) continue;
          if (mj > MAT_BITS && (mj & LOOSE) === HELD) {
            held = true;
            break;
          }
          if (mj <= MAT_BITS) {
            if (tail >= LOOSE_LIMIT) {
              held = true;
              break;
            }
            mat[j] = mj | SEEN;
            queue[tail++] = j;
          }
        }
      }
      if (!held) {
        // Cut loose in this flat picture. But if there is ground close below much of it (the
        // roof of a tunnel, the top of a ridge with a slot shot through it), it is taken to be held
        // from behind and stays; only what has open air under it comes down, and crumbs.
        for (let k = 0; k < tail; k++) mat[queue[k]!] = mat[queue[k]!]! | LOOSE;
        let under = 0;
        let propped = 0;
        for (let k = 0; k < tail && tail >= CRUMB_CELLS; k++) {
          const i = queue[k]!;
          if (mat[i + w]! > LOOSE) continue;
          under++;
          let n = 0;
          let j = i + w;
          while (n <= PROP_CELLS && j < mat.length && mat[j] === AIR) {
            n++;
            j += w;
          }
          // What it finds below must be other ground, not an overhang of the piece itself.
          if (n <= PROP_CELLS && j < mat.length && mat[j]! < LOOSE) propped++;
        }
        // Held if a third of its underside has ground close below; a couple of spikes that nearly
        // touch do not carry a roof.
        held = tail >= CRUMB_CELLS && propped * 3 >= under;
      }
      if (held) {
        for (let k = 0; k < tail; k++) mat[queue[k]!] = (mat[queue[k]!]! & MAT_BITS) | HELD;
      } else {
        const every = Math.max(1, Math.floor(tail / RUBBLE_MAX));
        for (let k = 0; k < tail; k++) {
          const i = queue[k]!;
          const qx = i % w;
          const qy = (i - qx) / w;
          mat[i] = AIR;
          if (qx < fx0) fx0 = qx;
          if (qx >= fx1) fx1 = qx + 1;
          if (qy < fy0) fy0 = qy;
          if (qy >= fy1) fy1 = qy + 1;
          if (k % every === 0 && t.fallCount < RUBBLE_MAX) {
            t.fallX[t.fallCount] = (qx + 0.5) * CELL;
            t.fallY[t.fallCount] = (qy + 0.5) * CELL;
            t.fallCount++;
          }
        }
        t.fallCells += tail;
      }
      for (let k = 0; k < tail; k++) trail[trailN++] = queue[k]!;
    }
  }
  for (let k = 0; k < trailN; k++) mat[trail[k]!] = mat[trail[k]!]! & MAT_BITS;

  if (fx1 > fx0) {
    x0 = Math.min(x0, fx0);
    y0 = Math.min(y0, fy0);
    x1 = Math.max(x1, fx1);
    y1 = Math.max(y1, fy1);
  }
  // The smoothed density changes two cells further out than the cells themselves.
  t.rx0 = Math.max(0, x0 - 2);
  t.ry0 = Math.max(0, y0 - 2);
  t.rx1 = Math.min(w, x1 + 2);
  t.ry1 = Math.min(h, y1 + 2);
  return true;
}

/**
 * Makes one hole. Returns false if nothing changed. Afterwards t.rx0, t.ry0, t.rx1, t.ry1 hold the
 * changed rectangle in world units, and t.fallCells / t.fallCount / t.fallX / t.fallY the ground that
 * came loose and crumbled.
 */
export function carveTerrain(t: Terrain, c: Carve): boolean {
  if (!carveCells(t, c)) {
    t.rx0 = t.ry0 = t.rx1 = t.ry1 = 0;
    return false;
  }
  blurRect(t, t.rx0, t.ry0, t.rx1, t.ry1);
  t.rx0 *= CELL;
  t.ry0 *= CELL;
  t.rx1 *= CELL;
  t.ry1 *= CELL;
  return true;
}
