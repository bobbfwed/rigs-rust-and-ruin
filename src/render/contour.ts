// The outline of the ground: closed loops through the points where the smoothed density of
// src/sim/terrain.ts crosses 12.5, which is the very surface that wheels and beams touch.
// Works on a rectangle of cells, without any canvas.

import type { Terrain } from '../sim/terrain';
import { CELL } from '../sim/types';

const ISO = 12.5;

/** Loops of points in world units. The arrays are reused by the next trace. */
export interface Contour {
  xs: Float32Array;
  ys: Float32Array;
  /** Loop i has points start[i] to start[i + 1] - 1. */
  start: Int32Array;
  loops: number;
  points: number;
}

export function makeContour(): Contour {
  return { xs: new Float32Array(4096), ys: new Float32Array(4096), start: new Int32Array(512), loops: 0, points: 0 };
}

/**
 * Density of a cell, also outside the map: there the ground goes on as it was at the edge. (The
 * density itself fades out over the last two cells, which would show as a surface at the map's edge.)
 */
export function cellDensity(t: Terrain, cx: number, cy: number): number {
  if (cy < 0) return 0;
  const x = cx < 2 ? 2 : cx > t.w - 3 ? t.w - 3 : cx;
  const y = cy > t.h - 3 ? t.h - 3 : cy;
  return t.den[y * t.w + x]!;
}

let next = new Int32Array(0);
let starts = new Int32Array(1024);
let field = new Uint8Array(0);

function pushPoint(out: Contour, x: number, y: number): void {
  if (out.points >= out.xs.length) {
    const xs = new Float32Array(out.xs.length * 2);
    const ys = new Float32Array(out.ys.length * 2);
    xs.set(out.xs);
    ys.set(out.ys);
    out.xs = xs;
    out.ys = ys;
  }
  out.xs[out.points] = x;
  out.ys[out.points] = y;
  out.points++;
}

/**
 * Traces the ground inside the cells x0 to x1 and y0 to y1 (not included). Everything outside counts
 * as air, so ground that goes on beyond the rectangle is closed off along its border: ask for a
 * little more than you show. Solid ground lies to the left of the direction of travel, so the way out
 * of the ground at a stretch (dx, dy) is (-dy, dx).
 */
export function traceGround(t: Terrain, x0: number, y0: number, x1: number, y1: number, out: Contour): Contour {
  out.loops = 0;
  out.points = 0;
  // A frame of air, one sample wide, around the rectangle.
  const W = x1 - x0 + 2;
  const H = y1 - y0 + 2;
  if (W <= 2 || H <= 2) return out;
  if (field.length < W * H) field = new Uint8Array(W * H);
  if (next.length < W * H * 2) next = new Int32Array(W * H * 2);
  field.fill(0, 0, W * H);
  let any = false;
  for (let y = 1; y < H - 1; y++) {
    const row = y * W;
    const cy = y0 + y - 1;
    if (cy < 0) continue;
    for (let x = 1; x < W - 1; x++) {
      const d = cellDensity(t, x0 + x - 1, cy);
      field[row + x] = d;
      if (d > ISO) any = true;
    }
  }
  if (!any) return out;
  next.fill(-1, 0, W * H * 2);
  let ns = 0;
  const f = field;
  // Each crossing sits on a line between two samples: number 2 i for the line from sample i to the
  // right, 2 i + 1 for the line down from it. Every crossing starts exactly one stretch of outline.
  const link = (a: number, b: number): void => {
    next[a] = b;
    if (ns >= starts.length) {
      const s = new Int32Array(starts.length * 2);
      s.set(starts);
      starts = s;
    }
    starts[ns++] = a;
  };
  for (let y = 0; y < H - 1; y++) {
    let i = y * W;
    for (let x = 0; x < W - 1; x++, i++) {
      const a = f[i]!;
      const b = f[i + 1]!;
      const c = f[i + W + 1]!;
      const d = f[i + W]!;
      const code = (a > ISO ? 1 : 0) | (b > ISO ? 2 : 0) | (c > ISO ? 4 : 0) | (d > ISO ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const top = 2 * i;
      const left = 2 * i + 1;
      const right = 2 * (i + 1) + 1;
      const bottom = 2 * (i + W);
      switch (code) {
        case 1: link(left, top); break;
        case 2: link(top, right); break;
        case 3: link(left, right); break;
        case 4: link(right, bottom); break;
        case 6: link(top, bottom); break;
        case 7: link(left, bottom); break;
        case 8: link(bottom, left); break;
        case 9: link(bottom, top); break;
        case 11: link(bottom, right); break;
        case 12: link(right, left); break;
        case 13: link(right, top); break;
        case 14: link(top, left); break;
        default: {
          // Two opposite corners are solid. Joined through the middle if the middle is solid.
          const joined = a + b + c + d > ISO * 4;
          if (code === 5) {
            if (joined) { link(right, top); link(left, bottom); } else { link(left, top); link(right, bottom); }
          } else if (joined) { link(top, left); link(bottom, right); } else { link(top, right); link(bottom, left); }
        }
      }
    }
  }
  for (let s = 0; s < ns; s++) {
    let e = starts[s]!;
    if (next[e]! < 0) continue;
    if (out.loops + 2 >= out.start.length) {
      const st = new Int32Array(out.start.length * 2);
      st.set(out.start);
      out.start = st;
    }
    out.start[out.loops] = out.points;
    while (next[e]! >= 0) {
      const i = e >> 1;
      const down = (e & 1) === 1;
      const d0 = f[i]!;
      const d1 = f[down ? i + W : i + 1]!;
      const u = (ISO - d0) / (d1 - d0);
      const sx = i % W;
      const sy = (i - sx) / W;
      pushPoint(out, (x0 + sx - 1 + (down ? 0 : u) + 0.5) * CELL, (y0 + sy - 1 + (down ? u : 0) + 0.5) * CELL);
      const n = next[e]!;
      next[e] = -1;
      e = n;
    }
    out.loops++;
    out.start[out.loops] = out.points;
  }
  return out;
}
