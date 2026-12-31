// Flying, tried out in a rehearsal (trial.ts): an autopilot that takes off, leans to gain way, keeps clear of ground and roofs,
// brakes, and sets the rig down softly or keeps it hanging over a place. It has what a player has: thrusters that are on or off, and an
// angle to turn to. The way comes from air.ts, the hands are those of autopilot.ts.

import { COMBAT_TICKS, GRAVITY, flightOf, fuelTank } from '../sim/index';
import { cosDeg, sinDeg } from '../sim/fixed';
import { rigMass } from '../sim/physics';
import type { Shape } from '../sim/place';
import type { Miss } from './drive';
import { airCost, airFrom, airWay, clearAt, openAir } from './air';
import type { Air, AirReach } from './air';
import { setDown, steer, takeOff } from './autopilot';
import type { Craft } from './autopilot';
import { LOOK } from './trial';
import type { Trial } from './trial';

/** The middle of a rig, seen from its Core, and the room it needs to each side of it, however it leans. */
export interface Body { mx: number; my: number; need: number }

export function bodyOf(s: Shape): Body {
  const w = s.right - s.left;
  const h = s.bottom - s.top;
  return { mx: (s.left + s.right) / 2, my: (s.top + s.bottom) / 2, need: Math.max(w, h, Math.sqrt(w * w + h * h) * 0.86) / 2 + 8 };
}

/** Where it is to go: the Core over a place, on the floor there (`floor`) or hanging in the air. */
export interface Aim { x: number; y: number; floor: number | null }

/** How it flies: speed at most, and how far it leans at most. */
interface Style { speed: number; lean: number; band: number }
const STYLES: readonly Style[] = [
  { speed: 310, lean: 32, band: 14 },
  { speed: 170, lean: 22, band: 12 },
  { speed: 230, lean: 26, band: 26 },
  { speed: 100, lean: 15, band: 12 },
];

/** Speed it is reckoned to make on the whole, units per second, and ticks for getting up and down. */
const PACE = 190;
const UP_DOWN = 130;

/** So near counts as there, for one that hangs in the air. */
const HOVER_NEAR = 22;

export interface FlyOptions { until: number; limit: number }

/** Ticks it takes over so much air, about. */
export const flightTicks = (cost: number): number => (cost / PACE) * 60 + UP_DOWN;

/** What it burns in a second in the air, about. */
export function thirst(t: Trial): number {
  const f = flightOf(t.rig, t.c.world.gravity / GRAVITY);
  return f.seconds > 0 ? (fuelTank(t.rig) / f.seconds) * 1.12 : Infinity;
}

/** The height over a floor from which it sets itself down: where there is room for it. Null: nowhere. */
export function overFloor(a: Air, b: Body, s: Shape, x: number, floor: number): number | null {
  let best: number | null = null;
  let most = b.need * 0.8;
  for (let up = 30; up <= 170; up += 14) {
    const room = clearAt(a, x + b.mx, floor - s.bottom - up + b.my);
    if (room >= b.need) return up;
    if (room > most) { most = room; best = up; }
  }
  return best;
}

export class Flyer {
  private readonly body: Body;
  private readonly lift: number;
  why: Miss = 'way';
  /** Since when it has been hanging over its place. */
  there = 0;
  private lean = 0;
  private leanAt = -100;
  private burning = false;
  /** Bars so far: the more, the calmer it flies. */
  private bars = 0;

  constructor(private readonly t: Trial, private readonly air: Air, private readonly opt: FlyOptions) {
    this.body = bodyOf(t.shape);
    this.lift = flightOf(t.rig, t.c.world.gravity / GRAVITY).lift / rigMass(t.c.world, t.r);
  }

  /** The middle of the rig as it lies now. */
  private get x(): number { const { t, body } = this; return t.px + body.mx * cosDeg(t.lean) - body.my * sinDeg(t.lean); }
  private get y(): number { const { t, body } = this; return t.py + body.mx * sinDeg(t.lean) + body.my * cosDeg(t.lean); }
  /** As the autopilot sees it, by the middle of the rig. */
  private get craft(): Craft {
    const { t } = this;
    return { x: this.x, y: this.y, vx: t.vx, vy: t.vy, lift: this.lift, g: t.c.world.gravity, burning: this.burning };
  }

  /** Flies there, in one style after the other. True: it stands, or hangs, there. */
  *go(aim: Aim, wait: number): Generator<void, boolean> {
    const { t, body, air } = this;
    const from = t.mark();
    const up = aim.floor === null ? 0 : overFloor(air, body, t.shape, aim.x, aim.floor);
    if (up === null) { this.why = 'place'; return false; }
    const ex = aim.x + body.mx;
    const ey = aim.y - up + body.my;
    if (aim.floor === null && clearAt(air, ex, ey) < body.need * 0.55) { this.why = 'place'; return false; }
    const reach: AirReach = yield* airFrom(air, this.x, this.y, body.need, { x: ex, y: ey });
    t.work += 6000;
    const way = airWay(reach, this.x, this.y, ex, ey, body.need);
    if (!way) { this.why = 'way'; return false; }
    const ticks = flightTicks(airCost(reach, ex, ey));
    if (t.tick + ticks * 0.6 > this.opt.until) { this.why = 'time'; return false; }
    for (let k = 0; k < STYLES.length; k++) {
      if (k > 0) { t.back(from); if (t.work > this.opt.limit) return false; }
      this.lean = 0; this.leanAt = -100; this.burning = false; this.bars = 0;
      if (yield* this.fly(way, aim, STYLES[k]!, wait, ticks * 3 + 200)) return true;
      if (this.why === 'time' && k > 0) return false;
    }
    return false;
  }

  /** Goes on hanging where it is, to the end of the battle. False: it does not last that long. */
  *hang(aim: Aim): Generator<void, boolean> {
    const { t, body } = this;
    const broken = t.broken;
    this.burning = true;
    while (t.tick < COMBAT_TICKS) {
      if (this.lost(broken, COMBAT_TICKS)) return false;
      const hands = steer(this.craft, { x: aim.x + body.mx, y: aim.y + body.my, stops: true, speed: 100, lean: 14 });
      yield* this.look(hands.burn, hands.lean);
    }
    return true;
  }

  /** The next look: thrusters on or off, and leaning so far. */
  private *look(burn: boolean, lean: number): Generator<void> {
    const { t } = this;
    if (burn && t.tick < COMBAT_TICKS) t.give({ t: 'burn', at: t.tick, len: LOOK });
    if (burn !== this.burning) { this.burning = burn; if (burn) this.bars++; }
    // Not every little change of the angle: the longer it flies, the fewer.
    const calm = this.bars < 25 ? 12 : 24;
    if (Math.abs(lean - this.lean) >= 5 && (t.tick >= this.leanAt + calm || (lean === 0 && Math.abs(this.lean) > 12))) {
      this.lean = Math.round(lean / 3) * 3 + 0;
      this.leanAt = t.tick;
      this.bars++;
    }
    if (this.lean !== 0 && t.tick < COMBAT_TICKS && t.tick >= t.busy) t.give({ t: 'tilt', at: t.tick, len: LOOK, to: this.lean });
    for (let k = 0; k < LOOK; k++) if (t.step()) yield;
  }

  /** `until`: when it is too late for what it is at. */
  private lost(broken: number, until: number): boolean {
    const { t } = this;
    if (!t.whole || t.c.done || t.broken > broken || Math.abs(t.lean) > 75) { this.why = 'fall'; return true; }
    if (t.fuel < 2) { this.why = 'fuel'; return true; }
    if (t.tick >= until) { this.why = 'time'; return true; }
    return t.work > this.opt.limit;
  }

  private *fly(way: readonly number[], aim: Aim, style: Style, wait: number, most: number): Generator<void, boolean> {
    const { t, body, air } = this;
    const broken = t.broken;
    const end = t.tick + most;
    const last = way.length / 2 - 1;
    const startY = t.py;
    const stood = t.on;
    let k = Math.min(1, last);
    let bumps = 0;
    let there = -1;
    for (;;) {
      // (Once it hangs there it has all the time that it was told to stay, up to the end of the battle.)
      if (there >= 0 && t.tick >= Math.min(there + wait, COMBAT_TICKS)) return true;
      if (this.lost(broken, there < 0 ? this.opt.until : COMBAT_TICKS)) return false;
      if (there < 0 && t.tick > end) { this.why = 'way'; return false; }
      const { x, y } = this;
      while (k < last && openAir(air, x, y, way[2 * k + 2]!, way[2 * k + 3]!, body.need * 0.96)) k++;
      const dx = way[2 * k]! - x;
      const dy = way[2 * k + 1]! - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (k < last && d < 30) { k++; continue; }
      const risen = startY - t.py;
      const off = stood && risen < 40 && there < 0 && t.tick < end - most + 90;
      if (k === last && !off) {
        const flat = Math.abs(dx) < (aim.floor === null ? HOVER_NEAR - 6 : 13) && Math.abs(t.vx) < 26;
        if (aim.floor !== null && flat && dy > -40) return yield* this.down(aim, broken);
        if (aim.floor === null && flat && Math.abs(dy) < HOVER_NEAR - 4 && Math.abs(t.vy) < 45) {
          if (there < 0) { there = t.tick; this.there = there; if (wait <= 0) return true; }
        }
      }
      const room = Math.max(0, clearAt(air, x, y) - body.need);
      const hands = off ? takeOff(this.craft) : steer(this.craft, {
        x: way[2 * k]!, y: way[2 * k + 1]!, stops: k === last, speed: Math.min(style.speed, 140 + room * 2.6), lean: style.lean, from: { x: way[2 * k - 2]!, y: way[2 * k - 1]! },
        band: this.bars > 60 ? style.band * 1.8 : style.band,
      });
      yield* this.look(hands.burn, hands.lean);
      // Knocking against something is not flying.
      if (t.on && !off && ++bumps > 4) { this.why = 'way'; return false; }
    }
  }

  /** Straight down onto the floor, softly. */
  private *down(aim: Aim, broken: number): Generator<void, boolean> {
    const { t } = this;
    const floor = aim.floor!;
    for (let k = 0; k < 90; k++) {
      if (this.lost(broken, this.opt.until)) return false;
      const h = floor - t.foot;
      if (t.on && h < 30) break;
      const hands = setDown({ ...this.craft, x: t.px }, aim.x, h);
      yield* this.look(hands.burn, hands.lean);
    }
    if (!t.on) { this.why = 'place'; return false; }
    for (let k = 0, still = 0; k < 14 && still < 2; k++) {
      yield* this.look(false, 0);
      still = t.on && Math.abs(t.vx) + Math.abs(t.vy) < 4 ? still + 1 : 0;
    }
    if (!t.whole || t.broken > broken || Math.abs(t.lean) > 45) { this.why = 'fall'; return false; }
    return true;
  }
}
