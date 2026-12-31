// From one stop to the next: which way to try first, on wheels or through the air, what to try when that does not work
// out, and where to leave the rig when it does not get there at all.

import { COMBAT_TICKS, flies, fuelMost, gearOf, groundOf, pullOf } from '../sim/index';
import type { Stop } from '../sim/index';
import type { Shape } from '../sim/place';
import { solidAt, surfaceBelow } from '../sim/terrain';
import type { Terrain } from '../sim/terrain';
import { airCost, airFrom, airSteps } from './air';
import type { Air } from './air';
import { Driver, NEAR } from './drive';
import type { Goal, Miss, Safe } from './drive';
import { Flyer, bodyOf, flightTicks, overFloor, thirst } from './fly';
import type { Aim } from './fly';
import { LOOK } from './trial';
import type { Trial } from './trial';
import { COL, floorsOf, reachSteps as floodSteps, ticksTo, wayTo } from './ways';
import type { Floors, Legs, Way } from './ways';

/** Work it does altogether, and for one stop (ticks times beams, `Trial.work`): the first is under a second on a desktop computer. */
const WORK_ALL = 900_000;
const WORK_STOP = 400_000;
/** Ways over the ground that it tries to one stop. */
const WAYS = 5;
/** Nothing new is begun in the last ticks: by then it stands. */
export const LAST = COMBAT_TICKS - 40;
export const PLACES = 60;

/** What the ways to all stops of a route have in common. */
export interface Trip {
  t: Trial;
  floors: Floors;
  legs: Legs;
  speed: number;
  /** Where it may end when it does not get to a stop: not in the coming ruin. */
  keep: (x: number, y: number) => boolean;
  /** It falls over where it stands at the start as soon as nothing holds it level. */
  propped: boolean;
  /** The tick from which it was at the last stop that it got to; on the way to one, when it set off. */
  there: number;
}

/** It has come to stand at a stop: since when? */
function noteThere(trip: Trip, x: number): void {
  const { t } = trip;
  let i = t.x.length - 1;
  while (i > trip.there && Math.abs(t.x[i - 1]! - x) <= NEAR && Math.abs(t.y[i - 1]! - t.py) < 20 && !t.air[i - 1]) i--;
  trip.there = i;
}

/** The floor meant by a click: the one below it, or the nearest if that is inside the ground. -1: there is none. */
function floorAt(f: Floors, x: number, y: number, inside: boolean): number {
  let best = -1;
  let least = Infinity;
  for (let c = Math.max(0, Math.floor(x / COL) - 1); c <= Math.min(f.cols - 1, Math.floor(x / COL) + 1); c++) {
    const side = Math.abs((c + 0.5) * COL - x);
    for (let n = f.first[c]!; n < f.first[c + 1]!; n++) {
      const down = f.y[n]! - y;
      const d = (down >= -14 ? Math.max(0, down) : inside ? -down : -down * 3 + 40) + side * 1.5;
      if (d < least) { least = d; best = n; }
    }
  }
  return best;
}

/** Whether a rig that reaches so far to each side can be set down on a node: the ground goes on that far and is no steep slope. */
export function standsOn(f: Floors, n: number, half: number, tall: number): boolean {
  if (f.room[n]! < Math.min(440, tall + 24)) return false;
  const far = Math.max(1, Math.round((half * 0.8) / COL));
  const col = Math.floor(f.x[n]! / COL);
  const ends = [f.y[n]!, f.y[n]!];
  for (let side = 0; side < 2; side++) {
    for (let k = 1; k <= far; k++) {
      const c = col + (side === 0 ? -k : k);
      if (c < 0 || c >= f.cols) return false;
      let on = -1;
      for (let b = f.first[c]!; b < f.first[c + 1]! && on < 0; b++) if (Math.abs(f.y[b]! - ends[side]!) < 14) on = b;
      if (on < 0) return false;
      ends[side] = f.y[on]!;
    }
  }
  return Math.abs(ends[0]! - ends[1]!) < 2 * far * COL * 0.4;
}

/** So near to a flag, to each side and up or down, one sees that the rig has nearly got there. */
const NEARLY = { side: 150, up: 60 };

/** Whether a rig that stands on the ground at a place is nearly at a stop. `low`: from its Core to the ground (a stop in the air means the Core). */
function nearly(stop: Stop, x: number, y: number, low: number): boolean {
  return Math.abs(x - stop.x) <= NEARLY.side && Math.min(Math.abs(y - stop.y), Math.abs(y - low - stop.y)) <= NEARLY.up;
}

/**
 * Brings the rig from where it is to one stop. Null: it stands there; otherwise why not. Then it goes as far as it gets if only the time is
 * too short, or if that ends close to the flag; else it stays where it was: a rig that turns up somewhere far from the flag helps nobody.
 */
export function* toStop(trip: Trip, stop: Stop, last: boolean): Generator<void, Miss | null> {
  const { t, floors } = trip;
  trip.there = t.tick;
  const ground = groundOf(t.state);
  const limit = Math.min(WORK_ALL, t.work + WORK_STOP);
  const node = floorAt(floors, stop.x, stop.y, solidAt(ground, stop.x, stop.y));
  if (flies(t.c, t.seat)) return yield* byAir(trip, stop, last, node, limit);
  const start = t.mark();
  const safe: Safe[] = [];
  const missed = yield* byGround(trip, stop, last, node, limit, safe);
  if (missed === null) return null;
  if ((missed === 'way' || missed === 'place') && (yield* closest(trip, stop, start, limit + 70_000))) return missed;
  // (Only who is on a real way there goes as far as the time allows.)
  yield* settle(trip, start, missed === 'time' ? safe : safe.filter((s) => nearly(stop, s.m.x[s.m.x.length - 1]!, s.m.y[s.m.y.length - 1]! + t.shape.bottom, t.shape.bottom)));
  return missed;
}

/** Whether it needs its gyro or jets just to stand where the battle begins: bent and lopsided rigs do. */
export function* needsProp(trip: Trip): Generator<void, boolean> {
  const { t, legs, speed, keep } = trip;
  if (gearOf(t.rig).id === 'legs') return false;
  const m = t.mark();
  const d = new Driver(t, legs, { x: t.px, node: -1 }, { x: [], y: [], how: [], nodes: [], cost: [] }, { until: LAST, limit: Infinity, hold: true, speed, keep, propped: false });
  const stands = yield* d.stay();
  t.back(m);
  return !stands;
}

/** As far on as it stood well, if it comes to rest there; else where it began. */
function* settle(trip: Trip, start: Safe['m'], safe: Safe[]): Generator<void> {
  const { t, legs, speed, keep } = trip;
  safe.sort((a, b) => a.left - b.left);
  for (const s of [...safe.slice(0, 6), { m: start, left: 0 }]) {
    t.back(s.m);
    const d = new Driver(t, legs, { x: t.px, node: -1 }, { x: [], y: [], how: [], nodes: [], cost: [] }, { until: LAST, limit: Infinity, hold: true, speed, keep, propped: trip.propped });
    if ((yield* d.stay()) && (s.m === start ? Math.abs(t.lean) < 40 : Math.abs(t.lean) < 25 && keep(t.px, t.foot))) return;
  }
  t.back(start);
}

// --- on wheels --------------------------------------------------------------------------------------------

/** The safe places on the way are added to `safe`. */
function* byGround(trip: Trip, stop: Stop, last: boolean, node: number, limit: number, safe: Safe[]): Generator<void, Miss | null> {
  const { t, legs, speed, keep } = trip;
  if (node < 0) return 'place';
  const ground = groundOf(t.state);
  const start = t.mark();
  const toll = new Map<number, number>();
  const shut = new Set<number>();
  let missed: Miss = 'way';
  // How far beside the place it is put when it does not stay right there.
  const beside = [0, 13, -13];
  for (let k = 0; k < WAYS && t.work < limit; k++) {
    t.back(start);
    const way = wayTo(yield* floodSteps(ground, t.px, t.foot - 6, { ...legs, toll }, shut, PLACES), node);
    if (!way) break;
    const goal: Goal = { x: Math.round(stop.x) + beside[0]!, node };
    const d = new Driver(t, legs, goal, way, { until: LAST, limit: k === 0 ? t.work + (limit - t.work) * 0.6 : limit, hold: k !== 2, speed, keep, propped: trip.propped });
    if (yield* d.drive()) {
      noteThere(trip, stop.x);
      if (last ? yield* d.stay() : yield* d.stand(leaves(t, stop))) return null;
      // It gets there, only not to rest: no other way helps against that.
      missed = 'place';
      beside.shift();
      if (beside.length === 0) break;
      k--;
      continue;
    }
    missed = d.why;
    for (const s of d.safe) if (!safe.some((o) => o.left <= s.left)) safe.push(s);
    if (missed === 'time') break;
    // Not that way again, if there is another one.
    const at = Math.max(0, d.failedAt);
    const { nodes } = d.way;
    for (let j = Math.max(0, at - 1); j <= Math.min(nodes.length - 1, at + 3); j++) toll.set(nodes[j]!, (toll.get(nodes[j]!) ?? 0) + 900);
    if (at > 0 && k > 0 && at < nodes.length) shut.add(nodes[at]!);
  }
  return missed;
}

/** There is no way to a stop, or it cannot stand there: as near as it gets, if that is close to it. */
function* closest(trip: Trip, stop: Stop, start: Safe['m'], limit: number): Generator<void, boolean> {
  const { t, floors: f, legs, speed, keep } = trip;
  t.back(start);
  const reach = yield* floodSteps(groundOf(t.state), t.px, t.foot - 6, legs, new Set(), PLACES);
  const time = ticksTo(reach, speed, pullOf(t.state));
  const half = Math.max(t.shape.right, -t.shape.left);
  const far = (x: number, y: number): number => Math.sqrt((x - stop.x) * (x - stop.x) + 2 * (y - stop.y) * (y - stop.y));
  let best = -1;
  let least = far(t.px, t.foot) - 40;
  for (let n = 0; n < f.x.length; n++) {
    if (time[n]! > LAST - 60 || reach.fits[n] === 2 || Math.abs(f.x[n]! - stop.x) < 30 || !nearly(stop, f.x[n]!, f.y[n]!, t.shape.bottom) || !keep(f.x[n]!, f.y[n]!)) continue;
    const d = far(f.x[n]!, f.y[n]!) + reach.cost[n]! * 0.02;
    if (d < least && standsOn(f, n, half, 0)) { least = d; best = n; }
  }
  const way = wayTo(reach, best);
  if (!way) return false;
  const d = new Driver(t, legs, { x: f.x[best]!, node: best }, way, { until: LAST, limit, hold: true, speed, keep, propped: trip.propped });
  return (yield* d.drive()) && (yield* d.stay());
}

/** When it goes on from a stop. */
const leaves = (t: Trial, stop: Stop): number => Math.min(COMBAT_TICKS, t.tick + Math.max(0, Math.round(stop.wait)));

// --- through the air ----------------------------------------------------------------------------------------

/** Up to so far above a floor on which it can stand, a click still means that floor. */
const LAND = 120;
/** ... and up to so much more than a rig needs to stand there it means the ground in any case: nobody can hang that low. */
const TOUCH = 14;

/**
 * Whether a stop at a place means to hang in the air there, for a rig that flies (its shape as built), or to stand on the ground below. The
 * page asks here as well (ui/game/stops.ts), so that it shows what the route will do.
 */
export function meansAir(ground: Terrain, shape: Shape, x: number, y: number): boolean {
  if (solidAt(ground, x, y)) return false;
  const g = surfaceBelow(ground, x, y);
  if (g < 0) return true;
  const high = g - y;
  if (high <= shape.bottom + TOUCH) return false;
  if (high > Math.max(LAND, shape.bottom + 60)) return true;
  const n = floorOver(floorsOf(ground), x, g);
  return n < 0 || !standsOn(floorsOf(ground), n, Math.max(shape.right, -shape.left), shape.bottom - shape.top);
}

/** The floor whose surface at x is at a height, or -1. */
function floorOver(f: Floors, x: number, y: number): number {
  const c = Math.max(0, Math.min(f.cols - 1, Math.floor(x / COL)));
  for (let n = f.first[c]!; n < f.first[c + 1]!; n++) if (Math.abs(f.y[n]! - y) < 24) return n;
  return -1;
}

/** A flight that has not worked out: how much of what there is of fuel and time the next, shorter one may take. */
const SHORTER = [0.85, 0.6, 0.35];

function* byAir(trip: Trip, stop: Stop, last: boolean, node: number, limit: number): Generator<void, Miss | null> {
  const { t, floors, legs, speed, keep } = trip;
  const ground = groundOf(t.state);
  const low = t.shape.bottom;
  // (The gyro may still be busy with setting it level: it cannot lean before that is over.)
  while (t.on && !t.c.done && t.tick < t.busy) if (t.step()) yield;
  const start = t.mark();
  const air = yield* airSteps(ground);
  const hover = meansAir(ground, t.shape, stop.x, stop.y);
  if (!hover && !solidAt(ground, stop.x, stop.y)) {
    // (Exactly the floor below, not the edge of one beside it.)
    const below = floorOver(floors, stop.x, surfaceBelow(ground, stop.x, stop.y));
    if (below >= 0) node = below;
  }
  if (node < 0 && !hover) { yield* settle(trip, start, []); return 'place'; }
  const aim: Aim = hover ? { x: stop.x, y: stop.y, floor: null } : { x: stop.x, y: floors.y[node]! - low, floor: floors.y[node]! };
  let missed: Miss = 'way';
  // Is it quicker on wheels?
  let roll: Way | null = null;
  let rollTicks = Infinity;
  if (!hover && t.on) {
    const reach = yield* floodSteps(ground, t.px, t.foot - 6, { ...legs, most: 1800 }, new Set(), PLACES);
    roll = wayTo(reach, node);
    if (roll) rollTicks = ticksTo(reach, speed, pullOf(t.state))[node]!;
  }
  const flat = Math.sqrt((aim.x - t.px) * (aim.x - t.px) + (aim.y - t.py) * (aim.y - t.py));
  const tries = rollTicks < flightTicks(flat) ? ['roll', 'fly'] : rollTicks < Infinity ? ['fly', 'roll'] : ['fly'];
  for (const how of tries) {
    t.back(start);
    if (how === 'roll') {
      const d = new Driver(t, legs, { x: Math.round(stop.x), node }, roll!, { until: LAST, limit: Math.min(limit, t.work + 150_000), hold: true, speed, keep, propped: trip.propped });
      const got = yield* d.drive();
      if (got) noteThere(trip, stop.x);
      if (got && (last ? yield* d.stay() : yield* d.stand(leaves(t, stop)))) return null;
      if (tries.length === 1) missed = d.why;
      continue;
    }
    const ticks = flightTicks(airCost(yield* airFrom(air, t.px, t.py, bodyOf(t.shape).need, { x: aim.x, y: aim.y }), aim.x, aim.y));
    yield* tankUp(t, ticks < Infinity ? ticks : flightTicks(flat));
    const f = new Flyer(t, air, { until: LAST, limit });
    if (yield* f.go(aim, hover ? Math.max(0, Math.round(stop.wait)) : 0)) {
      if (!hover) {
        if (yield* down(trip, Math.round(stop.x), node, stop, last)) return null;
        missed = 'place';
        continue;
      }
      trip.there = f.there;
      if (!last || (yield* ends(trip, air, aim, stop, limit + 150_000))) return null;
      // With all of the wait there is no good end. Better a shorter stay than a rig on its side.
      if (stop.wait > 0) {
        t.back(start);
        const g = new Flyer(t, air, { until: LAST, limit: limit + 200_000 });
        if (yield* g.go(aim, 0)) {
          trip.there = g.there;
          if (yield* ends(trip, air, aim, stop, limit + 300_000)) return null;
        }
      }
      missed = 'fall';
    } else missed = f.why;
  }
  // As near to it as fuel and time allow; if it is not only the time, then only if that is close to it.
  const tried: number[] = [];
  for (const share of SHORTER) {
    t.back(start);
    if (yield* partly(trip, air, stop, limit + 150_000, share, tried, missed !== 'time')) return missed;
  }
  t.back(start);
  if (!t.on) {
    // It hangs at the stop before: there it comes down.
    const here = { x: t.px, y: t.py, wait: 0 };
    if (yield* ends(trip, air, { x: here.x, y: here.y, floor: null }, here, limit + 250_000)) return missed;
  }
  yield* settle(trip, start, []);
  return missed;
}

/** After the last stop, in the air: nobody hangs there for ever. Down onto the ground, wherever there is a good place. */
function* ends(trip: Trip, air: Air, aim: Aim, stop: Stop, limit: number): Generator<void, boolean> {
  const { t } = trip;
  const hangs = t.mark();
  const tried: number[] = [];
  for (let k = 0; k < 6 && t.tick < LAST; k++) {
    if (k > 0) t.back(hangs);
    if (yield* partly(trip, air, stop, limit, 1, tried)) return true;
  }
  // None: it stays up there, and when the battle is over the crew sets it down. That has to go well, too.
  t.back(hangs);
  if (!(yield* new Flyer(t, air, { until: LAST, limit }).hang(aim))) return false;
  const m = t.mark();
  while (!t.c.done) if (t.step()) yield;
  const good = t.whole && Math.abs(t.lean) < 50;
  t.back(m);
  return good;
}

/** Not enough fuel for the flight, but room for more: it waits for that as long as there is time. */
function* tankUp(t: Trial, ticks: number): Generator<void> {
  const need = Math.min(fuelMost(t.c, t.seat), (ticks / 60) * thirst(t) + 12);
  while (t.on && t.whole && !t.c.done && t.fuel < need && t.tick + ticks < LAST - 60) for (let k = 0; k < LOOK; k++) if (t.step()) yield;
}

/** After the landing: exactly onto the place, and it stays there. */
function* down(trip: Trip, x: number, node: number, stop: Stop | null, last: boolean): Generator<void, boolean> {
  const { t, legs, speed, keep, floors } = trip;
  const here = node >= 0 ? { x: [floors.x[node]!], y: [floors.y[node]!], how: [0], nodes: [node], cost: [0] } : { x: [], y: [], how: [], nodes: [], cost: [] };
  const d = new Driver(t, legs, { x, node }, here, { until: COMBAT_TICKS, limit: Infinity, hold: true, speed, keep, propped: trip.propped });
  if (stop && Math.abs(t.px - x) > 14 && (yield* d.halt()) !== 'there') return false;
  if (stop) noteThere(trip, stop.x);
  return last || !stop ? yield* d.stay() : yield* d.stand(leaves(t, stop));
}

/**
 * Flies to the place on the ground that is nearest to a stop, among those that take no more than a share of the fuel and the time that are left,
 * and are not close to one that was tried before; rather a little further off than beside a drop. `close`: only to one that is nearly at the stop.
 */
function* partly(trip: Trip, air: Air, stop: Stop, limit: number, share: number, tried: number[] = [], close = false): Generator<void, boolean> {
  const { t, floors: f, keep } = trip;
  const body = bodyOf(t.shape);
  const reach = yield* airFrom(air, t.px, t.py, body.need, null, 9000);
  const most = share * Math.min(LAST - t.tick, (t.fuel / thirst(t)) * 60);
  const half = Math.max(t.shape.right, -t.shape.left);
  let best = -1;
  let least = Math.sqrt((t.px - stop.x) * (t.px - stop.x) + 2 * (t.py - stop.y) * (t.py - stop.y)) - 60;
  if (!t.on) least = Infinity;
  const edge = half + 40;
  for (let n = 0; n < f.x.length; n++) {
    const d = Math.sqrt((f.x[n]! - stop.x) * (f.x[n]! - stop.x) + 2 * (f.y[n]! - stop.y) * (f.y[n]! - stop.y)) + Math.max(0, edge - f.brink[n]!) * 3;
    if (d >= least || (close && !nearly(stop, f.x[n]!, f.y[n]!, t.shape.bottom)) || !keep(f.x[n]!, f.y[n]!) || tried.some((o) => Math.abs(f.x[o]! - f.x[n]!) < 60 && Math.abs(f.y[o]! - f.y[n]!) < 60)) continue;
    const up = overFloor(air, body, t.shape, f.x[n]!, f.y[n]!);
    if (up === null || flightTicks(airCost(reach, f.x[n]! + body.mx, f.y[n]! - t.shape.bottom - up + body.my)) > most || !standsOn(f, n, half, t.shape.bottom - t.shape.top)) continue;
    least = d;
    best = n;
  }
  if (best < 0) return false;
  tried.push(best);
  const fly = new Flyer(t, air, { until: COMBAT_TICKS, limit });
  return (yield* fly.go({ x: f.x[best]!, y: f.y[best]! - t.shape.bottom, floor: f.y[best]! }, 0)) && (yield* down(trip, f.x[best]!, best, null, true));
}
