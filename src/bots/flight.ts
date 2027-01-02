// A computer player in the air: which places it can fly to, and the flight there. The hands are those of the autopilot that works
// out planned routes (route/autopilot.ts), the way through the air comes from route/air.ts; live.ts decides where to go and when.

import { GRAVITY, SHELLS, SIGHT, THRUST_FUEL, THRUST_MASS, allied, fuelNow, groundOf, mapById, middleX } from '../sim/index';
import type { Combat } from '../sim/index';
import { PART_THRUSTER } from '../sim/constants';
import { cosDeg, sinDeg } from '../sim/fixed';
import { F_DEAD, F_DEBRIS, grounded, rigMass, rigTilt } from '../sim/physics';
import type { Shape } from '../sim/place';
import { airFrom, airCost, airSteps, airWay, clearAt, openAir } from '../route/air';
import type { Air, AirReach } from '../route/air';
import { brakes, fire, leanFor, setDown, steer, takeOff } from '../route/autopilot';
import type { Craft, Hands } from '../route/autopilot';
import { bodyOf } from '../route/fly';
import type { Body } from '../route/fly';
import { standsOn } from '../route/trip';
import { COL, floorsOf } from '../route/ways';
import type { Floors, Reach } from '../route/ways';

/** How somebody flies: speed and lean at most, how far rising and sinking may be off, and the share of the fuel in it that a flight may take. */
export interface Style { speed: number; lean: number; band: number; risks: number }

/** Places looked at between two pauses. */
const PLACES = 120;
/** From so far above a floor (and the room it needs) it sets itself down. */
const OVER = 24;
/** Off the ground it leans into its way once it has risen so far. */
const OFF = 16;
/** Over the place, and slow enough to go down: so far beside it, and so fast to the side, at most. */
const OVER_NEAR = 26;
const OVER_SPEED = 42;
/** The way ends with its lowest point so far above the floor. */
const LOW = 45;
/** Its speed on the way close to the ground, and higher up more. */
const SLOWEST = 170;
/** From higher above a floor than this it drops, and brakes late: hanging in the air is what costs fuel. */
const DEEP = 170;
const DROP_SPEED = 420;
/** Shells that hit within so many ticks are dodged, unless it is too late already. */
const SOON = 96;
const TOO_SOON = 15;
/** The furthest lean of a rig without side jets. */
const GYRO_LEAN = 20;
/** What a stretch of air costs beside the same stretch of road, for the choice of a place. */
const AIR_COST = 0.55;
/** Knocks against something on the way before it gives a flight up. */
const KNOCKS = 5;
/** Leaning further than this it does not burn, degrees. */
const TOO_FAR = 52;
/** So far to each side it looks for a floor when it has to come down. */
const NEAR_COLS = 34;

/** A flight: the corners of its way, x and y in turns, for the middle of the rig, and the floor on which it ends. */
export interface Flight {
  way: number[];
  x: number;
  floor: number;
  node: number;
  /** The corner it heads for, and where the stretch to it began. */
  k: number;
  sx: number;
  sy: number;
  from: number;
  until: number;
  startY: number;
  sinks: boolean;
  knocks: number;
  /** It comes down where it can, because it has to. */
  forced: boolean;
}

/** Ticks that a flight takes over so much air (`airCost`), about: measured. */
const flightTicks = (cost: number): number => 120 + cost * 0.26;

/** What it found: every place it can fly to, as the driving bots know theirs, and what is needed to go to one of them. */
export interface Sky { reach: Reach; ways: AirReach }

export class Wings {
  readonly body: Body;
  /** The furthest it leans. */
  readonly lean: number;
  private readonly half: number;
  private readonly tall: number;
  private readonly low: number;
  private air: Air | null = null;
  /** Flights that came to nothing: what it costs more to go there again. */
  readonly toll = new Map<number, number>();
  flight: Flight | null = null;

  constructor(shape: Shape, private readonly r: number, private readonly style: Style, jets: boolean) {
    // The gyro alone turns it back only slowly.
    if (!jets) this.style = { ...style, lean: Math.min(style.lean, GYRO_LEAN) };
    this.lean = this.style.lean;
    this.body = bodyOf(shape);
    this.half = Math.max(shape.right, -shape.left);
    this.tall = shape.bottom - shape.top;
    this.low = shape.bottom;
  }

  /** The rig as the autopilot sees it, by its middle. */
  craft(c: Combat, burning: boolean): Craft {
    const w = c.world;
    const j = w.rigCore[this.r]!;
    const t = -rigTilt(w, this.r);
    const { mx, my } = this.body;
    let n = 0;
    for (const p of c.runs.find((q) => c.rigOf[q.seat] === this.r)!.thrusters) if (w.jPart[p] === PART_THRUSTER && (w.jFlags[p]! & (F_DEAD | F_DEBRIS)) === 0) n++;
    return {
      x: w.jx[j]! + mx * cosDeg(t) - my * sinDeg(t), y: w.jy[j]! + mx * sinDeg(t) + my * cosDeg(t),
      vx: w.jvx[j]!, vy: w.jvy[j]!, lift: (n * THRUST_MASS) / (rigMass(w, this.r) * (w.gravity / GRAVITY)), g: w.gravity, burning,
    };
  }

  /** Fuel it takes to hang in the air for a tick. */
  private thirst(c: Combat): number { return (((rigMass(c.world, this.r) * (c.world.gravity / GRAVITY)) / THRUST_MASS) * THRUST_FUEL * 1.12) / 60; }

  /** All places that it can fly to from here with the fuel it has, some at a time. */
  *look(c: Combat, seat: number): Generator<void, Sky> {
    const ground = groundOf(c.before);
    const f = floorsOf(ground);
    const air = this.air ??= yield* airSteps(ground);
    yield;
    const { x, y } = this.craft(c, false);
    const { body } = this;
    const ticks = (fuelNow(c, seat) * this.style.risks) / this.thirst(c);
    // (As much air as `flightTicks` allows for so many ticks.)
    const most = Math.max(0, (ticks - flightTicks(0)) / (flightTicks(60) - flightTicks(0))) * 60;
    const ways = yield* airFrom(air, x, y, body.need, null, most);
    yield;
    const cost = new Float32Array(f.x.length).fill(Infinity);
    const fits = new Uint8Array(f.x.length).fill(1);
    for (let n = 0; n < f.x.length; n += 2) {
      if (n % PLACES === 0) yield;
      if (!standsOn(f, n, this.half, this.tall)) continue;
      const at = Math.min(airCost(ways, f.x[n]! + body.mx, f.y[n]! - body.need - OVER), airCost(ways, f.x[n]! + body.mx, f.y[n]! - body.need + 20));
      if (at > most) continue;
      cost[n] = at * AIR_COST + (this.toll.get(n) ?? 0);
    }
    return { reach: { floors: f, start: -1, cost, prev: new Int32Array(0), how: new Uint8Array(0), fits }, ways };
  }

  /** Off to one of these places. False: it cannot after all. */
  go(c: Combat, sky: Sky, node: number): boolean {
    const f = sky.reach.floors;
    const x = f.x[node]!;
    const floor = f.y[node]!;
    const { body } = this;
    const me = this.craft(c, false);
    const ex = x + body.mx;
    let ey = floor - body.need - OVER;
    if (airCost(sky.ways, ex, ey) === Infinity) ey = floor - body.need + 20;
    const way = airWay(sky.ways, me.x, me.y, ex, ey, body.need);
    if (!way) return false;
    // The way ends where there is room for it however it leans; upright, it comes in lower.
    way[way.length - 1] = floor - this.low + body.my - LOW;
    this.flight = { way, x, floor, node, k: Math.min(1, way.length / 2 - 1), sx: me.x, sy: me.y, from: c.tick, until: c.tick + flightTicks(airCost(sky.ways, ex, ey)) * 2 + 240, startY: me.y, sinks: false, knocks: 0, forced: false };
    return true;
  }

  /** A shell that will come down close by within the time it takes to get out of its way: where, or null. Every shell is told of once. */
  threat(c: Combat, seat: number): { x: number; y: number } | null {
    const w = c.world;
    const j = w.rigCore[this.r]!;
    const px = w.jx[j]!, py = w.jy[j]!;
    for (let i = 0; i < w.ns; i++) {
      if (w.shLive[i] === 0 || w.shId[i]! <= this.told) continue;
      const by = w.shOwner[i]!;
      const s = SHELLS[w.shKind[i]!]!;
      if (by === this.r || (by >= 0 && allied(c.before, seat, w.rigSeat[by]!)) || s.blastR === 0) continue;
      let x = w.shX[i]!, y = w.shY[i]!, vx = w.shVX[i]!, vy = w.shVY[i]!;
      if (Math.abs(px - x) > SIGHT || ((px - x) * vx < 0 && Math.abs(px - x) > 60)) continue;
      const near = s.blastR * 0.8 + 30;
      for (let t = 0; t < SOON; t += 3) {
        vx += (c.before.wind * s.drift) / 20;
        vy += (w.gravity * s.drop) / 20;
        x += vx / 20;
        y += vy / 20;
        const dx = x - px, dy = y - py;
        if (dx * dx + dy * dy > near * near) continue;
        if (t < TOO_SOON) break;
        this.told = w.shId[i]!;
        return { x: x + vx * 0.05, y };
      }
    }
    return null;
  }
  private told = -1;

  /** Up and aside, onto a floor close by, away from where the shell comes down; or straight up and down again. */
  dodge(c: Combat, from: { x: number; y: number }): void {
    const me = this.craft(c, false);
    const f = floorsOf(groundOf(c.before));
    const foot = me.y - this.body.my + this.low;
    const col = Math.floor(me.x / COL);
    const safe = c.ruin.next;
    let best = -1;
    let least = Infinity;
    for (let k = -13; k <= 13; k++) {
      const cc = col + k;
      if (cc < 0 || cc >= f.cols) continue;
      for (let n = f.first[cc]!; n < f.first[cc + 1]!; n++) {
        const x = f.x[n]!, y = f.y[n]!;
        if (Math.abs(y - foot) > 110 || x < safe.left + 60 || x > safe.right - 60 || y > safe.floor - 60 || f.brink[n]! < 60 || !standsOn(f, n, this.half, this.tall)) continue;
        const score = Math.abs(Math.abs(x - from.x) - 190) + Math.abs(y - foot) * 0.6 + ((x - me.x) * (from.x - me.x) > 0 ? 60 : 0);
        if (score < least && (!this.air || openAir(this.air, me.x, me.y - 40, x, y - this.body.need, this.body.need * 0.8))) { least = score; best = n; }
      }
    }
    const x = best >= 0 ? f.x[best]! : me.x - this.body.mx;
    const floor = best >= 0 ? f.y[best]! : foot;
    this.flight = { way: [me.x, me.y, x + this.body.mx, floor - this.low + this.body.my - 70], x, floor, node: best, k: 1, sx: me.x, sy: me.y, from: c.tick, until: c.tick + 320, startY: me.y, sinks: false, knocks: 0, forced: false };
  }

  /** The nearest floor on which it can come down from where it is: that is where it goes now. */
  land(c: Combat): void {
    const me = this.craft(c, false);
    const f = floorsOf(groundOf(c.before));
    // Nothing safe below: then a floor beside it or higher up, as long as there is fuel, else toward the middle of what is left.
    let n = this.floorNear(c, f, me, -10);
    if (n < 0) n = this.floorNear(c, f, me, -420);
    const area = c.ruin.next;
    const x = n >= 0 ? f.x[n]! : middleX(mapById(c.before.map), area);
    const floor = n >= 0 ? f.y[n]! : me.y - 100;
    this.flight = {
      way: [me.x, me.y, x + this.body.mx, floor - this.low - 50 + this.body.my], x, floor, node: n, k: 1, sx: me.x, sy: me.y,
      from: c.tick - 100, until: c.tick + 900, startY: me.y + 400, sinks: false, knocks: 0, forced: true,
    };
  }

  /** The floor that is easiest to get to in a straight line, at least so far below its feet; -1: none that will still be there. */
  private floorNear(c: Combat, f: Floors, me: Craft, least: number): number {
    const foot = me.y - this.body.my + this.low;
    const col = Math.floor((me.x + me.vx * 0.6) / COL);
    const safe = c.ruin.next;
    const now = c.ruin;
    let best = -1;
    let bestScore = Infinity;
    for (let k = -NEAR_COLS; k <= NEAR_COLS; k++) {
      const cc = col + k;
      if (cc < 0 || cc >= f.cols) continue;
      for (let n = f.first[cc]!; n < f.first[cc + 1]!; n++) {
        const down = f.y[n]! - foot;
        const x = f.x[n]!;
        // (What crumbles may be gone already: the list of floors is that from before the battle.)
        if (down < least || x < now.left || x > now.right || f.y[n]! > now.floor || (now.kind === 'crumble' && (x < safe.left || x > safe.right))) continue;
        const out = x < safe.left || x > safe.right || f.y[n]! > safe.floor - 40;
        const score = Math.abs(k) * COL + (down > 0 ? down * 0.35 : -down * 1.6) + (out ? 900 : 0) + (f.brink[n]! < 60 ? 150 : 0) + (standsOn(f, n, this.half, 0) ? 0 : 260);
        if (score < bestScore && (!this.air || openAir(this.air, me.x, me.y, x, f.y[n]! - this.body.need, this.body.need * 0.6))) { bestScore = score; best = n; }
        // (What lies below the first floor under its feet is out of reach.)
        if (down >= -10) break;
      }
    }
    return best;
  }

  /** What its hands do now. Null: the flight is over, it stands (or lies) on the ground. */
  fly(c: Combat, seat: number, burning: boolean): Hands | null {
    const hands = this.hands(c, seat, burning);
    // Leaning so far, or thrown over by a thruster that is gone, thrust only drives it into the ground: first upright.
    const tilt = rigTilt(c.world, this.r);
    return hands && (tilt > TOO_FAR || tilt < -TOO_FAR) ? { burn: false, lean: 0 } : hands;
  }

  private hands(c: Combat, seat: number, burning: boolean): Hands | null {
    const { body, style } = this;
    const air = this.air;
    const on = grounded(c.world, this.r);
    let t = this.flight;
    if (!t) return null;
    const me = this.craft(c, burning);
    const last = t.way.length / 2 - 1;
    const risen = t.startY - me.y;
    const off = !t.forced && c.tick < t.from + 90 && risen < OFF;
    if (on && !off) {
      if (t.sinks || t.forced) { this.flight = null; return null; }
      if (++t.knocks > KNOCKS) { this.dread(t.node); this.flight = null; return null; }
    }
    if (!t.forced && (c.tick > t.until || fuelNow(c, seat) < this.reserve(c, me))) {
      if (c.tick > t.until) this.dread(t.node);
      this.land(c);
      t = this.flight!;
    }
    if (off) return takeOff(me);
    const core = c.world.rigCore[this.r]!;
    const high = t.floor - (c.world.jy[core]! + this.low);
    if (t.forced && high > DEEP) {
      const way = t.x - c.world.jx[core]!;
      return { burn: fire(me, Math.min(DROP_SPEED, Math.sqrt(1.1 * brakes(me.lift, me.g) * (high - DEEP * 0.5))), 14), lean: leanFor(me, Math.max(-style.speed, Math.min(style.speed, way * 0.9)), style.lean) };
    }
    if (t.sinks) return setDown({ ...me, x: c.world.jx[core]! }, t.x, high);
    while (t.k < last && air && openAir(air, me.x, me.y, t.way[2 * t.k + 2]!, t.way[2 * t.k + 3]!, body.need * 0.96)) { t.k++; t.sx = me.x; t.sy = me.y; }
    const x = t.way[2 * t.k]!;
    const y = t.way[2 * t.k + 1]!;
    if (t.k < last && Math.abs(x - me.x) + Math.abs(y - me.y) < 40) { t.k++; t.sx = me.x; t.sy = me.y; return this.hands(c, seat, burning); }
    // Over the place: down. One that has to come down is less particular.
    const near = t.forced ? 40 : OVER_NEAR;
    if (t.k >= last && Math.abs(x - me.x) < near && Math.abs(me.vx) < (t.forced ? 60 : OVER_SPEED) && (t.forced || (y - me.y > -40 && y - me.y < 60))) { t.sinks = true; return setDown({ ...me, x: c.world.jx[core]! }, t.x, high); }
    const room = air ? Math.max(0, clearAt(air, me.x, me.y) - body.need) : 100;
    return steer(me, { x, y, stops: t.k >= last, speed: Math.min(style.speed, SLOWEST + room * 2.4), lean: style.lean, from: { x: t.sx, y: t.sy }, band: style.band });
  }

  /** Fuel it takes to come down from here, braking late, with some to spare. */
  reserve(c: Combat, me: Craft): number {
    const f = floorsOf(groundOf(c.before));
    const foot = me.y - this.body.my + this.low;
    const col = Math.max(0, Math.min(f.cols - 1, Math.floor(me.x / COL)));
    let deep = 700;
    for (let n = f.first[col]!; n < f.first[col + 1]!; n++) if (f.y[n]! > foot - 20) { deep = f.y[n]! - foot; break; }
    return this.thirst(c) * (15 + 4.2 * Math.sqrt(Math.max(0, deep) / (c.world.gravity / GRAVITY)));
  }

  private dread(node: number): void { if (node >= 0) this.toll.set(node, (this.toll.get(node) ?? 0) + 700); }
}
