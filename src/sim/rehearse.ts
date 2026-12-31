// For planning: the player's own plan run alone on the real ground, and the path of a shot fired at a
// moment of it. Everybody else is left out, which is where the surprises come from.

import { applyBuild } from './build';
import { startCombat, stepCombat, standing } from './combat';
import type { Combat } from './combat';
import { BAR_MIN, COMBAT_TICKS, PARTS, SHELLS, partIndex, shellIndex } from './constants';
import { cosDeg, sinDeg } from './fixed';
import { groundOf } from './ground';
import { gravityOf } from './gravity';
import { jointOf, rigTilt } from './physics';
import { inArc } from './plan';
import { rayGround } from './terrain';
import type { Terrain } from './terrain';
import { CELL, GRID, TICK_RATE, jointX, jointY } from './types';
import type { JointKey, MatchState, Order, Plan, Rig } from './types';

export interface Rehearsal {
  /** The rig as built by the plan, standing where the battle will start. */
  rig: Rig;
  ticks: number;
  /** Core and tilt (how the rig lies: degrees, 0 upright, counter-clockwise above 0) at the start of every tick; entry `ticks` is the end. */
  x: Float32Array;
  y: Float32Array;
  tilt: Int16Array;
  /** The same for the joint of every part. */
  parts: Map<JointKey, { x: Float32Array; y: Float32Array }>;
  /** Whether the Core is still there at the end, and whether it left its cradle. */
  alive: boolean;
  coreOut: boolean;
  /** Beams lost on the way, and holes made. */
  broken: number;
}

/** The battle with only this rig in it, to step and draw like a real one. */
export function startRehearsal(state: MatchState, seat: number, plan: Plan | null): Combat {
  return startCombat(state, state.rigs.map((_, i) => (i === seat ? plan : null)), { only: seat });
}

/** Runs work that is cut into steps to its end, all at once. */
export function runSteps<T>(steps: Generator<void, T>): T {
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** Runs a rehearsal to its end (or for `most` ticks) and notes where everything was. */
export function rehearse(state: MatchState, seat: number, plan: Plan | null, most = Infinity): Rehearsal | null {
  return runSteps(rehearseSteps(state, seat, plan, most));
}

/** The same with a pause every few ticks, for work in the background. */
export function* rehearseSteps(state: MatchState, seat: number, plan: Plan | null, most = Infinity): Generator<void, Rehearsal | null> {
  if (!state.rigs[seat]?.alive) return null;
  const c = startRehearsal(state, seat, plan);
  const w = c.world;
  const rig = c.rigs[seat]!;
  const r = c.rigOf[seat]!;
  const core = w.rigCore[r]!;
  const x: number[] = [];
  const y: number[] = [];
  const tilt: number[] = [];
  const tracks = rig.parts.map((p) => ({ at: p.at, joint: jointOf(w, r, p.at), x: [] as number[], y: [] as number[] }));
  const note = (): void => {
    x.push(w.jx[core]!);
    y.push(w.jy[core]!);
    tilt.push(rigTilt(w, r));
    for (const t of tracks) {
      t.x.push(w.jx[t.joint]!);
      t.y.push(w.jy[t.joint]!);
    }
  };
  note();
  while (!c.done && c.tick < most) {
    stepCombat(c);
    note();
    if (c.tick % 8 === 0) yield;
  }
  let broken = 0;
  for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) if (w.bBroken[b] !== 0) broken++;
  return {
    rig, ticks: c.tick,
    x: Float32Array.from(x), y: Float32Array.from(y), tilt: Int16Array.from(tilt),
    parts: new Map(tracks.map((t) => [t.at, { x: Float32Array.from(t.x), y: Float32Array.from(t.y) }])),
    alive: w.rigAlive[r] !== 0, coreOut: w.rigOut[r] !== 0, broken,
  };
}

/** Ticks a rig is still held once it is up, so that it does not rock back. */
const SETTLE = 30;

/**
 * The order that stands the rig up at a moment of the plan when it lies on its side, and for how long, so that
 * it comes to stand on its wheels. Null if it does not lie then, or if nothing on it can stand it up in time.
 */
export function standUp(state: MatchState, seat: number, plan: Plan, at: number, from: Rehearsal | null = rehearse(state, seat, plan, at + 1)): Extract<Order, { t: 'tilt' }> | null {
  return runSteps(standUpSteps(state, seat, plan, at, from));
}

export function* standUpSteps(state: MatchState, seat: number, plan: Plan, at: number, from: Rehearsal | null): Generator<void, Extract<Order, { t: 'tilt' }> | null> {
  const lies = from && at <= from.ticks ? from.tilt[at]! : 0;
  if (lies > -30 && lies < 30) return null;
  const orders = plan.orders.filter((o) => o.t !== 'tilt' || o.at + o.len <= at);
  const most = Math.min(480, COMBAT_TICKS - at);
  if (most < BAR_MIN) return null;
  const order = { t: 'tilt' as const, at, len: most, to: 0 };
  const run = yield* rehearseSteps(state, seat, { build: plan.build, orders: [...orders, order], ...(plan.auto === false ? { auto: plan.auto } : {}) }, at + 480);
  if (!run) return null;
  for (let t = at + 6; t <= run.ticks; t++) if (run.tilt[t]! > -5 && run.tilt[t]! < 5) return { ...order, len: Math.min(most, t - at + SETTLE) };
  return null;
}

export interface ShotPath {
  /** x, y of the shell at every tick, from the muzzle on; the last point is where it ends. */
  points: number[];
  end: 'ground' | 'out' | 'spent';
  /** Ticks until a cluster shell splits, or -1. The path goes on with the middle one of its bomblets. */
  splitAt: number;
  /** Where the rig is when it fires, and how it lies: degrees, counter-clockwise above 0. */
  pose: { x: number; y: number; tilt: number };
  /** The angle really flown (the arc of the weapon may allow less than was asked). */
  angle: number;
}

/** The path of a shell from a point, exactly as the physics flies it, up to the ground. `gravity`: that of the round (`gravityOf`). */
export function shellPath(t: Terrain, wind: number, gravity: number, kind: number, x: number, y: number, angle: number, power: number, fuse = 0): Omit<ShotPath, 'angle' | 'pose'> {
  let row = SHELLS[kind]!;
  const speed = row.speed * (Math.max(1, Math.min(100, power)) / 100);
  const dt = 1 / TICK_RATE;
  let vx = cosDeg(angle) * speed;
  let vy = -sinDeg(angle) * speed;
  const points = [x, y];
  let splitAt = -1;
  const deep = t.h * CELL + 60;
  const wide = t.w * CELL;
  for (let tick = 1, life = row.life; life > 0; tick++, life--) {
    if (fuse > 0 && tick === fuse) {
      if (row.split === 0) return { points, end: 'spent', splitAt };
      splitAt = tick;
      row = SHELLS[shellIndex(row.child)]!;
      life = row.life;
    }
    vx += wind * row.drift * dt;
    vy += gravity * row.drop * dt;
    const nx = x + vx * dt;
    const ny = y + vy * dt;
    const u = rayGround(t, x, y, nx, ny);
    if (u >= 0) {
      points.push(x + (nx - x) * u, y + (ny - y) * u);
      return { points, end: 'ground', splitAt };
    }
    x = nx;
    y = ny;
    points.push(x, y);
    if (y > deep || x < -400 || x > wide + 400) return { points, end: 'out', splitAt };
  }
  return { points, end: 'spent', splitAt };
}

export interface Aim {
  part: JointKey;
  at: number;
  angle: number;
  power: number;
  fuse?: number;
}

/**
 * The path of a shot of the plan, from where the gun will be at that moment. `from` is the rehearsal of
 * the plan without its shots changed (the caller keeps it while only the aim moves); without one the
 * rig is taken to stand still. Null if there is no such weapon.
 */
export function aimPath(state: MatchState, seat: number, plan: Plan | null, aim: Aim, from: Rehearsal | null = null): ShotPath | null {
  let rig = from?.rig;
  if (!rig) {
    const built = applyBuild(state, seat, plan?.build ?? []);
    if (!built.ok) return null;
    rig = { ...built.value, ...standing(state, built.value) };
  }
  const part = rig.parts.find((p) => p.at === aim.part);
  const row = part && PARTS[partIndex(part.kind)]!;
  if (!part || !row || row.shell === undefined) return null;
  let x = rig.x + jointX(part.at) * GRID;
  let y = rig.y + jointY(part.at) * GRID;
  const pose = { x: rig.x, y: rig.y, tilt: 0 };
  if (from) {
    const track = from.parts.get(part.at)!;
    const i = Math.max(0, Math.min(from.ticks, aim.at));
    x = track.x[i]!;
    y = track.y[i]!;
    pose.x = from.x[i]!;
    pose.y = from.y[i]!;
    pose.tilt = from.tilt[i]!;
  }
  const angle = inArc(aim.angle, part.facing + pose.tilt, row.arc);
  const muzzle = row.r + 3;
  return { ...shellPath(groundOf(state), state.wind, gravityOf(state), shellIndex(row.shell), x + cosDeg(angle) * muzzle, y - sinDeg(angle) * muzzle, angle, aim.power, aim.fuse), angle, pose };
}
