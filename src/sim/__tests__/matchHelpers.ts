// Shared bits for the tests of the rules.
import { applyBuild, createMatch, finishCombat, groundOf, startCombat, startRehearsal, stepCombat } from '../index';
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

/**
 * Runs a plan alone, as a rehearsal, and in the battle of all rigs, the others only standing there. `differs`: the first tick at which
 * the rig is not in the same place in both, or -1; it stops looking once another rig comes near. `flew`: ticks in which it was balanced off the ground.
 */
export function aloneAndAll(s: MatchState, seat: number, plan: Plan): { differs: number; met: boolean; flew: number; x: number; y: number } {
  const alone = startRehearsal(s, seat, plan);
  const all = startCombat(s, s.rigs.map((_, i) => (i === seat ? plan : null)));
  const [a, b] = [alone.world, all.world];
  const ra = alone.rigOf[seat]!, rb = all.rigOf[seat]!;
  let flew = 0;
  let differs = -1;
  let met = false;
  while (!alone.done && !all.done && differs < 0 && !met) {
    stepCombat(alone);
    stepCombat(all);
    if (a.rigAutoAct[ra] !== 0 && a.rigAir[ra]! > 0) flew++;
    for (let q = 0; q < b.nr; q++) {
      if (q !== rb && Math.max(b.rigX0[q]! - b.rigX1[rb]!, b.rigX0[rb]! - b.rigX1[q]!, b.rigY0[q]! - b.rigY1[rb]!, b.rigY0[rb]! - b.rigY1[q]!) < 40) met = true;
    }
    for (let j = a.rigJ0[ra]!, k = b.rigJ0[rb]!; j < a.rigJ1[ra]!; j++, k++) if (a.jx[j] !== b.jx[k] || a.jy[j] !== b.jy[k]) differs = alone.tick;
  }
  return { differs, met, flew, x: b.jx[b.rigCore[rb]!]!, y: b.jy[b.rigCore[rb]!]! };
}

export function built(s: MatchState, seat: number, ops: BuildOp[]): Rig {
  const got = applyBuild(s, seat, ops);
  if (!got.ok) throw new Error(`${got.code}: ${got.message}`);
  return got.value;
}
