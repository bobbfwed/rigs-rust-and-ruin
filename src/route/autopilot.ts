// The hands of a pilot: from how a rig flies at this moment and where it is to go, whether its thrusters burn next and how far it
// leans. Knows nothing of ground, fuel or battles. For the routes of planned rounds (fly.ts) and for bots that fly live. Asked every
// six ticks or so; angles are those of the order `tilt` and the act `lean`: degrees from upright, clockwise above 0.

import { GRAVITY } from '../sim/index';
import { atan2Deg, cosDeg, sinDeg } from '../sim/fixed';

export interface Craft {
  /** Where it is (any point of it, as long as the target is meant for the same one), and its speed; y downward. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** What its thrusters lift, as a share of what it weighs (above 1.15 for all that fly). Under half the gravity it weighs half as much. */
  lift: number;
  /** What pulls it down, units per second squared (`World.gravity`). Missing: the normal gravity. */
  g?: number;
  /** Whether they burn now. */
  burning: boolean;
}

export interface Course {
  x: number;
  y: number;
  /** It is to stop there. Otherwise it goes on from there and only slows down a little. */
  stops: boolean;
  /** Fastest speed, and furthest lean (30 is brisk, 15 careful). */
  speed: number;
  lean: number;
  /** Where the straight stretch to that place began: it then keeps to the line and does not sag below it. */
  from?: { x: number; y: number };
  /** How far its rising and sinking may be off, units per second (14; more: fewer and longer burns). */
  band?: number;
}

export interface Hands {
  burn: boolean;
  /** Whole degrees. */
  lean: number;
}

/** How hard it can brake a fall, units per second squared. */
export const brakes = (lift: number, g = GRAVITY): number => Math.max(0.12, lift - 1) * g;

/** As far as a rig can lean without sinking, up to `most`. */
export function leanMost(lift: number, most: number): number {
  let a = 0;
  while (a < 80 && cosDeg(a + 1) >= 1.04 / lift) a++;
  return Math.min(most, Math.max(8, a));
}

/** How hard it can brake to the side at a lean, with some to spare. */
const sideways = (lean: number, g: number): number => (g * sinDeg(lean) * 0.5) / cosDeg(lean);

/** Whether the thrusters are to burn, to sink at a speed (below 0: to rise). They take a moment to light and to go out: what gravity does meanwhile counts already. */
export function fire(c: Craft, sink: number, band: number): boolean {
  const g = c.g ?? GRAVITY;
  return c.burning ? c.vy - brakes(c.lift, g) * 0.05 > sink - band : c.vy + g * 0.11 > sink + band;
}

/** The angle that brings its speed to the side to what is wanted. */
export function leanFor(c: Craft, vx: number, most: number): number {
  const a = atan2Deg((vx - c.vx) * 1.7, c.g ?? GRAVITY);
  const angle = a > 180 ? a - 360 : a;
  return Math.max(-most, Math.min(most, Math.abs(angle) < 3 ? 0 : angle));
}

/** Toward a place in the air. */
export function steer(c: Craft, to: Course): Hands {
  const g = c.g ?? GRAVITY;
  const most = leanMost(c.lift, to.lean);
  const stop = sideways(most, g);
  const dx = to.x - c.x;
  const dy = to.y - c.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (to.stops && Math.abs(dx) < 45 && Math.abs(dy) < 45) {
    // Hanging over it: small corrections only.
    const vx = Math.max(-30, Math.min(30, (dx - c.vx * 0.35) * 0.9));
    return { burn: fire(c, Math.max(-40, Math.min(40, dy * 1.6)), 8), lean: leanFor(c, vx, Math.min(most, 14)) };
  }
  // How fast: so that it can still stop, or take the corner.
  const ahead = Math.max(0, d - Math.sqrt(c.vx * c.vx + c.vy * c.vy) * 0.22);
  let v = Math.min(to.speed, to.stops ? Math.sqrt(1.4 * stop * ahead) + 3 : Math.sqrt(110 * 110 + 1.4 * stop * d));
  // Below the straight line it climbs first: whoever has thrusters just strong enough gets height only slowly.
  let under = 0;
  if (to.from && Math.abs(to.x - to.from.x) > 40) under = c.y - to.from.y - (to.y - to.from.y) * Math.max(0, Math.min(1, (c.x - to.from.x) / (to.x - to.from.x)));
  if (dy < -10) v = Math.min(v, (110 * d) / -dy);
  if (under > 18) v *= Math.max(0.2, 1 - (under - 18) / 80);
  const side = Math.sqrt(1.3 * stop * Math.max(0, Math.abs(dx) - Math.abs(c.vx) * 0.22)) + 4;
  const vx = d > 0 ? Math.max(-side, Math.min(side, (dx / d) * v)) : 0;
  let vy = (d > 0 ? (dy / d) * v : 0) - Math.max(-50, Math.min(90, under * 1.4));
  vy = vy < 0 ? -Math.min(-vy, 190, Math.sqrt(300 * (g / GRAVITY) * Math.max(-dy, under, 0)) + 6) : Math.min(vy, 170, Math.sqrt(1.1 * brakes(c.lift, g) * Math.max(dy, -under, 0)) + 6);
  return { burn: fire(c, vy, to.band ?? 14), lean: leanFor(c, vx, most) };
}

/** Straight down onto a place, softly. `high`: how far its lowest point is above the ground there, once it is over it (so 30 to 170 at first). */
export function setDown(c: Craft, x: number, high: number): Hands {
  const vx = Math.max(-34, Math.min(34, (x - c.x) * 0.9));
  const sink = Math.min(120, Math.sqrt(0.9 * brakes(c.lift, c.g) * Math.max(0, high - Math.max(0, c.vy) * 0.25)) + 13);
  return { burn: fire(c, sink, 12), lean: high < 14 ? 0 : leanFor(c, vx, high < 40 ? 6 : 12) };
}

/** Off the ground: straight up, until it is about 40 above it. */
export function takeOff(c: Craft): Hands {
  return { burn: fire(c, -120, 14), lean: 0 };
}
