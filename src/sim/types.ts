// The contract between the simulation and everything that uses it (interface, network, bots, drawing).
// Everything in here is plain JSON: it is sent between browsers, saved, and hashed.
//
// Axes: x to the right, y DOWN (the same as the canvas). Lengths are world units; time is ticks.

import type { MissionResult } from './missions/types';

/** Simulation ticks per second of combat. */
export const TICK_RATE = 60;
/** Distance between two neighbouring points of a rig's build grid, in world units. */
export const GRID = 10;
/** Side of one terrain cell, in world units. */
export const CELL = 2;
export const MAX_SEATS = 8;

/** What a beam is made of. Every structural thing in a rig is a beam between two joints. */
export type MaterialId = 'timber' | 'steel' | 'stone' | 'cable' | 'plate' | 'reactive';

/** Things bolted onto a joint. The tables with their numbers are in `constants.ts`. */
export type PartId =
  // getting around (every kind that rolls: `isWheel` in constants.ts)
  | 'wheel' | 'bigwheel' | 'giantwheel' | 'track' | 'thruster' | 'tank'
  // weapons
  | 'cannon' | 'scatter' | 'mortar' | 'drill' | 'railgun' | 'cluster' | 'howitzer' | 'emp'
  // defence
  | 'flak' | 'dome' | 'repair';

/**
 * A joint's place on the build grid, relative to the Core's centre, as one number (see `jointKey`).
 * A joint has no other identity: two beams that end at the same grid point share the joint.
 */
export type JointKey = number;

/** One beam. There is at most one beam between two joints; `a < b` always. */
export interface Beam {
  a: JointKey;
  b: JointKey;
  mat: MaterialId;
  /** Damage carried over from earlier rounds: 0 is new, 1 is destroyed. */
  wear: number;
  /**
   * Only on what is left of a beam that got a joint (`split`): the two ends of the whole one, the smaller key first. Every
   * further joint is measured against that line, so that a beam cannot be bent further and further.
   */
  line?: readonly [JointKey, JointKey];
}

/** One part. There is at most one part on a joint. */
export interface Part {
  at: JointKey;
  kind: PartId;
  /** Direction the part points when at rest, in whole degrees: 0 right, 90 up, 180 left, 270 down. */
  facing: number;
  wear: number;
}

/**
 * What sets a rig level again; one at a time, chosen while building. `gyro` comes with every cradle: free, holds the rig
 * level (or leaning) on the ground, slow, and weak for large rigs in the air. `jets` do the same much faster and for the
 * largest rigs, for a little fuel while they push. `legs` push it up out of a hole, but only from the ground, and are heavy.
 * Numbers: GEARS in constants.ts. (Balancing uses whatever there is, and the gyro of the cradle besides: `Plan.auto`.)
 */
export type GearId = 'gyro' | 'jets' | 'legs';
/** What can be tuned, a step at a time, for all wheels and tracks of a rig: speed and pull, or grip and climbing. */
export type TuneId = 'engine' | 'tread';

/** A rig as it stands between rounds. During combat the physics has its own form of it. */
export interface Rig {
  seat: number;
  alive: boolean;
  /** Where the Core's centre stands in the world. */
  x: number;
  y: number;
  /** 0 (destroyed) to 1. */
  core: number;
  credits: number;
  beams: Beam[];
  parts: Part[];
  /** Missing: the gyro. */
  gear?: GearId;
  /** Steps bought, 0 to TUNE_MOST. Missing: 0. */
  engine?: number;
  tread?: number;
  /** Only in missions: dead mass spread over the cradle. It cannot be taken off, and is worth nothing. */
  ballast?: number;
  /** Round in which the rig was knocked out; 0 while it is in play. */
  outRound: number;
  damageDealt: number;
  /** Money it got on top at the start of the match, because it began in a poor place. */
  extra?: number;
  /** What came in after the last battle, for the summary. */
  earned?: Earned;
  /**
   * It drove and got nowhere in the last battle, so the winch has pulled it a little way on; or it fell off
   * the map in the first rounds and was hauled back up to where it began.
   */
  winched?: true;
  /** How the rig was knocked out, and by which seat (-1: by nobody else). Only once it is out. */
  out?: { how: 'shot' | 'crash' | 'ruin' | 'fall'; by: number };
}

/** Income after a battle, item by item. `balance` is the extra for the underdog, or the upkeep (below 0) of the heaviest. */
export interface Earned {
  base: number;
  balance: number;
  damage: number;
  scrap: number;
  crates: number;
}

/** Where a rig was last seen, and in which round. */
export interface Known {
  x: number;
  y: number;
  round: number;
}

/** A noise from rigs too far away to be seen: from which side, how far (1 near, 2 far, 3 very far). Whose it was nobody can tell. */
export interface Heard {
  /** 1: from the right, the east. */
  dir: -1 | 1;
  /** 1: from much higher up, -1: from much further down. */
  up: -1 | 0 | 1;
  far: 1 | 2 | 3;
}

/** A crate of salvage on the ground: whoever drives up to it first has the money. */
export interface Crate {
  x: number;
  y: number;
  worth: number;
}

/** One hole in the ground. The terrain is always "map + seed + this list", never a saved bitmap. */
export interface Carve {
  /**
   * `blast` round crater, `bore` narrow shaft along an angle, `scoop` wide and shallow, `slot` thin line.
   * `fall`: all the ground from x (a side of the map) to x2 has broken off (maps that crumble); its r is 0.
   */
  shape: 'blast' | 'bore' | 'scoop' | 'slot' | 'fall';
  x: number;
  y: number;
  r: number;
  /** For `bore` and `slot`: the far end. Otherwise equal to x and y. */
  x2: number;
  y2: number;
  /** Seed of the ragged edge. */
  n: number;
}

/** How a map shrinks. `none` maps start to shrink only in sudden death. */
export type RuinKind = 'none' | 'storm' | 'crumble' | 'flood';

export interface Ruin {
  kind: RuinKind;
  /** The safe area now, in world units. */
  left: number;
  right: number;
  /** Everything below this height is under the flood (or out of the world). */
  floor: number;
  /** The safe area at the end of the coming combat, shown to the players while they plan. */
  next: { left: number; right: number; floor: number };
}

/** The gravity of a match: a row of `GRAVITIES` in constants.ts. */
export type GravityId = 'normal' | 'low' | 'heavy' | 'fickle' | 'fading';

export interface MatchState {
  v: 1;
  map: string;
  seed: number;
  /** The coming (or current) round, from 1. */
  round: number;
  over: boolean;
  /** Seat of the winner once `over`; -1 for a draw. With teams: the best placed of the winning team (see `winnerTeam`). */
  winner: number;
  /** By seat: its team, 0 or 1. Missing: everybody plays for themselves. */
  teams?: number[];
  /** With teams, once `over`: the team that won; -1 for a draw. */
  winnerTeam?: number;
  /** Live rounds: planning is only for building, and everybody drives and fires by hand in the battle (`LiveAct`). */
  live?: true;
  /** Which gravity the host has chosen. Missing: the normal one. What pulls in a round says `pullOf` (gravity.ts). */
  gravity?: GravityId;
  /** What a round pays is multiplied by this (one of `PAYOUTS`). Missing: 1. */
  payout?: number;
  /** Wind during the coming combat, shown to everyone while planning. Positive blows right. */
  wind: number;
  rigs: Rig[];
  carves: Carve[];
  ruin: Ruin;
  /** `known[viewer][seat]`: where that player last saw that rig. See sight.ts; missing: nobody has seen anybody. */
  known?: (Known | null)[][];
  /** `heard[viewer]`: noises of the last battle whose maker that player did not see. Each only once. */
  heard?: Heard[][];
  /** What still lies about. */
  crates?: Crate[];
  /**
   * The id of a mission of the campaign (missions/): this is no match but tries at that mission. `round` then only counts the tries; whatever
   * the rules ask of a round comes from the mission (`roundOf`). Seat 0 is the player.
   */
  mission?: string;
  /** Of a mission: what came of the last try. */
  last?: MissionResult;
}

export interface MatchSetup {
  map: string;
  seed: number;
  seats: number;
  startCredits?: number;
  /** By seat: its team, 0 or 1; both must have somebody. Missing: everybody plays for themselves. */
  teams?: number[];
  /** Live rounds instead of planned ones. */
  live?: true;
  /** Missing: the normal gravity. */
  gravity?: GravityId;
  /** One of `PAYOUTS`. Missing: 1. */
  payout?: number;
}

/** One change to a rig in the planning phase. A plan holds them in order; undo drops the last one. */
export type BuildOp =
  | { t: 'beam'; a: JointKey; b: JointKey; mat: MaterialId }
  | { t: 'cut'; a: JointKey; b: JointKey }
  /**
   * A joint in the middle of a beam: it becomes two of the same kind and wear, joined at `at`, a grid point on it or no
   * more than SPLIT_OFF beside it (see `Beam.line`). Costs nothing. What passes there already and ends at `at` hangs on that joint, too.
   */
  | { t: 'split'; a: JointKey; b: JointKey; at: JointKey }
  | { t: 'part'; at: JointKey; kind: PartId; facing: number }
  | { t: 'unpart'; at: JointKey }
  /** Mend one beam (`b` given) or one part. */
  | { t: 'mend'; a: JointKey; b?: JointKey }
  | { t: 'mendCore' }
  /** One more step for all wheels and tracks. */
  | { t: 'tune'; what: TuneId }
  /** Another device to get level with; it is paid for every time, the gyro is free. */
  | { t: 'gear'; to: GearId };

/** One bar on the timeline. `at` and `len` are in ticks from the start of the combat. */
export type Order =
  | { t: 'drive'; at: number; len: number; dir: -1 | 1 }
  /**
   * `angle` in whole degrees (as `Part.facing`), `power` 1 to 100. `spin` -100 to 100 (none: 0): the jets
   * push unevenly and turn the rig as it flies, clockwise above 0. Costs jump fuel, see fuel.ts. A rig that flies does not hop.
   */
  | { t: 'hop'; at: number; angle: number; power: number; spin?: number }
  /** Fires the thrusters for that long. They push along the rig's own upright, so a rig that leans flies to that side. */
  | { t: 'burn'; at: number; len: number }
  /**
   * Turns the rig to an angle and holds it there, also while it drives, brakes or flies. `to` in whole degrees
   * from upright, -90 to 90, clockwise above 0 (`Rehearsal.tilt` counts the other way round); 0 keeps it
   * upright, or stands it up. On the ground only gyro and side jets do it, in the air every rig can.
   */
  | { t: 'tilt'; at: number; len: number; to: number }
  /** Sets the rig level with the ground under it, once, by whatever gear it has. */
  | { t: 'level'; at: number }
  /** Digs the feet in: far less recoil and push. It may lie over a drive: the rig stands still for that long. */
  | { t: 'brace'; at: number; len: number }
  /** `fuse`: ticks after the shot at which the shell splits (cluster) or goes off in the air. */
  | { t: 'fire'; at: number; part: JointKey; angle: number; power: number; fuse?: number }
  /** Switches a dome or a flak gun on for a while. */
  | { t: 'guard'; at: number; len: number; part: JointKey }
  | { t: 'overcharge'; at: number; angle: number };

/**
 * What a player does while the battle runs. In planned rounds only the Core is steered by hand, and only once it is
 * out of its cradle; everything else follows the plan. `eject` throws it out (`angle` in whole degrees, as `Part.facing`).
 * `steer` holds until the next one: -100 (left) to 100. `jump` needs firm ground.
 * The rest only counts in a live match, by the same rules as the orders of the same kind: reload, jump fuel, arcs, time
 * of the defences, one overcharge (`surge`). What the rules do not allow at that moment does nothing.
 */
export type LiveAct =
  | { t: 'eject'; angle: number }
  | { t: 'steer'; x: number }
  | { t: 'jump'; angle: number; power: number }
  /** Holds until the next one. */
  | { t: 'drive'; dir: -1 | 0 | 1 }
  | { t: 'brace'; on: boolean }
  /** Level with the ground under it. Gyro and jets hold it so until `on` is false; the legs do it once for every `on`. */
  | { t: 'level'; on: boolean }
  /** Balancing, the button in a live battle: on until switched off, and it begins as the plan says. */
  | { t: 'auto'; on: boolean }
  /** As `to` of the order `tilt`; holds; null: let go. */
  | { t: 'lean'; to: number | null }
  | { t: 'hop'; angle: number; power: number; spin?: number }
  /** The thrusters: they burn until the next one. */
  | { t: 'burn'; on: boolean }
  | { t: 'fire'; part: JointKey; angle: number; power: number; fuse?: number }
  | { t: 'guard'; part: JointKey; on: boolean }
  | { t: 'surge'; angle: number };

/** A live act as the host has put it in order: it counts from the start of `tick`, in every browser. */
export interface LiveInput {
  tick: number;
  seat: number;
  act: LiveAct;
}

/** A place a rig is sent to in a planned round, in world units, and how many ticks it waits there. */
export interface Stop { x: number; y: number; wait: number }

/** Everything one player decides in one round. Kept secret by the host until all plans are in. */
export interface Plan {
  build: BuildOp[];
  orders: Order[];
  /** Planned rounds: the places its player clicked, from which the orders for moving were worked out. Only for that player's own screen; the battle ignores it. */
  stops?: Stop[];
  /**
   * Balancing is switched off for this battle; missing: on. While it is on, the rig is kept upright in the air and along the ground when it
   * lands and drives, by whatever it has. What its player does by hand goes first.
   */
  auto?: false;
}

/** `cost`, `left`: only for MONEY, what it would have cost and what there was. */
export type Refusal = { ok: false; code: string; message: string; cost?: number; left?: number };
export type Result<T> = { ok: true; value: T } | Refusal;

/** Grid point to key and back. The grid reaches 128 points to each side of the Core. */
export function jointKey(gx: number, gy: number): JointKey {
  return (gy + 128) * 256 + (gx + 128);
}
export function jointX(key: JointKey): number {
  return (key % 256) - 128;
}
export function jointY(key: JointKey): number {
  return Math.floor(key / 256) - 128;
}
