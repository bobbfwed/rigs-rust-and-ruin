// The rules of a mission of the campaign, on top of those of a live battle (combat.ts): the world it begins with, the
// things that lie about in it, and when it is won or lost. The missions themselves are data (missions/).
//
// Order of a tick: `beforeStep` lets things be taken and mines go off, by where everything was at the end of the last tick (so that
// their events belong to the tick that is drawn next), and moves what moves; then the physics; then `afterStep` counts what shells
// have hit and says whether the mission is won or lost.

import { startingRig } from './build';
import type { Combat } from './combat';
import { BEAM_HALF, CORE_HARDENS, CORE_HIT_MOST, CORE_R, CORE_SHELLS_LIVE, CORE_TOUGH, SHELLS, partIndex, shellIndex } from './constants';
import { groundOf } from './ground';
import { mapIdOf, missionById, missionMap, missionOf } from './missions/index';
import type { FirstRig, Mind, MissionDef, MissionResult, ThingDef, Zone } from './missions/types';
import { EV, F_DEAD, F_DEBRIS, addTarget, mineBlast, moveTarget, noteMission } from './physics';
import type { World } from './physics';
import { findPlace, shapeOf } from './place';
import type { Placed } from './place';
import { surfaceBelow } from './terrain';
import { TICK_RATE, jointKey } from './types';
import type { MatchState, Rig } from './types';

/** The player's seat and rig. */
export const PLAYER = 0;
/** Sizes of things that do not say their own. */
export const COG_R = 26;
export const LAMP_R = 16;
export const MINE_R = 12;
export const CAN_R = 18;
/** The Core has to stay in the zone for so many ticks. */
export const ZONE_TICKS = 30;
/** Where the Core has to arrive in its cradle, a try is lost so many ticks after it came out: nothing can win it any more. */
export const STRANDED_TICKS = 180;
/** Once it is won or lost the battle runs on for so long, so that one sees what has happened. */
export const AFTER_TICKS = 90;
/** The ruin wears rigs down as in this round of a match, if the mission says nothing. */
export const RUIN_ROUND = 8;

// --- the world at the start ------------------------------------------------------------------------

const facingOf = (a: number): number => ((Math.round(a) % 360) + 360) % 360;

/** The rig that a mission describes, for a seat; it stands nowhere yet. `right`: which way the first rig of a match looks. */
export function rigOfSpec(spec: FirstRig, seat: number, right = true): Rig {
  if (spec === 'starter') return startingRig(seat, right ? 40 : 140);
  const rig: Rig = { seat, alive: true, x: 0, y: 0, core: 1, credits: 0, beams: [], parts: [], outRound: 0, damageDealt: 0 };
  if (spec === 'bare') return rig;
  const sides = spec.mirror ? [1, -1] : [1];
  // (Both sides of one beam next to each other, or a beam that is its own mirror image: only once.)
  const seen = new Set<number>();
  const beam = (ax: number, ay: number, bx: number, by: number, mat: Rig['beams'][number]['mat'], twin: boolean): void => {
    const p = jointKey(ax, ay);
    const q = jointKey(bx, by);
    const id = Math.min(p, q) * 65536 + Math.max(p, q);
    if (twin && seen.has(id)) return;
    seen.add(id);
    rig.beams.push({ a: Math.min(p, q), b: Math.max(p, q), mat, wear: 0 });
  };
  for (const [ax, ay, bx, by, mat] of spec.beams) for (const s of sides) beam(ax * s + 0, ay, bx * s + 0, by, mat, s < 0);
  for (const [x, y, kind, facing = 90] of spec.parts) for (const s of sides) {
    if (s < 0 && x === 0) continue;
    rig.parts.push({ at: jointKey(x * s + 0, y), kind, facing: facingOf(s > 0 ? facing : 180 - facing), wear: 0 });
  }
  if (spec.gear && spec.gear !== 'gyro') rig.gear = spec.gear;
  if (spec.engine) rig.engine = spec.engine;
  if (spec.tread) rig.tread = spec.tread;
  if (spec.ballast) rig.ballast = spec.ballast;
  return rig;
}

/**
 * The state in which a mission is built for and tried, the same for every try but for the count of tries. A rig stands on the ground below its
 * point, or as near to that as it fits; without any ground there it is left at the point.
 */
export function createMission(id: string): MatchState {
  const def = missionById(id);
  if (!def) throw new Error(`There is no mission ${id}.`);
  const map = missionMap(mapIdOf(id))!;
  const whole = { left: 0, right: map.w, floor: map.h };
  const { ruin } = def.map;
  const state: MatchState = {
    v: 1, map: map.id, seed: def.seed >>> 0, round: 1, over: false, winner: -1,
    teams: [0, ...def.foes.map((f) => (f.friend ? 0 : 1))], live: true, wind: def.wind,
    rigs: [], carves: [], ruin: ruin ? { kind: ruin.kind, ...ruin.from, next: { ...ruin.to } } : { kind: 'none', ...whole, next: { ...whole } },
    mission: id,
  };
  const ground = groundOf(state);
  const placed: Placed[] = [];
  const put = (rig: Rig, x: number, y: number): void => {
    const shape = shapeOf(rig);
    const floor = surfaceBelow(ground, x, y);
    const at = findPlace(ground, shape, x, (floor < 0 ? y : floor) - shape.bottom, placed);
    rig.x = at?.x ?? Math.round(x) + 0;
    rig.y = at?.y ?? Math.round(y) + 0;
    placed.push({ x: rig.x, y: rig.y, shape });
    state.rigs.push(rig);
  };
  const mine = rigOfSpec(def.rig, PLAYER, def.start.x < map.w / 2);
  mine.credits = Math.max(0, Math.round(def.money));
  put(mine, def.start.x, def.start.y);
  def.foes.forEach((f, i) => {
    const right = f.facing === undefined ? f.x < def.start.x : facingOf(f.facing + 90) <= 180;
    put(rigOfSpec(f.rig, i + 1, right), f.x, f.y);
  });
  return state;
}

/** How the rig in a seat of a mission behaves; undefined for the player, and in a match. */
export function mindOf(state: MatchState, seat: number): Mind | undefined {
  return missionOf(state)?.foes[seat - 1]?.mind;
}

/** How long the battle of a mission lasts at most, in ticks. */
export const missionTicks = (def: MissionDef): number => Math.round(def.secs * TICK_RATE);

// --- how tough a Core is -----------------------------------------------------------------------------

/** What a cannon shell that strikes a bare Core does to it: its own hit, then its blast from the rim. */
const CANNON = SHELLS[shellIndex('cannon')]!;
const STRIKE = [CANNON.hit, CANNON.blastHit * (1 - CORE_R / CANNON.blastR)].map((d) => Math.min(CORE_HIT_MOST, (d * CORE_SHELLS_LIVE) / CORE_TOUGH));

/** So many of them destroy a whole one that takes `soft` times the usual, up to `most` + 1. */
function shellsFor(soft: number, most: number): number {
  let lost = 0;
  for (let n = 1; n <= most; n++) {
    for (const s of STRIKE) lost += ((s * CORE_HARDENS) / (CORE_HARDENS + lost)) * soft;
    if (lost >= 1) return n;
  }
  return most + 1;
}

/** What a Core has to take of every hit, as a multiple of the usual, to be gone after about so many direct cannon shells (`World.rigSoft`). */
export function softnessFor(hits: number): number {
  const n = Math.max(1, Math.round(hits));
  /** The least at which `most` of them are enough. */
  const least = (most: number): number => {
    let lo = 0;
    let hi = 64;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (shellsFor(mid, most) <= most) hi = mid;
      else lo = mid;
    }
    return hi;
  };
  // In the middle of all that give this number, so that a shell that does not strike quite square changes nothing.
  const enough = least(n);
  return n === 1 ? enough * 2 : (enough + least(n - 1)) / 2;
}

// --- while it runs -----------------------------------------------------------------------------------

/** A thing of the mission in a running battle. */
export interface ThingRun {
  readonly def: ThingDef;
  readonly r: number;
  /** Where it is now, and where it was at the previous tick. */
  x: number;
  y: number;
  px: number;
  py: number;
  /** Hits it can still take (all but lamps: 1). */
  left: number;
  /** The tick at which it was taken, shot to pieces or went off; -1: it is still there. */
  goneAt: number;
  /** Its number among the targets of the physics, or -1. */
  readonly target: number;
}

/** The running part of a mission (`Combat.mission`). For drawing: the things, and how far the goal has got. */
export interface MissionRun {
  readonly def: MissionDef;
  /** In the order of `def.things`. */
  readonly things: readonly ThingRun[];
  /** For the goals with a zone (`def.goal.zone`): for how many ticks in a row the Core, or every ward, has been in it; ZONE_TICKS win. */
  inZone: number;
  /** The tick at which the player's Core came out of its cradle, or -1. */
  outAt: number;
  /** Cores and lamps that still have to go for the goal `destroy`. */
  foesLeft: number;
  lampsLeft: number;
  /** Of what has to be brought: how many are still on the rig. */
  cargo: number;
  /** Beams and parts that the player's rig has lost so far. Counted only where a challenge asks for it, and only until the decision. */
  lost: number;
  /** So many of them it had; -1: nobody asks. */
  readonly had: number;
  /** The tick at which it was won or lost, or -1. */
  endAt: number;
  won: boolean;
  why: NonNullable<MissionResult['why']> | null;
  /** Rig whose loss decided it (a ward), or -1. */
  readonly me: number;
  lostRig: number;
  told: boolean;
}

/** Where a lamp is at the start of a tick. A pure function of the tick: to its other end in `secs`, and back. */
export function lampX(def: ThingDef, tick: number): number {
  return def.t === 'lamp' && def.path ? def.x + (def.path.x - def.x) * swing(def.path.secs, tick) : def.x;
}
export function lampY(def: ThingDef, tick: number): number {
  return def.t === 'lamp' && def.path ? def.y + (def.path.y - def.y) * swing(def.path.secs, tick) : def.y;
}
function swing(secs: number, tick: number): number {
  const f = (tick / Math.max(1, secs * TICK_RATE)) % 2;
  return f > 1 ? 2 - f : f;
}

/** Sets out the things of a mission in a battle that is about to start, and says how tough each Core is. Null: this is a match. */
export function startMission(before: MatchState, w: World, rigOf: readonly number[]): MissionRun | null {
  const def = missionOf(before);
  if (!def) return null;
  const me = rigOf[PLAYER]!;
  if (def.hits !== undefined) w.rigSoft[me] = softnessFor(def.hits);
  def.foes.forEach((f, i) => { w.rigSoft[rigOf[i + 1]!] = softnessFor(f.hits); });
  const things = def.things.map((t, i): ThingRun => {
    const r = t.t === 'cog' ? t.r ?? COG_R : t.t === 'lamp' ? t.r ?? LAMP_R : t.t === 'mine' ? MINE_R : CAN_R;
    const left = t.t === 'lamp' ? Math.max(1, Math.round(t.hits ?? 1)) : 1;
    const target = t.t === 'lamp' ? addTarget(w, i, t.x, t.y, r, left, me) : t.t === 'mine' ? addTarget(w, i, t.x, t.y, r, 1, -1) : -1;
    return { def: t, r, x: t.x, y: t.y, px: t.x, py: t.y, left, goneAt: -1, target };
  });
  const run: MissionRun = { def, things, inZone: 0, outAt: -1, foesLeft: 0, lampsLeft: 0, cargo: 0, lost: 0, had: def.cogs.some((k) => k.t === 'whole') ? pieces(w, me) : -1, endAt: -1, won: false, why: null, me, lostRig: -1, told: false };
  count(run, w, rigOf);
  run.inZone = 0;
  return run;
}

/** How many beams and parts a rig has that still belong to it. */
function pieces(w: World, rig: number): number {
  let n = 0;
  for (let b = w.rigB0[rig]!; b < w.rigB1[rig]!; b++) if (w.bBroken[b] === 0 && (w.jFlags[w.bA[b]!]! & (F_DEAD | F_DEBRIS)) === 0) n++;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) if (w.jPart[j]! >= 0 && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0) n++;
  return n;
}

/** Whether something of a rig that still belongs to it touches a circle: a joint with what is on it, a beam, or the Core, also a loose one. */
export function rigTouches(w: World, rig: number, x: number, y: number, r: number): boolean {
  if (w.rigAlive[rig] === 0 || x + r < w.rigX0[rig]! || x - r > w.rigX1[rig]! || y + r < w.rigY0[rig]! || y - r > w.rigY1[rig]!) return false;
  const { jx, jy, jr, jFlags, bA, bB, bBroken } = w;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((jFlags[j]! & (F_DEAD | F_DEBRIS)) !== 0) continue;
    const dx = jx[j]! - x;
    const dy = jy[j]! - y;
    const far = r + jr[j]!;
    if (dx * dx + dy * dy <= far * far) return true;
  }
  const near = (r + BEAM_HALF) * (r + BEAM_HALF);
  for (let b = w.rigB0[rig]!; b < w.rigB1[rig]!; b++) {
    const p = bA[b]!;
    if (bBroken[b] !== 0 || (jFlags[p]! & (F_DEAD | F_DEBRIS)) !== 0) continue;
    const ax = jx[p]!;
    const ay = jy[p]!;
    const ex = jx[bB[b]!]! - ax;
    const ey = jy[bB[b]!]! - ay;
    const len2 = ex * ex + ey * ey;
    // (The ends have been looked at already.)
    const f = len2 > 0 ? ((x - ax) * ex + (y - ay) * ey) / len2 : 0;
    if (f <= 0 || f >= 1) continue;
    const dx = ax + ex * f - x;
    const dy = ay + ey * f - y;
    if (dx * dx + dy * dy <= near) return true;
  }
  return false;
}

/** What the player's rig picks up, and what goes off. `fill`: puts so much jump fuel into the rig of a seat and says how much of that fitted. */
export function beforeStep(c: Combat, m: MissionRun, fill: (c: Combat, seat: number, units: number) => number): void {
  const w = c.world;
  if (m.endAt >= 0 && !m.told) {
    m.told = true;
    const core = w.rigCore[m.lostRig >= 0 ? m.lostRig : m.me]!;
    if (m.won) noteMission(w, EV.WON, w.jx[core]!, w.jy[core]!, m.me);
    else noteMission(w, EV.FAILED, w.jx[core]!, w.jy[core]!, m.me, WHY.indexOf(m.why!));
  }
  const { things } = m;
  for (let i = 0; i < things.length; i++) {
    const t = things[i]!;
    if (t.goneAt >= 0) continue;
    if (t.def.t === 'lamp') {
      if (!t.def.path) continue;
      t.px = t.x; t.py = t.y;
      t.x = lampX(t.def, c.tick + 1); t.y = lampY(t.def, c.tick + 1);
      moveTarget(w, t.target, t.x, t.y);
    } else if (t.def.t === 'mine') {
      let hit = w.tgLeft[t.target]! <= 0;
      for (let r = 0; r < w.nr && !hit; r++) hit = rigTouches(w, r, t.x, t.y, t.r);
      if (hit) { t.goneAt = c.tick; t.left = 0; w.tgLeft[t.target] = 0; }
    } else if (rigTouches(w, m.me, t.x, t.y, t.r)) {
      if (t.def.t === 'can') {
        // (A loose Core has no use for it, and a full tank leaves it for later.)
        const got = w.rigOut[m.me] === 0 ? fill(c, PLAYER, t.def.fuel) : 0;
        if (got <= 0) continue;
        noteMission(w, EV.CAN, t.x, t.y, m.me, i, got);
      } else noteMission(w, EV.COG, t.x, t.y, m.me, i);
      t.goneAt = c.tick;
      t.left = 0;
    }
  }
  // Only now, so that a mine that sets off its neighbours does so in the next tick, wherever they stand in the list.
  for (let i = 0; i < things.length; i++) {
    const t = things[i]!;
    if (t.def.t !== 'mine' || t.goneAt !== c.tick) continue;
    const power = t.def.power ?? 1;
    noteMission(w, EV.MINE, t.x, t.y, i, power);
    mineBlast(w, t.x, t.y, power);
  }
}

/** For the event FAILED, by number. */
const WHY: readonly NonNullable<MissionResult['why']>[] = ['core', 'time', 'ward', 'cargo'];

/** Whether the middle of the Core of a rig is in a zone. */
function within(w: World, rig: number, zone: Zone): boolean {
  const core = w.rigCore[rig]!;
  const x = w.jx[core]!;
  const y = w.jy[core]!;
  return w.rigAlive[rig] !== 0 && x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h;
}

/** How far the goal has got, for the rules and for the screen. */
function count(m: MissionRun, w: World, rigOf: readonly number[]): void {
  const { def } = m;
  const { goal } = def;
  if (goal.t === 'destroy') {
    m.foesLeft = 0;
    for (let i = 0; i < def.foes.length; i++) if (!def.foes[i]!.friend && !def.foes[i]!.extra && w.rigAlive[rigOf[i + 1]!] !== 0) m.foesLeft++;
    m.lampsLeft = 0;
    if (goal.lamps) for (let i = 0; i < m.things.length; i++) if (m.things[i]!.goneAt < 0 && goal.lamps.includes(m.things[i]!.def.id)) m.lampsLeft++;
  } else if (goal.t === 'reach') {
    const { zone, bring } = goal;
    if (bring) {
      const kind = partIndex(bring.part);
      m.cargo = 0;
      for (let j = w.rigJ0[m.me]!; j < w.rigJ1[m.me]!; j++) if (w.jPart[j] === kind && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0) m.cargo++;
    }
    m.inZone = (goal.loose === true || w.rigOut[m.me] === 0) && within(w, m.me, zone) ? m.inZone + 1 : 0;
  } else if (goal.t === 'escort') {
    let there = false;
    for (let i = 0; i < def.foes.length; i++) {
      if (!def.foes[i]!.ward) continue;
      there = within(w, rigOf[i + 1]!, goal.zone);
      if (!there) break;
    }
    m.inZone = there ? m.inZone + 1 : 0;
  }
}

/** Counts what shells have hit in this tick, and decides: what loses it goes before what wins it, and that goes before the clock. */
export function afterStep(c: Combat, m: MissionRun): void {
  const w = c.world;
  for (let i = 0; i < m.things.length; i++) {
    const t = m.things[i]!;
    if (t.def.t !== 'lamp' || t.goneAt >= 0) continue;
    t.left = Math.max(0, w.tgLeft[t.target]!);
    if (t.left === 0) t.goneAt = c.tick;
  }
  if (m.endAt >= 0) return;
  if (m.had >= 0) m.lost = Math.max(m.lost, m.had - pieces(w, m.me));
  count(m, w, c.rigOf);
  const { def } = m;
  const { goal } = def;
  if (w.rigAlive[m.me] === 0) return end(c, m, 'core');
  if (m.outAt < 0 && w.rigOut[m.me] !== 0) m.outAt = c.tick;
  for (let i = 0; i < def.foes.length; i++) {
    if (!def.foes[i]!.ward || w.rigAlive[c.rigOf[i + 1]!] !== 0) continue;
    m.lostRig = c.rigOf[i + 1]!;
    return end(c, m, 'ward');
  }
  if (goal.t === 'reach' && goal.bring && m.cargo < goal.bring.n) return end(c, m, 'cargo');
  if ((goal.t === 'reach' || goal.t === 'survive') && !goal.loose && m.outAt >= 0 && c.tick >= m.outAt + STRANDED_TICKS) return end(c, m, 'core');
  const late = c.tick >= missionTicks(def);
  if (goal.t === 'destroy' ? m.foesLeft + m.lampsLeft === 0 : goal.t === 'survive' ? late || c.tick >= goal.secs * TICK_RATE : m.inZone >= ZONE_TICKS) return end(c, m, null);
  if (late) end(c, m, 'time');
}

function end(c: Combat, m: MissionRun, why: MissionRun['why']): void {
  m.endAt = c.tick;
  m.why = why;
  m.won = why === null;
}

/** Whether what came of it has been on show long enough. */
export const missionOver = (c: Combat, m: MissionRun): boolean => m.endAt >= 0 && c.tick >= m.endAt + AFTER_TICKS;

/**
 * What came of a try. What is picked up or shot in the moment after the decision counts, too: it was done in this try. In a battle that is not
 * decided yet it is what it would be if it were given up now (no `why`).
 */
export function missionResult(c: Combat): MissionResult {
  const m = c.mission;
  if (!m) throw new Error('This battle is no try at a mission.');
  const { def } = m;
  const ticks = m.endAt >= 0 ? m.endAt : c.tick;
  const spent = Math.max(0, Math.round(def.money) - c.rigs[PLAYER]!.credits);
  const got = m.things.filter((t) => t.goneAt >= 0 && (t.def.t === 'cog' || t.def.t === 'lamp')).map((t) => t.def.id);
  const [a, b, d] = def.cogs.map((k) => {
    if (!m.won) return false;
    switch (k.t) {
      case 'time': return ticks <= k.secs * TICK_RATE;
      case 'money': return spent <= k.most;
      case 'whole': return m.lost === 0;
      case 'spare': return k.ids.every((id) => !got.includes(id));
      default: return k.ids.every((id) => got.includes(id));
    }
  });
  return { won: m.won, ...(m.why ? { why: m.why } : {}), ticks, spent, cogs: [m.won, a!, b!, d!], got };
}
