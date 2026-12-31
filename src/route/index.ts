// "Go there", worked out by the game. In a planned round a player clicks places; `routeSteps` finds the orders for moving that
// bring the rig to them, by driving it in a rehearsal, and says why if that cannot be done. The battle repeats those orders
// exactly as long as nobody interferes. Pure like src/sim, and in steps of a few milliseconds: call `next` until it is done.

import { COMBAT_TICKS, STOPS_MAX, applyBuild, checkPlan, flies, flightOf, gravityOf, groundOf, pullOf, standing } from '../sim/index';
import type { BuildOp, MatchState, Order, Plan, Rig, Stop } from '../sim/index';
import { shapeOf } from '../sim/place';
import type { Shape } from '../sim/place';
import { airCost, airFrom, airSteps } from './air';
import type { Miss } from './drive';
import { bodyOf, flightTicks, overFloor } from './fly';
import { climbSteps, legsOf, speedOf } from './legs';
import { RUN_UP } from './pilot';
import { LOOK, Spent, Trial, isMove, joined } from './trial';
import type { Mark, Move } from './trial';
import { PLACES, needsProp, standsOn, toStop } from './trip';
import type { Trip } from './trip';
import { floorsOf, reachSteps as floodSteps, ticksTo } from './ways';
import type { Legs } from './ways';

export type { Miss } from './drive';
export { isMove } from './trial';
export { meansAir } from './trip';

/** A stretch of a route, in ticks. */
export interface Leg { how: 'drive' | 'hop' | 'fly' | 'fall'; from: number; to: number }

export interface Route {
  /** Only drive, hop, burn, tilt and level, in order. */
  orders: Order[];
  /** In order, for the strip on the timeline. */
  legs: Leg[];
  /** x, y of the Core at every tick, as rehearsed; it stays where the last pair says. */
  path: Float32Array;
  /** By stop: the tick at which it stands there, or null. */
  arrive: (number | null)[];
  /** Why the first stop that is missed is missed; null: all reached. */
  why: null | Miss;
  /** With a stop that is missed: it goes nearer to that all the same. False: it stays where it is, at the start or at the last stop that it reaches. */
  nearer: boolean;
}

/** Places that take about this long are still offered: the reckoning is rough. */
const ENOUGH = 980;
/** Work after which everything stops, whatever it is at: more than twice what a route may take. */
const HARD = 2_500_000;
const UPHILL = [0.6, 0.6] as const;

/**
 * The orders that bring a rig to its stops, one after the other, each with its wait. `plan` has what is built and the other orders (shots,
 * braces, guards), which are rehearsed along with it, and whether balancing is switched off. The same input gives the same route.
 */
export function* routeSteps(state: MatchState, seat: number, plan: Pick<Plan, 'build' | 'orders' | 'auto'>, stops: readonly Stop[]): Generator<void, Route> {
  const list = stops.slice(0, STOPS_MAX);
  const arrive: (number | null)[] = list.map(() => null);
  let why: Route['why'] = null;
  if (!state.rigs[seat]?.alive || !applyBuild(state, seat, plan.build).ok) return { orders: [], legs: [], path: new Float32Array(0), arrive, why: list.length > 0 ? 'way' : null, nearer: false };
  yield;
  // (Orders of the player that the rules refuse would take what is built with them.)
  const others = checkPlan(state, seat, { build: plan.build, orders: plan.orders.filter((o) => !isMove(o)) }).ok ? plan.orders : [];
  const t = new Trial(state, seat, plan.build, others, [], plan.auto);
  t.cap = HARD;
  yield;
  const next = state.ruin.next;
  const up = list.length > 0 ? yield* climbSteps(t.rig, t.shape, t.c.world.gravity) : UPHILL;
  const trip: Trip = {
    t, floors: floorsOf(groundOf(state)), legs: { ...legsFor(t.rig, t.shape, t.c.world.gravity, flies(t.c, seat), 0), up }, speed: speedOf(t.rig), there: 0, propped: false,
    keep: (x, y) => x > next.left + 20 && x < next.right - 20 && y < next.floor - 20,
  };
  yield;
  // It settles on its wheels first.
  if (list.length > 0) for (let k = 0; k < 2 * LOOK; k++) if (t.step()) yield;
  if (list.length > 0) trip.propped = yield* needsProp(trip);
  // What it had done when it stood at each stop, the last one first: for when something goes wrong with what comes after.
  const steps: { m: Mark; n: number }[] = [{ m: t.mark(), n: 0 }];
  try {
    for (let i = 0; i < list.length && why === null; i++) {
      why = yield* toStop(trip, list[i]!, i === list.length - 1);
      if (why !== null) break;
      arrive[i] = Math.min(COMBAT_TICKS, trip.there);
      // (Not where it hangs in the air: it could not be left there.)
      if (t.on) steps.unshift({ m: t.mark(), n: i + 1 });
    }
  } catch (e) {
    if (!(e instanceof Spent)) throw e;
    // Far more work than it ever should be: what it has got to so far.
    why = 'way';
    t.cap = Infinity;
    t.back(steps[0]!.m);
    arrive.fill(null, steps[0]!.n);
  }
  let orders: Move[] = joined(t.moves);
  // The battle takes no orders that the check of a plan refuses, so they are no route either.
  const passes = (moves: Move[]): boolean => checkPlan(state, seat, { build: plan.build, orders: [...others.filter((o) => !isMove(o)), ...moves] }).ok;
  if (!passes(orders)) {
    why ??= 'way';
    orders = [];
    let n = 0;
    for (const k of steps) {
      yield;
      const moves = joined(k.m.moves);
      if (passes(moves)) { orders = moves; n = k.n; break; }
    }
    arrive.fill(null, n);
  }
  // Once more as the battle does it, to the end.
  const run = new Trial(state, seat, plan.build, others, orders, plan.auto);
  yield;
  while (!run.c.done && run.tick < COMBAT_TICKS) if (run.step()) yield;
  const path = new Float32Array(run.x.length * 2);
  for (let k = 0; k < run.x.length; k++) { path[2 * k] = run.x[k]!; path[2 * k + 1] = run.y[k]!; }
  const n = arrive.filter((a) => a !== null).length;
  const last = run.x.length - 1;
  const from = n > 0 ? Math.min(last, arrive[n - 1]!) : 0;
  const off = (k: number): number => { const s = list[n]!; return Math.sqrt((run.x[k]! - s.x) * (run.x[k]! - s.x) + (run.y[k]! - s.y) * (run.y[k]! - s.y)); };
  return { orders, legs: legsOfRide(run, orders), path, arrive, why, nearer: why !== null && n < list.length && off(last) < off(from) - 30 };
}

/** What it can do on the ground in this one battle. A rig that flies does not hop. `slower`: it counts on so much less than its speed for a leap. */
function legsFor(rig: Rig, shape: Shape, g: number, wings: boolean, slower: number): Legs {
  return { ...legsOf(rig, shape, g, true, Math.min(RUN_UP, speedOf(rig)) - slower), alone: true, most: 20000, ...(wings ? { hop: () => false } : {}) };
}

/** What it does when: drives, hops, flies, falls. */
function legsOfRide(t: Trial, orders: readonly Move[]): Leg[] {
  const out: Leg[] = [];
  const add = (how: Leg['how'], from: number, to: number): void => {
    const p = out[out.length - 1];
    if (p && p.how === how && from - p.to < 20) p.to = to;
    else out.push({ how, from, to });
  };
  const n = t.x.length;
  for (let i = 0; i < n;) {
    if (t.air[i]) {
      let k = i;
      while (k < n && t.air[k]) k++;
      const hop = orders.some((o) => o.t === 'hop' && o.at >= i - 14 && o.at <= k);
      const fly = orders.some((o) => o.t === 'burn' && o.at < k && o.at + o.len > i);
      if (k - i >= 14 || hop) { add(fly ? 'fly' : hop ? 'hop' : 'fall', i, k); i = k; continue; }
    }
    if (orders.some((o) => o.t === 'drive' && o.at <= i && i < o.at + o.len)) add('drive', i, i + 1);
    i++;
  }
  return out;
}

/** Quick and rough: every place on the ground that the rig can probably get to in this battle, as x, y pairs. */
export function* reachSteps(state: MatchState, seat: number, build: BuildOp[]): Generator<void, Float32Array> {
  const built = applyBuild(state, seat, build);
  if (!state.rigs[seat]?.alive || !built.ok) return new Float32Array(0);
  const rig = built.value;
  const shape = shapeOf(rig);
  const at = standing(state, rig);
  yield;
  const ground = groundOf(state);
  const f = floorsOf(ground);
  yield;
  const pull = pullOf(state);
  const flight = flightOf(rig, pull);
  const legs = { ...legsFor(rig, shape, gravityOf(state), flight.flies, 40), up: yield* climbSteps(rig, shape, gravityOf(state)) };
  const reach = yield* floodSteps(ground, at.x, at.y + shape.bottom - 6, legs, new Set(), PLACES);
  const time = ticksTo(reach, speedOf(rig), pull);
  yield;
  const half = Math.max(shape.right, -shape.left);
  const good = new Uint8Array(f.x.length);
  for (let n = 0; n < f.x.length; n++) if (time[n]! < ENOUGH && reach.fits[n] !== 2 && standsOn(f, n, half, 0)) good[n] = 1;
  if (flight.flies) {
    const air = yield* airSteps(ground);
    const body = bodyOf(shape);
    const most = Math.min(ENOUGH, flight.seconds * 60 * 0.8);
    const ways = yield* airFrom(air, at.x, at.y, body.need, null, 9000);
    for (let n = 0; n < f.x.length; n++) {
      if (good[n] === 1 || !standsOn(f, n, half, shape.bottom - shape.top)) continue;
      const up = overFloor(air, body, shape, f.x[n]!, f.y[n]!);
      if (up !== null && flightTicks(airCost(ways, f.x[n]! + body.mx, f.y[n]! - shape.bottom - up + body.my)) < most) good[n] = 1;
      if (n % 400 === 399) yield;
    }
  }
  const out: number[] = [];
  for (let n = 0; n < f.x.length; n++) if (good[n] === 1) out.push(f.x[n]!, f.y[n]!);
  return Float32Array.from(out);
}
