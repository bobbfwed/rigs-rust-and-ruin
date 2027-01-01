// The own rig, ahead of a running battle: what the player at this screen does shows at once, although the battle
// itself waits until the host has put it in order (docs/architecture.md, "Ahead of the host"). It is only for the picture and
// the hands. Nothing of it ever goes back into the battle, so it cannot make two browsers differ.
//
// It shares the ground with the real battle and makes no holes in it. Of the others only those are in it whom the own rig could touch
// (`companyOf`), and they go on doing what they did last. A hit, a shell or what somebody else does comes in when it has happened in the
// real battle, by taking the rigs over from there again.

import { stepCombat } from './combat';
import type { Combat, Guard, SeatRun } from './combat';
import { SHELLS } from './constants';
import { F_DEAD, addDome, addRig, createWorld } from './physics';
import type { World } from './physics';
import { rayGround } from './terrain';
import { CELL, TICK_RATE } from './types';

type Row = Float64Array | Float32Array | Int32Array | Int16Array | Int8Array | Uint8Array;
type Rows = Record<string, Row>;

/** What a world keeps for each joint, each beam and each rig, without numbers of other joints, beams or rigs (those are moved by hand). */
const JOINTS = [
  'jx', 'jy', 'jpx', 'jpy', 'jsx', 'jsy', 'jvx', 'jvy', 'jw', 'jm', 'jr', 'jFlags', 'jPart', 'jPartWear', 'jPartFacing', 'jSpeed', 'jPull', 'jGrip', 'jThrust', 'jLit', 'jLife',
  'bodyX0', 'bodyY0', 'bodyX1', 'bodyY1', 'bodySpeed', 'bodyMass', 'bodyCx', 'bodyCy', 'bodyVx', 'bodyVy', 'bodySpin', 'bodyInertia', 'bodyKick', 'bodyAwake', 'bodyStill', 'bodyHot', 'bodyTouch', 'bodyMoved',
] as const;
const BEAMS = ['bWear', 'bLoad', 'bFast', 'bShock', 'bRaw', 'bLam', 'bPull', 'bSqueeze', 'bBroken', 'bFlags'] as const;
/** Of the arrays by rig these are numbers in another world, or stay as the rig was added. */
const NOT_RIG: ReadonlySet<string> = new Set(['rigSeat', 'rigJ0', 'rigJ1', 'rigB0', 'rigB1', 'rigCore', 'rigMet', 'rigTeam', 'rigUserBeams', 'rigLostBy']);
const RIGS: readonly string[] = ((w: World): string[] => Object.keys(w).filter((k) => k.startsWith('rig') && ArrayBuffer.isView((w as unknown as Bag)[k]) && !NOT_RIG.has(k)))(createWorld({ floorY: 0 }));
type Bag = Record<string, unknown>;

/** Nobody else counts unless something of them is so close to the own rig; and it goes on counting until it is further off than that. */
const CLOSE = 70;
const APART = 130;

/**
 * Whom the own rig could touch while it is ahead: seats in their order, its own among them. Wrecks count, too. Everybody else is left out, which
 * is what makes it cheap. `c`: the own rig ahead, and those who are with it now.
 */
export function companyOf(real: Combat, c: Combat | null, seat: number): number[] {
  const w = real.world, r = real.rigOf[seat]!, out = [seat];
  // (A Core out of its cradle meets nobody.)
  if (w.rigOut[r] !== 0) return out;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const box = (o: World, q: number): void => { x0 = Math.min(x0, o.rigX0[q]!); y0 = Math.min(y0, o.rigY0[q]!); x1 = Math.max(x1, o.rigX1[q]!); y1 = Math.max(y1, o.rigY1[q]!); };
  box(w, r);
  if (c) box(c.world, c.rigOf[seat]!);
  for (const run of real.runs) {
    if (run.seat === seat) continue;
    const q = real.rigOf[run.seat]!, d = c && c.rigOf[run.seat]! >= 0 ? APART : CLOSE;
    for (let j = w.rigJ0[q]!; j < w.rigJ1[q]!; j++) {
      if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jx[j]! < x0 - d || w.jx[j]! > x1 + d || w.jy[j]! < y0 - d || w.jy[j]! > y1 + d) continue;
      out.push(run.seat);
      break;
    }
  }
  return out.sort((a, b) => a - b);
}

/** The rigs of these seats (the one of the player at this screen, and who is close to it) as they are now in a running battle; null if the battle has none of the first. */
export function aheadOf(real: Combat, seat: number, seats: readonly number[] = [seat]): Combat | null {
  const o = real.world;
  if (!real.rigs[seat] || (real.rigOf[seat] ?? -1) < 0 || o.terrain === null) return null;
  const w = createWorld({ terrain: o.terrain, wind: o.wind, gravity: o.gravity });
  w.ahead = true;
  w.harm = o.harm;
  w.coreHarm = o.coreHarm;
  const rigOf = real.rigOf.map(() => -1), guards: Guard[] = [], runs: SeatRun[] = [];
  for (const s of seats) {
    const r = addRig(w, real.rigs[s]!), by = w.rigJ0[r]! - o.rigJ0[real.rigOf[s]!]!, run = real.runs.find((q) => q.seat === s)!;
    rigOf[s] = r;
    w.rigTeam[r] = o.rigTeam[real.rigOf[s]!]!;
    for (const g of real.guards) if (g.seat === s) guards.push({ ...g, joint: g.joint + by, dome: g.kind === 'dome' ? addDome(w, r, g.joint + by) : -1 });
    runs.push({ ...run, thrusters: run.thrusters.map((j) => j + by), drums: run.drums.map((j) => j + by) });
  }
  const none = real.rigs.map(() => null);
  const c: Combat = {
    before: real.before, world: w, rigs: real.rigs.map((q, i) => (rigOf[i]! >= 0 ? q : null)), rigOf, guards, runs,
    ruin: { ...real.ruin, next: { ...real.ruin.next } }, tick: 0, done: false, lostAt: real.rigs.map(() => -1), solo: true,
    offUntil: new Int32Array(w.nj), wonAt: -1, still: 0, brokenLeft: 0, brokenRight: 0, range: [...real.range], glowUntil: real.rigs.map(() => 0),
    known: real.rigs.map(() => [...none]), heard: real.rigs.map(() => [...none]), crates: [], found: real.rigs.map(() => 0), live: [], acted: 0, mission: null,
  };
  takeOver(c, real);
  return c;
}

function part(to: World, from: World, names: readonly string[], dst: number, src: number, n: number): void {
  for (const k of names) (to as unknown as Rows)[k]!.set((from as unknown as Rows)[k]!.subarray(src, src + n), dst);
}

/** Everything exactly as the real battle has it now: what was done ahead of that is forgotten, and has to be done again. */
export function takeOver(c: Combat, real: Combat): void {
  const w = c.world, o = real.world;
  w.nroot = 0; w.nTk = 0; w.tkDone = 0;
  let g = 0;
  for (const run of c.runs) {
    const { seat, thrusters, drums } = run, r = c.rigOf[seat]!, q = real.rigOf[seat]!, at = w.rigJ0[r]!, j0 = o.rigJ0[q]!, by = at - j0, nj = o.rigJ1[q]! - j0;
    part(w, o, JOINTS, at, j0, nj);
    part(w, o, BEAMS, w.rigB0[r]!, o.rigB0[q]!, o.rigB1[q]! - o.rigB0[q]!);
    part(w, o, RIGS, r, q, 1);
    for (let j = at; j < at + nj; j++) w.jBody[j] = o.jBody[j - by]! + by;
    for (let i = 0; i < o.nroot; i++) { const j = o.roots[i]!; if (j >= j0 && j < j0 + nj) w.roots[w.nroot++] = j + by; }
    for (let i = o.tkDone; i < o.nTk; i++) {
      const j = o.tkJ[i]!;
      if (j >= j0 && j < j0 + nj) { w.tkJ[w.nTk] = j + by; w.tkBy[w.nTk] = -1; w.tkFull[w.nTk++] = o.tkFull[i]!; }
    }
    const met = o.rigMet[q]!;
    w.rigMet[r] = met < 0 ? -1 : c.rigOf[o.rigSeat[met]!]!;
    for (const old of real.guards) {
      if (old.seat !== seat) continue;
      const now = c.guards[g++]!;
      now.until = old.until; now.held = old.held; now.used = old.used; now.shots = old.shots; now.ready = old.ready;
      if (old.dome >= 0) { w.dOn[now.dome] = o.dOn[old.dome]!; w.dFace[now.dome] = o.dFace[old.dome]!; w.dLeft[now.dome] = o.dLeft[old.dome]!; }
    }
    const from = real.runs.find((x) => x.seat === seat)!;
    Object.assign(run, from, { thrusters, drums, readyAt: new Map(from.readyAt), wish: from.wish && { ...from.wish }, kept: from.kept && { ...from.kept }, pilot: { ...from.pilot } } satisfies Partial<SeatRun>);
    c.offUntil.set(real.offUntil.subarray(j0, j0 + nj), at);
    c.lostAt[seat] = real.lostAt[seat]!;
  }
  w.tick = o.tick; w.topoDirty = o.topoDirty; w.shSerial = o.shSerial;
  w.ns = 0; w.nev = 0; w.evDone = true;
  Object.assign(c.ruin, real.ruin, { next: { ...real.ruin.next } });
  c.tick = real.tick; c.done = false; c.wonAt = -1; c.still = 0;
  c.brokenLeft = real.brokenLeft; c.brokenRight = real.brokenRight;
  c.live.length = 0; c.acted = 0;
}

/** One tick. What was fired in it lies in `world.sh*` until the next one, at the muzzle and with its speed. */
export function stepAhead(c: Combat): void {
  const w = c.world;
  w.shLive.fill(0, 0, w.ns);
  w.ns = 0;
  stepCombat(c);
  // (Alone it may find that everything is over; only the real battle decides that.)
  c.done = false;
}

/** A number for everything about a rig that its player could notice: equal numbers, equal rigs. NaN once its Core is lost. */
export function rigMark(c: Combat, seat: number): number {
  const w = c.world, r = c.rigOf[seat] ?? -1;
  if (r < 0 || w.rigAlive[r] === 0) return NaN;
  const run = c.runs.find((q) => q.seat === seat)!, j0 = w.rigJ0[r]!;
  let s = w.rigHp[r]! * 64 + run.fuel + (run.surged ? 0.3 : 0) + w.rigOut[r]! * 7 + w.rigBrace[r]! * 0.7 + w.rigDrive[r]! * 1.1 + (run.auto ? 0.17 : 0);
  for (let j = j0; j < w.rigJ1[r]!; j++) s += w.jx[j]! + w.jy[j]! * 1.3 + w.jvx[j]! * 0.03 + w.jvy[j]! * 0.07 + w.jPartWear[j]! * 5 + w.jFlags[j]! * 0.11 + c.offUntil[j]! * 0.013;
  for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) s += w.bWear[b]! * 3 + w.bBroken[b]!;
  for (const t of run.readyAt.values()) s += t * 0.019;
  for (const g of c.guards) if (g.seat === seat) s += g.used * 0.023 + g.shots * 0.37 + (g.held ? 0.41 : 0) + (g.dome >= 0 ? w.dLeft[g.dome]! * 0.05 : 0);
  return s;
}

/** Where a shell will be, tick by tick, until it meets the ground, `stops` says so, or `most` ticks are over: x, y, x, y ... from the muzzle on. */
export function shellWay(w: World, kind: number, x: number, y: number, vx: number, vy: number, most: number, stops: (x: number, y: number) => boolean): { points: number[]; ends: boolean } {
  const row = SHELLS[kind]!, dt = 1 / TICK_RATE, t = w.terrain, points = [x, y], wide = t ? t.w * CELL : Infinity;
  for (let i = 0; i < Math.min(most, row.life - 1); i++) {
    vx += w.wind * row.drift * dt;
    vy += w.gravity * row.drop * dt;
    const nx = x + vx * dt, ny = y + vy * dt, u = t ? rayGround(t, x, y, nx, ny) : -1;
    if (u >= 0) { points.push(x + (nx - x) * u, y + (ny - y) * u); return { points, ends: true }; }
    x = nx; y = ny;
    points.push(x, y);
    if (stops(x, y)) return { points, ends: true };
    if (y > w.killY || x < -400 || x > wide + 400) return { points, ends: true };
  }
  return { points, ends: false };
}

/** Lays one rig of a battle ahead over its place in a copy of the real world, for a picture of both. The lists of rows are made once: this runs every tick. */
export class Overlay {
  /** First joint and first beam of the rig in the real world and in the one ahead, and how many it has. */
  readonly j0: number; readonly b0: number; readonly mj: number; readonly mb: number; readonly nj: number; readonly nb: number;
  private readonly rows: { to: string; from: Row; at: number }[] = [];
  private readonly domes: { to: number; from: number }[] = [];
  private readonly from: World;
  constructor(ahead: Combat, real: Combat, readonly seat: number) {
    const w = this.from = ahead.world, o = real.world, r = real.rigOf[seat]!, q = ahead.rigOf[seat]!, all = w as unknown as Rows;
    this.j0 = o.rigJ0[r]!; this.b0 = o.rigB0[r]!; this.mj = w.rigJ0[q]!; this.mb = w.rigB0[q]!;
    this.nj = w.rigJ1[q]! - this.mj; this.nb = w.rigB1[q]! - this.mb;
    for (const k of JOINTS) if (k !== 'jpx' && k !== 'jpy') this.rows.push({ to: k, from: all[k]!.subarray(this.mj, this.mj + this.nj), at: this.j0 });
    for (const k of BEAMS) this.rows.push({ to: k, from: all[k]!.subarray(this.mb, this.mb + this.nb), at: this.b0 });
    for (const k of RIGS) this.rows.push({ to: k, from: all[k]!.subarray(q, q + 1), at: r });
    const own = ahead.guards.filter((g) => g.seat === seat);
    real.guards.filter((g) => g.seat === seat).forEach((g, i) => { if (g.dome >= 0) this.domes.push({ to: g.dome, from: own[i]!.dome }); });
  }
  lay(to: World): void {
    for (const { to: k, from, at } of this.rows) (to as unknown as Rows)[k]!.set(from, at);
    for (let j = 0; j < this.nj; j++) to.jBody[this.j0 + j] = this.from.jBody[this.mj + j]! - this.mj + this.j0;
    for (const d of this.domes) { to.dOn[d.to] = this.from.dOn[d.from]!; to.dFace[d.to] = this.from.dFace[d.from]!; }
  }
}
