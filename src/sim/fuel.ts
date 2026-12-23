// Jump fuel: a budget for one battle, spent by hops and by holding the rig at an angle. The check of a
// plan, the battle itself and the interface all count it here.

import { FUEL_HOP_MIN, FUEL_TANK, FUEL_THRUSTER } from './constants';
import type { Order, Rig } from './types';

/** Holding an angle costs one unit for this many ticks: a whole battle upright leaves enough for a small hop. */
export const FUEL_HOLD_TICKS = 20;
/** Leaning over costs one unit more for this many degrees away from upright. */
export const FUEL_LEAN_DEGREES = 3;

/** What a rig starts a battle with. */
export function fuelTank(rig: Pick<Rig, 'parts'>): number {
  return FUEL_TANK + FUEL_THRUSTER * rig.parts.filter((p) => p.kind === 'thruster').length;
}

/** What an order costs, if it is carried out in full. */
export function fuelCost(o: Order): number {
  if (o.t === 'hop') return Math.max(FUEL_HOP_MIN, o.power);
  return o.t === 'tilt' ? Math.ceil(o.len / FUEL_HOLD_TICKS) + Math.ceil(Math.abs(o.to) / FUEL_LEAN_DEGREES) : 0;
}

/** Fuel left at a tick of a plan (at its end, without one): what starts before that is paid in full. Below 0: too much planned. */
export function fuelLeft(rig: Pick<Rig, 'parts'>, orders: readonly Order[], at = Infinity): number {
  let left = fuelTank(rig);
  for (const o of orders) if (o.at < at) left -= fuelCost(o);
  return left;
}
