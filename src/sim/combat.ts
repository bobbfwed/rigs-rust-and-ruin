// One battle: all plans at once in one physics world. This file turns orders into controls, runs the
// defences and the ruin, and knows when it is over. What comes after is in match.ts.

import {
  AUTO_FUEL, CALM_TICKS, COMBAT_TICKS, CORE_JUMP_WAIT, CORE_LEAVES, CORE_SHELLS_LIVE, CORE_TOUGH, CRATE_REACH, CRUMBLE_TICKS, DOME_TICKS, EMP_TICKS, FLAK_RANGE, FLAK_RELOAD, FLAK_SHOTS, FLAK_TICKS, FUEL_PER_TANK, FUEL_REGEN, FUEL_RELIGHT, FUEL_REST, FUEL_TANK, GRAVITY, GEARS, GEAR_JETS, GEAR_LEGS, GLOW_TICKS, GYRO_TICKS, HOP_RELOAD, LANDING_LEAN, LANDING_TICKS, LEAP_WAIT, LIVE_HARM, LIVE_TICKS, PARTS, RUIN_BEAM, RUIN_BEAM_STEP,
  RUIN_CORE, RUIN_CORE_STEP, SHELLS, SURGE_COST, THRUST_FUEL, THRUST_MASS, VICTORY_TICKS, shellIndex,
} from './constants';
import { applyBuild, copyRig } from './build';
import { cosDeg, hash3, sinDeg } from './fixed';
import { gravityOf } from './gravity';
import { copyGround, groundOf } from './ground';
import { mapById } from './maps';
import { PLAYER, RUIN_ROUND, afterStep, beforeStep, missionOver, missionTicks, startMission } from './mission';
import type { MissionRun } from './mission';
import { missionOf, roundOf } from './missions/index';
import {
  EV, EV_STRIDE, F_DEAD, F_DEBRIS, F_RUBBLE, addDome, addRig, autoBalance, breakAway, burn, createWorld, eject, fire, grounded, holdLevel, hop, jointOf, knowsUp, launch, levelOnce,
  noteCrate, noteSurge, rigMass, rigTilt, setControls, setDown, rollCore, shootDown, spendCore, step, leanTo, wearOutside,
} from './physics';
import type { World } from './physics';
import { findPlace, shapeOf } from './place';
import type { Placed } from './place';
import { checkPlan, inArc, swungOver, wholeAngle } from './plan';
import { inside, moveRuin } from './ruin';
import { carries, fuelCost } from './fuel';
import { autopilot, newPilot, readLive } from './live';
import type { Pilot } from './live';
import { near, noteSightings, seesNow, sightRange } from './sight';
import { teamOf } from './teams';
import { solidAt, surfaceBelow } from './terrain';
import { TICK_RATE } from './types';
import type { Crate, Heard, JointKey, Known, LiveAct, LiveInput, MatchState, Order, PartId, Plan, Rig, Ruin } from './types';

/** A dome or flak gun during a battle. */
export interface Guard {
  kind: 'dome' | 'flak';
  seat: number;
  key: JointKey;
  joint: number;
  /** On until this tick (planned), or as long as it is switched on (live), and for how many ticks it has been on. */
  until: number;
  held: boolean;
  used: number;
  /** Flak: shots left, and the tick from which it can shoot again. Dome: its number in the physics. */
  shots: number;
  ready: number;
  dome: number;
}

/** What a seat does in a battle. */
export interface SeatRun {
  seat: number;
  orders: Order[];
  next: number;
  driveUntil: number;
  driveDir: number;
  braceUntil: number;
  tiltUntil: number;
  tiltTo: number;
  /** Until when the thrusters are to burn by the plan. */
  burnUntil: number;
  /**
   * Jump fuel in it, in sixtieths of a unit, so that what is used and what comes back in a tick are whole numbers; all that it
   * has used so far, in the same; the tick from which it comes back; the tanks it still has; and whether it has run dry
   * (thrusters and jets then wait for FUEL_RELIGHT).
   */
  fuel: number;
  spent: number;
  rests: number;
  tanks: number;
  dry: boolean;
  /** It uses up no fuel (some foes of missions), as long as one of the tanks is left that it was built with. */
  readonly tireless: boolean;
  /** So many times as fast as usual does fuel come back while it stands on the ground (`MissionDef.refuel`): 1, but for the player of some missions. */
  readonly refuel: number;
  /** Joints of the thrusters and of the tanks it was built with. */
  readonly thrusters: readonly number[];
  readonly drums: readonly number[];
  /** Tick at which thrusters burned last. */
  lit: number;
  /** The time is up, and the crew is setting it down: where its Core is to stand (null: wherever there is ground below). */
  landing: boolean;
  landAt: number | null;
  /** That place has been looked for. */
  sought: boolean;
  /** What held the rig when the time ran out, and goes on holding it until everything has come to rest: an angle, or level with the ground. */
  kept: { lean: number | null; level: boolean } | null;
  /** Tick at which it last stood on the ground, and how far its Core has been from where it began (sideways). */
  footing: number;
  furthest: number;
  /** Tick at which the last order is over. */
  lastEnd: number;
  /** By weapon: the tick from which it is loaded again. */
  readyAt: Map<JointKey, number>;
  surged: boolean;
  /** What is held by hand in a live match. */
  dir: number;
  brace: boolean;
  lean: number | null;
  burn: boolean;
  /** Level with the ground: held by hand (gyro, jets), until when by the plan, the last go of the legs, and until when one that could not start yet still may. */
  level: boolean;
  levelUntil: number;
  levelAt: number;
  levelWish: number;
  /** Balancing is switched on (`Plan.auto`, the act `auto`). */
  auto: boolean;
  /** Its last hop had a spin by hand, and it has not come down since: that is not to be meddled with. */
  spun: boolean;
  hopped: number;
  hopAt: number;
  /** Ticks driven, and the same with their direction (for the winch). */
  drove: number;
  droveTo: number;
  /** The Core out of its cradle: its player has taken it over, how it is steered, and when it last jumped. */
  taken: boolean;
  steer: number;
  jumpAt: number;
  /** A hop or jump by hand that could not start yet, and the last tick at which it still may. */
  wish: { act: Leap; until: number } | null;
  pilot: Pilot;
}

/** What a hand asks for and may have to wait for the ground. */
type Leap = Extract<LiveAct, { t: 'hop' | 'jump' }>;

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
  /** Live acts in the order in which they count, and how many of them have been carried out. */
  readonly live: LiveInput[];
  acted: number;
  /** In a try at a mission: its things, how far the goal has got, and whether it is won or lost. Null in a match, and in a rehearsal. */
  readonly mission: MissionRun | null;
}

const SURGE = shellIndex('surge');
const RAIL = shellIndex('rail');
const HOWITZER = shellIndex('howitzer');
/** The ruin works in steps of this many ticks. */
const WEAR_EVERY = 6;
/** Fuel is counted in so many parts of a unit. */
const PARTS_OF_FUEL = TICK_RATE;
/** A rig counts as standing for this long after it last touched the ground. */
const FOOTING_TICKS = 10;
/** Nothing may have moved for this long before a battle ends: a rig at the top of its jump stands still for one tick, too. */
const STILL_TICKS = 12;
/** ... or for this long while somebody steers a Core: they may just be thinking. */
const STEERED_TICKS = 180;

/** How long the battle of a round lasts. */
export function combatTicks(state: MatchState): number {
  const def = missionOf(state);
  if (def) return missionTicks(def);
  return state.live ? LIVE_TICKS : COMBAT_TICKS;
}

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
  const world = createWorld({ terrain: copyGround(groundOf(before)), seed: hash3(before.seed, roundOf(before), 5), wind: before.wind, gravity: gravityOf(before) });
  if (before.live) { world.harm = LIVE_HARM; world.coreHarm = CORE_SHELLS_LIVE; }
  const known = before.rigs.map((_, v) => before.rigs.map((_r, s) => before.known?.[v]?.[s] ?? null));
  const c: Combat = {
    before, world, known, heard: before.rigs.map(() => before.rigs.map(() => null)),
    range: before.rigs.map(() => 0), glowUntil: before.rigs.map(() => 0),
    crates: (before.crates ?? []).map((k) => ({ ...k })), found: before.rigs.map(() => 0), live: [], acted: 0, mission: null,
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
  const autos = before.rigs.map(() => true);
  // Who stands first keeps their place if two rigs have grown into each other; that goes round. Everybody also
  // keeps clear of those who are not set down yet, as they stand now: so there is always room for the old shape.
  const placed: Placed[] = c.solo ? othersOf(before, options.only!) : [];
  const waiting = new Map<number, Placed>();
  if (!c.solo) for (const r of before.rigs) if (r.alive) waiting.set(r.seat, { x: r.x, y: r.y, shape: shapeOf(r) });
  for (let i = 0; i < n; i++) {
    // (In a mission the others stand where they were put, and the player makes room for them.)
    const seat = before.mission === undefined ? (i + before.round) % n : i;
    const old = before.rigs[seat]!;
    if (!old.alive || (c.solo && seat !== options.only)) continue;
    if (before.mission !== undefined && seat !== PLAYER) {
      waiting.delete(seat);
      placed.push({ x: old.x, y: old.y, shape: shapeOf(old) });
      c.rigs[seat] = copyRig(old);
      c.range[seat] = sightRange(old);
      continue;
    }
    const plan = plans[seat];
    const checked = plan ? checkPlan(before, seat, plan) : null;
    let rig = copyRig(old);
    if (checked?.ok) {
      const built = applyBuild(before, seat, checked.value.build);
      if (built.ok) rig = built.value;
      orders[seat] = checked.value.orders;
      autos[seat] = checked.value.auto !== false;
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
    if (before.teams) world.rigTeam[r] = teamOf(before, seat);
    world.rigAuto[r] = autos[seat] ? 1 : 0;
    let lastEnd = 0;
    for (const o of orders[seat]!) lastEnd = Math.max(lastEnd, o.at + ('len' in o ? o.len : 0) + (o.t === 'hop' ? 30 : o.t === 'burn' ? 30 : o.t === 'level' ? GYRO_TICKS : 0));
    c.runs.push({
      seat, orders: orders[seat]!, next: 0, driveUntil: 0, driveDir: 0, braceUntil: 0, tiltUntil: 0, tiltTo: 0, burnUntil: 0, fuel: 0, spent: 0, rests: 0, tanks: 0, dry: false, tireless: seat !== PLAYER && missionOf(before)?.foes[seat - 1]?.tireless === true, refuel: (seat === PLAYER && missionOf(before)?.refuel) || 1, thrusters: jointsOf(world, r, rig, 'thruster'), drums: jointsOf(world, r, rig, 'tank'), lit: -Infinity, landing: false, landAt: null, sought: false, kept: null, footing: 0, furthest: 0, lastEnd,
      readyAt: new Map(), surged: false, dir: 0, brace: false, lean: null, burn: false, level: false, levelUntil: 0, levelAt: -Infinity, levelWish: -1, auto: autos[seat]!, spun: false, hopped: 0, hopAt: -HOP_RELOAD, drove: 0, droveTo: 0, taken: false, steer: 0, jumpAt: -Infinity, wish: null, pilot: newPilot(),
    });
    for (const p of rig.parts) {
      if (p.kind !== 'dome' && p.kind !== 'flak') continue;
      const joint = jointOf(world, r, p.at);
      c.guards.push({ kind: p.kind, seat, key: p.at, joint, until: 0, held: false, used: 0, shots: FLAK_SHOTS, ready: 0, dome: p.kind === 'dome' ? addDome(world, r, joint) : -1 });
    }
  }
  for (const run of c.runs) {
    run.tanks = run.drums.length;
    run.fuel = room(run);
  }
  return { ...c, offUntil: new Int32Array(world.nj), mission: c.solo ? null : startMission(before, world, c.rigOf) };
}

const jointsOf = (w: World, r: number, rig: Rig, kind: PartId): number[] => rig.parts.filter((p) => p.kind === kind).map((p) => jointOf(w, r, p.at));

/** Whether the part on this joint is there, still part of the rig, and not switched off. */
function works(c: Combat, joint: number): boolean {
  const w = c.world;
  return joint >= 0 && w.jPart[joint]! >= 0 && (w.jFlags[joint]! & (F_DEAD | F_DEBRIS)) === 0 && c.offUntil[joint]! <= c.tick;
}

/** Fires a weapon as an order says, its muzzle no further round than the rig's lie allows. */
function shoot(c: Combat, run: SeatRun, r: number, o: { part: JointKey; angle: number; power: number; fuse?: number }): void {
  const w = c.world;
  const joint = jointOf(w, r, o.part);
  if (!works(c, joint) || w.rigOut[r] !== 0) return;
  const facing = w.jPartFacing[joint]!, tilt = rigTilt(w, r);
  const angle = inArc(o.angle, c.before.live ? swungOver(facing, tilt, o.angle) : facing + tilt, PARTS[w.jPart[joint]!]!.arc);
  if (fire(w, r, o.part, angle, o.power, o.fuse ?? 0) < 0) return;
  run.readyAt.set(o.part, c.tick + PARTS[w.jPart[joint]!]!.reload);
  glow(c, run.seat);
}

/** A rig gives itself away. */
function glow(c: Combat, seat: number): void {
  c.glowUntil[seat] = c.tick + GLOW_TICKS;
}

/** The Core's own beam: strong, and it costs a part of the Core, always the same. */
function surge(c: Combat, run: SeatRun, r: number, angle: number): void {
  const w = c.world;
  if (run.surged || w.rigHp[r]! * CORE_TOUGH <= SURGE_COST + 1) return;
  run.surged = true;
  spendCore(w, r, SURGE_COST);
  noteSurge(w, r, angle);
  glow(c, run.seat);
  const core = w.rigCore[r]!;
  const speed = SHELLS[SURGE]!.speed;
  launch(w, SURGE, w.jx[core]!, w.jy[core]!, cosDeg(angle) * speed, -sinDeg(angle) * speed, r, 0);
}

/** What a rig can hold with the tanks it still has, in sixtieths of a unit. */
const room = (run: SeatRun): number => (FUEL_TANK + FUEL_PER_TANK * run.tanks) * PARTS_OF_FUEL;

/** Jump fuel a seat has in it at this moment of a battle. */
export function fuelNow(c: Combat, seat: number): number {
  const run = c.runs.find((r) => r.seat === seat);
  return run ? run.fuel / PARTS_OF_FUEL : 0;
}
/** The most it can hold now. A tank that is lost takes its room along, and its share of the fuel. */
export function fuelMost(c: Combat, seat: number): number {
  const run = c.runs.find((r) => r.seat === seat);
  return run ? room(run) / PARTS_OF_FUEL : 0;
}

/** Whether the thrusters that work at this moment carry a rig. */
function lifted(c: Combat, run: SeatRun, r: number): boolean {
  if (run.thrusters.length === 0 || c.world.rigOut[r] !== 0 || c.world.rigAlive[r] === 0) return false;
  let n = 0;
  for (const j of run.thrusters) if (works(c, j)) n++;
  return carries(n * THRUST_MASS, rigMass(c.world, r) * (c.world.gravity / GRAVITY));
}
/** Whether the rig of a seat flies right now: the button of the hop then burns its thrusters instead. */
export function flies(c: Combat, seat: number): boolean {
  const run = c.runs.find((r) => r.seat === seat);
  return run !== undefined && lifted(c, run, c.rigOf[seat]!);
}

/** Takes fuel (in sixtieths of a unit). `rest`: nothing comes back for a while after it. */
function use(c: Combat, run: SeatRun, much: number, rest: boolean): void {
  // (Its tanks are what keeps such a foe going: with the last of them gone it is like anybody else.)
  if (run.tireless && (run.drums.length === 0 || run.tanks > 0)) return;
  const got = Math.min(much, run.fuel);
  run.fuel -= got;
  run.spent += got;
  if (rest) run.rests = c.tick + FUEL_REST;
  if (run.fuel <= 0) run.dry = true;
}

/** After a tick: what the jets have used, what was in tanks that are gone, and what has come back. */
function refuel(c: Combat): void {
  const w = c.world;
  for (const run of c.runs) {
    const r = c.rigOf[run.seat]!;
    if (w.rigAlive[r] === 0) continue;
    if (run.drums.length > 0) {
      let left = 0;
      for (const j of run.drums) if (w.jPart[j]! >= 0 && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0) left++;
      if (left < run.tanks) {
        const was = room(run);
        run.tanks = left;
        run.fuel = Math.floor((run.fuel * room(run)) / was);
      }
    }
    if (w.rigWork[r] !== 0) use(c, run, GEARS[GEAR_JETS]!.fuel, false);
    else if (c.tick >= run.rests) run.fuel = Math.min(room(run), run.fuel + FUEL_REGEN * (c.tick - run.footing <= FOOTING_TICKS ? run.refuel : 1));
    if (run.fuel >= FUEL_RELIGHT * PARTS_OF_FUEL) run.dry = false;
  }
}

/** Puts fuel from outside into the tank of a rig, no more than fits, and says how much that was. In units. */
function fill(c: Combat, seat: number, units: number): number {
  const run = c.runs.find((q) => q.seat === seat);
  if (!run) return 0;
  const got = Math.min(Math.round(units * PARTS_OF_FUEL), room(run) - run.fuel);
  if (got <= 0) return 0;
  run.fuel += got;
  if (run.fuel >= FUEL_RELIGHT * PARTS_OF_FUEL) run.dry = false;
  return got / PARTS_OF_FUEL;
}

/** One go of the legs, if it can start now: from the ground, and only every so often. */
function goLevel(c: Combat, run: SeatRun, r: number): boolean {
  const w = c.world;
  if (w.rigGear[r] !== GEAR_LEGS || w.rigOut[r] !== 0 || c.tick < run.levelAt + GEARS[GEAR_LEGS]!.reload || c.tick - run.footing > FOOTING_TICKS || !levelOnce(w, r)) return false;
  run.levelAt = c.tick;
  return true;
}

/** A hop needs fuel and firm ground, and a rig that does not fly. Otherwise nothing happens. */
function jump(c: Combat, run: SeatRun, r: number, o: { angle: number; power: number; spin?: number }): boolean {
  const w = c.world;
  const cost = fuelCost({ t: 'hop', at: 0, angle: o.angle, power: o.power }) * PARTS_OF_FUEL;
  // (Driving over rough ground a rig is in the air every now and then: that is still standing.)
  if (w.rigOut[r] !== 0 || run.fuel < cost || c.tick - run.footing > FOOTING_TICKS || lifted(c, run, r)) return false;
  if (!hop(w, r, o.angle, o.power, o.spin ?? 0)) return false;
  use(c, run, cost, true);
  run.spun = (o.spin ?? 0) !== 0;
  run.hopped = c.tick;
  glow(c, run.seat);
  return true;
}

/**
 * Thrusters and turning, by hand or by the plan. `fire`: the thrusters are to burn; `to`: the angle to turn to, or null;
 * `level`: gyro or jets are to hold it level. Whoever flies and is let go comes upright by itself, also for a moment after a landing.
 */
function pilot(c: Combat, run: SeatRun, r: number, fire: boolean, to: number | null, level: boolean): void {
  const w = c.world;
  const air = c.tick - run.footing > FOOTING_TICKS;
  const lit = c.tick - run.lit <= LANDING_TICKS;
  const wings = (fire || air || lit) && lifted(c, run, r);
  let on = fire && wings && !run.dry;
  if (c.tick >= combatTicks(c.before)) {
    // The battle is over. Nobody shall pay for having been in the air at that moment: the crew sets the rig down, without fuel.
    on = air && wings;
    // (One after the other: looking for a place takes a few milliseconds.)
    if (on && !run.sought && c.tick >= combatTicks(c.before) + run.seat) {
      run.sought = true;
      run.landAt = landingPlace(c, run, r);
    }
    run.landing = on;
    if (on) setDown(w, r, run.landAt);
    // (Hung up on another rig it slips off sooner without them.)
    on &&= w.rigCling[r] === 0;
  } else if (on) {
    glow(c, run.seat);
  }
  const n = burn(w, r, on, c.offUntil, c.tick);
  if (n > 0) run.lit = c.tick;
  if (n > 0 && c.tick < combatTicks(c.before)) use(c, run, n * THRUST_FUEL, true);
  w.rigDry[r] = run.dry ? 1 : 0;
  w.rigFull[r] = run.fuel / room(run);
  // (What lies on its side when its thrusters burn does not get up for that.)
  const helped = !run.auto && to === null && !level && wings && (air || (lit && (w.rigAir[r]! > 0 || Math.abs(rigTilt(w, r)) <= LANDING_LEAN)));
  leanTo(w, r, helped ? 0 : to, helped);
  holdLevel(w, r, level);
  if (run.auto) balance(c, run, r, to === null && !level);
}

/** After a hop it cannot be down again within so many ticks. */
const LEAVES_TICKS = 20;
/** Leaning more than this, in degrees, a rig is stood up by its legs, if it has them. */
const LEGS_LEAN = 20;

/**
 * Balancing: by hand goes first (`free`), and a spin that a hop was given is left alone until it has landed. After the bell it
 * lifts nobody up any more who lies there: wrecks are to come to rest.
 */
function balance(c: Combat, run: SeatRun, r: number, free: boolean): void {
  const w = c.world;
  const on = c.tick === run.footing;
  if (run.spun && on && c.tick > run.hopped + LEAVES_TICKS) run.spun = false;
  const late = c.tick >= combatTicks(c.before) && on && w.rigAuto[r] !== 2 && Math.abs(rigTilt(w, r)) > STANDING;
  autoBalance(w, r, free && !run.spun && !late && !run.landing, run.fuel >= AUTO_FUEL * PARTS_OF_FUEL);
  // (The legs are for getting up, not for what is nearly up already.)
  if (w.rigAuto[r] === 2 && on && Math.abs(rigTilt(w, r) + w.rigSlope[r]!) > LEGS_LEAN) goLevel(c, run, r);
}

/** Under both halves of a rig that is set down there is ground no further than this below its lowest point: from the rim of an island it would tip off. */
const BOTH_FEET = 45;

/** Where a rig that is in the air when the time is up will stand: a free and level place, as the clean-up after the battle looks for one. */
function landingPlace(c: Combat, run: SeatRun, r: number): number | null {
  const w = c.world;
  if (w.terrain === null) return null;
  const core = (i: number): { x: number; y: number } => ({ x: w.jx[w.rigCore[i]!]!, y: w.jy[w.rigCore[i]!]! });
  const others: Placed[] = [];
  for (const other of c.runs) {
    const i = c.rigOf[other.seat]!;
    if (i === r || w.rigAlive[i] === 0 || w.rigOut[i] !== 0) continue;
    const at = core(i);
    others.push({ x: other.landAt ?? at.x, y: at.y, shape: shapeOf(c.rigs[other.seat]!) });
  }
  const ground = w.terrain;
  const { x, y } = core(r);
  const shape = shapeOf(c.rigs[run.seat]!);
  const firm = (px: number, py: number): boolean => [shape.left, shape.right].every((side) => {
    const g = surfaceBelow(ground, px + side * 0.6, py + shape.bottom - BOTH_FEET);
    return g >= 0 && g < py + shape.bottom + BOTH_FEET;
  });
  const next = c.ruin.next;
  const safe = inside(next, x, y);
  const at = findPlace(ground, shape, x, y, others, (px, py) => inside(next, px, py) === safe && firm(px, py)) ?? findPlace(ground, shape, x, y, others);
  if (!at) return null;
  // Not through a wall: then rather straight down.
  const dir = at.x > x ? 1 : -1;
  const front = dir > 0 ? shape.right : -shape.left;
  for (let d = 0; d <= (at.x - x) * dir + front; d += 16) {
    for (let up = shape.top; up < shape.bottom; up += 16) if (solidAt(ground, x + d * dir, y + up)) return null;
  }
  return at.x;
}

/** A jump of a Core that is out: whenever it has something to push off from (`grounded`). */
function coreJump(c: Combat, run: SeatRun, r: number, angle: number, power: number): boolean {
  const w = c.world;
  if (w.rigOut[r] === 0 || c.tick - run.footing > FOOTING_TICKS) return false;
  if (!hop(w, r, angle, power)) return false;
  leaves(c, run);
  glow(c, run.seat);
  return true;
}

/** The Core has left the ground by itself: that is no footing for the next jump, until it has come down again. */
function leaves(c: Combat, run: SeatRun): void {
  run.jumpAt = c.tick;
  run.footing = c.tick - FOOTING_TICKS - 1;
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
          run.tiltUntil = o.at + o.len;
          run.tiltTo = o.to;
          break;
        case 'burn': run.burnUntil = o.at + o.len; break;
        case 'level':
          if (w.rigGear[r] !== GEAR_LEGS) run.levelUntil = o.at + GYRO_TICKS;
          else if (!goLevel(c, run, r)) run.levelWish = c.tick + LEAP_WAIT;
          break;
        case 'fire': shoot(c, run, r, o); break;
        case 'guard':
          for (const g of c.guards) if (g.seat === run.seat && g.key === o.part) g.until = o.at + o.len;
          break;
        case 'overcharge': surge(c, run, r, o.angle); break;
      }
    }
    if (w.rigOut[r] !== 0) steerCore(c, run, r);
    else if (c.tick >= combatTicks(c.before)) settle(c, run, r);
    else if (c.before.live) holdControls(c, run, r);
    else {
      setControls(w, r, c.tick < run.driveUntil ? run.driveDir : 0, c.tick < run.braceUntil);
      pilot(c, run, r, c.tick < run.burnUntil, c.tick < run.tiltUntil ? run.tiltTo : null, c.tick < run.levelUntil);
    }
  }
}

/** A Core out of its cradle: by the hand of its player, or by itself as long as that has not touched it. */
function steerCore(c: Combat, run: SeatRun, r: number): void {
  const w = c.world;
  // (Whoever holds a direction already when it comes loose has it in hand.)
  if (run.steer !== 0) run.taken = true;
  setControls(w, r, 0, false);
  if (run.taken) rollCore(w, r, run.steer / 100);
  else autopilot(c, run, r, (angle, power) => coreJump(c, run, r, angle, power));
}

/** What is held by hand in a live match, for this tick, as long as there is time. (Its thrusters and what turns it: `pilot`.) */
function holdControls(c: Combat, run: SeatRun, r: number): void {
  const w = c.world;
  setControls(w, r, run.dir, run.brace);
  if (run.dir !== 0 && !run.brace) { run.drove++; run.droveTo += run.dir; }
  pilot(c, run, r, run.burn, run.lean, run.level);
}

/** No further over than this a rig counts as standing when the time runs out. */
const STANDING = 45;

/**
 * The time is up: nobody drives any more, and every rig on the ground stays where it is until everything has come to rest. Its brakes
 * are on, and what held it upright goes on doing so; whoever stood without that is held along the ground, as far as gyro or jets can.
 */
function settle(c: Combat, run: SeatRun, r: number): void {
  const w = c.world;
  const ground = c.tick - run.footing <= FOOTING_TICKS;
  if (run.kept === null || (c.tick % WEAR_EVERY === 0 && !knowsUp(w, r))) {
    const firm = ground && knowsUp(w, r);
    const lean = c.before.live ? run.lean : c.tick <= run.tiltUntil ? run.tiltTo : null;
    const level = c.before.live ? run.level : c.tick <= run.levelUntil;
    run.kept = { lean: firm ? lean : null, level: firm && lean === null && (level || Math.abs(rigTilt(w, r)) <= STANDING) };
  }
  setControls(w, r, 0, ground);
  // (Legs hold nothing, nor do jets without fuel: those are balanced like everybody else.)
  const holds = w.rigGear[r] !== GEAR_LEGS && (w.rigGear[r] !== GEAR_JETS || !run.dry);
  pilot(c, run, r, false, run.kept.lean, run.kept.level && holds);
}

/** Carries out the live acts that are due. */
function liveActs(c: Combat): void {
  while (c.acted < c.live.length && c.live[c.acted]!.tick <= c.tick) {
    const { seat, act } = c.live[c.acted++]!;
    const run = c.runs.find((q) => q.seat === seat);
    if (!run) continue;
    const r = c.rigOf[seat]!;
    if (c.world.rigAlive[r] !== 0) carryOut(c, run, r, act);
  }
  for (const run of c.runs) {
    const r = c.rigOf[run.seat]!;
    if (run.levelWish >= 0 && (c.tick > run.levelWish || c.world.rigAlive[r] === 0 || goLevel(c, run, r))) run.levelWish = -1;
    if (run.wish === null) continue;
    if (c.tick > run.wish.until || c.world.rigAlive[r] === 0 || leap(c, run, r, run.wish.act)) run.wish = null;
  }
}

/** A hop of the rig or a jump of the loose Core, by hand, if it can start at this moment. */
function leap(c: Combat, run: SeatRun, r: number, act: Leap): boolean {
  if (act.t === 'jump') return coreJump(c, run, r, act.angle, act.power);
  if (c.tick < run.hopAt + HOP_RELOAD || c.tick >= combatTicks(c.before) || !jump(c, run, r, act)) return false;
  run.hopAt = c.tick;
  return true;
}

/** Wheels bounce: whoever asks for a hop in just that moment gets it at the next touch of the ground. A Core in the air jumps the moment it lands, if it was asked just before. */
function askLeap(c: Combat, run: SeatRun, r: number, act: Leap): void {
  run.wish = leap(c, run, r, act) ? null : { act, until: c.tick + (act.t === 'jump' ? CORE_JUMP_WAIT : LEAP_WAIT) };
}

function carryOut(c: Combat, run: SeatRun, r: number, act: LiveAct): void {
  const w = c.world;
  switch (act.t) {
    case 'eject':
      if (!eject(w, r, act.angle)) return;
      leaves(c, run);
      run.taken = true;
      glow(c, run.seat);
      return;
    case 'steer':
      run.steer = act.x;
      if (w.rigOut[r] !== 0) run.taken = true;
      return;
    case 'jump':
      if (w.rigOut[r] === 0) return;
      run.taken = true;
      askLeap(c, run, r, act);
      return;
    default:
  }
  // The rest is for live rounds, for a rig that still holds its Core, and for as long as the round lasts.
  if (!c.before.live || w.rigOut[r] !== 0 || c.tick >= combatTicks(c.before)) return;
  switch (act.t) {
    case 'drive': run.dir = act.dir; break;
    case 'brace': run.brace = act.on; break;
    case 'level':
      if (w.rigGear[r] !== GEAR_LEGS) run.level = act.on;
      // (Letting go of the button does not call them off.)
      else if (act.on) run.levelWish = goLevel(c, run, r) ? -1 : c.tick + LEAP_WAIT;
      break;
    case 'auto': if (run.auto !== act.on) w.rigAuto[r] = act.on ? 1 : 0; run.auto = act.on; break;
    case 'lean': run.lean = act.to; break;
    case 'burn': run.burn = act.on; break;
    case 'hop': askLeap(c, run, r, act); break;
    case 'fire': if (c.tick >= (run.readyAt.get(act.part) ?? 0)) shoot(c, run, r, act); break;
    case 'guard': for (const g of c.guards) if (g.seat === run.seat && g.key === act.part) g.held = act.on; break;
    case 'surge': surge(c, run, r, act.angle); break;
    default:
  }
}

/** Hands a live act to the battle: it counts from the start of its tick, or of the next one if that has passed. */
export function giveLive(c: Combat, input: LiveInput): void {
  const act = readLive(input.act);
  if (!act || !Number.isInteger(input.tick) || !Number.isInteger(input.seat) || input.seat < 0 || input.seat >= c.before.rigs.length) return;
  const tick = Math.max(input.tick, c.tick);
  let at = c.live.length;
  while (at > c.acted && c.live[at - 1]!.tick > tick) at--;
  c.live.splice(at, 0, { tick, seat: input.seat, act });
}

/** Whether the Core of a seat sits in its cradle, is out of it, or is lost. */
export function coreState(c: Combat, seat: number): 'seated' | 'loose' | 'gone' {
  const r = c.rigOf[seat] ?? -1;
  if (r < 0 || c.world.rigAlive[r] === 0) return 'gone';
  return c.world.rigOut[r] !== 0 ? 'loose' : 'seated';
}

/** Whether a Core that is out could jump at this moment: it has something to push off from. */
export function jumpReady(c: Combat, seat: number): boolean {
  const run = c.runs.find((q) => q.seat === seat);
  return run !== undefined && coreState(c, seat) === 'loose' && c.tick - run.footing <= FOOTING_TICKS;
}

/** How far the gear that sets the rig level is ready: 0 to 1. The gyro always is, the jets while there is fuel, the legs have to load. */
export function levelReady(c: Combat, seat: number): number {
  const run = c.runs.find((q) => q.seat === seat);
  if (!run || coreState(c, seat) !== 'seated') return 0;
  const row = GEARS[c.world.rigGear[c.rigOf[seat]!]!]!;
  if (row.fuel > 0 && run.dry) return 0;
  return row.reload > 0 ? Math.max(0, Math.min(1, (c.tick - run.levelAt) / row.reload)) : 1;
}

/** Whether balancing is switched on for the rig of a seat. (Whether the rig has fallen over and is being righted at this moment: `world.rigAuto` is 2.) */
export function autoOn(c: Combat, seat: number): boolean {
  return c.runs.find((q) => q.seat === seat)?.auto ?? false;
}

/** Whether it is at it right now. (Turning in the air by hand is not that.) */
export function levelling(c: Combat, seat: number): boolean {
  if (coreState(c, seat) !== 'seated') return false;
  const w = c.world;
  const r = c.rigOf[seat]!;
  return w.rigLevelT[r]! > 0 && w.rigLean[r] === 0;
}

/** How far a weapon has loaded: 0 just fired, 1 ready. 0 as well if it is gone or switched off. */
export function loaded(c: Combat, seat: number, part: JointKey): number {
  const run = c.runs.find((q) => q.seat === seat);
  if (!run || coreState(c, seat) !== 'seated') return 0;
  const joint = jointOf(c.world, c.rigOf[seat]!, part);
  if (!works(c, joint)) return 0;
  const { reload } = PARTS[c.world.jPart[joint]!]!;
  const left = (run.readyAt.get(part) ?? 0) - c.tick;
  return left <= 0 || reload <= 0 ? 1 : Math.max(0, 1 - left / reload);
}

/** For how many ticks a dome or a flak gun can still be on in this battle. */
export function guardLeft(c: Combat, seat: number, part: JointKey): number {
  const g = c.guards.find((q) => q.seat === seat && q.key === part);
  return g && coreState(c, seat) === 'seated' && works(c, g.joint) ? Math.max(0, mostOn(g) - g.used) : 0;
}
const mostOn = (g: Guard): number => (g.kind === 'dome' ? DOME_TICKS : FLAK_TICKS);

/** Switches domes and lets flak guns shoot. */
function guard(c: Combat): void {
  const w = c.world;
  for (const g of c.guards) {
    const on = (c.tick < g.until || (g.held && g.used < mostOn(g) && c.tick < combatTicks(c.before))) && works(c, g.joint) && w.rigAlive[c.rigOf[g.seat]!] !== 0;
    if (on) g.used++;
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
  const def = missionOf(before);
  const secs = def?.map.ruin?.secs;
  const wait = def?.map.ruin?.wait;
  moveRuin(before.ruin, wait === undefined ? c.tick : Math.max(0, c.tick - wait * TICK_RATE), c.ruin, secs === undefined ? combatTicks(before) : Math.max(1, secs * TICK_RATE));
  // The two sides take turns, so no tick has to break both.
  if (c.ruin.kind === 'crumble') {
    if (c.tick % CRUMBLE_TICKS === 0) crumbleTo(c, c.ruin.left, c.brokenRight);
    else if (c.tick % CRUMBLE_TICKS === CRUMBLE_TICKS / 2) crumbleTo(c, c.brokenLeft, c.ruin.right);
  }
  if (c.tick % WEAR_EVERY === 0) {
    const part = WEAR_EVERY / TICK_RATE;
    const round = def ? def.map.ruin?.round ?? RUIN_ROUND : before.round;
    wearOutside(w, c.ruin.left, c.ruin.right, c.ruin.floor, (RUIN_BEAM + RUIN_BEAM_STEP * (round - 1)) * part, (RUIN_CORE + RUIN_CORE_STEP * (round - 1)) * part);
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
    if (grounded(w, r) && c.tick > run.jumpAt + CORE_LEAVES) run.footing = c.tick;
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
    if (kind === EV.EXPLOSION || kind === EV.EMP || kind === EV.TANK) {
      const wide = kind === EV.TANK ? w.events[o + 5]! : r;
      for (const run of c.runs) {
        const i = c.rigOf[run.seat]!;
        if (x + wide >= w.rigX0[i]! && x - wide <= w.rigX1[i]! && y + wide >= w.rigY0[i]! && y - wide <= w.rigY1[i]!) glow(c, run.seat);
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
  const time = combatTicks(c.before);
  const sides = new Set<number>();
  let steered = false;
  let lastOrder = 0;
  let caught = false;
  const next = c.ruin.next;
  for (const run of c.runs) {
    const r = c.rigOf[run.seat]!;
    if (w.rigAlive[r] === 0) {
      if (c.lostAt[run.seat]! < 0) c.lostAt[run.seat] = c.tick;
      continue;
    }
    sides.add(teamOf(c.before, run.seat));
    if (run.taken && w.rigOut[r] !== 0) steered = true;
    lastOrder = Math.max(lastOrder, run.lastEnd);
    if (w.rigX0[r]! < next.left || w.rigX1[r]! > next.right || w.rigY1[r]! > next.floor) caught = true;
  }
  if (c.mission) {
    afterStep(c, c.mission);
    return missionOver(c, c.mission);
  }
  if (sides.size <= (c.solo ? 0 : 1)) {
    if (c.wonAt < 0) c.wonAt = c.tick;
    if (c.tick >= c.wonAt + VICTORY_TICKS) return true;
  }
  if (c.tick >= time + CALM_TICKS) return true;
  c.still = quiet(w, c.tick >= time ? 12 : 2) ? c.still + 1 : 0;
  if (c.still < (steered ? STEERED_TICKS : STILL_TICKS)) return false;
  // (Whoever hangs still in the air at that moment is not at rest: first everybody has to be down.)
  if (c.tick >= time) return c.tick > time && !c.runs.some((run) => run.landing && w.rigAlive[c.rigOf[run.seat]!] !== 0 && w.rigOut[c.rigOf[run.seat]!] === 0);
  // In a live round somebody may do something at any moment.
  if (c.before.live) return false;
  // Early, when nothing is left to happen: no order, no movement, and nobody whom the ruin will reach.
  return c.tick >= 60 && c.tick > lastOrder && !caught;
}

/** One tick. What happened is in `combat.world.events` afterwards. */
export function stepCombat(c: Combat): void {
  if (c.done) return;
  liveActs(c);
  giveOrders(c);
  guard(c);
  ruin(c);
  if (c.mission) beforeStep(c, c.mission, fill);
  if (c.tick % WEAR_EVERY === 0) {
    pickUp(c);
    noteSightings(c);
  }
  step(c.world);
  c.tick++;
  follow(c);
  pulses(c);
  refuel(c);
  if (isOver(c)) c.done = true;
}

export function combatDone(c: Combat): boolean {
  return c.done;
}
