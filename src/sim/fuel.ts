// Jump fuel: hops, thrusters and side jets use it, and it comes back during the battle. What happens to it in a running
// battle is in combat.ts; here is what a rig as built can hold and lift, for the building screen and the check of a plan.

import { CORE_MASS, CRADLE_HALF, FLY_LEAST, FUEL_HOP_MIN, FUEL_PER_TANK, FUEL_TANK, GEARS, JOINT_MASS, MATERIALS, MAT_CRADLE, PARTS, THRUST_FUEL, THRUST_MASS, gearIndex, materialIndex, partIndex } from './constants';
import { GRID, jointKey, jointX, jointY } from './types';
import type { JointKey, Order, Rig } from './types';

/** What a rig as built can hold, and has at the start of every battle. */
export function fuelTank(rig: Pick<Rig, 'parts'>): number {
  return FUEL_TANK + FUEL_PER_TANK * rig.parts.filter((p) => p.kind === 'tank').length;
}

/** What a hop costs. Everything else that burns fuel does so for as long as it works. */
export function fuelCost(o: Order): number {
  return o.t === 'hop' ? Math.max(FUEL_HOP_MIN, o.power) : 0;
}

/** Whether thrusters that lift so much carry a rig of this mass (under another gravity than the normal one: of this mass times its share). */
export const carries = (lift: number, mass: number): boolean => lift > 0 && lift >= mass * FLY_LEAST;

export interface FlightOf {
  mass: number;
  /** The mass that all its thrusters together can just hold in the air under the gravity asked for. */
  lift: number;
  flies: boolean;
  /** How long it can hover on a full tank; 0 if it does not fly. */
  seconds: number;
}

const between = (a: JointKey, b: JointKey): number => {
  const dx = (jointX(a) - jointX(b)) * GRID;
  const dy = (jointY(a) - jointY(b)) * GRID;
  return Math.sqrt(dx * dx + dy * dy);
};

/** The mass of a rig as built, the same as `rigMass` gives in a battle. */
export function massOf(rig: Pick<Rig, 'beams' | 'parts' | 'gear' | 'ballast'>): number {
  const H = CRADLE_HALF;
  const joints = new Set<JointKey>([jointKey(0, 0)]);
  for (const [x, y] of [[-H, -H], [0, -H], [H, -H], [H, 0], [H, H], [0, H], [-H, H], [-H, 0]] as const) joints.add(jointKey(x, y));
  // Around the Core eight beams of the cradle, and eight spokes to it.
  const side = H * GRID;
  let mass = CORE_MASS + GEARS[gearIndex(rig.gear)]!.mass + MATERIALS[MAT_CRADLE]!.mass * (12 * side + 4 * Math.sqrt(2 * side * side));
  for (const b of rig.beams) {
    joints.add(b.a);
    joints.add(b.b);
    if (b.wear < 1) mass += between(b.a, b.b) * MATERIALS[materialIndex(b.mat)]!.mass;
  }
  for (const p of rig.parts) {
    joints.add(p.at);
    mass += PARTS[partIndex(p.kind)]!.mass;
  }
  return mass + joints.size * JOINT_MASS + (rig.ballast ?? 0);
}

/** What the building screen says about flying. `pull`: the share of the normal gravity that it has to fly against (`pullOf`). */
export function flightOf(rig: Rig, pull = 1): FlightOf {
  const mass = massOf(rig);
  const lift = (THRUST_MASS * rig.parts.filter((p) => p.kind === 'thruster').length) / pull;
  const flies = carries(lift, mass);
  // (Hovering takes as much thrust as the rig weighs, and thrust costs the same however many thrusters share it.)
  return { mass, lift, flies, seconds: flies ? (fuelTank(rig) * THRUST_MASS) / (THRUST_FUEL * mass * pull) : 0 };
}
