// Tuning numbers and the tables of materials, parts and shells. Data only: adding a row here is
// all it takes to add a material or a shell. Every number is a starting value, to be tuned in play.
//
// Units: lengths in world units, time in seconds unless a name says "ticks", mass in arbitrary
// "mass units". Strength is given as the mass a beam can carry under gravity, which is easy to
// picture; the physics multiplies it by GRAVITY to get a force.

import type { GearId, GravityId, MaterialId, PartId } from './types';

/**
 * Downward acceleration, units per second squared, and the unit of force: beams, engines and thrusters are as strong as this says in every
 * match. What pulls things down in a match with another gravity is `World.gravity` (see `GRAVITIES`).
 */
export const GRAVITY = 360;

export interface GravityRow {
  id: GravityId;
  name: string;
  /** For the lobby: what it does to a match, in one sentence. */
  note: string;
  /** What pulls, as shares of the normal gravity. */
  shares: readonly number[];
  /** Which share a round has: the next one every round, the last one from then on; or one drawn from the seed of the match, never the same twice running. */
  by: 'round' | 'draw';
}
/** The gravities a host can choose from. */
export const GRAVITIES: readonly GravityRow[] = [
  { id: 'normal', name: 'Normal', note: 'Things fall as they always do', shares: [1], by: 'round' },
  { id: 'low', name: 'Low', note: 'Half the pull: long hops, slow falls, shells that carry far, and few thrusters are enough to fly', shares: [0.5], by: 'round' },
  { id: 'heavy', name: 'Heavy', note: 'Half as much again: weak rigs fold under their own weight, hops are short, shells drop early', shares: [1.5], by: 'round' },
  { id: 'fickle', name: 'Fickle', note: 'Another pull every round, from half to half as much again. You see the coming one and the next while you build', shares: [0.5, 0.75, 1, 1.25, 1.5], by: 'draw' },
  { id: 'fading', name: 'Fading', note: 'Heavy at the start and less every round, until everything nearly floats', shares: [1.3, 1.2, 1.1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4], by: 'round' },
];
/** Small steps per tick. More steps make structures stiffer and cost more. */
export const SUBSTEPS = 16;
/** Nothing moves faster than this (units per second); keeps fast debris from passing through ground. */
export const MAX_SPEED = 1800;

// --- joints and contact ---------------------------------------------------------------------
/** Collision radius of a plain joint. */
export const JOINT_R = 2.5;
/** Mass of the bolt at every joint, so no joint is weightless. */
export const JOINT_MASS = 1;
/** Half the thickness of a beam when something else runs into it. */
export const BEAM_HALF = 1.5;
/** Longer beams get extra contact points about this far apart. */
export const SAMPLE_SPACING = 14;
export const FRICTION_GROUND = 0.7;
export const FRICTION_RIGS = 0.4;
/** How much of the speed into the ground comes back out. */
export const BOUNCE = 0.05;
/** While braced, ground friction is multiplied by this and pushes are multiplied by BRACE_PUSH. */
export const BRACE_GRIP = 3;
export const BRACE_PUSH = 0.35;

// --- wheels, the cradle's own drive, hopping -----------------------------------------------
export const WHEEL_R = 8;
export const WHEEL_SPEED = 140;
/** Pull of one wheel, as the mass it could lift straight up. */
export const WHEEL_PULL = 160;
export const WHEEL_GRIP = 1.4;
/** The cradle's feet creep along even with no wheel left. */
export const CRADLE_SPEED = 36;
export const CRADLE_PULL = 60;
/** Speed a full-power hop gives a rig of HOP_FULL_MASS, and how many ticks the jets burn. */
export const HOP_SPEED = 250;
export const HOP_TICKS = 8;
/** Rigs heavier than this hop lower: the jets have a fixed push. */
export const HOP_FULL_MASS = 900;
/** A full spin of a full hop turns a rig of up to HOP_SPIN_MASS this fast, in radians per second: about one turn in a hop. Heavier ones turn less. */
export const HOP_SPIN = 5.4;
export const HOP_SPIN_MASS = 300;
/** Strength of the gyro on the ground: how many times the weight of the rig, at a lever as long as its own size, whatever its size is. */
export const TILT_STRENGTH = 2.6;
/** How fast it turns a rig there at most (radians per second). */
export const TILT_RATE = 1.57;
/** In the air it always turns with the same force, so a large rig comes round slowly: mass times units squared times radians per second squared. And the fastest turn there. */
export const GYRO_AIR = 3e6;
export const GYRO_AIR_RATE = 2.4;
/** It stops a turn that it has begun itself so many times as hard as it begins one: whoever lets go does not swing on. A turn that comes from elsewhere (lopsided thrusters, a blast) it only has its plain force against. */
export const GYRO_BRAKE = 5;
/** The side jets: strength counted as that of the gyro on the ground, the fastest turn, and the fastest that the far ends of a rig may move there and in the air, so that a big one stays whole and looks its weight. */
export const JETS_STRENGTH = 4;
export const JETS_RATE = 5;
export const JETS_TIP = 240;
export const JETS_TIP_AIR = 140;
/**
 * A rig that is more than this off the angle it is balanced at, in degrees, counts as falling over (for the sign on the button). In the
 * air balancing has so many times the force of the plain gyro (a large rig would not come round in a fall), and with less fuel than this, a full
 * hop, it leaves the side jets alone.
 */
export const AUTO_LEAN = 55;
export const AUTO_AIR = 6;
export const AUTO_FUEL = 100;
/** Extra push of one thruster part at full power, as speed given to a mass of 100. */
export const THRUSTER_PUSH = 260;

// --- the Core ---------------------------------------------------------------------------------
export const CORE_MASS = 30;
export const CORE_R = 12;
/** Damage points that destroy a Core. */
export const CORE_TOUGH = 26;
/** What is left of the damage of a shell or its blast when it gets to a Core: a Core is a hard nut, and small guns need many hits. The second: in a live battle (see LIVE_HARM), instead. */
export const CORE_SHELLS = 0.6;
export const CORE_SHELLS_LIVE = 0.06;
/** The same of the knock when it is rammed. */
export const CORE_KNOCKS = 0.3;
/** Whatever hits it, no single hit takes more of a whole Core than this. */
export const CORE_HIT_MOST = 0.24;
/**
 * The more a Core has lost in this battle, the less the next damage of shells, blasts and knocks takes: with a share L of a whole Core
 * lost, a / (a + L) of what it takes from one that has lost nothing yet, a being this number. So the first hits hurt, with a quarter lost they do
 * a third as much, and never nothing. The same in every round, live and planned, and for any number of players. (The ruin, the water and a
 * fall take what they take.)
 */
export const CORE_HARDENS = 0.14;
/** Half the side of the cradle, in grid points. */
export const CRADLE_HALF = 2;
/**
 * A Core out of its cradle has to be able to get away from anything. How fast a full jump throws it (211 units high, 422 far at 45 degrees on
 * the flat), and how fast Eject does. There is no waiting between jumps: it only needs something to push off from.
 */
export const CORE_JUMP_SPEED = 390;
export const CORE_EJECT_SPEED = 430;
/** A jump asked for in the air is kept for so many ticks: long enough for a press just before landing, and short enough to be over soon after a held button is let go (it asks again and again: JUMP_AGAIN_MS in pilot.ts). */
export const CORE_JUMP_WAIT = 18;
/** For so many ticks after a jump, touching the ground is still leaving it and no footing for the next one. */
export const CORE_LEAVES = 4;
/** How fast a steered Core rolls on the flat (wheels: 140 to 160), how hard it gets up to that (share per second), and how well it grips. */
export const CORE_ROLL_SPEED = 220;
export const CORE_ROLL_PUSH = 8;
export const CORE_ROLL_GRIP = 2;
/** What steering does in the air, in units per second squared, up to the speed of rolling: less than gravity, so no wall carries it. */
export const CORE_AIR_PUSH = 260;
/** It lands and is there, instead of bouncing about where it cannot push off. */
export const CORE_BOUNCE = 0.2;

// --- load and breaking ------------------------------------------------------------------------
/** Share of its strength a beam loses when fully worn. */
export const WEAR_WEAKENS = 0.6;
/** Wear added per tick for each whole strength of overload. */
export const CRACK_RATE = 0.04;
/** Overload counted per tick is capped, so one hard knock cracks a beam but does not vaporise it. */
export const CRACK_CAP = 3;
/**
 * Overload (in strengths, summed over ticks) that a beam takes before it starts to crack, and how
 * much of that it gets back per tick while it is not overloaded.
 */
export const SHOCK_FREE = 5;
export const SHOCK_RECOVER = 0.1;
/** Stretch of a beam at its breaking load, as a share of its length. */
export const STRAIN_AT_BREAK = 0.008;

// --- knocks between rigs ---------------------------------------------------------------------
/** Slower meetings than this do no damage. */
export const IMPACT_SPEED = 70;
/** Damage points per unit of impulse. */
export const IMPACT_DAMAGE = 0.006;

// --- sleeping ---------------------------------------------------------------------------------
export const SLEEP_SPEED = 0.2;
export const SLEEP_TICKS = 45;

export interface MaterialRow {
  id: MaterialId | 'cradle';
  /** Up to this length, in units, a beam has its full strength and its plain price. The computer players build no longer ones. */
  sound: number;
  /** Longest beam, in units. */
  reach: number;
  /** Beyond `sound` the price of a unit doubles with every so many units more. */
  dearer: number;
  /** Mass per unit of length. */
  mass: number;
  /** Mass it carries when pulled, and when squeezed, up to its sound length. */
  pull: number;
  squeeze: number;
  /** Damage points to destroy it. */
  tough: number;
  /** Explosion damage is multiplied by this. */
  blast: number;
  /** Share of an explosion that a beam of this material in the way keeps from what is behind it. */
  shield: number;
  /** Half thickness seen by a shell: thin things are hard to hit. */
  thick: number;
  /** Price per unit of length, up to the sound length. */
  price: number;
}

/** Order matters: the index is what the physics stores per beam. `cradle` is not for sale. */
export const MATERIALS: readonly MaterialRow[] = [
  { id: 'timber', sound: 80, reach: 240, dearer: 62, mass: 0.08, pull: 420, squeeze: 420, tough: 30, blast: 1.2, shield: 0.05, thick: 1.5, price: 0.3 },
  { id: 'steel', sound: 120, reach: 360, dearer: 93, mass: 0.24, pull: 1500, squeeze: 1500, tough: 90, blast: 0.7, shield: 0.12, thick: 1.5, price: 0.8 },
  { id: 'stone', sound: 40, reach: 120, dearer: 31, mass: 0.42, pull: 200, squeeze: 2600, tough: 70, blast: 2.5, shield: 0.28, thick: 2.5, price: 0.4 },
  { id: 'cable', sound: 250, reach: 600, dearer: 135, mass: 0.012, pull: 520, squeeze: 0, tough: 15, blast: 0.4, shield: 0, thick: 0.35, price: 0.2 },
  { id: 'plate', sound: 40, reach: 120, dearer: 31, mass: 0.3, pull: 450, squeeze: 450, tough: 220, blast: 0.5, shield: 0.32, thick: 2.5, price: 1.1 },
  { id: 'reactive', sound: 40, reach: 120, dearer: 31, mass: 0.3, pull: 360, squeeze: 360, tough: 140, blast: 0.35, shield: 0.3, thick: 2.5, price: 2 },
  { id: 'cradle', sound: 40, reach: 40, dearer: 31, mass: 0.2, pull: 2600, squeeze: 2600, tough: 160, blast: 0.6, shield: 0, thick: 1.5, price: 0 },
];
/** Share of its strength when pulled that a beam of three times its sound length has lost. */
export const LONG_PULL_LOSS = 0.25;
/** What is left of a beam's strength when it is squeezed: a long one buckles, by the square of its length. What only holds when pulled cannot buckle. */
export function squeezeLeft(row: MaterialRow, len: number): number {
  return len <= row.sound || row.squeeze === 0 ? 1 : (row.sound * row.sound) / (len * len);
}
/** The same for pulling: only a little less. A cable loses nothing. */
export function pullLeft(row: MaterialRow, len: number): number {
  return len <= row.sound || row.squeeze === 0 ? 1 : 1 - (LONG_PULL_LOSS * (len / row.sound - 1)) / 2;
}
/** 2 to the power of 1/2, 1/4, 1/8 ...: square roots are the same in every browser, powers are not. */
const ROOTS: readonly number[] = ((): number[] => { const out: number[] = []; for (let r = 2, i = 0; i < 12; i++) { r = Math.sqrt(r); out.push(r); } return out; })();
/** How many times the plain price a unit of a beam this long costs: 1 up to the sound length, then it grows exponentially. */
export function dearness(row: MaterialRow, len: number): number {
  let n = Math.max(0, len - row.sound) / row.dearer;
  let out = 1;
  for (; n >= 1; n--) out *= 2;
  for (const r of ROOTS) {
    n *= 2;
    if (n >= 1) { out *= r; n--; }
  }
  return out;
}
export const MAT_TIMBER = 0;
export const MAT_STEEL = 1;
export const MAT_STONE = 2;
export const MAT_CABLE = 3;
export const MAT_PLATE = 4;
export const MAT_REACTIVE = 5;
/** Reactive plate worn this much or more has no charge left to swallow an explosion, until it is mended. */
export const REACTIVE_SPENT = 0.5;
export const MAT_CRADLE = 6;

export function materialIndex(id: MaterialId | 'cradle'): number {
  for (let i = 0; i < MATERIALS.length; i++) if (MATERIALS[i]!.id === id) return i;
  return 0;
}

export interface PartRow {
  id: PartId;
  mass: number;
  tough: number;
  price: number;
  /** Radius a shell has to hit. */
  r: number;
  /** First round in which it is for sale. */
  from: number;
  /** For weapons: how far it turns to each side of its facing, in degrees, and ticks between two shots. */
  arc: number;
  reload: number;
  /** For weapons: the shell it fires (a row of SHELLS). */
  shell?: string;
  /** For what rolls: units per second, pull as the mass it could lift straight up, and grip. */
  rolls?: { speed: number; pull: number; grip: number };
}

export const PARTS: readonly PartRow[] = [
  { id: 'wheel', mass: 6, tough: 60, price: 40, r: WHEEL_R, from: 1, arc: 0, reload: 0, rolls: { speed: WHEEL_SPEED, pull: WHEEL_PULL, grip: WHEEL_GRIP } },
  { id: 'thruster', mass: 8, tough: 40, price: 90, r: 5, from: 1, arc: 0, reload: 0 },
  { id: 'cannon', mass: 20, tough: 80, price: 120, r: 6, from: 1, arc: 60, reload: 240, shell: 'cannon' },
  { id: 'scatter', mass: 14, tough: 60, price: 80, r: 6, from: 1, arc: 75, reload: 150, shell: 'pellet' },
  { id: 'mortar', mass: 26, tough: 80, price: 160, r: 6, from: 2, arc: 45, reload: 270, shell: 'mortar' },
  { id: 'drill', mass: 28, tough: 70, price: 190, r: 6, from: 3, arc: 50, reload: 330, shell: 'drill' },
  { id: 'railgun', mass: 40, tough: 90, price: 300, r: 7, from: 4, arc: 25, reload: 420, shell: 'rail' },
  { id: 'cluster', mass: 30, tough: 70, price: 210, r: 6, from: 3, arc: 50, reload: 330, shell: 'cluster' },
  { id: 'howitzer', mass: 55, tough: 100, price: 340, r: 8, from: 5, arc: 25, reload: 480, shell: 'howitzer' },
  { id: 'emp', mass: 18, tough: 50, price: 200, r: 6, from: 3, arc: 60, reload: 480, shell: 'emp' },
  { id: 'flak', mass: 16, tough: 50, price: 150, r: 6, from: 2, arc: 0, reload: 0 },
  { id: 'dome', mass: 22, tough: 60, price: 250, r: 6, from: 3, arc: 0, reload: 0 },
  { id: 'repair', mass: 18, tough: 40, price: 180, r: 6, from: 2, arc: 0, reload: 0 },
  // What rolls. A small wheel runs through the holes of cannons, scattergun and bomblets. The bigger ones are for the rest, and each
  // has its price besides the money (measured with `node tools/holes.mjs --steps`: steepest climb of the first rig on them):
  // - big: 58 degrees instead of 46, and out of a howitzer crater. Stands taller, so it tips sooner; easier to hit.
  // - giant: 64 degrees, and mostly out of two craters in one. A target of 44 across, twice as heavy as the big one, late and dear.
  // - track: 62 degrees, up to 72 with a good tread, and nothing gets caught between two that share a beam. Two thirds of the speed.
  { id: 'bigwheel', mass: 14, tough: 90, price: 90, r: 14, from: 1, arc: 0, reload: 0, rolls: { speed: 150, pull: 340, grip: 1.6 } },
  { id: 'giantwheel', mass: 32, tough: 150, price: 190, r: 22, from: 3, arc: 0, reload: 0, rolls: { speed: 160, pull: 650, grip: 1.8 } },
  { id: 'track', mass: 14, tough: 110, price: 110, r: 11, from: 2, arc: 0, reload: 0, rolls: { speed: 95, pull: 340, grip: 2.4 } },
  // Fuel. It goes up when it is destroyed, the harder the fuller it is.
  { id: 'tank', mass: 12, tough: 45, price: 70, r: 7, from: 1, arc: 0, reload: 0 },
];
export const isWheel = (id: PartId): boolean => PARTS.some((p) => p.id === id && p.rolls !== undefined);

/**
 * Devices that set a rig level (`GearId`). `fuel` a second while it really pushes, `reload` in ticks from one go to the next (0: it
 * works for as long as it is held), `mass` on the Core.
 */
export interface GearRow { id: GearId; price: number; mass: number; fuel: number; reload: number }
// Reasons: the gyro is free and strong on the ground, but slow, and in the air it hardly turns a large rig. The jets turn even the
// largest at once, on the ground and in the air, for a little fuel. Legs are free and get a rig out of a hole that its wheels do
// not leave, but only from the ground, seldom, and they weigh. In the air every cradle has a gyro of its own, whatever is chosen.
export const GEARS: readonly GearRow[] = [
  { id: 'gyro', price: 0, mass: 0, fuel: 0, reload: 0 },
  { id: 'jets', price: 120, mass: 6, fuel: 4, reload: 0 },
  { id: 'legs', price: 160, mass: 30, fuel: 0, reload: 300 },
];
export const GEAR_GYRO = 0;
export const GEAR_JETS = 1;
export const GEAR_LEGS = 2;
/** How long gyro and jets hold the rig level for one order of a plan, and how long a go of the legs takes, in ticks. */
export const GYRO_TICKS = 150;
export const LEGS_TICKS = 90;
/** Steps of the engine and the tread, and what the first, second and third cost. */
export const TUNE_MOST = 3;
export const TUNE_PRICES: readonly number[] = [120, 200, 300];
/** What one step of the engine adds to speed and pull, and one of the tread to grip (and pull), as shares of a wheel without any. */
export const ENGINE_SPEED = 0.15;
export const ENGINE_PULL = 0.25;
export const TREAD_GRIP = 0.25;
/** ... and to pull: small wheels do not slip on a steep slope, they stall there, so grip alone would do nothing for them. */
export const TREAD_PULL = 0.2;
export function gearIndex(id: GearId | undefined): number {
  for (let i = 0; i < GEARS.length; i++) if (GEARS[i]!.id === id) return i;
  return 0;
}
export const PART_WHEEL = 0;
export const PART_THRUSTER = 1;
export const PART_TRACK = 15;
export const PART_TANK = 16;

export function partIndex(id: PartId): number {
  for (let i = 0; i < PARTS.length; i++) if (PARTS[i]!.id === id) return i;
  return 0;
}

/** Shapes of a hole, in the order the terrain code numbers them. */
export const CARVE_SHAPES = ['blast', 'bore', 'scoop', 'slot'] as const;

export interface ShellRow {
  id: string;
  /** Speed at power 100, units per second. */
  speed: number;
  mass: number;
  /** Share of gravity and of the wind it feels. */
  drop: number;
  drift: number;
  /** Ticks before it fizzles out. */
  life: number;
  /** Damage points to the beam, part or Core it strikes. */
  hit: number;
  /** Beams it can go on through after the first. */
  pierce: number;
  /** Explosion: radius, damage at the centre, push at the centre (0 radius: none). */
  blastR: number;
  blastHit: number;
  blastPush: number;
  /** The hole it leaves in the ground: shape, radius, and length for `bore` and `slot`. */
  carve: (typeof CARVE_SHAPES)[number] | 'none';
  carveR: number;
  carveLen: number;
  /** For `bore`: radius of the round chamber blown at the far end. */
  chamberR: number;
  /** Splits into this many shells of kind `child` when its fuse runs out. */
  split: number;
  child: string;
  emp: boolean;
  /** Share of its momentum that kicks the gun back. */
  recoil: number;
  /** Only this share of its damage counts against a Core (missing: all of it). */
  core?: number;
}

export const SHELLS: readonly ShellRow[] = [
  { id: 'cannon', speed: 840, mass: 1.6, drop: 1, drift: 1, life: 600, hit: 30, pierce: 1, blastR: 72, blastHit: 23, blastPush: 5200, carve: 'blast', carveR: 18, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 1 },
  // (Seven at a time: in a Core each does half, or one volley from close by would be the end of it.)
  { id: 'pellet', speed: 1000, mass: 0.25, drop: 1, drift: 0.5, life: 46, hit: 19, pierce: 1, blastR: 0, blastHit: 0, blastPush: 0, carve: 'blast', carveR: 5, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 1, core: 0.5 },
  { id: 'mortar', speed: 800, mass: 3, drop: 1, drift: 1.2, life: 900, hit: 24, pierce: 1, blastR: 105, blastHit: 60, blastPush: 9000, carve: 'scoop', carveR: 44, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 0.8 },
  { id: 'drill', speed: 760, mass: 2.6, drop: 1, drift: 0.8, life: 900, hit: 32, pierce: 3, blastR: 90, blastHit: 58, blastPush: 7000, carve: 'bore', carveR: 7, carveLen: 70, chamberR: 26, split: 0, child: '', emp: false, recoil: 1 },
  { id: 'cluster', speed: 820, mass: 3, drop: 1, drift: 1, life: 900, hit: 26, pierce: 1, blastR: 45, blastHit: 20, blastPush: 3000, carve: 'blast', carveR: 14, carveLen: 0, chamberR: 0, split: 6, child: 'bomblet', emp: false, recoil: 1 },
  { id: 'bomblet', speed: 0, mass: 0.4, drop: 1, drift: 1.4, life: 600, hit: 12, pierce: 0, blastR: 54, blastHit: 31, blastPush: 2200, carve: 'blast', carveR: 11, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 0 },
  { id: 'emp', speed: 820, mass: 1.2, drop: 1, drift: 1, life: 900, hit: 4, pierce: 0, blastR: 90, blastHit: 0, blastPush: 0, carve: 'none', carveR: 0, carveLen: 0, chamberR: 0, split: 0, child: '', emp: true, recoil: 1 },
  { id: 'rail', speed: 3000, mass: 1.5, drop: 0.04, drift: 0.05, life: 150, hit: 120, pierce: 6, blastR: 0, blastHit: 0, blastPush: 0, carve: 'slot', carveR: 4, carveLen: 420, chamberR: 0, split: 0, child: '', emp: false, recoil: 2.4 },
  { id: 'howitzer', speed: 1300, mass: 6, drop: 1, drift: 1.6, life: 1200, hit: 50, pierce: 2, blastR: 140, blastHit: 95, blastPush: 20000, carve: 'blast', carveR: 58, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 1 },
  // Not for sale: the beam of an overcharged Core.
  { id: 'surge', speed: 3000, mass: 0.6, drop: 0, drift: 0, life: 24, hit: 110, pierce: 6, blastR: 0, blastHit: 0, blastPush: 0, carve: 'slot', carveR: 8, carveLen: 180, chamberR: 0, split: 0, child: '', emp: false, recoil: 0 },
];

export function shellIndex(id: string): number {
  for (let i = 0; i < SHELLS.length; i++) if (SHELLS[i]!.id === id) return i;
  return 0;
}

// --- ground -----------------------------------------------------------------------------------
export const AIR = 0;
export const DIRT = 1;
export const ROCK = 2;
export const GIRDER = 3;
export const ANCHOR = 4;
/** How much of a hole's radius each kind of ground gives way to. Anchors never do. */
export const GROUND_GIVES: readonly number[] = [1, 1, 0.66, 0.45, 0];
/** A piece of ground cut loose with fewer cells than this crumbles and falls; bigger ones are taken as held. */
export const LOOSE_LIMIT = 30000;
/** Falling stones made from one crumbled piece of ground, at most. */
export const RUBBLE_MAX = 10;
/** Mass of the ground in one cell, for the stones that fall from a crumbled piece. */
export const GROUND_MASS = 0.05;

// ==============================================================================================
// The rules of a match. Money in whole credits, time in ticks (60 per second).

// --- a round ----------------------------------------------------------------------------------
/** Orders lie within this time. */
export const COMBAT_TICKS = 1200;
/** The battle of a live round, in which everybody steers by hand. See `combatTicks`. */
export const LIVE_TICKS = 2400;
/** What is left of all damage in such a battle: it is longer, and whoever sees where a shot lands corrects the next one. (To Cores: CORE_SHELLS_LIVE.) */
export const LIVE_HARM = 0.6;
/** Afterwards the battle runs on until everything has landed, but not longer than this. */
export const CALM_TICKS = 240;
/** Once at most one Core is left the battle ends after this time. */
export const VICTORY_TICKS = 120;
/** From this round on every map closes in, whatever it did before; after the last one there is a tie-break. */
export const SUDDEN_ROUND = 12;
export const LAST_ROUND = 17;
/** From this round on everybody sees everybody. */
export const SEE_ALL_ROUND = 10;
/** Whoever falls off the map up to this round is hauled back up, for this share of a whole Core. */
export const HAUL_ROUNDS = 2;
export const HAUL_COST = 0.25;
/** Strongest wind: this much, more every round, at most. */
export const WIND_START = 12;
export const WIND_STEP = 9;
export const WIND_MAX = 110;

// --- sight and salvage ------------------------------------------------------------------------
/** How far a rig sees others from its Core, and how much further per unit that its top stands above it. */
export const SIGHT = 1000;
export const SIGHT_HEIGHT = 2;
/** For this many ticks a rig that has fired, hopped or been hit is seen from so many times as far. */
export const GLOW_TICKS = 90;
export const GLOW_SIGHT = 2.5;
/** Whoever is farther away only hears it, and from which side: near up to the first distance, far up to the second, then very far. */
export const HEARD_NEAR = 3600;
export const HEARD_FAR = 6000;
/** Crates on the map: this many, and one more per player. What one is worth, and how near a Core has to come. */
export const CRATES = 2;
export const CRATE_WORTH = 120;
export const CRATE_REACH = 70;

// --- the winch: nobody is stuck for good --------------------------------------------------------
/** A rig that drove for at least this many ticks and got no further than WINCH_STUCK is winched on (`winch` in match.ts). */
export const WINCH_TICKS = 120;
export const WINCH_STUCK = 80;
/** How far the winch carries it at most the way it drove, and how far up. */
export const WINCH_FAR = 420;
export const WINCH_UP = 300;

// --- building ---------------------------------------------------------------------------------
/** How far a rig may reach from its Core, in grid points: to each side, up, and down. */
export const REACH_SIDE = 30;
export const REACH_UP = 40;
export const REACH_DOWN = 26;
/** A joint can be made in a beam at a grid point up to this many grid steps beside it: it is then bent by that much. Half a step: so every step along a beam has a point. */
export const SPLIT_OFF = 0.5;
/** Beams a rig may have: this many in round 1, more every round, at most. */
export const BEAMS_START = 80;
export const BEAMS_STEP = 20;
export const BEAMS_MAX = 200;
export const PARTS_MAX = 24;
/** Share of its worth that an older beam or part brings when it is taken off. New ones: all of it. */
export const REFUND = 0.5;
/** Mending costs this share of the price of what was worn away. */
export const MEND_SHARE = 0.6;
/** Mending the Core: once per round, up to this many of its 100 points, at this price each. */
export const CORE_MEND_MAX = 5;
export const CORE_MEND_PRICE = 12;

// --- money ------------------------------------------------------------------------------------
/** What a round pays can be multiplied by one of these (`MatchState.payout`): income, pay for damage and crates, and with the income all that is a share of it. */
export const PAYOUTS: readonly number[] = [0.5, 1, 1.5, 2, 3];
export const START_CREDITS = 600;
/** Income after round 1, and how much it grows with every further round. */
export const INCOME_START = 300;
export const INCOME_STEP = 80;
/** Credits per point of damage done to others, up to this share of the income. */
export const DAMAGE_PAY = 0.4;
export const DAMAGE_PAY_MAX = 0.4;
/** Share of the worth of lost beams and parts that comes back as scrap. */
export const SALVAGE = 0.2;
/** Extra for a rig worth almost nothing beside the others, and the most the heaviest gives up: shares of the income. */
export const UNDERDOG = 0.35;
export const UPKEEP = 0.25;
/** Unspent money carried over: at most this many rounds' income. */
export const CARRY_ROUNDS = 2;
/** Through this round the extra money of a poor start does not count toward that limit. */
export const EXTRA_ROUNDS = 3;

// --- orders -----------------------------------------------------------------------------------
export const ORDERS_MAX = 200;
export const BUILD_OPS_MAX = 600;
/** Ticks between two hops. */
export const HOP_RELOAD = 120;
/** A hop or jump by hand that cannot start yet (in the air, or too soon after the last) is kept for this long. */
export const LEAP_WAIT = 30;
/** Jump fuel that every rig can hold, enough for two useful hops. Nothing is carried over to the next battle. */
export const FUEL_TANK = 160;
/** Fuel comes back by itself, so many units a second, once neither hop nor thruster has used any for FUEL_REST ticks; never above what the rig can hold. */
export const FUEL_REGEN = 8;
export const FUEL_REST = 60;
/** What one fuel tank adds to what a rig can hold; every battle starts full. */
export const FUEL_PER_TANK = 120;
/** The mass one thruster can just hold in the air, and what it burns a second. */
export const THRUST_MASS = 240;
export const THRUST_FUEL = 18;
/** A rig flies if its thrusters lift at least so many times its mass. Below that it hops, as one without thrusters does. */
export const FLY_LEAST = 1.15;
/** Whoever has run dry needs this much again before thrusters and side jets light, or they would only cough. */
export const FUEL_RELIGHT = 10;
/** Share of full thrust that a thruster gains, and loses, per tick. */
export const THRUST_UP = 0.1;
export const THRUST_DOWN = 0.2;
/** Whoever touches down with thrusters that burn, or did so many ticks ago at most, and leans no further than this (degrees), is helped upright: a fairly good landing does not tip over. */
export const LANDING_TICKS = 30;
export const LANDING_LEAN = 32;
/** Thrust fades out as a rig comes near the top of the map: full this far below it, none at this. */
export const CEILING_FROM = 260;
export const CEILING_TO = 60;
/** Stops of one planned route. */
export const STOPS_MAX = 8;
/** A hop costs its power, but at least this much. */
export const FUEL_HOP_MIN = 20;
export const FUSE_MAX = 600;
/** Shortest bar on the timeline, for driving, bracing and guarding. */
export const BAR_MIN = 6;

// --- fuel tanks that go up ---------------------------------------------------------------------
/** The blast of an empty tank and of a full one: radius, damage at the centre, push there, and the hole in the ground. */
export const TANK_BLAST = { empty: { r: 30, hit: 6, push: 600, carve: 0 }, full: { r: 76, hit: 44, push: 4200, carve: 9 } } as const;
/** Other tanks catch fire: they take so many times the damage. */
export const TANK_CATCHES = 2;
/** All tanks together never take more of one Core in a battle than this share of a whole one. */
export const TANK_CORE_MOST = 0.3;
/** So many go up in one tick at most; the rest of a row follow in the next ones. */
export const TANKS_PER_TICK = 4;

// --- defences and the Core's own beam ---------------------------------------------------------
/** Longest time a dome or a flak gun can be on in one battle. */
export const DOME_TICKS = 480;
export const FLAK_TICKS = 720;
export const DOME_R = 95;
/** The dome covers this many degrees to each side of its facing. */
export const DOME_HALF = 65;
/** Damage points a dome swallows before it goes out for the rest of the battle. */
export const DOME_SOAK = 220;
export const FLAK_RANGE = 260;
export const FLAK_SHOTS = 6;
/** Ticks between two shots of a flak gun. */
export const FLAK_RELOAD = 24;
/** A repair bay takes this much wear off everything within its reach between two rounds. */
export const REPAIR_R = 120;
export const REPAIR_WEAR = 0.35;
/** How long an EMP shell switches weapons and defences off. */
export const EMP_TICKS = 360;
/** What an overcharge costs, in points of the Core. */
export const SURGE_COST = 4;

// --- ruin: what happens outside the safe area -------------------------------------------------
/** Damage points per second in round 1, and how much more in every round after it. */
export const RUIN_BEAM = 2;
export const RUIN_BEAM_STEP = 0.6;
export const RUIN_CORE = 0.3;
export const RUIN_CORE_STEP = 0.13;
/** Deeper under water than this, the Core drowns this many times as fast. */
export const DROWN_DEPTH = 70;
export const DROWN_FACTOR = 3;
/** Crumbling ground breaks off in pieces, one every so many ticks. */
export const CRUMBLE_TICKS = 60;
