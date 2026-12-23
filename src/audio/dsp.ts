// The workshop for sounds: small functions that add ringing, noise, cracks and creaks to a list of samples.
// Pure arithmetic without a page, so it also runs in a worker and in the tests. Everything adds to `out`,
// starting `at` seconds in; what lies past the end is cut off.

/** Samples per second of everything made here. Nothing in a scrapyard needs more. */
export const RATE = 32000;
const TAU = Math.PI * 2;

export type Rnd = () => number;
/** A small random generator, so that a sound comes out the same every time it is made. */
export function rndFrom(seed: number): Rnd {
  let a = seed >>> 0;
  return (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const between = (rnd: Rnd, a: number, b: number): number => a + (b - a) * rnd();

export const silence = (seconds: number): Float32Array => new Float32Array(Math.round(seconds * RATE));
export const lengthOf = (x: Float32Array): number => x.length / RATE;

/** A value that changes over a sound: a number, or a function of the seconds since its start. */
export type Curve = number | ((t: number) => number);
const at0 = (c: Curve, t: number): number => (typeof c === 'number' ? c : c(t));
/** From a to b, most of the way in `tau` seconds. */
export const glide = (a: number, b: number, tau: number) => (t: number): number => b + (a - b) * Math.exp(-t / tau);
/** Up in `rise` seconds, then dying away. */
export const hit = (tau: number, rise = 0.001) => (t: number): number => (t < rise ? t / rise : Math.exp(-(t - rise) / tau));
/** Swells up to its middle and goes again. */
export const swell = (seconds: number, power = 1) => (t: number): number => (t <= 0 || t >= seconds ? 0 : Math.sin((Math.PI * t) / seconds) ** power);

/** The last hundredth of a second of every layer fades, so that none ends with a click. */
const fadeOut = (left: number): number => (left < 320 ? left / 320 : 1);

export type Pass = 'low' | 'band' | 'high';
/** Filters a list in place. The cutoff may move; `q` above about 1 rings. */
export function filter(x: Float32Array, pass: Pass, cutoff: Curve, q = 0.7): Float32Array {
  let s1 = 0, s2 = 0, g = 0, a1 = 0, a2 = 0;
  const k = 1 / q;
  for (let i = 0; i < x.length; i++) {
    if ((i & 15) === 0) {
      const f = Math.min(RATE * 0.46, Math.max(15, at0(cutoff, i / RATE)));
      g = Math.tan((Math.PI * f) / RATE);
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
    }
    const v3 = x[i]! - s2;
    const v1 = a1 * s1 + a2 * v3;
    const v2 = s2 + a2 * s1 + g * a2 * v3;
    s1 = 2 * v1 - s1;
    s2 = 2 * v2 - s2;
    x[i] = pass === 'low' ? v2 : pass === 'band' ? v1 * k : x[i]! - k * v1 - v2;
  }
  return x;
}

export interface NoiseShape { at?: number; seconds: number; gain: number; env: Curve; pass?: Pass; cutoff?: Curve; q?: number }
/** A breath, burst or roar of filtered noise. */
export function noise(out: Float32Array, rnd: Rnd, o: NoiseShape): void {
  const start = Math.round((o.at ?? 0) * RATE);
  const x = silence(Math.min(o.seconds, Math.max(0, (out.length - start) / RATE)));
  for (let i = 0; i < x.length; i++) x[i] = rnd() * 2 - 1;
  if (o.pass) filter(x, o.pass, o.cutoff ?? 1000, o.q);
  for (let i = 0; i < x.length; i++) out[start + i] = out[start + i]! + x[i]! * o.gain * at0(o.env, i / RATE) * fadeOut(x.length - i);
}

/** A tone whose pitch and strength move. `bend` above 0 adds overtones, up to nearly a square wave. */
export function tone(out: Float32Array, o: { at?: number; seconds: number; hz: Curve; gain: number; env: Curve; bend?: number }): void {
  const start = Math.round((o.at ?? 0) * RATE);
  const n = Math.min(out.length - start, Math.round(o.seconds * RATE));
  const bend = o.bend ?? 0;
  let p = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    p += at0(o.hz, t) / RATE;
    let s = Math.sin(TAU * p);
    if (bend > 0) s = Math.tanh(s * (1 + bend * 4)) / (1 + bend * 0.3);
    out[start + i] = out[start + i]! + s * o.gain * at0(o.env, t) * fadeOut(n - i);
  }
}

/** One frequency shakes another: electric, glassy, wrong. */
export function shaken(out: Float32Array, o: { at?: number; seconds: number; hz: Curve; ratio: number; depth: Curve; gain: number; env: Curve }): void {
  const start = Math.round((o.at ?? 0) * RATE);
  const n = Math.min(out.length - start, Math.round(o.seconds * RATE));
  let p = 0, m = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const hz = at0(o.hz, t);
    p += hz / RATE;
    m += (hz * o.ratio) / RATE;
    out[start + i] = out[start + i]! + Math.sin(TAU * p + at0(o.depth, t) * Math.sin(TAU * m)) * o.gain * at0(o.env, t) * fadeOut(n - i);
  }
}

/** One dying sine: the building block of everything that is struck. */
export function ping(out: Float32Array, at: number, hz: number, tau: number, gain: number): void {
  if (hz >= RATE * 0.48) return;
  const start = Math.max(0, Math.round(at * RATE));
  const n = Math.min(out.length - start, Math.round(tau * 7 * RATE));
  const r = Math.exp(-1 / (tau * RATE));
  const c = 2 * r * Math.cos((TAU * hz) / RATE);
  let y1 = 0;
  let y2 = -(gain * Math.sin((TAU * hz) / RATE)) / (r * r);
  for (let i = 0; i < n; i++) {
    const y = c * y1 - r * r * y2;
    out[start + i] = out[start + i]! + y;
    y2 = y1;
    y1 = y;
  }
}

/** Overtones of a free bar, a sheet and a block of wood: what tells the ear which material was struck. */
export const BAR = [1, 2.756, 5.404, 8.933, 13.34];
export const SHEET = [1, 1.51, 2.08, 2.92, 3.61, 4.43, 5.77];
export const WOOD = [1, 2.1, 3.35, 4.9];
/** Strikes something that rings: the higher overtones die sooner. `spread` puts every blow a little out of tune. */
export function strike(out: Float32Array, rnd: Rnd, at: number, hz: number, over: readonly number[], tau: number, gain: number, spread = 0.03): void {
  for (let i = 0; i < over.length; i++) {
    const f = hz * over[i]! * (1 + (rnd() - 0.5) * 2 * spread);
    ping(out, at, f, tau / (1 + i * 0.55), (gain / (1 + i * 0.45)) * between(rnd, 0.7, 1));
  }
}

/** Many small knocks spread over a while: splinters, gravel, rattling scrap. `when` sets where they crowd: 1 even, above 1 early. */
export function grains(out: Float32Array, rnd: Rnd, o: { at?: number; seconds: number; count: number; low: number; high: number; tau: number; gain: number; when?: number }): void {
  for (let i = 0; i < o.count; i++) {
    const p = rnd() ** (o.when ?? 1);
    const hz = o.low * (o.high / o.low) ** rnd();
    ping(out, (o.at ?? 0) + p * o.seconds, hz, o.tau * between(rnd, 0.5, 1.5), o.gain * (1 - 0.7 * p) * (0.25 + 0.75 * rnd() * rnd()));
  }
}

/**
 * Creaking, made the way it happens: two surfaces stick and slip, `rate` times a second and never evenly, and
 * every slip knocks on the body it belongs to, which rings at `body` with sharpness `q`.
 */
export function creak(out: Float32Array, rnd: Rnd, o: { at?: number; seconds: number; rate: Curve; rough: number; body: readonly number[]; q: number; gain: number; env: Curve }): void {
  const start = Math.round((o.at ?? 0) * RATE);
  const n = Math.min(out.length - start, Math.round(o.seconds * RATE));
  const slips = new Float32Array(Math.max(0, n));
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (i < next) continue;
    const t = i / RATE;
    const a = at0(o.env, t) * between(rnd, 1 - o.rough, 1);
    // A slip is a short jerk, not a single sample: softer above.
    for (let k = 0; k < 6 && i + k < n; k++) slips[i + k] = slips[i + k]! + a * (1 - k / 6);
    next = i + (RATE / Math.max(4, at0(o.rate, t))) * (1 + (rnd() - 0.5) * 2 * o.rough);
  }
  for (let b = 0; b < o.body.length; b++) {
    const x = filter(slips.slice(), 'band', o.body[b]!, o.q);
    const g = o.gain / (1 + b * 0.35);
    for (let i = 0; i < n; i++) out[start + i] = out[start + i]! + x[i]! * g;
  }
}

/** A plucked wire. `damp` 0 to 1: how quickly it goes dull. */
export function pluck(out: Float32Array, rnd: Rnd, at: number, hz: number, seconds: number, gain: number, damp: number, hold = 0.996): void {
  const start = Math.round(at * RATE);
  const n = Math.min(out.length - start, Math.round(seconds * RATE));
  const size = Math.max(2, Math.round(RATE / hz));
  const line = new Float32Array(size);
  for (let i = 0; i < size; i++) line[i] = rnd() * 2 - 1;
  let p = 0;
  for (let i = 0; i < n; i++) {
    const q = p + 1 === size ? 0 : p + 1;
    const y = line[p]!;
    line[p] = hold * (y * (1 - damp / 2) + line[q]! * (damp / 2));
    out[start + i] = out[start + i]! + y * gain * Math.min(1, (n - i) / 400);
    p = q;
  }
}

/** Overdrive: thickens low thumps with overtones, so a phone's small speaker has something to play. */
export function drive(x: Float32Array, amount: number): Float32Array {
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * amount);
  return x;
}

/** The same sound again, later, duller and softer: walls of rock around it. */
export function echo(x: Float32Array, delay: number, gain: number, cutoff: number): Float32Array {
  const late = filter(x.slice(), 'low', cutoff);
  const d = Math.round(delay * RATE);
  for (let i = x.length - 1; i >= d; i--) x[i] = x[i]! + late[i - d]! * gain;
  return x;
}

/** No click at either end, and nothing the speaker only wastes power on. */
export function finish(x: Float32Array, tail = 0.03): Float32Array {
  filter(x, 'high', 28);
  const n = Math.min(x.length, Math.round(tail * RATE));
  for (let i = 0; i < n; i++) x[x.length - 1 - i] = (x[x.length - 1 - i]! * i) / n;
  for (let i = 0; i < 16 && i < x.length; i++) x[i] = (x[i]! * i) / 16;
  return x;
}

/** Turns a stretch of sound into one that repeats without a seam: its last `cross` seconds are laid over its beginning. */
export function seamless(x: Float32Array, cross: number): Float32Array {
  const c = Math.round(cross * RATE);
  const n = x.length - c;
  const y = x.slice(0, n);
  for (let i = 0; i < c; i++) {
    const f = i / c;
    y[i] = x[i]! * Math.sqrt(f) + x[n + i]! * Math.sqrt(1 - f);
  }
  return y;
}

export function peak(x: ArrayLike<number>): number {
  let m = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]!) > m) m = Math.abs(x[i]!);
  return m;
}

/**
 * How loud a sound seems, in decibels: the loudest tenth of a second, with the deep end counted less and
 * the presence range a little more, roughly as the ear does.
 */
export function loudness(samples: ArrayLike<number>, rate = RATE): number {
  const hp = Math.exp((-TAU * 110) / rate);
  const sh = Math.exp((-TAU * 1500) / rate);
  let a = 0, b = 0, pa = 0, pb = 0, s = 0, ps = 0;
  const hop = Math.round(rate * 0.025);
  const four = [0, 0, 0, 0];
  let sum = 0, best = 0, w = 0;
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]!;
    a = hp * (a + x - pa); pa = x;
    b = hp * (b + a - pb); pb = a;
    s = sh * (s + b - ps); ps = b;
    const y = b + 0.6 * s;
    sum += y * y;
    if ((i + 1) % hop === 0 || i === samples.length - 1) {
      four[w++ & 3] = sum;
      sum = 0;
      best = Math.max(best, four[0]! + four[1]! + four[2]! + four[3]!);
    }
  }
  return best > 0 ? 10 * Math.log10(best / (hop * 4)) : -Infinity;
}
