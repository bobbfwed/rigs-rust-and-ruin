// Jump fuel: a budget for one battle, spent by hops and by turning the rig with its jacks. The check of a
// plan, the battle itself and the interface all count it here.

import { FUEL_HOP_MIN, FUEL_TANK, FUEL_THRUSTER, FUEL_TILT_TICKS } from './constants';
import type { Order, Rig } from './types';

/** What a rig starts a battle with. */
export function fuelTank(rig: Pick<Rig, 'parts'>): number {
  return FUEL_TANK + FUEL_THRUSTER * rig.parts.filter((p) => p.kind === 'thruster').length;
}

/** What an order costs, if it is carried out in full. */
export function fuelCost(o: Order): number {
  if (o.t === 'hop') return Math.max(FUEL_HOP_MIN, o.power);
  return o.t === 'tilt' ? Math.ceil(o.len / FUEL_TILT_TICKS) : 0;
}

/** Fuel left at a tick of a plan (at its end, without one): what starts before that is paid in full. Below 0: too much planned. */
export function fuelLeft(rig: Pick<Rig, 'parts'>, orders: readonly Order[], at = Infinity): number {
  let left = fuelTank(rig);
  for (const o of orders) if (o.at < at) left -= fuelCost(o);
  return left;
}
