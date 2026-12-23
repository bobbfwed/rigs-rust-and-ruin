// Tuning numbers and the tables of materials, parts and shells. Data only: adding a row here is
// all it takes to add a material or a shell. Every number is a starting value, to be tuned in play.
//
// Units: lengths in world units, time in seconds unless a name says "ticks", mass in arbitrary
// "mass units". Strength is given as the mass a beam can carry under gravity, which is easy to
// picture; the physics multiplies it by GRAVITY to get a force.

import type { MaterialId, PartId } from './types';

/** Downward acceleration, units per second squared. */
export const GRAVITY = 360;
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
export const WHEEL_SPEED = 90;
/** Pull of one wheel, as the mass it could lift straight up. */
export const WHEEL_PULL = 120;
export const WHEEL_GRIP = 1.4;
/** The cradle's feet creep along even with no wheel left. */
export const CRADLE_SPEED = 36;
export const CRADLE_PULL = 60;
/** Speed a full-power hop gives a light rig, and how many ticks the jets burn. */
export const HOP_SPEED = 250;
export const HOP_TICKS = 8;
/** Rigs heavier than this hop lower: the jets have a fixed push. */
export const HOP_FULL_MASS = 320;
/** Extra push of one thruster part at full power, as speed given to a mass of 100. */
export const THRUSTER_PUSH = 260;

// --- the Core ---------------------------------------------------------------------------------
export const CORE_MASS = 30;
export const CORE_R = 12;
/** Damage points that destroy a Core. */
export const CORE_TOUGH = 100;
/** A sealed Core takes this share of the damage. */
export const SEAL_FACTOR = 0.25;
/** Half the side of the cradle, in grid points. */
export const CRADLE_HALF = 2;
/** Hops a Core has once it is out of its cradle. */
export const CORE_HOPS = 3;
export const CORE_HOP_SPEED = 210;
export const CORE_BOUNCE = 0.45;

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
  /** Longest beam, in units. */
  reach: number;
  /** Mass per unit of length. */
  mass: number;
  /** Mass it carries when pulled, and when squeezed. */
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
  /** Price per unit of length. */
  price: number;
}

/** Order matters: the index is what the physics stores per beam. `cradle` is not for sale. */
export const MATERIALS: readonly MaterialRow[] = [
  { id: 'timber', reach: 80, mass: 0.08, pull: 320, squeeze: 320, tough: 30, blast: 1.2, shield: 0.25, thick: 1.5, price: 0.4 },
  { id: 'steel', reach: 120, mass: 0.24, pull: 1500, squeeze: 1500, tough: 90, blast: 0.7, shield: 0.5, thick: 1.5, price: 1.2 },
  { id: 'stone', reach: 40, mass: 0.42, pull: 130, squeeze: 2600, tough: 70, blast: 2.5, shield: 0.6, thick: 2.5, price: 0.5 },
  { id: 'cable', reach: 250, mass: 0.012, pull: 520, squeeze: 0, tough: 15, blast: 0.4, shield: 0, thick: 0.35, price: 0.3 },
  { id: 'plate', reach: 40, mass: 0.3, pull: 260, squeeze: 260, tough: 220, blast: 0.5, shield: 0.75, thick: 2.5, price: 1.5 },
  { id: 'reactive', reach: 40, mass: 0.3, pull: 220, squeeze: 220, tough: 140, blast: 0.35, shield: 0.4, thick: 2.5, price: 2.5 },
  { id: 'cradle', reach: 40, mass: 0.2, pull: 2600, squeeze: 2600, tough: 160, blast: 0.6, shield: 0.5, thick: 1.5, price: 0 },
];
export const MAT_TIMBER = 0;
export const MAT_STEEL = 1;
export const MAT_STONE = 2;
export const MAT_CABLE = 3;
export const MAT_PLATE = 4;
export const MAT_REACTIVE = 5;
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
  /** For weapons: the shell it fires (a row of SHELLS). */
  shell?: string;
}

export const PARTS: readonly PartRow[] = [
  { id: 'wheel', mass: 6, tough: 60, price: 40, r: WHEEL_R },
  { id: 'thruster', mass: 8, tough: 40, price: 90, r: 5 },
  { id: 'cannon', mass: 20, tough: 80, price: 120, r: 6, shell: 'cannon' },
  { id: 'scatter', mass: 14, tough: 60, price: 90, r: 6, shell: 'pellet' },
  { id: 'mortar', mass: 26, tough: 80, price: 160, r: 6, shell: 'mortar' },
  { id: 'drill', mass: 28, tough: 70, price: 220, r: 6, shell: 'drill' },
  { id: 'railgun', mass: 40, tough: 90, price: 400, r: 7, shell: 'rail' },
  { id: 'cluster', mass: 30, tough: 70, price: 260, r: 6, shell: 'cluster' },
  { id: 'howitzer', mass: 55, tough: 100, price: 450, r: 8, shell: 'howitzer' },
  { id: 'emp', mass: 18, tough: 50, price: 200, r: 6, shell: 'emp' },
  { id: 'flak', mass: 16, tough: 50, price: 150, r: 6 },
  { id: 'dome', mass: 22, tough: 60, price: 250, r: 6 },
  { id: 'repair', mass: 18, tough: 40, price: 180, r: 6 },
];
export const PART_WHEEL = 0;
export const PART_THRUSTER = 1;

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
}

export const SHELLS: readonly ShellRow[] = [
  { id: 'cannon', speed: 900, mass: 1.6, drop: 1, drift: 1, life: 600, hit: 45, pierce: 0, blastR: 34, blastHit: 26, blastPush: 5200, carve: 'blast', carveR: 18, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 1 },
  { id: 'pellet', speed: 1000, mass: 0.25, drop: 1, drift: 0.5, life: 26, hit: 9, pierce: 0, blastR: 0, blastHit: 0, blastPush: 0, carve: 'blast', carveR: 5, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 1 },
  { id: 'mortar', speed: 640, mass: 3, drop: 1, drift: 1.2, life: 900, hit: 30, pierce: 0, blastR: 60, blastHit: 38, blastPush: 9000, carve: 'scoop', carveR: 44, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 0.8 },
  { id: 'drill', speed: 760, mass: 2.6, drop: 1, drift: 0.8, life: 900, hit: 40, pierce: 2, blastR: 46, blastHit: 44, blastPush: 7000, carve: 'bore', carveR: 7, carveLen: 70, chamberR: 26, split: 0, child: '', emp: false, recoil: 1 },
  { id: 'cluster', speed: 820, mass: 3, drop: 1, drift: 1, life: 900, hit: 30, pierce: 0, blastR: 30, blastHit: 20, blastPush: 3000, carve: 'blast', carveR: 14, carveLen: 0, chamberR: 0, split: 6, child: 'bomblet', emp: false, recoil: 1 },
  { id: 'bomblet', speed: 0, mass: 0.4, drop: 1, drift: 1.4, life: 600, hit: 12, pierce: 0, blastR: 24, blastHit: 16, blastPush: 2200, carve: 'blast', carveR: 11, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 0 },
  { id: 'emp', speed: 820, mass: 1.2, drop: 1, drift: 1, life: 900, hit: 4, pierce: 0, blastR: 90, blastHit: 0, blastPush: 0, carve: 'none', carveR: 0, carveLen: 0, chamberR: 0, split: 0, child: '', emp: true, recoil: 1 },
  { id: 'rail', speed: 3000, mass: 1.5, drop: 0.04, drift: 0.05, life: 150, hit: 80, pierce: 4, blastR: 0, blastHit: 0, blastPush: 0, carve: 'slot', carveR: 4, carveLen: 420, chamberR: 0, split: 0, child: '', emp: false, recoil: 2.4 },
  { id: 'howitzer', speed: 1300, mass: 6, drop: 1, drift: 1.6, life: 1200, hit: 70, pierce: 0, blastR: 110, blastHit: 60, blastPush: 20000, carve: 'blast', carveR: 58, carveLen: 0, chamberR: 0, split: 0, child: '', emp: false, recoil: 1 },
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
