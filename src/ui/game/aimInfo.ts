// What helps a player to aim, without aiming for them: how far others are, how far a gun can throw at all,
// and by how much a path misses. Only from what the player knows; speeds and gravity are those of the rules.

import { GRAVITY, SHELLS, TICK_RATE, partIndex, PARTS, shellIndex } from '../../sim/index';
import type { PartId, Whereabouts } from '../../sim/index';

export interface Target extends Pick<Whereabouts, 'seat' | 'x' | 'y' | 'now' | 'round'> { name: string }

/** This near to a Core a shell strikes the rig around it. */
export const STRIKE = 48;

const tens = (n: number): number => (n >= 95 ? Math.round(n / 10) * 10 : Math.round(n / 5) * 5);

/** Ticks between two points of a path, what pulls the shell, and where there is ground: to tell whether only that stopped it. */
export interface Flight { ticks: number; ax: number; ay: number; solid?: (x: number, y: number) => boolean }

export interface Miss {
  /** It fell short only because ground is in the way: a hill (a steeper shot is needed, not a stronger one) or a roof (a flatter one). */
  blocked: 'hill' | 'roof' | null;
  seat: number; name: string; now: boolean; hit: boolean; text: string; x: number; y: number }

/**
 * How a path (x, y, x, y ...) from a gun ends for the known rig it comes nearest to: it goes through it, or its
 * end lies short of it, over it, or right above or below. Null: nobody is known, or it ends nowhere near.
 */
export function missOf(path: readonly number[], targets: readonly Target[], flight: Flight | null = null): Miss | null {
  const n = path.length;
  if (n < 4 || !targets.length) return null;
  const x0 = path[0]!, ex = path[n - 2]!, ey = path[n - 1]!;
  let best: Miss | null = null, d = Infinity;
  for (const t of targets) {
    // Where it passes nearest.
    let near = Infinity, side = 0;
    for (let i = 2; i < n; i += 2) {
      const ax = path[i - 2]!, ay = path[i - 1]!, dx = path[i]! - ax, dy = path[i + 1]! - ay;
      const u = Math.max(0, Math.min(1, ((t.x - ax) * dx + (t.y - ay) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
      const q = Math.hypot(ax + dx * u - t.x, ay + dy * u - t.y);
      if (q < near) { near = q; side = t.y - (ay + dy * u); }
    }
    const hit = near <= STRIKE, end = Math.hypot(ex - t.x, ey - t.y), far = hit ? near / 100 : end;
    if (Math.min(far, near * 2) >= d) continue;
    d = Math.min(far, near * 2);
    const dir = t.x >= x0 ? 1 : -1, over = (ex - t.x) * dir, up = t.y - ey;
    const flat = Math.abs(over);
    // A flat shot goes on for a long way: then it matters how high it passed, not where it ended.
    const passes = over > 0 && near * 3 < flat;
    const text = hit ? (t.now ? `hits ${t.name}` : `where ${t.name} was`)
      : passes ? `passes ${tens(near)} ${side > 0 ? 'above' : 'below'} ${t.name}`
        : flat < STRIKE && Math.abs(up) > flat ? `${tens(Math.abs(up))} ${up > 0 ? 'above' : 'below'} ${t.name}`
        : `${tens(flat)} ${over < 0 ? 'short of' : 'over'} ${t.name}`;
    const stopped = !hit && over < 0 && flight !== null && wouldPass(path, flight, t, dir);
    best = { blocked: !stopped ? null : flight.solid?.(ex, ey - 16) && !flight.solid(path[n - 4]!, path[n - 3]! + 16) ? 'roof' : 'hill', seat: t.seat, name: t.name, now: t.now, hit, text, x: t.x, y: t.y };
  }
  return best;
}

/** Whether the shell, without the ground that stopped it, would have come down on this rig or beyond it. */
function wouldPass(path: readonly number[], f: Flight, t: Target, dir: number): boolean {
  const n = path.length;
  if (n < 8) return false;
  // (The last point is where it struck, somewhere within a step: the two before give the speed.)
  let x = path[n - 4]!, y = path[n - 3]!;
  let vx = ((x - path[n - 6]!) * TICK_RATE) / f.ticks, vy = ((y - path[n - 5]!) * TICK_RATE) / f.ticks;
  for (let i = 0; i < 600; i++) {
    vx += f.ax / TICK_RATE; vy += f.ay / TICK_RATE;
    x += vx / TICK_RATE; y += vy / TICK_RATE;
    if ((x - t.x) * dir > -STRIKE) return true;
    if (y > t.y + STRIKE && vy > 0) return false;
  }
  return false;
}

/** What to do about it. */
export const BLOCKED = { hill: 'the ground is in the way, aim higher', roof: 'the rock above is in the way, aim lower' } as const;

export interface Throw { v: number; ax: number; ay: number; life: number }
/** What a weapon does at full power, or null for parts that do not shoot. */
export function throwOf(kind: PartId, wind: number): Throw | null {
  const shell = PARTS[partIndex(kind)]!.shell;
  if (!shell) return null;
  const s = SHELLS[shellIndex(shell)]!;
  return { v: s.speed, ax: wind * s.drift, ay: GRAVITY * s.drop, life: s.life / TICK_RATE };
}

/** Whether a point (from the gun, y down) can be reached at all in open air, whatever the angle. */
export function inReach(t: Throw, dx: number, dy: number): boolean {
  // At time s the shells of all angles lie on a circle around the falling point.
  for (let s = 0.05; s <= t.life; s += 0.05) {
    if (Math.hypot(dx - 0.5 * t.ax * s * s, dy - 0.5 * t.ay * s * s) <= t.v * s) return true;
    if (s > 14) break;
  }
  return false;
}

/** The edge of everything a weapon can reach at full power, around the gun: x, y, x, y ... from left to right. */
export function reachLine(t: Throw, deep: number): number[] {
  const g = Math.hypot(t.ax, t.ay), s0 = t.v / Math.max(1e-6, g);
  const side = (s: number, sign: 1 | -1): [number, number] => {
    // Where the circles of neighbouring moments cross.
    const c = Math.max(-1, -t.v / (g * s)), n = Math.sqrt(1 - c * c) * sign, ux = t.ax / g, uy = t.ay / g;
    return [0.5 * t.ax * s * s + (ux * c - uy * n) * t.v * s, 0.5 * t.ay * s * s + (uy * c + ux * n) * t.v * s];
  };
  const left: number[] = [], right: number[] = [];
  const end = Math.min(t.life, 14);
  if (s0 >= end) {
    // It is spent before it falls much: a circle.
    for (let a = 180; a >= 0; a -= 6) { const r = (a * Math.PI) / 180; right.push(0.5 * t.ax * end * end + Math.cos(r) * t.v * end, 0.5 * t.ay * end * end - Math.sin(r) * t.v * end); }
    return right;
  }
  for (let s = s0; s <= end; s += Math.max(0.03, s * 0.05)) {
    const l = side(s, 1), r = side(s, -1);
    if (l[1] > deep && r[1] > deep) break;
    const [a, b] = l[0] < r[0] ? [l, r] : [r, l];
    left.unshift(a[0], a[1]);
    right.push(b[0], b[1]);
  }
  return [...left, ...right];
}

export const distanceText = (d: number): string => String(tens(d));

/** "Dent, 840 away, seen now" and whether this gun can throw that far. */
export function targetText(t: Target, from: { x: number; y: number }, reach: Throw | null): string {
  const seen = t.now ? 'seen now' : `last seen, round ${t.round}`;
  const far = reach && !inReach(reach, t.x - from.x, t.y - from.y);
  return `${t.name}, ${distanceText(Math.hypot(t.x - from.x, t.y - from.y))} away, ${far ? 'too far: drive closer' : seen}`;
}

/** The ruin reaches the place of a rig in the coming battle: what to do, or null. */
export interface Threat { text: string; x: number; y: number; dir: -1 | 0 | 1; far: number }
export function threatOf(ruin: { kind: string; left: number; right: number; floor: number; next: { left: number; right: number; floor: number } }, x0: number, x1: number, bottom: number): Threat | null {
  const n = ruin.next;
  if (bottom > n.floor) {
    const far = Math.ceil(bottom - n.floor);
    return { text: bottom > ruin.floor ? `You stand in the water: get higher, ${tens(far)} up` : `The water reaches you this round: get higher, ${tens(far)} up`, x: (x0 + x1) / 2, y: n.floor, dir: 0, far };
  }
  const right = x0 < n.left, left = x1 > n.right;
  if (!left && !right) return null;
  const far = right ? n.left - x0 : x1 - n.right, dir = right ? 1 : -1;
  const now = right ? x0 < ruin.left : x1 > ruin.right;
  const what = ruin.kind === 'crumble' ? (now ? 'The ground here is breaking off' : 'The ground under you breaks off this round') : now ? 'You stand in the storm' : 'The storm reaches you this round';
  return { text: `${what}: drive ${dir > 0 ? 'right' : 'left'}, ${tens(far)} to go`, x: right ? n.left : n.right, y: bottom, dir, far };
}
