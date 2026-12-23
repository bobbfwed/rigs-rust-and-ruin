// Ready-made rigs for the tests, the benchmark and the sandbox page. Not part of the game's rules.

import { MATERIALS } from './constants';
import { cosDeg, makeRng, rngFloat, rngRange, sinDeg } from './fixed';
import type { Rng } from './fixed';
import { F_DEAD, addLeg, addRig, makeTrack, rigMass } from './physics';
import type { World } from './physics';
import { surfaceBelow } from './terrain';
import { GRID, jointKey, jointX, jointY } from './types';
import type { JointKey, MaterialId, PartId, Rig } from './types';

/** Collects beams and parts by grid point and keeps the rules of `Rig` (a < b, one beam per pair). */
export class RigDraft {
  readonly rig: Rig;
  private seen = new Set<number>();

  constructor(seat: number, x: number, y: number) {
    this.rig = { seat, alive: true, x, y, core: 1, sealed: false, credits: 0, beams: [], parts: [], outRound: 0, damageDealt: 0 };
  }

  beam(ax: number, ay: number, bx: number, by: number, mat: MaterialId = 'timber', wear = 0): this {
    let a = jointKey(ax, ay);
    let b = jointKey(bx, by);
    if (a === b) return this;
    if (a > b) [a, b] = [b, a];
    const id = a * 65536 + b;
    if (this.seen.has(id)) return this;
    this.seen.add(id);
    this.rig.beams.push({ a, b, mat, wear });
    return this;
  }

  part(x: number, y: number, kind: PartId, facing = 0): this {
    this.rig.parts.push({ at: jointKey(x, y), kind, facing, wear: 0 });
    return this;
  }
}

/** The small rig everybody could start with: cradle, two wheels, a cannon on a tripod. */
export function starterRig(seat: number, x: number, y: number): Rig {
  const d = new RigDraft(seat, x, y);
  d.beam(-2, 2, -4, 3, 'steel').beam(-2, 0, -4, 3, 'steel').beam(2, 2, 4, 3, 'steel').beam(2, 0, 4, 3, 'steel');
  d.part(-4, 3, 'wheel').part(4, 3, 'wheel');
  d.beam(-2, -2, 0, -4).beam(2, -2, 0, -4);
  d.part(0, -4, 'cannon', seat % 2 === 0 ? 0 : 180);
  return d.rig;
}

/**
 * A tower of `levels` storeys of 20 units on top of the cradle, with a gun on its tip.
 * `braced` puts one diagonal in every storey; without them it is a stack of hinged squares.
 */
export function towerRig(seat: number, x: number, y: number, braced: boolean, levels = 10, mat: MaterialId = 'timber', gun: PartId = 'cannon'): Rig {
  const d = new RigDraft(seat, x, y);
  for (let i = 0; i < levels; i++) {
    const y0 = -2 - i * 2;
    const y1 = y0 - 2;
    d.beam(-2, y0, -2, y1, mat).beam(2, y0, 2, y1, mat).beam(-2, y1, 2, y1, mat);
    if (braced) {
      if (i % 2 === 0) d.beam(-2, y0, 2, y1, mat);
      else d.beam(2, y0, -2, y1, mat);
    }
  }
  const top = -2 - levels * 2;
  d.beam(-2, top, 0, top - 2, mat).beam(2, top, 0, top - 2, mat);
  d.part(0, top - 2, gun, 0);
  return d.rig;
}

/** A truss bridge 320 units long on two legs, with the cradle hanging in the middle of the span. */
export function bridgeRig(seat: number, x: number, y: number): Rig {
  const d = new RigDraft(seat, x, y);
  for (let gx = -16; gx < 16; gx += 2) {
    if (gx < -2 || gx >= 2) d.beam(gx, -2, gx + 2, -2, 'steel');
    d.beam(gx, -2, gx + 1, -5, 'steel').beam(gx + 1, -5, gx + 2, -2, 'steel');
    if (gx < 14) d.beam(gx + 1, -5, gx + 3, -5, 'steel');
  }
  for (const s of [-1, 1]) {
    d.beam(16 * s, -2, 16 * s, 6, 'steel').beam(14 * s, -2, 16 * s, 6, 'steel');
  }
  d.part(-7, -5, 'mortar', 90).part(7, -5, 'cannon', 0);
  return d.rig;
}

/** A long low rig on four wheels with a gun on top. */
export function crawlerRig(seat: number, x: number, y: number): Rig {
  const d = new RigDraft(seat, x, y);
  for (const s of [-1, 1]) {
    d.beam(2 * s, 2, 4 * s, 2, 'steel').beam(2 * s, 0, 4 * s, 0, 'steel').beam(4 * s, 0, 4 * s, 2, 'steel').beam(2 * s, 0, 4 * s, 2, 'steel');
    d.beam(4 * s, 2, 6 * s, 2, 'steel').beam(4 * s, 0, 6 * s, 2, 'steel');
    d.beam(6 * s, 2, 5 * s, 3, 'steel').beam(4 * s, 2, 5 * s, 3, 'steel');
    d.beam(2 * s, 2, 1 * s, 3, 'steel').beam(0, 2, 1 * s, 3, 'steel');
    d.part(5 * s, 3, 'wheel').part(1 * s, 3, 'wheel');
  }
  d.beam(-2, -2, 0, -4).beam(2, -2, 0, -4);
  d.part(0, -4, 'cannon', 0);
  return d.rig;
}

/** A large rig of about 200 beams: a crawler chassis under a cross-braced lattice with four weapons. */
export function bigRig(seat: number, x: number, y: number): Rig {
  const d = new RigDraft(seat, x, y);
  for (const s of [-1, 1]) {
    d.beam(2 * s, 2, 4 * s, 2, 'steel').beam(4 * s, 2, 6 * s, 2, 'steel');
    d.beam(6 * s, 2, 5 * s, 3, 'steel').beam(4 * s, 2, 5 * s, 3, 'steel');
    d.beam(2 * s, 2, 1 * s, 3, 'steel').beam(0, 2, 1 * s, 3, 'steel');
    d.part(5 * s, 3, 'wheel').part(1 * s, 3, 'wheel');
    d.beam(6 * s, 2, 6 * s, -2, 'steel').beam(4 * s, 2, 4 * s, -2, 'steel').beam(4 * s, 2, 6 * s, -2, 'steel').beam(2 * s, 2, 4 * s, -2, 'steel');
  }
  for (let row = 0; row < 7; row++) {
    const y0 = -2 - row * 2;
    const y1 = y0 - 2;
    for (let gx = -6; gx <= 6; gx += 2) {
      d.beam(gx, y0, gx, y1, Math.abs(gx) === 6 ? 'steel' : 'timber');
      if (gx < 6) {
        if (!(row === 0 && gx >= -2 && gx < 2)) d.beam(gx, y0, gx + 2, y0, 'timber');
        d.beam(gx, y0, gx + 2, y1, 'timber').beam(gx + 2, y0, gx, y1, 'timber');
      }
    }
  }
  for (let gx = -6; gx < 6; gx += 2) d.beam(gx, -16, gx + 2, -16, 'plate');
  d.part(-6, -16, 'cannon', 180).part(6, -16, 'cannon', 0).part(0, -16, 'mortar', 90).part(-2, -16, 'scatter', 135);
  return d.rig;
}

/** A random tangle of beams and parts growing out of the cradle. For soak tests. */
export function randomRig(seat: number, x: number, y: number, seed: number, beams: number): Rig {
  const rng: Rng = makeRng(seed);
  const d = new RigDraft(seat, x, y);
  const pts: number[] = [];
  for (const [gx, gy] of [[-2, -2], [0, -2], [2, -2], [2, 0], [2, 2], [0, 2], [-2, 2], [-2, 0]] as const) pts.push(jointKey(gx, gy));
  const mats: MaterialId[] = ['timber', 'timber', 'steel', 'stone', 'cable', 'plate', 'reactive'];
  for (let i = 0; i < beams; i++) {
    const from = pts[rngRange(rng, 0, pts.length - 1)]!;
    const ax = jointX(from);
    const ay = jointY(from);
    // Two times in three, close a triangle with a joint that is already there.
    let bx: number;
    let by: number;
    if (rngFloat(rng) < 0.66 && pts.length > 9) {
      const to = pts[rngRange(rng, 0, pts.length - 1)]!;
      bx = jointX(to);
      by = jointY(to);
    } else {
      bx = ax + rngRange(rng, -4, 4);
      by = ay + rngRange(rng, -4, 3);
    }
    if (bx === 0 && by === 0) continue;
    if (Math.abs(bx) > 30 || Math.abs(by) > 30) continue;
    const mat = mats[rngRange(rng, 0, mats.length - 1)]!;
    const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)) * GRID;
    const reach = MATERIALS.find((m) => m.id === mat)!.reach;
    if (len === 0 || len > reach) continue;
    d.beam(ax, ay, bx, by, mat, rngFloat(rng) < 0.15 ? rngFloat(rng) * 0.8 : 0);
    const key = jointKey(bx, by);
    if (!pts.includes(key)) pts.push(key);
  }
  const kinds: PartId[] = ['wheel', 'wheel', 'thruster', 'cannon', 'mortar', 'scatter', 'howitzer', 'railgun', 'drill', 'cluster'];
  const used = new Set<number>();
  const n = rngRange(rng, 0, 5);
  for (let i = 0; i < n; i++) {
    const at = pts[rngRange(rng, 0, pts.length - 1)]!;
    if (used.has(at)) continue;
    used.add(at);
    d.part(jointX(at), jointY(at), kinds[rngRange(rng, 0, kinds.length - 1)]!, rngRange(rng, 0, 359));
  }
  return d.rig;
}

/** The braced tower with a stay to a foot far out on each side: the wide stance takes the kick of a big gun. */
export function stayedTowerRig(seat: number, x: number, y: number, mat: MaterialId = 'steel', gun: PartId = 'railgun'): Rig {
  const rig = towerRig(seat, x, y, true, 10, mat, gun);
  const d = new RigDraft(seat, x, y);
  for (const s of [-1, 1]) {
    d.beam(2 * s, 2, 8 * s, 2, 'steel').beam(2 * s, -2, 8 * s, 2, 'steel').beam(2 * s, -8, 8 * s, 2, 'steel');
  }
  rig.beams.push(...d.rig.beams);
  return rig;
}

// ---------------------------------------------------------------------------------------------
// Trials for the test page: rigs around a side jet, tracks and push-off legs (see "Trials" in physics.ts).
// `Rig` cannot say that a wheel is a track or a beam a leg, so what is special about them stands beside it.

export interface Trial {
  rig: Rig;
  tracks: JointKey[];
  /** Thrusters that can be held, by the name of their place. */
  jets: { name: string; at: JointKey }[];
  /** Legs by the name of their place; one leg may be several beams to the same foot. */
  legs: { name: string; beams: [JointKey, JointKey][] }[];
}

export interface TrialParts {
  index: number;
  jets: { name: string; at: JointKey }[];
  /** For each leg its numbers for `setLeg`. */
  legs: { name: string; ids: number[] }[];
}

/** Adds the rig of a trial and makes its wheels tracks and its beams legs. */
export function addTrial(w: World, trial: Trial): TrialParts {
  const index = addRig(w, trial.rig);
  for (const at of trial.tracks) makeTrack(w, index, at);
  return {
    index,
    jets: trial.jets,
    legs: trial.legs.map((leg) => ({ name: leg.name, ids: leg.beams.map(([a, b]) => addLeg(w, index, a, b)) })),
  };
}

/**
 * Turns a rig as it stands by so many degrees (clockwise above 0) and sets it down on the ground right there, at rest.
 * Not a move of the game: it is how the test page and the tests knock a rig over.
 */
export function layDown(w: World, rig: number, degrees: number): void {
  // (Asking for its mass makes sure that the world knows what hangs together, even before the first tick.)
  if (rigMass(w, rig) <= 0) return;
  const root = w.jBody[w.rigCore[rig]!]!;
  const cx = w.jx[w.rigCore[rig]!]!;
  const cy = w.jy[w.rigCore[rig]!]!;
  let lift = Infinity;
  for (let pass = 0; pass < 2; pass++) {
    for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
      if (w.jBody[j] !== root || (w.jFlags[j]! & F_DEAD) !== 0) continue;
      if (pass === 0) {
        const x = w.jx[j]! - cx;
        const y = w.jy[j]! - cy;
        w.jx[j] = cx + x * cosDeg(degrees) - y * sinDeg(degrees);
        w.jy[j] = cy + x * sinDeg(degrees) + y * cosDeg(degrees);
        const below = w.terrain ? surfaceBelow(w.terrain, w.jx[j]!, cy - 300) : -1;
        const ground = below >= 0 ? Math.min(below, w.floorY) : w.floorY;
        lift = Math.min(lift, ground - w.jy[j]! - w.jr[j]!);
      } else {
        w.jy[j] = w.jy[j]! + lift - 0.5;
        w.jpx[j] = w.jsx[j] = w.jx[j]!;
        w.jpy[j] = w.jsy[j] = w.jy[j]!;
        w.jvx[j] = 0;
        w.jvy[j] = 0;
      }
    }
  }
  w.bodyAwake[root] = 1;
  w.bodyStill[root] = 0;
}

const both = (kind: PartId, x: number, y: number, left: number, right: number, d: RigDraft): void => { d.part(-x, y, kind, left).part(x, y, kind, right); };

/** The starter rig with four jets: one at each end that lifts it (one alone turns the rig), and two on top that push it sideways. */
export function jetRig(seat: number, x: number, y: number): Trial {
  const rig = starterRig(seat, x, y);
  const d = new RigDraft(seat, x, y);
  for (const s of [-1, 1]) {
    d.beam(2 * s, -2, 5 * s, 0).beam(2 * s, 0, 5 * s, 0).beam(4 * s, 3, 5 * s, 0);
    d.beam(2 * s, -2, 2 * s, -5).beam(0, -2, 2 * s, -5).beam(0, -4, 2 * s, -5);
  }
  both('thruster', 5, 0, 90, 90, d);
  both('thruster', 2, -5, 180, 0, d);
  rig.beams.push(...d.rig.beams);
  rig.parts.push(...d.rig.parts);
  return {
    rig, tracks: [], legs: [],
    jets: [
      { name: 'Left \u2191', at: jointKey(-5, 0) }, { name: 'Right \u2191', at: jointKey(5, 0) },
      { name: 'Top \u2190', at: jointKey(-2, -5) }, { name: 'Top \u2192', at: jointKey(2, -5) },
    ],
  };
}

/** A low hull on one long track of eight rollers. */
export function trackRig(seat: number, x: number, y: number): Trial {
  const d = new RigDraft(seat, x, y);
  const tracks: JointKey[] = [];
  for (const s of [-1, 1]) {
    d.beam(2 * s, 2, 4 * s, 2, 'steel').beam(4 * s, 2, 6 * s, 2, 'steel').beam(6 * s, 2, 8 * s, 2, 'steel');
    d.beam(2 * s, 0, 4 * s, 0, 'steel').beam(4 * s, 0, 4 * s, 2, 'steel').beam(2 * s, 0, 4 * s, 2, 'steel').beam(4 * s, 0, 6 * s, 2, 'steel');
    for (const gx of [1, 3, 5, 7]) {
      d.beam((gx - 1) * s, 2, gx * s, 3, 'steel').beam((gx + 1) * s, 2, gx * s, 3, 'steel');
      if (gx < 7) d.beam(gx * s, 3, (gx + 2) * s, 3, 'steel');
      d.part(gx * s, 3, 'wheel');
      tracks.push(jointKey(gx * s, 3));
    }
  }
  d.beam(-1, 3, 1, 3, 'steel');
  d.beam(-2, -2, 0, -4).beam(2, -2, 0, -4);
  d.part(0, -4, 'cannon', seat % 2 === 0 ? 0 : 180);
  return { rig: d.rig, tracks, jets: [], legs: [] };
}

/** The starter rig with a folded arm at each side: a plain beam carries the foot, and the leg swings it out and down. */
export function legRig(seat: number, x: number, y: number): Trial {
  const rig = starterRig(seat, x, y);
  const d = new RigDraft(seat, x, y);
  for (const s of [-1, 1]) d.beam(2 * s, -2, 7 * s, -6, 'steel').beam(2 * s, 2, 7 * s, -6, 'steel');
  rig.beams.push(...d.rig.beams);
  return {
    rig, tracks: [], jets: [],
    legs: [
      { name: 'Left leg', beams: [[jointKey(-2, -2), jointKey(-7, -6)]] },
      { name: 'Right leg', beams: [[jointKey(2, -2), jointKey(7, -6)]] },
    ],
  };
}
