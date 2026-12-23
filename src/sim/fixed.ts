// Numbers that come out the same in every browser: sine and cosine from a table in whole degrees,
// seeded random numbers, integer hashes and smooth noise. Everything in here is built with
// + - * / and integer operators only, which every JavaScript engine rounds identically.

const PI = 3.141592653589793;

// Sine by its power series. Only used once, to fill the table, for angles of 0 to 90 degrees.
function sineSeries(x: number): number {
  const x2 = x * x;
  let term = x;
  let sum = x;
  for (let k = 1; k <= 13; k++) {
    term = (-term * x2) / (2 * k * (2 * k + 1));
    sum += term;
  }
  return sum;
}

const SIN = new Float64Array(360);
for (let d = 0; d <= 90; d++) {
  let s = sineSeries((d * PI) / 180);
  if (d === 0) s = 0;
  if (d === 30) s = 0.5;
  if (d === 90) s = 1;
  SIN[d] = s;
  SIN[180 - d] = s;
  if (d > 0) {
    SIN[180 + d] = -s;
    if (d < 180) SIN[360 - d] = -s;
  }
}
SIN[180] = 0;

/** Sine of an angle in whole degrees (other values are rounded). */
export function sinDeg(deg: number): number {
  let d = Math.round(deg) % 360;
  if (d < 0) d += 360;
  return SIN[d]!;
}

/** Cosine of an angle in whole degrees. */
export function cosDeg(deg: number): number {
  return sinDeg(deg + 90);
}

/**
 * The whole-degree angle (0 to 359) whose direction is nearest to (dx, dy), mathematical sense:
 * 0 is +x, 90 is +y. Callers with y pointing down pass -dy. Not for hot loops.
 */
export function atan2Deg(dy: number, dx: number): number {
  if (dx === 0 && dy === 0) return 0;
  let best = 0;
  let bestDot = -Infinity;
  const len = Math.sqrt(dx * dx + dy * dy);
  const ux = dx / len;
  const uy = dy / len;
  for (let d = 0; d < 360; d++) {
    const dot = ux * SIN[(d + 90) % 360]! + uy * SIN[d]!;
    if (dot > bestDot) {
      bestDot = dot;
      best = d;
    }
  }
  return best;
}

/** State of a seeded random number generator. Plain data, so it can be saved and hashed. */
export interface Rng {
  s: number;
}

export function makeRng(seed: number): Rng {
  return { s: seed >>> 0 };
}

/** The next whole number, 0 to 2^32 - 1. */
export function rngInt(r: Rng): number {
  r.s = (r.s + 0x6d2b79f5) >>> 0;
  let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** The next number from 0 (included) to 1 (not included). */
export function rngFloat(r: Rng): number {
  return rngInt(r) / 4294967296;
}

/** A whole number from lo to hi, both included. */
export function rngRange(r: Rng, lo: number, hi: number): number {
  return lo + Math.floor(rngFloat(r) * (hi - lo + 1));
}

/** Mixes three whole numbers into one of 32 bits. The same everywhere. */
export function hash3(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** A fixed value from -1 to 1 for a point of a lattice. */
export function latticeValue(ix: number, iy: number, seed: number): number {
  return hash3(ix, iy, seed) / 2147483648 - 1;
}

/** Smooth noise along a line, -1 to 1. `x` is in lattice steps. */
export function noise1(x: number, seed: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const s = f * f * (3 - 2 * f);
  const a = latticeValue(i, 0, seed);
  const b = latticeValue(i + 1, 0, seed);
  return a + (b - a) * s;
}

/** Smooth noise over a plane, -1 to 1. `x` and `y` are in lattice steps. */
export function noise2(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = latticeValue(ix, iy, seed);
  const b = latticeValue(ix + 1, iy, seed);
  const c = latticeValue(ix, iy + 1, seed);
  const d = latticeValue(ix + 1, iy + 1, seed);
  const top = a + (b - a) * sx;
  const bot = c + (d - c) * sx;
  return top + (bot - top) * sy;
}

/** Running hash of two 32-bit lanes, for comparing states between browsers. */
export interface Hasher {
  a: number;
  b: number;
}

export function makeHasher(): Hasher {
  return { a: 0x811c9dc5, b: 0x01000193 };
}

export function hashInt(h: Hasher, v: number): void {
  h.a = Math.imul(h.a ^ v, 0x01000193);
  h.a = (h.a << 13) | (h.a >>> 19);
  h.b = Math.imul(h.b + v, 0x85ebca6b) ^ (h.b >>> 15);
}

/** Hashes the exact bits of the first `count` numbers of a typed array. */
export function hashArray(h: Hasher, arr: ArrayBufferView, byteCount: number): void {
  const whole = byteCount >> 2;
  const words = new Uint32Array(arr.buffer, arr.byteOffset, whole);
  let a = h.a;
  let b = h.b;
  for (let i = 0; i < whole; i++) {
    const v = words[i]!;
    a = Math.imul(a ^ v, 0x01000193);
    a = (a << 13) | (a >>> 19);
    b = Math.imul(b + v, 0x85ebca6b) ^ (b >>> 15);
  }
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset + whole * 4, byteCount - whole * 4);
  for (let i = 0; i < bytes.length; i++) {
    const v = bytes[i]!;
    a = Math.imul(a ^ v, 0x01000193);
    b = Math.imul(b + v, 0x85ebca6b) ^ (b >>> 15);
  }
  h.a = a;
  h.b = b;
  hashInt(h, byteCount);
}

export function hashHex(h: Hasher): string {
  const hex = (v: number): string => (v >>> 0).toString(16).padStart(8, '0');
  return hex(h.a) + hex(h.b);
}
