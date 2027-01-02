// The physics of a battle: rigs of beams and joints, the ground, shells and explosions.
// Deterministic: only + - * / and Math.sqrt, a fixed step, fixed orders of work.
//
// ---------------------------------------------------------------------------------------------
// INTERFACE (everything else in this file is internal)
//
//   createWorld({ map, seed, carves, wind })   a world on a map with all holes made so far (`gravity` too, if it is not the normal one)
//   createWorld({ floorY })                    a world with only a flat floor (tests, build screen)
//   addRig(world, rig) -> rig index            joints and beams from a `Rig` of types.ts
//   setControls(world, rig, drive, brace)      drive -1 / 0 / 1 and brace, kept until changed
//   hop(world, rig, angle, power)              jump jets; angle in whole degrees (0 right, 90 up)
//   eject(world, rig, angle)                   throws the Core out of its cradle
//   rollCore(world, rig, x)                    steers a Core that is out: -1 (left) to 1, kept until changed
//   fire(world, rig, jointKey, angle, power, fuse) -> shell index or -1
//   launch(world, shellKind, x, y, vx, vy, owner, fuse)   a shell from anywhere
//   explodeAt(world, x, y, shellKind, owner)   the blast and hole of a shell, without the shell
//   shootDown(world, shell, rig, x, y)         takes a shell out of the air (a flak gun at x, y did it)
//   breakAway(world, x, x2, n)                 all ground from a side of the map (x) to x2 falls
//   wearOutside(world, left, right, floor, beamPoints, corePoints)   the ruin at work outside an area
//   addDome(world, rig, joint) -> dome         a shield; switched and turned through dOn and dFace
//   addTarget(world, name, x, y, r, hits, by)  something for shells to hit that is no rig (lamps and mines of missions); moveTarget moves it
//   mineBlast(world, x, y, power)              the blast of a mine, as strong as so many cannon shells, and a shallow dent
//   rigTilt(world, rig)                        how far the cradle has turned, in whole degrees
//   leanTo(world, rig, to), holdLevel(world, rig, on)   gyro and side jets: to an angle, or level with the ground, kept until changed
//   autoBalance(world, rig, may, jets)         balancing all the time, asked before every tick (rigAuto)
//   levelOnce(world, rig)                      one go of the push-off legs, if the rig has them
//   setDown(world, rig, x)                     for one tick: brings a rig in the air down to the ground, softly at the end
//   burn(world, rig, on) -> how many burn      the thrusters, kept until changed; they push toward the top of the rig
//   step(world)                                one tick (1 / TICK_RATE seconds)
//   hashWorld(world) -> string                 a hash of everything; equal in every browser
//   restLoads(rig) -> { load, moved, stable }  settles one rig alone on a flat floor and returns the
//                                              load of each of rig.beams (1 to 3 milliseconds)
//   rigOutcome(world, index, rig)              what is left of a rig, in the form of types.ts
//   cradleKeys(), jointOf, rigMass             the cradle's eight grid points; small look-ups
//   addLooseJoint, addLooseBeam, pinJoint      bare trusses for tests and tools
//
// A rig's Core stands at grid point (0, 0). Around it the physics builds the cradle: eight joints at
// (+-2, +-2), (0, +-2), (+-2, 0) with eight beams around and eight spokes to the Core (material row
// MAT_CRADLE, not in rig.beams). Beams of the rig may start from those eight points, not from the
// Core itself. Fewer than two spokes left: the Core is out, and everything else of the rig is debris.
//
// Read-only arrays for drawing (never write to them). `n*` is how many entries are in use.
//   joints (nj):  jx, jy now; jpx, jpy at the previous tick; jr radius; jFlags (F_* bits);
//                 jRig owner (-1 for stones of fallen ground); jPart (row of PARTS or -1), jPartFacing
//   beams (nb):   bA, bB joint indices; bMat (row of MATERIALS); bWear 0..1; bBroken;
//                 bLoad = load / strength, smoothed: above 0 pulled, below 0 squeezed, 1 = breaking;
//                 bRig owner. A beam is debris if its joints carry F_DEBRIS.
//   shells (ns):  shLive, shX, shY, shPX, shPY, shKind (row of SHELLS), shOwner
//   rigs (nr):    rigCore (joint index of the Core), rigHp 0..1, rigFrom (rigHp at the start), rigOut (Core out of the
//                 cradle), rigAlive, rigDealt, rigGear (row of GEARS), rigLevelT (0, or how far getting level has got: 0..1; 1 while gyro or
//                 jets are at it), rigLevelDir (-1, 0, 1: which way it turns), rigBurn (1: thrusters burn; jThrust 0..1: how strongly each),
//                 rigAuto (balancing: 0 off, 1 on, 2 the rig leans far and is being righted now),
//                 and rigB0 + CRADLE_BEAMS = index of rig.beams[0]
//                 rigSoft (what hits take of its Core is so many times the usual; 1 in a match)
//   domes (nd):   dOn, dRig, dJoint (its middle), dFace (degrees), dLeft (points it can still swallow);
//                 radius DOME_R, DOME_HALF degrees to each side of dFace
//   events of the last tick (and of anything done since the tick before it): nev entries of
//                 EV_STRIDE numbers in `events`, see EV below.
//   newCarves: holes made since the world was created, to append to MatchState.carves.
//
// ---------------------------------------------------------------------------------------------
// HOW IT WORKS
// Joints are point masses and beams are springs between them, as stiff as their material. Each tick
// is cut into SUBSTEPS small steps. In a small step every joint first moves freely under gravity;
// then each beam in turn pulls or pushes its two joints back toward its length (the stiffer the
// beam and the lighter the joint, the more); then ground and rig-to-rig contacts push joints out and
// apply friction; and the speed of each joint is taken from how far it really moved. The sum of
// what a beam had to correct during a tick IS the force it carries: at rest it equals the load from
// statics. That force over the beam's strength is the load shown to the player. Joints are hinges,
// so only triangles hold a shape. The method cannot blow up: a correction never moves a joint
// further than the error it removes.
//
// Round that core:
// - A beam stretches 0.8% at its breaking load and is rigid beyond twice that: never a rubber band.
// - A beam over its strength first uses up a shock allowance (so a landing or a kick of recoil is
//   ridden out), then gathers wear tick by tick, loses strength as it wears, and snaps.
// - Once per tick every piece loses 3% of whatever its joints do beyond moving as one rigid thing
//   (flexing, swinging), and a piece standing on the ground a little of its rocking. Both only
//   take energy out; flying and tumbling as a whole are untouched.
// - A piece that has not moved for three quarters of a second sleeps until something disturbs it.
// - Wheels touch the ground through a soft tyre with a shock absorber, so all of them carry weight, keep their
//   grip, and run through a hole instead of bouncing out of it. Tracks whose joints share a beam are one belt.
//   A wheel's pull works along its struts as well, and that of the cradle along its underside: neither stays lying on the rim of a gap.
// - Shells are swept along their whole path of a tick, against beams as the beams moved.
// - Thrusters push at their own joints in every small step, along the line from the bottom of the cradle to its top: a lopsided pair
//   turns the rig and strains its beams. Gyro and jets turn the rig as one rigid thing and strain nothing.
// - A fuel tank that is destroyed goes up after the shells of the tick, through the same blast code, a few per tick.

import {
  BEAM_HALF, BOUNCE, BRACE_GRIP, BRACE_PUSH, CORE_BOUNCE, CORE_EJECT_SPEED, CORE_HARDENS, CORE_HIT_MOST, CORE_SHELLS, CORE_JUMP_SPEED, CORE_KNOCKS, CORE_MASS, CORE_R, CORE_ROLL_GRIP, CORE_ROLL_PUSH, CORE_ROLL_SPEED, CORE_TOUGH,
  CRACK_CAP, CRACK_RATE, DOME_HALF, DOME_R, DOME_SOAK, DROWN_DEPTH, DROWN_FACTOR, SHOCK_FREE, SHOCK_RECOVER, CRADLE_HALF, CRADLE_PULL, CRADLE_SPEED, FRICTION_GROUND, FRICTION_RIGS, GRAVITY, GROUND_MASS,
  AUTO_AIR, AUTO_LEAN, CEILING_FROM, CEILING_TO, GYRO_AIR, GYRO_AIR_RATE, GYRO_BRAKE, HOP_FULL_MASS, HOP_SPEED, HOP_SPIN, HOP_SPIN_MASS, HOP_TICKS, IMPACT_DAMAGE, IMPACT_SPEED, JOINT_MASS, JOINT_R, MATERIALS, MAT_CABLE,
  MAT_CRADLE, MAT_REACTIVE, MAX_SPEED, PARTS, PART_THRUSTER, REACTIVE_SPENT, SAMPLE_SPACING, SHELLS,
  SLEEP_SPEED, SLEEP_TICKS, STRAIN_AT_BREAK, SUBSTEPS, THRUSTER_PUSH, WEAR_WEAKENS,
  ENGINE_PULL, ENGINE_SPEED, GEARS, GEAR_GYRO, GEAR_JETS, GEAR_LEGS, JETS_RATE, JETS_STRENGTH, JETS_TIP, JETS_TIP_AIR, LEGS_TICKS, PARTS_MAX, PART_TANK, PART_TRACK, TREAD_GRIP, TREAD_PULL,
  TANKS_PER_TICK, TANK_BLAST, TANK_CATCHES, TANK_CORE_MOST, THRUST_DOWN, THRUST_MASS, THRUST_UP, TILT_RATE, TILT_STRENGTH, gearIndex, materialIndex, partIndex, pullLeft, shellIndex, squeezeLeft,
} from './constants';
import { atan2Deg, cosDeg, hash3, hashArray, hashHex, hashInt, makeHasher, makeRng, rngInt, sinDeg } from './fixed';
import type { Rng } from './fixed';
import { corePush } from './gravity';
import { fallAway } from './ground';
import { mapById } from './maps';
import { buildTerrain, carveTerrain, density, groundGap, rayGround, surfaceBelow } from './terrain';
import type { MapDef, Terrain } from './terrain';
import { CELL, GRID, TICK_RATE, jointKey, jointX, jointY } from './types';
import type { Beam, Carve, JointKey, Part, Rig } from './types';

// Bits of jFlags.
export const F_CORE = 1;
export const F_WHEEL = 2;
/** A foot of the cradle: creeps along when the rig drives. */
export const F_FOOT = 4;
/** No longer connected to its Core. */
export const F_DEBRIS = 8;
/** Gone: not simulated, not drawn. */
export const F_DEAD = 16;
/** A stone from ground that came loose. */
export const F_RUBBLE = 32;
/** A wheel that is a track. */
export const F_TRACK = 64;

/** Beams of the cradle come first in every rig: 8 around, 8 spokes to the Core. */
export const CRADLE_BEAMS = 16;

/**
 * Events of a tick, each EV_STRIDE numbers: kind, x, y, then five values:
 *   HIT         rig, beam (-1: none), damage as wear, attacker rig, 0 shell / 1 collision
 *   EXPLOSION   radius, shell kind, owner
 *   SNAP        rig, beam, cause (0 load, 1 shell, 2 blast, 3 collision, 4 ruin), material
 *   CARVE       x0, y0, x1, y1 of the changed rectangle, index in newCarves
 *   LANDING     rig, speed
 *   CORE_HIT    rig, damage (share of a whole Core), what is left, attacker rig
 *   CORE_OUT    rig
 *   CORE_LOST   rig, cause (0 destroyed, 1 fell out of the world, 2 ruin), by which rig (-1: none), shell kind
 *   PART_LOST   rig, joint, part kind
 *   GROUND_FALL cells that crumbled
 *   EMP         radius, owner
 *   SPLIT       shell kind
 *   SHIELD      dome, points swallowed, points left (0: it has gone out); x, y on the shield
 *   FLAK        rig, gun x, gun y, shell kind; x, y where the shell was
 *   CRATE       rig, worth; a crate picked up
 *   SURGE       rig, angle; an overcharged Core fires its beam (a shell of kind 'surge')
 *   TANK        rig, how full it was (0 to 1), radius, by which rig (-1: none); a fuel tank goes up (no EXPLOSION comes with it)
 * Only in missions; "thing" is the index in MissionDef.things and in Combat.mission.things:
 *   COG         rig, thing; a cog picked up
 *   LAMP_HIT    thing, hits it can still take (above 0), by which rig
 *   LAMP_OUT    thing, by which rig; a lamp shot to pieces
 *   MINE        thing, as strong as how many cannon shells; it goes off (an EXPLOSION, and mostly a CARVE, come with it)
 *   CAN         rig, thing, how much fuel went in; a can picked up
 *   WON         rig of the player; x, y: its Core
 *   FAILED      rig of the player, why (0 the Core is lost, 1 time, 2 a ward is lost, 3 the cargo is lost); x, y: the Core, or that of the ward
 */
export const EV = {
  HIT: 1, EXPLOSION: 2, SNAP: 3, CARVE: 4, LANDING: 5, CORE_HIT: 6, CORE_OUT: 7, CORE_LOST: 8, PART_LOST: 9,
  GROUND_FALL: 10, EMP: 11, SPLIT: 12, SHIELD: 13, FLAK: 14, SURGE: 15, CRATE: 16, TANK: 17,
  COG: 18, LAMP_HIT: 19, LAMP_OUT: 20, MINE: 21, CAN: 22, WON: 23, FAILED: 24,
} as const;
export const EV_STRIDE = 8;
const EV_MAX = 512;

/** How a Core was lost (World.rigLost). */
export const LOST = { SHOT: 1, CRASH: 2, RUIN: 3, FALL: 4 } as const;
/** Row of World.dealtBy for damage done by running into someone; the rows before it are SHELLS. */
export const BY_CRASH = SHELLS.length;
/** ... and by fuel tanks that went up. */
export const BY_TANK = SHELLS.length + 1;
const MAX_DOMES = 64;
const CANNON = shellIndex('cannon');
/** Bit of bFlags: a beam between two tracks, which carries one belt from the one to the other. */
const B_BELT = 8;
/** ... one that ends at a wheel or a track, and how much it damps: this many times what its spring does to a stretch of the same size within a small step. */
const B_STRUT = 16;
const STRUT_DAMP = 8;

const DT = 1 / TICK_RATE;
const H = DT / SUBSTEPS;
const INV_H = 1 / H;
const MAX_RIGS = 32;
const MAX_THRUSTERS = MAX_RIGS * PARTS_MAX;
const MAX_SHELLS = 256;
const MAX_PAIRS = 8192;
/** The ground never pushes a joint further than this in one small step, so nothing pops out fast. */
const GROUND_PUSH = 0.6;
const PAIR_PUSH = 0.25;
const PAIR_SAMPLE_MIN = 36;
const LAND_SPEED = 110;
const RUBBLE_R = 3.5;
const RUBBLE_LIFE = 420;
/** Share of a joint's motion against its rig as a whole (flexing, swinging) that is lost each tick. */
const INNER_FRICTION = 0.03;
/** How much of full throttle the engine gains or loses per tick. */
const THROTTLE_STEP = 0.05;
/** How far a tyre gives before the wheel is hard on the ground: a share of its radius, at most TYRE_MOST; and how soft it is over that distance. */
const TYRE_GIVE = 0.375;
const TYRE_MOST = 4;
const TYRE_SOFT = 40;
/**
 * How hard it resists being pressed in fast (force per unit of speed): the shock absorber. Without it a rig that met the far
 * side of a small hole was thrown up like a steel ball, came down on its nose, and that was what held rigs up.
 */
const TYRE_DAMP = 10000;
/** The cradle takes up this share of the engine's kick, which lifts the nose of a rig. All of it, and wheels in front lose their footing. */
const KICK_TAKEN = 0.5;
/** Pull of one contact point of a belt, as a share of that of a track. */
const BELT_PULL = 0.25;
/** Turning (radians per second) that a piece standing on the ground loses each tick. */
const SPIN_GRIND = 0.0025;

export interface WorldSetup {
  map?: MapDef | string;
  seed?: number;
  carves?: readonly Carve[];
  wind?: number;
  /** What pulls everything down, units per second squared. Missing: `GRAVITY`. */
  gravity?: number;
  /** A flat floor at this height, instead of or as well as a map. */
  floorY?: number;
  /** Ground that is already built (it will be changed by holes). */
  terrain?: Terrain;
}

export interface World {
  terrain: Terrain | null;
  floorY: number;
  /** Below this height everything is lost. */
  killY: number;
  wind: number;
  /** What pulls everything down, units per second squared. The same all through a battle; strength is reckoned with `GRAVITY`, whatever pulls. */
  gravity: number;
  tick: number;
  rng: Rng;
  /** Build screen test: no breaking, no sleeping, extra damping. */
  calm: boolean;
  calmPeak: number;
  /**
   * It only looks ahead for the player at this screen (ahead.ts) and shares its ground with the real battle: nothing in it makes a hole,
   * and shells fired in it stay at the muzzle.
   */
  ahead: boolean;

  nj: number;
  jx: Float64Array; jy: Float64Array;
  jpx: Float64Array; jpy: Float64Array;
  jsx: Float64Array; jsy: Float64Array;
  jvx: Float64Array; jvy: Float64Array;
  /** 1 / mass; 0 for a joint that is pinned in place. */
  jw: Float64Array;
  jm: Float64Array;
  jr: Float32Array;
  jFlags: Uint8Array;
  jRig: Int16Array;
  jKey: Int32Array;
  jPart: Int8Array;
  jPartWear: Float32Array;
  jPartFacing: Int16Array;
  /** For a wheel or a track, tuning included: how fast it drives, its pull (as the mass it could lift) and its grip. */
  jSpeed: Float32Array;
  jPull: Float32Array;
  jGrip: Float32Array;
  /** For a thruster: how strongly it burns, 0 to 1, and whether it is to. */
  jThrust: Float64Array;
  jLit: Uint8Array;
  jLife: Int32Array;
  /** The connected piece a joint belongs to: index of its lowest joint. */
  jBody: Int32Array;

  // Per connected piece, at the index of its lowest joint.
  bodyX0: Float64Array; bodyY0: Float64Array; bodyX1: Float64Array; bodyY1: Float64Array;
  bodySpeed: Float64Array;
  bodyMass: Float64Array;
  // Centre, its speed and the turning rate of each piece, for the inner friction.
  bodyCx: Float64Array; bodyCy: Float64Array; bodyVx: Float64Array; bodyVy: Float64Array; bodySpin: Float64Array; bodyInertia: Float64Array;
  /** What the pull of the wheels did in this tick to turn the piece (nose up or down). */
  bodyKick: Float64Array;
  bodyAwake: Uint8Array;
  bodyStill: Int32Array;
  bodyHot: Uint8Array;
  /** 1 if the piece touched the ground in this tick. */
  bodyTouch: Uint8Array;
  /** The furthest any of its joints moved over the last whole tick, as a speed. */
  bodyMoved: Float64Array;
  roots: Int32Array;
  nroot: number;
  // Scratch for working out which pieces changed when beams broke.
  wasBody: Int32Array;
  wasSize: Int32Array;
  nowSize: Int32Array;

  nb: number;
  bA: Int32Array; bB: Int32Array;
  bLen: Float64Array;
  bMat: Uint8Array;
  bWear: Float32Array;
  bLoad: Float32Array;
  bFast: Float32Array;
  /** Overload a beam has taken lately; it only starts to crack once this passes SHOCK_FREE. */
  bShock: Float32Array;
  /** Load of the last tick, not smoothed. */
  bRaw: Float32Array;
  bLam: Float64Array;
  bAlpha: Float64Array;
  /** Stretch beyond which a beam gives no further: it is rigid from there on. */
  bGive: Float64Array;
  bPull: Float64Array;
  bSqueeze: Float64Array;
  bBroken: Uint8Array;
  /** 1: a spoke of the cradle. 2: reactive plate that has swallowed its explosion. */
  bFlags: Uint8Array;
  bRig: Int16Array;

  // Extra contact points along beams.
  ns2: number;
  sBeam: Int32Array;
  sT: Float32Array;

  nr: number;
  rigSeat: Int16Array;
  rigJ0: Int32Array; rigJ1: Int32Array;
  rigB0: Int32Array; rigB1: Int32Array;
  rigCore: Int32Array;
  rigHp: Float64Array;
  /** What it had of its Core when it was added: what it has lost since makes the next hit weaker. See CORE_HARDENS. */
  rigFrom: Float64Array;
  /** What shells, blasts and knocks take of its Core is so many times the usual: for the Cores of missions, which are tougher or softer. */
  rigSoft: Float64Array;
  rigOut: Uint8Array;
  rigAlive: Uint8Array;
  rigDrive: Int8Array;
  /** Where the engine is between full back (-1) and full ahead (1): it follows rigDrive smoothly. */
  rigThrottle: Float64Array;
  /** The way the cradle points (from its left to its right side), while the engine runs. */
  rigAx: Float64Array; rigAy: Float64Array;
  rigBrace: Uint8Array;
  rigHop: Int32Array;
  rigHopX: Float64Array; rigHopY: Float64Array;
  rigHopAngle: Int16Array;
  rigHopPower: Float64Array;
  /** Turning that the jets add in each tick of a hop, radians per second; clockwise above 0. */
  rigHopSpin: Float64Array;
  /** 1 while a rig is held at an angle, and the angle: degrees from upright, clockwise above 0. See `leanTo`. */
  rigLean: Uint8Array;
  rigLeanTo: Int16Array;
  /** Which way it is turning to get there: 1 clockwise, -1 counter-clockwise, 0 once it is there. */
  rigTilting: Int8Array;
  /** What sets the rig level (row of GEARS). */
  rigGear: Uint8Array;
  /** 0 at rest, else how far the go of the jets or legs has got, 0 to 1, or 1 while the gyro holds the rig level. */
  rigLevelT: Float64Array;
  /** The way it is turned: -1 to the left (counter-clockwise), 1 to the right, 0 not at all. */
  rigLevelDir: Int8Array;
  /** 1 while the gyro is to hold it level; ticks into a go of the jets or legs, 0 for none. */
  rigLevel: Uint8Array;
  rigLevelAt: Int32Array;
  /** Of a go of the legs: the tick of it since which they set the rig down again, or 0. */
  rigLevelDown: Int32Array;
  /** For how many ticks in a row the rig has stood still at the end of a go. */
  rigLevelStill: Int32Array;
  /** The slope of the ground under it (or where it comes down), degrees, clockwise above 0; only kept while asked for. */
  rigSlope: Int16Array;
  /** 1 if that is less than the ground has, because the rig could not stand on it. 2: one end hangs over an edge. */
  rigSlopeCut: Uint8Array;
  /** 1 while thrusters are to burn; and while any still does, or has since the rig last touched the ground. See `burn`. */
  rigBurn: Uint8Array;
  rigThrust: Uint8Array;
  rigAloft: Uint8Array;
  /** Balancing: 0 switched off, 1 on, 2 the rig leans far and is being righted now. */
  rigAuto: Uint8Array;
  /** Of that: whether it is at work in this tick (not while the player leans the rig, say); for how many ticks the rig has been far off its angle; ticks of rest after a try in vain; and whether it may use the side jets. */
  rigAutoAct: Uint8Array;
  rigAutoT: Int32Array;
  rigAutoRest: Int32Array;
  /** Where the Core was when the engine began to push in vain, and for how many ticks it has. */
  rigAutoX: Float64Array;
  rigAutoHeld: Int32Array;
  /** How many degrees were left when that was looked at last. */
  rigAutoLeft: Int16Array;
  rigAutoJets: Uint8Array;
  /** Side jets: 1 if there is no fuel for them; and whether they really pushed in this tick, which is what burns fuel. */
  rigDry: Uint8Array;
  rigWork: Uint8Array;
  /** How full its fuel tanks are, 0 to 1 (the rules keep it up to date), and the share of its Core that burning tanks have taken so far. */
  rigFull: Float64Array;
  rigBurnt: Float64Array;
  /** 1 if it was built with thrusters. Such a rig may not hang on another one: the one it touched in this tick (-1: none), and for how many ticks it has hung on one with no ground under it. */
  rigWings: Uint8Array;
  rigMet: Int16Array;
  rigCling: Int32Array;
  /** For how many ticks in a row it has not touched the ground. */
  rigAir: Int32Array;
  /** The part of its turning (radians per second, clockwise above 0) that gyro or jets have given it. */
  rigSpun: Float64Array;
  /** 1 while a rig that lands is helped upright, also by what else works only in the air. */
  rigHelp: Uint8Array;
  /** 1 if `knowsUp` says no: found anew whenever something breaks. */
  rigAskew: Uint8Array;
  // Thrusters that push in this tick: their joints, and the speed each gains in a small step.
  thrJ: Int32Array; thrX: Float64Array; thrY: Float64Array; nThr: number;
  // Fuel tanks that were destroyed, in that order: joint, by which rig, how full. The first `tkDone` have gone up.
  tkJ: Int32Array; tkBy: Int16Array; tkFull: Float64Array; nTk: number; tkDone: number;
  /** Jumps of a Core that is out, counted downward from 0 (for the sound). */
  rigFuel: Int32Array;
  /** 1 once a Core that is out is steered, and how: -1 (left) to 1. */
  rigSteered: Uint8Array;
  /** What a loose Core has touched in this tick, as bits: 1 ground under it, 2 ground on its left, 4 on its right. See `grounded`. */
  rigFoot: Uint8Array;
  rigRoll: Float64Array;
  /** What is left of the damage that shells, blasts and collisions do (1: all of it). */
  harm: number;
  /** What is left of that of shells and their blasts when it gets to a Core. */
  coreHarm: number;
  /** Team of each rig; -1: for itself. Damage to a team-mate is nobody's merit. */
  rigTeam: Int8Array;
  rigDealt: Float64Array;
  rigLand: Int32Array;
  rigX0: Float64Array; rigY0: Float64Array; rigX1: Float64Array; rigY1: Float64Array;
  rigKeys: Map<number, number>[];
  rigUserBeams: Int32Array;
  /** For a lost Core: how (LOST), and the rig that did it or -1. */
  rigLost: Uint8Array;
  rigLostBy: Int16Array;
  /** What does the damage at this moment (a row of dealtBy), and the damage done to others by each. */
  atWork: number;
  dealtBy: Float64Array;

  nd: number;
  dOn: Uint8Array;
  dRig: Int16Array;
  dJoint: Int32Array;
  dFace: Int16Array;
  dLeft: Float64Array;
  /** Set while an explosion is worked out: this dome holds part of it off. */
  dHit: Uint8Array;

  ns: number;
  shLive: Uint8Array;
  shKind: Uint8Array;
  shOwner: Int16Array;
  shX: Float64Array; shY: Float64Array;
  shPX: Float64Array; shPY: Float64Array;
  shVX: Float64Array; shVY: Float64Array;
  shLife: Int32Array;
  shFuse: Int32Array;
  shPierce: Int8Array;
  shPow: Float64Array;
  /** 1: has left its own rig. 2: has cut its slot. */
  shState: Uint8Array;
  shId: Int32Array;
  shSerial: number;
  /** The target it has hit last (index + 1): what flies on through one does not hit it again. */
  shMet: Int16Array;

  // Targets that are no rigs (`addTarget`): where they are now and at the previous tick, how large, how many hits they can still take, whose
  // shells count (rig; -1: everybody's), and by which number the events call them.
  nTg: number;
  tgX: Float64Array; tgY: Float64Array; tgPX: Float64Array; tgPY: Float64Array; tgR: Float64Array;
  tgLeft: Int32Array;
  tgBy: Int16Array;
  tgName: Int16Array;

  events: Float64Array;
  nev: number;
  /** True once a tick's events are complete: the next event starts a new list. */
  evDone: boolean;
  newCarves: Carve[];

  topoDirty: boolean;
  // Work lists, rebuilt every tick.
  actJ: Int32Array; nActJ: number;
  actB: Int32Array; nActB: number;
  gj: Int32Array; nGJ: number;
  gs: Int32Array; nGS: number;
  cDepth: Float64Array; cNx: Float64Array; cNy: Float64Array; cVn: Float64Array;
  pairP: Int32Array; pairB: Int32Array; pairSide: Int8Array; pairHit: Uint8Array; nPair: number;
  /** The largest radius of any joint so far. */
  widest: number;
  cellStart: Int32Array; cellFill: Int32Array; cellItems: Int32Array;
  cand: Int32Array; candX: Float64Array; candY: Float64Array; candD: Float64Array;
}

type Arr = Float64Array | Float32Array | Int32Array | Int16Array | Int8Array | Uint8Array;

function grown<T extends Arr>(a: T, n: number): T {
  if (a.length >= n) return a;
  const b = new (a.constructor as new (len: number) => T)(Math.max(n, a.length * 2));
  (b as unknown as Uint8Array).set(a as unknown as Uint8Array);
  return b;
}

function needJoints(w: World, n: number): void {
  if (w.jx.length >= n) return;
  w.jx = grown(w.jx, n); w.jy = grown(w.jy, n);
  w.jpx = grown(w.jpx, n); w.jpy = grown(w.jpy, n);
  w.jsx = grown(w.jsx, n); w.jsy = grown(w.jsy, n);
  w.jvx = grown(w.jvx, n); w.jvy = grown(w.jvy, n);
  w.jw = grown(w.jw, n); w.jm = grown(w.jm, n); w.jr = grown(w.jr, n);
  w.jFlags = grown(w.jFlags, n); w.jRig = grown(w.jRig, n); w.jKey = grown(w.jKey, n);
  w.jPart = grown(w.jPart, n); w.jPartWear = grown(w.jPartWear, n); w.jPartFacing = grown(w.jPartFacing, n);
  w.jSpeed = grown(w.jSpeed, n); w.jPull = grown(w.jPull, n); w.jGrip = grown(w.jGrip, n); w.jThrust = grown(w.jThrust, n); w.jLit = grown(w.jLit, n);
  w.jLife = grown(w.jLife, n); w.jBody = grown(w.jBody, n);
  w.bodyX0 = grown(w.bodyX0, n); w.bodyY0 = grown(w.bodyY0, n); w.bodyX1 = grown(w.bodyX1, n); w.bodyY1 = grown(w.bodyY1, n);
  w.bodySpeed = grown(w.bodySpeed, n); w.bodyMass = grown(w.bodyMass, n);
  w.bodyCx = grown(w.bodyCx, n); w.bodyCy = grown(w.bodyCy, n); w.bodyVx = grown(w.bodyVx, n); w.bodyVy = grown(w.bodyVy, n);
  w.bodySpin = grown(w.bodySpin, n); w.bodyInertia = grown(w.bodyInertia, n); w.bodyKick = grown(w.bodyKick, n);
  w.bodyAwake = grown(w.bodyAwake, n); w.bodyStill = grown(w.bodyStill, n); w.bodyHot = grown(w.bodyHot, n);
  w.bodyTouch = grown(w.bodyTouch, n); w.bodyMoved = grown(w.bodyMoved, n);
  w.roots = grown(w.roots, n);
  w.wasBody = grown(w.wasBody, n); w.wasSize = grown(w.wasSize, n); w.nowSize = grown(w.nowSize, n);
  w.actJ = grown(w.actJ, n); w.gj = grown(w.gj, n);
  w.cDepth = grown(w.cDepth, n); w.cNx = grown(w.cNx, n); w.cNy = grown(w.cNy, n); w.cVn = grown(w.cVn, n);
}

function needBeams(w: World, n: number): void {
  if (w.bA.length >= n) return;
  w.bA = grown(w.bA, n); w.bB = grown(w.bB, n); w.bLen = grown(w.bLen, n); w.bMat = grown(w.bMat, n);
  w.bWear = grown(w.bWear, n); w.bLoad = grown(w.bLoad, n); w.bFast = grown(w.bFast, n); w.bShock = grown(w.bShock, n); w.bRaw = grown(w.bRaw, n);
  w.bLam = grown(w.bLam, n); w.bAlpha = grown(w.bAlpha, n); w.bGive = grown(w.bGive, n); w.bPull = grown(w.bPull, n); w.bSqueeze = grown(w.bSqueeze, n);
  w.bBroken = grown(w.bBroken, n); w.bFlags = grown(w.bFlags, n); w.bRig = grown(w.bRig, n);
  w.actB = grown(w.actB, n);
}

function needSamples(w: World, n: number): void {
  if (w.sBeam.length >= n) return;
  w.sBeam = grown(w.sBeam, n); w.sT = grown(w.sT, n); w.gs = grown(w.gs, n);
}

export function createWorld(setup: WorldSetup): World {
  const seed = setup.seed ?? 1;
  let terrain: Terrain | null = setup.terrain ?? null;
  if (!terrain && setup.map !== undefined) {
    const map = typeof setup.map === 'string' ? mapById(setup.map) : setup.map;
    terrain = buildTerrain(map, seed, setup.carves ?? []);
  }
  const floorY = setup.floorY ?? Infinity;
  const J = 256;
  const B = 512;
  return {
    terrain, floorY,
    killY: terrain ? terrain.h * CELL + 60 : floorY + 2000,
    wind: setup.wind ?? 0,
    gravity: setup.gravity ?? GRAVITY,
    tick: 0,
    rng: makeRng(seed ^ 0x51ed270b),
    calm: false,
    calmPeak: 0,
    ahead: false,
    nj: 0,
    jx: new Float64Array(J), jy: new Float64Array(J), jpx: new Float64Array(J), jpy: new Float64Array(J),
    jsx: new Float64Array(J), jsy: new Float64Array(J), jvx: new Float64Array(J), jvy: new Float64Array(J),
    jw: new Float64Array(J), jm: new Float64Array(J), jr: new Float32Array(J),
    jFlags: new Uint8Array(J), jRig: new Int16Array(J), jKey: new Int32Array(J),
    jPart: new Int8Array(J), jPartWear: new Float32Array(J), jPartFacing: new Int16Array(J),
    jSpeed: new Float32Array(J), jPull: new Float32Array(J), jGrip: new Float32Array(J), jThrust: new Float64Array(J), jLit: new Uint8Array(J),
    jLife: new Int32Array(J), jBody: new Int32Array(J),
    bodyX0: new Float64Array(J), bodyY0: new Float64Array(J), bodyX1: new Float64Array(J), bodyY1: new Float64Array(J),
    bodySpeed: new Float64Array(J), bodyMass: new Float64Array(J),
    bodyCx: new Float64Array(J), bodyCy: new Float64Array(J), bodyVx: new Float64Array(J), bodyVy: new Float64Array(J),
    bodySpin: new Float64Array(J), bodyInertia: new Float64Array(J), bodyKick: new Float64Array(J),
    bodyAwake: new Uint8Array(J), bodyStill: new Int32Array(J), bodyHot: new Uint8Array(J),
    bodyTouch: new Uint8Array(J), bodyMoved: new Float64Array(J),
    roots: new Int32Array(J), nroot: 0,
    wasBody: new Int32Array(J), wasSize: new Int32Array(J), nowSize: new Int32Array(J),
    nb: 0,
    bA: new Int32Array(B), bB: new Int32Array(B), bLen: new Float64Array(B), bMat: new Uint8Array(B),
    bWear: new Float32Array(B), bLoad: new Float32Array(B), bFast: new Float32Array(B), bShock: new Float32Array(B), bRaw: new Float32Array(B),
    bLam: new Float64Array(B), bAlpha: new Float64Array(B), bGive: new Float64Array(B), bPull: new Float64Array(B), bSqueeze: new Float64Array(B),
    bBroken: new Uint8Array(B), bFlags: new Uint8Array(B), bRig: new Int16Array(B),
    ns2: 0, sBeam: new Int32Array(B), sT: new Float32Array(B),
    nr: 0,
    rigSeat: new Int16Array(MAX_RIGS),
    rigJ0: new Int32Array(MAX_RIGS), rigJ1: new Int32Array(MAX_RIGS), rigB0: new Int32Array(MAX_RIGS), rigB1: new Int32Array(MAX_RIGS),
    rigCore: new Int32Array(MAX_RIGS), rigHp: new Float64Array(MAX_RIGS),
    rigFrom: new Float64Array(MAX_RIGS), rigSoft: new Float64Array(MAX_RIGS).fill(1), rigOut: new Uint8Array(MAX_RIGS), rigAlive: new Uint8Array(MAX_RIGS),
    rigDrive: new Int8Array(MAX_RIGS), rigThrottle: new Float64Array(MAX_RIGS), rigAx: new Float64Array(MAX_RIGS).fill(1), rigAy: new Float64Array(MAX_RIGS), rigBrace: new Uint8Array(MAX_RIGS),
    rigHop: new Int32Array(MAX_RIGS), rigHopX: new Float64Array(MAX_RIGS), rigHopY: new Float64Array(MAX_RIGS),
    rigHopAngle: new Int16Array(MAX_RIGS), rigHopPower: new Float64Array(MAX_RIGS), rigHopSpin: new Float64Array(MAX_RIGS), rigTilting: new Int8Array(MAX_RIGS), rigLean: new Uint8Array(MAX_RIGS), rigLeanTo: new Int16Array(MAX_RIGS),
    rigGear: new Uint8Array(MAX_RIGS), rigLevelT: new Float64Array(MAX_RIGS), rigLevelDir: new Int8Array(MAX_RIGS), rigLevel: new Uint8Array(MAX_RIGS),
    rigLevelAt: new Int32Array(MAX_RIGS), rigLevelDown: new Int32Array(MAX_RIGS), rigLevelStill: new Int32Array(MAX_RIGS), rigSlope: new Int16Array(MAX_RIGS), rigSlopeCut: new Uint8Array(MAX_RIGS),
    rigBurn: new Uint8Array(MAX_RIGS), rigThrust: new Uint8Array(MAX_RIGS), rigAloft: new Uint8Array(MAX_RIGS), rigDry: new Uint8Array(MAX_RIGS), rigWork: new Uint8Array(MAX_RIGS),
    rigFull: new Float64Array(MAX_RIGS), rigBurnt: new Float64Array(MAX_RIGS), rigWings: new Uint8Array(MAX_RIGS), rigMet: new Int16Array(MAX_RIGS).fill(-1), rigCling: new Int32Array(MAX_RIGS), rigAir: new Int32Array(MAX_RIGS), rigSpun: new Float64Array(MAX_RIGS), rigHelp: new Uint8Array(MAX_RIGS), rigAskew: new Uint8Array(MAX_RIGS), rigAuto: new Uint8Array(MAX_RIGS), rigAutoT: new Int32Array(MAX_RIGS), rigAutoAct: new Uint8Array(MAX_RIGS), rigAutoX: new Float64Array(MAX_RIGS), rigAutoHeld: new Int32Array(MAX_RIGS), rigAutoRest: new Int32Array(MAX_RIGS), rigAutoLeft: new Int16Array(MAX_RIGS), rigAutoJets: new Uint8Array(MAX_RIGS),
    thrJ: new Int32Array(MAX_THRUSTERS), thrX: new Float64Array(MAX_THRUSTERS), thrY: new Float64Array(MAX_THRUSTERS), nThr: 0,
    tkJ: new Int32Array(MAX_THRUSTERS), tkBy: new Int16Array(MAX_THRUSTERS), tkFull: new Float64Array(MAX_THRUSTERS), nTk: 0, tkDone: 0,
    rigSteered: new Uint8Array(MAX_RIGS), rigFoot: new Uint8Array(MAX_RIGS), rigRoll: new Float64Array(MAX_RIGS), rigTeam: new Int8Array(MAX_RIGS).fill(-1),
    rigFuel: new Int32Array(MAX_RIGS), rigDealt: new Float64Array(MAX_RIGS), rigLand: new Int32Array(MAX_RIGS),
    rigX0: new Float64Array(MAX_RIGS), rigY0: new Float64Array(MAX_RIGS), rigX1: new Float64Array(MAX_RIGS), rigY1: new Float64Array(MAX_RIGS),
    rigKeys: [],
    rigUserBeams: new Int32Array(MAX_RIGS),
    rigLost: new Uint8Array(MAX_RIGS), rigLostBy: new Int16Array(MAX_RIGS),
    harm: 1, coreHarm: CORE_SHELLS,
    atWork: BY_CRASH, dealtBy: new Float64Array(SHELLS.length + 2),
    nd: 0,
    dOn: new Uint8Array(MAX_DOMES), dRig: new Int16Array(MAX_DOMES), dJoint: new Int32Array(MAX_DOMES), dFace: new Int16Array(MAX_DOMES),
    dLeft: new Float64Array(MAX_DOMES), dHit: new Uint8Array(MAX_DOMES),
    ns: 0,
    shLive: new Uint8Array(MAX_SHELLS), shKind: new Uint8Array(MAX_SHELLS), shOwner: new Int16Array(MAX_SHELLS),
    shX: new Float64Array(MAX_SHELLS), shY: new Float64Array(MAX_SHELLS), shPX: new Float64Array(MAX_SHELLS), shPY: new Float64Array(MAX_SHELLS),
    shVX: new Float64Array(MAX_SHELLS), shVY: new Float64Array(MAX_SHELLS),
    shLife: new Int32Array(MAX_SHELLS), shFuse: new Int32Array(MAX_SHELLS), shPierce: new Int8Array(MAX_SHELLS),
    shPow: new Float64Array(MAX_SHELLS), shState: new Uint8Array(MAX_SHELLS), shId: new Int32Array(MAX_SHELLS), shSerial: 0, shMet: new Int16Array(MAX_SHELLS),
    nTg: 0, tgX: new Float64Array(0), tgY: new Float64Array(0), tgPX: new Float64Array(0), tgPY: new Float64Array(0), tgR: new Float64Array(0),
    tgLeft: new Int32Array(0), tgBy: new Int16Array(0), tgName: new Int16Array(0),
    events: new Float64Array(EV_MAX * EV_STRIDE), nev: 0, evDone: false,
    newCarves: [],
    topoDirty: false,
    actJ: new Int32Array(J), nActJ: 0, actB: new Int32Array(B), nActB: 0,
    gj: new Int32Array(J), nGJ: 0, gs: new Int32Array(B), nGS: 0,
    cDepth: new Float64Array(J), cNx: new Float64Array(J), cNy: new Float64Array(J), cVn: new Float64Array(J),
    pairP: new Int32Array(MAX_PAIRS), pairB: new Int32Array(MAX_PAIRS), pairSide: new Int8Array(MAX_PAIRS), pairHit: new Uint8Array(MAX_PAIRS), nPair: 0, widest: 0,
    cellStart: new Int32Array(4098), cellFill: new Int32Array(4098), cellItems: new Int32Array(4096),
    cand: new Int32Array(192), candX: new Float64Array(192), candY: new Float64Array(192), candD: new Float64Array(192),
  };
}

function emit(w: World, kind: number, x: number, y: number, a: number, b: number, c: number, d: number, e: number): void {
  // What happens between two ticks (a shot fired, a Core thrown out) is reported with the tick that follows.
  if (w.evDone) {
    w.evDone = false;
    w.nev = 0;
  }
  if (w.nev >= EV_MAX) return;
  const o = w.nev * EV_STRIDE;
  const ev = w.events;
  ev[o] = kind; ev[o + 1] = x; ev[o + 2] = y; ev[o + 3] = a; ev[o + 4] = b; ev[o + 5] = c; ev[o + 6] = d; ev[o + 7] = e;
  w.nev++;
}

function newJoint(w: World, rig: number, key: number, x: number, y: number): number {
  needJoints(w, w.nj + 1);
  const j = w.nj++;
  w.jx[j] = x; w.jy[j] = y; w.jpx[j] = x; w.jpy[j] = y; w.jsx[j] = x; w.jsy[j] = y;
  w.jvx[j] = 0; w.jvy[j] = 0;
  w.jm[j] = JOINT_MASS; w.jw[j] = 1 / JOINT_MASS; w.jr[j] = JOINT_R;
  w.jFlags[j] = 0; w.jRig[j] = rig; w.jKey[j] = key;
  w.jPart[j] = -1; w.jPartWear[j] = 0; w.jPartFacing[j] = 0; w.jLife[j] = 0; w.jSpeed[j] = 0; w.jPull[j] = 0; w.jGrip[j] = 0; w.jThrust[j] = 0; w.jLit[j] = 0;
  w.jBody[j] = j; w.bodyAwake[j] = 1; w.bodyStill[j] = 0;
  return j;
}

function newBeam(w: World, rig: number, a: number, b: number, mat: number, len: number, wear: number, flags: number): number {
  needBeams(w, w.nb + 1);
  const i = w.nb++;
  const row = MATERIALS[mat]!;
  w.bA[i] = a; w.bB[i] = b; w.bLen[i] = len; w.bMat[i] = mat;
  w.bWear[i] = wear; w.bLoad[i] = 0; w.bFast[i] = 0; w.bShock[i] = 0; w.bRaw[i] = 0; w.bLam[i] = 0;
  w.bPull[i] = row.pull * GRAVITY * pullLeft(row, len);
  w.bSqueeze[i] = row.squeeze * GRAVITY * squeezeLeft(row, len);
  // Stretch = STRAIN_AT_BREAK of its length at the breaking load; stored ready for the small step.
  const strong = Math.max(w.bPull[i]!, w.bSqueeze[i]!);
  w.bAlpha[i] = (STRAIN_AT_BREAK * len) / strong / (H * H);
  w.bGive[i] = 2 * STRAIN_AT_BREAK * len;
  const dead = wear >= 1 || len <= 0 || a === b;
  w.bBroken[i] = dead ? 1 : 0;
  w.bFlags[i] = mat === MAT_REACTIVE && wear >= REACTIVE_SPENT ? flags | 2 : flags; w.bRig[i] = rig;
  if (!dead) {
    const half = (len * row.mass) / 2;
    w.jm[a] = w.jm[a]! + half;
    w.jm[b] = w.jm[b]! + half;
    const n = Math.floor(len / SAMPLE_SPACING);
    needSamples(w, w.ns2 + n);
    for (let k = 1; k <= n; k++) {
      w.sBeam[w.ns2] = i;
      w.sT[w.ns2] = k / (n + 1);
      w.ns2++;
    }
  }
  return i;
}

// The cradle: eight joints around the Core, clockwise from the top left.
const RING_X = [-1, 0, 1, 1, 1, 0, -1, -1];
const RING_Y = [-1, -1, -1, 0, 1, 1, 1, 0];

/** Grid points of the cradle that beams may start from (besides the Core itself, which they may not). */
export function cradleKeys(): JointKey[] {
  const out: JointKey[] = [];
  for (let i = 0; i < 8; i++) out.push(jointKey(RING_X[i]! * CRADLE_HALF, RING_Y[i]! * CRADLE_HALF));
  return out;
}

/**
 * Adds a rig. Its Core stands at (rig.x, rig.y); the cradle is built around it. Joints are made in
 * the order they first appear in rig.beams and rig.parts, so the same rig gives the same world.
 */
export function addRig(w: World, rig: Rig): number {
  const r = w.nr++;
  const keys = new Map<number, number>();
  w.rigKeys[r] = keys;
  const j0 = w.nj;
  const b0 = w.nb;
  const joint = (key: number): number => {
    let j = keys.get(key);
    if (j === undefined) {
      // Nothing is built perfectly: a hair off the grid, so a column with no bracing does not balance for ever.
      const ox = (hash3(key, rig.seat, 11) / 4294967296 - 0.5) * 0.04;
      const oy = (hash3(key, rig.seat, 12) / 4294967296 - 0.5) * 0.04;
      j = newJoint(w, r, key, rig.x + jointX(key) * GRID + ox, rig.y + jointY(key) * GRID + oy);
      keys.set(key, j);
    }
    return j;
  };
  const span = (ka: number, kb: number): number => {
    const dx = (jointX(ka) - jointX(kb)) * GRID;
    const dy = (jointY(ka) - jointY(kb)) * GRID;
    return Math.sqrt(dx * dx + dy * dy);
  };
  const coreKey = jointKey(0, 0);
  const core = joint(coreKey);
  w.jFlags[core] = F_CORE;
  w.jr[core] = CORE_R;
  w.jm[core] = w.jm[core]! + CORE_MASS;
  const ring = cradleKeys();
  for (let i = 0; i < 8; i++) {
    const j = joint(ring[i]!);
    if (RING_Y[i] === 1) w.jFlags[j] = F_FOOT;
  }
  for (let i = 0; i < 8; i++) {
    const ka = ring[i]!;
    const kb = ring[(i + 1) % 8]!;
    newBeam(w, r, joint(ka), joint(kb), MAT_CRADLE, span(ka, kb), 0, 0);
  }
  for (let i = 0; i < 8; i++) newBeam(w, r, core, joint(ring[i]!), MAT_CRADLE, span(coreKey, ring[i]!), 0, 1);
  for (const beam of rig.beams) {
    newBeam(w, r, joint(beam.a), joint(beam.b), materialIndex(beam.mat), span(beam.a, beam.b), beam.wear, 0);
  }
  const engine = rig.engine ?? 0;
  const tread = rig.tread ?? 0;
  for (const part of rig.parts) {
    const j = joint(part.at);
    const kind = partIndex(part.kind);
    w.jPart[j] = kind;
    w.jPartWear[j] = part.wear;
    w.jPartFacing[j] = part.facing;
    w.jm[j] = w.jm[j]! + PARTS[kind]!.mass;
    const { rolls } = PARTS[kind]!;
    if (rolls) {
      w.jFlags[j] = w.jFlags[j]! | (kind === PART_TRACK ? F_WHEEL | F_TRACK : F_WHEEL);
      w.jr[j] = PARTS[kind]!.r;
      w.jSpeed[j] = rolls.speed * (1 + ENGINE_SPEED * engine);
      w.jPull[j] = rolls.pull * (1 + ENGINE_PULL * engine + TREAD_PULL * tread);
      w.jGrip[j] = rolls.grip * (1 + TREAD_GRIP * tread);
    }
  }
  // (Contact points along it, close enough for a belt to have no gap, were made with the beam.)
  for (let b = b0; b < w.nb; b++) {
    const fa = w.jFlags[w.bA[b]!]!;
    const fb = w.jFlags[w.bB[b]!]!;
    if ((fa & fb & F_TRACK) !== 0) w.bFlags[b] = w.bFlags[b]! | B_BELT;
    if (((fa | fb) & F_WHEEL) !== 0) w.bFlags[b] = w.bFlags[b]! | B_STRUT;
  }
  const gear = gearIndex(rig.gear);
  w.rigGear[r] = gear;
  w.jm[core] = w.jm[core]! + GEARS[gear]!.mass;
  if (rig.ballast) for (let i = 0; i < 8; i++) { const j = joint(ring[i]!); w.jm[j] = w.jm[j]! + rig.ballast / 8; }
  // Its box is known at once, so a shell or a blast finds the rig even before the first tick.
  w.rigX0[r] = Infinity; w.rigY0[r] = Infinity; w.rigX1[r] = -Infinity; w.rigY1[r] = -Infinity;
  for (let j = j0; j < w.nj; j++) {
    w.jw[j] = 1 / w.jm[j]!;
    const rad = w.jr[j]!;
    if (rad > w.widest) w.widest = rad;
    if (w.jx[j]! - rad < w.rigX0[r]!) w.rigX0[r] = w.jx[j]! - rad;
    if (w.jx[j]! + rad > w.rigX1[r]!) w.rigX1[r] = w.jx[j]! + rad;
    if (w.jy[j]! - rad < w.rigY0[r]!) w.rigY0[r] = w.jy[j]! - rad;
    if (w.jy[j]! + rad > w.rigY1[r]!) w.rigY1[r] = w.jy[j]! + rad;
  }
  w.rigSeat[r] = rig.seat;
  w.rigJ0[r] = j0; w.rigJ1[r] = w.nj; w.rigB0[r] = b0; w.rigB1[r] = w.nb;
  w.rigUserBeams[r] = rig.beams.length;
  w.rigCore[r] = core;
  w.rigHp[r] = rig.core;
  w.rigFrom[r] = rig.core;
  w.rigSoft[r] = 1;
  w.rigOut[r] = 0;
  w.rigAlive[r] = rig.alive && rig.core > 0 ? 1 : 0;
  w.rigDrive[r] = 0; w.rigThrottle[r] = 0; w.rigBrace[r] = 0; w.rigHop[r] = 0; w.rigTilting[r] = 0; w.rigLean[r] = 0; w.rigLeanTo[r] = 0; w.rigLevelT[r] = 0; w.rigLevelDir[r] = 0; w.rigLevel[r] = 0; w.rigLevelAt[r] = 0; w.rigLevelDown[r] = 0; w.rigLevelStill[r] = 0; w.rigSlope[r] = 0; w.rigSlopeCut[r] = 0; w.rigBurn[r] = 0; w.rigThrust[r] = 0; w.rigAloft[r] = 0; w.rigDry[r] = 0; w.rigWork[r] = 0; w.rigFull[r] = 1; w.rigBurnt[r] = 0; w.rigWings[r] = rig.parts.some((p) => p.kind === 'thruster') ? 1 : 0; w.rigMet[r] = -1; w.rigCling[r] = 0; w.rigAir[r] = 0; w.rigSpun[r] = 0; w.rigHelp[r] = 0; w.rigAuto[r] = 0; w.rigAutoT[r] = 0; w.rigAutoAct[r] = 0; w.rigAutoX[r] = 0; w.rigAutoHeld[r] = 0; w.rigAutoRest[r] = 0; w.rigAutoLeft[r] = 0; w.rigAutoJets[r] = 0; w.rigFuel[r] = 0; w.rigSteered[r] = 0; w.rigFoot[r] = 0; w.rigRoll[r] = 0; w.rigTeam[r] = -1; w.rigDealt[r] = 0; w.rigLand[r] = 0;
  w.topoDirty = true;
  return r;
}

/**
 * A joint and a beam that belong to no rig: for tests of simple trusses and for tools. Shells and
 * explosions pass them by. `mat` is a row of MATERIALS.
 */
export function addLooseJoint(w: World, x: number, y: number, extraMass = 0): number {
  const j = newJoint(w, -1, -1, x, y);
  w.jm[j] = JOINT_MASS + extraMass;
  w.jw[j] = 1 / w.jm[j]!;
  w.topoDirty = true;
  return j;
}

export function addLooseBeam(w: World, a: number, b: number, mat: number): number {
  const dx = w.jx[a]! - w.jx[b]!;
  const dy = w.jy[a]! - w.jy[b]!;
  const pinnedA = w.jw[a] === 0;
  const pinnedB = w.jw[b] === 0;
  const i = newBeam(w, -1, a, b, mat, Math.sqrt(dx * dx + dy * dy), 0, 0);
  w.jw[a] = pinnedA ? 0 : 1 / w.jm[a]!;
  w.jw[b] = pinnedB ? 0 : 1 / w.jm[b]!;
  w.topoDirty = true;
  return i;
}

/** Holds a joint in place for good (tests of simple trusses). */
export function pinJoint(w: World, j: number): void {
  w.jw[j] = 0;
  w.jvx[j] = 0;
  w.jvy[j] = 0;
}

/** Index of the joint of a rig at a grid point, or -1. */
export function jointOf(w: World, rig: number, key: JointKey): number {
  const j = w.rigKeys[rig]?.get(key);
  return j === undefined ? -1 : j;
}

/** Mass of everything still connected to the rig's Core. */
export function rigMass(w: World, rig: number): number {
  if (w.topoDirty) rebuildBodies(w);
  const root = w.jBody[w.rigCore[rig]!]!;
  let m = 0;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) if ((w.jFlags[j]! & F_DEAD) === 0 && w.jBody[j] === root) m += w.jm[j]!;
  return m;
}

export function setControls(w: World, rig: number, drive: number, brace: boolean): void {
  w.rigDrive[rig] = drive > 0 ? 1 : drive < 0 ? -1 : 0;
  w.rigBrace[rig] = brace ? 1 : 0;
}

/**
 * Turns a rig to an angle (degrees from upright, clockwise above 0) and holds it there until told otherwise
 * (null), also while it drives or flies. See `lean`. `help`: on the ground, too, by whatever turns it in the air (a landing).
 */
export function leanTo(w: World, rig: number, to: number | null, help = false): void {
  w.rigHelp[rig] = help ? 1 : 0;
  w.rigLean[rig] = to === null ? 0 : 1;
  w.rigLeanTo[rig] = to === null ? 0 : Math.max(-90, Math.min(90, to));
  if (to === null) w.rigTilting[rig] = 0;
}

/** Gyro or side jets at work: they turn a rig level with the ground under it (or that it will come down on) and hold it so until told otherwise. */
export function holdLevel(w: World, rig: number, on: boolean): void {
  w.rigLevel[rig] = on ? 1 : 0;
}

/** So near its angle, in degrees, a rig counts as balanced. */
const AUTO_NEAR = 8;
/** After so many ticks in vain (wedged in, a wreck) balancing rests for so many: it would push for ever, and hold the rig in its trap. */
const AUTO_TRIES = 240;
const AUTO_RESTS = 120;
/** It gets on if it comes so many degrees nearer in so many ticks. (Its turning says nothing: that has the push of the same tick in it.) */
const AUTO_LOOKS = 60;
const AUTO_GAINS = 3;
/** Whoever drives and gets no further than this in so many ticks is let go for so many: hooked on an edge a rig comes free by tipping a little. Not beyond this angle, in degrees. */
const HELD_WAY = 8;
const HELD_TICKS = 40;
const HELD_RESTS = 50;
const HELD_LEAN = 25;

/**
 * Balancing, asked before every tick: whether it works, and whether it gets anywhere. The work itself is in `levelPass`. `may`: nothing
 * else turns the rig at the moment, by hand or otherwise. `jets`: there is fuel to spare for them.
 */
export function autoBalance(w: World, rig: number, may: boolean, jets: boolean): void {
  w.rigAutoAct[rig] = 0;
  if (w.rigAuto[rig] === 0) return;
  if (!may || w.rigAlive[rig] === 0 || w.rigOut[rig] !== 0) { w.rigAuto[rig] = 1; w.rigAutoT[rig] = 0; return; }
  if (w.rigAutoRest[rig]! > 0) { w.rigAutoRest[rig] = w.rigAutoRest[rig]! - 1; w.rigAuto[rig] = 1; return; }
  w.rigAutoJets[rig] = jets ? 1 : 0;
  w.rigAutoAct[rig] = 1;
  if (w.topoDirty) rebuildBodies(w);
  const core = w.rigCore[rig]!;
  const root = w.jBody[core]!;
  const off = degreesOff(w, rig, w.rigSlope[rig]!);
  const left = off < 0 ? -off : off;
  const way = w.jx[core]! - w.rigAutoX[rig]!;
  if (w.rigDrive[rig] === 0 || w.bodyTouch[root] === 0 || way > HELD_WAY || way < -HELD_WAY) { w.rigAutoX[rig] = w.jx[core]!; w.rigAutoHeld[rig] = 0; } else {
    const held = w.rigAutoHeld[rig]! + 1;
    w.rigAutoHeld[rig] = held > HELD_TICKS + HELD_RESTS ? 0 : held;
    if (held > HELD_TICKS && left <= HELD_LEAN) { w.rigAutoAct[rig] = 0; w.rigAuto[rig] = 1; return; }
  }
  // (Said to be righting it until it is as good as level, or the sign for it would flicker.)
  w.rigAuto[rig] = left > AUTO_LEAN || (w.rigAuto[rig] === 2 && left > AUTO_NEAR) ? 2 : 1;
  if (w.bodyTouch[root] === 0 || left <= AUTO_NEAR) { w.rigAutoT[rig] = 0; return; }
  const t = w.rigAutoT[rig]! + 1;
  w.rigAutoT[rig] = t;
  if (t === 1) w.rigAutoLeft[rig] = left;
  if (t % AUTO_LOOKS !== 0) return;
  if (t > AUTO_TRIES && left > w.rigAutoLeft[rig]! - AUTO_GAINS) { w.rigAutoT[rig] = 0; w.rigAutoRest[rig] = AUTO_RESTS; }
  w.rigAutoLeft[rig] = left;
}

/** One go of the push-off legs of a rig, see `legsGo`. False: it has none, or they are at it. (Footing and reload are the rules' business.) */
export function levelOnce(w: World, rig: number): boolean {
  if (w.rigAlive[rig] === 0 || w.rigOut[rig] !== 0 || w.rigGear[rig] !== GEAR_LEGS || w.rigLevelAt[rig] !== 0) return false;
  if (w.topoDirty) rebuildBodies(w);
  w.rigLevelAt[rig] = 1;
  w.rigLevelDown[rig] = 0;
  w.rigLevelStill[rig] = 0;
  wake(w, w.rigCore[rig]!);
  return true;
}

/**
 * Lights the thrusters of a rig, or puts them out; that holds until told otherwise. `off` and `tick`: by joint, until when it is
 * switched off. Returns how many burn. (Fuel, and whether they lift the rig at all, are the rules' business.)
 */
export function burn(w: World, rig: number, on: boolean, off: Int32Array | null = null, tick = 0): number {
  if (!on && w.rigBurn[rig] === 0) return 0;
  if (w.topoDirty) rebuildBodies(w);
  const can = on && w.rigAlive[rig] !== 0 && w.rigOut[rig] === 0;
  let n = 0;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if (w.jPart[j] !== PART_THRUSTER) { w.jLit[j] = 0; continue; }
    const lit = can && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0 && (off === null || off[j]! <= tick);
    w.jLit[j] = lit ? 1 : 0;
    if (lit) n++;
  }
  w.rigBurn[rig] = n > 0 ? 1 : 0;
  return n;
}

/** Setting down: the speed at the ground, how much faster for every unit above it (a second), at most, and the most that a tick changes it. */
const DOWN_SOFT = 80;
const DOWN_GAIN = 2;
const DOWN_MOST = 1500;
const DOWN_STEP = 60;
/** The same sideways, on the way to where it is to stand; and so near, it goes down all the way. */
const SIDE_GAIN = 5;
const SIDE_MOST = 1500;
const SIDE_NEAR = 30;

/**
 * Sets a rig in the air down on the ground, for this tick: with its Core at x (null: right below), fast from high up, softly at the
 * end, from the top of any map in under four seconds. It moves the rig as a whole, so nothing is strained. Where there is no
 * ground below, it stays up. Not a move of the game: it is how the crew ends a flight when the time is up.
 */
export function setDown(w: World, rig: number, x: number | null = null): void {
  if (w.rigAlive[rig] === 0 || w.rigOut[rig] !== 0) return;
  if (w.topoDirty) rebuildBodies(w);
  // (On another rig it would press that into the ground: there it is left to slip off.)
  if (w.rigCling[rig]! > 0) return;
  const root = w.jBody[w.rigCore[rig]!]!;
  const deep = Math.min(w.killY, w.floorY);
  const t = w.terrain;
  let high = Infinity;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jBody[j] !== root) continue;
    const from = w.jy[j]! + w.jr[j]!;
    const end = Math.min(deep, from + high);
    let y = from;
    while (y < end) {
      if (t === null) { y = end; break; }
      if (density(t, w.jx[j]!, y) > 12.5) break;
      const gap = groundGap(t, w.jx[j]!, y);
      y += gap > 2 ? gap : 2;
    }
    if (y < end || (y >= w.floorY && w.floorY < Infinity)) high = Math.min(high, y - from);
  }
  const side = x === null ? 0 : x - w.jx[w.rigCore[rig]!]!;
  const there = side < SIDE_NEAR && side > -SIDE_NEAR;
  // (Not yet over its place it does not touch what is below.)
  const want = high === Infinity ? 0 : Math.min(DOWN_MOST, (there ? DOWN_SOFT : -DOWN_SOFT) + high * DOWN_GAIN);
  const over = Math.max(-SIDE_MOST, Math.min(SIDE_MOST, side * SIDE_GAIN));
  const step = (v: number): number => (v > DOWN_STEP ? DOWN_STEP : v < -DOWN_STEP ? -DOWN_STEP : v);
  push(w, rig, step(over - w.bodyVx[root]!), step(want - w.bodyVy[root]! - w.gravity * DT));
  wake(w, w.rigCore[rig]!);
}

/** Leans a rig over to the right (1) or left (-1) until told otherwise (0). */
export function tilt(w: World, rig: number, dir: number): void {
  leanTo(w, rig, dir > 0 ? 90 : dir < 0 ? -90 : null);
}

/**
 * Whether a rig touches the ground (or lies still on something). For a loose Core: whether it has something to push off from, which a wall
 * beside it is not, or it would climb every wall; but ground on both sides is, and so is whatever it has come to rest on.
 */
export function grounded(w: World, rig: number): boolean {
  if (w.topoDirty) rebuildBodies(w);
  const root = w.jBody[w.rigCore[rig]!]!;
  if (w.rigOut[rig] !== 0 && w.bodyAwake[root] !== 0) {
    const foot = w.rigFoot[rig]!;
    return (foot & 1) !== 0 || (foot & 6) === 6 || (foot !== 0 && w.bodyStill[root]! >= CORE_RESTS);
  }
  return w.bodyTouch[root] !== 0 || w.bodyAwake[root] === 0;
}

function wake(w: World, joint: number): void {
  const root = w.jBody[joint]!;
  w.bodyAwake[root] = 1;
  w.bodyStill[root] = 0;
}

/**
 * Fires the jump jets. The cradle's own jets lift the whole rig evenly (so a hop does not tear a rig
 * apart) but have a fixed push, so heavy rigs hop lower. Thrusters push at their own joint, toward
 * the top of the rig. A Core out of its cradle jumps by itself, always as high (see `thrown`). `spin` from -100 to 100: the jets push
 * unevenly and turn the rig as it flies, clockwise above 0. (Fuel and footing are the rules' business.)
 */
export function hop(w: World, rig: number, angle: number, power: number, spin = 0): boolean {
  if (w.rigAlive[rig] === 0) return false;
  const p = Math.max(0, Math.min(100, power)) / 100;
  const core = w.rigCore[rig]!;
  wake(w, core);
  if (w.rigOut[rig] !== 0) {
    w.rigFuel[rig] = w.rigFuel[rig]! - 1;
    throwCore(w, core, angle, CORE_JUMP_SPEED * p);
    return true;
  }
  if (w.rigHop[rig]! > 0) return false;
  const mass = rigMass(w, rig);
  const lift = mass > HOP_FULL_MASS ? HOP_FULL_MASS / mass : 1;
  const dv = (HOP_SPEED * p * lift) / HOP_TICKS;
  w.rigHop[rig] = HOP_TICKS;
  w.rigHopX[rig] = cosDeg(angle) * dv;
  w.rigHopY[rig] = -sinDeg(angle) * dv;
  w.rigHopAngle[rig] = Math.round(angle);
  w.rigHopPower[rig] = p;
  const turn = mass > HOP_SPIN_MASS ? HOP_SPIN_MASS / mass : 1;
  w.rigHopSpin[rig] = (HOP_SPIN * p * turn * Math.max(-100, Math.min(100, spin))) / 100 / HOP_TICKS;
  return true;
}

/** From one ground contact in a tick after so many ticks at rest a loose Core can push off, whichever way the ground lies. */
const CORE_RESTS = 3;
/** Ground counts as under a loose Core up to a slope of about 72 degrees: a little steeper than it can roll up. */
const CORE_UNDER = 0.3;

/**
 * The speed along one axis after a throw by `by` along it. It is that at least, whatever the Core did before (it may have been falling, or
 * rolling the other way), and what it had beyond it the same way it keeps: so a jump out of full speed carries further, and many in a row do
 * not make it faster and faster. A throw that hardly goes along this axis only adds.
 */
function thrown(v: number, by: number, share: number): number {
  if (v * by > 0) return v > 0 ? Math.max(v, by) : Math.min(v, by);
  return share < 0.2 && share > -0.2 ? v + by : by;
}

function throwCore(w: World, core: number, angle: number, speed: number): void {
  const cos = cosDeg(angle);
  const sin = sinDeg(angle);
  w.jvx[core] = thrown(w.jvx[core]!, cos * speed, cos);
  w.jvy[core] = thrown(w.jvy[core]!, -sin * speed, sin);
}

/** Steers a Core that is out of its cradle: -1 (left) to 1, kept until changed. At 0 it brakes and stays where it is. In the air it only corrects its flight. */
export function rollCore(w: World, rig: number, x: number): void {
  if (w.rigAlive[rig] === 0 || w.rigOut[rig] === 0) return;
  w.rigSteered[rig] = 1;
  w.rigRoll[rig] = x;
  if (x !== 0) wake(w, w.rigCore[rig]!);
}

/** Steering a loose Core in the air. */
function driftCore(w: World, rig: number): void {
  const roll = w.rigRoll[rig]!;
  const core = w.rigCore[rig]!;
  if (roll === 0 || w.rigSteered[rig] === 0 || w.rigAlive[rig] === 0 || w.bodyTouch[core] !== 0 || w.bodyAwake[core] === 0) return;
  const to = roll * CORE_ROLL_SPEED;
  const v = w.jvx[core]!;
  const by = corePush(w.gravity) * DT;
  // (Whoever flies faster than that already is not slowed down.)
  if (roll > 0) { if (v < to) w.jvx[core] = v + by > to ? to : v + by; } else if (v > to) w.jvx[core] = v - by < to ? to : v - by;
}

/** Whether a body is a Core out of its cradle. Rigs and wreckage are not there for it, nor it for them: nobody can hold it, and it is in nobody's way. */
const isLoose = (w: World, root: number): boolean => (w.jFlags[root]! & F_CORE) !== 0 && w.rigOut[w.jRig[root]!] !== 0;

/** Throws the Core out of its cradle, faster than it can jump. Everything else of the rig is then debris. */
export function eject(w: World, rig: number, angle: number): boolean {
  if (w.rigAlive[rig] === 0 || w.rigOut[rig] !== 0) return false;
  const b0 = w.rigB0[rig]!;
  for (let b = b0 + 8; b < b0 + CRADLE_BEAMS; b++) w.bBroken[b] = 1;
  const core = w.rigCore[rig]!;
  throwCore(w, core, angle, CORE_EJECT_SPEED);
  w.topoDirty = true;
  rebuildBodies(w);
  return true;
}

function freeShell(w: World): number {
  for (let i = 0; i < w.ns; i++) if (w.shLive[i] === 0) return i;
  if (w.ns >= MAX_SHELLS) return -1;
  return w.ns++;
}

/** A shell from anywhere. `fuse` in ticks; 0 for none. Returns its index, or -1 if there are too many. */
export function launch(w: World, kind: number, x: number, y: number, vx: number, vy: number, owner: number, fuse: number): number {
  const i = freeShell(w);
  if (i < 0) return -1;
  const row = SHELLS[kind]!;
  w.shLive[i] = 1; w.shKind[i] = kind; w.shOwner[i] = owner;
  w.shX[i] = x; w.shY[i] = y; w.shPX[i] = x; w.shPY[i] = y; w.shVX[i] = vx; w.shVY[i] = vy;
  w.shLife[i] = row.life; w.shFuse[i] = fuse; w.shPierce[i] = row.pierce; w.shPow[i] = 1;
  w.shState[i] = owner < 0 ? 1 : 0;
  w.shId[i] = w.shSerial++;
  w.shMet[i] = 0;
  return i;
}

/**
 * Fires the weapon on a joint of a rig. `angle` in whole degrees (0 right, 90 up), `power` 1 to 100,
 * `fuse` in ticks for shells that split. The gun kicks back. Returns the (first) shell, or -1.
 */
export function fire(w: World, rig: number, key: JointKey, angle: number, power: number, fuse = 0): number {
  if (w.rigAlive[rig] === 0 || w.rigOut[rig] !== 0) return -1;
  const j = jointOf(w, rig, key);
  if (j < 0 || (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) !== 0 || w.jPart[j]! < 0) return -1;
  const part = PARTS[w.jPart[j]!]!;
  if (part.shell === undefined) return -1;
  let kind = 0;
  for (let i = 0; i < SHELLS.length; i++) if (SHELLS[i]!.id === part.shell) kind = i;
  const row = SHELLS[kind]!;
  const p = Math.max(1, Math.min(100, power)) / 100;
  const speed = row.speed * p;
  // The scattergun: several pellets in a fan.
  const count = row.id === 'pellet' ? 7 : 1;
  let first = -1;
  for (let k = 0; k < count; k++) {
    const a = Math.round(angle) + (count > 1 ? (k - (count - 1) / 2) * 3 : 0);
    const dx = cosDeg(a);
    const dy = -sinDeg(a);
    const s = count > 1 ? speed * (0.9 + 0.2 * ((hash3(w.shSerial, k, 5) % 100) / 100)) : speed;
    const i = launch(w, kind, w.jx[j]! + dx * (part.r + 3), w.jy[j]! + dy * (part.r + 3), dx * s, dy * s, rig, fuse);
    if (first < 0) first = i;
  }
  const kick = (row.mass * count * speed * row.recoil * (w.rigBrace[rig] !== 0 ? BRACE_PUSH : 1)) / w.jm[j]!;
  w.jvx[j] = w.jvx[j]! - cosDeg(angle) * kick;
  w.jvy[j] = w.jvy[j]! + sinDeg(angle) * kick;
  wake(w, j);
  return first;
}

// ---------------------------------------------------------------------------------------------
// Connected pieces

function breakBeam(w: World, b: number, cause: number): void {
  if (w.bBroken[b] !== 0) return;
  w.bBroken[b] = 1;
  w.bLoad[b] = 0;
  w.topoDirty = true;
  const a = w.bA[b]!;
  const c = w.bB[b]!;
  if (cause >= 0) emit(w, EV.SNAP, (w.jx[a]! + w.jx[c]!) / 2, (w.jy[a]! + w.jy[c]!) / 2, w.bRig[b]!, b, cause, w.bMat[b]!, 0);
}

function findRoot(parent: Int32Array, j: number): number {
  let r = j;
  while (parent[r] !== r) r = parent[r]!;
  while (parent[j] !== r) {
    const next = parent[j]!;
    parent[j] = r;
    j = next;
  }
  return r;
}

/** Works out which joints hang together, what is debris, and whether a Core has come out. */
function rebuildBodies(w: World): void {
  const parent = w.jBody;
  const { bA, bB, bBroken, jFlags, wasBody, wasSize, nowSize } = w;
  for (let j = 0; j < w.nj; j++) {
    wasBody[j] = parent[j]!;
    wasSize[j] = 0;
    nowSize[j] = 0;
  }
  for (let j = 0; j < w.nj; j++) if ((jFlags[j]! & F_DEAD) === 0) wasSize[wasBody[j]!] = wasSize[wasBody[j]!]! + 1;
  for (let again = true; again;) {
    again = false;
    for (let j = 0; j < w.nj; j++) parent[j] = j;
    for (let b = 0; b < w.nb; b++) {
      if (bBroken[b] !== 0) continue;
      const ra = findRoot(parent, bA[b]!);
      const rb = findRoot(parent, bB[b]!);
      if (ra < rb) parent[rb] = ra;
      else if (rb < ra) parent[ra] = rb;
    }
    for (let j = 0; j < w.nj; j++) parent[j] = findRoot(parent, j);
    for (let r = 0; r < w.nr; r++) {
      if (w.rigOut[r] !== 0) continue;
      const b0 = w.rigB0[r]!;
      let spokes = 0;
      for (let b = b0 + 8; b < b0 + CRADLE_BEAMS; b++) if (bBroken[b] === 0) spokes++;
      // A Core held by a single spoke is as good as out.
      if (spokes < 2 || w.rigAlive[r] === 0) {
        for (let b = b0 + 8; b < b0 + CRADLE_BEAMS; b++) bBroken[b] = 1;
        w.rigOut[r] = 1;
        const core = w.rigCore[r]!;
        if (w.rigAlive[r] !== 0) emit(w, EV.CORE_OUT, w.jx[core]!, w.jy[core]!, r, 0, 0, 0, 0);
        again = true;
      }
    }
  }
  for (let r = 0; r < w.nr; r++) w.rigAskew[r] = knowsUp(w, r) ? 0 : 1;
  // A joint with no beam left is just a bolt: it vanishes. Stones and Cores are joints on their own and stay.
  const deg = w.actJ;
  for (let j = 0; j < w.nj; j++) deg[j] = 0;
  for (let b = 0; b < w.nb; b++) {
    if (bBroken[b] !== 0) continue;
    deg[bA[b]!] = 1;
    deg[bB[b]!] = 1;
  }
  for (let r = 0; r < w.nr; r++) {
    const core = w.rigCore[r]!;
    const root = parent[core]!;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
      let f = jFlags[j]!;
      if ((f & F_DEAD) !== 0) continue;
      if (j === core) {
        if (w.rigAlive[r] === 0) f |= F_DEAD;
      } else {
        if (parent[j] !== root || w.rigAlive[r] === 0) f |= F_DEBRIS;
        if (deg[j] === 0) f |= F_DEAD;
      }
      jFlags[j] = f;
    }
  }
  // A piece that is exactly what it was keeps sleeping (or keeps counting toward sleep); every piece
  // that lost or gained something is wide awake.
  for (let j = 0; j < w.nj; j++) if ((jFlags[j]! & F_DEAD) === 0) nowSize[parent[j]!] = nowSize[parent[j]!]! + 1;
  for (let j = 0; j < w.nj; j++) {
    if (parent[j] !== j || (wasBody[j] === j && wasSize[j] === nowSize[j])) continue;
    w.bodyAwake[j] = 1;
    w.bodyStill[j] = 0;
  }
  w.topoDirty = false;
}

/** Boxes, speeds and masses of the pieces; puts quiet pieces to sleep and wakes those that are disturbed. */
function bodyPass(w: World): void {
  const { jx, jy, jpx, jpy, jvx, jvy, jr, jFlags, jBody, bodyX0, bodyY0, bodyX1, bodyY1, bodySpeed, bodyMass, bodyAwake, bodyStill, bodyHot, bodyMoved, roots } = w;
  const nj = w.nj;
  let nroot = 0;
  for (let r = 0; r < w.nr; r++) {
    w.rigX0[r] = Infinity; w.rigY0[r] = Infinity; w.rigX1[r] = -Infinity; w.rigY1[r] = -Infinity;
    w.rigFoot[r] = 0;
  }
  for (let j = 0; j < nj; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0) continue;
    const root = jBody[j]!;
    if (root === j) {
      bodyX0[j] = Infinity; bodyY0[j] = Infinity; bodyX1[j] = -Infinity; bodyY1[j] = -Infinity;
      bodySpeed[j] = 0; bodyMass[j] = 0; bodyHot[j] = 0; bodyMoved[j] = 0; w.bodyTouch[j] = 0;
      // Its centre is needed within the tick (see `noteKick`), also in the first one of a rig or of a piece that has just come off.
      w.bodyCx[j] = 0; w.bodyCy[j] = 0; w.bodyKick[j] = 0;
      roots[nroot++] = j;
    }
    const x = jx[j]!;
    const y = jy[j]!;
    // How far it got in the last whole tick; and from here on this is "the previous tick" for drawing.
    const mx = x - jpx[j]!;
    const my = y - jpy[j]!;
    if (mx * mx + my * my > bodyMoved[root]!) bodyMoved[root] = mx * mx + my * my;
    jpx[j] = x;
    jpy[j] = y;
    const rad = jr[j]!;
    if (x - rad < bodyX0[root]!) bodyX0[root] = x - rad;
    if (x + rad > bodyX1[root]!) bodyX1[root] = x + rad;
    if (y - rad < bodyY0[root]!) bodyY0[root] = y - rad;
    if (y + rad > bodyY1[root]!) bodyY1[root] = y + rad;
    const v2 = jvx[j]! * jvx[j]! + jvy[j]! * jvy[j]!;
    if (v2 > bodySpeed[root]!) bodySpeed[root] = v2;
    const m = w.jm[j]!;
    bodyMass[root] = bodyMass[root]! + m;
    w.bodyCx[root] = w.bodyCx[root]! + m * x;
    w.bodyCy[root] = w.bodyCy[root]! + m * y;
    const rig = w.jRig[j]!;
    if (rig >= 0) {
      if (x - rad < w.rigX0[rig]!) w.rigX0[rig] = x - rad;
      if (x + rad > w.rigX1[rig]!) w.rigX1[rig] = x + rad;
      if (y - rad < w.rigY0[rig]!) w.rigY0[rig] = y - rad;
      if (y + rad > w.rigY1[rig]!) w.rigY1[rig] = y + rad;
    }
  }
  w.nroot = nroot;
  let slept = false;
  for (let i = 0; i < nroot; i++) {
    const root = roots[i]!;
    if (bodyMass[root]! > 0) {
      w.bodyCx[root] = w.bodyCx[root]! / bodyMass[root]!;
      w.bodyCy[root] = w.bodyCy[root]! / bodyMass[root]!;
    }
    // Stillness is judged by what a whole tick moved, not by the speed of the last small step: a
    // joint that trembles by a thousandth of a unit between small steps is at rest.
    const moved = Math.sqrt(bodyMoved[root]!) * TICK_RATE;
    const speed = Math.sqrt(bodySpeed[root]!);
    bodySpeed[root] = speed > moved ? speed : moved;
    bodyMoved[root] = moved;
    if (bodyAwake[root] === 0) continue;
    if (moved < SLEEP_SPEED && !w.calm) bodyStill[root] = bodyStill[root]! + 1;
    else bodyStill[root] = 0;
    if (bodyStill[root]! > SLEEP_TICKS && !w.calm) {
      bodyAwake[root] = 0;
      slept = true;
    }
  }
  // A rig that is driving or hopping stays awake.
  for (let r = 0; r < w.nr; r++) {
    if (w.rigAlive[r] !== 0 && (w.rigDrive[r] !== 0 || w.rigThrottle[r] !== 0 || w.rigHop[r]! > 0 || w.rigThrust[r] !== 0)) wake(w, w.rigCore[r]!);
  }
  // Pieces whose boxes overlap may touch: they are "hot". A moving piece wakes a sleeping one it reaches. (Loose Cores touch no other piece.)
  if (nroot <= 200) {
    for (let i = 0; i < nroot; i++) {
      const a = roots[i]!;
      if (isLoose(w, a)) continue;
      const ax0 = bodyX0[a]!, ay0 = bodyY0[a]!, ax1 = bodyX1[a]!, ay1 = bodyY1[a]!;
      const aw = bodyAwake[a]!;
      const am = 4 + bodySpeed[a]! * DT;
      for (let k = i + 1; k < nroot; k++) {
        const b = roots[k]!;
        const bw = bodyAwake[b]!;
        if (aw === 0 && bw === 0) continue;
        const m = am + bodySpeed[b]! * DT;
        if (ax0 - m > bodyX1[b]! || ax1 + m < bodyX0[b]! || ay0 - m > bodyY1[b]! || ay1 + m < bodyY0[b]! || isLoose(w, b)) continue;
        bodyHot[a] = 1;
        bodyHot[b] = 1;
        if (aw === 0 && bodyStill[b] === 0) { bodyAwake[a] = 1; bodyStill[a] = 0; }
        if (bw === 0 && bodyStill[a] === 0 && aw !== 0) { bodyAwake[b] = 1; bodyStill[b] = 0; }
      }
    }
  } else {
    for (let i = 0; i < nroot; i++) bodyHot[roots[i]!] = isLoose(w, roots[i]!) ? 0 : 1;
  }
  if (slept) {
    for (let j = 0; j < nj; j++) {
      if (bodyAwake[jBody[j]!] === 0) { jvx[j] = 0; jvy[j] = 0; }
    }
  }
}

/** Lists of what moves this tick, and of what is near enough to the ground to need testing. */
function workLists(w: World): void {
  const { jFlags, jBody, bodyAwake, jw, jx, jy, jr } = w;
  const t = w.terrain;
  const floorY = w.floorY;
  // How far anything that may get knocked about can travel in this tick.
  let fastest = 0;
  for (let i = 0; i < w.nroot; i++) {
    const root = w.roots[i]!;
    if (w.bodyHot[root] !== 0 && w.bodySpeed[root]! > fastest) fastest = w.bodySpeed[root]!;
  }
  const { bodySpeed, bodyHot } = w;
  let n = 0;
  let g = 0;
  for (let j = 0; j < w.nj; j++) {
    const body = jBody[j]!;
    if ((jFlags[j]! & F_DEAD) !== 0 || jw[j] === 0 || bodyAwake[body] === 0) continue;
    w.actJ[n++] = j;
    const x = jx[j]!;
    const y = jy[j]!;
    // Only what could reach the ground within this tick is tested against it in the small steps.
    const reach = jr[j]! + 10 + (bodyHot[body] !== 0 ? fastest : bodySpeed[body]!) * DT * 1.5;
    if (y + reach > floorY || (t !== null && groundGap(t, x, y) < reach)) w.gj[g++] = j;
  }
  w.nActJ = n;
  w.nGJ = g;
  n = 0;
  const { bA, bB, bBroken } = w;
  for (let b = 0; b < w.nb; b++) {
    if (bBroken[b] === 0 && bodyAwake[jBody[bA[b]!]!] !== 0) w.actB[n++] = b;
  }
  w.nActB = n;
  g = 0;
  for (let s = 0; s < w.ns2; s++) {
    const b = w.sBeam[s]!;
    if (bBroken[b] !== 0) continue;
    const a = bA[b]!;
    if (bodyAwake[jBody[a]!] === 0) continue;
    const c = bB[b]!;
    const f = w.sT[s]!;
    const x = jx[a]! + (jx[c]! - jx[a]!) * f;
    const y = jy[a]! + (jy[c]! - jy[a]!) * f;
    const body = jBody[a]!;
    const reach = 10 + ((w.bFlags[b]! & B_BELT) !== 0 ? jr[a]! : 0) + (bodyHot[body] !== 0 ? fastest : bodySpeed[body]!) * DT * 1.5;
    if (y + reach > floorY || (t !== null && groundGap(t, x, y) < reach)) w.gs[g++] = s;
  }
  w.nGS = g;
}

// ---------------------------------------------------------------------------------------------
// Rig against rig: every joint and every extra point of a beam, against the beams of other pieces.

function addPair(w: World, id: number, px: number, py: number, rad: number, body: number, b: number): void {
  const a = w.bA[b]!;
  const other = w.jBody[a]!;
  if (other === body) return;
  if (w.bodyAwake[body] === 0 && w.bodyAwake[other] === 0) return;
  // What has come off its own rig passes through a Core that is still in its cradle. (One that is out meets nobody: it is never "hot".)
  if (id >= 0 && (w.jFlags[id]! & F_CORE) !== 0 && w.bRig[b] === w.jRig[id]) return;
  if (w.nPair >= MAX_PAIRS) return;
  const c = w.bB[b]!;
  const ax = w.jx[a]!;
  const ay = w.jy[a]!;
  const ex = w.jx[c]! - ax;
  const ey = w.jy[c]! - ay;
  const l2 = ex * ex + ey * ey;
  let f = l2 > 0 ? ((px - ax) * ex + (py - ay) * ey) / l2 : 0;
  if (f < 0) f = 0;
  else if (f > 1) f = 1;
  const dx = px - (ax + ex * f);
  const dy = py - (ay + ey * f);
  const reach = rad + BEAM_HALF + 3 + (w.bodySpeed[body]! + w.bodySpeed[other]!) * DT;
  if (dx * dx + dy * dy > reach * reach) return;
  const k = w.nPair++;
  w.pairP[k] = id;
  w.pairB[k] = b;
  w.pairSide[k] = ex * (py - ay) - ey * (px - ax) >= 0 ? 1 : -1;
  w.pairHit[k] = 0;
}

function pairPass(w: World): void {
  w.nPair = 0;
  const { roots, bodyHot, bodyX0, bodyY0, bodyX1, bodyY1, bodySpeed, jBody, jFlags, jx, jy, bA, bB, bBroken } = w;
  let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity, fastest = 0;
  for (let i = 0; i < w.nroot; i++) {
    const r = roots[i]!;
    if (bodyHot[r] === 0) continue;
    if (bodyX0[r]! < gx0) gx0 = bodyX0[r]!;
    if (bodyY0[r]! < gy0) gy0 = bodyY0[r]!;
    if (bodyX1[r]! > gx1) gx1 = bodyX1[r]!;
    if (bodyY1[r]! > gy1) gy1 = bodyY1[r]!;
    if (bodySpeed[r]! > fastest) fastest = bodySpeed[r]!;
  }
  if (!(gx1 >= gx0)) return;
  // (Never less than `addPair` looks for: the biggest wheel reaches further than a joint.)
  const pad = Math.max(20, w.widest + 6) + Math.min(60, 2 * fastest * DT);
  gx0 -= pad; gy0 -= pad; gx1 += pad; gy1 += pad;
  let cell = 48;
  let cols = Math.floor((gx1 - gx0) / cell) + 1;
  let rows = Math.floor((gy1 - gy0) / cell) + 1;
  while (cols * rows > 4096) {
    cell *= 2;
    cols = Math.floor((gx1 - gx0) / cell) + 1;
    rows = Math.floor((gy1 - gy0) / cell) + 1;
  }
  const ncell = cols * rows;
  const start = w.cellStart;
  const fill = w.cellFill;
  for (let i = 0; i <= ncell; i++) start[i] = 0;
  // Count, then place: each beam goes into every cell its padded box touches.
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1) {
      let sum = 0;
      for (let i = 0; i < ncell; i++) {
        const c = start[i]!;
        start[i] = sum;
        fill[i] = sum;
        sum += c;
      }
      start[ncell] = sum;
      if (w.cellItems.length < sum) w.cellItems = new Int32Array(sum * 2);
    }
    const items = w.cellItems;
    for (let b = 0; b < w.nb; b++) {
      if (bBroken[b] !== 0) continue;
      const a = bA[b]!;
      if (bodyHot[jBody[a]!] === 0) continue;
      const c = bB[b]!;
      const ax = jx[a]!, ay = jy[a]!, bx = jx[c]!, by = jy[c]!;
      const cx0 = Math.floor(((ax < bx ? ax : bx) - pad - gx0) / cell);
      const cx1 = Math.floor(((ax > bx ? ax : bx) + pad - gx0) / cell);
      const cy0 = Math.floor(((ay < by ? ay : by) - pad - gy0) / cell);
      const cy1 = Math.floor(((ay > by ? ay : by) + pad - gy0) / cell);
      // A long slanting beam has a big box but touches only the cells along it: the others are left out.
      const long = cx1 - cx0 > 2 && cy1 - cy0 > 2;
      const ex = bx - ax;
      const ey = by - ay;
      const off = pad + cell * 0.7072;
      const most = off * off * (ex * ex + ey * ey);
      for (let cy = cy0 < 0 ? 0 : cy0; cy <= cy1 && cy < rows; cy++) {
        for (let cx = cx0 < 0 ? 0 : cx0; cx <= cx1 && cx < cols; cx++) {
          if (long) {
            const side = ex * (gy0 + (cy + 0.5) * cell - ay) - ey * (gx0 + (cx + 0.5) * cell - ax);
            if (side * side > most) continue;
          }
          const ci = cy * cols + cx;
          if (pass === 0) start[ci] = start[ci]! + 1;
          else { items[fill[ci]!] = b; fill[ci] = fill[ci]! + 1; }
        }
      }
    }
  }
  const items = w.cellItems;
  // (With the list full, the rest is left out: the same ones everywhere, because the order is fixed.)
  for (let j = 0; j < w.nj && w.nPair < MAX_PAIRS; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0) continue;
    const body = jBody[j]!;
    if (bodyHot[body] === 0) continue;
    const x = jx[j]!;
    const y = jy[j]!;
    const ci = Math.floor((y - gy0) / cell) * cols + Math.floor((x - gx0) / cell);
    for (let k = start[ci]!; k < start[ci + 1]!; k++) addPair(w, j, x, y, w.jr[j]!, body, items[k]!);
  }
  // Between rigs, the points along a beam matter only on long beams: on a short one the two joints
  // at its ends are near enough to stop anything from slipping through.
  const { bLen } = w;
  for (let s = 0; s < w.ns2 && w.nPair < MAX_PAIRS; s++) {
    const b = w.sBeam[s]!;
    if (bBroken[b] !== 0 || bLen[b]! < PAIR_SAMPLE_MIN) continue;
    const a = bA[b]!;
    const body = jBody[a]!;
    if (bodyHot[body] === 0) continue;
    const c = bB[b]!;
    const f = w.sT[s]!;
    const x = jx[a]! + (jx[c]! - jx[a]!) * f;
    const y = jy[a]! + (jy[c]! - jy[a]!) * f;
    const ci = Math.floor((y - gy0) / cell) * cols + Math.floor((x - gx0) / cell);
    for (let k = start[ci]!; k < start[ci + 1]!; k++) addPair(w, -1 - s, x, y, BEAM_HALF, body, items[k]!);
  }
}

/** Whether two rigs are in the same team. */
function mates(w: World, a: number, b: number): boolean {
  return b >= 0 && w.rigTeam[a]! >= 0 && w.rigTeam[a] === w.rigTeam[b];
}

function damageCore(w: World, rig: number, damage: number, attacker: number, x: number, y: number): void {
  if (w.rigAlive[rig] === 0 || damage <= 0) return;
  damage *= w.atWork < SHELLS.length ? w.coreHarm * (SHELLS[w.atWork]!.core ?? 1) : w.atWork === BY_CRASH ? w.harm * CORE_KNOCKS : w.harm;
  const lost = w.rigFrom[rig]! - w.rigHp[rig]!;
  let share = (Math.min(CORE_HIT_MOST, damage / CORE_TOUGH) * CORE_HARDENS) / (CORE_HARDENS + lost) * w.rigSoft[rig]!;
  if (w.atWork === BY_TANK) {
    share = Math.min(share, TANK_CORE_MOST - w.rigBurnt[rig]!);
    if (share > 0) w.rigBurnt[rig] = w.rigBurnt[rig]! + share;
  }
  if (share <= 0) return;
  w.rigHp[rig] = w.rigHp[rig]! - share;
  if (attacker >= 0 && attacker !== rig && !mates(w, attacker, rig)) {
    w.rigDealt[attacker] = w.rigDealt[attacker]! + share * CORE_TOUGH;
    w.dealtBy[w.atWork] = w.dealtBy[w.atWork]! + share * CORE_TOUGH;
  }
  emit(w, EV.CORE_HIT, x, y, rig, share, Math.max(0, w.rigHp[rig]!), attacker, 0);
  if (w.rigHp[rig]! <= 0) loseCore(w, rig, 0, attacker);
}

function loseCore(w: World, rig: number, cause: number, by: number): void {
  if (w.rigAlive[rig] === 0) return;
  w.rigLost[rig] = cause === 1 ? LOST.FALL : cause === 2 ? LOST.RUIN : w.atWork === BY_CRASH ? LOST.CRASH : LOST.SHOT;
  w.rigLostBy[rig] = by;
  w.rigAlive[rig] = 0;
  w.rigHp[rig] = 0;
  const core = w.rigCore[rig]!;
  emit(w, EV.CORE_LOST, w.jx[core]!, w.jy[core]!, rig, cause, by, w.atWork, 0);
  w.topoDirty = true;
}

function damageBeam(w: World, b: number, damage: number, attacker: number, cause: number, x: number, y: number): void {
  if (w.bBroken[b] !== 0 || damage <= 0) return;
  damage *= w.harm;
  const add = damage / MATERIALS[w.bMat[b]!]!.tough;
  w.bWear[b] = w.bWear[b]! + add;
  // A weakened beam may no longer hold what it held: its rig has to be looked at again.
  wake(w, w.bA[b]!);
  const rig = w.bRig[b]!;
  if (attacker >= 0 && attacker !== rig && !mates(w, attacker, rig)) {
    w.rigDealt[attacker] = w.rigDealt[attacker]! + damage;
    w.dealtBy[w.atWork] = w.dealtBy[w.atWork]! + damage;
  }
  if (cause !== 2) emit(w, EV.HIT, x, y, rig, b, add, attacker, cause === 3 ? 1 : 0);
  if (w.bWear[b]! >= 1) {
    w.bWear[b] = 1;
    breakBeam(w, b, cause);
  }
}

function damagePart(w: World, j: number, damage: number, attacker: number): void {
  const kind = w.jPart[j]!;
  if (kind < 0 || damage <= 0) return;
  damage *= w.harm;
  if (kind === PART_TANK && w.atWork === BY_TANK) damage *= TANK_CATCHES;
  w.jPartWear[j] = w.jPartWear[j]! + damage / PARTS[kind]!.tough;
  if (w.jPartWear[j]! >= 1) {
    emit(w, EV.PART_LOST, w.jx[j]!, w.jy[j]!, w.jRig[j]!, j, kind, 0, 0);
    w.jPart[j] = -1;
    if (kind === PART_TANK && w.nTk < w.tkJ.length) {
      w.tkJ[w.nTk] = j; w.tkBy[w.nTk] = attacker; w.tkFull[w.nTk] = w.rigFull[w.jRig[j]!]!;
      w.nTk++;
    }
    if ((w.jFlags[j]! & F_WHEEL) !== 0) {
      w.jFlags[j] = w.jFlags[j]! & ~(F_WHEEL | F_TRACK);
      w.jr[j] = JOINT_R;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The small step

let hitNx = 0;
let hitNy = 0;
/** The wheel asked about last is pressed further into the ground than its tyre gives, or onto something thin: `nearest` had to find the way out. */
let hitDeep = false;

/** How deep a circle is in the ground: above 0 with the way out in hitNx, hitNy; -1 if buried; 0 if clear. */
function probeGround(w: World, x: number, y: number, r: number): number {
  let best = 0;
  hitDeep = false;
  if (y + r > w.floorY) {
    best = y + r - w.floorY;
    hitNx = 0;
    hitNy = -1;
  }
  const t = w.terrain;
  if (t === null) return best;
  if (r > 4) {
    // A wheel or a Core: find where its rim is deepest, in two looks.
    let bv = 0, bgx = 0, bgy = 0;
    for (let k = 0; k < 8; k++) {
      const v = density(t, x + r * RIM_X[k]!, y + r * RIM_Y[k]!);
      if (v > bv) { bv = v; bgx = t.gx; bgy = t.gy; }
    }
    if (bv <= 0) return best;
    let g = Math.sqrt(bgx * bgx + bgy * bgy);
    // (Deeper in than a tyre gives, 4 units or a density of 22.5, the slope at one point of the rim says too little.)
    if (g >= 0.1 && bv < 22.5) {
      // The rim point that reaches furthest into the ground.
      const ux = bgx / g;
      const uy = bgy / g;
      const v = density(t, x + ux * r, y + uy * r);
      g = Math.sqrt(t.gx * t.gx + t.gy * t.gy);
      // (It only counts if the way out leads back to the wheel, within 45 degrees, and not out at the end or the far side of a thin plate.)
      if (v > 12.5 && g >= 0.1 && t.gx * ux + t.gy * uy > 0.7 * g) {
        const d = (v - 12.5) / (g < 1.2 ? 1.2 : g);
        if (d > best) { best = d; hitNx = -t.gx / g; hitNy = -t.gy / g; }
        return best;
      }
    }
    return bv > 12.5 ? nearest(w, x, y, r, best) : best;
  }
  const v = density(t, x, y);
  if (v <= 0) return best;
  const g2 = t.gx * t.gx + t.gy * t.gy;
  if (g2 < 0.01) return v > 20 ? -1 : best;
  const g = Math.sqrt(g2);
  const d = (v - 12.5) / (g < 1.2 ? 1.2 : g) + r;
  if (d > best) { best = d; hitNx = -t.gx / g; hitNy = -t.gy / g; }
  return best;
}
/** How far it is from a point in the air to the ground in a direction, up to `most`; `here`: the density at the point. */
function clearTo(t: Terrain, x: number, y: number, ux: number, uy: number, most: number, here: number): number {
  let before = here;
  for (let d = 1; d < most + 1; d++) {
    const v = density(t, x + ux * d, y + uy * d);
    if (v > 12.5) return Math.min(most, d - (v - 12.5) / (v - before));
    before = v;
  }
  return most;
}
/**
 * For a wheel whose rim is in the ground where the rim cannot tell which way is out: deep in, or past the middle of something thin, like the
 * plate of a bridge or the lip of a gap. There it felt no ground at all, sank in up to its axle and stayed. So the point of the ground that is
 * nearest to its middle is looked for: away from that is out.
 */
function nearest(w: World, x: number, y: number, r: number, best: number): number {
  const t = w.terrain!;
  const v = density(t, x, y);
  if (v > 20) return -1;
  let nx = 0;
  let ny = -1;
  let depth = r;
  if (v > 12.5) {
    // Its middle is in already, but the way out can still be felt there. (Where it cannot: up.)
    const g = Math.sqrt(t.gx * t.gx + t.gy * t.gy);
    if (g >= 0.1) { nx = -t.gx / g; ny = -t.gy / g; depth = r + (v - 12.5) / (g < 1.2 ? 1.2 : g); }
  } else {
    let k = -1;
    let near = r;
    for (let i = 0; i < 8; i++) {
      const d = clearTo(t, x, y, RIM_X[i]!, RIM_Y[i]!, near, v);
      if (d < near) { near = d; k = i; }
    }
    if (k < 0) return best;
    // Closer: between the directions beside it, half as far apart each time.
    let ux = RIM_X[k]!, uy = RIM_Y[k]!;
    let ax = RIM_X[(k + 7) & 7]!, ay = RIM_Y[(k + 7) & 7]!, bx = RIM_X[(k + 1) & 7]!, by = RIM_Y[(k + 1) & 7]!;
    for (let i = 0; i < 4; i++) {
      let s = 1 / Math.sqrt((ux + ax) * (ux + ax) + (uy + ay) * (uy + ay));
      const px = (ux + ax) * s, py = (uy + ay) * s;
      s = 1 / Math.sqrt((ux + bx) * (ux + bx) + (uy + by) * (uy + by));
      const qx = (ux + bx) * s, qy = (uy + by) * s;
      const dp = clearTo(t, x, y, px, py, near, v);
      const dq = clearTo(t, x, y, qx, qy, Math.min(near, dp), v);
      if (dq < near && dq < dp) { ax = ux; ay = uy; ux = qx; uy = qy; near = dq; }
      else if (dp < near) { bx = ux; by = uy; ux = px; uy = py; near = dp; }
      else { ax = px; ay = py; bx = qx; by = qy; }
    }
    nx = -ux;
    ny = -uy;
    depth = r - near;
  }
  if (depth <= best) return best;
  hitNx = nx;
  hitNy = ny;
  hitDeep = true;
  return depth;
}
/**
 * The same for a loose Core, that came from (fromX, fromY) in this small step. Being fast and alone it would find its way through whatever is
 * thinner than itself: a wall of a few units between the eight points, or the corner where a floor and a roof meet. So its middle never gets
 * into the ground from outside, and a thin edge that `probeGround` looks past pushes it back the way of the points of its rim that are in it.
 */
function probeCore(w: World, x: number, y: number, fromX: number, fromY: number): number {
  const t = w.terrain;
  if (t !== null && density(t, x, y) > 12.5 && density(t, fromX, fromY) <= 12.5) return -1;
  const depth = probeGround(w, x, y, CORE_R);
  if (depth !== 0 || t === null) return depth;
  let nx = 0;
  let ny = 0;
  for (let k = 0; k < 8; k++) if (density(t, x + CORE_R * RIM_X[k]!, y + CORE_R * RIM_Y[k]!) > 12.5) { nx -= RIM_X[k]!; ny -= RIM_Y[k]!; }
  const n = Math.sqrt(nx * nx + ny * ny);
  if (n < 0.1) return 0;
  nx /= n;
  ny /= n;
  let near = CORE_R - 1;
  while (near > 0 && density(t, x - nx * near, y - ny * near) > 12.5) near--;
  hitNx = nx;
  hitNy = ny;
  return CORE_R - near;
}
const D = 0.7071067811865476;
const RIM_X = [0, D, 1, D, 0, -D, -1, -D];
const RIM_Y = [1, D, 0, -D, -1, -D, 0, D];

function impact(w: World, k: number, impulse: number, x: number, y: number): void {
  const b = w.pairB[k]!;
  const id = w.pairP[k]!;
  const damage = impulse * IMPACT_DAMAGE;
  w.atWork = BY_CRASH;
  const rigB = w.bRig[b]!;
  let rigP: number;
  if (id >= 0) {
    rigP = w.jRig[id]!;
    if ((w.jFlags[id]! & F_CORE) !== 0 && rigP >= 0) damageCore(w, rigP, damage, rigB, x, y);
    damagePart(w, id, damage, rigB);
  } else {
    const b1 = w.sBeam[-1 - id]!;
    rigP = w.bRig[b1]!;
    damageBeam(w, b1, damage, rigB, 3, x, y);
  }
  damageBeam(w, b, damage, rigP, 3, x, y);
}

/** What the ground pushes a wheel out in one small step: `deep` it is in the ground, by `into` it came nearer in this step; `light` is 1 / mass. */
function tyre(deep: number, r: number, light: number, into: number): number {
  const give = r * TYRE_GIVE < TYRE_MOST ? r * TYRE_GIVE : TYRE_MOST;
  const soft = deep < give ? deep : give;
  let out = (soft * light) / (light + TYRE_SOFT) + (deep - soft);
  if (into > 0) {
    const c = TYRE_DAMP * H * light;
    out += (into * c) / (1 + c);
    if (out > deep) out = deep;
  }
  return out;
}

/** Adds what the engine's pull at a point (an impulse along x and y) does to turn the rig, for `frictionPass`. */
function noteKick(w: World, rig: number, root: number, x: number, y: number, px: number, py: number): void {
  const ax = w.rigAx[rig]!;
  const ay = w.rigAy[rig]!;
  // Only the part along the rig: a wheel that climbs lifts its own end.
  w.bodyKick[root] = w.bodyKick[root]! + (px * ax + py * ay) * ((x - w.bodyCx[root]!) * ay - (y - w.bodyCy[root]!) * ax);
}

function substep(w: World, flip: boolean): void {
  const { jx, jy, jsx, jsy, jvx, jvy, jw, jr, jFlags, jRig, bA, bB, bLen, bMat, bLam, bAlpha, bGive, bBroken, bFlags, jBody, bodyAwake, bodyTouch, jSpeed, jPull, jGrip } = w;
  const actJ = w.actJ;
  const nActJ = w.nActJ;
  const gh = w.gravity * H;
  const max2 = MAX_SPEED * MAX_SPEED;
  for (let k = 0; k < w.nThr; k++) {
    const j = w.thrJ[k]!;
    jvx[j] = jvx[j]! + w.thrX[k]!;
    jvy[j] = jvy[j]! + w.thrY[k]!;
  }
  for (let k = 0; k < nActJ; k++) {
    const j = actJ[k]!;
    let vx = jvx[j]!;
    let vy = jvy[j]! + gh;
    const s2 = vx * vx + vy * vy;
    if (s2 > max2) {
      const s = MAX_SPEED / Math.sqrt(s2);
      vx *= s;
      vy *= s;
    }
    jvx[j] = vx;
    jvy[j] = vy;
    const x = jx[j]!;
    const y = jy[j]!;
    jsx[j] = x;
    jsy[j] = y;
    jx[j] = x + vx * H;
    jy[j] = y + vy * H;
  }

  // (The load test of the build screen looks for the resting shape: dampers would only make that take longer.)
  const struts = !w.calm;
  // Beams. The order turns round every small step, so corrections travel both ways through a rig.
  const actB = w.actB;
  const nActB = w.nActB;
  for (let k = 0; k < nActB; k++) {
    const b = actB[flip ? nActB - 1 - k : k]!;
    if (bBroken[b] !== 0) continue;
    const a = bA[b]!;
    const c = bB[b]!;
    const dx = jx[c]! - jx[a]!;
    const dy = jy[c]! - jy[a]!;
    const len = Math.sqrt(dx * dx + dy * dy);
    const err = len - bLen[b]!;
    // A cable goes slack instead of pushing.
    if ((err < 0 && bMat[b] === MAT_CABLE) || len < 1e-9) continue;
    const wa = jw[a]!;
    const wc = jw[c]!;
    // Springy up to twice the stretch at its breaking load, rigid beyond: a beam about to snap is
    // not a rubber band, and a hard landing cannot push a joint through to the wrong side.
    const give = bGive[b]!;
    let dl: number;
    if (err > give) dl = -give / (wa + wc + bAlpha[b]!) - (err - give) / (wa + wc);
    else if (err < -give) dl = give / (wa + wc + bAlpha[b]!) - (err + give) / (wa + wc);
    else {
      dl = -err / (wa + wc + bAlpha[b]!);
      // A strut that carries a wheel is a shock absorber: it does not spring back after a knock.
      if (struts && (bFlags[b]! & B_STRUT) !== 0) {
        const px = jsx[c]! - jsx[a]!;
        const py = jsy[c]! - jsy[a]!;
        dl = -(err + STRUT_DAMP * (len - Math.sqrt(px * px + py * py))) / ((wa + wc) * (1 + STRUT_DAMP) + bAlpha[b]!);
      }
    }
    const s = dl / len;
    jx[a] = jx[a]! - wa * s * dx;
    jy[a] = jy[a]! - wa * s * dy;
    jx[c] = jx[c]! + wc * s * dx;
    jy[c] = jy[c]! + wc * s * dy;
    bLam[b] = bLam[b]! + dl;
  }

  // Joints against the ground.
  const { gj, cDepth, cNx, cNy, cVn } = w;
  const nGJ = w.nGJ;
  const t = w.terrain;
  for (let k = 0; k < nGJ; k++) {
    const j = gj[k]!;
    cDepth[k] = 0;
    let x = jx[j]!;
    let y = jy[j]!;
    const rad = jr[j]!;
    const loose = (jFlags[j]! & F_CORE) !== 0 && w.rigOut[jRig[j]!] !== 0;
    let depth = loose ? probeCore(w, x, y, jsx[j]!, jsy[j]!) : probeGround(w, x, y, rad);
    if (depth === 0) continue;
    if (depth < 0) {
      // Buried (thrown in by a blast, or ground changed around it): back to where it was, else slowly up.
      x = jsx[j]!;
      y = jsy[j]!;
      if (t !== null && density(t, x, y) > 20) y -= 0.5;
      jx[j] = x;
      jy[j] = y;
      cDepth[k] = 1e-9;
      cNx[k] = 0;
      cNy[k] = -1;
      cVn[k] = 0;
      if (loose && t !== null && density(t, x, y) > 12.5) w.rigFoot[jRig[j]!] = 1;
      continue;
    }
    const nx = hitNx;
    const ny = hitNy;
    const f = jFlags[j]!;
    if ((f & F_WHEEL) !== 0) {
      // A wheel has a tyre: the first units of sinking in are taken up softly, like a spring. All
      // wheels of a rig then stay on the ground and share its weight, instead of taking turns.
      depth = tyre(depth, rad, jw[j]!, w.calm ? 0 : (jsx[j]! - x) * nx + (jsy[j]! - y) * ny);
    }
    if (depth > GROUND_PUSH) depth = GROUND_PUSH;
    x += nx * depth;
    y += ny * depth;
    // Friction works along the ground, on how far the joint slid in this small step.
    const tx = -ny;
    const ty = nx;
    const slide = (x - jsx[j]!) * tx + (y - jsy[j]!) * ty;
    const rig = jRig[j]!;
    let fix: number;
    const mine = rig >= 0 && (f & F_DEBRIS) === 0;
    const braced = mine && w.rigBrace[rig] !== 0;
    let drive = mine && !braced ? w.rigThrottle[rig]! : 0;
    // A wheel pressed into the edge behind the rig would pull downward there, and hold the rig fast between the two sides of a gap: the harder
    // it pulled, the firmer. So it neither pulls nor grips, and slides off.
    const slips = hitDeep && (f & F_WHEEL) !== 0 && drive * nx > 0;
    if (slips) drive = 0;
    if ((f & F_WHEEL) !== 0 && drive !== 0) {
      // A driven wheel wants to move along the ground at its own speed, as hard as grip and engine allow.
      let lim = jGrip[j]! * depth;
      const engine = jPull[j]! * GRAVITY * jw[j]! * H * H;
      if (engine < lim) lim = engine;
      fix = drive * jSpeed[j]! * H - slide;
      if (fix > lim) fix = lim;
      else if (fix < -lim) fix = -lim;
      const p = (fix * INV_H) / jw[j]!;
      noteKick(w, rig, jBody[j]!, x, y, tx * p, ty * p);
    } else if ((f & F_CORE) !== 0 && mine && w.rigSteered[rig] !== 0) {
      // A steered Core rolls up to its speed the more briskly the further it is from it: so it is slower uphill.
      const roll = w.rigRoll[rig]!;
      const want = roll * CORE_ROLL_SPEED * H - slide;
      let lim = CORE_ROLL_GRIP * depth;
      if (roll === 0) fix = want;
      else {
        // Faster than that already (downhill): it runs on.
        if (want * roll < 0) lim = 0.04 * depth;
        fix = want * CORE_ROLL_PUSH * H;
      }
      if (fix > lim) fix = lim;
      else if (fix < -lim) fix = -lim;
    } else if ((f & (F_FOOT | F_CORE)) !== 0 && drive !== 0 && (f & F_WHEEL) === 0) {
      let lim = FRICTION_GROUND * depth;
      const engine = CRADLE_PULL * GRAVITY * jw[j]! * H * H;
      if (engine < lim) lim = engine;
      fix = drive * CRADLE_SPEED * H - slide;
      if (fix > lim) fix = lim;
      else if (fix < -lim) fix = -lim;
    } else {
      // A free Core rolls; everything else grips.
      let mu = (f & F_WHEEL) !== 0 ? jGrip[j]! : (f & F_CORE) !== 0 && mine && w.rigOut[rig] !== 0 ? 0.04 : FRICTION_GROUND;
      if (braced) mu *= BRACE_GRIP;
      if (slips) mu = 0;
      const lim = mu * depth;
      fix = -slide;
      if (fix > lim) fix = lim;
      else if (fix < -lim) fix = -lim;
    }
    jx[j] = x + tx * fix;
    jy[j] = y + ty * fix;
    bodyTouch[jBody[j]!] = 1;
    if (loose) w.rigFoot[rig] = w.rigFoot[rig]! | (ny < -CORE_UNDER ? 1 : 0) | (nx > CORE_UNDER ? 2 : nx < -CORE_UNDER ? 4 : 0);
    cDepth[k] = depth;
    cNx[k] = nx;
    cNy[k] = ny;
    cVn[k] = jvx[j]! * nx + jvy[j]! * ny;
  }

  // Points along beams against the ground.
  const { gs, sBeam, sT } = w;
  const nGS = w.nGS;
  for (let k = 0; k < nGS; k++) {
    const s = gs[k]!;
    const b = sBeam[s]!;
    if (bBroken[b] !== 0) continue;
    const a = bA[b]!;
    const c = bB[b]!;
    const f = sT[s]!;
    const g = 1 - f;
    const x = jx[a]! * g + jx[c]! * f;
    const y = jy[a]! * g + jy[c]! * f;
    // A belt is round, soft and driven like the tracks at its two ends.
    const belt = (bFlags[b]! & B_BELT) !== 0 && (jFlags[a]! & jFlags[c]! & F_TRACK) !== 0;
    let depth = probeGround(w, x, y, belt ? jr[a]! : BEAM_HALF);
    if (depth <= 0) continue;
    const nx = hitNx;
    const ny = hitNy;
    const wa = jw[a]! * g;
    const wc = jw[c]! * f;
    const den = wa * g + wc * f;
    if (den <= 0) continue;
    const mx0 = (jx[a]! - jsx[a]!) * g + (jx[c]! - jsx[c]!) * f;
    const my0 = (jy[a]! - jsy[a]!) * g + (jy[c]! - jsy[c]!) * f;
    if (belt) depth = tyre(depth, jr[a]!, den, w.calm ? 0 : -(mx0 * nx + my0 * ny));
    if (depth > GROUND_PUSH) depth = GROUND_PUSH;
    const tx = -ny;
    const ty = nx;
    const slide = (mx0 + nx * depth) * tx + (my0 + ny * depth) * ty;
    const rig = jRig[a]!;
    const braced = rig >= 0 && w.rigBrace[rig] !== 0;
    let grip = belt ? jGrip[a]! : FRICTION_GROUND;
    let drive = belt && !braced && (jFlags[a]! & F_DEBRIS) === 0 ? w.rigThrottle[rig]! : 0;
    let speed = jSpeed[a]!;
    let pull = jPull[a]! * BELT_PULL;
    // (Up a wall, too, but not along a ceiling: there it would push back.)
    if (!belt && ny < 0.5 && rig >= 0 && !braced && w.rigThrottle[rig] !== 0 && (jFlags[a]! & F_DEBRIS) === 0) {
      if ((bFlags[b]! & B_STRUT) !== 0) {
        // The rim of a gap between a wheel and its strut was a hook: the harder the other wheels pulled, the firmer it held. So the pull of a
        // wheel works along its strut as well, which climbs until the wheel is on the ground again.
        const wheel = (jFlags[a]! & F_WHEEL) !== 0 ? a : c;
        if ((jFlags[wheel]! & F_WHEEL) !== 0) {
          grip = jGrip[wheel]!;
          drive = w.rigThrottle[rig]!;
          speed = jSpeed[wheel]!;
          pull = jPull[wheel]!;
        }
      } else if ((jFlags[a]! & jFlags[c]! & F_FOOT) !== 0) {
        // The weak drive of the cradle works along its whole underside, not only at the joints: it does not stay lying on a rim.
        drive = w.rigThrottle[rig]!;
        speed = CRADLE_SPEED;
        pull = CRADLE_PULL;
      }
    }
    let fix = drive * speed * H - slide;
    let lim = (braced ? grip * BRACE_GRIP : grip) * depth;
    if (drive !== 0) {
      const engine = pull * GRAVITY * den * H * H;
      if (engine < lim) lim = engine;
    }
    if (fix > lim) fix = lim;
    else if (fix < -lim) fix = -lim;
    if (drive !== 0) {
      const p = (fix * INV_H) / den;
      noteKick(w, rig, jBody[a]!, x, y, tx * p, ty * p);
    }
    const mx = (nx * depth + tx * fix) / den;
    const my = (ny * depth + ty * fix) / den;
    bodyTouch[jBody[a]!] = 1;
    jx[a] = jx[a]! + mx * wa;
    jy[a] = jy[a]! + my * wa;
    jx[c] = jx[c]! + mx * wc;
    jy[c] = jy[c]! + my * wc;
  }

  // Rig against rig.
  const { pairP, pairB, pairSide, pairHit } = w;
  const nPair = w.nPair;
  for (let k = 0; k < nPair; k++) {
    const b = pairB[k]!;
    if (bBroken[b] !== 0) continue;
    const id = pairP[k]!;
    const a2 = bA[b]!;
    const c2 = bB[b]!;
    let px: number, py: number, wp: number, rad: number, a1 = -1, c1 = -1, f1 = 0;
    if (id >= 0) {
      if ((jFlags[id]! & F_DEAD) !== 0) continue;
      px = jx[id]!;
      py = jy[id]!;
      wp = jw[id]!;
      rad = jr[id]!;
      a1 = id;
    } else {
      const s = -1 - id;
      const b1 = sBeam[s]!;
      if (bBroken[b1] !== 0) continue;
      a1 = bA[b1]!;
      c1 = bB[b1]!;
      f1 = sT[s]!;
      px = jx[a1]! * (1 - f1) + jx[c1]! * f1;
      py = jy[a1]! * (1 - f1) + jy[c1]! * f1;
      wp = jw[a1]! * (1 - f1) * (1 - f1) + jw[c1]! * f1 * f1;
      rad = BEAM_HALF;
    }
    const ax = jx[a2]!;
    const ay = jy[a2]!;
    const ex = jx[c2]! - ax;
    const ey = jy[c2]! - ay;
    const l2 = ex * ex + ey * ey;
    if (l2 < 1e-12) continue;
    let f2 = ((px - ax) * ex + (py - ay) * ey) / l2;
    if (f2 < 0) f2 = 0;
    else if (f2 > 1) f2 = 1;
    let dx = px - (ax + ex * f2);
    let dy = py - (ay + ey * f2);
    const d2 = dx * dx + dy * dy;
    const reach = rad + BEAM_HALF;
    // A point that has got to the far side of a beam within this tick is pushed back the way it came.
    const side = pairSide[k]!;
    const crossed = f2 > 0 && f2 < 1 && (ex * (py - ay) - ey * (px - ax)) * side < 0;
    if (!crossed && d2 >= reach * reach) continue;
    const dist = Math.sqrt(d2);
    let over: number;
    if (dist > 1e-9 && !crossed) {
      dx /= dist;
      dy /= dist;
      over = reach - dist;
    } else {
      const l = Math.sqrt(l2);
      dx = (-ey / l) * side;
      dy = (ex / l) * side;
      over = reach + dist;
    }
    const g2 = 1 - f2;
    const wq = jw[a2]! * g2 * g2 + jw[c2]! * f2 * f2;
    const wsum = wp + wq;
    if (wsum <= 0) continue;
    const bodyP = jBody[a1]!;
    const bodyQ = jBody[a2]!;
    const rigP = jRig[a1]!;
    const rigQ = jRig[a2]!;
    let slip = false;
    if (rigP !== rigQ && rigP >= 0 && rigQ >= 0 && ((jFlags[a1]! | jFlags[a2]!) & F_DEBRIS) === 0) {
      w.rigMet[rigP] = rigQ;
      w.rigMet[rigQ] = rigP;
      slip = w.rigCling[rigP]! > CLING_TICKS || w.rigCling[rigQ]! > CLING_TICKS;
    }
    if (bodyAwake[bodyP] === 0) { bodyAwake[bodyP] = 1; w.bodyStill[bodyP] = 0; }
    if (bodyAwake[bodyQ] === 0) { bodyAwake[bodyQ] = 1; w.bodyStill[bodyQ] = 0; }
    if (pairHit[k] === 0) {
      let vx: number, vy: number;
      if (c1 < 0) { vx = jvx[a1]!; vy = jvy[a1]!; } else { vx = jvx[a1]! * (1 - f1) + jvx[c1]! * f1; vy = jvy[a1]! * (1 - f1) + jvy[c1]! * f1; }
      vx -= jvx[a2]! * g2 + jvx[c2]! * f2;
      vy -= jvy[a2]! * g2 + jvy[c2]! * f2;
      const closing = -(vx * dx + vy * dy);
      if (closing > IMPACT_SPEED) {
        pairHit[k] = 1;
        impact(w, k, closing / wsum, px, py);
        if (bBroken[b] !== 0) continue;
      }
    }
    if (over > PAIR_PUSH) over = PAIR_PUSH;
    // Friction between the two, from how far they slid past each other in this small step.
    const tx = -dy;
    const ty = dx;
    let sx: number, sy: number;
    if (c1 < 0) { sx = jx[a1]! - jsx[a1]!; sy = jy[a1]! - jsy[a1]!; } else { sx = (jx[a1]! - jsx[a1]!) * (1 - f1) + (jx[c1]! - jsx[c1]!) * f1; sy = (jy[a1]! - jsy[a1]!) * (1 - f1) + (jy[c1]! - jsy[c1]!) * f1; }
    sx -= (jx[a2]! - jsx[a2]!) * g2 + (jx[c2]! - jsx[c2]!) * f2;
    sy -= (jy[a2]! - jsy[a2]!) * g2 + (jy[c2]! - jsy[c2]!) * f2;
    let fix = -(sx * tx + sy * ty);
    const lim = slip ? 0 : FRICTION_RIGS * over;
    if (fix > lim) fix = lim;
    else if (fix < -lim) fix = -lim;
    const mx = (dx * over + tx * fix) / wsum;
    const my = (dy * over + ty * fix) / wsum;
    if (c1 < 0) {
      jx[a1] = jx[a1]! + mx * wp;
      jy[a1] = jy[a1]! + my * wp;
    } else {
      const wa = jw[a1]! * (1 - f1);
      const wc = jw[c1]! * f1;
      jx[a1] = jx[a1]! + mx * wa;
      jy[a1] = jy[a1]! + my * wa;
      jx[c1] = jx[c1]! + mx * wc;
      jy[c1] = jy[c1]! + my * wc;
    }
    const wa2 = jw[a2]! * g2;
    const wc2 = jw[c2]! * f2;
    jx[a2] = jx[a2]! - mx * wa2;
    jy[a2] = jy[a2]! - my * wa2;
    jx[c2] = jx[c2]! - mx * wc2;
    jy[c2] = jy[c2]! - my * wc2;
  }

  // Speed is what really happened.
  for (let k = 0; k < nActJ; k++) {
    const j = actJ[k]!;
    jvx[j] = (jx[j]! - jsx[j]!) * INV_H;
    jvy[j] = (jy[j]! - jsy[j]!) * INV_H;
  }
  // The ground only stops things (and gives a little bounce back): it never throws them out faster.
  for (let k = 0; k < nGJ; k++) {
    const depth = cDepth[k]!;
    if (depth === 0) continue;
    const j = gj[k]!;
    const nx = cNx[k]!;
    const ny = cNy[k]!;
    const before = cVn[k]!;
    const f = jFlags[j]!;
    const rig = jRig[j]!;
    let target = 0;
    if (before < -40) {
      const bounce = (f & F_CORE) !== 0 && rig >= 0 && w.rigOut[rig] !== 0 ? CORE_BOUNCE : BOUNCE;
      target = -before * bounce;
      if (before < -LAND_SPEED && rig >= 0 && (f & F_DEBRIS) === 0 && w.rigLand[rig] === 0) {
        w.rigLand[rig] = 20;
        emit(w, EV.LANDING, jx[j]!, jy[j]!, rig, -before, 0, 0, 0);
      }
    }
    const vn = jvx[j]! * nx + jvy[j]! * ny;
    if (vn > target) {
      let to = vn - depth * INV_H;
      if (to < target) to = target;
      jvx[j] = jvx[j]! + nx * (to - vn);
      jvy[j] = jvy[j]! + ny * (to - vn);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Inner friction. Real joints and beams are not perfect: without this a jolted bridge would bounce
// for twenty seconds and a collapsed rig would go on swinging for minutes. Each piece is compared
// with itself moving as one rigid thing (same centre, same speed, same turning); whatever its
// joints do beyond that - flexing, swinging, flapping - loses a small share every tick. A rig that
// flies or tumbles as a whole is not slowed at all, and nothing can gain energy from it.

function frictionPass(w: World): void {
  const { roots, jx, jy, jvx, jvy, jm, jw, jBody, jFlags, bodyAwake, bodyMass, bodyCx, bodyCy, bodyVx, bodyVy, bodySpin, bodyInertia } = w;
  for (let i = 0; i < w.nroot; i++) {
    const r = roots[i]!;
    bodyVx[r] = 0; bodyVy[r] = 0; bodySpin[r] = 0; bodyInertia[r] = 0;
    if (bodyAwake[r] === 0) continue;
    bodyCx[r] = 0; bodyCy[r] = 0; bodyVx[r] = 0; bodyVy[r] = 0; bodySpin[r] = 0; bodyInertia[r] = 0;
  }
  const nj = w.nj;
  for (let j = 0; j < nj; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0) continue;
    const r = jBody[j]!;
    if (bodyAwake[r] === 0) continue;
    const m = jm[j]!;
    bodyCx[r] = bodyCx[r]! + m * jx[j]!;
    bodyCy[r] = bodyCy[r]! + m * jy[j]!;
    bodyVx[r] = bodyVx[r]! + m * jvx[j]!;
    bodyVy[r] = bodyVy[r]! + m * jvy[j]!;
  }
  for (let i = 0; i < w.nroot; i++) {
    const r = roots[i]!;
    const m = bodyMass[r]!;
    if (m <= 0 || bodyAwake[r] === 0) continue;
    bodyCx[r] = bodyCx[r]! / m; bodyCy[r] = bodyCy[r]! / m; bodyVx[r] = bodyVx[r]! / m; bodyVy[r] = bodyVy[r]! / m;
  }
  for (let j = 0; j < nj; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0) continue;
    const r = jBody[j]!;
    if (bodyAwake[r] === 0) continue;
    const m = jm[j]!;
    const rx = jx[j]! - bodyCx[r]!;
    const ry = jy[j]! - bodyCy[r]!;
    bodySpin[r] = bodySpin[r]! + m * (rx * (jvy[j]! - bodyVy[r]!) - ry * (jvx[j]! - bodyVx[r]!));
    bodyInertia[r] = bodyInertia[r]! + m * (rx * rx + ry * ry);
  }
  // A piece that stands on the ground also loses a fixed bit of its turning every tick (its feet
  // grind): this stops a tall rig from rocking to and fro for half a minute, and hardly slows one
  // that topples. The cradle also takes up a part of the engine's kick. Both are kept in bodyInertia from here on.
  for (let i = 0; i < w.nroot; i++) {
    const r = roots[i]!;
    const spin = bodyInertia[r]! > 1e-9 ? bodySpin[r]! / bodyInertia[r]! : 0;
    let grind = 0;
    const kick = bodyInertia[r]! > 1e-9 ? (KICK_TAKEN * w.bodyKick[r]!) / bodyInertia[r]! : 0;
    w.bodyKick[r] = 0;
    if (w.bodyTouch[r] !== 0 && spin !== 0) {
      grind = spin > 0 ? -SPIN_GRIND : SPIN_GRIND;
      if (grind * grind > spin * spin) grind = -spin;
    }
    bodySpin[r] = spin;
    bodyInertia[r] = grind - kick;
  }
  for (let j = 0; j < nj; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0 || jw[j] === 0) continue;
    const r = jBody[j]!;
    if (bodyAwake[r] === 0) continue;
    const rx = jx[j]! - bodyCx[r]!;
    const ry = jy[j]! - bodyCy[r]!;
    const spin = bodySpin[r]!;
    const grind = bodyInertia[r]!;
    // Its speed beyond that of the piece as a whole.
    const ux = jvx[j]! - (bodyVx[r]! - spin * ry);
    const uy = jvy[j]! - (bodyVy[r]! + spin * rx);
    jvx[j] = jvx[j]! - INNER_FRICTION * ux - grind * ry;
    jvy[j] = jvy[j]! - INNER_FRICTION * uy + grind * rx;
  }
}

// ---------------------------------------------------------------------------------------------
// Loads and breaking

function loadPass(w: World): void {
  const { actB, bLam, bPull, bSqueeze, bWear, bLoad, bFast, bRaw, bBroken, bShock } = w;
  const scale = -1 / (SUBSTEPS * H * H);
  for (let k = 0; k < w.nActB; k++) {
    const b = actB[k]!;
    if (bBroken[b] !== 0) continue;
    const force = bLam[b]! * scale;
    bLam[b] = 0;
    const weak = 1 - WEAR_WEAKENS * bWear[b]!;
    const strength = (force >= 0 ? bPull[b]! : bSqueeze[b]!) * weak;
    const ratio = strength > 0 ? force / strength : 0;
    bRaw[b] = ratio;
    const fast = bFast[b]! + (ratio - bFast[b]!) * 0.5;
    bFast[b] = fast;
    bLoad[b] = bLoad[b]! + (ratio - bLoad[b]!) * 0.2;
    if (w.calm) continue;
    let over = (fast < 0 ? -fast : fast) - 1;
    if (over > 0) {
      // A rig with a beam over its limit is not at rest, however still it stands.
      w.bodyStill[w.jBody[w.bA[b]!]!] = 0;
      if (over > CRACK_CAP) over = CRACK_CAP;
      // A beam rides out a short knock (a landing, a kick of recoil): only overload that lasts, or
      // is very large, starts to crack it.
      const shock = bShock[b]! + over;
      bShock[b] = shock;
      if (shock > SHOCK_FREE) {
        const wear = bWear[b]! + over * CRACK_RATE;
        bWear[b] = wear;
        if (wear >= 1) {
          bWear[b] = 1;
          breakBeam(w, b, 0);
        }
      }
    } else if (bShock[b]! > 0) {
      bShock[b] = bShock[b]! > SHOCK_RECOVER ? bShock[b]! - SHOCK_RECOVER : 0;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Holes, explosions, shells

function carve(w: World, shape: Carve['shape'], x: number, y: number, r: number, x2: number, y2: number): void {
  const t = w.terrain;
  if (t === null || r <= 0 || w.ahead) return;
  // (+ 0: rounding can give -0, which JSON does not keep, and then two browsers hold different states.)
  const c: Carve = {
    shape, x: Math.round(x) + 0, y: Math.round(y) + 0, r,
    x2: Math.round(x2) + 0, y2: Math.round(y2) + 0,
    n: rngInt(w.rng) & 0xffff,
  };
  if (carveTerrain(t, c)) afterHole(w, t, c);
}

/**
 * All the ground from x (0 or the map's width) to x2 breaks off and falls. `n` is the seed of the ragged
 * edge: the same for a whole match, so each piece fits the one before.
 */
export function breakAway(w: World, x: number, x2: number, n: number): void {
  const t = w.terrain;
  if (t === null || w.ahead) return;
  const c: Carve = { shape: 'fall', x, y: 0, r: 0, x2: Math.round(x2) + 0, y2: t.h * CELL, n };
  if (fallAway(t, c)) afterHole(w, t, c);
}

/** Notes a hole that has just been made, wakes what stood there, and lets stones fall. */
function afterHole(w: World, t: Terrain, c: Carve): void {
  w.newCarves.push(c);
  emit(w, EV.CARVE, c.x, c.y, t.rx0, t.ry0, t.rx1, t.ry1, w.newCarves.length - 1);
  // Whatever stood there has lost its footing.
  for (let i = 0; i < w.nroot; i++) {
    const root = w.roots[i]!;
    if (w.bodyX0[root]! - 12 > t.rx1 || w.bodyX1[root]! + 12 < t.rx0 || w.bodyY0[root]! - 12 > t.ry1 || w.bodyY1[root]! + 12 < t.ry0) continue;
    w.bodyAwake[root] = 1;
    w.bodyStill[root] = 0;
  }
  if (t.fallCount > 0) {
    emit(w, EV.GROUND_FALL, t.fallX[0]!, t.fallY[0]!, t.fallCells, 0, 0, 0, 0);
    let mass = (t.fallCells * CELL * CELL * GROUND_MASS) / t.fallCount;
    if (mass > 60) mass = 60;
    for (let k = 0; k < t.fallCount; k++) {
      let j = -1;
      for (let i = 0; i < w.nj; i++) {
        if ((w.jFlags[i]! & (F_RUBBLE | F_DEAD)) === (F_RUBBLE | F_DEAD)) { j = i; break; }
      }
      if (j < 0) j = newJoint(w, -1, -1, 0, 0);
      const fx = t.fallX[k]!;
      const fy = t.fallY[k]!;
      w.jx[j] = fx; w.jy[j] = fy; w.jpx[j] = fx; w.jpy[j] = fy; w.jsx[j] = fx; w.jsy[j] = fy;
      w.jvx[j] = 0; w.jvy[j] = 0;
      w.jm[j] = mass; w.jw[j] = 1 / mass; w.jr[j] = RUBBLE_R;
      w.jFlags[j] = F_RUBBLE; w.jRig[j] = -1; w.jLife[j] = RUBBLE_LIFE;
      w.jBody[j] = j; w.bodyAwake[j] = 1; w.bodyStill[j] = 0;
    }
  }
}

function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (den === 0) return false;
  const u = ((cx - ax) * sy - (cy - ay) * sx) / den;
  const v = ((cx - ax) * ry - (cy - ay) * rx) / den;
  return u > 0.02 && u < 0.98 && v >= 0 && v <= 1;
}

/** A dome for the part on this joint, switched off. Turn it with dFace, switch it with dOn. */
export function addDome(w: World, rig: number, joint: number): number {
  if (w.nd >= MAX_DOMES) return -1;
  const d = w.nd++;
  w.dOn[d] = 0; w.dRig[d] = rig; w.dJoint[d] = joint; w.dFace[d] = w.jPartFacing[joint]!; w.dLeft[d] = DOME_SOAK; w.dHit[d] = 0;
  return d;
}

/** Where a straight path enters a dome through its shield, 0 to 1 along the path, or -1. */
function enterDome(w: World, d: number, x0: number, y0: number, x1: number, y1: number): number {
  if (w.dOn[d] === 0) return -1;
  const cx = w.jx[w.dJoint[d]!]!;
  const cy = w.jy[w.dJoint[d]!]!;
  if ((x0 - cx) * (x0 - cx) + (y0 - cy) * (y0 - cy) <= DOME_R * DOME_R) return -1;
  const u = segCircle(x0, y0, x1, y1, cx, cy, DOME_R);
  if (u < 0) return -1;
  const hx = (x0 + (x1 - x0) * u - cx) / DOME_R;
  const hy = (y0 + (y1 - y0) * u - cy) / DOME_R;
  return hx * cosDeg(w.dFace[d]!) - hy * sinDeg(w.dFace[d]!) >= cosDeg(DOME_HALF) ? u : -1;
}

function drainDome(w: World, d: number, points: number, x: number, y: number): void {
  const left = Math.max(0, w.dLeft[d]! - points);
  w.dLeft[d] = left;
  if (left === 0) w.dOn[d] = 0;
  emit(w, EV.SHIELD, x, y, d, points, left, 0, 0);
}

/** How far the cradle of a rig has turned from upright, in whole degrees; above 0 is counter-clockwise. */
export function rigTilt(w: World, rig: number): number {
  const a = jointOf(w, rig, jointKey(-CRADLE_HALF, 0));
  const b = jointOf(w, rig, jointKey(CRADLE_HALF, 0));
  const t = atan2Deg(w.jy[a]! - w.jy[b]!, w.jx[b]! - w.jx[a]!);
  return t > 180 ? t - 360 : t;
}

/** Whether the two joints that tell how a cradle lies are still held by two beams each. On a single one they swing about, and nobody knows which way is up. */
export function knowsUp(w: World, rig: number): boolean {
  const a = jointOf(w, rig, jointKey(-CRADLE_HALF, 0));
  const b = jointOf(w, rig, jointKey(CRADLE_HALF, 0));
  let atA = 0;
  let atB = 0;
  for (let i = w.rigB0[rig]!; i < w.rigB1[rig]!; i++) {
    if (w.bBroken[i] !== 0) continue;
    if (w.bA[i] === a || w.bB[i] === a) atA++;
    if (w.bA[i] === b || w.bB[i] === b) atB++;
  }
  return atA >= 2 && atB >= 2;
}

/** Share of a blast that gets from its centre to a point, past the beams in between. */
function shielded(w: World, nc: number, x: number, y: number, tx: number, ty: number, skipBeam: number, skipJoint: number): number {
  for (let d = 0; d < w.nd; d++) {
    if (enterDome(w, d, x, y, tx, ty) < 0) continue;
    w.dHit[d] = 1;
    return 0;
  }
  let through = 1;
  const { cand, bA, bB, bMat, bFlags, bBroken, jx, jy } = w;
  for (let i = 0; i < nc; i++) {
    const b = cand[i]!;
    if (b === skipBeam || bBroken[b] !== 0) continue;
    const a = bA[b]!;
    const c = bB[b]!;
    if (a === skipJoint || c === skipJoint) continue;
    if (!crosses(x, y, tx, ty, jx[a]!, jy[a]!, jx[c]!, jy[c]!)) continue;
    const mat = bMat[b]!;
    if (mat === MAT_REACTIVE && (bFlags[b]! & 2) === 0) {
      // Reactive plate swallows one explosion whole. It is marked as used up when the blast is over.
      bFlags[b] = bFlags[b]! | 4;
      return 0;
    }
    through *= 1 - MATERIALS[mat]!.shield;
    if (through < 0.02) return 0;
  }
  return through;
}

/** `kind`: the shell; -1: none, and the event is the caller's. */
function explosion(w: World, x: number, y: number, radius: number, damage: number, push: number, owner: number, kind: number): void {
  if (kind >= 0) emit(w, EV.EXPLOSION, x, y, radius, kind, owner, 0, 0);
  if (radius <= 0) return;
  const { cand, candX, candY, candD, bA, bB, bBroken, jx, jy } = w;
  const r2 = radius * radius;
  let nc = 0;
  for (let r = 0; r < w.nr && nc < cand.length; r++) {
    if (x + radius < w.rigX0[r]! || x - radius > w.rigX1[r]! || y + radius < w.rigY0[r]! || y - radius > w.rigY1[r]!) continue;
    for (let b = w.rigB0[r]!; b < w.rigB1[r]! && nc < cand.length; b++) {
      if (bBroken[b] !== 0) continue;
      const a = bA[b]!;
      const c = bB[b]!;
      const ax = jx[a]!;
      const ay = jy[a]!;
      const ex = jx[c]! - ax;
      const ey = jy[c]! - ay;
      const l2 = ex * ex + ey * ey;
      let f = l2 > 0 ? ((x - ax) * ex + (y - ay) * ey) / l2 : 0;
      if (f < 0) f = 0;
      else if (f > 1) f = 1;
      const qx = ax + ex * f;
      const qy = ay + ey * f;
      const d2 = (qx - x) * (qx - x) + (qy - y) * (qy - y);
      if (d2 >= r2) continue;
      cand[nc] = b; candX[nc] = qx; candY[nc] = qy; candD[nc] = Math.sqrt(d2);
      nc++;
    }
  }
  for (let r = 0; r < w.nr; r++) {
    if (x + radius < w.rigX0[r]! || x - radius > w.rigX1[r]! || y + radius < w.rigY0[r]! || y - radius > w.rigY1[r]!) continue;
    const braced = w.rigBrace[r] !== 0 ? BRACE_PUSH : 1;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
      const f = w.jFlags[j]!;
      if ((f & F_DEAD) !== 0) continue;
      const dx = jx[j]! - x;
      const dy = jy[j]! - y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const d = Math.sqrt(d2);
      const through = shielded(w, nc, x, y, jx[j]!, jy[j]!, -1, j) * (1 - d / radius);
      if (through <= 0) continue;
      if (push > 0 && w.jw[j]! > 0) {
        let dv = (push * through * ((f & F_DEBRIS) !== 0 ? 1 : braced)) / (w.jm[j]! + 8);
        if (dv > 700) dv = 700;
        const inv = d > 1e-6 ? 1 / d : 0;
        w.jvx[j] = w.jvx[j]! + dx * inv * dv;
        w.jvy[j] = w.jvy[j]! + (d > 1e-6 ? dy * inv : -1) * dv;
        wake(w, j);
      }
      if ((f & F_CORE) !== 0) damageCore(w, r, damage * through, owner, jx[j]!, jy[j]!);
      else if ((f & F_DEBRIS) === 0) damagePart(w, j, damage * through, owner);
    }
  }
  for (let i = 0; i < nc; i++) {
    const b = cand[i]!;
    const through = shielded(w, nc, x, y, candX[i]!, candY[i]!, b, -1) * (1 - candD[i]! / radius);
    if (through > 0) damageBeam(w, b, damage * through * MATERIALS[w.bMat[b]!]!.blast, owner, 2, candX[i]!, candY[i]!);
  }
  for (let i = 0; i < nc; i++) {
    const b = cand[i]!;
    if ((w.bFlags[b]! & 4) !== 0) w.bFlags[b] = (w.bFlags[b]! & ~4) | 2;
  }
  for (let d = 0; d < w.nd; d++) {
    if (w.dHit[d] === 0) continue;
    w.dHit[d] = 0;
    const cx = jx[w.dJoint[d]!]!;
    const cy = jy[w.dJoint[d]!]!;
    const l = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
    drainDome(w, d, damage, cx + ((x - cx) / l) * DOME_R, cy + ((y - cy) / l) * DOME_R);
  }
  // Stones of fallen ground are thrown about too.
  if (push > 0) {
    for (let j = 0; j < w.nj; j++) {
      if ((w.jFlags[j]! & (F_RUBBLE | F_DEAD)) !== F_RUBBLE) continue;
      const dx = jx[j]! - x;
      const dy = jy[j]! - y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r2 || d2 < 1e-9) continue;
      const d = Math.sqrt(d2);
      const dv = Math.min(700, (push * (1 - d / radius)) / (w.jm[j]! + 8));
      w.jvx[j] = w.jvx[j]! + (dx / d) * dv;
      w.jvy[j] = w.jvy[j]! + (dy / d) * dv;
      wake(w, j);
    }
  }
}

/** Something at a place that shells can hit, without being a rig. `hits` of them it takes; `by`: only shells of this rig count (-1: all). Returns its index. */
export function addTarget(w: World, name: number, x: number, y: number, r: number, hits: number, by: number): number {
  const k = w.nTg++;
  w.tgX = grown(w.tgX, w.nTg); w.tgY = grown(w.tgY, w.nTg); w.tgPX = grown(w.tgPX, w.nTg); w.tgPY = grown(w.tgPY, w.nTg); w.tgR = grown(w.tgR, w.nTg);
  w.tgLeft = grown(w.tgLeft, w.nTg); w.tgBy = grown(w.tgBy, w.nTg); w.tgName = grown(w.tgName, w.nTg);
  w.tgX[k] = x; w.tgY[k] = y; w.tgPX[k] = x; w.tgPY[k] = y; w.tgR[k] = r; w.tgLeft[k] = hits; w.tgBy[k] = by; w.tgName[k] = name;
  return k;
}
/** Where a target will be at the end of the coming tick. */
export function moveTarget(w: World, k: number, x: number, y: number): void {
  w.tgPX[k] = w.tgX[k]!; w.tgPY[k] = w.tgY[k]!;
  w.tgX[k] = x; w.tgY[k] = y;
}

/** A shell takes one of the hits of a target. What that means for a mine is up to the rules (mission.ts). */
function hitTarget(w: World, k: number, owner: number): void {
  const left = w.tgLeft[k]! - 1;
  w.tgLeft[k] = left;
  if (w.tgBy[k]! < 0) return;
  if (left > 0) emit(w, EV.LAMP_HIT, w.tgX[k]!, w.tgY[k]!, w.tgName[k]!, left, owner, 0, 0);
  else emit(w, EV.LAMP_OUT, w.tgX[k]!, w.tgY[k]!, w.tgName[k]!, owner, 0, 0, 0);
}

/** A blast hits all targets that it reaches, but for the one that its shell has struck itself. */
function reachTargets(w: World, x: number, y: number, radius: number, owner: number, except: number): void {
  if (radius <= 0) return;
  for (let k = 0; k < w.nTg; k++) {
    if (k === except || w.tgLeft[k]! <= 0 || (w.tgBy[k]! >= 0 && w.tgBy[k] !== owner)) continue;
    const dx = w.tgX[k]! - x;
    const dy = w.tgY[k]! - y;
    const far = radius + w.tgR[k]!;
    if (dx * dx + dy * dy <= far * far) hitTarget(w, k, owner);
  }
}

/** What a shell does where it goes off: blast, hole, pulse. `except`: the target it has struck there. */
function detonate(w: World, kind: number, x: number, y: number, owner: number, except = -1): void {
  const row = SHELLS[kind]!;
  reachTargets(w, x, y, row.blastR, owner, except);
  if (row.emp) emit(w, EV.EMP, x, y, row.blastR, owner, 0, 0, 0);
  else explosion(w, x, y, row.blastR, row.blastHit, row.blastPush, owner, kind);
  if (row.carve === 'blast' || row.carve === 'scoop') carve(w, row.carve, x, y, row.carveR, x, y);
  else if (row.carve === 'bore') carve(w, 'blast', x, y, row.chamberR, x, y);
}

/**
 * Fuel tanks that were destroyed go up, the harder the fuller they were, for whoever destroyed them. One can set off the next: that
 * one joins the end of the list, so the order is the same everywhere, and a long row takes several ticks.
 */
function tankPass(w: World): void {
  if (w.tkDone >= w.nTk) return;
  const { empty, full } = TANK_BLAST;
  w.atWork = BY_TANK;
  for (let n = 0; n < TANKS_PER_TICK && w.tkDone < w.nTk; n++) {
    const i = w.tkDone++;
    const j = w.tkJ[i]!;
    const x = w.jx[j]!;
    const y = w.jy[j]!;
    const f = w.tkFull[i]!;
    const by = w.tkBy[i]!;
    const r = empty.r + (full.r - empty.r) * f;
    emit(w, EV.TANK, x, y, w.jRig[j]!, f, r, by, 0);
    explosion(w, x, y, r, empty.hit + (full.hit - empty.hit) * f, empty.push + (full.push - empty.push) * f, by, -1);
    // (No shell: that counts for mines, not for lamps.)
    reachTargets(w, x, y, r, -1, -1);
    carve(w, 'blast', x, y, Math.round(empty.carve + (full.carve - empty.carve) * f), x, y);
  }
  w.atWork = BY_CRASH;
}

/** The blast and the hole of a shell of this kind, at a point. */
export function explodeAt(w: World, x: number, y: number, kind: number, owner: number): void {
  if (w.topoDirty) rebuildBodies(w);
  w.atWork = kind;
  detonate(w, kind, x, y, owner);
  if (w.topoDirty) rebuildBodies(w);
}

/** A mine goes off, as strong as so many cannon shells that strike there; nobody has fired them. */
export function mineBlast(w: World, x: number, y: number, power: number): void {
  if (w.topoDirty) rebuildBodies(w);
  const row = SHELLS[CANNON]!;
  // (Twice the power covers twice the area.)
  const wide = Math.sqrt(power);
  w.atWork = CANNON;
  reachTargets(w, x, y, row.blastR * wide, -1, -1);
  explosion(w, x, y, row.blastR * wide, (row.hit + row.blastHit) * power, row.blastPush * power, -1, CANNON);
  // As wide a hole as so many shells make, but shallow: a round one held rigs better than any foe does.
  carve(w, 'scoop', x, y, Math.max(1, Math.round(row.carveR * wide)), x, y);
  if (w.topoDirty) rebuildBodies(w);
}

// What the path of a shell meets first.
let metAt = 0;
let metWhat = 0;
let metIndex = 0;

function segCircle(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const fx = x0 - cx;
  const fy = y0 - cy;
  const a = dx * dx + dy * dy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  if (a <= 0) return -1;
  const b = fx * dx + fy * dy;
  const disc = b * b - a * c;
  if (disc < 0) return -1;
  const u = (-b - Math.sqrt(disc)) / a;
  return u >= 0 && u <= 1 ? u : -1;
}

function meet(w: World, i: number, x0: number, y0: number, x1: number, y1: number): boolean {
  metAt = 2;
  metWhat = 0;
  const t = w.terrain;
  if (t !== null) {
    const u = rayGround(t, x0, y0, x1, y1);
    if (u >= 0) { metAt = u; metWhat = 1; }
  }
  if (y1 > w.floorY && y1 > y0) {
    const u = y0 >= w.floorY ? 0 : (w.floorY - y0) / (y1 - y0);
    if (u < metAt) { metAt = u; metWhat = 1; }
  }
  const sx0 = x0 < x1 ? x0 : x1;
  const sx1 = x0 < x1 ? x1 : x0;
  const sy0 = y0 < y1 ? y0 : y1;
  const sy1 = y0 < y1 ? y1 : y0;
  const owner = w.shOwner[i]!;
  const { bA, bB, bBroken, bMat, jx, jy, jpx, jpy } = w;
  for (let r = 0; r < w.nr; r++) {
    const outside = sx1 < w.rigX0[r]! - 40 || sx0 > w.rigX1[r]! + 40 || sy1 < w.rigY0[r]! - 40 || sy0 > w.rigY1[r]! + 40;
    if (r === owner && (w.shState[i]! & 1) === 0) {
      // A shell does not hit the rig that fired it until it has been clear of it once.
      if (outside) w.shState[i] = w.shState[i]! | 1;
      continue;
    }
    if (outside) continue;
    for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) {
      if (bBroken[b] !== 0) continue;
      const a = bA[b]!;
      const c = bB[b]!;
      const ax = jx[a]!, ay = jy[a]!, bx = jx[c]!, by = jy[c]!;
      // The beam moved during the tick too: look at the path as the beam saw it.
      const mx = (ax - jpx[a]! + bx - jpx[c]!) / 2;
      const my = (ay - jpy[a]! + by - jpy[c]!) / 2;
      const px = x0 + mx;
      const py = y0 + my;
      const rx = x1 - px;
      const ry = y1 - py;
      const ex = bx - ax;
      const ey = by - ay;
      const den = rx * ey - ry * ex;
      if (den === 0) continue;
      const u = ((ax - px) * ey - (ay - py) * ex) / den;
      if (u < 0 || u > 1 || u >= metAt) continue;
      const v = ((ax - px) * ry - (ay - py) * rx) / den;
      if (v < 0 || v > 1) continue;
      // Thin things are missed now and then: by a fixed draw for this shell and this beam.
      const thick = MATERIALS[bMat[b]!]!.thick;
      if (thick < 1 && hash3(w.shId[i]!, b, 31) % 1000 >= thick * 1000) continue;
      metAt = u; metWhat = 2; metIndex = b;
    }
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
      const f = w.jFlags[j]!;
      if ((f & F_DEAD) !== 0) continue;
      const isCore = (f & F_CORE) !== 0;
      if (!isCore && (w.jPart[j]! < 0 || (f & F_DEBRIS) !== 0)) continue;
      const rad = isCore ? CORE_R : PARTS[w.jPart[j]!]!.r;
      const u = segCircle(x0, y0, x1, y1, jx[j]!, jy[j]!, rad);
      if (u >= 0 && u < metAt) { metAt = u; metWhat = isCore ? 3 : 4; metIndex = j; }
    }
  }
  for (let d = 0; d < w.nd; d++) {
    // Its own rig shoots out through it, and an EMP pulse is what puts domes out.
    if (w.dOn[d] === 0 || w.dRig[d] === owner || SHELLS[w.shKind[i]!]!.emp) continue;
    const u = enterDome(w, d, x0, y0, x1, y1);
    if (u >= 0 && u < metAt) { metAt = u; metWhat = 5; metIndex = d; }
  }
  for (let k = 0; k < w.nTg; k++) {
    if (w.tgLeft[k]! <= 0 || w.shMet[i] === k + 1 || (w.tgBy[k]! >= 0 && w.tgBy[k] !== owner)) continue;
    // (Also the path as a target saw it that moved meanwhile.)
    const tx = w.tgX[k]!;
    const ty = w.tgY[k]!;
    const u = segCircle(x0 + tx - w.tgPX[k]!, y0 + ty - w.tgPY[k]!, x1, y1, tx, ty, w.tgR[k]!);
    if (u >= 0 && u < metAt) { metAt = u; metWhat = 6; metIndex = k; }
  }
  return metWhat !== 0;
}

function shellPass(w: World): void {
  if (w.ahead) return;
  const t = w.terrain;
  for (let i = 0; i < w.ns; i++) {
    if (w.shLive[i] === 0) continue;
    const kind = w.shKind[i]!;
    const row = SHELLS[kind]!;
    const owner = w.shOwner[i]!;
    w.atWork = kind;
    let vx = w.shVX[i]! + w.wind * row.drift * DT;
    let vy = w.shVY[i]! + w.gravity * row.drop * DT;
    w.shVX[i] = vx;
    w.shVY[i] = vy;
    let x0 = w.shX[i]!;
    let y0 = w.shY[i]!;
    const x1 = x0 + vx * DT;
    const y1 = y0 + vy * DT;
    w.shPX[i] = x0;
    w.shPY[i] = y0;
    w.shLife[i] = w.shLife[i]! - 1;
    if (w.shLife[i]! <= 0) { w.shLife[i] = 0; w.shLive[i] = 0; continue; }
    if (w.shFuse[i]! > 0) {
      w.shFuse[i] = w.shFuse[i]! - 1;
      if (w.shFuse[i] === 0) {
        w.shLive[i] = 0;
        if (row.split > 0) {
          emit(w, EV.SPLIT, x0, y0, kind, 0, 0, 0, 0);
          let child = 0;
          for (let k = 0; k < SHELLS.length; k++) if (SHELLS[k]!.id === row.child) child = k;
          const speed = Math.sqrt(vx * vx + vy * vy);
          const nx = speed > 0 ? -vy / speed : 0;
          const ny = speed > 0 ? vx / speed : 1;
          for (let k = 0; k < row.split; k++) {
            const off = (k - (row.split - 1) / 2) * 0.07 * speed;
            const c = launch(w, child, x0, y0, vx + nx * off, vy + ny * off, owner, 0);
            if (c >= 0) w.shState[c] = w.shState[i]!;
          }
        } else {
          detonate(w, kind, x0, y0, owner);
        }
        continue;
      }
    }
    let alive = true;
    for (let guard = 0; guard < 8 && alive; guard++) {
      if (!meet(w, i, x0, y0, x1, y1)) break;
      const hx = x0 + (x1 - x0) * metAt;
      const hy = y0 + (y1 - y0) * metAt;
      const speed = Math.sqrt(vx * vx + vy * vy);
      const ux = speed > 0 ? vx / speed : 0;
      const uy = speed > 0 ? vy / speed : 1;
      if (metWhat === 1) {
        if (row.carve === 'bore' && t !== null) {
          // Bores on in a straight line, until its length is used up or it comes out into the open.
          let len = 8;
          while (len < row.carveLen && density(t, hx + ux * (len + 4), hy + uy * (len + 4)) > 12.5) len += 4;
          carve(w, 'bore', hx - ux * 4, hy - uy * 4, row.carveR, hx + ux * len, hy + uy * len);
          detonate(w, kind, hx + ux * len, hy + uy * len, owner);
          alive = false;
        } else if (row.carve === 'slot' && (w.shState[i]! & 2) === 0) {
          carve(w, 'slot', hx - ux * 6, hy - uy * 6, row.carveR, hx + ux * row.carveLen, hy + uy * row.carveLen);
          w.shState[i] = w.shState[i]! | 2;
          x0 = hx;
          y0 = hy;
        } else {
          detonate(w, kind, hx - ux * 2, hy - uy * 2, owner);
          alive = false;
        }
      } else if (metWhat === 2) {
        const b = metIndex;
        damageBeam(w, b, row.hit * w.shPow[i]!, owner, 1, hx, hy);
        // The shell shoves what it hits.
        const a = w.bA[b]!;
        const c = w.bB[b]!;
        const shove = (row.mass * speed * 0.5) / (w.jm[a]! + w.jm[c]!);
        w.jvx[a] = w.jvx[a]! + ux * shove; w.jvy[a] = w.jvy[a]! + uy * shove;
        w.jvx[c] = w.jvx[c]! + ux * shove; w.jvy[c] = w.jvy[c]! + uy * shove;
        wake(w, a);
        if (w.shPierce[i]! > 0) {
          w.shPierce[i] = w.shPierce[i]! - 1;
          w.shPow[i] = w.shPow[i]! * 0.75;
          x0 = hx + ux * 0.5;
          y0 = hy + uy * 0.5;
          // The beam just hit is out of the way now, or the shell is past it.
          if (w.bBroken[b] === 0) { x0 = hx + ux * 4; y0 = hy + uy * 4; }
          if ((x1 - x0) * ux + (y1 - y0) * uy <= 0) break;
        } else {
          detonate(w, kind, hx, hy, owner);
          alive = false;
        }
      } else if (metWhat === 5) {
        // The dome swallows it whole.
        drainDome(w, metIndex, row.hit * w.shPow[i]! + row.blastHit * Math.max(1, row.split), hx, hy);
        alive = false;
      } else if (metWhat === 6) {
        const k = metIndex;
        w.shMet[i] = k + 1;
        hitTarget(w, k, owner);
        // What does not explode flies on through it, as through a beam.
        if (row.blastR === 0 && w.shPierce[i]! > 0) {
          w.shPierce[i] = w.shPierce[i]! - 1;
          w.shPow[i] = w.shPow[i]! * 0.75;
          x0 = hx;
          y0 = hy;
        } else {
          detonate(w, kind, hx, hy, owner, k);
          alive = false;
        }
      } else {
        const j = metIndex;
        const rig = w.jRig[j]!;
        if (metWhat === 3) damageCore(w, rig, row.hit * w.shPow[i]!, owner, hx, hy);
        else damagePart(w, j, row.hit * w.shPow[i]!, owner);
        w.jvx[j] = w.jvx[j]! + (ux * row.mass * speed * 0.5) / w.jm[j]!;
        w.jvy[j] = w.jvy[j]! + (uy * row.mass * speed * 0.5) / w.jm[j]!;
        wake(w, j);
        detonate(w, kind, hx, hy, owner);
        alive = false;
      }
    }
    if (!alive) { w.shLive[i] = 0; w.shX[i] = x0; w.shY[i] = y0; continue; }
    w.shX[i] = x1;
    w.shY[i] = y1;
    const edge = t !== null ? t.w * CELL + 400 : Infinity;
    if (y1 > w.killY || (t !== null && x1 < -400) || x1 > edge) w.shLive[i] = 0;
  }
  while (w.ns > 0 && w.shLive[w.ns - 1] === 0) w.ns--;
}

/**
 * Turns the whole piece that a Core belongs to about its centre of mass, without moving that: every joint
 * gets the speed of a rigid turn, so it does not strain the rig. Brings its turning (radians per second,
 * clockwise above 0) to between `low` and `high`, by at most `push` in this tick. `bySize`: that is a speed
 * at the distance from the centre that the mass has on average, so a big rig turns as readily for its size
 * as a small one. Returns the share of its strength that this took, 0 to 1.
 */
function turn(w: World, rig: number, low: number, high: number, push: number, bySize: boolean): number {
  turned = 0;
  if (!weigh(w, rig)) return 0;
  const most = push / (bySize ? Math.sqrt(inertia / mass) : 1);
  return addSpin(w, rig, spin < low ? low - spin : spin > high ? high - spin : 0, most);
}

// The piece a Core belongs to as one rigid thing, as `weigh` found it last: mass, centre, turning (radians per second, clockwise above 0) and inertia.
let mass = 0;
let centreX = 0;
let centreY = 0;
let spin = 0;
let inertia = 0;

function weigh(w: World, rig: number): boolean {
  const { jx, jy, jvx, jvy, jm, jBody, jFlags } = w;
  const root = jBody[w.rigCore[rig]!]!;
  const j0 = w.rigJ0[rig]!;
  const j1 = w.rigJ1[rig]!;
  let m = 0, cx = 0, cy = 0, vx = 0, vy = 0;
  for (let j = j0; j < j1; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0 || jBody[j] !== root) continue;
    const k = jm[j]!;
    m += k; cx += k * jx[j]!; cy += k * jy[j]!; vx += k * jvx[j]!; vy += k * jvy[j]!;
  }
  if (m <= 0) return false;
  cx /= m; cy /= m; vx /= m; vy /= m;
  let turning = 0, round = 0;
  for (let j = j0; j < j1; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0 || jBody[j] !== root) continue;
    const rx = jx[j]! - cx;
    const ry = jy[j]! - cy;
    turning += jm[j]! * (rx * (jvy[j]! - vy) - ry * (jvx[j]! - vx));
    round += jm[j]! * (rx * rx + ry * ry);
  }
  if (round < 1e-9) return false;
  mass = m; centreX = cx; centreY = cy; spin = turning / round; inertia = round;
  return true;
}

/** What `addSpin` added last. */
let turned = 0;

/** Gives the piece weighed last so much more turning, at most `most`. Returns the share of that which it took, 0 to 1. */
function addSpin(w: World, rig: number, add: number, most: number): number {
  const { jx, jy, jvx, jvy, jw, jBody, jFlags } = w;
  if (add > most) add = most;
  else if (add < -most) add = -most;
  turned = add;
  if (add === 0) return 0;
  const root = jBody[w.rigCore[rig]!]!;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0 || jBody[j] !== root || jw[j] === 0) continue;
    jvx[j] = jvx[j]! - add * (jy[j]! - centreY);
    jvy[j] = jvy[j]! + add * (jx[j]! - centreX);
  }
  return (add < 0 ? -add : add) / most;
}

/** Speed of the turn for each degree that is left: it slows down over the last forty degrees and hardly swings past. The jets brake harder, and so does the air, where nothing is in the way. */
const LEAN_GAIN = 0.04;
const JETS_GAIN = 0.1;
const AIR_GAIN = 0.12;
/** Jets that push with less than this share of their strength burn nothing: the rig is as good as at rest. */
const JETS_IDLE = 0.05;
/** The fastest turn by the gyro in the moment when no wheel touches the ground, radians per second. */
const OFF_RATE = 1;
/** So near, in degrees, it counts as there. */
const LEAN_THERE = 2;
/** "Upright" on the ground: so many degrees either way the rig may lean with the slope before it is held. */
export const UPRIGHT_FREE = 20;
/** In that range it is only nudged upright, with this share of the strength: too little to lift a wheel off a slope, enough for a tower. */
const UPRIGHT_NUDGE = 0.12;
/** The fastest it may swing toward the edge of that range, radians per second: more, and a big rig could not be stopped there. */
const UPRIGHT_SWING = 0.15;

/**
 * Turns the whole rig to its angle and holds it: strong enough for the biggest, but never fast, so it neither
 * throws a rig nor strains its beams. The same strength brakes whatever else turns it: a slope, the
 * wheels, a hard landing. The side jets do the same, only faster and harder. For the air see `turnInAir`.
 *
 * Upright (0) follows the ground: up to UPRIGHT_FREE to either side it leans with the slope, with
 * only a nudge against it; a swing that would carry it past that is braked in time, and from further over it
 * is turned back. Returns the share of the strength that it took.
 */
function lean(w: World, rig: number, to: number, free: number, jets: boolean): number {
  w.rigTilting[rig] = 0;
  const off = degreesOff(w, rig, to);
  const left = off < 0 ? -off : off;
  const root = w.jBody[w.rigCore[rig]!]!;
  const touches = w.bodyTouch[root] !== 0;
  if (!touches) free = 0;
  const there = left <= Math.max(LEAN_THERE, free);
  if (!there) w.rigTilting[rig] = off > 0 ? 1 : -1;
  // Asleep where it should be: nothing to do.
  else if (w.bodyAwake[root] === 0) return 0;
  wake(w, w.rigCore[rig]!);
  let most = jets ? jetsRate(w, rig, JETS_TIP) : TILT_RATE;
  if (!jets && !touches) {
    // No faster than the weaker gyro of the air could stop it again, should this be the beginning of a flight.
    most = weigh(w, rig) ? Math.min(OFF_RATE, Math.sqrt((GYRO_AIR / inertia) * left * 0.0174533)) : 0;
  }
  const gain = jets ? JETS_GAIN : LEAN_GAIN;
  const push = GRAVITY * (jets ? JETS_STRENGTH : TILT_STRENGTH) * DT;
  // The fastest turns that still stop at the two ends of the range; without one, both are the turn to the angle.
  const speed = (d: number): number => (d * gain > most ? most : d * gain < -most ? -most : d * gain);
  let low = speed(off - free);
  let high = speed(off + free);
  if (free > 0) {
    // Back to upright as fast as it likes, away from it only slowly.
    const back = speed(off);
    low = Math.max(low, Math.min(0, back) - UPRIGHT_SWING);
    high = Math.min(high, Math.max(0, back) + UPRIGHT_SWING);
  }
  let share = turn(w, rig, low, high, push, true);
  noteSpin(w, rig, spin, turned);
  if (free > 0 && left <= free) {
    share = Math.max(share, UPRIGHT_NUDGE * turn(w, rig, speed(off), speed(off), push * UPRIGHT_NUDGE, true));
    noteSpin(w, rig, spin, turned);
  }
  return share;
}

/** The fastest turn the side jets give a rig whose far ends may move so fast. */
function jetsRate(w: World, rig: number, tip: number): number {
  const dx = w.rigX1[rig]! - w.rigX0[rig]!;
  const dy = w.rigY1[rig]! - w.rigY0[rig]!;
  const round = tip / Math.max(1, Math.sqrt(dx * dx + dy * dy) * 0.5);
  return round < JETS_RATE ? round : JETS_RATE;
}

/**
 * Turns a rig in the air to an angle and keeps it there: by the side jets, or by the gyro that every cradle has. That one always
 * pushes with the same force, so a small rig is quick and a large one slow, and thrusters that sit lopsided can be too much
 * for it. It begins to brake in time, also where it is weak. `times`: so many times that force. Returns the share of the strength that it took.
 */
function turnInAir(w: World, rig: number, to: number, jets: boolean, times = 1): number {
  w.rigTilting[rig] = 0;
  if (!weigh(w, rig)) return 0;
  const off = nearlyOff(w, rig, to);
  const left = off < 0 ? -off : off;
  if (left > LEAN_THERE) w.rigTilting[rig] = off > 0 ? 1 : -1;
  const size = Math.sqrt(inertia / mass);
  let force = (GRAVITY * (jets ? JETS_STRENGTH : TILT_STRENGTH)) / size;
  if (!jets && (GYRO_AIR * times) / inertia < force) force = (GYRO_AIR * times) / inertia;
  // (The speed from which half the force still stops it in what is left.)
  const speed = Math.min(jets ? jetsRate(w, rig, JETS_TIP_AIR) : GYRO_AIR_RATE, left * AIR_GAIN, Math.sqrt(force * left * 0.0174533));
  const add = (off < 0 ? -speed : speed) - spin;
  const before = spin;
  const own = ownSpin(w, rig, spin);
  let most = force * DT;
  // What it has put in itself it takes out again much faster.
  if (!jets && add * own < 0) most = Math.max(most, Math.min(own < 0 ? -own : own, most * GYRO_BRAKE));
  const share = addSpin(w, rig, add, most);
  noteSpin(w, rig, before, add < 0 ? -share * most : share * most);
  return share;
}

/** How much of the turning that a rig has now came from its gyro or jets: never more than there is. */
function ownSpin(w: World, rig: number, now: number): number {
  const s = w.rigSpun[rig]!;
  if (s * now <= 0) return 0;
  return now > 0 ? (s < now ? s : now) : s > now ? s : now;
}
/** Notes what gyro or jets have added to a turning of `before`. */
function noteSpin(w: World, rig: number, before: number, added: number): void {
  w.rigSpun[rig] = ownSpin(w, rig, before) + added;
}

/** As `degreesOff`, but not in whole degrees once it is close: in steps the rig would tremble. */
function nearlyOff(w: World, rig: number, to: number): number {
  if (w.rigAskew[rig] !== 0) return degreesOff(w, rig, to);
  axis(w, rig);
  const cross = axisX * sinDeg(to) - axisY * cosDeg(to);
  if (axisX * cosDeg(to) + axisY * sinDeg(to) > 0 && cross < 0.35 && cross > -0.35) return 57.29578 * (cross + (cross * cross * cross) / 6);
  return degreesOff(w, rig, to);
}

// The way the cradle points, from its left to its right side. Upward on the rig is (axisY, -axisX).
let axisX = 1;
let axisY = 0;
function axis(w: World, rig: number): void {
  const a = jointOf(w, rig, jointKey(-CRADLE_HALF, 0));
  const b = jointOf(w, rig, jointKey(CRADLE_HALF, 0));
  const dx = w.jx[b]! - w.jx[a]!;
  const dy = w.jy[b]! - w.jy[a]!;
  const l = Math.sqrt(dx * dx + dy * dy);
  axisX = l > 0 ? dx / l : 1;
  axisY = l > 0 ? dy / l : 0;
}

/**
 * How a rig lies, as `rigTilt` (counter-clockwise above 0), for what turns it. Where a joint that tells it swings loose, that is read
 * from all the joints that are left: the turn that fits best from where they were built to where they are.
 */
function liesAt(w: World, rig: number): number {
  if (w.rigAskew[rig] === 0) return rigTilt(w, rig);
  const root = w.jBody[w.rigCore[rig]!]!;
  let n = 0, ax = 0, ay = 0, bx = 0, by = 0;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jBody[j] !== root) continue;
    n++; ax += jointX(w.jKey[j]!); ay += jointY(w.jKey[j]!); bx += w.jx[j]!; by += w.jy[j]!;
  }
  if (n === 0) return 0;
  ax /= n; ay /= n; bx /= n; by /= n;
  let along = 0, across = 0;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jBody[j] !== root) continue;
    const x = jointX(w.jKey[j]!) - ax, y = jointY(w.jKey[j]!) - ay, u = w.jx[j]! - bx, v = w.jy[j]! - by;
    along += x * u + y * v;
    across += x * v - y * u;
  }
  const t = atan2Deg(-across, along);
  return t > 180 ? t - 360 : t;
}

/** How far a rig has to turn to lie at an angle (both clockwise above 0), -179 to 180. */
function degreesOff(w: World, rig: number, to: number): number {
  // (That counts counter-clockwise.)
  const off = to + liesAt(w, rig);
  return off > 180 ? off - 360 : off <= -180 ? off + 360 : off;
}

/** The ground is level with a rig at most this steep: for the legs and in the air, and for whoever drives up or down a wall. */
const LEVEL_MOST = 45;
const CLIMB_MOST = 50;
/** Every so many ticks the ground under a rig is looked at anew. */
const SLOPE_EVERY = 4;
/**
 * Whether that is now: the rigs take turns. By their seat, not by their place in this world: a rehearsal holds one rig alone, and has to
 * look at the ground in the same ticks as the battle.
 */
const slopeDue = (w: World, rig: number): boolean => w.tick % SLOPE_EVERY === w.rigSeat[rig]! % SLOPE_EVERY;

/** Height of the ground at x, looked for from y: down, or up if that is inside the ground. */
function groundAt(w: World, x: number, y: number): number {
  const t = w.terrain;
  let g = Infinity;
  if (t !== null) {
    let from = y;
    for (let k = 0; k < 24 && density(t, x, from) > 12.5; k++) from -= 6;
    const s = surfaceBelow(t, x, from);
    if (s >= 0) g = s;
  }
  return g < w.floorY ? g : w.floorY;
}

// The two feet a rig stands on, as `findFeet` found them last: their joints, and where their undersides were built (from the Core, y down).
let footL = 0;
let footR = 0;
let leftX = 0;
let leftY = 0;
let rightX = 0;
let rightY = 0;

/**
 * The feet of a rig are the two lowest points, left and right of its centre of mass, that a flat floor would touch: mostly its outer
 * wheels. (Walking along its underside from the lowest point toward the centre of mass, always to the point that rises least.)
 */
function findFeet(w: World, rig: number): boolean {
  const { jm, jr, jKey, jBody, jFlags } = w;
  const j0 = w.rigJ0[rig]!;
  const j1 = w.rigJ1[rig]!;
  const root = jBody[w.rigCore[rig]!]!;
  let m = 0;
  let cx = 0;
  let at = -1;
  let low = -Infinity;
  for (let j = j0; j < j1; j++) {
    if ((jFlags[j]! & F_DEAD) !== 0 || jBody[j] !== root) continue;
    m += jm[j]!;
    cx += jm[j]! * jointX(jKey[j]!) * GRID;
    const y = jointY(jKey[j]!) * GRID + jr[j]!;
    if (y > low) { low = y; at = j; }
  }
  if (at < 0 || m <= 0) return false;
  cx /= m;
  let to = at;
  const dir = jointX(jKey[at]!) * GRID < cx ? 1 : -1;
  for (let step = 0; step < 12; step++) {
    const x = jointX(jKey[to]!) * GRID;
    const y = jointY(jKey[to]!) * GRID + jr[to]!;
    if ((x - cx) * dir >= 0) break;
    let best = -1;
    let bx = 0;
    let by = 0;
    for (let j = j0; j < j1; j++) {
      if ((jFlags[j]! & F_DEAD) !== 0 || jBody[j] !== root) continue;
      const dx = (jointX(jKey[j]!) * GRID - x) * dir;
      if (dx <= 0) continue;
      const dy = y - (jointY(jKey[j]!) * GRID + jr[j]!);
      // (Of two that rise alike the farther one.)
      const more = best < 0 ? -1 : dy * bx - by * dx;
      if (more < 0 || (more === 0 && dx > bx)) { best = j; bx = dx; by = dy; }
    }
    if (best < 0) break;
    at = to;
    to = best;
  }
  footL = dir > 0 ? at : to;
  footR = dir > 0 ? to : at;
  leftX = jointX(jKey[footL]!) * GRID;
  leftY = jointY(jKey[footL]!) * GRID + jr[footL]!;
  rightX = jointX(jKey[footR]!) * GRID;
  rightY = jointY(jKey[footR]!) * GRID + jr[footR]!;
  return true;
}

/** Feet closer together than this say nothing about an angle: then the ground is looked at under the whole cradle. */
const FEET_APART = 20;
/** A rig that was built (or shot) so lopsided is set down on its feet at most this far from the way its Core sits. */
const FEET_SKEW = 25;

/**
 * Where the underside of a wheel of radius `r` comes to rest at x: it does not reach down into a narrow hole. `dir`: the way it drives.
 * Then it looks a little ahead, too, and a rig that comes to a step lifts its nose instead of being held down in front of it. (On an even slope that lifts both wheels alike.)
 */
function restAt(w: World, x: number, y: number, r: number, dir = 0): number {
  let top = groundAt(w, x, y);
  if (r < 4) return top;
  top = Math.min(top, groundAt(w, x - r * 0.5, y) + r * 0.134, groundAt(w, x + r * 0.5, y) + r * 0.134);
  if (dir !== 0) top = Math.min(top, groundAt(w, x + dir * r * 1.15, y) + r * 0.2);
  return Math.min(top, groundAt(w, x - r * 0.85, y) + r * 0.473, groundAt(w, x + r * 0.85, y) + r * 0.473);
}

/** Seconds until a rig touches down, as `slopeUnder` found it last: 0 on the ground. */
let landsIn = 0;
/** A foot that hangs further above the ground than this share of the way to the other one is over an edge. */
const OVERHANG = 0.2;
/** Whether `slopeUnder` found one last. */
let overEdge = false;
/** A rig that far above the ground, or less, counts as on it (it only bounces). */
const OFF_GROUND = 14;

/**
 * The angle at which a rig stands with both feet on the ground under it, in degrees, clockwise above 0. In the air: on the ground that it
 * will come down on, and `landsIn` says when.
 */
function slopeUnder(w: World, rig: number): number {
  landsIn = 0;
  overEdge = false;
  const core = w.rigCore[rig]!;
  const root = w.jBody[core]!;
  if (!findFeet(w, rig)) return 0;
  let x = w.jx[core]!;
  let y = w.jy[core]!;
  const deep = Math.max(leftY, rightY, CORE_R);
  let mid = groundAt(w, x, y);
  let flies = false;
  if (w.bodyAwake[root] !== 0 && mid - (y + deep) > OFF_GROUND && restAt(w, w.jx[footL]!, w.jy[footL]!, w.jr[footL]!) - w.jy[footL]! - w.jr[footL]! > OFF_GROUND
    && restAt(w, w.jx[footR]!, w.jy[footR]!, w.jr[footR]!) - w.jy[footR]! - w.jr[footR]! > OFF_GROUND) {
    flies = true;
    const t = w.terrain;
    let vy = w.bodyVy[root]!;
    let k = 0;
    for (; k < 45; k++) {
      vy += w.gravity / 15;
      const ny = y + vy / 15;
      const nx = x + w.bodyVx[root]! / 15;
      if (ny + deep > w.floorY || (t !== null && density(t, nx, ny + deep) > 12.5)) break;
      x = nx;
      y = ny;
    }
    landsIn = (k + 1) / 15;
    mid = groundAt(w, x, y);
  }
  if (mid === Infinity) return 0;
  const apart = rightX - leftX >= FEET_APART;
  const lx = apart ? leftX : -CRADLE_HALF * GRID;
  const rx = apart ? rightX : CRADLE_HALF * GRID;
  // Standing, its feet are where they are; in the air (or lying on its side) where they will be once it is level.
  const now = !flies && apart && w.jx[footR]! - w.jx[footL]! > (rx - lx) * 0.6;
  const x0 = now ? w.jx[footL]! : x + lx;
  const x1 = now ? w.jx[footR]! : x + rx;
  // A foot over a drop stands on nothing: there the ground goes on as in the middle.
  const dir = now ? w.rigDrive[rig]! : 0;
  const near = (g: number, dx: number): boolean => { const most = 1.5 * (dx < 0 ? -dx : dx) + 25; return g > mid - most && g < mid + most; };
  let g0 = restAt(w, x0, y, apart ? w.jr[footL]! : 0, dir);
  let g1 = restAt(w, x1, y, apart ? w.jr[footR]! : 0, dir);
  if (now) {
    // One end hangs over an edge while the other stands: what is below is not the ground to lie along, or a long nose would be pushed down into the hole.
    const most = OVERHANG * (x1 - x0) + 15;
    const over0 = g0 - w.jy[footL]! - w.jr[footL]! > most;
    const over1 = g1 - w.jy[footR]! - w.jr[footR]! > most;
    overEdge = over0 !== over1;
    if (over0 && !over1) g0 = near(g1, x1 - x) ? mid : g1;
    else if (over1 && !over0) g1 = near(g0, x0 - x) ? mid : g0;
  }
  const a = atan2Deg((near(g1, x1 - x) ? g1 : mid) - (near(g0, x0 - x) ? g0 : mid), x1 - x0);
  let slope = a > 180 ? a - 360 : a;
  if (apart) {
    const e = atan2Deg(rightY - leftY, rx - lx);
    const skew = e > 180 ? e - 360 : e;
    slope -= skew > FEET_SKEW ? FEET_SKEW : skew < -FEET_SKEW ? -FEET_SKEW : skew;
  }
  const most = now && dir !== 0 ? CLIMB_MOST : LEVEL_MOST;
  return slope > most ? most : slope < -most ? -most : slope;
}

/** A rig that touches down within the first of these times, in seconds, is turned to the ground; one that has longer than the second is held upright; in between it turns from one to the other. */
const DOWN_SOON = 0.2;
const DOWN_LATE = 0.7;

/** The angle a rig is balanced at: that of the ground on it, upright high above it, and in between a bit of both, so that it comes down on all its wheels. */
function balancedAt(w: World, rig: number): number {
  const slope = slopeUnder(w, rig);
  if (landsIn <= DOWN_SOON) return slope;
  return landsIn >= DOWN_LATE ? 0 : Math.round((slope * (DOWN_LATE - landsIn)) / (DOWN_LATE - DOWN_SOON)) + 0;
}

/** Share of the way from its centre of mass to the foot below it that a rig may use up when it is set down on a slope. */
const STAND_SHARE = 0.75;

/**
 * The slope a rig is set level with by the legs, which let go of it afterwards: only as far as it stands there by itself,
 * with its weight well inside its footing. Beyond that it is set more upright. Degrees, clockwise above 0.
 */
function safeSlope(w: World, rig: number, slope: number): number {
  if (slope === 0) return 0;
  const root = w.jBody[w.rigCore[rig]!]!;
  let m = 0;
  let cx = 0;
  let cy = 0;
  let low = -Infinity;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jBody[j] !== root) continue;
    // (In the shape it was built in, y down.)
    const x = jointX(w.jKey[j]!) * GRID;
    const y = jointY(w.jKey[j]!) * GRID;
    m += w.jm[j]!;
    cx += w.jm[j]! * x;
    cy += w.jm[j]! * y;
    if (y + w.jr[j]! > low) low = y + w.jr[j]!;
  }
  if (m <= 0) return slope;
  cx /= m;
  cy /= m;
  // The foot on the lower side.
  const dir = slope > 0 ? 1 : -1;
  let foot = 0;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jBody[j] !== root || jointY(w.jKey[j]!) * GRID + w.jr[j]! < low - 6) continue;
    const reach = (jointX(w.jKey[j]!) * GRID - cx) * dir;
    if (reach > foot) foot = reach;
  }
  const most = atan2Deg(foot * STAND_SHARE, Math.max(1, low - cy));
  return slope * dir > most ? most * dir : slope;
}

/** After so many ticks without touching the ground a rig is in the air, and sooner if its thrusters have lifted it. */
const AIR_TICKS = 20;
const ALOFT_TICKS = 6;

/** So far off its angle, in degrees, a rig on the ground is left to the ground, and it may swing so fast there, in radians per second. */
const STEADY_FREE = 1;
const STEADY_SWING = 1;
/** A parked rig is held at its angle less this share of it (one in so many), and may be so many degrees off; turning no faster than this, in radians per second, it is left alone. */
const PARKED_SHARE = 6;
const PARKED_FREE = 5;
const PARKED_IDLE = 0.02;
/** Whoever turns no faster than this, in radians per second, and is level, is not held. */
const AUTO_IDLE = 0.05;
/** So near level, in degrees, balancing does without the side jets. */
const AUTO_JETS = 10;

/** Turns a rig to an angle, in the air or on the ground, and notes whether that takes fuel. `free`: as in `lean`. */
function bring(w: World, r: number, to: number, free: number, air: boolean, jets: boolean): void {
  const share = air ? turnInAir(w, r, to, jets) : lean(w, r, to, free, jets);
  if (jets && share > JETS_IDLE) w.rigWork[r] = 1;
}

/**
 * Balances a rig on the ground. Near its angle it is free: the ground turns it, and only a fast swing is braked, or it would hold up the
 * wheel that hangs. Further off it is pushed there, but a turn that goes there by itself is never slowed down. Returns the share of the strength that it took.
 */
function steady(w: World, rig: number, to: number, jets: boolean): number {
  const off = degreesOff(w, rig, to);
  const left = off < 0 ? -off : off;
  const root = w.jBody[w.rigCore[rig]!]!;
  w.rigTilting[rig] = left <= STEADY_FREE ? 0 : off > 0 ? 1 : -1;
  // (Half over an edge a rig tips as its weight wants it to, and is caught before it falls over.)
  if (w.rigSlopeCut[rig] === 2 && w.rigDrive[rig] !== 0 && left <= HELD_LEAN) return 0;
  // Parked it is held firmly, a little up the hill: every time it rocked on its lower wheel it would slip down a bit.
  if (w.rigDrive[rig] === 0 && w.rigThrottle[rig] === 0) {
    const up = Math.round(to / PARKED_SHARE) + 0;
    if (left <= PARKED_FREE && w.bodySpin[root]! < PARKED_IDLE && w.bodySpin[root]! > -PARKED_IDLE) return 0;
    return lean(w, rig, to - up, PARKED_FREE, jets);
  }
  if (left <= STEADY_FREE && w.bodySpin[root]! < AUTO_IDLE && w.bodySpin[root]! > -AUTO_IDLE) return 0;
  wake(w, w.rigCore[rig]!);
  const most = jets ? jetsRate(w, rig, JETS_TIP) : TILT_RATE;
  const push = GRAVITY * (jets ? JETS_STRENGTH : TILT_STRENGTH) * DT;
  const want = Math.min(most, (left - STEADY_FREE) * (jets ? JETS_GAIN : LEAN_GAIN));
  const swing = STEADY_SWING;
  const low = left <= STEADY_FREE ? -swing : off > 0 ? want : -Math.max(most, swing);
  const high = left <= STEADY_FREE ? swing : off > 0 ? Math.max(most, swing) : -want;
  const share = turn(w, rig, low, high, push, true);
  noteSpin(w, rig, spin, turned);
  return share;
}

/** What turns a rig in this tick: the angle it is told to hold, else the gear that sets it level with the ground. */
function levelPass(w: World, r: number): void {
  const go = w.rigLevelAt[r]!;
  w.rigLevelT[r] = 0;
  w.rigLevelDir[r] = 0;
  w.rigWork[r] = 0;
  if (w.rigOut[r] !== 0) { w.rigLevelAt[r] = 0; w.rigTilting[r] = 0; return; }
  const root = w.jBody[w.rigCore[r]!]!;
  w.rigAir[r] = w.bodyTouch[root] === 0 && w.bodyAwake[root] !== 0 ? w.rigAir[r]! + 1 : 0;
  // (Wheels bounce: what is off the ground for a moment is held as on the ground. Turned briskly, it would kick itself away from there.)
  const auto = go === 0 && w.rigAutoAct[r] !== 0 && w.rigLean[r] === 0 && w.rigLevel[r] === 0;
  const air = w.rigAir[r]! > (w.rigAloft[r] !== 0 || auto ? ALOFT_TICKS : AIR_TICKS);
  // (Without fuel the jets are nothing, and what is left is the gyro of the cradle in the air.)
  const jets = w.rigGear[r] === GEAR_JETS && w.rigDry[r] === 0;
  const gyro = w.rigGear[r] === GEAR_GYRO;
  const hold = w.rigLevel[r] !== 0 && w.rigLean[r] === 0 && (jets || gyro);
  if (w.rigLean[r] !== 0) {
    const to = w.rigLeanTo[r]!;
    if (air || jets || gyro || w.rigHelp[r] !== 0) bring(w, r, to, to === 0 ? UPRIGHT_FREE : 0, air || !(jets || gyro), jets);
    else w.rigTilting[r] = 0;
    if (w.rigWork[r] !== 0 || (w.rigTilting[r] !== 0 && (jets || (gyro && air)))) {
      w.rigLevelT[r] = 1;
      w.rigLevelDir[r] = w.rigTilting[r]!;
    }
  }
  if (go === 0 && !hold && !auto) return;
  if (go === 1 || slopeDue(w, r)) {
    const slope = go === 0 ? balancedAt(w, r) : slopeUnder(w, r);
    const safe = go === 0 ? slope : safeSlope(w, r, slope);
    w.rigSlope[r] = safe;
    w.rigSlopeCut[r] = safe !== slope ? 1 : go === 0 && overEdge ? 2 : 0;
  }
  if (hold) {
    if ((air ? turnInAir(w, r, w.rigSlope[r]!, jets) : steady(w, r, w.rigSlope[r]!, jets)) > JETS_IDLE && jets) w.rigWork[r] = 1;
    w.rigLevelT[r] = 1;
    w.rigLevelDir[r] = w.rigTilting[r]!;
    return;
  }
  if (auto) {
    // The jets only turn it; what holds it afterwards is the gyro of the cradle, which needs no fuel. (Whatever else it has been fitted with.)
    const off = degreesOff(w, r, w.rigSlope[r]!);

    // (What flies by its thrusters has only the plain force, and its side jets for as long as there is fuel: whoever builds them to one side shall feel it.)
    const flown = air && w.rigAloft[r] !== 0;
    const turns = jets && (flown || (w.rigAutoJets[r] !== 0 && (off > AUTO_JETS || off < -AUTO_JETS)));
    if (air) { if (turnInAir(w, r, w.rigSlope[r]!, turns, flown ? 1 : AUTO_AIR) > JETS_IDLE && turns) w.rigWork[r] = 1; } else if (steady(w, r, w.rigSlope[r]!, turns) > JETS_IDLE && turns) w.rigWork[r] = 1;
    if ((gyro || turns) && (off > AUTO_NEAR || off < -AUTO_NEAR)) { w.rigLevelT[r] = 1; w.rigLevelDir[r] = w.rigTilting[r]!; }
    return;
  }
  w.rigLevelT[r] = go < LEGS_TICKS ? go / LEGS_TICKS : 1;
  const done = legsGo(w, r, go);
  w.rigLevelAt[r] = done || go >= GO_MOST ? 0 : go + 1;
}

/** Adds the same speed to every joint of the piece a Core belongs to: it moves the rig without straining it. */
function push(w: World, rig: number, vx: number, vy: number): void {
  const root = w.jBody[w.rigCore[rig]!]!;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jBody[j] !== root || w.jw[j] === 0) continue;
    w.jvx[j] = w.jvx[j]! + vx;
    w.jvy[j] = w.jvy[j]! + vy;
  }
}

/**
 * Turns a rig toward level in a go of its gear and says how many degrees are left. `most`: the fastest turn, radians per
 * second, and `tip`: the fastest that its far ends may move, so that a big rig comes round more slowly and stays whole.
 */
function turnLevel(w: World, rig: number, most: number, tip: number, strength: number): number {
  const off = degreesOff(w, rig, w.rigSlope[rig]!);
  const dx = w.rigX1[rig]! - w.rigX0[rig]!;
  const dy = w.rigY1[rig]! - w.rigY0[rig]!;
  const round = tip / Math.max(1, Math.sqrt(dx * dx + dy * dy) * 0.5);
  const fast = round < most ? round : most;
  const want = off * GO_GAIN > fast ? fast : off * GO_GAIN < -fast ? -fast : off * GO_GAIN;
  w.rigLevelDir[rig] = off > LEAN_THERE ? 1 : off < -LEAN_THERE ? -1 : 0;
  turn(w, rig, want, want, GRAVITY * strength * DT, true);
  return off < 0 ? -off : off;
}

/** Speed of the turn of a go for each degree that is left. */
const GO_GAIN = 0.1;
/** So near level, in degrees, a rig is set down; so near, and turning no faster than this, it is let go: a tower falls from more. */
const GO_LEVEL = 6;
const GO_STANDS = 2;
const GO_STILL = 0.12;
const GO_STEADY = 8;
const GO_PATIENCE = 30;
/** No go lasts longer than this, in ticks. */
const GO_MOST = 150;
/** Whether a piece stands on the ground, that many degrees from level, and does not turn any more. Nearly so is enough after a while (`over`: ticks more than it should take; -1 where the ground lets it stand). */
function stands(w: World, rig: number, left: number, over: number): boolean {
  const root = w.jBody[w.rigCore[rig]!]!;
  const spin = w.bodySpin[root]!;
  if (over > GO_PATIENCE && left <= GO_LEVEL && w.bodyTouch[root] !== 0) return true;
  // For a moment in a row: a tall rig that sways stands level now and then, too.
  const still = left <= GO_STANDS && spin < GO_STILL && spin > -GO_STILL && w.bodyTouch[root] !== 0;
  w.rigLevelStill[rig] = still ? w.rigLevelStill[rig]! + 1 : 0;
  return w.rigLevelStill[rig]! >= GO_STEADY;
}

/** The legs: how fast they turn a rig and its ends, how hard, how high and how fast they raise it, how fast they set it down. */
const LEGS_RATE = 2.6;
const LEGS_TIP = 200;
const LEGS_STRENGTH = 4;
const LEGS_UP = 40;
const LEGS_SPEED = 90;
const LEGS_DOWN = 60;
/** They push with three times the weight of a rig of up to this mass; heavier ones rise more slowly, or not at all. */
const LEGS_MASS = 1200;
const LEGS_FORCE = 3;
/** With the engine running they walk: so fast, and so hard (as a share of the weight). That is the way out of a shaft. */
const LEGS_WALK = 80;
const LEGS_STRIDE = 0.8;

/** So far below the lowest point of a rig its legs reach: as high as they raise it, and some more for a slope or the edge of a hole. */
const LEGS_LONG = LEGS_UP + 20;
/** How far to each side of the Core they stand. */
const LEGS_WIDE = 30;

/**
 * How far the lowest point of a rig is above the ground that its legs could stand on (below 0: it is down in a hole), up to
 * three times LEGS_LONG: that is ground out of reach.
 */
function clearance(w: World, rig: number): number {
  const core = w.rigCore[rig]!;
  const root = w.jBody[core]!;
  let low = -Infinity;
  let lowX = 0;
  for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jBody[j] !== root) continue;
    if (w.jy[j]! + w.jr[j]! > low) { low = w.jy[j]! + w.jr[j]!; lowX = w.jx[j]!; }
  }
  const far = 3 * LEGS_LONG;
  const t = w.terrain;
  /** From the height of the Core down (where that is already in the ground: from there). */
  const above = (x: number): number => {
    if (t !== null) for (let y = w.jy[core]!; y < low + far && y < w.floorY; y += 4) if (density(t, x, y) > 12.5) return y - low;
    return w.floorY - low < far ? w.floorY - low : far;
  };
  let least = above(lowX);
  // The ground beside the Core counts, too, but on a slope it lies higher or lower than under the lowest point.
  for (let k = -1; k <= 1; k++) {
    const x = w.jx[core]! + k * LEGS_WIDE;
    const g = above(x) + (x < lowX ? lowX - x : x - lowX);
    if (g < least) least = g;
  }
  return least;
}

/**
 * The push-off legs raise the rig off the ground, turn it there and set it down again; with the engine running they carry
 * it that way meanwhile. Returns whether they are done.
 */
function legsGo(w: World, rig: number, tick: number): boolean {
  const core = w.rigCore[rig]!;
  const root = w.jBody[core]!;
  wake(w, core);
  // They push against ground, or not at all.
  const up = clearance(w, rig);
  if (up > 2 * LEGS_LONG) return true;
  const left = turnLevel(w, rig, LEGS_RATE, LEGS_TIP, LEGS_STRENGTH);
  if (up > LEGS_LONG) return false;
  if (w.rigLevelDown[rig] === 0 && left <= GO_LEVEL && (up > LEGS_UP - 4 || tick >= LEGS_TICKS - 30)) w.rigLevelDown[rig] = tick;
  const down = w.rigLevelDown[rig]!;
  const mass = w.bodyMass[root]!;
  const force = LEGS_FORCE * GRAVITY * DT * (mass > LEGS_MASS ? LEGS_MASS / mass : 1);
  let rise = (LEGS_UP - up) * 5;
  if (down !== 0) rise = -LEGS_DOWN;
  else if (up < 0 && rise > 2 * LEGS_SPEED) rise = 2 * LEGS_SPEED;
  else if (up >= 0 && rise > LEGS_SPEED) rise = LEGS_SPEED;
  else if (rise < -LEGS_SPEED) rise = -LEGS_SPEED;
  // They push, they do not pull. (Gravity takes its share of the speed within the tick.)
  let dy = -rise - w.bodyVy[root]! - w.gravity * DT;
  if (dy > 0) dy = 0;
  else if (dy < -force) dy = -force;
  let dx = 0;
  if (w.rigThrottle[rig] !== 0) {
    const most = LEGS_STRIDE * GRAVITY * DT;
    dx = w.rigThrottle[rig]! * LEGS_WALK - w.bodyVx[root]!;
    if (dx * w.rigThrottle[rig]! < 0) dx = 0;
    else if (dx > most) dx = most;
    else if (dx < -most) dx = -most;
  }
  push(w, rig, dx, dy);
  return down !== 0 && tick > down + 6 && stands(w, rig, left, w.rigSlopeCut[rig] !== 0 ? tick - down - 30 : -1);
}

/** The fastest that thrusters drive a rig toward its top: their push fades over the last third of it. And the share of its sideways speed that a rig aloft loses in a second. */
const FLY_SPEED = 330;
const FLY_FADE = 0.35;
const FLY_DRAG = 0.35;
/** So near the side of the map a rig aloft is slowed down, and turned back (speed out allowed per unit left, push in units per second squared). */
const SIDE = 260;
const SIDE_SPEED = 1.2;
const SIDE_PUSH = 1200;

/** The thrusters of a rig in this tick: how strongly each burns, and what it pushes. */
function thrustPass(w: World, r: number): void {
  const core = w.rigCore[r]!;
  const root = w.jBody[core]!;
  if (w.bodyTouch[root] !== 0 && w.rigThrust[r] === 0) w.rigAloft[r] = 0;
  if (w.rigBurn[r] !== 0 && (w.rigAlive[r] === 0 || w.rigOut[r] !== 0)) burn(w, r, false);
  if (w.rigAloft[r] !== 0 && w.rigOut[r] === 0) keepIn(w, r, root);
  if (w.rigBurn[r] === 0 && w.rigThrust[r] === 0) return;
  axis(w, r);
  const ux = axisY;
  const uy = -axisX;
  const along = w.bodyVx[root]! * ux + w.bodyVy[root]! * uy;
  let fade = (FLY_SPEED - along) / (FLY_SPEED * FLY_FADE);
  if (w.terrain !== null) fade = Math.min(fade, (w.jy[core]! - CEILING_TO) / (CEILING_FROM - CEILING_TO));
  fade = fade < 0 ? 0 : fade > 1 ? 1 : fade;
  // Who hangs on to another rig cannot lift even itself: so nobody is carried off.
  if (w.rigCling[r]! > CLING_TICKS) {
    let n = 0;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) if (w.jLit[j] !== 0) n++;
    fade = Math.min(fade, (CLING_LIFT * w.bodyMass[root]! * (w.gravity / GRAVITY)) / Math.max(1, n * THRUST_MASS));
  }
  let any = 0;
  for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
    let level = w.jThrust[j]!;
    if (level === 0 && w.jLit[j] === 0) continue;
    if (w.jLit[j] !== 0) level = level + THRUST_UP > 1 ? 1 : level + THRUST_UP;
    else level = level - THRUST_DOWN < 0 ? 0 : level - THRUST_DOWN;
    if (w.jPart[j] !== PART_THRUSTER || (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) !== 0) level = 0;
    w.jThrust[j] = level;
    if (level === 0) continue;
    any = 1;
    if (w.jw[j] === 0 || fade === 0 || w.nThr >= MAX_THRUSTERS) continue;
    const dv = (THRUST_MASS * GRAVITY * level * fade * H) / w.jm[j]!;
    w.thrJ[w.nThr] = j;
    w.thrX[w.nThr] = ux * dv;
    w.thrY[w.nThr] = uy * dv;
    w.nThr++;
  }
  w.rigThrust[r] = any;
  if (any !== 0) { w.rigAloft[r] = 1; wake(w, core); }
}

/** A rig that flies loses a little of its sideways speed, or it could hardly be stopped, and does not leave the map at its sides. */
function keepIn(w: World, r: number, root: number): void {
  const vx = w.bodyVx[root]!;
  let dv = -vx * FLY_DRAG * DT;
  if (w.terrain !== null) {
    const x = w.jx[w.rigCore[r]!]!;
    const wide = w.terrain.w * CELL;
    const left = x < wide - x ? x : wide - x;
    const out = x < wide - x ? -vx : vx;
    if (left < SIDE && out > Math.max(0, left - SIDE / 4) * SIDE_SPEED) dv = x < wide - x ? SIDE_PUSH * DT : -SIDE_PUSH * DT;
  }
  if (dv !== 0) push(w, r, dv, 0);
}

/** For so long a rig may hang on another one with no ground under it; then it slips off, pushed aside so hard and so fast, and its thrusters carry only this share of its own weight. */
const CLING_TICKS = 90;
const CLING_PUSH = 260;
const CLING_SPEED = 110;
const CLING_LIFT = 0.85;

/** A rig that flies does not rest on another one for ever, and does not carry it off. */
function clingPass(w: World, r: number): void {
  const other = w.rigMet[r]!;
  w.rigMet[r] = -1;
  const core = w.rigCore[r]!;
  const root = w.jBody[core]!;
  if (w.rigWings[r] === 0) return;
  if (other < 0 || w.bodyTouch[root] !== 0 || w.rigOut[r] !== 0) {
    if (w.rigCling[r]! > 0) w.rigCling[r] = w.bodyTouch[root] !== 0 ? 0 : w.rigCling[r]! - 1;
    return;
  }
  w.rigCling[r] = w.rigCling[r]! + 1;
  // (Or it would fall asleep up there.)
  wake(w, core);
  if (w.rigCling[r]! <= CLING_TICKS) return;
  const there = w.rigCore[other]!;
  const dir = w.jx[core]! !== w.jx[there]! ? (w.jx[core]! > w.jx[there]! ? 1 : -1) : r > other ? 1 : -1;
  const fast = (w.bodyVx[root]! - w.bodyVx[w.jBody[there]!]!) * dir;
  if (fast < CLING_SPEED) push(w, r, dir * CLING_PUSH * DT, 0);
}

/** Jets, timers, and things that have fallen out of the world. */
function controlPass(w: World): void {
  w.nThr = 0;
  const { jvx, jvy, jFlags, jBody } = w;
  for (let r = 0; r < w.nr; r++) {
    if (w.rigLand[r]! > 0) w.rigLand[r] = w.rigLand[r]! - 1;
    // The engine takes a third of a second to come up to speed: a rig that leaps off the line flips over.
    const want = w.rigAlive[r] !== 0 && w.rigBrace[r] === 0 ? w.rigDrive[r]! : 0;
    let throttle = w.rigThrottle[r]!;
    if (throttle < want) throttle = throttle + THROTTLE_STEP > want ? want : throttle + THROTTLE_STEP;
    else if (throttle > want) throttle = throttle - THROTTLE_STEP < want ? want : throttle - THROTTLE_STEP;
    w.rigThrottle[r] = throttle;
    if (throttle !== 0) {
      axis(w, r);
      w.rigAx[r] = axisX;
      w.rigAy[r] = axisY;
    }
    if (w.rigAlive[r] !== 0) {
      clingPass(w, r);
      levelPass(w, r);
      if (w.rigOut[r] !== 0) driftCore(w, r);
    }
    thrustPass(w, r);
    if (w.rigHop[r]! <= 0) continue;
    w.rigHop[r] = w.rigHop[r]! - 1;
    if (w.rigAlive[r] === 0 || w.rigOut[r] !== 0) continue;
    const hx = w.rigHopX[r]!;
    const hy = w.rigHopY[r]!;
    const root = jBody[w.rigCore[r]!]!;
    w.bodyAwake[root] = 1;
    w.bodyStill[root] = 0;
    const spin = w.rigHopSpin[r]!;
    if (spin !== 0) turn(w, r, spin > 0 ? 1e9 : -1e9, spin > 0 ? 1e9 : -1e9, spin > 0 ? spin : -spin, false);
    // Thrusters help as far as the hop goes toward the top of the rig, which is the way they push.
    axis(w, r);
    const along = cosDeg(w.rigHopAngle[r]!) * axisY + sinDeg(w.rigHopAngle[r]!) * axisX;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
      if ((jFlags[j]! & F_DEAD) !== 0 || jBody[j] !== root || w.jw[j] === 0) continue;
      jvx[j] = jvx[j]! + hx;
      jvy[j] = jvy[j]! + hy;
      if (w.jPart[j] === PART_THRUSTER && along > 0) {
        const dv = (THRUSTER_PUSH * 100 * w.rigHopPower[r]! * along) / HOP_TICKS / w.jm[j]!;
        jvx[j] = jvx[j]! + axisY * dv;
        jvy[j] = jvy[j]! - axisX * dv;
      }
    }
  }
}

function boundsPass(w: World): void {
  const { jFlags, jy, jRig } = w;
  let lost = false;
  for (let j = 0; j < w.nj; j++) {
    const f = jFlags[j]!;
    if ((f & F_DEAD) !== 0) continue;
    if ((f & F_RUBBLE) !== 0) {
      w.jLife[j] = w.jLife[j]! - 1;
      if (w.jLife[j]! <= 0 || w.bodyAwake[j] === 0 || jy[j]! > w.killY) jFlags[j] = f | F_DEAD;
      continue;
    }
    if (jy[j]! <= w.killY) continue;
    if ((f & F_CORE) !== 0) loseCore(w, jRig[j]!, 1, -1);
    jFlags[j] = f | F_DEAD;
    lost = true;
  }
  if (lost) {
    for (let b = 0; b < w.nb; b++) {
      if (w.bBroken[b] === 0 && ((jFlags[w.bA[b]!]! | jFlags[w.bB[b]!]!) & F_DEAD) !== 0) breakBeam(w, b, -1);
    }
  }
}

/** A flak gun at (x, y) on a rig takes a shell out of the air. */
export function shootDown(w: World, shell: number, rig: number, x: number, y: number): void {
  emit(w, EV.FLAK, w.shX[shell]!, w.shY[shell]!, rig, x, y, w.shKind[shell]!, 0);
  w.shLive[shell] = 0;
}

/** Tells drawing and sound that a rig has picked up a crate. */
export function noteCrate(w: World, rig: number, x: number, y: number, worth: number): void {
  emit(w, EV.CRATE, x, y, rig, worth, 0, 0, 0);
}

/** Tells drawing and sound what has happened in a mission (the kinds of EV that only occur there). */
export function noteMission(w: World, kind: number, x: number, y: number, a: number, b = 0, c = 0): void {
  emit(w, kind, x, y, a, b, c, 0, 0);
}

/** Tells drawing and sound that an overcharged Core fires. */
export function noteSurge(w: World, rig: number, angle: number): void {
  const core = w.rigCore[rig]!;
  emit(w, EV.SURGE, w.jx[core]!, w.jy[core]!, rig, angle, 0, 0, 0);
}

/** Damage to a rig's own Core that is always the same (the price of an overcharge). */
export function spendCore(w: World, rig: number, points: number): void {
  w.rigHp[rig] = w.rigHp[rig]! - points / CORE_TOUGH;
}

/**
 * The ruin: everything outside left..right or below floor takes this many damage points: beams (by
 * their middle), parts, and a Core that is itself outside. Deep under water a Core goes much faster.
 */
export function wearOutside(w: World, left: number, right: number, floor: number, beamPoints: number, corePoints: number): void {
  const { jx, jy, jFlags, bA, bB, bBroken } = w;
  for (let r = 0; r < w.nr; r++) {
    if (w.rigAlive[r] === 0) continue;
    if (w.rigX0[r]! >= left && w.rigX1[r]! <= right && w.rigY1[r]! <= floor) continue;
    for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) {
      const a = bA[b]!;
      const c = bB[b]!;
      if (bBroken[b] !== 0 || (jFlags[a]! & F_DEBRIS) !== 0) continue;
      const x = (jx[a]! + jx[c]!) / 2;
      if (x >= left && x <= right && (jy[a]! + jy[c]!) / 2 <= floor) continue;
      w.bWear[b] = w.bWear[b]! + beamPoints / MATERIALS[w.bMat[b]!]!.tough;
      wake(w, a);
      if (w.bWear[b]! >= 1) {
        w.bWear[b] = 1;
        breakBeam(w, b, 4);
      }
    }
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
      if ((jFlags[j]! & (F_DEAD | F_DEBRIS)) !== 0) continue;
      const y = jy[j]!;
      if (jx[j]! >= left && jx[j]! <= right && y <= floor) continue;
      if ((jFlags[j]! & F_CORE) === 0) {
        damagePart(w, j, beamPoints, -1);
        continue;
      }
      const share = (corePoints * (y > floor + DROWN_DEPTH ? DROWN_FACTOR : 1)) / CORE_TOUGH;
      w.rigHp[r] = w.rigHp[r]! - share;
      emit(w, EV.CORE_HIT, jx[j]!, y, r, share, Math.max(0, w.rigHp[r]!), -1, 0);
      if (w.rigHp[r]! <= 0) loseCore(w, r, 2, -1);
    }
  }
}

/** One tick. */
export function step(w: World): void {
  w.tick++;
  if (w.evDone) w.nev = 0;
  w.evDone = false;
  if (w.topoDirty) rebuildBodies(w);
  controlPass(w);
  bodyPass(w);
  workLists(w);
  pairPass(w);
  for (let s = 0; s < SUBSTEPS; s++) substep(w, false);
  if (w.calm) {
    // Settling for the build screen: whenever the motion has passed its peak, stop everything dead.
    // A structure swings through its resting shape at its fastest, so this finds that shape in a
    // few swings, whether the structure is stiff or soft.
    let moving = 0;
    for (let k = 0; k < w.nActJ; k++) {
      const j = w.actJ[k]!;
      moving += w.jm[j]! * (w.jvx[j]! * w.jvx[j]! + w.jvy[j]! * w.jvy[j]!);
    }
    if (moving < w.calmPeak) {
      for (let k = 0; k < w.nActJ; k++) {
        const j = w.actJ[k]!;
        w.jvx[j] = 0;
        w.jvy[j] = 0;
      }
      moving = 0;
    }
    w.calmPeak = moving;
  }
  frictionPass(w);
  loadPass(w);
  shellPass(w);
  tankPass(w);
  boundsPass(w);
  if (w.topoDirty) rebuildBodies(w);
  w.evDone = true;
}

/** A hash of the whole state. Two browsers that ran the same battle get the same string. */
export function hashWorld(w: World): string {
  const h = makeHasher();
  hashInt(h, w.tick);
  hashInt(h, w.nj);
  hashInt(h, w.nb);
  hashInt(h, w.ns);
  hashInt(h, w.rng.s);
  hashInt(h, w.newCarves.length);
  hashArray(h, w.jx, w.nj * 8);
  hashArray(h, w.jy, w.nj * 8);
  hashArray(h, w.jvx, w.nj * 8);
  hashArray(h, w.jvy, w.nj * 8);
  hashArray(h, w.jFlags, w.nj);
  hashArray(h, w.jPartWear, w.nj * 4);
  hashArray(h, w.bWear, w.nb * 4);
  hashArray(h, w.bLoad, w.nb * 4);
  hashArray(h, w.bShock, w.nb * 4);
  hashArray(h, w.bBroken, w.nb);
  hashArray(h, w.bFlags, w.nb);
  hashArray(h, w.rigHp, w.nr * 8);
  hashArray(h, w.rigDealt, w.nr * 8);
  hashArray(h, w.rigThrottle, w.nr * 8);
  hashArray(h, w.rigHop, w.nr * 4);
  hashArray(h, w.rigFuel, w.nr * 4);
  hashArray(h, w.rigSteered, w.nr);
  hashArray(h, w.rigRoll, w.nr * 8);
  hashArray(h, w.rigTilting, w.nr);
  hashArray(h, w.rigLean, w.nr);
  hashArray(h, w.rigLeanTo, w.nr);
  hashArray(h, w.rigLevel, w.nr);
  hashArray(h, w.rigLevelAt, w.nr * 4);
  hashArray(h, w.rigLevelDown, w.nr * 4);
  hashArray(h, w.rigLevelStill, w.nr * 4);
  hashArray(h, w.rigSlope, w.nr * 2);
  hashArray(h, w.rigSlopeCut, w.nr);
  hashArray(h, w.rigFrom, w.nr * 8);
  hashArray(h, w.jThrust, w.nj * 8);
  hashArray(h, w.jLit, w.nj);
  hashArray(h, w.rigBurn, w.nr);
  hashArray(h, w.rigThrust, w.nr);
  hashArray(h, w.rigAloft, w.nr);
  hashArray(h, w.rigDry, w.nr);
  hashArray(h, w.rigFull, w.nr * 8);
  hashArray(h, w.rigBurnt, w.nr * 8);
  hashArray(h, w.rigCling, w.nr * 4);
  hashArray(h, w.rigAir, w.nr * 4);
  hashArray(h, w.rigSpun, w.nr * 8);
  hashArray(h, w.rigHelp, w.nr);
  hashArray(h, w.rigAuto, w.nr);
  hashArray(h, w.rigAutoT, w.nr * 4);
  hashArray(h, w.rigAutoAct, w.nr);
  hashArray(h, w.rigAutoX, w.nr * 8);
  hashArray(h, w.rigAutoHeld, w.nr * 4);
  hashArray(h, w.rigAutoRest, w.nr * 4);
  hashArray(h, w.rigAutoLeft, w.nr * 2);
  hashArray(h, w.rigAutoJets, w.nr);
  hashArray(h, w.rigMet, w.nr * 2);
  hashInt(h, w.nTk);
  hashInt(h, w.tkDone);
  // Those that have yet to go up.
  hashArray(h, w.tkJ.subarray(w.tkDone, w.nTk), (w.nTk - w.tkDone) * 4);
  for (let i = w.tkDone; i < w.nTk; i++) hashInt(h, w.tkBy[i]!);
  hashArray(h, w.tkFull.subarray(w.tkDone, w.nTk), (w.nTk - w.tkDone) * 8);
  hashArray(h, w.rigOut, w.nr);
  hashArray(h, w.rigAlive, w.nr);
  hashArray(h, w.shLive, w.ns);
  hashArray(h, w.shX, w.ns * 8);
  hashArray(h, w.shY, w.ns * 8);
  hashArray(h, w.shVX, w.ns * 8);
  hashArray(h, w.shVY, w.ns * 8);
  if (w.nd > 0) {
    hashArray(h, w.dOn, w.nd);
    hashArray(h, w.dLeft, w.nd * 8);
  }
  if (w.terrain) hashArray(h, w.terrain.mat, w.terrain.mat.length);
  return hashHex(h);
}

export interface RigOutcome {
  /** Where the Core is now. */
  x: number;
  y: number;
  core: number;
  alive: boolean;
  /** The Core left its cradle: nothing of the rig is kept. */
  coreOut: boolean;
  /** Beams and parts still connected to the Core, with their wear. */
  beams: Beam[];
  parts: Part[];
  /** Damage points done to others. */
  dealt: number;
}

/** What is left of a rig, for the clean-up after a battle. `rig` is the Rig it was added from. */
export function rigOutcome(w: World, index: number, rig: Rig): RigOutcome {
  if (w.topoDirty) rebuildBodies(w);
  const core = w.rigCore[index]!;
  const out: RigOutcome = {
    x: w.jx[core]!, y: w.jy[core]!,
    core: Math.max(0, w.rigHp[index]!),
    alive: w.rigAlive[index] !== 0,
    coreOut: w.rigOut[index] !== 0,
    beams: [], parts: [],
    dealt: w.rigDealt[index]!,
  };
  if (out.coreOut || !out.alive) return out;
  const b0 = w.rigB0[index]! + CRADLE_BEAMS;
  for (let i = 0; i < rig.beams.length; i++) {
    const b = b0 + i;
    if (w.bBroken[b] !== 0 || (w.jFlags[w.bA[b]!]! & (F_DEBRIS | F_DEAD)) !== 0) continue;
    const src = rig.beams[i]!;
    // Reactive plate without its charge shows it by its wear, and stays so until it is mended.
    const wear = Math.max((w.bFlags[b]! & 2) !== 0 ? REACTIVE_SPENT : 0, Math.round(w.bWear[b]! * 1000) / 1000);
    out.beams.push({ a: src.a, b: src.b, mat: src.mat, wear: Math.min(0.999, wear), ...(src.line ? { line: src.line } : {}) });
  }
  for (const part of rig.parts) {
    const j = jointOf(w, index, part.at);
    if (j < 0 || w.jPart[j]! < 0 || (w.jFlags[j]! & (F_DEBRIS | F_DEAD)) !== 0) continue;
    out.parts.push({ at: part.at, kind: part.kind, facing: part.facing, wear: Math.min(0.999, Math.round(w.jPartWear[j]! * 1000) / 1000) });
  }
  return out;
}

export interface RestResult {
  /** For each of rig.beams: load / strength under the rig's own weight. Above 0 pulled, below 0 squeezed. */
  load: Float32Array;
  /** How far the worst joint moved while settling, in units. */
  moved: number;
  /** How much of that is the rig's own shape: how far a joint is from where it would be if all of it had moved like the cradle. 0 for a stiff rig that only leans. Hanging cables do not count. */
  bent: number;
  /** False if the rig did not come to rest: it folds, tips over, or is too limp to judge. */
  stable: boolean;
}

const REST_MAX_TICKS = 90;
/** A rig whose worst joint has moved this far while settling is taken to be folding up. */
const REST_FOLDED = 14;

/**
 * Stands one rig alone on a flat floor, lets it settle and returns the load of every beam. For the
 * load colours of the build screen: cheap enough to call after every change (a stiff rig settles in
 * about twenty ticks; a soft or a folding one is cut off).
 */
export function restLoads(rig: Rig, gravity = GRAVITY): RestResult {
  const w = createWorld({ floorY: 0, gravity });
  w.calm = true;
  const r = addRig(w, { ...rig, x: 0, y: 0, alive: true, core: rig.core > 0 ? rig.core : 1 });
  let low = -Infinity;
  for (let j = 0; j < w.nj; j++) if (w.jy[j]! + w.jr[j]! > low) low = w.jy[j]! + w.jr[j]!;
  w.floorY = low;
  w.killY = low + 2000;
  const n = rig.beams.length;
  const load = new Float32Array(n);
  const last = new Float32Array(n);
  const b0 = w.rigB0[r]! + CRADLE_BEAMS;
  const x0 = w.jx.slice(0, w.nj);
  const y0 = w.jy.slice(0, w.nj);
  let moved = 0;
  let quiet = 0;
  for (let tick = 0; tick < REST_MAX_TICKS && quiet < 3 && moved < REST_FOLDED; tick++) {
    for (let i = 0; i < n; i++) last[i] = w.bRaw[b0 + i]!;
    step(w);
    let speed = 0;
    moved = 0;
    for (let j = 0; j < w.nj; j++) {
      const dx = w.jx[j]! - x0[j]!;
      const dy = w.jy[j]! - y0[j]!;
      if (dx * dx + dy * dy > moved) moved = dx * dx + dy * dy;
      const sx = w.jx[j]! - w.jpx[j]!;
      const sy = w.jy[j]! - w.jpy[j]!;
      if (sx * sx + sy * sy > speed) speed = sx * sx + sy * sy;
    }
    moved = Math.sqrt(moved);
    // Still: nothing moved more than a hundredth of a unit in this tick.
    quiet = tick >= 5 && speed < 0.0001 ? quiet + 1 : 0;
  }
  for (let i = 0; i < n; i++) load[i] = (last[i]! + w.bRaw[b0 + i]!) / 2;
  // Where every joint would be if the whole rig had only turned and shifted as its cradle did, against where it is.
  const ring = [[-2, -2], [2, -2], [-2, 2], [2, 2]].map(([x, y]) => jointOf(w, r, jointKey(x!, y!)));
  let ax = 0, ay = 0, bx = 0, by = 0, cos = 0, sin = 0, bent = 0;
  for (const k of ring) { ax += x0[k]! / 4; ay += y0[k]! / 4; bx += w.jx[k]! / 4; by += w.jy[k]! / 4; }
  for (const k of ring) {
    const px = x0[k]! - ax, py = y0[k]! - ay, qx = w.jx[k]! - bx, qy = w.jy[k]! - by;
    cos += px * qx + py * qy; sin += px * qy - py * qx;
  }
  const len = Math.sqrt(cos * cos + sin * sin) || 1;
  cos /= len; sin /= len;
  for (let i = 0; i < n; i++) {
    if (rig.beams[i]!.mat === 'cable') continue;
    for (const j of [w.bA[b0 + i]!, w.bB[b0 + i]!]) {
      const px = x0[j]! - ax, py = y0[j]! - ay, dx = bx + cos * px - sin * py - w.jx[j]!, dy = by + sin * px + cos * py - w.jy[j]!;
      bent = Math.max(bent, Math.sqrt(dx * dx + dy * dy));
    }
  }
  return { load, moved, bent, stable: quiet >= 3 };
}
