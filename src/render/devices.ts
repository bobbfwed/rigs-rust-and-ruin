// What sits on the cradle: the device a rig gets level with (gyro, side jets or push-off legs) and the exhausts
// of a tuned engine. Places are in units around the middle of the cradle, x to the right and y down.

import type { World } from '../sim/physics';
import { solidAt } from '../sim/terrain';
import { MOON_X, MOON_Y, OUTLINE, RIM_BRIGHT } from './palette';
import { TAU, disc, line, rgba, ring, roundRect } from './util';
import type { Ctx } from './util';

/** Middle of the gyro, and the size of its ring. */
export const GYRO_X = 14.6;
export const GYRO_Y = -14;
/** Mouth of the right side jet; the left one lies opposite. They blow down and a little outward. */
export const JET_X = 24.4;
export const JET_Y = 17;
/** Where the legs are fixed: under the cradle, this far to each side. */
export const HIP_X = 13;
export const HIP_Y = 21.5;
/** Mouths of the exhausts, the first step first. */
export const PIPE_X: readonly number[] = [-17.6, -12.6, -7.6];
export const PIPE_Y = -31;

/** Pictures by device, drawn once into the sheet: their boxes (left, top, width, height) and how. */
export const BOX_GYRO = [-6, -6, 12, 12] as const;
export const BOX_RING = [-5, -5, 10, 10] as const;
export const BOX_JET = [-4.5, -8, 9, 16] as const;
export const BOX_LEG = [-10, -2.6, 13, 7] as const;
export const BOX_FOOT = [-6, -4, 12, 6] as const;
export const BOX_PIPE = [-2.8, -2.4, 5.6, 14] as const;

const DARK = '#1d2740';
const MID = '#33415f';
const LIT = '#5f7399';
const RUST = '#b5552b';

export function paintGyro(g: Ctx): void {
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, 5.7);
  g.strokeStyle = LIT;
  g.lineWidth = 1.1;
  ring(g, 0, 0, 4.7);
  g.fillStyle = '#0d1424';
  disc(g, 0, 0, 4.1);
  g.strokeStyle = rgba(RIM_BRIGHT, 0.9);
  g.lineWidth = 0.55;
  const a = Math.atan2(MOON_Y, MOON_X);
  g.beginPath();
  g.arc(0, 0, 5, a - 1.1, a + 1.1);
  g.stroke();
  g.fillStyle = DARK;
  g.fillRect(-1, -5.5, 2, 1.6);
  g.fillRect(-1, 3.9, 2, 1.6);
}
/** The ring inside, seen flat; it is squeezed as it spins. */
export function paintRing(g: Ctx): void {
  g.strokeStyle = '#93a7c4';
  g.lineWidth = 1;
  ring(g, 0, 0, 3.3);
  g.fillStyle = '#c08a5a';
  disc(g, 0, 0, 1);
}

/** One side jet, its mouth downward; the canvas's origin is at its mouth. */
export function paintJet(g: Ctx): void {
  g.fillStyle = OUTLINE;
  roundRect(g, -3, -7.6, 6, 6.2, 1.2);
  g.fill();
  g.beginPath();
  g.moveTo(-2, -3);
  g.lineTo(-4, 0.9);
  g.lineTo(4, 0.9);
  g.lineTo(2, -3);
  g.fill();
  g.fillStyle = MID;
  roundRect(g, -2.5, -7.1, 5, 5, 0.9);
  g.fill();
  g.fillStyle = 'rgba(4,6,14,.4)';
  g.fillRect(0.4, -7, 2, 4.8);
  g.fillStyle = LIT;
  g.beginPath();
  g.moveTo(-1.6, -2.4);
  g.lineTo(-3.3, 0.2);
  g.lineTo(3.3, 0.2);
  g.lineTo(1.6, -2.4);
  g.fill();
  g.fillStyle = RUST;
  g.fillRect(-3.3, -0.3, 6.6, 0.8);
  g.fillStyle = rgba(RIM_BRIGHT, 0.9);
  g.fillRect(-2.2, -7.1, 4.4, 0.6);
}

/** A leg folded away under the cradle; the origin is its hip, it lies toward the middle (-x). */
export function paintLeg(g: Ctx): void {
  for (const [w, c] of [[3.4, OUTLINE], [2.2, MID]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(-8, 0.9);
    g.lineTo(-1.4, 2.6);
    g.stroke();
  }
  g.strokeStyle = '#a5bad8';
  g.lineWidth = 0.7;
  line(g, -7.4, 1.1, -2, 2.5);
  g.fillStyle = OUTLINE;
  disc(g, 0, 0, 2);
  g.fillStyle = RUST;
  disc(g, 0, 0, 1.2);
}
/** The foot at the end of a leg that is out; the origin is its sole. */
export function paintFoot(g: Ctx): void {
  g.fillStyle = OUTLINE;
  roundRect(g, -5.4, -2.6, 10.8, 3.4, 1);
  g.fill();
  g.fillStyle = MID;
  roundRect(g, -4.8, -2.1, 9.6, 2.4, 0.6);
  g.fill();
  g.fillStyle = RUST;
  g.fillRect(-4.8, -0.4, 9.6, 0.7);
  g.fillStyle = rgba(RIM_BRIGHT, 0.85);
  g.fillRect(-4.4, -2.1, 8.8, 0.5);
}

/** One exhaust; the origin is its mouth, it opens upward. */
export function paintPipe(g: Ctx): void {
  g.fillStyle = OUTLINE;
  g.fillRect(-2.1, -1.4, 4.2, 12.6);
  g.fillRect(-2.6, 2.4, 5.2, 4.8);
  g.fillStyle = '#3d2f33';
  g.fillRect(-1.5, -0.9, 3, 11.8);
  g.fillStyle = '#7a4630';
  g.fillRect(-1.5, -0.9, 1.1, 11.8);
  g.fillStyle = MID;
  g.fillRect(-2.1, 2.9, 4.2, 3.8);
  g.fillStyle = rgba(RIM_BRIGHT, 0.75);
  g.fillRect(0.9, -0.9, 0.55, 11.8);
  g.fillRect(-2.1, 2.9, 4.2, 0.5);
  g.fillStyle = '#05070e';
  g.fillRect(-1.5, -1.3, 3, 0.8);
}

// --- a leg at work -----------------------------------------------------------------------------------

/** How far the legs are out, 0 to 1, by how far the go has got: out at a blow, and slowly back. */
export function legsOut(t: number): number {
  if (t <= 0 || t >= 1) return 0;
  // (They still stand on the ground while the rig is let down, and only then fold away.)
  const u = t < 0.09 ? t / 0.09 : t < 0.86 ? 1 : 1 - (t - 0.86) / 0.14;
  return u * u * (3 - 2 * u);
}

const STRUT_LIGHT = rgba(RIM_BRIGHT, 0.85);
/** A leg from its hip to its sole, in units: a thick cylinder and a bright rod that slides out of it. Leaves the canvas's transform. */
export function drawStrut(g: Ctx, hx: number, hy: number, fx: number, fy: number, px: number): void {
  const dx = fx - hx, dy = fy - hy;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1) return;
  const ux = dx / len, uy = dy / len;
  const body = Math.min(len * 0.62, 26);
  g.lineCap = 'round';
  g.strokeStyle = OUTLINE;
  g.lineWidth = Math.max(3.4, 2.6 * px);
  line(g, hx, hy, fx, fy);
  g.strokeStyle = '#b4c6de';
  g.lineWidth = Math.max(2, 1.3 * px);
  line(g, hx, hy, fx, fy);
  g.strokeStyle = OUTLINE;
  g.lineWidth = Math.max(6, 3.4 * px);
  line(g, hx, hy, hx + ux * body, hy + uy * body);
  g.strokeStyle = MID;
  g.lineWidth = Math.max(4.6, 2 * px);
  line(g, hx, hy, hx + ux * body, hy + uy * body);
  // The lit side of the cylinder.
  const s = -uy * MOON_X + ux * MOON_Y > 0 ? 1 : -1;
  g.strokeStyle = STRUT_LIGHT;
  g.lineWidth = Math.max(0.7, 0.8 * px);
  line(g, hx - uy * 1.8 * s, hy + ux * 1.8 * s, hx + ux * body - uy * 1.8 * s, hy + uy * body + ux * 1.8 * s);
  g.fillStyle = RUST;
  g.beginPath();
  g.arc(hx, hy, 1.7, 0, TAU);
  g.fill();
}

/** The ground below a point, or a point `reach` further down if there is none. */
export function groundUnder(w: World, x: number, y: number, reach: number): number {
  const t = w.terrain;
  const end = Math.min(y + reach, w.floorY);
  if (t) for (let at = y; at < end; at += 2) {
    if (!solidAt(t, x, at)) continue;
    for (let k = 0; k < 8 && at > y && solidAt(t, x, at - 0.25); k++) at -= 0.25;
    return at;
  }
  return end;
}
