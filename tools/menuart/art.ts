// Draws a moment of a battle as if by hand, with brush and ink, over the two clean plates of shoot.ts: the place is flattened to washes of
// colour, the rigs get uneven dark contours and a hard rim of light from the blast, and the blast itself, the way of the shell, the scrap and
// the dust are flat shapes and tapered strokes. Everything uneven comes from a seed, so the same recipe gives the same picture.

import { SHARP } from './shoot';
import type { Plates, Shot, View } from './shoot';

export interface Recipe {
  /** The moment (a file in moments/) and the short name of the picture. */
  moment: string; out: string;
  view: View;
  seed?: number;
  /** What strikes: by default told from the shell. `core`: a Core goes up, in the colour of its rig. `shot`: a volley of small shot. */
  kind?: Kind;
  /** How many times as large as usual the blast is drawn. */
  big?: number;
  /** Moves the blast, in pixels (a hit that lies badly in the picture). */
  nudge?: [number, number];
  /** How far beams near the blast are bent away from it, as a share of the size of the blast. */
  bend?: number;
  /** Lines from the edge of the picture to the blast: 0 none, 1 as usual. */
  focus?: number;
  /** Other shells in the air: 0 to leave them out. */
  others?: number;
  /** Pieces thrown off: 0 none, 1 as usual. */
  scrap?: number;
  /** Where the eye goes, as shares of the picture; by default the blast. */
  eye?: [number, number];
}
type Kind = 'fire' | 'emp' | 'rail' | 'core' | 'shot';

type G = CanvasRenderingContext2D;
type P = [number, number];

const INK = '#050716';
const FIRE = ['#8e1530', '#d8321f', '#ff7a1c', '#ffb730', '#ffe88c', '#fffbe6'] as const;
const COLD = ['#15308c', '#1b74d8', '#35cdf2', '#a4f4ff', '#f2ffff'] as const;
const RAIL = ['#3a1c9c', '#7a3cf0', '#c9a0ff', '#f1e2ff', '#ffffff'] as const;
const SMOKE = ['#19142e', '#2d2348', '#4a3a6a', '#6a2238'] as const;
const DUST = ['#333c5e', '#5d6a90', '#8e9bbb'] as const;

// ---------- chance and unevenness ----------

function chance(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function nameSeed(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
function cell(x: number, y: number, s: number): number { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/** Smooth unevenness, 0 to 1, that changes about once for each unit of x and y. */
function rough(x: number, y: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = cell(ix, iy, s), b = cell(ix + 1, iy, s), c = cell(ix, iy + 1, s), d = cell(ix + 1, iy + 1, s);
  return a + (b - a) * u + (c - a + (a - b + d - c) * u) * v;
}
const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
const step = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const blend = (a: string, b: string, t: number): string => { const p = rgb(a), q = rgb(b); return `rgb(${Math.round(p[0] + (q[0] - p[0]) * t)},${Math.round(p[1] + (q[1] - p[1]) * t)},${Math.round(p[2] + (q[2] - p[2]) * t)})`; };

// ---------- strokes and shapes ----------

/** A band along a line, as wide at each share of its length as `wide` says. */
function ribbon(g: G, pts: readonly P[], wide: (t: number) => number, fill: string): void {
  const n = pts.length;
  if (n < 2) return;
  const len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const all = len[n - 1]! || 1, l: P[] = [], r: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(n - 1, i + 1)]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, h = wide(len[i]! / all) / 2;
    l.push([pts[i]![0] + nx * h, pts[i]![1] + ny * h]); r.push([pts[i]![0] - nx * h, pts[i]![1] - ny * h]);
  }
  g.beginPath();
  g.moveTo(l[0]![0], l[0]![1]);
  for (let i = 1; i < n; i++) g.lineTo(l[i]![0], l[i]![1]);
  for (let i = n - 1; i >= 0; i--) g.lineTo(r[i]![0], r[i]![1]);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/** Points along a line from a to b that bows by `bow` (a share of its length, to the left of the way), every few pixels. */
function line(a: P, b: P, bow = 0, every = 7): P[] {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(d / every)), nx = -(b[1] - a[1]), ny = b[0] - a[0], out: P[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n, s = 4 * t * (1 - t) * bow; out.push([a[0] + (b[0] - a[0]) * t + nx * s, a[1] + (b[1] - a[1]) * t + ny * s]); }
  return out;
}
/** The same line moved sideways by `off` pixels, from share `from` to share `to` of it. */
function beside(pts: readonly P[], off: number, from = 0, to = 1): P[] {
  const n = pts.length, out: P[] = [];
  for (let i = Math.floor((n - 1) * from); i <= Math.floor((n - 1) * to); i++) { const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(n - 1, i + 1)]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; out.push([pts[i]![0] - ((b[1] - a[1]) / d) * off, pts[i]![1] + ((b[0] - a[0]) / d) * off]); }
  return out;
}

interface Brush { /** Widest, in pixels. */ w: number; color: string; /** Shares of the length over which it swells and thins. */ head?: number; tail?: number; /** Unevenness of the edge, 0 to 1. */ shake?: number; /** Loose hairs beside it, as a brush that runs dry leaves them. */ dry?: number; seed?: number }

/** One stroke of a brush: swelling, thinning, never quite even, and fraying if `dry`. */
function brush(g: G, pts: readonly P[], o: Brush): void {
  const s = o.seed ?? 1, head = o.head ?? 0.2, tail = o.tail ?? 0.6, shake = o.shake ?? 0.25;
  const wide = (t: number): number => o.w * Math.min(1, t / head) ** 0.6 * Math.min(1, (1 - t) / tail) ** 0.9 * (1 + shake * (rough(t * 9, s * 0.37, s) - 0.5) * 2);
  ribbon(g, pts, wide, o.color);
  const dry = o.dry ?? 0;
  if (dry <= 0 || pts.length < 4) return;
  const q = chance(s * 7919 + 13);
  for (let h = Math.round(2 + dry * 5); h > 0; h--) {
    const from = 0.05 + 0.5 * q(), part = beside(pts, (q() - 0.5) * o.w * 1.25, from, Math.min(1, from + 0.25 + 0.5 * q()));
    ribbon(g, part, (t) => Math.max(0.7, o.w * 0.14) * Math.min(1, t / 0.2) * Math.min(1, (1 - t) / 0.3), o.color);
  }
}

/** Adds a closed, slightly lumpy round to the path: a circle drawn by hand. */
function lump(g: G, x: number, y: number, r: number, s: number, uneven = 0.07): void {
  const n = Math.max(10, Math.round(r / 3.5));
  const at = (i: number): P => { const a = (i / n) * Math.PI * 2, rr = r * (1 + uneven * 2 * (rough(Math.cos(a) * 1.7 + s * 3.1, Math.sin(a) * 1.7 + s * 1.3, s) - 0.5)); return [x + Math.cos(a) * rr, y + Math.sin(a) * rr]; };
  const p0 = at(0), p1 = at(1);
  g.moveTo((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
  for (let i = 1; i <= n; i++) { const p = at(i), q = at(i + 1); g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
  g.closePath();
}

interface Lobe { x: number; y: number; r: number; s: number }
interface Tone { color: string; /** Share of each lobe's size. */ size: number; /** Moved by this share of its size. */ dx: number; dy: number }

/**
 * A rolling cloud: lobes that grow into one flat shape, with an ink contour that is heavier below and to the right, and further tones
 * inside it that leave a crescent of the tone before, which is what makes a flat lobe look round.
 */
function cloud(g: G, lobes: readonly Lobe[], base: string, tones: readonly Tone[], ink: number, inkColor = INK): void {
  const all = (size: number, dx: number, dy: number): void => { g.beginPath(); for (const l of lobes) lump(g, l.x + dx * l.r, l.y + dy * l.r, l.r * size, l.s); };
  if (ink > 0) {
    g.fillStyle = inkColor; g.strokeStyle = inkColor; g.lineJoin = 'round';
    all(1, 0, 0); g.lineWidth = ink * 2; g.stroke();
    g.save(); g.translate(ink * 0.5, ink * 0.8); all(1, 0, 0); g.lineWidth = ink * 1.6; g.stroke(); g.restore();
  }
  all(1, 0, 0); g.fillStyle = base; g.fill();
  g.save();
  g.clip();
  for (const t of tones) { all(t.size, t.dx, t.dy); g.fillStyle = t.color; g.fill(); }
  g.restore();
}

/** A star of flame: sharp tips of very different length, hollow curves between them; longer toward `lean`. */
function star(g: G, x: number, y: number, r: number, tips: number, reach: number, q: () => number, turn: number, lean: P, fill: string, edge = '', edgeWide = 0): void {
  const pts: { tip: P; dip: P }[] = [];
  for (let i = 0; i < tips; i++) {
    const a = turn + ((i + (q() - 0.5) * 0.8) / tips) * Math.PI * 2, far = r * (1 + reach * (0.1 + 0.8 * q() ** 2.2)) * (1 + 0.6 * Math.max(0, Math.cos(a) * lean[0] + Math.sin(a) * lean[1])), b = a + Math.PI / tips, near = r * (0.4 + 0.22 * q());
    pts.push({ tip: [x + Math.cos(a) * far, y + Math.sin(a) * far], dip: [x + Math.cos(b) * near, y + Math.sin(b) * near] });
  }
  g.beginPath();
  g.moveTo(pts[0]!.tip[0], pts[0]!.tip[1]);
  for (let i = 0; i < tips; i++) { const p = pts[i]!, n = pts[(i + 1) % tips]!; g.quadraticCurveTo(p.dip[0], p.dip[1], n.tip[0], n.tip[1]); }
  g.closePath();
  if (edge) { g.strokeStyle = edge; g.lineWidth = edgeWide * 2; g.lineJoin = 'miter'; g.miterLimit = 3; g.stroke(); }
  g.fillStyle = fill;
  g.fill();
}

/** Dots that get smaller away from the blast, as print shows light that fades. */
function dots(g: G, sc: Scene, from: number, to: number, color: string): void {
  const { hx, hy, R, seed } = sc, gap = 14, turn = 0.55, c = Math.cos(turn), s = Math.sin(turn), n = Math.ceil((R * to) / gap);
  g.fillStyle = color;
  g.beginPath();
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const x = hx + (i * c - j * s) * gap, y = hy + (i * s + j * c) * gap, d = Math.hypot(x - hx, y - hy) / R + (rough(x / 60, y / 60, seed + 50) - 0.5) * 0.5;
    if (d < from || d > to) continue;
    const r = gap * 0.52 * (1 - (d - from) / (to - from)) ** 0.8;
    if (r > 0.7) { g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); }
  }
  g.fill();
}

/** Short strokes side by side, as ink shades a dark side. Only inside what is clipped. */
function hatch(g: G, x: number, y: number, w: number, h: number, turn: number, gap: number, color: string, q: () => number, seed: number): void {
  const c = Math.cos(turn), s = Math.sin(turn);
  for (let u = -w; u < w; u += gap * (0.8 + 0.5 * q())) {
    const len = h * (0.5 + 0.5 * q()), off = (q() - 0.5) * h * 0.3;
    const a: P = [x + u * c - (off - len / 2) * s, y + u * s + (off - len / 2) * c], b: P = [x + u * c - (off + len / 2) * s, y + u * s + (off + len / 2) * c];
    brush(g, line(a, b, (q() - 0.5) * 0.06), { w: 1.5 + 2 * q(), color, head: 0.15, tail: 0.7, seed: seed + u });
  }
}

// ---------- sheets of pixels ----------

function layer(w: number, h: number): G { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true })!; }

/** How far each pixel is from the nearest one that is `on`, in pixels, up to `most`. */
function far(on: Uint8Array, w: number, h: number, most: number): Float32Array {
  const d = new Float32Array(w * h), D = 1.4142;
  for (let i = 0; i < d.length; i++) d[i] = on[i] ? 0 : most;
  for (let y = 1; y < h; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
    let v = d[i]!;
    if (v === 0) continue;
    if (d[i - 1]! + 1 < v) v = d[i - 1]! + 1;
    if (d[i - w]! + 1 < v) v = d[i - w]! + 1;
    if (d[i - w - 1]! + D < v) v = d[i - w - 1]! + D;
    if (d[i - w + 1]! + D < v) v = d[i - w + 1]! + D;
    d[i] = v;
  }
  for (let y = h - 2; y >= 0; y--) for (let x = w - 2, i = y * w + w - 2; x > 0; x--, i--) {
    let v = d[i]!;
    if (v === 0) continue;
    if (d[i + 1]! + 1 < v) v = d[i + 1]! + 1;
    if (d[i + w]! + 1 < v) v = d[i + w]! + 1;
    if (d[i + w + 1]! + D < v) v = d[i + w + 1]! + D;
    if (d[i + w - 1]! + D < v) v = d[i + w - 1]! + D;
    d[i] = v;
  }
  return d;
}

/** What is left of a field when every bright thing thinner than twice `r` pixels is taken out of it: the smooth part. */
function smoothPart(v: Float32Array, w: number, h: number, r: number): Float32Array {
  const pass = (from: Float32Array, least: boolean, along: boolean): Float32Array => {
    const to = new Float32Array(from.length), n = along ? w : h, lines = along ? h : w, by = along ? 1 : w;
    for (let l = 0; l < lines; l++) {
      const at = along ? l * w : l;
      for (let i = 0; i < n; i++) {
        let m = from[at + i * by]!;
        for (let j = Math.max(0, i - r), e = Math.min(n - 1, i + r); j <= e; j++) { const q = from[at + j * by]!; if (least ? q < m : q > m) m = q; }
        to[at + i * by] = m;
      }
    }
    return to;
  };
  return pass(pass(pass(pass(v, true, true), true, false), false, true), false, false);
}

/** Moves every pixel of a sheet a little, unevenly, so that no edge on it is as straight as a ruler or as round as a compass would make it. */
function shaky(g: G, most: number, size: number, seed: number): void {
  const w = g.canvas.width, h = g.canvas.height, from = g.getImageData(0, 0, w, h), to = g.createImageData(w, h), a = from.data, b = to.data;
  // The unevenness is smooth, so it is worked out for every eighth pixel and spread between.
  const gw = Math.ceil(w / 8) + 2, gh = Math.ceil(h / 8) + 2, ox = new Float32Array(gw * gh), oy = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { ox[y * gw + x] = (rough((x * 8) / size, (y * 8) / size, seed) - 0.5) * 2 * most; oy[y * gw + x] = (rough((x * 8) / size + 31, (y * 8) / size + 17, seed + 1) - 0.5) * 2 * most; }
  for (let y = 0; y < h; y++) {
    const cy = Math.floor(y / 8), fy = (y % 8) / 8;
    for (let x = 0; x < w; x++) {
      const cx = Math.floor(x / 8), fx = (x % 8) / 8, i = cy * gw + cx;
      const sx = x + (ox[i]! * (1 - fx) + ox[i + 1]! * fx) * (1 - fy) + (ox[i + gw]! * (1 - fx) + ox[i + gw + 1]! * fx) * fy, sy = y + (oy[i]! * (1 - fx) + oy[i + 1]! * fx) * (1 - fy) + (oy[i + gw]! * (1 - fx) + oy[i + gw + 1]! * fx) * fy;
      const x0 = Math.floor(sx), y0 = Math.floor(sy), o = (y * w + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) continue;
      const tx = sx - x0, ty = sy - y0, p = (y0 * w + x0) * 4, q = p + 4, r = p + w * 4, t = r + 4;
      // (Colours are weighed by how solid they are, or see-through pixels would darken the edges.)
      const wa = a[p + 3]! * (1 - tx) * (1 - ty), wb = a[q + 3]! * tx * (1 - ty), wc = a[r + 3]! * (1 - tx) * ty, wd = a[t + 3]! * tx * ty, sum = wa + wb + wc + wd;
      if (sum < 1) continue;
      b[o] = (a[p]! * wa + a[q]! * wb + a[r]! * wc + a[t]! * wd) / sum; b[o + 1] = (a[p + 1]! * wa + a[q + 1]! * wb + a[r + 1]! * wc + a[t + 1]! * wd) / sum; b[o + 2] = (a[p + 2]! * wa + a[q + 2]! * wb + a[r + 2]! * wc + a[t + 2]! * wd) / sum; b[o + 3] = sum;
    }
  }
  g.putImageData(to, 0, 0);
}

/** The tooth of paper and the unevenness of paint: flat colour that is not quite flat. */
function grain(g: G, seed: number): void {
  const w = g.canvas.width, h = g.canvas.height, img = g.getImageData(0, 0, w, h), d = img.data;
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    if (d[o + 3] === 0) continue;
    const k = 0.95 + 0.025 * cell(x >> 1, y >> 1, seed) + 0.08 * rough(x / 23, y / 9, seed + 90);
    d[o] = d[o]! * k; d[o + 1] = d[o + 1]! * k; d[o + 2] = d[o + 2]! * k;
  }
  g.putImageData(img, 0, 0);
}

// ---------- the picture ----------

export interface Painted { /** Where the eye goes, as shares of width and height. */ x: number; y: number }

/** What the drawing of one picture goes by. */
interface Scene {
  W: number; H: number; shot: Shot; rc: Recipe; kind: Kind; q: () => number; seed: number;
  /** The blast: where, which way the shell went, how large. */
  hx: number; hy: number; dx: number; dy: number; R: number;
  /** Its colours from the edge to the heart, three of them. */
  tones: readonly [string, string, string];
  /** How deep a pixel is in the ground, 0 to 1. */
  ground: (x: number, y: number) => number;
  /** Where a point of the plate is in the picture, now that the blast has bent the rigs. */
  bent: (x: number, y: number) => P;
}

/**
 * Paints the picture into `out`. `parts`, if given, gets the same picture in two sheets for a backdrop that moves them apart a little: the
 * place, and everything in front of it with the rest see-through.
 */
export function paint(out: HTMLCanvasElement, plates: Plates, shot: Shot, ground: (x: number, y: number) => number, rc: Recipe, parts?: { back: HTMLCanvasElement; front: HTMLCanvasElement }): Painted {
  const W = shot.w, H = shot.h, N = W * H, seed = rc.seed ?? nameSeed(rc.out), q = chance(seed);
  const kind: Kind = rc.kind ?? (shot.hit.shell === 'emp' ? 'emp' : shot.hit.shell === 'rail' || shot.hit.shell === 'surge' ? 'rail' : shot.hit.shell === 'pellet' ? 'shot' : 'fire');
  const hx = shot.hit.x + (rc.nudge?.[0] ?? 0), hy = shot.hit.y + (rc.nudge?.[1] ?? 0), dx = shot.hit.dx, dy = shot.hit.dy;
  // (The game's blast reaches far and thins out; a drawn one is a solid thing, so it is smaller.)
  const R = clamp((shot.hit.r > 10 ? shot.hit.r : 45 * shot.k) * 0.6, 90, 150) * (rc.big ?? 1) * (kind === 'shot' ? 0.72 : 1);
  // Beams are pushed away from the blast: most at its edge, not at all in its heart or far from it.
  const bend = (rc.bend ?? 0.13) * R, push = (x: number, y: number): P => { const d = Math.hypot(x - hx, y - hy) || 1, f = bend * step(0.15, 1, d / R) * (1 - step(1, 3, d / R)); return [((x - hx) / d) * f, ((y - hy) / d) * f]; };
  const tones: Scene['tones'] = kind === 'emp' ? [COLD[1], COLD[3], COLD[4]] : kind === 'rail' ? [RAIL[1], RAIL[2], RAIL[4]] : [FIRE[1], FIRE[3], FIRE[5]];
  const sc: Scene = { W, H, shot, rc, kind, q, seed, hx, hy, dx, dy, R, tones, ground, bent: (x, y) => { const u = push(x, y); return [x + u[0], y + u[1]]; } };
  const back = plates.back.getContext('2d')!.getImageData(0, 0, W, H).data;

  // What of the picture is rig: where the two plates differ. The glow of lamps and Cores differs too, but it is smooth where beams are thin: what
  // is left of the difference when everything thin is taken away is glow, and is left out (ink does not glow). Wheels, guns and Cores are
  // not thin, so there the difference counts as it is.
  // All this on the plates of twice the size, and the finished rigs are shrunk: a pen has no pixels, and every border here is a hard one.
  const S = SHARP, W2 = W * S, H2 = H * S, N2 = W2 * H2, full = plates.full2.getContext('2d')!.getImageData(0, 0, W2, H2).data, behind2 = plates.back2.getContext('2d')!.getImageData(0, 0, W2, H2).data;
  const rig = new Uint8Array(N2), solid = new Uint8Array(N), air = new Uint8Array(N), differs = new Float32Array(N2);
  for (let i = 0, o = 0; i < N2; i++, o += 4) differs[i] = Math.abs(full[o]! - behind2[o]!) + Math.abs(full[o + 1]! - behind2[o + 1]!) + Math.abs(full[o + 2]! - behind2[o + 2]!);
  const glow = smoothPart(differs, W2, H2, Math.ceil(3.5 * shot.k * S)), thing = layer(W2, H2);
  thing.scale(S, S);
  thing.fillStyle = '#fff';
  for (const c of shot.cores) { thing.beginPath(); thing.arc(c.x, c.y, c.r * 1.7, 0, 7); thing.fill(); }
  for (const t of shot.parts) { thing.beginPath(); thing.arc(t.x, t.y, /wheel|track/.test(t.kind) ? t.r + 2 * shot.k : 20 * shot.k, 0, 7); thing.fill(); }
  const body = thing.getImageData(0, 0, W2, H2).data;
  for (let i = 0; i < N2; i++) rig[i] = differs[i]! - (body[i * 4 + 3] ? 0 : glow[i]! * 1.15) > (body[i * 4 + 3] ? 50 : 78) ? 1 : 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) solid[i] = ground(x, y) > 0.5 ? 1 : 0;
  for (let i = 0; i < N; i++) air[i] = solid[i] ? 0 : 1;
  const fromRig = far(rig, W2, H2, 24 * S), inGround = far(air, W, H, 60);
  /** (In pixels of the picture, as everything that is drawn.) */
  const isRig = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && rig[((y * S) | 0) * W2 + ((x * S) | 0)] !== 0;
  const isAir = (x: number, y: number): boolean => x < 0 || y < 0 || x >= W || y >= H || solid[(y | 0) * W + (x | 0)] === 0;
  const lit = kind === 'emp' ? COLD : kind === 'rail' ? RAIL : null, ink = rgb(INK), hot = rgb(lit ? lit[3] : FIRE[4]), warm = rgb(lit ? lit[2] : FIRE[2]), deep = rgb(lit ? lit[1] : FIRE[1]);

  // --- the place: the washes of the plate made a little flatter, darker toward the corners, the ground lit in hard steps and lined with ink ---
  const place = new ImageData(W, H), pd = place.data;
  for (let y = 0, i = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, i++, o += 4) {
    let r = back[o]!, gg = back[o + 1]!, b = back[o + 2]!;
    // Steps of brightness with a short slope between: bands as a brush leaves them, whose borders wander.
    const lum = Math.sqrt((0.3 * r + 0.55 * gg + 0.15 * b) / 255) * 26 + (rough(x / 140, y / 50, seed) - 0.5) * 1.1, band = Math.floor(lum), flat = (band + step(0.3, 0.7, lum - band)) / 26;
    const k = lum > 1.5 ? clamp((flat * flat) / ((lum / 26) * (lum / 26)), 0.7, 1.4) : 1;
    const dim = 1 - 0.3 * step(0.55, 1.5, Math.hypot((x / W - 0.5) * 2, (y / H - 0.5) * 2));
    r *= k * dim; gg *= k * dim; b *= k * dim;
    if (solid[i]) {
      const depth = inGround[i]!, d = Math.hypot(hx - x, hy - y) || 1, near = clamp(1.7 - d / (R * 2.2));
      if (depth < 60) {
        // The crust that looks at the blast glows; further in, the ground is only lined.
        const crust = (2.5 + 8 * near) * (0.8 + 0.4 * rough(x / 60, y / 60, seed + 4));
        if (near > 0.02 && depth < crust && isAir(x + ((hx - x) / d) * (depth + 3), y + ((hy - y) / d) * (depth + 3))) { const c = near > 0.75 ? hot : near > 0.4 ? warm : deep; r = c[0]; gg = c[1]; b = c[2]; }
        else { const a = clamp((1.2 + 3.2 * rough(x / 46, y / 46, seed + 3) ** 1.5) - (depth - crust * (near > 0.02 ? 1 : 0)) + 0.5) * 0.85; if (a > 0 && depth >= crust * (near > 0.02 ? 0.9 : 0)) { r += (ink[0] - r) * a; gg += (ink[1] - gg) * a; b += (ink[2] - b) * a; } }
      }
    }
    pd[o] = r; pd[o + 1] = gg; pd[o + 2] = b; pd[o + 3] = 255;
  }

  // --- the rigs: flat light in three steps (lit edge, colour, shaded edge), dark against the fire, and an ink contour that is heavier in the shade ---
  const rigs = new ImageData(W2, H2), rd = rigs.data, thick = 0.7 + 0.5 * clamp(shot.k / 4, 0.5, 1.5);
  for (let qy = 4; qy < H2 - 4; qy++) for (let qx = 4; qx < W2 - 4; qx++) {
    // (Every pixel asks where it came from before the blast bent the rigs.)
    const u = bend > 0 ? push(qx / S, qy / S) : null, fx = u ? Math.round(qx - u[0] * S) : qx, fy = u ? Math.round(qy - u[1] * S) : qy;
    if (fx < 1 || fy < 1 || fx >= W2 - 1 || fy >= H2 - 1) continue;
    const i = fy * W2 + fx, o = i * 4, to = (qy * W2 + qx) * 4, x = fx / S, y = fy / S;
    if (!rig[i] && fromRig[i]! >= 24 * S) continue;
    // Where the light comes from: the blast if it is near, else the moon.
    const lx0 = hx - x, ly0 = hy - y, d = Math.hypot(lx0, ly0) || 1, near = clamp(1.8 - d / (R * 2.1)), mx = (lx0 / d) * near + 0.42 * (1 - near), my = (ly0 / d) * near - 0.91 * (1 - near), ml = Math.hypot(mx, my) || 1, lx = mx / ml, ly = my / ml;
    if (rig[i]) {
      let r = full[o]!, gg = full[o + 1]!, b = full[o + 2]!;
      const lum = 0.3 * r + 0.55 * gg + 0.15 * b, want = (Math.floor(lum / 44) + 0.6) * 44, k = lum > 8 ? clamp(want / lum, 0.5, 1.7) : 1, mid = (r + gg + b) / 3;
      r = clamp((mid + (r - mid) * 1.3) * k, 0, 255); gg = clamp((mid + (gg - mid) * 1.3) * k, 0, 255); b = clamp((mid + (b - mid) * 1.3) * k, 0, 255);
      const dark = 0.7 * step(1.15, 0.6, d / R);
      r += (ink[0] - r) * dark; gg += (ink[1] - gg) * dark; b += (ink[2] - b) * dark;
      const rim = 2.4 + 2.2 * near;
      if (near > 0.04 && (!isRig(x + lx * rim, y + ly * rim) || !isRig(x + lx * rim * 0.5, y + ly * rim * 0.5))) { const c = near > 0.55 ? hot : warm; r = c[0]; gg = c[1]; b = c[2]; }
      else if (!isRig(x - lx * 2.6, y - ly * 2.6)) { r += (ink[0] - r) * 0.55; gg += (ink[1] - gg) * 0.55; b += (ink[2] - b) * 0.55; }
      rd[to] = r; rd[to + 1] = gg; rd[to + 2] = b; rd[to + 3] = 255;
    } else {
      const away = fromRig[i]! / S, gx = fromRig[i + 1]! - fromRig[i - 1]!, gy = fromRig[i + W2]! - fromRig[i - W2]!, gl = Math.hypot(gx, gy) || 1, shade = Math.max(0, -(gx * lx + gy * ly) / gl);
      const a = clamp((1.3 + 2 * rough(x / 38, y / 38, seed + 5)) * (1 + 1.4 * shade) * thick - away + 0.5);
      if (a > 0) { rd[to] = ink[0]; rd[to + 1] = ink[1]; rd[to + 2] = ink[2]; rd[to + 3] = 255 * a; }
    }
  }

  // Three sheets of strokes: behind the rigs, in front of them, and the straight lines that are not to be shaken.
  const behind = layer(W, H), front = layer(W, H), straight = layer(W, H);
  whip(behind, sc);
  jets(behind, sc);
  dust(behind, sc);
  if (kind === 'fire' || kind === 'core') fire(behind, front, sc);
  else if (kind === 'shot') volley(behind, front, sc);
  else if (kind === 'emp') spark(behind, front, sc);
  else lance(behind, front, sc);
  if (kind !== 'rail' && kind !== 'shot') way(front, sc);
  if (kind !== 'rail') muzzle(front, sc);
  if (rc.others !== 0) others(front, sc);
  shade(behind, sc);
  cracks(front, sc);
  scrap(front, sc);
  if ((rc.focus ?? 1) > 0) focus(straight, sc, rc.focus ?? 1);
  shaky(behind, 1.8, 30, seed + 70);
  shaky(front, 1.5, 30, seed + 71);
  const rigSheet = layer(W, H), large = layer(W2, H2);
  large.putImageData(rigs, 0, 0);
  rigSheet.imageSmoothingQuality = 'high';
  rigSheet.drawImage(large.canvas, 0, 0, W, H);
  shaky(rigSheet, 1.1, 40, seed + 72);

  const sheet = layer(W, H), sheet2 = layer(W, H);
  sheet.putImageData(place, 0, 0);
  sheet2.drawImage(straight.canvas, 0, 0);
  sheet2.drawImage(behind.canvas, 0, 0);
  sheet2.drawImage(rigSheet.canvas, 0, 0);
  sheet2.drawImage(front.canvas, 0, 0);
  out.width = W; out.height = H;
  const o = out.getContext('2d')!;
  o.drawImage(sheet.canvas, 0, 0);
  o.drawImage(sheet2.canvas, 0, 0);
  const whole = layer(W, H);
  whole.drawImage(out, 0, 0);
  grain(whole, seed);
  o.drawImage(whole.canvas, 0, 0);
  if (parts) {
    parts.back.width = parts.front.width = W; parts.back.height = parts.front.height = H;
    grain(sheet, seed); grain(sheet2, seed);
    parts.back.getContext('2d')!.drawImage(sheet.canvas, 0, 0);
    parts.front.getContext('2d')!.drawImage(sheet2.canvas, 0, 0);
  }
  return { x: +(rc.eye?.[0] ?? clamp(hx / W, 0.25, 0.75)).toFixed(3), y: +(rc.eye?.[1] ?? clamp(hy / H, 0.25, 0.75)).toFixed(3) };
}

/** The blast of a shell: smoke in rolling lobes behind, fire in flat layers from deep red to a white heart, a star of flame over it. */
function fire(gb: G, gf: G, sc: Scene): void {
  const { hx, hy, dx, dy, R, q, seed, shot } = sc, core = sc.kind === 'core';
  dots(gb, sc, 1.2, 2.25, FIRE[1]);
  // Smoke: up and back along the way the shell came, each lobe lit by the moon above and by the fire below.
  const up = Math.atan2(-1 - dy * 0.4, -dx * 0.7), smoke: Lobe[] = [];
  for (let i = 0; i < 9; i++) { const a = up + (i / 8 - 0.5) * 3.9 + (q() - 0.5) * 0.3, away = R * (1.05 + 0.5 * q()) * (1 + 0.3 * Math.cos(a - up)); smoke.push({ x: hx + Math.cos(a) * away, y: hy + Math.sin(a) * away, r: R * (0.32 + 0.3 * q()), s: seed + i }); }
  smoke.push({ x: hx, y: hy, r: R * 1.0, s: seed + 30 });
  cloud(gb, smoke, SMOKE[2], [{ color: SMOKE[1], size: 0.97, dx: -0.1, dy: 0.2 }, { color: SMOKE[0], size: 0.9, dx: -0.22, dy: 0.42 }], 4);
  gb.save();
  gb.beginPath(); for (const l of smoke) lump(gb, l.x, l.y, l.r, l.s);
  gb.clip();
  gb.beginPath(); lump(gb, hx, hy, R * 1.36, seed + 33, 0.12); gb.fillStyle = SMOKE[3]; gb.fill();
  for (const l of smoke.slice(0, 9)) hatch(gb, l.x - l.r * 0.3, l.y + l.r * 0.45, l.r * 0.7, l.r * 0.9, 0.5, 7, INK, q, seed + l.s);
  gb.restore();
  // Fire: lobes that reach further the way the shell was going.
  const flame: Lobe[] = [{ x: hx, y: hy, r: R * 0.74, s: seed + 60 }];
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + q() * 0.5, on = Math.cos(a) * dx + Math.sin(a) * dy, away = R * (0.55 + 0.2 * q()) * (1 + 0.5 * Math.max(0, on)); flame.push({ x: hx + Math.cos(a) * away, y: hy + Math.sin(a) * away, r: R * (0.26 + 0.22 * q()), s: seed + 61 + i }); }
  const to = (l: Lobe): P => { const d = Math.hypot(hx - l.x, hy - l.y) || 1; return [(hx - l.x) / d, (hy - l.y) / d]; };
  cloud(gb, flame, FIRE[0], [], 3.2);
  const inner = (g: G, size: number, pull: number, color: string): void => { g.beginPath(); for (const l of flame) { const t = to(l); lump(g, l.x + t[0] * l.r * pull, l.y + t[1] * l.r * pull, l.r * size, l.s + 5); } g.fillStyle = color; g.fill(); };
  inner(gb, 0.88, 0.12, FIRE[1]);
  inner(gb, 0.7, 0.28, FIRE[2]);
  // In front of the rig: the hot middle, and the star of the flash. A Core that goes up flashes in its own colour first.
  inner(gf, 0.45, 0.5, FIRE[3]);
  const turn = q() * 6.28, lean: P = [dx, dy];
  if (core) star(gf, hx, hy, R * 0.78, 19, 2.6, q, turn + 0.3, lean, shot.color.victim, INK, 2);
  star(gf, hx, hy, R * 0.6, 17, 2.4, q, turn, lean, FIRE[3], FIRE[1], 2.5);
  star(gf, hx, hy, R * 0.47, 14, 1.7, q, turn + 0.2, lean, FIRE[4]);
  star(gf, hx, hy, R * 0.3, 11, 1.0, q, turn + 0.5, lean, FIRE[5]);
  // Sparks thrown out, sagging a little.
  for (let i = 0; i < 24; i++) {
    const a = q() * Math.PI * 2, from = R * (0.7 + 0.5 * q()), len = R * (0.3 + 1.2 * q() * q()), a2 = a + (q() - 0.5) * 0.12;
    const p0: P = [hx + Math.cos(a) * from, hy + Math.sin(a) * from], p1: P = [hx + Math.cos(a2) * (from + len), hy + Math.sin(a2) * (from + len) + len * 0.12];
    brush(gf, line(p0, p1, (q() - 0.5) * 0.1), { w: 2 + 4 * q(), color: q() < 0.55 ? FIRE[4] : q() < 0.6 ? FIRE[5] : FIRE[2], head: 0.5, tail: 0.5, seed: seed + i, dry: q() < 0.3 ? 0.4 : 0 });
  }
  // Pieces of a ring around it: the air that is pushed away.
  for (let i = 0; i < 5; i++) {
    const a = q() * 6.28, span = 0.25 + 0.5 * q(), rr = R * (1.5 + 0.7 * q()), pts: P[] = [];
    for (let t = 0; t <= 1.001; t += 0.08) pts.push([hx + Math.cos(a + span * t) * rr, hy + Math.sin(a + span * t) * rr]);
    brush(gf, pts, { w: 2.5 + 3 * q(), color: i % 2 ? FIRE[4] : FIRE[5], head: 0.4, tail: 0.5, seed: seed + 200 + i, dry: 0.3 });
  }
  spatter(gf, sc, [INK, FIRE[4], FIRE[2]]);
}

/** Drops off the brush around the blast. */
function spatter(g: G, sc: Scene, colors: readonly string[]): void {
  const { hx, hy, R, q } = sc;
  for (let i = 0; i < 70; i++) { const a = q() * Math.PI * 2, away = R * (1.1 + 1.8 * q() * q()), r = 0.8 + 3.2 * q() * q(); g.beginPath(); g.arc(hx + Math.cos(a) * away, hy + Math.sin(a) * away, r, 0, 7); g.fillStyle = colors[Math.floor(q() * colors.length)]!; g.fill(); }
}

/** A jagged way from a to b, as lightning goes. */
function bolt(a: P, b: P, q: () => number, jag: number): P[] {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(3, Math.round(d / 26)), nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, out: P[] = [a];
  for (let i = 1; i < n; i++) { const t = i / n, s = (q() - 0.5) * 2 * jag * (1 - t * 0.5); out.push([a[0] + (b[0] - a[0]) * t + nx * s, a[1] + (b[1] - a[1]) * t + ny * s]); }
  out.push(b);
  return out;
}

/** The burst that stops engines: cold light, rings, and lightning that leaps to the beams. */
function spark(gb: G, gf: G, sc: Scene): void {
  const { hx, hy, dx, dy, R, q, seed, shot } = sc;
  dots(gb, sc, 1.1, 2.4, COLD[1]);
  gb.beginPath(); lump(gb, hx, hy, R * 1.25, seed + 40, 0.1); gb.fillStyle = COLD[0]; gb.strokeStyle = INK; gb.lineWidth = 7; gb.stroke(); gb.fill();
  gb.beginPath(); lump(gb, hx, hy, R * 1.02, seed + 41, 0.12); gb.fillStyle = COLD[1]; gb.fill();
  gb.beginPath(); lump(gb, hx, hy, R * 0.8, seed + 42, 0.14); gb.fillStyle = COLD[2]; gb.fill();
  const turn = q() * 6.28;
  star(gf, hx, hy, R * 0.62, 22, 2.2, q, turn, [dx, dy], COLD[3], COLD[1], 2.5);
  star(gf, hx, hy, R * 0.42, 15, 1.4, q, turn + 0.3, [dx, dy], COLD[4]);
  // Rings in pieces.
  for (let i = 0; i < 9; i++) {
    const a = q() * 6.28, span = 0.4 + 0.9 * q(), rr = R * (1.35 + 0.45 * (i % 3) + 0.15 * q()), pts: P[] = [];
    for (let t = 0; t <= 1.001; t += 0.05) pts.push([hx + Math.cos(a + span * t) * rr, hy + Math.sin(a + span * t) * rr]);
    brush(gf, pts, { w: 3 + 5 * q(), color: i % 3 === 0 ? COLD[4] : i % 3 === 1 ? COLD[3] : COLD[2], head: 0.3, tail: 0.5, seed: seed + 210 + i, dry: 0.4 });
  }
  // Lightning: to the nearest joints of the rig, and a few into the air.
  const ends: P[] = [];
  for (const b of shot.beams) for (const e of [sc.bent(b.ax, b.ay), sc.bent(b.bx, b.by)]) { const d = Math.hypot(e[0] - hx, e[1] - hy); if (d > R * 0.8 && d < R * 3 && !ends.some((o) => Math.hypot(o[0] - e[0], o[1] - e[1]) < R * 0.5)) ends.push(e); }
  for (let i = ends.length; i < 7; i++) { const a = q() * 6.28, d = R * (1.6 + 1.2 * q()); ends.push([hx + Math.cos(a) * d, hy + Math.sin(a) * d]); }
  for (const e of ends.slice(0, 11)) {
    const a = Math.atan2(e[1] - hy, e[0] - hx), from: P = [hx + Math.cos(a) * R * 0.45, hy + Math.sin(a) * R * 0.45], pts = bolt(from, e, q, R * 0.16), w = 5 + 5 * q();
    brush(gf, pts, { w: w + 6, color: COLD[1], head: 0.05, tail: 0.5, shake: 0.1, seed: seed + 300 });
    brush(gf, pts, { w, color: COLD[4], head: 0.05, tail: 0.5, shake: 0.1, seed: seed + 301 });
    if (q() < 0.7) { const m = pts[Math.floor(pts.length / 2)]!, a2 = a + (q() - 0.5) * 1.6, twig = bolt(m, [m[0] + Math.cos(a2) * R * 0.6, m[1] + Math.sin(a2) * R * 0.6], q, R * 0.1); brush(gf, twig, { w: w * 0.6 + 4, color: COLD[1], head: 0.05, tail: 0.7, seed: seed + 302 }); brush(gf, twig, { w: w * 0.6, color: COLD[4], head: 0.05, tail: 0.7, seed: seed + 303 }); }
    star(gf, e[0], e[1], 9 + 6 * q(), 6, 1.8, q, q() * 6, [0, 0], COLD[4], COLD[1], 1.5);
  }
  spatter(gf, sc, [INK, COLD[4], COLD[2]]);
}

/** The shot that goes straight through: one lance of light across the picture, rings around it where it passes, sparks where it strikes. */
function lance(gb: G, gf: G, sc: Scene): void {
  const { hx, hy, dx, dy, R, q, seed, W, H } = sc, reach = Math.hypot(W, H), a: P = [hx - dx * reach, hy - dy * reach], b: P = [hx + dx * reach, hy + dy * reach], all = line(a, b, 0, 16), wide = R * 0.34;
  dots(gb, sc, 0.9, 2.4, RAIL[1]);
  // Through the rig: wide where it comes from, thin where it has passed.
  const shape = (w: number) => (t: number): number => w * (t < 0.5 ? 1 - 0.25 * (1 - t * 2) : 0.55 - 0.5 * (t - 0.5)) * (1 + 0.1 * (rough(t * 40, 1, seed) - 0.5));
  ribbon(gb, all, shape(wide + 10), INK);
  ribbon(gb, all, shape(wide), RAIL[1]);
  ribbon(gf, all, shape(wide * 0.62), RAIL[2]);
  ribbon(gf, all, shape(wide * 0.3), RAIL[4]);
  for (let i = 0; i < 9; i++) { const off = (i % 2 ? 1 : -1) * wide * (0.62 + 0.3 * Math.floor(i / 2) + 0.2 * q()), from = 0.3 + 0.15 * q(), part = beside(all, off, from, from + 0.05 + 0.12 * q()); brush(gf, part, { w: 2 + 3 * q(), color: i < 4 ? RAIL[4] : i < 7 ? RAIL[2] : INK, head: 0.6, tail: 0.2, seed: seed + 20 + i }); }
  // Rings the shot leaves in the air, seen from the side.
  const turn = Math.atan2(dy, dx);
  for (let i = 0; i < 4; i++) {
    const back = R * (1.5 + 1.25 * i + 0.4 * q()), cx = hx - dx * back, cy = hy - dy * back, tall = wide * (1.5 + 0.35 * i), pts: P[] = [];
    for (let t = -1.25; t <= 1.26; t += 0.1) { const u = Math.sin(t) * tall * 0.26, v = -Math.cos(t) * tall; pts.push([cx + Math.cos(turn) * u - Math.sin(turn) * v, cy + Math.sin(turn) * u + Math.cos(turn) * v]); }
    const low = pts.map((p): P => [2 * cx - p[0], 2 * cy - p[1]]);
    for (const part of [pts, low]) { brush(gf, part, { w: 7, color: RAIL[1], head: 0.3, tail: 0.3, seed: seed + 40 + i }); brush(gf, part, { w: 3.4, color: RAIL[3], head: 0.3, tail: 0.3, seed: seed + 41 + i }); }
  }
  // Where it strikes: a small hard flash, and sparks thrown on along its way.
  const lean: P = [dx, dy], t0 = q() * 6.28;
  star(gf, hx, hy, R * 0.55, 15, 2.6, q, t0, lean, RAIL[2], RAIL[1], 2.5);
  star(gf, hx, hy, R * 0.36, 12, 1.6, q, t0 + 0.3, lean, RAIL[4]);
  for (let i = 0; i < 22; i++) {
    const an = turn + (q() - 0.5) * 1.9, from = R * (0.4 + 0.5 * q()), len = R * (0.5 + 1.6 * q() * q());
    brush(gf, line([hx + Math.cos(an) * from, hy + Math.sin(an) * from], [hx + Math.cos(an) * (from + len), hy + Math.sin(an) * (from + len) + len * 0.1], (q() - 0.5) * 0.1), { w: 2 + 4 * q(), color: q() < 0.5 ? RAIL[4] : q() < 0.5 ? FIRE[4] : RAIL[2], head: 0.5, tail: 0.5, seed: seed + 60 + i });
  }
  spatter(gf, sc, [INK, RAIL[4], RAIL[2]]);
}

/** The way of the shell: a hot streak that thickens toward the hit, with thin lines of speed beside it. */
function way(g: G, sc: Scene): void {
  const { shot, hx, hy, R, q, seed, tones } = sc;
  let pts: P[] = shot.path.map((p): P => [p[0] + hx - shot.hit.x, p[1] + hy - shot.hit.y]);
  // A shell that was seen only for a moment still gets a long way: straight back from where it came.
  const first = pts[0]!, seen = Math.hypot(first[0] - hx, first[1] - hy);
  if (seen < 500) pts = [[hx - shot.hit.dx * 900, hy - shot.hit.dy * 900], ...(seen > 60 ? pts : [[hx, hy] as P])];
  let fine: P[] = [];
  for (let i = 1; i < pts.length; i++) fine.push(...line(pts[i - 1]!, pts[i]!, 0, 12).slice(i === 1 ? 0 : 1));
  // Only the last stretch is a streak: further back the eye would follow it out of the picture.
  const keep = Math.ceil((R * 6.5) / 12);
  if (fine.length > keep) fine = fine.slice(fine.length - keep);
  const thick = clamp(R * 0.15, 10, 26);
  brush(g, fine, { w: thick + 5, color: INK, head: 0.97, tail: 0.02, shake: 0.12, seed: seed + 3 });
  brush(g, fine, { w: thick, color: tones[0], head: 0.97, tail: 0.02, shake: 0.12, seed, dry: 0.8 });
  brush(g, fine, { w: thick * 0.5, color: tones[1], head: 0.9, tail: 0.02, shake: 0.1, seed: seed + 1 });
  brush(g, beside(fine, 0, 0.45, 1), { w: thick * 0.22, color: tones[2], head: 0.8, tail: 0.02, shake: 0.1, seed: seed + 2 });
  for (let i = 0; i < 6; i++) {
    const off = (i % 2 ? 1 : -1) * thick * (0.95 + 0.5 * Math.floor(i / 2) + 0.3 * q()), from = 0.1 + 0.45 * q();
    brush(g, beside(fine, off, from, Math.min(0.97, from + 0.2 + 0.3 * q())), { w: 2 + 2.5 * q(), color: i < 2 ? tones[2] : i < 4 ? tones[1] : INK, head: 0.6, tail: 0.3, seed: seed + 9 + i });
  }
}

/** The flames of thrusters: a tongue in three flat tones with an ink contour, and a small one beside it. */
function jets(g: G, sc: Scene): void {
  const { shot, q, seed } = sc;
  shot.flames.forEach((f, i) => {
    const a = sc.bent(f.x, f.y), wide = 7.5 * shot.k, long = Math.max(f.long, 14 * shot.k) * (0.9 + 0.3 * q()), bow = (q() - 0.5) * 0.12;
    const pts = line([a[0] - f.dx * 2 * shot.k, a[1] - f.dy * 2 * shot.k], [a[0] + f.dx * long, a[1] + f.dy * long], bow, 6), shape = (w: number, len: number) => (t: number): number => (t > len ? 0 : w * Math.min(1, t / 0.12) ** 0.5 * (1 - t / len) ** 0.7 * (1 + 0.3 * (rough(t * 7, i, seed + 600) - 0.5)));
    ribbon(g, pts, (t) => shape(wide, 1)(t) + 7, INK);
    ribbon(g, pts, shape(wide, 1), FIRE[1]);
    ribbon(g, pts, shape(wide * 0.72, 0.8), FIRE[3]);
    ribbon(g, pts, shape(wide * 0.4, 0.55), FIRE[5]);
    for (const side of [-1, 1]) brush(g, beside(pts, side * wide * (0.55 + 0.3 * q()), 0.35 + 0.2 * q(), 0.8 + 0.2 * q()), { w: 2.2 + 2 * q(), color: side < 0 ? FIRE[4] : FIRE[2], head: 0.3, tail: 0.6, seed: seed + 610 + i });
  });
}

/** Other shells that are in the air: each a short streak, so that one hit is seen to be part of a barrage. */
function others(g: G, sc: Scene): void {
  const { shot, seed, hx, hy, R } = sc;
  shot.others.slice(0, 8).forEach((o, i) => {
    const pts = o.slice(-7).map((p): P => [p[0], p[1]]), e = pts[pts.length - 1];
    if (pts.length < 3 || !e || Math.hypot(e[0] - hx, e[1] - hy) < R * 1.3) return;
    const fine: P[] = [];
    for (let j = 1; j < pts.length; j++) fine.push(...line(pts[j - 1]!, pts[j]!, 0, 8).slice(j === 1 ? 0 : 1));
    brush(g, fine, { w: 12, color: INK, head: 0.95, tail: 0.03, seed: seed + 700 + i });
    brush(g, fine, { w: 8, color: FIRE[2], head: 0.95, tail: 0.03, seed: seed + 701 + i, dry: 0.5 });
    brush(g, beside(fine, 0, 0.4, 1), { w: 3.5, color: FIRE[4], head: 0.9, tail: 0.03, seed: seed + 702 + i });
    g.beginPath(); lump(g, e[0], e[1], 6.5, seed + i, 0.2); g.fillStyle = INK; g.fill();
    g.beginPath(); lump(g, e[0] - 1, e[1] - 1, 3.2, seed + i, 0.2); g.fillStyle = FIRE[5]; g.fill();
  });
}

/** Where a gun went off, if that is in the picture: a flash that points the way of the shot, and a puff of smoke. */
function muzzle(g: G, sc: Scene): void {
  const { shot, hx, hy, R, q, seed, W, H } = sc, a = shot.path[0]!, b = shot.path[Math.min(3, shot.path.length - 1)]!;
  // (A way that is as long as shoot.ts remembers began somewhere before.)
  if (shot.path.length >= 80 || a[0] < 40 || a[1] < 40 || a[0] > W - 40 || a[1] > H - 40 || Math.hypot(a[0] - hx, a[1] - hy) < R * 1.6) return;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, r = clamp(R * 0.42, 34, 70), x = a[0] - ux * r * 0.2, y = a[1] - uy * r * 0.2;
  const puff: Lobe[] = [];
  for (let i = 0; i < 5; i++) { const t = (i / 4 - 0.5) * 2.6, an = Math.atan2(-uy, -ux) + t; puff.push({ x: x + Math.cos(an) * r * 0.75 - ux * r * 0.2, y: y + Math.sin(an) * r * 0.75 - uy * r * 0.2 - r * 0.2, r: r * (0.32 + 0.22 * q()), s: seed + 500 + i }); }
  cloud(g, puff, SMOKE[2], [{ color: SMOKE[1], size: 0.95, dx: -0.1, dy: 0.25 }], 3);
  // A tongue of flame along the barrel's line, then the star.
  const tongue = line([x, y], [x + ux * r * 2.6, y + uy * r * 2.6]);
  ribbon(g, tongue, (t) => r * 0.95 * (1 - t) ** 0.8 + 7, INK);
  ribbon(g, tongue, (t) => r * 0.95 * (1 - t) ** 0.8, FIRE[2]);
  ribbon(g, tongue, (t) => r * 0.55 * (1 - t) ** 1.1, FIRE[4]);
  const turn = Math.atan2(uy, ux);
  star(g, x, y, r * 0.62, 11, 1.5, q, turn + 0.28, [ux, uy], FIRE[3], FIRE[1], 2.2);
  star(g, x, y, r * 0.42, 9, 1.0, q, turn, [ux, uy], FIRE[5]);
}

/** A volley of small shot from close by: thin hot lines fanning out from the gun, and where each strikes a small star and sparks. */
function volley(gb: G, gf: G, sc: Scene): void {
  const { shot, hx, hy, dx, dy, R, q, seed } = sc, a = shot.path[0]!, from: P = shot.path.length < 80 ? [a[0], a[1]] : [hx - dx * 700, hy - dy * 700], far = Math.hypot(hx - from[0], hy - from[1]) || 1, turn = Math.atan2(hy - from[1], hx - from[0]);
  dots(gb, sc, 0.7, 2.1, FIRE[1]);
  // A little smoke behind, and fire where the middle of the volley strikes.
  const smoke: Lobe[] = [];
  for (let i = 0; i < 5; i++) { const an = turn + Math.PI + (i / 4 - 0.5) * 2.2, away = R * (0.55 + 0.3 * q()); smoke.push({ x: hx + Math.cos(an) * away, y: hy + Math.sin(an) * away - R * 0.25, r: R * (0.24 + 0.2 * q()), s: seed + i }); }
  cloud(gb, smoke, SMOKE[2], [{ color: SMOKE[1], size: 0.97, dx: -0.1, dy: 0.2 }, { color: SMOKE[0], size: 0.9, dx: -0.22, dy: 0.42 }], 3.5);
  gb.beginPath(); lump(gb, hx, hy, R * 0.62, seed + 60, 0.16); gb.strokeStyle = INK; gb.lineWidth = 6; gb.stroke(); gb.fillStyle = FIRE[0]; gb.fill();
  gb.beginPath(); lump(gb, hx, hy, R * 0.52, seed + 61, 0.18); gb.fillStyle = FIRE[1]; gb.fill();
  gb.beginPath(); lump(gb, hx, hy, R * 0.4, seed + 62, 0.2); gb.fillStyle = FIRE[2]; gb.fill();
  // Each pellet: a line that is thin at the gun and hot at its end.
  const ends: P[] = [[hx, hy]];
  for (const b of shot.beams) { if (b.rig !== shot.victim) continue; const m = sc.bent((b.ax + b.bx) / 2, (b.ay + b.by) / 2), d = Math.hypot(m[0] - hx, m[1] - hy), off = Math.abs(Math.atan2(m[1] - from[1], m[0] - from[0]) - turn); if (d > R * 0.35 && d < R * 1.5 && off < 0.2 && !ends.some((e) => Math.hypot(e[0] - m[0], e[1] - m[1]) < R * 0.4)) ends.push(m); }
  for (let i = ends.length; i < 7; i++) { const an = turn + (q() - 0.5) * 0.22, d = far * (0.9 + 0.5 * q()); ends.push([from[0] + Math.cos(an) * d, from[1] + Math.sin(an) * d]); }
  ends.slice(0, 9).forEach((e, i) => {
    const start: P = [from[0] + (e[0] - from[0]) * 0.12, from[1] + (e[1] - from[1]) * 0.12], pts = line(start, e, (q() - 0.5) * 0.015, 10), w = i === 0 ? 10 : 3.5 + 3.5 * q();
    brush(gf, pts, { w: w + 4.5, color: INK, head: 0.95, tail: 0.03, shake: 0.1, seed: seed + 80 + i });
    brush(gf, pts, { w, color: FIRE[2], head: 0.95, tail: 0.03, shake: 0.1, seed: seed + 81 + i, dry: 0.5 });
    brush(gf, beside(pts, 0, 0.35, 1), { w: w * 0.45, color: FIRE[4], head: 0.9, tail: 0.03, seed: seed + 82 + i });
    if (i > 0) { const r = R * (0.2 + 0.14 * q()); star(gf, e[0], e[1], r, 9, 1.8, q, q() * 6, [dx, dy], FIRE[3], FIRE[1], 2); star(gf, e[0], e[1], r * 0.55, 7, 1, q, q() * 6, [dx, dy], FIRE[5]); }
  });
  const t0 = q() * 6.28, lean: P = [dx, dy];
  star(gf, hx, hy, R * 0.52, 16, 2.6, q, t0, lean, FIRE[3], FIRE[1], 2.5);
  star(gf, hx, hy, R * 0.4, 13, 1.7, q, t0 + 0.2, lean, FIRE[4]);
  star(gf, hx, hy, R * 0.25, 10, 1.0, q, t0 + 0.5, lean, FIRE[5]);
  // Sparks go on the way the shot was going.
  for (let i = 0; i < 26; i++) {
    const an = turn + (q() - 0.5) * 2.6, start = R * (0.5 + 0.5 * q()), len = R * (0.4 + 1.5 * q() * q());
    brush(gf, line([hx + Math.cos(an) * start, hy + Math.sin(an) * start], [hx + Math.cos(an) * (start + len), hy + Math.sin(an) * (start + len) + len * 0.12], (q() - 0.5) * 0.1), { w: 2 + 4 * q(), color: q() < 0.55 ? FIRE[4] : q() < 0.6 ? FIRE[5] : FIRE[2], head: 0.5, tail: 0.5, seed: seed + 120 + i });
  }
  spatter(gf, sc, [INK, FIRE[4], FIRE[2]]);
}

/** Beams that are thrown about: where each was a moment ago, in thin lines behind it. */
function whip(g: G, sc: Scene): void {
  const { shot, q, seed } = sc, fast = shot.beams.map((b) => ({ b, v: Math.hypot(b.vx, b.vy) })).filter((o) => o.v > 2.6).sort((a, b) => b.v - a.v).slice(0, 9);
  for (const { b, v } of fast) {
    const a = sc.bent(b.ax, b.ay), e = sc.bent(b.bx, b.by), ux = -b.vx / v, uy = -b.vy / v, len = clamp(v * 5, 14, 60);
    for (let n = 1; n <= 3; n++) {
      const s = (len * n) / 3;
      brush(g, line([a[0] + ux * s, a[1] + uy * s], [e[0] + ux * s, e[1] + uy * s], (q() - 0.5) * 0.04), { w: 3.4 - n * 0.7, color: n === 1 ? '#e9f6ff' : blend('#e9f6ff', '#31406e', n / 3.4), head: 0.2, tail: 0.3, seed: seed + n, dry: 0.3 });
    }
    for (const p of [a, e]) brush(g, line([p[0] + ux * 6, p[1] + uy * 6], [p[0] + ux * len * 1.5, p[1] + uy * len * 1.5]), { w: 2.6, color: INK, head: 0.1, tail: 0.9, seed: seed + 5 });
  }
}

/** Dust kicked up where the blast meets the ground: low lobes that run away from it to both sides. */
function dust(g: G, sc: Scene): void {
  const { hx, hy, R, q, seed, ground, H } = sc;
  const top = (x: number): number => { for (let y = Math.max(0, hy - R * 0.6); y < Math.min(H, hy + R * 1.2); y += 3) if (ground(x, y) > 0.5) return y; return -1; };
  if (top(hx) < 0 && top(hx - R) < 0 && top(hx + R) < 0) return;
  const lobes: Lobe[] = [];
  // A low bank to each side, of lobes that overlap and get smaller: it rolls away along the ground.
  for (const side of [-1, 1]) for (let x = hx + side * R * 0.55, i = 0; i < 12; i++) {
    const r = R * (0.21 - 0.013 * i) * (0.7 + 0.6 * q()), y = top(x);
    if (y >= 0) lobes.push({ x, y: y - r * 0.45, r, s: seed + 400 + i + side });
    x += side * r * 1.05;
  }
  if (lobes.length < 3) return;
  cloud(g, lobes, DUST[2], [{ color: DUST[1], size: 0.98, dx: 0, dy: 0.28 }, { color: DUST[0], size: 0.92, dx: 0, dy: 0.7 }], 2.4);
}

/** Ink in the ground below its edge: short slanted strokes in patches, as a pen shades a bank. */
function shade(g: G, sc: Scene): void {
  const { W, H, ground, q, seed } = sc;
  for (let x = -20; x < W + 40; x += 9 + 7 * q()) {
    const much = rough(x / 170, 3, seed + 800);
    if (much < 0.42) continue;
    let y = -1;
    for (let yy = 0; yy < H; yy += 4) if (ground(x, yy) > 0.5) { y = yy; break; }
    if (y < 0) continue;
    const from = 7 + 10 * q(), len = (16 + 46 * q()) * (much - 0.3) * 2.2;
    brush(g, line([x, y + from], [x - len * 0.45, y + from + len], (q() - 0.5) * 0.08), { w: 1.8 + 2.2 * q(), color: INK, head: 0.15, tail: 0.75, seed: seed + x });
  }
}

/** Beams of the struck rig near the blast crack: a small jagged line of ink across each, with a light edge. */
function cracks(g: G, sc: Scene): void {
  const { shot, hx, hy, R, q, seed } = sc;
  let n = 0;
  for (const b of shot.beams) {
    if (b.rig !== shot.victim || n >= 9) continue;
    const t = 0.3 + 0.4 * q(), at = sc.bent(b.ax + (b.bx - b.ax) * t, b.ay + (b.by - b.ay) * t), d = Math.hypot(at[0] - hx, at[1] - hy), len = Math.hypot(b.bx - b.ax, b.by - b.ay) || 1;
    if (d < R * 0.75 || d > R * 2) continue;
    n++;
    const ux = (b.bx - b.ax) / len, uy = (b.by - b.ay) / len, wide = b.wide * 1.1, pts: P[] = [];
    for (let i = 0; i <= 4; i++) { const across = (i / 4 - 0.5) * 2 * wide, along = (i % 2 ? 1 : -1) * wide * (0.25 + 0.3 * q()); pts.push([at[0] - uy * across + ux * along, at[1] + ux * across + uy * along]); }
    brush(g, pts.map((o): P => [o[0] + 1.5, o[1] + 1.5]), { w: 2.2, color: '#f4f0dc', head: 0.2, tail: 0.3, seed: seed + 900 + n });
    brush(g, pts, { w: 3.6, color: INK, head: 0.2, tail: 0.3, seed: seed + 901 + n });
  }
}

/** Pieces thrown off: bits of beam in the colour of the rig that is struck, each with an ink contour and lines of speed behind it. */
function scrap(g: G, sc: Scene): void {
  const { shot, hx, hy, dx, dy, R, q, seed } = sc, much = sc.rc.scrap ?? 1, size = clamp(shot.k / 4, 0.7, 1.5);
  const piece = (x: number, y: number, a: number, len: number, wide: number, turn: number, color: string, tail: number): void => {
    for (let j = 0; j < 3; j++) { const s = (j - 1) * wide * 0.8, back = tail * (0.6 + 0.4 * q()); brush(g, line([x - Math.cos(a) * 6 - Math.sin(a) * s, y - Math.sin(a) * 6 + Math.cos(a) * s], [x - Math.cos(a) * back - Math.sin(a) * s, y - Math.sin(a) * back + Math.cos(a) * s], (q() - 0.5) * 0.08), { w: 2 + 2 * q(), color: j === 1 ? '#f4f0dc' : INK, head: 0.1, tail: 0.9, seed: seed + j }); }
    g.save();
    g.translate(x, y); g.rotate(turn);
    // A bar with torn ends.
    const h = wide / 2, l = len / 2;
    g.beginPath(); g.moveTo(-l, -h); g.lineTo(l - 5 * q(), -h); g.lineTo(l + 3, -h * 0.2); g.lineTo(l - 4 * q(), h * 0.3); g.lineTo(l + 2 * q(), h); g.lineTo(-l + 3 * q(), h); g.lineTo(-l - 4, h * 0.25); g.lineTo(-l + 3 * q(), -h * 0.3); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 5.5; g.strokeStyle = INK; g.stroke();
    g.fillStyle = color; g.fill();
    g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(-l - 6, -h - 1, len + 12, h * 0.7); g.fillStyle = 'rgba(5,7,22,0.45)'; g.fillRect(-l - 6, h * 0.35, len + 12, h); g.restore();
    g.restore();
  };
  for (let i = Math.round(11 * much); i > 0; i--) {
    const a = Math.atan2(dy, dx) + (q() - 0.5) * 4.8, away = R * (1.2 + 1.5 * q()), big = q() < 0.25 ? 1.7 : 1;
    piece(hx + Math.cos(a) * away, hy + Math.sin(a) * away - away * 0.08, a, (16 + 30 * q()) * size * big, (6.5 + 4 * q()) * size * big, q() * Math.PI, q() < 0.7 ? shot.color.victim : '#7c87a4', away * (0.3 + 0.3 * q()));
  }
  // What the battle itself has torn off gets lines of speed too.
  for (const b of shot.bits.slice(0, 10)) { const v = Math.hypot(b.vx, b.vy); if (v < 1.5) continue; const p = sc.bent(b.x, b.y), len = clamp(v * 7, 20, 90); for (const s of [-5, 0, 5]) brush(g, line([p[0] - (b.vy / v) * s, p[1] + (b.vx / v) * s], [p[0] - (b.vx / v) * len - (b.vy / v) * s, p[1] - (b.vy / v) * len + (b.vx / v) * s]), { w: 2.4, color: s ? INK : '#f4f0dc', head: 0.1, tail: 0.9, seed: seed + 7 }); }
}

/** Lines from the edge of the picture that point at the blast, as a drawing shows that all of it happens at once. */
function focus(g: G, sc: Scene, much: number): void {
  const { W, H, hx, hy, R, q } = sc, n = Math.round(36 * much), reach = Math.hypot(W, H);
  for (let i = 0; i < n; i++) {
    const a = ((i + q()) / n) * Math.PI * 2, near = R * (3 + 2.6 * q()), wide = 0.004 + 0.016 * q() * q();
    g.beginPath();
    g.moveTo(hx + Math.cos(a) * near, hy + Math.sin(a) * near);
    g.lineTo(hx + Math.cos(a - wide) * reach, hy + Math.sin(a - wide) * reach);
    g.lineTo(hx + Math.cos(a + wide) * reach, hy + Math.sin(a + wide) * reach);
    g.closePath();
    g.fillStyle = INK; g.globalAlpha = 0.6; g.fill(); g.globalAlpha = 1;
  }
}

export type { View };
