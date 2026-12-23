// Driving a way (ways.ts) in a rehearsal, with an eye on what the rig does: the pilot looks every few ticks, drives on,
// hops where the way does, holds the rig upright when it leans, and brakes at the end. What it did is the plan:
// the battle repeats it exactly as long as nobody interferes.

import { COMBAT_TICKS, FUEL_HOLD_TICKS, FUEL_LEAN_DEGREES, GRAVITY, HOP_FULL_MASS, HOP_RELOAD, HOP_SPEED, THRUSTER_PUSH, fuelNow, startRehearsal, stepCombat } from '../sim/index';
import type { BuildOp, MatchState, Order, Rig } from '../sim/index';
import { atan2Deg, cosDeg, sinDeg } from '../sim/fixed';
import { grounded, rigMass, rigTilt } from '../sim/physics';
import { DROP, HOP, PUSH, WALK } from './ways';
import type { Way } from './ways';

/** Speed it counts on for a leap when there is room for a run-up: nearly that of the wheels. */
export const RUN_UP = 128;

/** It looks this often, in ticks. */
const LOOK = 6;

export interface Ride {
  /** The rig as built, where the battle starts. */
  rig: Rig;
  orders: Order[];
  /** Core and lie at every tick; it stays where the last entry says. */
  x: number[];
  y: number[];
  tilt: number[];
  air: boolean[];
  /** The tick from which it stands still. */
  still: number;
  alive: boolean;
  /** It lies on its side, or its Core is out, or it is still falling. */
  bad: boolean;
  broken: number;
  /** When things went wrong, or -1, and the node of the way from which it hopped last, or -1. */
  badAt: number;
  leapt: number;
}

export interface RideOptions {
  /** Drives no longer than this, and is looked after no longer than that. */
  drive: number;
  most: number;
  /** Holds the rig upright. */
  balance: boolean;
  /** There is room behind it to take a run-up. */
  runUp: boolean;
  /** From the Core down to the ground, and to its sides. */
  low: number;
  half: number;
  /** Another way to the same place, for when it ended up somewhere else. */
  again: (x: number, y: number) => Way | null;
}

/** What lifts a rig: its weight, and which way its thrusters push. */
export interface Jets { mass: number; facing: number[] }

/** The hop that lands on a place: the one that takes the least fuel, or null. */
export function hopTo(dx: number, dy: number, dir: number, vx: number, jets: Jets, fuel: number): { angle: number; power: number } | null {
  const lift = jets.mass > HOP_FULL_MASS ? HOP_FULL_MASS / jets.mass : 1;
  let best: { angle: number; power: number } | null = null;
  let bestScore = Infinity;
  for (let power = 40; power <= Math.min(100, fuel); power += 10) {
    for (let angle = 40; angle <= 85; angle += 5) {
      const v = (HOP_SPEED * lift * power) / 100;
      let ux = vx * dir + cosDeg(angle) * v;
      // The jets burn for some ticks while gravity already pulls.
      let uy = sinDeg(angle) * v - GRAVITY * 0.07;
      for (const f of jets.facing) {
        const g = dir > 0 ? f : 180 - f;
        const push = (THRUSTER_PUSH * power * Math.max(0, cosDeg(angle - g))) / jets.mass;
        ux += cosDeg(g) * push;
        uy += sinDeg(g) * push;
      }
      const under = uy * uy - 2 * GRAVITY * -dy;
      if (uy <= 0 || under <= 0 || ux <= 5) continue;
      const time = (uy + Math.sqrt(under)) / GRAVITY;
      const land = ux * time - dx * dir;
      if (land < 10 || land > 130) continue;
      // Over the lip with some air.
      const lipT = Math.max(0, dx * dir - 12) / ux;
      const lipUp = uy * lipT - (GRAVITY * lipT * lipT) / 2 + dy;
      if (dy < -10 && lipUp < 6) continue;
      const score = power + Math.abs(land - 45) * 0.4;
      if (score < bestScore) { bestScore = score; best = { angle: dir > 0 ? angle : 180 - angle, power }; }
    }
  }
  return best;
}

/** Bars that follow on each other become one. */
function join(orders: Order[]): Order[] {
  const out: Order[] = [];
  const last: Partial<Record<Order['t'], Order>> = {};
  for (const o of orders) {
    const p = last[o.t];
    if (p && 'len' in o && 'len' in p && p.at + p.len >= o.at && (o.t !== 'drive' || (p as typeof o).dir === o.dir) && (o.t !== 'tilt' || (p as typeof o).to === o.to)) {
      p.len = Math.max(p.len, o.at + o.len - p.at);
      continue;
    }
    const q = { ...o };
    out.push(q);
    last[o.t] = q;
  }
  return out;
}

export function* ride(state: MatchState, seat: number, build: BuildOp[], first: Way, opt: RideOptions): Generator<void, Ride> {
  const c = startRehearsal(state, seat, { build, orders: [] });
  yield;
  const w = c.world;
  const r = c.rigOf[seat]!;
  const core = w.rigCore[r]!;
  const run = c.runs[0]!;
  // It does not end before the pilot says so.
  run.lastEnd = Infinity;
  const jets: Jets = { mass: rigMass(w, r), facing: c.rigs[seat]!.parts.filter((p) => p.kind === 'thruster').map((p) => p.facing) };
  const orders: Order[] = [];
  const give = (o: Order): void => { run.orders.push({ ...o }); orders.push(o); };
  const out: Ride = { rig: c.rigs[seat]!, orders, x: [w.jx[core]!], y: [w.jy[core]!], tilt: [0], air: [false], still: 0, alive: true, bad: false, broken: 0, badAt: -1, leapt: -1 };
  let way = first;
  let last = way.x.length - 1;
  let asked = 0;
  const x0 = w.jx[core]!;
  let at = 0;
  let stopped = last <= 0;
  let stopAt = stopped ? 0 : -1;
  let hopped = -HOP_RELOAD;
  let lean = -1;
  let quiet = 0;
  let stuck = 0;
  let lost = 0;
  let airborne = 0;
  // Too near to the first edge to leap it from a standstill: back a little for a run-up.
  let firstHop = 1;
  while (firstHop <= last && way.how[firstHop] === WALK && firstHop < 5) firstHop++;
  let backing = opt.runUp && firstHop <= last && way.how[firstHop] === HOP;
  let lastX = x0;
  while (!c.done && c.tick < opt.most) {
    const t = c.tick;
    if (t % LOOK === 0) {
      const x = w.jx[core]!;
      const foot = w.jy[core]! + opt.low;
      const vx = w.jvx[core]!;
      const tiltNow = rigTilt(w, r);
      const on = grounded(w, r);
      airborne = on ? 0 : airborne + 1;
      // How far along the way it is.
      let near = Infinity;
      let to = at;
      for (let j = at; j <= Math.min(last, at + 14); j++) {
        const d = Math.abs(way.x[j]! - x) + 0.6 * Math.abs(way.y[j]! - foot) + (j - at) * 2;
        if (d < near) { near = d; to = j; }
      }
      at = to;
      lost = near > 150 && on ? lost + 1 : 0;
      if (!stopped && lost > 5 && asked < 2) {
        asked++;
        lost = 0;
        const other = opt.again(x, foot);
        if (other && other.x.length > 2) { way = other; last = way.x.length - 1; at = 0; out.leapt = -1; }
      }
      if (!stopped) {
        const dir: 1 | -1 = at < last ? (way.x[at + 1]! >= way.x[at]! ? 1 : -1) : way.x[last]! >= x ? 1 : -1;
        const kind = at < last ? way.how[at + 1]! : WALK;
        let go = true;
        // In good time before an edge that it cannot or will not go over in this battle.
        let ahead = -1;
        for (let j = at + 1; j <= Math.min(last, at + 9) && ahead < 0; j++) if (way.how[j] === HOP || way.how[j] === PUSH) ahead = j;
        const gap = ahead >= 0 ? (way.x[ahead - 1]! - x) * dir : Infinity;
        if (backing) {
          if (t > 130 || gap > 130 || tiltNow > 25 || tiltNow < -25 || (t > 40 && Math.abs(x - lastX) < 1)) backing = false;
          else { give({ t: 'drive', at: t, len: LOOK, dir: dir > 0 ? -1 : 1 }); go = false; }
        } else if (gap > 0 && gap < 70 + Math.abs(vx) * 0.5) {
          const over = way.how[ahead] === HOP && t + 40 >= hopped + HOP_RELOAD && hopTo(way.x[ahead]! - way.x[ahead - 1]!, way.y[ahead]! - way.y[ahead - 1]!, dir, Math.min(RUN_UP, Math.max(0, vx * dir) + gap * 1.6) * dir, jets, fuelNow(c, seat)) !== null;
          if (!over && (way.how[ahead] === HOP || (way.x[ahead - 1]! - x0) * dir > opt.half + 70)) stopped = true;
        }
        if (stopped || backing || !go) go = false;
        else if (at >= last && (way.x[last]! - x) * dir < 14 + Math.abs(vx) * 0.12) stopped = true;
        else if (t >= opt.drive || lost > 12) stopped = true;
        else if (kind === PUSH) {
          // The winch only helps those who have not moved since the start: otherwise next time.
          if ((x - x0) * dir > opt.half + 70 || t > 190) stopped = true;
        } else if (kind === HOP) {
          const ready = (x - way.x[at]!) * dir > -10;
          if (ready && on) {
            const h = t >= hopped + HOP_RELOAD ? hopTo(way.x[at + 1]! - x, way.y[at + 1]! - foot, dir, vx, jets, fuelNow(c, seat)) : null;
            if (h) { give({ t: 'hop', at: t, ...h }); hopped = t; out.leapt = at; } else if (t >= hopped + 60) { stopped = true; }
          } else if (ready && t < hopped + 90) go = true;
        } else if (kind === DROP && opt.balance && opt.half > 60 && on && t >= hopped + HOP_RELOAD && (x - way.x[at]!) * dir > -opt.half * 0.6 && fuelNow(c, seat) >= 40) {
          // A wide one would come to hang on the edge by its belly: it leaps off.
          give({ t: 'hop', at: t, angle: dir > 0 ? 55 : 125, power: 40 });
          hopped = t;
        } else if (on && t > hopped + 60 && Math.abs(x - lastX) < 1.2) {
          // Something holds it: one hop, or it is no use.
          if (++stuck > 12) {
            if (opt.balance && t >= hopped + HOP_RELOAD && fuelNow(c, seat) >= 45) { give({ t: 'hop', at: t, angle: dir > 0 ? 65 : 115, power: Math.min(65, fuelNow(c, seat)) }); hopped = t; stuck = 0; } else if (t > 150) stopped = true;
          }
        } else stuck = 0;
        if (stopped) {
          stopAt = t;
          // Braking hard throws a tall rig forward: it is held for a moment.
          if (opt.balance && Math.abs(vx) > 50 && on && fuelNow(c, seat) >= 10 && t >= lean) { give({ t: 'tilt', at: t, len: 60, to: 0 }); lean = t + 60; }
        }
        else if (go) give({ t: 'drive', at: t, len: LOOK, dir });
      }
      lastX = x;
      if (stopped && t > hopped + 80) give({ t: 'brace', at: t, len: LOOK });
      if (opt.balance && t >= lean) {
        // Along the slope while it stands, upright in the air.
        const i = Math.max(0, at - 1);
        const k = Math.min(last, at + 2);
        let slope = k > i && on ? atan2Deg(way.y[i]! - way.y[k]!, Math.abs(way.x[k]! - way.x[i]!) + 1) : 0;
        if (slope > 180) slope -= 360;
        if (k > i && way.x[k]! < way.x[i]!) slope = -slope;
        const off = tiltNow - (Math.abs(slope) < 40 ? slope : 0);
        if (airborne > 2 || off > 24 || off < -24) {
          const want = Math.abs(slope) < 12 || Math.abs(slope) >= 40 ? 0 : -Math.round(slope);
          const len = 40;
          const cost = Math.ceil(len / FUEL_HOLD_TICKS) + Math.ceil(Math.abs(want) / FUEL_LEAN_DEGREES);
          // Fuel for the next hop comes first, unless it is going over.
          let need = 0;
          for (let j = at + 1; j <= Math.min(last, at + 45) && !stopped; j++) if (way.how[j] === HOP) { need = 80; break; }
          if (fuelNow(c, seat) - cost >= (off > 55 || off < -55 ? 0 : need)) { give({ t: 'tilt', at: t, len, to: want }); lean = t + len; }
        }
      }
    }
    stepCombat(c);
    out.x.push(w.jx[core]!);
    out.y.push(w.jy[core]!);
    out.tilt.push(rigTilt(w, r));
    out.air.push(airborne > 0);
    if (w.rigAlive[r] === 0 || w.rigOut[r] !== 0) { out.badAt = c.tick; break; }
    const n = out.x.length - 1;
    const moved = Math.abs(out.x[n]! - out.x[n - 1]!) + Math.abs(out.y[n]! - out.y[n - 1]!);
    quiet = stopped && moved < 0.12 ? quiet + 1 : 0;
    if (quiet > 14) break;
    if (c.tick % 10 === 0) yield;
  }
  for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) if (w.bBroken[b] !== 0) out.broken++;
  out.alive = w.rigAlive[r] !== 0;
  const n = out.x.length - 1;
  const rolls = n > 0 && Math.abs(out.x[n]! - out.x[n - 1]!) + Math.abs(out.y[n]! - out.y[n - 1]!) > 0.4;
  const lies = Math.abs(out.tilt[n]!) > 60;
  out.bad = !out.alive || w.rigOut[r] !== 0 || lies || rolls;
  if (out.bad && out.badAt < 0) {
    // When it began to go over.
    out.badAt = n;
    for (let i = n; i > 0 && (Math.abs(out.tilt[i]!) > 45 || out.air[i]! || out.y[i]! < out.y[n]! - 60); i--) out.badAt = i;
  }
  out.still = Math.min(COMBAT_TICKS - 60, stopped ? Math.max(stopAt, quiet > 0 ? c.tick - quiet : c.tick) : c.tick);
  out.orders = join(orders).map((o) => ('len' in o ? { ...o, len: Math.max(LOOK, o.len) } : o));
  return out;
}
