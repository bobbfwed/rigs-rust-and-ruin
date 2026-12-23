// One battle: all plans at once in one physics world. This file turns orders into controls, runs the
// defences and the ruin, and knows when it is over. What comes after is in match.ts.

import {
  CALM_TICKS, COMBAT_TICKS, CORE_TOUGH, CRATE_REACH, CRUMBLE_TICKS, EMP_TICKS, FLAK_RANGE, FLAK_RELOAD, FLAK_SHOTS, FUEL_TANK, FUEL_THRUSTER, GLOW_TICKS, PARTS, RUIN_BEAM, RUIN_BEAM_STEP,
  RUIN_CORE, RUIN_CORE_STEP, SEALED_ROUNDS, SHELLS, SHUTTER_EARLY, SHUTTER_LOSS, SURGE_COST, VICTORY_TICKS, shellIndex,
} from './constants';
import { applyBuild, copyRig } from './build';
import { cosDeg, hash3, sinDeg } from './fixed';
import { copyGround, groundOf } from './ground';
import { mapById } from './maps';
import {
  EV, EV_STRIDE, F_DEAD, F_DEBRIS, F_RUBBLE, addDome, addRig, breakAway, createWorld, eject, fire, grounded, hop, jointOf, launch,
  noteCrate, noteSurge, rigTilt, setControls, shootDown, spendCore, step, leanTo, wearOutside,
} from './physics';
import type { World } from './physics';
import { findPlace, shapeOf } from './place';
import type { Placed } from './place';
import { checkPlan, inArc, wholeAngle } from './plan';
import { inside, moveRuin } from './ruin';
import { fuelCost } from './fuel';
import { near, noteSightings, seesNow, sightRange } from './sight';
import { TICK_RATE } from './types';
import type { Crate, Heard, JointKey, Known, MatchState, Order, Plan, Rig, Ruin } from './types';

/** A dome or flak gun during a battle. */
export interface Guard {
  kind: 'dome' | 'flak';
  seat: number;
  key: JointKey;
  joint: number;
  /** On until this tick. */
  until: number;
  /** Flak: shots left, and the tick from which it can shoot again. Dome: its number in the physics. */
  shots: number;
  ready: number;
  dome: number;
}

interface SeatRun {
  seat: number;
  orders: Order[];
  next: number;
  driveUntil: number;
  driveDir: number;
  braceUntil: number;
  tiltUntil: number;
  tiltTo: number;
  /** Jump fuel used so far, and whether the thrusters have pushed once in the air. */
  spent: number;
  airPush: boolean;
  /** Tick at which it last stood on the ground, and how far its Core has been from where it began (sideways). */
  footing: number;
  furthest: number;
  /** Tick at which the last order is over. */
  lastEnd: number;
}

/** A running battle. For drawing: `world` (with its events), `ruin`, `guards`. Not JSON, never sent. */
export interface Combat {
  readonly before: MatchState;
  readonly world: World;
  /** The rigs as they were built for this battle, and where they stand at its start; null for one that is out. */
  readonly rigs: (Rig | null)[];
  /** Index of each seat's rig in the world, or -1. */
  readonly rigOf: number[];
  readonly guards: Guard[];
  /** The ruin with its edges where they are at this tick. */
  readonly ruin: Ruin;
  tick: number;
  done: boolean;
  /** Tick at which each seat's Core was lost, or -1. */
  readonly lostAt: number[];
  /** Only one rig is in it (a rehearsal): it does not end because nobody else is left. */
  readonly solo: boolean;
  readonly runs: SeatRun[];
  /** By joint: switched off by an EMP shell until this tick. */
  readonly offUntil: Int32Array;
  /** Tick since which at most one Core is left, or -1. */
  wonAt: number;
  /** For how many ticks in a row nothing has moved. */
  still: number;
  brokenLeft: number;
  brokenRight: number;
  /** By seat: how far it sees, and until which tick everybody sees it because it gave itself away. */
  readonly range: number[];
  readonly glowUntil: number[];
  /** Where each viewer has last seen each rig, as in `MatchState.known`. */
  readonly known: (Known | null)[][];
  /** The last noise each viewer heard of each rig without seeing it. For the player only without the seat: see `heardAfter`. */
  readonly heard: (Heard | null)[][];
  /** Crates still on the ground, and by seat the worth of those picked up. */
  readonly crates: Crate[];
  readonly found: number[];
}

const SURGE = shellIndex('surge');
const RAIL = shellIndex('rail');
const HOWITZER = shellIndex('howitzer');
/** The ruin works in steps of this many ticks. */
const WEAR_EVERY = 6;
/** A rig counts as standing for this long after it last touched the ground. */
const FOOTING_TICKS = 10;
/** Nothing may have moved for this long before a battle ends: a rig at the top of its jump stands still for one tick, too. */
const STILL_TICKS = 12;

/** The other rigs that a player sees while planning: for finding a free place. */
function othersOf(state: MatchState, seat: number): Placed[] {
  return state.rigs.filter((r) => r.alive && r.seat !== seat && seesNow(state, seat, r.seat)).map((r) => ({ x: r.x, y: r.y, shape: shapeOf(r) }));
}

/** A place for a rig that looks like this, free of the ground and of the others, or null if there is none. */
function placeFor(state: MatchState, rig: Rig, others: readonly Placed[]): { x: number; y: number } | null {
  const now = inside(state.ruin, rig.x, rig.y);
  const then = inside(state.ruin.next, rig.x, rig.y);
  const ground = groundOf(state);
  const shape = shapeOf(rig);
  // Nobody is carried into the safe area, or out of it. Late in a match it can be too narrow for that.
  return findPlace(ground, shape, rig.x, rig.y, others, (x, y) => inside(state.ruin, x, y) === now && inside(state.ruin.next, x, y) === then)
    ?? (now ? findPlace(ground, shape, rig.x, rig.y, others) : null);
}

/** Where a rig will stand at the start of the battle once it looks like this: it may have to be lifted or shifted. */
export function standing(state: MatchState, rig: Rig, others: readonly Placed[] = othersOf(state, rig.seat)): { x: number; y: number } {
  return placeFor(state, rig, others) ?? { x: rig.x, y: rig.y };
}

export interface CombatOptions {
  /** Only this seat's rig takes part. */
  only?: number;
}

export function startCombat(state: MatchState, plans: readonly (Plan | null)[], options: CombatOptions = {}): Combat {
  const before = JSON.parse(JSON.stringify(state)) as MatchState;
  const n = before.rigs.length;
  const world = createWorld({ terrain: copyGround(groundOf(before)), seed: hash3(before.seed, before.round, 5), wind: before.wind });
  const known = before.rigs.map((_, v) => before.rigs.map((_r, s) => before.known?.[v]?.[s] ?? null));
  const c: Combat = {
    before, world, known, heard: before.rigs.map(() => before.rigs.map(() => null)),
    range: before.rigs.map(() => 0), glowUntil: before.rigs.map(() => 0),
    crates: (before.crates ?? []).map((k) => ({ ...k })), found: before.rigs.map(() => 0),
    rigs: before.rigs.map(() => null), rigOf: before.rigs.map(() => -1), lostAt: before.rigs.map(() => -1),
    guards: [], runs: [],
    ruin: { ...before.ruin, next: { ...before.ruin.next } },
    tick: 0, done: false, solo: options.only !== undefined,
    offUntil: new Int32Array(0), wonAt: -1, still: 0,
    // Until a side has broken for the first time, all its ground is still there.
    brokenLeft: before.carves.some((k) => k.shape === 'fall' && k.x2 >= k.x) ? before.ruin.left : 0,
    brokenRight: before.carves.some((k) => k.shape === 'fall' && k.x2 < k.x) ? before.ruin.right : mapById(before.map).w,
  };
  const orders: Order[][] = before.rigs.map(() => []);
  // Who stands first keeps their place if two rigs have grown into each other; that goes round. Everybody also
  // keeps clear of those who are not set down yet, as they stand now: so there is always room for the old shape.
  const placed: Placed[] = c.solo ? othersOf(before, options.only!) : [];
  const waiting = new Map<number, Placed>();
  if (!c.solo) for (const r of before.rigs) if (r.alive) waiting.set(r.seat, { x: r.x, y: r.y, shape: shapeOf(r) });
  for (let i = 0; i < n; i++) {
    const seat = (i + before.round) % n;
    const old = before.rigs[seat]!;
    if (!old.alive || (c.solo && seat !== options.only)) continue;
    const plan = plans[seat];
    const checked = plan ? checkPlan(before, seat, plan) : null;
    let rig = copyRig(old);
    if (checked?.ok) {
      const built = applyBuild(before, seat, checked.value.build);
      if (built.ok) rig = built.value;
      orders[seat] = checked.value.orders;
    }
    waiting.delete(seat);
    const others = [...placed, ...waiting.values()];
    let at = placeFor(before, rig, others);
    if (!at) {
      // What was built fits nowhere: the rig goes into the battle as it was, and keeps its money.
      rig = copyRig(old);
      at = standing(before, rig, others);
    }
    rig.x = at.x;
    rig.y = at.y;
    placed.push({ x: rig.x, y: rig.y, shape: shapeOf(rig) });
    c.rigs[seat] = rig;
    c.range[seat] = sightRange(rig);
  }
  for (let seat = 0; seat < n; seat++) {
    const rig = c.rigs[seat];
    if (!rig) continue;
    const r = addRig(world, rig);
    c.rigOf[seat] = r;
    let lastEnd = 0;
    for (const o of orders[seat]!) lastEnd = Math.max(lastEnd, o.at + ('len' in o ? o.len : 0) + (o.t === 'hop' ? 30 : 0));
    c.runs.push({ seat, orders: orders[seat]!, next: 0, driveUntil: 0, driveDir: 0, braceUntil: 0, tiltUntil: 0, tiltTo: 0, spent: 0, airPush: false, footing: 0, furthest: 0, lastEnd });
    for (const p of rig.parts) {
      if (p.kind !== 'dome' && p.kind !== 'flak') continue;
      const joint = jointOf(world, r, p.at);
      c.guards.push({ kind: p.kind, seat, key: p.at, joint, until: 0, shots: FLAK_SHOTS, ready: 0, dome: p.kind === 'dome' ? addDome(world, r, joint) : -1 });
    }
  }
  return { ...c, offUntil: new Int32Array(world.nj) };
}

/** Whether the part on this joint is there, still part of the rig, and not switched off. */
function works(c: Combat, joint: number): boolean {
  const w = c.world;
  return joint >= 0 && w.jPart[joint]! >= 0 && (w.jFlags[joint]! & (F_DEAD | F_DEBRIS)) === 0 && c.offUntil[joint]! <= c.tick;
}

/** Fires a weapon as an order says, its muzzle no further round than the rig's lie allows. */
function shoot(c: Combat, r: number, o: Extract<Order, { t: 'fire' }>): void {
  const w = c.world;
  const joint = jointOf(w, r, o.part);
  if (!works(c, joint) || w.rigOut[r] !== 0) return;
  const angle = inArc(o.angle, w.jPartFacing[joint]! + rigTilt(w, r), PARTS[w.jPart[joint]!]!.arc);
  if (fire(w, r, o.part, angle, o.power, o.fuse ?? 0) >= 0) glow(c, w.rigSeat[r]!);
}

/** A rig gives itself away. */
function glow(c: Combat, seat: number): void {
  c.glowUntil[seat] = c.tick + GLOW_TICKS;
}

/** The Core's own beam: strong, and it costs a part of the Core that no seal softens. */
function surge(c: Combat, r: number, angle: number): void {
  const w = c.world;
  if (w.rigHp[r]! * CORE_TOUGH <= SURGE_COST + 1) return;
  spendCore(w, r, SURGE_COST);
  noteSurge(w, r, angle);
  glow(c, w.rigSeat[r]!);
  const core = w.rigCore[r]!;
  const speed = SHELLS[SURGE]!.speed;
  launch(w, SURGE, w.jx[core]!, w.jy[core]!, cosDeg(angle) * speed, -sinDeg(angle) * speed, r, 0);
}

/** Thrusters of a seat that still work. */
function thrusters(c: Combat, seat: number): number {
  let n = 0;
  for (const p of c.rigs[seat]!.parts) if (p.kind === 'thruster' && works(c, jointOf(c.world, c.rigOf[seat]!, p.at))) n++;
  return n;
}

/** Jump fuel a seat has left in a running battle. A thruster that is lost takes its share with it. */
export function fuelNow(c: Combat, seat: number): number {
  const run = c.runs.find((r) => r.seat === seat);
  return run ? Math.max(0, FUEL_TANK + FUEL_THRUSTER * thrusters(c, seat) - run.spent) : 0;
}

/** A hop needs fuel and firm ground; with a thruster there is one push in the air. Otherwise nothing happens. */
function jump(c: Combat, run: SeatRun, r: number, o: Extract<Order, { t: 'hop' }>): void {
  const w = c.world;
  const loose = w.rigOut[r] !== 0;
  if (!loose) {
    if (fuelNow(c, run.seat) < fuelCost(o)) return;
    // (Driving over rough ground a rig is in the air every now and then: that is not flying yet.)
    if (c.tick - run.footing > FOOTING_TICKS) {
      if (run.airPush || thrusters(c, run.seat) === 0) return;
      run.airPush = true;
    }
  }
  if (!hop(w, r, o.angle, o.power, o.spin ?? 0)) return;
  run.spent += fuelCost(o);
  glow(c, run.seat);
}

function giveOrders(c: Combat): void {
  const w = c.world;
  for (const run of c.runs) {
    const r = c.rigOf[run.seat]!;
    if (w.rigAlive[r] === 0) continue;
    while (run.next < run.orders.length && run.orders[run.next]!.at <= c.tick) {
      const o = run.orders[run.next++]!;
      switch (o.t) {
        case 'drive': run.driveUntil = o.at + o.len; run.driveDir = o.dir; break;
        case 'brace': run.braceUntil = o.at + o.len; break;
        case 'hop': jump(c, run, r, o); break;
        case 'tilt':
          if (fuelNow(c, run.seat) < fuelCost(o) || w.rigOut[r] !== 0) break;
          run.spent += fuelCost(o);
          run.tiltUntil = o.at + o.len;
          run.tiltTo = o.to;
          break;
        case 'fire': shoot(c, r, o); break;
        case 'guard':
          for (const g of c.guards) if (g.seat === run.seat && g.key === o.part) g.until = o.at + o.len;
          break;
        case 'overcharge': surge(c, r, o.angle); break;
        case 'eject': if (eject(w, r, o.angle)) glow(c, run.seat); break;
      }
    }
    setControls(w, r, c.tick < run.driveUntil ? run.driveDir : 0, c.tick < run.braceUntil);
    leanTo(w, r, c.tick < run.tiltUntil ? run.tiltTo : null);
  }
}

/** Switches domes and lets flak guns shoot. */
function guard(c: Combat): void {
  const w = c.world;
  for (const g of c.guards) {
    const on = c.tick < g.until && works(c, g.joint) && w.rigAlive[c.rigOf[g.seat]!] !== 0;
    if (g.kind === 'dome') {
      w.dOn[g.dome] = on && w.dLeft[g.dome]! > 0 ? 1 : 0;
      if (on) w.dFace[g.dome] = wholeAngle(w.jPartFacing[g.joint]! + rigTilt(w, c.rigOf[g.seat]!));
      continue;
    }
    if (!on || g.shots <= 0 || c.tick < g.ready) continue;
    const x = w.jx[g.joint]!;
    const y = w.jy[g.joint]!;
    let best = -1;
    let bestD = FLAK_RANGE * FLAK_RANGE;
    for (let i = 0; i < w.ns; i++) {
      const kind = w.shKind[i]!;
      if (w.shLive[i] === 0 || w.shOwner[i] === c.rigOf[g.seat] || kind === RAIL || kind === SURGE) continue;
      const dx = w.shX[i]! - x;
      const dy = w.shY[i]! - y;
      const d = dx * dx + dy * dy;
      // Only what comes nearer.
      if (d < bestD && dx * w.shVX[i]! + dy * w.shVY[i]! < 0) { best = i; bestD = d; }
    }
    if (best < 0) continue;
    // A howitzer shell is big: it takes two shots.
    g.shots -= w.shKind[best] === HOWITZER ? 2 : 1;
    g.ready = c.tick + FLAK_RELOAD;
    shootDown(w, best, c.rigOf[g.seat]!, x, y);
  }
}

/** The edges close in: ground breaks off, and whatever is outside wears away. */
function ruin(c: Combat): void {
  const { before, world: w } = c;
  moveRuin(before.ruin, c.tick, c.ruin);
  // The two sides take turns, so no tick has to break both.
  if (c.ruin.kind === 'crumble') {
    if (c.tick % CRUMBLE_TICKS === 0) crumbleTo(c, c.ruin.left, c.brokenRight);
    else if (c.tick % CRUMBLE_TICKS === CRUMBLE_TICKS / 2) crumbleTo(c, c.brokenLeft, c.ruin.right);
  }
  if (c.tick % WEAR_EVERY === 0) {
    const part = WEAR_EVERY / TICK_RATE;
    wearOutside(w, c.ruin.left, c.ruin.right, c.ruin.floor, (RUIN_BEAM + RUIN_BEAM_STEP * (before.round - 1)) * part, (RUIN_CORE + RUIN_CORE_STEP * (before.round - 1)) * part);
  }
}

export function crumbleTo(c: Combat, left: number, right: number): void {
  const wide = mapById(c.before.map).w;
  const n = hash3(c.before.seed, 41, 7) & 0xffff;
  // Only from a little before the last break on: whatever lay beyond that is gone already.
  if (left > c.brokenLeft) breakAway(c.world, Math.max(0, Math.floor(c.brokenLeft) - 60), left, n);
  if (right < c.brokenRight) breakAway(c.world, Math.min(wide, Math.ceil(c.brokenRight) + 60), right, n + 2);
  c.brokenLeft = Math.max(c.brokenLeft, left);
  c.brokenRight = Math.min(c.brokenRight, right);
}

/** Notes where every rig stands, for its hops and for the winch after the battle. */
function follow(c: Combat): void {
  const w = c.world;
  for (const run of c.runs) {
    const r = c.rigOf[run.seat]!;
    if (w.rigAlive[r] === 0) continue;
    if (grounded(w, r)) run.footing = c.tick;
    run.furthest = Math.max(run.furthest, Math.abs(w.jx[w.rigCore[r]!]! - c.rigs[run.seat]!.x));
  }
}

/** What the events of a tick mean for the rules: who has been hit is seen, and EMP pulses switch parts off. */
function pulses(c: Combat): void {
  const w = c.world;
  for (let e = 0; e < w.nev; e++) {
    const o = e * EV_STRIDE;
    const kind = w.events[o]!;
    const x = w.events[o + 1]!;
    const y = w.events[o + 2]!;
    const r = w.events[o + 3]!;
    if (kind === EV.HIT || (kind === EV.CORE_HIT && w.events[o + 6]! >= 0)) glow(c, w.rigSeat[r]!);
    if (kind === EV.EXPLOSION || kind === EV.EMP) {
      for (const run of c.runs) {
        const i = c.rigOf[run.seat]!;
        if (x + r >= w.rigX0[i]! && x - r <= w.rigX1[i]! && y + r >= w.rigY0[i]! && y - r <= w.rigY1[i]!) glow(c, run.seat);
      }
    }
    if (kind !== EV.EMP) continue;
    for (let j = 0; j < c.offUntil.length; j++) {
      if (w.jPart[j]! >= 0 && (w.jx[j]! - x) * (w.jx[j]! - x) + (w.jy[j]! - y) * (w.jy[j]! - y) <= r * r) c.offUntil[j] = c.tick + EMP_TICKS;
    }
  }
}

/** Whoever comes up to a crate has it. Of two at the same moment, the nearer one. */
function pickUp(c: Combat): void {
  const w = c.world;
  for (let i = c.crates.length - 1; i >= 0; i--) {
    const k = c.crates[i]!;
    let who = -1;
    let best = Infinity;
    for (const run of c.runs) {
      const r = c.rigOf[run.seat]!;
      const core = w.rigCore[r]!;
      if (w.rigAlive[r] === 0 || !near(w.jx[core]!, w.jy[core]!, k.x, k.y, CRATE_REACH)) continue;
      const d = (w.jx[core]! - k.x) * (w.jx[core]! - k.x) + (w.jy[core]! - k.y) * (w.jy[core]! - k.y);
      if (d < best) { best = d; who = run.seat; }
    }
    if (who < 0) continue;
    c.found[who] = c.found[who]! + k.worth;
    c.crates.splice(i, 1);
    noteCrate(w, c.rigOf[who]!, k.x, k.y, k.worth);
  }
}

/**
 * A Core that has lost a good part of itself in one battle closes its shutters: for the rest of it the damage is that of a
 * sealed Core. So it takes more than one battle to finish somebody who came into it whole.
 */
function shutters(c: Combat): void {
  const w = c.world;
  const most = c.before.round <= SEALED_ROUNDS + 1 ? SHUTTER_EARLY : SHUTTER_LOSS;
  for (const run of c.runs) {
    const r = c.rigOf[run.seat]!;
    if (w.rigAlive[r] !== 0 && w.rigOut[r] === 0 && w.rigSealed[r] === 0 && c.rigs[run.seat]!.core - w.rigHp[r]! >= most) w.rigSealed[r] = 1;
  }
}

/** Nothing flies, and nothing but small stones moves faster than this. */
function quiet(w: World, speed: number): boolean {
  if (w.ns > 0) return false;
  for (let i = 0; i < w.nroot; i++) {
    const root = w.roots[i]!;
    if (w.bodyAwake[root] !== 0 && (w.jFlags[root]! & (F_RUBBLE | F_DEAD)) === 0 && w.bodyMoved[root]! > speed) return false;
  }
  return true;
}

function isOver(c: Combat): boolean {
  const w = c.world;
  let up = 0;
  let lastOrder = 0;
  let caught = false;
  const next = c.ruin.next;
  for (const run of c.runs) {
    const r = c.rigOf[run.seat]!;
    if (w.rigAlive[r] === 0) {
      if (c.lostAt[run.seat]! < 0) c.lostAt[run.seat] = c.tick;
      continue;
    }
    up++;
    lastOrder = Math.max(lastOrder, run.lastEnd);
    if (w.rigX0[r]! < next.left || w.rigX1[r]! > next.right || w.rigY1[r]! > next.floor) caught = true;
  }
  if (up <= (c.solo ? 0 : 1)) {
    if (c.wonAt < 0) c.wonAt = c.tick;
    if (c.tick >= c.wonAt + VICTORY_TICKS) return true;
  }
  if (c.tick >= COMBAT_TICKS + CALM_TICKS) return true;
  c.still = quiet(w, c.tick >= COMBAT_TICKS ? 12 : 2) ? c.still + 1 : 0;
  if (c.still < STILL_TICKS) return false;
  if (c.tick >= COMBAT_TICKS) return true;
  // Early, when nothing is left to happen: no order, no movement, and nobody whom the ruin will reach.
  return c.tick >= 60 && c.tick > lastOrder && !caught;
}

/** One tick. What happened is in `combat.world.events` afterwards. */
export function stepCombat(c: Combat): void {
  if (c.done) return;
  giveOrders(c);
  guard(c);
  ruin(c);
  if (c.tick % WEAR_EVERY === 0) {
    pickUp(c);
    noteSightings(c);
  }
  step(c.world);
  shutters(c);
  c.tick++;
  follow(c);
  pulses(c);
  if (isOver(c)) c.done = true;
}

export function combatDone(c: Combat): boolean {
  return c.done;
}
