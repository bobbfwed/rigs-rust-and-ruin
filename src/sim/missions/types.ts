// What a campaign mission is, as data. The rules that play it are in mission.ts, the missions themselves in the files
// beside it (one each), and docs/campaign.md says how the parts work together.
//
// A mission is a live battle with rules of its own: seat 0 is the player, the other seats are foes and friends. World
// units, y down; grid points (gx, gy) count from the Core's centre in steps of GRID, y down as well.

import type { MapPiece } from '../terrain';
import type { GearId, MaterialId, PartId } from '../types';

/** A rig in short: beams as [gx, gy, gx, gy, material], parts as [gx, gy, kind, facing] (facing 90, up, if left out). */
export interface RigSpec {
  beams: readonly (readonly [number, number, number, number, MaterialId])[];
  parts: readonly (readonly [number, number, PartId, number?])[];
  gear?: GearId;
  engine?: number;
  tread?: number;
  /** Dead mass spread over the cradle, which nobody can take off (the bare Core in its cradle weighs 110, the rig of a match 290). A Core that is thrown out leaves it behind. */
  ballast?: number;
  /** Everything is there a second time on the other side (x to -x; facing too). What lies on the middle line is not doubled. */
  mirror?: true;
}
/** What stands there at the beginning: only the Core in its cradle, the rig every match starts with, or one drawn for the mission. */
export type FirstRig = 'bare' | 'starter' | RigSpec;

/**
 * How a foe or a friend behaves. All of them think in `src/bots/minds.ts` and act by live acts like a player.
 * `slack`: how badly it aims: its angle is off by up to so many degrees to each side, and its power by up to as many hundredths (5: about 80
 * units at a distance of 800). Below 2 it also aims ahead of whoever moves. `every`: seconds between two shots at least, all its guns together.
 * `range`: how far it notices somebody. It shoots at the nearest rig of the other side (`FoeDef.aims` can change that): a foe at the player, but also
 * at the player's friends, and a friend at the foes.
 */
export type Mind =
  /** Does nothing. */
  | { t: 'idle' }
  /** Stands there and shoots at the player. `crooked`: seconds between two shots, instead of `every`, once it does not stand level any more (what it stands on has given way, say). */
  | { t: 'turret'; range: number; slack: number; every: number; crooked?: number }
  /** Drives to and fro between two places and shoots at the player, if it has guns. */
  | { t: 'patrol'; x0: number; x1: number; range: number; slack: number; every: number }
  /** Flies to and fro between places, over and over, and shoots at the player, if it has guns. When the last of them is gone it lands and stays there. Its rig must fly. */
  | { t: 'flier'; stops: readonly (readonly [number, number])[]; range: number; slack: number; every: number }
  /**
   * Drives toward the player once it notices them, and shoots. `shoots`: only at whoever is no further away than this (left out: `range`), so that it can
   * come from far off in the dark without a shot that gives it away. `near`: with guns it stops so many units away from them (200 if left out).
   */
  | { t: 'chaser'; range: number; slack: number; every: number; shoots?: number; near?: number }
  /**
   * Drives to a place and stays there (a friend to be protected on its way, say). `wait`: seconds before it sets off. `keeps`: it stops while the
   * player is on the way in front of it and nearer than so many units, so that there is room to back up (left out: it drives up to them and pushes; so it does on the last 400 units in any case).
   */
  | { t: 'traveller'; x: number; wait: number; keeps?: number }
  /** A computer player of the normal game. */
  | { t: 'bot'; level: 'easy' | 'medium' | 'hard' };

export interface FoeDef {
  /** Shown to the player. */
  name: string;
  rig: RigSpec | 'starter';
  /** A point above the ground on which it stands. */
  x: number;
  y: number;
  /** Which way 'starter' looks: 0 right, 180 left. Left out: toward the player's start. (In a live battle guns swing over to the other side anyway.) */
  facing?: number;
  mind: Mind;
  /** About how many direct cannon shells its bare Core takes. (In a normal live battle about 41.) */
  hits: number;
  /** On the player's side: shots at it do harm all the same. With `ward` the mission is lost when its Core is. */
  friend?: true;
  ward?: true;
  /**
   * Whom it shoots at (a chaser: also whom it follows). Left out: the nearest rig of the other side. 'player': nobody else. 'ward': the nearest
   * ward, and only once none is left the nearest of all. Not for the mind `bot`, which chooses for itself, nor for friends.
   */
  aims?: 'player' | 'ward';
  /**
   * The page keeps it in the picture beside the player's rig as long as it lives, wherever both fit without the rig getting too small to steer.
   * For one big guardian that one shoots at from afar; of several only the first counts. The rules never read it.
   */
  inView?: true;
  /** Its Core does not have to be destroyed to win by `destroy`. */
  extra?: true;
  /**
   * Its jump fuel never runs short. Without it a flier is on the ground for two thirds of the time, because fuel comes back at less than half the
   * rate at which hovering burns it; more tanks only put that off (about 7 seconds in the air for each 120 units, for a small rig).
   * A rig that was built with tanks is only tireless as long as one of them is left: shot off its back, they are its end up there.
   */
  tireless?: true;
}

/** Things in the world that are no rigs. `id` is unique within the mission. */
export type ThingDef =
  /** A cog to pick up: any part of the player's rig, or the loose Core, that touches it takes it. `r` is 26 if left out. */
  | { t: 'cog'; id: string; x: number; y: number; r?: number }
  /**
   * Something to shoot: a lamp on the ground or in the air. A shell of the player that touches it goes off there and takes one of its `hits`
   * (1 if left out), and so does one that goes off beside it, so near that its blast reaches the lamp; no shell takes more than one. Shells of
   * others fly through it, and so do rigs. `r` is 16 if left out. With `path` it moves to and fro on the straight line between its place and
   * (path.x, path.y), `path.secs` seconds each way.
   */
  | { t: 'lamp'; id: string; x: number; y: number; r?: number; hits?: number; path?: { x: number; y: number; secs: number } }
  /** Goes off when any rig touches it (12 around its place), when a shell of anybody hits it, or in a blast. As strong as so many cannon shells that strike there (1 if left out). */
  | { t: 'mine'; id: string; x: number; y: number; power?: number }
  /** Jump fuel for the player's rig when it touches it (18 around its place). While the rig is full it stays there. */
  | { t: 'can'; id: string; x: number; y: number; fuel: number };

/** An upright rectangle: x, y is its upper left corner. */
export interface Zone { x: number; y: number; w: number; h: number }

/** What wins. */
export type Goal =
  /**
   * The middle of the Core is in the zone for half a second, in its cradle (`loose`: also without it). `bring`: and so many of these parts are still on the
   * rig and work (they are normally given with the first rig, and `keep` stops the player from selling them).
   */
  | { t: 'reach'; zone: Zone; loose?: true; bring?: { part: PartId; n: number } }
  /** Every ward has its Core in the zone for half a second, all at the same time, in its cradle or not. (That of the player may be anywhere.) A ward that is lost loses the mission. */
  | { t: 'escort'; zone: Zone }
  /** The Cores of all foes are gone (not those with `extra`), and all lamps named here are shot. */
  | { t: 'destroy'; lamps?: readonly string[] }
  /** The Core is still there after so many seconds, in its cradle (`loose`: also without it: it gets away from nearly everything), and every ward too. */
  | { t: 'survive'; secs: number; loose?: true };

/** What earns one more cog. All of them only count in a try that wins the mission; they add up over tries. */
export type Challenge =
  /** Won within so many seconds. */
  | { t: 'time'; secs: number }
  /** Won with a rig that cost no more than this. */
  | { t: 'money'; most: number }
  /** All these things (cogs) were picked up. */
  | { t: 'fetch'; ids: readonly string[] }
  /** All these lamps were shot. */
  | { t: 'shoot'; ids: readonly string[] }
  /** None of these lamps was shot. (Only the player's own shells can do that.) They are drawn as glass. */
  | { t: 'spare'; ids: readonly string[] }
  /** Won before the player's rig has lost any beam or part, whatever the cause. */
  | { t: 'whole' };

export interface MissionDef {
  /** Saved with the player's progress: never change it, never use it again. 's1m01' and so on. */
  id: string;
  /** The only direction the player gets. */
  title: string;
  /**
   * One short instruction under the title, at most BRIEF_MOST characters. Only where title, signs and picture do not say what is wanted (a new kind of goal,
   * say): what to do, never how.
   */
  brief?: string;
  /** One dry line that points the right way. Only on request, after some tries that failed. */
  hint: string;
  map: {
    w: number;
    h: number;
    pieces: MapPiece[];
    /**
     * What closes in during the battle: from `from` at the first second to `to` after `secs` seconds (left out: at the last one), and there it
     * stays. `wait`: it only begins to move after so many seconds, and `secs` counts from then on. `round`: it wears rigs down as hard as in that round of a match (8 if left out: a Core outside lasts about 20 seconds, deep
     * under water 7; in round 1 four times as long).
     */
    ruin?: { kind: 'storm' | 'flood'; from: { left: number; right: number; floor: number }; to: { left: number; right: number; floor: number }; wait?: number; secs?: number; round?: number };
  };
  /** Of the ground's roughness and of everything else that is drawn by lot. */
  seed: number;
  wind: number;
  /** The round of a match whose light it has: 1 the last of the sunset, 8 deep night. */
  light: number;
  /** Other rigs are only seen within sight, as in a match. Normally all are always seen. */
  dark?: true;
  /** A point above the ground on which the player starts. */
  start: { x: number; y: number };
  rig: FirstRig;
  /** The parts of the first rig cannot be taken off, nor the beams that alone hold them. (Its other beams can.) */
  keep?: true;
  money: number;
  /** What the shop has. `gears`, `tunes`: the panels "Level" and "Drive"; missing: not there. */
  mats: readonly MaterialId[];
  parts: readonly PartId[];
  gears?: readonly GearId[];
  tunes?: true;
  /** About how many direct cannon shells the player's bare Core takes. Missing: as in a normal live battle. */
  hits?: number;
  /**
   * So many times as fast as usual does the player's fuel come back while the rig stands on the ground: a whole number, 1 if left out. In flying missions
   * about 3, or most of a try is waiting. (In the air, and in the first second after a burn, nothing changes.)
   */
  refuel?: number;
  /** The battle is over after so many seconds (lost, unless the goal is to survive). */
  secs: number;
  foes: readonly FoeDef[];
  things: readonly ThingDef[];
  goal: Goal;
  /** The first cog is for winning; these are the second to the fourth. */
  cogs: readonly [Challenge, Challenge, Challenge];
}

/** The longest `MissionDef.brief`: it has to fit on one line of a phone. */
export const BRIEF_MOST = 60;

/** What came of one try. */
export interface MissionResult {
  won: boolean;
  /** Why not: the Core is lost (or has been out of its cradle for three seconds where it has to arrive in it), the time is up, a ward is lost, or what had to be brought is lost. */
  why?: 'core' | 'time' | 'ward' | 'cargo';
  /** Ticks until it was won or lost. */
  ticks: number;
  /** Money spent on the rig. */
  spent: number;
  /** Earned in this try: for winning, and for the three challenges. */
  cogs: [boolean, boolean, boolean, boolean];
  /** What was picked up and shot, also when the mission was lost. */
  got: string[];
}
