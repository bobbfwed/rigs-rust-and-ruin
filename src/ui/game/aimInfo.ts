// What helps a player to aim, without aiming for them: how far others are, how far a gun can throw at all,
// and by how much a path misses. Only from what the player knows; speeds and gravity are those of the rules.

import { DOME_HALF, DOME_R, FLAK_RANGE, SHELLS, TICK_RATE, partIndex, PARTS, shellIndex, turnBetween } from '../../sim/index';
import type { PartId, Rig, Whereabouts } from '../../sim/index';
import { worldX, worldY } from './hit';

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

/** The team-mate whom a path goes through, or whom its blast (`reach` around its end) meets. */
export function strikesMate(path: readonly number[], mates: readonly Target[], reach: number): string | null {
  const n = path.length, m = mates.length ? missOf(path, mates) : null;
  if (!m) return null;
  if (m.hit) return m.name;
  return mates.find(t => Math.hypot(path[n - 2]! - t.x, path[n - 1]! - t.y) < reach + STRIKE)?.name ?? null;
}

/** What to do about it. */
export const BLOCKED = { hill: 'the ground is in the way, aim higher', roof: 'the rock above is in the way, aim lower' } as const;

/**
 * What is said of a path that would strike: nobody knows where the other one will be by then. `at`: seconds from
 * the start of the battle until it comes down; `spread`: how far off it may be because the own rig moves or the
 * ground is shot away; `guards`: what could stop it on its way.
 */
export function aimWords(m: Miss, at: number, spread: number, guards: readonly Guard[] = []): string {
  const loose = spread >= 40 ? `, give or take ${tens(spread)}` : '';
  if (!m.hit) return m.text + loose;
  if (!m.now) return `would hit ${m.text}`;
  const stop = guardWords(m, guards), soon = at <= 3 && !loose;
  return `${soon ? `hits ${m.name}` : `would hit where ${m.name} stands now${loose}`}${stop || (soon ? ', if it stays there' : '')}`;
}

/** The same for the small window, where the name stands above it: "would hit if it stays ±45, flak". */
export function aimShort(m: Miss, at: number, spread: number, guards: readonly Guard[] = []): string {
  const loose = spread >= 40 ? ` ±${tens(spread)}` : '';
  if (!m.hit) return m.text + loose;
  return `${at <= 3 && !loose ? 'hits' : 'would hit'} ${m.now ? 'if it stays' : 'where it was'}${loose}${[...new Set(guards.map(g => g.kind))].map(k => `, ${k}`).join('')}`;
}

/** A flak gun or a dome of a rig in sight that covers the way of a shot. */
export interface Guard { kind: 'flak' | 'dome'; seat: number; name: string }

/**
 * What could stop a shell before it is at (`x`, `y`): flak it comes near to, and domes turned toward it. Whether
 * they will be switched on then nobody knows. What passes them by is as in the rules.
 */
export function guardsOn(path: readonly number[], x: number, y: number, gun: PartId, foes: readonly { seat: number; name: string; rig: Rig }[]): Guard[] {
  const s = SHELLS[shellIndex(PARTS[partIndex(gun)]!.shell ?? '')]!, out: Guard[] = [];
  let end = 2, d = Infinity;
  for (let i = 0; i < path.length; i += 2) { const q = Math.hypot(path[i]! - x, path[i + 1]! - y); if (q < d) { d = q; end = i; } }
  for (const f of foes) for (const p of f.rig.parts) {
    if (p.kind !== 'flak' && p.kind !== 'dome') continue;
    if (p.kind === 'flak' ? s.id === 'rail' : s.emp) continue;
    if (out.some(g => g.seat === f.seat && g.kind === p.kind)) continue;
    const gx = worldX(f.rig, p.at), gy = worldY(f.rig, p.at), r = p.kind === 'flak' ? FLAK_RANGE : DOME_R;
    for (let i = 2; i <= end; i += 2) {
      const a = Math.hypot(path[i - 2]! - gx, path[i - 1]! - gy), b = Math.hypot(path[i]! - gx, path[i + 1]! - gy);
      if (b >= a || b > r) continue;
      if (p.kind === 'dome' && (a <= r || Math.abs(turnBetween(p.facing, (Math.atan2(gy - path[i + 1]!, path[i]! - gx) * 180) / Math.PI)) > DOME_HALF)) continue;
      out.push({ kind: p.kind, seat: f.seat, name: f.name });
      break;
    }
  }
  return out;
}

/** ", if its flak misses it", ", unless Dent's dome is on" */
function guardWords(m: Miss, guards: readonly Guard[]): string {
  // (Of several the target's own come first: more than two would only be noise.)
  const list = [...guards].sort((a, b) => Number(b.seat === m.seat) - Number(a.seat === m.seat)).slice(0, 2);
  if (!list.length) return '';
  const whose = (g: Guard): string => (g.seat === m.seat ? 'its' : `${g.name}'s`);
  if (list.length === 1) return list[0]!.kind === 'flak' ? `, if ${whose(list[0]!)} flak misses it` : `, unless ${whose(list[0]!)} dome is on`;
  return `, unless ${list.map(g => `${whose(g)} ${g.kind}`).join(' or ')} stops it`;
}

/**
 * The power with which another gun brings its shell to the same spot, by a few tries: the player's own aim, for
 * another place on the rig. `end`: x where a shot of this power comes down.
 */
export function sameSpot(end: (power: number) => number | null, power: number, x: number, gunX: number): number {
  let best = power, d = Infinity, p = power, last: { p: number; off: number } | null = null;
  for (let i = 0; i < 6; i++) {
    const e = end(p);
    if (e === null) break;
    const off = e - x;
    if (Math.abs(off) < d) { d = Math.abs(off); best = p; }
    if (d < 6) break;
    // The first step from the law of a throw (its distance goes with the square of the speed), then by what was seen.
    const slope: number = last && last.p !== p && Math.abs(off - last.off) > 1 ? (off - last.off) / (p - last.p) : (2 * (e - gunX)) / Math.max(1, p);
    last = { p, off };
    const next = Math.max(1, Math.min(100, Math.round(p - off / (Math.abs(slope) < 0.5 ? 0.5 * Math.sign(slope || 1) : slope))));
    if (next === p) break;
    p = next;
  }
  return best;
}

export interface Throw { v: number; ax: number; ay: number; life: number }
/** What a weapon does at full power, or null for parts that do not shoot. `gravity`: that of the round (`gravityOf`). */
export function throwOf(kind: PartId, wind: number, gravity: number): Throw | null {
  const shell = PARTS[partIndex(kind)]!.shell;
  if (!shell) return null;
  const s = SHELLS[shellIndex(shell)]!;
  return { v: s.speed, ax: wind * s.drift, ay: gravity * s.drop, life: s.life / TICK_RATE };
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

/**
 * The angle (whole degrees) and the power with which a shell passes through a point (from the middle of the gun, y down; it
 * leaves the gun `out` from there), as near to the angle `now` as there is one. Null: none does.
 */
export function throwAt(t: Throw, dx: number, dy: number, out: number, now: number): { angle: number; power: number } | null {
  let best: { angle: number; power: number } | null = null, d = Infinity;
  for (let a = 0; a < 360; a++) {
    const off = Math.abs(((a - now + 540) % 360) - 180);
    if (off >= d) continue;
    const c = Math.cos((a * Math.PI) / 180), s = -Math.sin((a * Math.PI) / 180), x = dx - c * out, y = dy - s * out;
    // On the line of the barrel it is where the falling has carried it from, at one moment only.
    const falls = t.ax * s - t.ay * c, half = (x * s - y * c) / falls;
    if (Math.abs(falls) < 1e-6 || half <= 0 || half * 2 > t.life * t.life) continue;
    const time = Math.sqrt(half * 2), v = ((x - t.ax * half) * c + (y - t.ay * half) * s) / time, power = Math.round((v / t.v) * 100);
    if (power < 1 || power > 100) continue;
    best = { angle: a, power }; d = off;
  }
  // What hardly falls at all is pointed there.
  if (!best && t.ay < 40) return { angle: (Math.round((Math.atan2(-dy, dx) * 180) / Math.PI) + 360) % 360, power: 100 };
  return best;
}

/** Why a point cannot be reached: 'high' if it could be, were it no higher than the gun. Null: it can. */
export function outOfReach(t: Throw, dx: number, dy: number): 'far' | 'high' | null {
  return inReach(t, dx, dy) ? null : dy < 0 && inReach(t, dx, 0) ? 'high' : 'far';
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
  const why = reach && outOfReach(reach, t.x - from.x, t.y - from.y);
  return `${t.name}, ${distanceText(Math.hypot(t.x - from.x, t.y - from.y))} away, ${why === 'far' ? 'too far: drive closer' : why ? 'too high up from here: climb first' : seen}`;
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
