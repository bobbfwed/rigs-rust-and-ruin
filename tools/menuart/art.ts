// Lays drawn things over a moment of a battle: the picture itself is the game's own, as shoot.ts took it, and nothing in it is changed. On top of it come flat shapes
// and tapered strokes as of brush and ink: the blast, the way of the shell, smoke, dust, sparks and scrap. Everything uneven comes from a seed, so the same recipe gives
// the same picture.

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
}

/**
 * Puts the picture together in `out`: the game's own picture, untouched, and drawn things laid over it. Smoke, fire and dust go between the place and the rigs, so
 * that the rigs stand in front of them as they are; the flash, the way of the shell, sparks and scrap go over everything. `parts`, if given, gets the place alone and all
 * that is in front of it, for a backdrop that moves the two apart.
 */
export function paint(out: HTMLCanvasElement, plates: Plates, shot: Shot, ground: (x: number, y: number) => number, rc: Recipe, parts?: { back: HTMLCanvasElement; front: HTMLCanvasElement }): Painted {
  const W = shot.w, H = shot.h, seed = rc.seed ?? nameSeed(rc.out), q = chance(seed);
  const kind: Kind = rc.kind ?? (shot.hit.shell === 'emp' ? 'emp' : shot.hit.shell === 'rail' || shot.hit.shell === 'surge' ? 'rail' : shot.hit.shell === 'pellet' ? 'shot' : 'fire');
  const hx = shot.hit.x + (rc.nudge?.[0] ?? 0), hy = shot.hit.y + (rc.nudge?.[1] ?? 0), dx = shot.hit.dx, dy = shot.hit.dy;
  // (The game's blast reaches far and thins out; a drawn one is a solid thing, and the rigs are what one is to see. So it is much smaller.)
  const R = clamp((shot.hit.r > 10 ? shot.hit.r : 45 * shot.k) * 0.45, 70, 120) * (rc.big ?? 1) * (kind === 'shot' ? 0.8 : 1);
  const tones: Scene['tones'] = kind === 'emp' ? [COLD[1], COLD[3], COLD[4]] : kind === 'rail' ? [RAIL[1], RAIL[2], RAIL[4]] : [FIRE[1], FIRE[3], FIRE[5]];
  const sc: Scene = { W, H, shot, rc, kind, q, seed, hx, hy, dx, dy, R, tones, ground };

  const behind = layer(W, H), front = layer(W, H);
  whip(behind, sc);
  dust(behind, sc);
  if (kind === 'fire' || kind === 'core') fire(behind, front, sc);
  else if (kind === 'shot') volley(behind, front, sc);
  else if (kind === 'emp') spark(behind, front, sc);
  else lance(behind, front, sc);
  if (kind !== 'rail' && kind !== 'shot') way(front, sc);
  if (kind !== 'rail') muzzle(front, sc);
  if (rc.others !== 0) others(front, sc);
  scrap(front, sc);
  // (Only the drawing is uneven. The game's picture is as it is.)
  shaky(behind, 1.8, 30, seed + 70);
  shaky(front, 1.5, 30, seed + 71);

  const rigs = cutOut(plates, shot), sheet = (...of: CanvasImageSource[]): G => { const g = layer(W, H); for (const c of of) g.drawImage(c, 0, 0); return g; };
  out.width = W; out.height = H;
  out.getContext('2d')!.drawImage(sheet(plates.full, behind.canvas, rigs, front.canvas).canvas, 0, 0);
  if (parts) {
    parts.back.width = parts.front.width = W; parts.back.height = parts.front.height = H;
    parts.back.getContext('2d')!.drawImage(plates.back, 0, 0);
    parts.front.getContext('2d')!.drawImage(sheet(behind.canvas, rigs, front.canvas).canvas, 0, 0);
  }
  return { x: +(rc.eye?.[0] ?? clamp(hx / W, 0.25, 0.75)).toFixed(3), y: +(rc.eye?.[1] ?? clamp(hy / H, 0.25, 0.75)).toFixed(3) };
}

/**
 * The rigs of the picture, cut out of it: where the plates with and without them differ. The glow of lamps and Cores differs too, but it is smooth where beams are
 * thin: what is left of the difference when everything thin is taken away is glow, and stays behind. Wheels, guns and Cores are not thin, so there the difference
 * counts as it is. Done on the plates of twice the size and then shrunk, so that the edge is a smooth one.
 */
function cutOut(plates: Plates, shot: Shot): HTMLCanvasElement {
  const W = shot.w * SHARP, H = shot.h * SHARP, N = W * H, img = plates.full2.getContext('2d')!.getImageData(0, 0, W, H), full = img.data, back = plates.back2.getContext('2d')!.getImageData(0, 0, W, H).data, differs = new Float32Array(N);
  for (let i = 0, o = 0; i < N; i++, o += 4) differs[i] = Math.abs(full[o]! - back[o]!) + Math.abs(full[o + 1]! - back[o + 1]!) + Math.abs(full[o + 2]! - back[o + 2]!);
  const glow = smoothPart(differs, W, H, Math.ceil(3.5 * shot.k * SHARP)), thing = layer(W, H);
  thing.scale(SHARP, SHARP);
  thing.fillStyle = '#fff';
  for (const c of shot.cores) { thing.beginPath(); thing.arc(c.x, c.y, c.r * 1.7, 0, 7); thing.fill(); }
  for (const t of shot.parts) { thing.beginPath(); thing.arc(t.x, t.y, /wheel|track/.test(t.kind) ? t.r + 2 * shot.k : 20 * shot.k, 0, 7); thing.fill(); }
  const body = thing.getImageData(0, 0, W, H).data;
  for (let i = 0, o = 3; i < N; i++, o += 4) { const solid = body[o]! > 0, v = differs[i]! - (solid ? 0 : glow[i]! * 1.15), least = solid ? 44 : 60; full[o] = 255 * clamp((v - least) / 26); }
  const large = layer(W, H), small = layer(shot.w, shot.h);
  large.putImageData(img, 0, 0);
  small.imageSmoothingQuality = 'high';
  small.drawImage(large.canvas, 0, 0, shot.w, shot.h);
  return small.canvas;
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
  for (const b of shot.beams) for (const e of [([b.ax, b.ay] as P), ([b.bx, b.by] as P)]) { const d = Math.hypot(e[0] - hx, e[1] - hy); if (d > R * 0.8 && d < R * 3 && !ends.some((o) => Math.hypot(o[0] - e[0], o[1] - e[1]) < R * 0.5)) ends.push(e); }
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
  for (const b of shot.beams) { if (b.rig !== shot.victim) continue; const m = ([(b.ax + b.bx) / 2, (b.ay + b.by) / 2] as P), d = Math.hypot(m[0] - hx, m[1] - hy), off = Math.abs(Math.atan2(m[1] - from[1], m[0] - from[0]) - turn); if (d > R * 0.35 && d < R * 1.5 && off < 0.2 && !ends.some((e) => Math.hypot(e[0] - m[0], e[1] - m[1]) < R * 0.4)) ends.push(m); }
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
    const a = ([b.ax, b.ay] as P), e = ([b.bx, b.by] as P), ux = -b.vx / v, uy = -b.vy / v, len = clamp(v * 5, 14, 60);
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

/** Pieces thrown off: bits of beam in the colour of the rig that is struck, each with an ink contour and lines of speed behind it. */
function scrap(g: G, sc: Scene): void {
  const { shot, hx, hy, dx, dy, R, q, seed } = sc, much = sc.rc.scrap ?? 0.7, size = clamp(shot.k / 4, 0.7, 1.5);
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
  for (const b of shot.bits.slice(0, 10)) { const v = Math.hypot(b.vx, b.vy); if (v < 1.5) continue; const p = ([b.x, b.y] as P), len = clamp(v * 7, 20, 90); for (const s of [-5, 0, 5]) brush(g, line([p[0] - (b.vy / v) * s, p[1] + (b.vx / v) * s], [p[0] - (b.vx / v) * len - (b.vy / v) * s, p[1] - (b.vy / v) * len + (b.vx / v) * s]), { w: 2.4, color: s ? INK : '#f4f0dc', head: 0.1, tail: 0.9, seed: seed + 7 }); }
}

export type { View };
