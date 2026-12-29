// The pictures of everything that rolls: three sizes of wheel, the rollers of a track and the small wheels
// between them. One sheet for each step of the tread and level of detail, made when it is first needed.
// The radii come from the table of parts, so a wheel looks as large as it is.

import { PARTS } from '../sim/constants';
import type { PartId } from '../sim/types';
import { OUTLINE, RIM_BRIGHT } from './palette';
import { TAU, context, disc, hash01, line, makeCanvas, rgba, ring } from './util';
import type { Ctx } from './util';

export const W_SMALL = 0;
export const W_BIG = 1;
export const W_GIANT = 2;
/** The roller under a joint that has a track. */
export const W_TRACK = 3;
/** The small wheels along the beam between two rollers. */
export const W_ROAD = 4;
const KINDS = 5;

const KIND: Partial<Record<PartId, number>> = { wheel: W_SMALL, bigwheel: W_BIG, giantwheel: W_GIANT, track: W_TRACK };
/** By row of PARTS: what kind of wheel it is, or -1. */
export const WHEEL_KIND: Int8Array = Int8Array.from(PARTS, (p) => KIND[p.id] ?? -1);
const radius = (id: PartId): number => PARTS.find((p) => p.id === id)!.r;

/** Radius of a track with its belt, of the line the belt runs along, and of the roller in it. */
export const TRACK_R = radius('track');
export const BELT_R = TRACK_R - 1.9;
export const ROLLER_R = TRACK_R - 3.6;
export const ROAD_R = TRACK_R - 5.6;
/** Radius of each kind. */
export const WHEEL_SIZE: readonly number[] = [radius('wheel'), radius('bigwheel'), radius('giantwheel'), ROLLER_R, ROAD_R];

/** Steps of the tread that look different. */
export const TREADS = 4;

export class WheelSheet {
  private readonly canvas: HTMLCanvasElement;
  private readonly q: number;
  private readonly at: number[] = [];

  /** `plain`: see `RigSheet`. */
  constructor(q: number, step: number, plain = false) {
    this.q = q;
    let x = 0;
    for (let k = 0; k < KINDS; k++) {
      this.at.push(x);
      x += 2 * this.half(k) + 1;
    }
    const high = 2 * Math.max(...WHEEL_SIZE) + 3;
    this.canvas = makeCanvas(x * q, high * q);
    const g = context(this.canvas, { willReadFrequently: plain });
    for (let k = 0; k < KINDS; k++) {
      const h = this.half(k);
      g.save();
      g.setTransform(q, 0, 0, q, (this.at[k]! + h) * q, h * q);
      paint(g, k, WHEEL_SIZE[k]!, step);
      g.restore();
    }
  }

  private half(kind: number): number {
    return WHEEL_SIZE[kind]! + 1.5;
  }

  /** A wheel around the canvas's origin, in units. */
  put(g: Ctx, kind: number): void {
    const h = this.half(kind);
    const q = this.q;
    g.drawImage(this.canvas, this.at[kind]! * q, 0, 2 * h * q, 2 * h * q, -h, -h, 2 * h, 2 * h);
  }
}

const TYRE = '#0c101c';
const LUG = '#28324e';
const RUST = '#b5552b';

/** Blocks of tread around a tyre: `n` of them, `deep` units high, each `wide` (0 to 1) of its share; `lean` slants them. */
function blocks(g: Ctx, r: number, n: number, deep: number, wide: number, color: string, lean = 0): void {
  const half = (Math.PI / n) * wide;
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const inner = r - deep;
    g.moveTo(Math.cos(a - half * 1.15 - lean) * inner, Math.sin(a - half * 1.15 - lean) * inner);
    g.lineTo(Math.cos(a - half + lean) * r, Math.sin(a - half + lean) * r);
    g.lineTo(Math.cos(a + half + lean) * r, Math.sin(a + half + lean) * r);
    g.lineTo(Math.cos(a + half * 1.15 - lean) * inner, Math.sin(a + half * 1.15 - lean) * inner);
    g.closePath();
  }
  g.fill();
}

/** A ring with nothing in its middle. */
function band(g: Ctx, outer: number, inner: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  g.arc(0, 0, outer, 0, TAU);
  g.arc(0, 0, inner, 0, TAU, true);
  g.fill();
}

function paint(g: Ctx, kind: number, r: number, step: number): void {
  if (kind === W_SMALL) small(g, r, step);
  else if (kind === W_BIG) big(g, r, step);
  else if (kind === W_GIANT) giant(g, r, step);
  else if (kind === W_TRACK) roller(g, r);
  else road(g, r);
}

function small(g: Ctx, r: number, step: number): void {
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, r + (step > 0 ? 0.1 : 0.7));
  if (step === 0) {
    g.fillStyle = TYRE;
    disc(g, 0, 0, r);
    g.strokeStyle = LUG;
    g.lineWidth = 1.2;
    g.setLineDash([1.15, 0.944]);
    ring(g, 0, 0, r - 0.6);
    g.setLineDash([]);
  } else {
    // Fewer and deeper blocks with every step.
    const n = 18 - step * 3;
    blocks(g, r + 0.8, n, 1.9, 0.72, OUTLINE);
    blocks(g, r + 0.3, n, 1.1 + step * 0.35, 0.56, '#33405f');
    g.fillStyle = TYRE;
    disc(g, 0, 0, r - 1.1 - step * 0.2);
  }
  g.fillStyle = '#182036';
  disc(g, 0, 0, r * 0.66);
  g.strokeStyle = '#5a6e94';
  g.lineWidth = 0.8;
  ring(g, 0, 0, r * 0.66);
  g.strokeStyle = '#465980';
  g.lineWidth = 1;
  for (let i = 0; i < 5; i++) line(g, Math.cos(i * 1.2566) * 1.6, Math.sin(i * 1.2566) * 1.6, Math.cos(i * 1.2566) * 5, Math.sin(i * 1.2566) * 5);
  g.fillStyle = '#2c3a58';
  disc(g, 0, 0, 2.1);
  g.fillStyle = '#a5bad8';
  for (let i = 0; i < 5; i++) disc(g, Math.cos(0.6 + i * 1.2566) * 1.45, Math.sin(0.6 + i * 1.2566) * 1.45, 0.26);
}

/** Deep blocks of tread around a closed, riveted hub. */
function big(g: Ctx, r: number, step: number): void {
  // (Not more blocks than this: at full speed smaller ones would seem to turn backwards.)
  const n = 14 - step;
  const deep = 2.4 + step * 0.45;
  blocks(g, r + 0.9, n, deep + 1, 0.8, OUTLINE);
  blocks(g, r + 0.3, n, deep + 0.6, 0.6, '#2f3a58');
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, r - deep + 0.6);
  g.fillStyle = '#10162a';
  disc(g, 0, 0, r - deep);
  // The wall of the tyre, with a worn pale line.
  g.strokeStyle = 'rgba(92,110,146,.5)';
  g.lineWidth = 0.45;
  ring(g, 0, 0, r * 0.72);
  const h = r * 0.6;
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, h + 0.6);
  g.fillStyle = '#2b3856';
  disc(g, 0, 0, h);
  g.strokeStyle = '#6b80a8';
  g.lineWidth = 0.8;
  ring(g, 0, 0, h - 0.4);
  // One painted field shows from afar that the wheel turns.
  g.fillStyle = RUST;
  g.beginPath();
  g.arc(0, 0, h - 0.9, -0.42, 0.42);
  g.arc(0, 0, h * 0.42, 0.42, -0.42, true);
  g.fill();
  g.fillStyle = '#0c1224';
  for (let i = 1; i < 6; i++) disc(g, Math.cos(i * 1.0472) * h * 0.6, Math.sin(i * 1.0472) * h * 0.6, 1.15);
  g.fillStyle = '#a5bad8';
  for (let i = 0; i < 12; i++) disc(g, Math.cos(i * 0.5236 + 0.26) * (h - 1.5), Math.sin(i * 0.5236 + 0.26) * (h - 1.5), 0.42);
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, 3.5);
  g.fillStyle = '#3d4d72';
  disc(g, 0, 0, 2.9);
}

/** Open between its spokes, so the rig behind it can still be seen; chevrons for tread, and old mud on it. */
function giant(g: Ctx, r: number, step: number): void {
  const n = 17 - step;
  const deep = 3 + step * 0.55;
  const inner = r * 0.67;
  blocks(g, r + 0.9, n, deep + 1.1, 0.84, OUTLINE, 0.035);
  blocks(g, r + 0.3, n, deep + 0.4, 0.52, '#313d5c', 0.045);
  band(g, r - deep + 0.7, inner - 0.7, OUTLINE);
  band(g, r - deep, inner, '#11182b');
  // Chevrons reach from the tread down the wall of the tyre.
  g.strokeStyle = '#323e5e';
  g.lineWidth = 1.1 + step * 0.2;
  g.lineJoin = 'miter';
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const w = (Math.PI / n) * 0.7;
    const o = r - deep + 0.4;
    g.moveTo(Math.cos(a - w) * o, Math.sin(a - w) * o);
    g.lineTo(Math.cos(a + w * 0.7) * (o - 2.1), Math.sin(a + w * 0.7) * (o - 2.1));
    g.lineTo(Math.cos(a - w) * (inner + 0.9), Math.sin(a - w) * (inner + 0.9));
  }
  g.stroke();
  // Mud: in patches, not all round.
  for (let i = 0; i < 26; i++) {
    const a = hash01(i, 61) * TAU;
    if (Math.sin(a * 2 + 0.6) < -0.25) continue;
    g.fillStyle = i % 3 ? 'rgba(74,54,44,.62)' : 'rgba(104,78,58,.5)';
    disc(g, Math.cos(a) * (r - 1 - hash01(i, 62) * 5), Math.sin(a) * (r - 1 - hash01(i, 62) * 5), 0.5 + hash01(i, 63) * 1.1);
  }
  // Rim, spokes in pairs, hub.
  for (const [w, c] of [[2.6, OUTLINE], [1.5, '#5f7399']] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    ring(g, 0, 0, inner - 0.7);
    g.lineWidth = w * 0.86;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i * 1.0472;
      for (const s of [-0.13, 0.13]) {
        g.moveTo(Math.cos(a + s * 2.6) * 3.6, Math.sin(a + s * 2.6) * 3.6);
        g.lineTo(Math.cos(a + s) * (inner - 1), Math.sin(a + s) * (inner - 1));
      }
    }
    g.stroke();
  }
  g.strokeStyle = RUST;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(0, 0, inner - 0.7, -0.4, 0.4);
  g.stroke();
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, 5.4);
  g.fillStyle = '#2b3856';
  disc(g, 0, 0, 4.7);
  g.strokeStyle = '#6b80a8';
  g.lineWidth = 0.6;
  ring(g, 0, 0, 4.3);
  g.fillStyle = '#a5bad8';
  for (let i = 0; i < 6; i++) disc(g, Math.cos(i * 1.0472 + 0.52) * 3.5, Math.sin(i * 1.0472 + 0.52) * 3.5, 0.45);
}

/** The toothed roller that a belt runs on. */
function roller(g: Ctx, r: number): void {
  blocks(g, r + 1.3, 11, 1.6, 0.5, OUTLINE);
  blocks(g, r + 0.8, 11, 1.2, 0.34, '#52658b');
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, r + 0.2);
  g.fillStyle = '#26324f';
  disc(g, 0, 0, r - 0.4);
  g.strokeStyle = '#5f7399';
  g.lineWidth = 0.7;
  ring(g, 0, 0, r - 0.8);
  g.fillStyle = '#0a0f1e';
  for (let i = 1; i < 5; i++) disc(g, Math.cos(i * 1.2566) * r * 0.56, Math.sin(i * 1.2566) * r * 0.56, r * 0.18);
  g.fillStyle = RUST;
  disc(g, r * 0.56, 0, r * 0.18);
}

function road(g: Ctx, r: number): void {
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, r + 0.5);
  g.fillStyle = '#121a30';
  disc(g, 0, 0, r);
  g.fillStyle = '#33415f';
  disc(g, 0, 0, r * 0.62);
  g.strokeStyle = '#5f7399';
  g.lineWidth = 0.45;
  ring(g, 0, 0, r * 0.62);
  g.fillStyle = '#0a0f1e';
  disc(g, r * 0.32, 0, r * 0.17);
  disc(g, -r * 0.32, 0, r * 0.17);
}

/** Box of the light on a wheel of radius r: it lies on the side of the moon and does not turn. */
export const lightBox = (r: number): readonly [number, number, number, number] => [-r * 0.76, -r - 0.8, r * 1.76 + 0.8, r + 1.8];
/** Angle of the moon. */
const LA = Math.atan2(-0.91, 0.42);
export function wheelLight(g: Ctx, kind: number, r: number): void {
  const arc = (at: number, wide: number, a: number, w: number): void => {
    g.strokeStyle = rgba(RIM_BRIGHT, a);
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, at, LA - wide, LA + wide);
    g.stroke();
  };
  if (kind === W_SMALL) { arc(r - 0.4, 1.15, 0.95, 0.75); arc(r - 2.7, 0.8, 0.5, 0.4); }
  else if (kind === W_BIG) { arc(r - 0.3, 1.1, 0.9, 0.85); arc(r * 0.6 - 0.2, 0.9, 0.7, 0.6); }
  else { arc(r - 0.3, 1.05, 0.9, 0.95); arc(r * 0.67 - 0.5, 0.95, 0.75, 0.65); }
}
