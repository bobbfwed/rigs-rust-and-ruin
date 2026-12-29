// The host's check of a plan, and every browser's check of the plans it receives. A plan comes from
// another computer and may be anything: it is rebuilt from known fields only, and never makes this throw.

import {
  BAR_MIN, BUILD_OPS_MAX, COMBAT_TICKS, DOME_TICKS, FLAK_TICKS, FUSE_MAX, GYRO_TICKS, HOP_RELOAD, ORDERS_MAX, PARTS, STOPS_MAX, partIndex,
} from './constants';
import { GEAR_NAMES, applyBuild, gearOf, isGear, isJointKey, isMaterial, isPart, partName } from './build';
import type { BuildOp, MatchState, Order, Plan, Refusal, Stop } from './types';

/** `notes`: what was left out or changed, in words for the player. */
export type PlanCheck = { ok: true; value: Plan; notes: string[] } | Refusal;

const refuse = (code: string, message: string): Refusal => ({ ok: false, code, message });
const UNREADABLE = refuse('BAD_PLAN', 'This plan could not be read.');

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > -1e6 && x < 1e6;
const seconds = (ticks: number): string => `${Math.round(ticks / 6) / 10} s`;

/** An angle as whole degrees from 0 to 359. */
export function wholeAngle(a: number): number {
  return ((Math.round(a) % 360) + 360) % 360;
}
/** The way from one angle to another, -180 to 179. */
export function turnBetween(from: number, to: number): number {
  return ((((to - from + 180) % 360) + 360) % 360) - 180;
}
/** The angle a weapon really gets: as near to `angle` as its arc around `facing` lets it turn. */
export function inArc(angle: number, facing: number, arc: number): number {
  const turn = turnBetween(facing, angle);
  return wholeAngle(facing + Math.max(-arc, Math.min(arc, turn)));
}

/**
 * In a live battle a gun swings over to the side that is aimed at: the middle of its arc is then the mirror image of its
 * facing on the rig. (Opponents come from both sides, and nobody can go back to building.) `tilt` as `rigTilt`.
 */
export function swungOver(facing: number, tilt: number, angle: number): number {
  const own = facing + tilt;
  const over = 180 - facing + tilt;
  return Math.abs(turnBetween(over, angle)) < Math.abs(turnBetween(own, angle)) ? over : own;
}

/** One change to a rig from outside, rebuilt from known fields only; null if it is none. Whether it is allowed is for `applyBuild` to say. */
export function readBuildOp(x: unknown): BuildOp | null {
  if (!isObj(x)) return null;
  const { a, b, at } = x;
  switch (x.t) {
    case 'beam': return isJointKey(a) && isJointKey(b) && isMaterial(x.mat) ? { t: 'beam', a, b, mat: x.mat } : null;
    case 'cut': return isJointKey(a) && isJointKey(b) ? { t: 'cut', a, b } : null;
    case 'split': return isJointKey(a) && isJointKey(b) && isJointKey(at) ? { t: 'split', a, b, at } : null;
    case 'part': return isJointKey(at) && isPart(x.kind) && isNum(x.facing) ? { t: 'part', at, kind: x.kind, facing: wholeAngle(x.facing) } : null;
    case 'unpart': return isJointKey(at) ? { t: 'unpart', at } : null;
    case 'mend':
      if (!isJointKey(a)) return null;
      if (b === undefined) return { t: 'mend', a };
      return isJointKey(b) ? { t: 'mend', a, b } : null;
    case 'mendCore': return { t: 'mendCore' };
    case 'tune': return x.what === 'engine' || x.what === 'tread' ? { t: 'tune', what: x.what } : null;
    case 'gear': return isGear(x.to) ? { t: 'gear', to: x.to } : null;
    default: return null;
  }
}

function readOrder(x: unknown): Order | null {
  if (!isObj(x) || !isNum(x.at)) return null;
  const at = Math.round(x.at);
  if (at < 0 || at >= COMBAT_TICKS) return null;
  const angle = isNum(x.angle) ? wholeAngle(x.angle) : null;
  const power = isNum(x.power) ? Math.max(1, Math.min(100, Math.round(x.power))) : null;
  // A bar that runs past the end is cut off there.
  const len = isNum(x.len) ? Math.min(COMBAT_TICKS - at, Math.max(BAR_MIN, Math.round(x.len))) : null;
  switch (x.t) {
    case 'drive': return len !== null && (x.dir === 1 || x.dir === -1) ? { t: 'drive', at, len, dir: x.dir } : null;
    case 'brace': return len !== null ? { t: 'brace', at, len } : null;
    case 'hop': {
      if (angle === null || power === null) return null;
      const spin = isNum(x.spin) ? Math.max(-100, Math.min(100, Math.round(x.spin))) : 0;
      return spin === 0 ? { t: 'hop', at, angle, power } : { t: 'hop', at, angle, power, spin };
    }
    case 'tilt': return len !== null && isNum(x.to) ? { t: 'tilt', at, len, to: Math.max(-90, Math.min(90, Math.round(x.to))) + 0 } : null;
    case 'level': return { t: 'level', at };
    case 'burn': return len !== null ? { t: 'burn', at, len } : null;
    case 'guard': return len !== null && isJointKey(x.part) ? { t: 'guard', at, len, part: x.part } : null;
    case 'overcharge': return angle !== null ? { t: 'overcharge', at, angle } : null;
    case 'fire': {
      if (angle === null || power === null || !isJointKey(x.part)) return null;
      if (x.fuse === undefined) return { t: 'fire', at, part: x.part, angle, power };
      return isNum(x.fuse) ? { t: 'fire', at, part: x.part, angle, power, fuse: Math.max(1, Math.min(FUSE_MAX, Math.round(x.fuse))) } : null;
    }
    default: return null;
  }
}

/** The places a player clicked, for that player's own screen: whole numbers, and no more than a route may have. Null: unreadable. */
function readStops(x: unknown): Stop[] | null {
  if (!Array.isArray(x)) return null;
  const out: Stop[] = [];
  for (const s of (x as unknown[]).slice(0, STOPS_MAX)) {
    if (!isObj(s) || !isNum(s.x) || !isNum(s.y) || !isNum(s.wait)) return null;
    out.push({ x: Math.round(s.x) + 0, y: Math.round(s.y) + 0, wait: Math.max(0, Math.min(COMBAT_TICKS, Math.round(s.wait))) + 0 });
  }
  return out;
}

const RANK: Readonly<Record<Order['t'], number>> = { drive: 0, brace: 1, tilt: 2, level: 3, hop: 4, burn: 5, guard: 6, fire: 7, overcharge: 8 };
function before(a: Order, b: Order): number {
  const pa = 'part' in a ? a.part : 0;
  const pb = 'part' in b ? b.part : 0;
  return a.at - b.at || RANK[a.t] - RANK[b.t] || pa - pb;
}

/**
 * Judges a plan from outside: the build must be legal, the orders in order. Orders without their part are left out. Whether there
 * is fuel for what is planned does not matter here: what cannot be done at its moment does not happen.
 */
export function checkPlan(state: MatchState, seat: number, plan: unknown): PlanCheck {
  const rig = state.rigs[seat];
  // A player who is out may hand in an empty plan (a bet, for example, travels with it).
  if (rig && !rig.alive && isObj(plan) && Array.isArray(plan.build) && Array.isArray(plan.orders) && plan.build.length + plan.orders.length === 0) {
    return { ok: true, value: { build: [], orders: [] }, notes: [] };
  }
  if (!rig || !rig.alive || state.over) return refuse('OUT', 'This rig is out of the match.');
  if (!isObj(plan) || !Array.isArray(plan.build) || !Array.isArray(plan.orders)) return UNREADABLE;
  if (plan.build.length > BUILD_OPS_MAX) return refuse('PLAN_TOO_LONG', 'This plan has too many steps.');
  if (plan.orders.length > ORDERS_MAX) return refuse('PLAN_TOO_LONG', 'This plan has too many orders.');
  const build: BuildOp[] = [];
  for (const raw of plan.build as unknown[]) {
    const op = readBuildOp(raw);
    if (!op) return UNREADABLE;
    build.push(op);
  }
  const built = applyBuild(state, seat, build);
  if (!built.ok) return built;
  // (Only "off" is ever said; anything else means on.)
  const auto = plan.auto === false ? { auto: false as const } : {};
  // In a live match everything else is done by hand, in the battle.
  if (state.live) return { ok: true, value: { build, orders: [], ...auto }, notes: [] };
  const stops = plan.stops === undefined ? [] : readStops(plan.stops);
  if (!stops) return UNREADABLE;
  const parts = new Map(built.value.parts.map((p) => [p.at, p]));

  const notes = new Set<string>();
  const orders: Order[] = [];
  const gear = gearOf(built.value);
  for (const raw of plan.orders as unknown[]) {
    // Ejecting was an order once; now it is done by hand (LiveAct).
    if (isObj(raw) && raw.t === 'eject') continue;
    const o = readOrder(raw);
    if (!o) return UNREADABLE;
    if (o.t === 'fire' || o.t === 'guard') {
      const part = parts.get(o.part);
      if (!part) { notes.add('Orders for a part that is gone were left out.'); continue; }
      const row = PARTS[partIndex(part.kind)]!;
      const fits = o.t === 'fire' ? row.shell !== undefined : part.kind === 'flak' || part.kind === 'dome';
      if (!fits) { notes.add('Orders for a part that has been replaced were left out.'); continue; }
      if (o.t === 'fire') {
        const angle = inArc(o.angle, part.facing, row.arc);
        if (angle !== o.angle) notes.add(`The ${partName(part.kind)} cannot turn that far: it aims as near as it can.`);
        o.angle = angle;
      }
    }
    orders.push(o);
  }
  orders.sort(before);

  let driving = 0;
  let braced = 0;
  let hop = -HOP_RELOAD;
  let tilting = 0;
  let burning = 0;
  let level = -Infinity;
  let surges = 0;
  const ready = new Map<number, number>();
  const onFor = new Map<number, number>();
  for (const o of orders) {
    if (o.t === 'drive') {
      if (o.at < driving) return refuse('OVERLAP', 'Two bars of the same kind overlap.');
      driving = o.at + o.len;
    } else if (o.t === 'brace') {
      // (Over a drive it may lie: the rig stands still for that long.)
      if (o.at < braced) return refuse('OVERLAP', 'Two bars of the same kind overlap.');
      braced = o.at + o.len;
    } else if (o.t === 'tilt') {
      if (o.at < tilting) return refuse('OVERLAP', 'Two bars of the same kind overlap.');
      tilting = o.at + o.len;
    } else if (o.t === 'level') {
      if (gear.reload === 0) {
        // Gyro and jets do one thing at a time: a lean or this.
        if (o.at < tilting) return refuse('OVERLAP', `The ${GEAR_NAMES[gear.id]} would still be busy at that moment.`);
        tilting = Math.min(COMBAT_TICKS, o.at + GYRO_TICKS);
      } else if (o.at < level + gear.reload) return refuse('RELOAD', `The ${GEAR_NAMES[gear.id]} need ${seconds(gear.reload)} from one go to the next.`);
      level = o.at;
    } else if (o.t === 'burn') {
      if (o.at < burning) return refuse('OVERLAP', 'Two bars of the same kind overlap.');
      burning = o.at + o.len;
    } else if (o.t === 'hop') {
      if (o.at < hop + HOP_RELOAD) return refuse('RELOAD', `The jets need ${seconds(HOP_RELOAD)} between two hops.`);
      hop = o.at;
    } else if (o.t === 'fire') {
      const part = parts.get(o.part)!;
      if (o.at < (ready.get(o.part) ?? 0)) return refuse('RELOAD', `The ${partName(part.kind)} needs ${seconds(PARTS[partIndex(part.kind)]!.reload)} between two shots.`);
      ready.set(o.part, o.at + PARTS[partIndex(part.kind)]!.reload);
    } else if (o.t === 'guard') {
      const kind = parts.get(o.part)!.kind;
      if (o.at < (ready.get(o.part) ?? 0)) return refuse('OVERLAP', 'Two bars of the same kind overlap.');
      ready.set(o.part, o.at + o.len);
      const total = (onFor.get(o.part) ?? 0) + o.len;
      const most = kind === 'dome' ? DOME_TICKS : FLAK_TICKS;
      if (total > most) return refuse('GUARD', `The ${partName(kind)} can be on for ${seconds(most)} in one battle.`);
      onFor.set(o.part, total);
    } else if (++surges > 1) return refuse('ONCE', 'The Core can be overcharged once in a battle.');
  }
  return { ok: true, value: { build, orders, ...(stops.length > 0 ? { stops } : {}), ...auto }, notes: [...notes] };
}

