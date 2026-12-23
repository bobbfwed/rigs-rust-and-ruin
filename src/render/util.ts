// Small helpers for the drawing code: colours, noise, random numbers and canvases.
// The random numbers here are the renderer's own; the simulation has its own and never sees these.

export type Ctx = CanvasRenderingContext2D;

export const TAU = Math.PI * 2;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** A stream of random numbers from 0 to 1. One object, no garbage per number. */
export class Rand {
  private s: number;
  constructor(seed: number) {
    this.s = seed | 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + this.next() * (b - a);
  }
}

/** A fixed "random" number from 0 to 1 for a whole number (and a second one). */
export function hash01(n: number, m = 0): number {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((m | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function noise1(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash01(i, seed) * (1 - u) + hash01(i + 1, seed) * u;
}

/** Soft noise around 0.5 along a line. */
export function fbm(x: number, octaves = 3, seed = 0): number {
  let a = 0;
  let amp = 0.5;
  let fr = 1;
  for (let k = 0; k < octaves; k++) {
    a += amp * noise1(x * fr, seed + k * 17);
    amp *= 0.5;
    fr *= 2;
  }
  return a;
}

function rgbOf(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** '#rrggbb' with an opacity. Builds a string: for set-up code, not for every frame. */
export function rgba(c: string, a: number): string {
  const v = rgbOf(c);
  return `rgba(${v[0]},${v[1]},${v[2]},${a})`;
}
export function mix(c1: string, c2: string, t: number): string {
  const a = rgbOf(c1);
  const b = rgbOf(c2);
  let out = '#';
  for (let i = 0; i < 3; i++) out += Math.round(lerp(a[i]!, b[i]!, t)).toString(16).padStart(2, '0');
  return out;
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
export function context(c: HTMLCanvasElement, options?: CanvasRenderingContext2DSettings): Ctx {
  const g = c.getContext('2d', options);
  if (!g) throw new Error('This browser cannot draw on a canvas.');
  return g;
}

export function line(g: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}
export function disc(g: Ctx, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
export function ring(g: Ctx, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.stroke();
}
export function roundRect(g: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}
