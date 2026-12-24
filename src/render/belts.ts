// The belts of tracks. Track parts whose joints share a beam have one belt between them, however many they
// are; a single one has a small belt of its own. Where a beam between two of them is cut, the belt hangs
// loose. Works on plain lists of joints, so the battle and the build screen use the same code.

import { OUTLINE, MOON_X, MOON_Y, RIM_BRIGHT } from './palette';
import { BELT_R, W_ROAD, W_TRACK } from './wheelArt';
import type { WheelSheet } from './wheelArt';
import { TAU, rgba } from './util';
import type { Ctx } from './util';

type Numbers = ArrayLike<number>;

/**
 * Which rollers share a belt: rows of joints from one end to the other, each beam between two of them in one row
 * at most. `a`, `b`: the ends of the beams between tracks; `cut`: that beam is gone.
 */
export class Chains {
  /** The rows one after the other in `seq`; row i goes from start[i] to start[i + 1]. */
  n = 0;
  seq = new Int32Array(0);
  start = new Int32Array(1);
  /** By row: a beam at its first and at its last joint is cut (the joint at its other end, or -1). */
  loose0 = new Int32Array(0);
  loose1 = new Int32Array(0);
  private used = new Uint8Array(0);
  private done = new Uint8Array(0);

  find(joints: Numbers, nj: number, a: Numbers, b: Numbers, cut: Numbers, ne: number): void {
    const room = nj + 2 * ne;
    if (this.seq.length < room) {
      this.seq = new Int32Array(room);
      this.start = new Int32Array(room + 1);
      this.loose0 = new Int32Array(room);
      this.loose1 = new Int32Array(room);
    }
    if (this.used.length < ne) this.used = new Uint8Array(ne);
    if (this.done.length < nj) this.done = new Uint8Array(nj);
    this.used.fill(0);
    this.done.fill(0);
    this.n = 0;
    this.start[0] = 0;
    let at = 0;
    const left = (j: number): number => {
      let n = 0;
      for (let e = 0; e < ne; e++) if (cut[e] === 0 && this.used[e] === 0 && (a[e] === j || b[e] === j)) n++;
      return n;
    };
    const walk = (from: number): void => {
      const first = at;
      let j = from;
      this.seq[at++] = j;
      for (;;) {
        let e = 0;
        for (; e < ne; e++) {
          if (cut[e] !== 0 || this.used[e] !== 0 || (a[e] !== j && b[e] !== j)) continue;
          // Not back to a joint of this row: a ring of tracks becomes two belts.
          const to = a[e] === j ? b[e]! : a[e]!;
          let again = false;
          for (let i = first; i < at; i++) if (this.seq[i] === to) again = true;
          if (!again) break;
        }
        if (e >= ne) break;
        this.used[e] = 1;
        j = a[e] === j ? b[e]! : a[e]!;
        this.seq[at++] = j;
      }
      for (let i = first; i < at; i++) for (let k = 0; k < nj; k++) if (joints[k] === this.seq[i]) this.done[k] = 1;
      this.loose0[this.n] = this.gone(this.seq[first]!, a, b, cut, ne);
      this.loose1[this.n] = this.gone(this.seq[at - 1]!, a, b, cut, ne);
      this.start[++this.n] = at;
    };
    // From the ends first, then whatever is left (rings, side branches), then the lonely ones.
    for (let k = 0; k < nj; k++) if (left(joints[k]!) === 1) walk(joints[k]!);
    for (let k = 0; k < nj; k++) while (left(joints[k]!) > 0) walk(joints[k]!);
    for (let k = 0; k < nj; k++) if (this.done[k] === 0) walk(joints[k]!);
  }

  private gone(j: number, a: Numbers, b: Numbers, cut: Numbers, ne: number): number {
    for (let e = 0; e < ne; e++) if (cut[e] !== 0 && (a[e] === j || b[e] === j)) return a[e] === j ? b[e]! : a[e]!;
    return -1;
  }
}

/**
 * Length of a link of the belt in units; the true one is a little off, so that they meet without a seam. Much
 * shorter ones would seem to stand still or run backwards at full speed, with sixty pictures a second.
 */
const LINK = 5.6;
const DASH = [1, 1];
const NONE: number[] = [];
const RIM = rgba(RIM_BRIGHT, 0.85);
const FLOOR = 'rgba(8,11,22,.6)';
const PLATE = '#40507a';
const PLATE_WIDE = '#56688f';
const MARK = '#8d6a58';

function side(g: Ctx, x: Numbers, y: Numbers, seq: Numbers, from: number, to: number, r: number): void {
  // Along the row on the side that lies to the left of the way; clockwise on the screen as a whole.
  const d = from < to ? 1 : -1;
  let px = 0, py = 0;
  for (let i = from; i !== to; i += d) {
    const j = seq[i]!, k = seq[i + d]!;
    const dx = x[k]! - x[j]!, dy = y[k]! - y[j]!;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = dy / len, ny = -dx / len;
    if (i === from) {
      // Round the first roller, from the side it came back on.
      const a = Math.atan2(ny, nx);
      g.arc(x[j]!, y[j]!, r, a - Math.PI, a);
    } else if (px * ny - py * nx > 0) g.arc(x[j]!, y[j]!, r, Math.atan2(py, px), Math.atan2(ny, nx));
    else {
      const f = r / Math.max(0.35, 1 + px * nx + py * ny);
      g.lineTo(x[j]! + (px + nx) * f, y[j]! + (py + ny) * f);
    }
    if (i + d === to) g.lineTo(x[k]! + nx * r, y[k]! + ny * r);
    px = nx; py = ny;
  }
}

/** The line a whole belt runs along, `r` around the joints of a row; returns its length. */
function around(g: Ctx, x: Numbers, y: Numbers, seq: Numbers, s0: number, s1: number, r: number): number {
  g.beginPath();
  if (s1 - s0 < 2) {
    g.arc(x[seq[s0]!]!, y[seq[s0]!]!, r, 0, TAU);
    return TAU * r;
  }
  side(g, x, y, seq, s0, s1 - 1, r);
  side(g, x, y, seq, s1 - 1, s0, r);
  g.closePath();
  let len = TAU * r;
  for (let i = s0; i + 1 < s1; i++) {
    const dx = x[seq[i + 1]!]! - x[seq[i]!]!, dy = y[seq[i + 1]!]! - y[seq[i]!]!;
    len += 2 * Math.sqrt(dx * dx + dy * dy);
  }
  return len;
}

/** Strokes the path that is set as a belt: teeth, body, plates. `run`: how far it has moved, clockwise. */
function strap(g: Ctx, len: number, run: number, step: number, px: number, wide: boolean): void {
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  if (wide) {
    g.strokeStyle = OUTLINE;
    g.lineWidth = Math.max(4.4, 3.4 * px);
    g.stroke();
    g.strokeStyle = PLATE_WIDE;
    g.lineWidth = Math.max(1.8, 1.3 * px);
    g.stroke();
    return;
  }
  // Coarser tread: longer links with higher teeth.
  const link = len / (4 * Math.max(1, Math.round(len / (LINK + step * 0.8) / 4)));
  g.lineDashOffset = -run;
  DASH[0] = link * 0.42; DASH[1] = link * 0.58;
  g.setLineDash(DASH);
  g.strokeStyle = OUTLINE;
  g.lineWidth = 5.2 + step * 0.5;
  g.stroke();
  g.strokeStyle = '#2a3552';
  g.lineWidth = 4 + step * 0.5;
  DASH[0] = link * 0.26; DASH[1] = link * 0.74;
  g.setLineDash(DASH);
  g.lineDashOffset = -run - link * 0.08;
  g.stroke();
  g.setLineDash(NONE);
  g.strokeStyle = OUTLINE;
  g.lineWidth = 3;
  g.stroke();
  DASH[0] = link * 0.72; DASH[1] = link * 0.28;
  g.setLineDash(DASH);
  g.lineDashOffset = -run;
  g.strokeStyle = PLATE;
  g.lineWidth = 1.8;
  g.stroke();
  // Every fourth link is a newer one: the eye follows it.
  DASH[0] = link * 0.72; DASH[1] = link * 3.28;
  g.setLineDash(DASH);
  g.strokeStyle = MARK;
  g.stroke();
  g.setLineDash(NONE);
}

const LA = Math.atan2(MOON_Y, MOON_X);
function moonlight(g: Ctx, x: Numbers, y: Numbers, seq: Numbers, s0: number, s1: number, r: number, px: number): void {
  g.strokeStyle = RIM;
  g.lineWidth = Math.max(0.6, 0.8 * px);
  g.beginPath();
  if (s1 - s0 < 2) {
    const cx = x[seq[s0]!]!, cy = y[seq[s0]!]!;
    g.moveTo(cx + Math.cos(LA - 1) * r, cy + Math.sin(LA - 1) * r);
    g.arc(cx, cy, r, LA - 1, LA + 1);
  }
  for (let i = s0; i + 1 < s1; i++) {
    const ax = x[seq[i]!]!, ay = y[seq[i]!]!, bx = x[seq[i + 1]!]!, by = y[seq[i + 1]!]!;
    const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) || 1;
    let nx = (by - ay) / len, ny = (ax - bx) / len;
    if (nx * MOON_X + ny * MOON_Y < 0) { nx = -nx; ny = -ny; }
    g.moveTo(ax + nx * r, ay + ny * r);
    g.lineTo(bx + nx * r, by + ny * r);
    // The end that looks toward the moon.
    const a = Math.atan2(ny, nx);
    if (i + 2 === s1 && (bx - ax) * MOON_X + (by - ay) * MOON_Y > 0) g.arc(bx, by, r, a, a + (ny * (bx - ax) - nx * (by - ay) < 0 ? 0.9 : -0.9), ny * (bx - ax) - nx * (by - ay) >= 0);
    if (i === s0 && (ax - bx) * MOON_X + (ay - by) * MOON_Y > 0) { g.moveTo(ax + nx * r, ay + ny * r); g.arc(ax, ay, r, a, a + (ny * (ax - bx) - nx * (ay - by) < 0 ? 0.9 : -0.9), ny * (ax - bx) - nx * (ay - by) >= 0); }
  }
  g.stroke();
}

/** A belt that has come open over a roller at (x, y): over its top, down on the side `dir`, and along the ground. */
function open(g: Ctx, x: number, y: number, r: number, dir: number, swing: number): number {
  g.beginPath();
  // From the ground on the other side, round the roller, and off it.
  const a = Math.PI / 2 + dir * 0.5;
  g.arc(x, y, r, a, dir > 0 ? TAU - 0.35 : Math.PI + 0.35 - TAU, dir < 0);
  const ex = x + dir * r * 0.94, ey = y - r * 0.34;
  g.quadraticCurveTo(ex + dir * (3.5 + swing), ey + r * 0.75, ex + dir * (3 + swing * 1.6), y + r * 0.9);
  g.quadraticCurveTo(ex + dir * (4 + swing), y + r + 0.6, ex + dir * (15 + swing), y + r + 0.4);
  return r * 4.6 + r * 1.3 + 14;
}
/** A short end of belt hanging from a roller that still has its belt on the other side. */
function tail(g: Ctx, x: number, y: number, r: number, dir: number, swing: number): number {
  g.beginPath();
  g.moveTo(x + dir * r * 0.75, y - r * 0.66);
  g.quadraticCurveTo(x + dir * (r + 5 + swing), y - r * 0.3, x + dir * (r + 3.5 + swing * 1.5), y + r * 0.95);
  return r * 2;
}

/** How a belt is drawn: `k` CSS pixels per unit, `run` how far it has moved to the right over the ground, `turn` of its rollers. */
export interface BeltLook { k: number; run: number; step: number; swing: number; big: number }

/**
 * One belt with its rollers, under the beams. The canvas is in world units; K, left and top put pictures in their place.
 */
export function drawBelt(
  g: Ctx, K: number, left: number, top: number, wheels: WheelSheet, x: Numbers, y: Numbers, c: Chains, row: number, look: BeltLook,
): void {
  const { seq } = c;
  const s0 = c.start[row]!, s1 = c.start[row + 1]!;
  const { run, step, big } = look;
  const px = 1 / look.k;
  const wide = look.k < 0.8;
  const r = BELT_R * big;
  const single = s1 - s0 < 2;
  const lost0 = c.loose0[row]!, lost1 = c.loose1[row]!;
  const slack = single && lost0 >= 0;
  g.setTransform(K, 0, 0, K, -left * K, -top * K);
  if (slack) {
    // Only the rollers and what is left of the belt.
    const j = seq[s0]!;
    const dir = x[lost0]! < x[j]! ? -1 : 1;
    strap(g, open(g, x[j]!, y[j]!, r, dir, look.swing * dir), 0, step, px, wide);
  } else {
    const len = around(g, x, y, seq, s0, s1, r);
    g.fillStyle = FLOOR;
    g.fill();
    strap(g, len, run, step, px, wide);
    moonlight(g, x, y, seq, s0, s1, r + 1.5, px);
    if (!wide && !single && lost0 >= 0) { const j = seq[s0]!, dir = x[lost0]! < x[j]! ? -1 : 1; strap(g, tail(g, x[j]!, y[j]!, r, dir, look.swing * dir), 0, step, px, wide); }
    if (!wide && !single && lost1 >= 0) { const j = seq[s1 - 1]!, dir = x[lost1]! < x[j]! ? -1 : 1; strap(g, tail(g, x[j]!, y[j]!, r, dir, look.swing * dir), 0, step, px, wide); }
  }
  // Rollers, and small wheels along the beams between them.
  const S = K * big;
  const co = Math.cos(run / r) * S, si = Math.sin(run / r) * S;
  for (let i = s0; i < s1; i++) {
    const ax = x[seq[i]!]!, ay = y[seq[i]!]!;
    g.setTransform(co, si, -si, co, (ax - left) * K, (ay - top) * K);
    wheels.put(g, W_TRACK);
    if (i + 1 >= s1 || wide) continue;
    const bx = x[seq[i + 1]!]!, by = y[seq[i + 1]!]!;
    const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
    const n = Math.floor((len - 13) / 12.5);
    for (let m = 1; m <= n; m++) {
      const f = m / (n + 1);
      g.setTransform(co, si, -si, co, (ax + (bx - ax) * f - left) * K, (ay + (by - ay) * f - top) * K);
      wheels.put(g, W_ROAD);
    }
  }
}
