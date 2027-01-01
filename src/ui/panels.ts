// How the pictures behind the menu are cut: which panels there are on a screen of this size, and their edges, a little uneven as if cut by
// hand. Only geometry, no page.

export type Point = readonly [number, number];
/** A panel in shares of the screen, its corners in order; `eye`: the part of it that nothing lies over, where the heart of a picture belongs. */
export interface Panel { corners: readonly Point[]; eye: Point }

// The lines lean, and never meet in one point: a drawn page, not a window.
const FIVE: readonly Panel[] = [
  { corners: [[0, 0], [0.37, 0], [0.33, 0.55], [0, 0.61]], eye: [0.17, 0.28] },
  { corners: [[0, 0.61], [0.33, 0.55], [0.375, 1], [0, 1]], eye: [0.17, 0.8] },
  { corners: [[0.37, 0], [0.655, 0], [0.61, 1], [0.375, 1], [0.33, 0.55]], eye: [0.5, 0.14] },
  { corners: [[0.655, 0], [1, 0], [1, 0.45], [0.6325, 0.5]], eye: [0.83, 0.22] },
  { corners: [[0.6325, 0.5], [1, 0.45], [1, 1], [0.61, 1]], eye: [0.82, 0.74] },
];
const FOUR: readonly Panel[] = [
  { corners: [[0, 0], [0.53, 0], [0.49, 0.5], [0, 0.6]], eye: [0.19, 0.27] },
  { corners: [[0, 0.6], [0.49, 0.5], [0.45, 1], [0, 1]], eye: [0.18, 0.8] },
  { corners: [[0.53, 0], [1, 0], [1, 0.42], [0.49, 0.5]], eye: [0.82, 0.2] },
  { corners: [[0.49, 0.5], [1, 0.42], [1, 1], [0.45, 1]], eye: [0.81, 0.73] },
];
const THREE: readonly Panel[] = [
  { corners: [[0, 0], [0.55, 0], [0.45, 1], [0, 1]], eye: [0.16, 0.5] },
  { corners: [[0.55, 0], [1, 0], [1, 0.46], [0.496, 0.54]], eye: [0.84, 0.23] },
  { corners: [[0.496, 0.54], [1, 0.46], [1, 1], [0.45, 1]], eye: [0.83, 0.76] },
];
/** A phone held sideways: the menu stands on the right, the title on the left. */
const TWO: readonly Panel[] = [
  { corners: [[0, 0], [0.5, 0], [0.4, 1], [0, 1]], eye: [0.21, 0.3] },
  { corners: [[0.5, 0], [1, 0], [1, 1], [0.4, 1]], eye: [0.68, 0.5] },
];
const UPRIGHT: readonly Panel[] = [
  { corners: [[0, 0], [1, 0], [1, 0.44], [0, 0.54]], eye: [0.5, 0.18] },
  { corners: [[0, 0.54], [1, 0.44], [1, 1], [0, 1]], eye: [0.5, 0.84] },
];
const ONE: readonly Panel[] = [{ corners: [[0, 0], [1, 0], [1, 1], [0, 1]], eye: [0.25, 0.4] }];

/** From one on the smallest phone to five on a wide desk. */
export function panelsFor(w: number, h: number): readonly Panel[] {
  if (h > w) return h < 620 ? ONE : UPRIGHT;
  if (w < 640) return ONE;
  if (h < 520) return TWO;
  return w < 1100 ? THREE : w / h > 1.5 && w >= 1700 ? FIVE : FOUR;
}

/**
 * The outline in pixels: each side moved inward by half the gutter (not at the edge of the screen, there the picture goes on), and uneven by up to
 * `rough` pixels. `seed`: the same number gives the same cut.
 */
export function cut(p: Panel, w: number, h: number, gutter: number, rough: number, seed: number): Point[] {
  const c = p.corners.map(([x, y]): Point => [x * w, y * h]), n = c.length, out: Point[] = [];
  const edge = (a: Point, b: Point): boolean => (a[0] === b[0] && (a[0] < 1 || a[0] > w - 1)) || (a[1] === b[1] && (a[1] < 1 || a[1] > h - 1));
  // (The corners run clockwise, so inward is to the right of the way.)
  const lines = c.map((a, i) => { const b = c[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = edge(a, b) ? 0 : gutter / 2, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; return { x: a[0] + nx * d, y: a[1] + ny * d, dx: (b[0] - a[0]) / l, dy: (b[1] - a[1]) / l, nx, ny, free: d > 0 }; });
  const corner = (i: number): Point => {
    const a = lines[(i + n - 1) % n]!, b = lines[i]!, cross = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(cross) < 1e-3) return [b.x, b.y];
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / cross;
    return [a.x + a.dx * t, a.y + a.dy * t];
  };
  let s = seed >>> 0;
  const rand = (): number => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return s / 2 ** 32; };
  for (let i = 0; i < n; i++) {
    const a = corner(i), b = corner((i + 1) % n), l = lines[i]!, far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    out.push(a);
    if (!l.free) continue;
    for (let d = 40 + rand() * 60; d < far - 30; d += 40 + rand() * 70) { const off = (rand() - 0.35) * rough; out.push([a[0] + ((b[0] - a[0]) * d) / far + l.nx * off, a[1] + ((b[1] - a[1]) * d) / far + l.ny * off]); }
  }
  return out;
}

/** A picture reaches this far beyond its panel on every side, as a share of the panel: room to move in. */
export const SPARE = 0.08;
/** It uses this much of that room for going across; the rest is for turning. */
const GO = 0.55;
/** In degrees. */
const TURN_LEAST = 0.25, TURN_MOST = 0.8;

export interface Move { x: number; y: number; scale: number; turn: number }
/**
 * How a picture moves in a panel of this size: from one of these to the other. `way`, `near`, `turn`: from 0 to 1, by chance.
 * It is always turned a little, never quite straight: a picture that only slides and grows is put onto whole pixels by some browsers, and as slowly as this that is
 * a jump every few frames instead of a movement (measured in Firefox: steps of 0.08 pixels, and nothing for five of six frames).
 */
export function moves(bw: number, bh: number, way: number, near: number, turn: number): [Move, Move] {
  const a = way * Math.PI * 2, x = Math.cos(a) * bw * SPARE * GO, y = Math.sin(a) * bh * SPARE * GO, [s0, s1] = near < 0.5 ? [1, 1.1] : [1.1, 1];
  // (A long thin panel has little room across, and turning takes most there.)
  const most = Math.max(TURN_LEAST * 1.5, Math.min(TURN_MOST, (Math.min(bw, bh) / Math.max(bw, bh)) * 1.2)), side = turn < 0.5 ? 1 : -1, t0 = TURN_LEAST * side, t1 = most * side, up = (turn * 2) % 1 < 0.5;
  return [{ x: -x, y: -y, scale: s0!, turn: up ? t0 : t1 }, { x, y, scale: s1!, turn: up ? t1 : t0 }];
}
const css = (m: Move): string => `translate(${m.x.toFixed(2)}px,${m.y.toFixed(2)}px) scale(${m.scale}) rotate(${m.turn.toFixed(3)}deg)`;
export const drift = (bw: number, bh: number, way: number, near: number, turn: number): [string, string] => { const [a, b] = moves(bw, bh, way, near, turn); return [css(a), css(b)]; };

export interface Fit { left: number; top: number; width: number; height: number }
/**
 * Where a picture lies so that it covers a box (0, 0, `bw`, `bh`) with `spare` to all sides for moving about, and its heart (`x`, `y`, as shares) as near as can be
 * to a point of the box. `ratio`: width by height of the picture.
 */
export function fit(ratio: number, x: number, y: number, bw: number, bh: number, toX: number, toY: number, spare: number): Fit {
  const w = Math.max(bw, bh * ratio) * (1 + 2 * spare), h = w / ratio, sx = bw * spare, sy = bh * spare;
  return { width: w, height: h, left: Math.max(bw + sx - w, Math.min(-sx, toX - x * w)), top: Math.max(bh + sy - h, Math.min(-sy, toY - y * h)) };
}
