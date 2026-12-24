// A hop worked out backwards: the player says where the rig is to land, and how high it goes; this finds the
// direction and the power of the jets. It flies the hop in a simple way (the jets' push, gravity, the outline
// against the ground), many times over. The background run then tells where the rig really lands; what is left
// between the two is added the next time (editor.ts).

import { GRAVITY, HOP_FULL_MASS, HOP_SPEED, HOP_SPIN, HOP_SPIN_MASS, HOP_TICKS, PARTS, THRUSTER_PUSH, TICK_RATE, isWheel, partIndex } from '../../sim/index';
import type { Rig } from '../../sim/index';
import { solidAt } from '../../sim/terrain';
import type { Terrain } from '../../sim/terrain';
import { jointsOf, worldX, worldY } from './hit';

/** How the rig stands and moves at the moment of the hop. */
export interface Start { x: number; y: number; vx: number; vy: number; tilt: number }
export interface Flight { angle: number; power: number; x: number; y: number; /** Height of the top of the arc above the start, and ticks in the air. */ top: number; ticks: number }

/** The outline of a rig as a few points from its Core: enough to tell where it touches. */
export interface Body { points: readonly { x: number; y: number }[]; low: number; high: number; wide: number; mass: number; jets: readonly number[] }

const cos = (deg: number): number => Math.cos((deg * Math.PI) / 180);
const sin = (deg: number): number => Math.sin((deg * Math.PI) / 180);
/** Fewer ticks in the air than this, or not even this high: a twitch, not a hop. */
const SHORT = 24;
export const LOW = 13;

export function bodyOf(rig: Rig, mass: number): Body {
  const rolls = new Map(rig.parts.filter(p => isWheel(p.kind)).map(p => [p.at, PARTS[partIndex(p.kind)]!.r]));
  const all = jointsOf(rig).map(k => ({ x: worldX(rig, k) - rig.x, y: worldY(rig, k) - rig.y + (rolls.get(k) ?? 3) }));
  const best = new Set<{ x: number; y: number }>();
  for (let a = 0; a < 360; a += 30) { let m = -Infinity, q = all[0]!; for (const p of all) { const d = p.x * cos(a) + p.y * sin(a); if (d > m + 1e-6) { m = d; q = p; } } best.add(q); }
  return {
    points: [...best], low: Math.max(...all.map(p => p.y)), high: Math.max(...all.map(p => -p.y)), wide: Math.max(...all.map(p => Math.abs(p.x))), mass,
    jets: rig.parts.filter(p => p.kind === 'thruster').map(p => p.facing),
  };
}

/** Flies one hop; null if it does not leave the ground, or comes down nowhere. */
export function fly(t: Terrain, b: Body, s: Start, angle: number, power: number, path: number[] | null = null): Flight | null {
  const p = power / 100, lift = b.mass > HOP_FULL_MASS ? HOP_FULL_MASS / b.mass : 1;
  let ax = cos(angle) * HOP_SPEED * p * lift, ay = -sin(angle) * HOP_SPEED * p * lift;
  for (const f of b.jets) { const along = Math.max(0, cos(angle - f)); ax += (cos(f) * THRUSTER_PUSH * 100 * p * along) / b.mass; ay -= (sin(f) * THRUSTER_PUSH * 100 * p * along) / b.mass; }
  const dt = 1 / TICK_RATE;
  let x = s.x, y = s.y, vx = s.vx, vy = s.vy, top = s.y;
  for (let i = 1; i <= 420; i++) {
    if (i <= HOP_TICKS) { vx += ax / HOP_TICKS; vy += ay / HOP_TICKS; }
    vy += GRAVITY * dt;
    // (On the ground it is carried until the jets win.)
    if (i <= HOP_TICKS && vy > 0) vy = 0;
    x += vx * dt; y += vy * dt;
    top = Math.min(top, y);
    if (path && i % 3 === 0) path.push(x, y);
    if (i % 2 || i <= HOP_TICKS) continue;
    let low = false, high = false;
    for (const q of b.points) if (solidAt(t, x + q.x, y + q.y - (vy < 0 ? 4 : 0))) { if (q.y > b.low * 0.25 && vy >= 0) low = true; else high = true; }
    if (high && !(low && vy >= 0)) return null;
    if (low) return i < SHORT || s.y - top < LOW ? null : { angle, power, x, y, top: s.y - top, ticks: i };
    if (y > s.y + 1600) return null;
  }
  return null;
}

/** Every place a hop can reach with at most this power. */
export function flights(t: Terrain, b: Body, s: Start, most: number): Flight[] {
  const out: Flight[] = [];
  for (let a = 10; a <= 170; a += 5) for (let p = 40; p <= most + 3; p += 4) { const f = fly(t, b, s, a, Math.min(most, p)); if (f) out.push(f); if (p >= most) break; }
  return out;
}

/**
 * The hop that lands nearest to (`x`, `y`), a point for the Core. Of those that come as near, the one whose arc
 * is as high as `top` (null: as is, preferring little fuel). `like`: the hop as it is, so that nothing jumps.
 */
export function solve(t: Terrain, b: Body, s: Start, most: number, all: readonly Flight[], x: number, y: number, top: number | null): Flight | null {
  const miss = (f: Flight): number => Math.hypot(f.x - x, (f.y - y) * 0.8);
  let near = Infinity;
  for (const f of all) near = Math.min(near, miss(f));
  if (!Number.isFinite(near)) return null;
  const cost = (f: Flight): number => Math.max(0, miss(f) - near) * 6 + (top === null ? f.power * 0.5 : Math.abs(f.top - top) + f.power * 0.05);
  let best = all[0]!;
  for (const f of all) if (cost(f) < cost(best)) best = f;
  // Then by single degrees and percents.
  const fine = (f: Flight): number => miss(f) * 6 + (top === null ? f.power * 0.5 : Math.abs(f.top - top) + f.power * 0.05);
  for (const step of [3, 1, 1]) {
    let next = best;
    for (let da = -2; da <= 2; da++) for (let dp = -2; dp <= 2; dp++) {
      const p = Math.max(1, Math.min(most, best.power + dp * step));
      const f = fly(t, b, s, best.angle + da * step, p);
      if (f && fine(f) < fine(next)) next = f;
    }
    best = next;
  }
  return best;
}

/**
 * The spin with which a rig that lies and turns as it does now comes down at `lie` degrees (counter-clockwise above
 * 0) after `ticks`: `turning` is its own turning, degrees per second the same way.
 */
export function levelSpin(b: Body, f: { power: number; ticks: number }, tilt: number, turning: number, lie: number): number {
  const per = turnPerSpin(b, f);
  let off = tilt + (turning * f.ticks) / TICK_RATE - lie;
  off -= Math.round(off / 360) * 360;
  return per === 0 || Math.abs(off) < 3 ? 0 : Math.max(-100, Math.min(100, Math.round(-off / per)));
}

/** Degrees (counter-clockwise above 0) by which one more unit of spin turns the rig until it lands. */
export function turnPerSpin(b: Body, f: { power: number; ticks: number }): number {
  const turn = b.mass > HOP_SPIN_MASS ? HOP_SPIN_MASS / b.mass : 1;
  return (-(HOP_SPIN * (f.power / 100) * turn) / 100) * (f.ticks / TICK_RATE) * (180 / Math.PI);
}
