// Shared bits for the tests of the rules.
import { applyBuild, createMatch, finishCombat, groundOf, startCombat, stepCombat } from '../index';
import type { BuildOp, Combat, MatchState, Order, Plan, Rig } from '../index';
import { EV_STRIDE } from '../physics';
import { standing } from '../combat';
import { surfaceBelow } from '../terrain';

/** A match on the proving ground (flat from x = 0 to 700), with the rigs set down at these places. */
export function flatMatch(xs: readonly number[] = [150, 550], round = 1, credits = 600): MatchState {
  const s = createMatch({ map: 'proving', seed: 7, seats: xs.length, startCredits: credits });
  s.round = round;
  s.wind = 0;
  s.crates = [];
  if (round > 2) for (const r of s.rigs) r.sealed = false;
  // Out of each other's way first.
  s.rigs.forEach((r, i) => { r.x = 5000 + 500 * i; });
  xs.forEach((x, i) => setDown(s, i, x));
  return s;
}

export function setDown(s: MatchState, seat: number, x: number): void {
  const rig = s.rigs[seat]!;
  rig.x = x;
  rig.y = surfaceBelow(groundOf(s), x, 300) - 30;
  Object.assign(rig, standing(s, rig));
}

export const orders = (...list: Order[]): Plan => ({ build: [], orders: list });
export const plan = (build: BuildOp[], ...list: Order[]): Plan => ({ build, orders: list });

/** Runs a battle to its end. `each` is called after every tick. */
export function fight(s: MatchState, plans: (Plan | null)[], each?: (c: Combat) => void): { c: Combat; after: MatchState } {
  const c = startCombat(s, plans);
  while (!c.done) {
    stepCombat(c);
    each?.(c);
  }
  return { c, after: finishCombat(c) };
}

export function eventsOf(c: Combat, kind: number): number[][] {
  const out: number[][] = [];
  for (let e = 0; e < c.world.nev; e++) {
    const o = e * EV_STRIDE;
    if (c.world.events[o] === kind) out.push(Array.from(c.world.events.subarray(o, o + EV_STRIDE)));
  }
  return out;
}

export function built(s: MatchState, seat: number, ops: BuildOp[]): Rig {
  const got = applyBuild(s, seat, ops);
  if (!got.ok) throw new Error(`${got.code}: ${got.message}`);
  return got.value;
}
