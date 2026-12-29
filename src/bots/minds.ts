// How the foes and friends of a mission behave (`Mind` in sim/missions/types.ts). Each looks about ten times a second and acts by live
// acts, like a player. They are simpler than the computer players of a match, and on purpose: a player is to be able to see what such a rig
// does and use it. They aim at where somebody is, not where they will be (unless `slack` is under 2), and err by as much as the mission says.

import {
  CELL, GEAR_GYRO, GRAVITY, HOP_FULL_MASS, HOP_RELOAD, HOP_SPEED, PARTS, PLAYER, SHELLS, allied, combatTicks, coreState, flies, fuelMost, fuelNow, guardLeft, loaded, mindOf, missionOf, partIndex, shellIndex, shellPath, swungOver, turnBetween, wholeAngle,
} from '../sim/index';
import type { Combat, LiveAct, MatchState, Mind } from '../sim/index';
import { atan2Deg, cosDeg, hash3, sinDeg } from '../sim/fixed';
import { F_DEAD, F_DEBRIS, grounded, jointOf, rigMass, rigTilt } from '../sim/physics';
import type { World } from '../sim/physics';
import { shapeOf } from '../sim/place';
import { surfaceBelow } from '../sim/terrain';
import { steer, takeOff } from '../route/autopilot';
import type { Hands } from '../route/autopilot';
import { isGun } from './builder';
import { Wings } from './flight';
import { LiveBot, nearest, powerFor } from './live';
import type { BotLevel } from './plan';

/** Asked once per tick of a battle, before the tick is computed. */
export interface MindPilot { think(c: Combat): LiveAct[] }

/** Ticks between two looks. */
const LOOK = 6;
/** From noticing somebody to the first shot. */
const REACTS = 45;
/** Angles above the straight line that it tries, the flattest first, and so many flights a look: they are what takes time. */
const LOBS = [3, 7, 12, 18, 26, 35, 45, 56, 67, 76];
const FLIGHTS = 2;
/** With less slack than this it aims at where the other one will be, but no further ahead than so many units. */
const LEADS = 2;
const LEAD_MOST = 260;
/** Nobody in reach of any gun: it tries again after this time. */
const HOPELESS = 40;
/** Leaning more than this it neither drives nor shoots. */
const LIES = 60;
/** A turret that leans more than this does not stand level any more (`crooked`). */
const CROOKED = 10;
/** Within this of the place it is sent to a traveller waits for nobody any more. */
const LAST_WAY = 400;
/** It is there once it is so near. */
const THERE = 24;
/** A chaser with guns stops this far from the other one, if the mission does not say how far. */
const STAND_OFF = 200;
/** A step down of more than this, or ground that falls away that much below a slope of 50 degrees, is a cliff. */
const STEP_DOWN = 60;
const STEEP = 1.2;
/** It is held when it has got no further than this in so many ticks of driving. */
const HELD_WAY = 12;
const HELD_TICKS = 45;
/** What holds it is looked for so far in front of it; higher than this no hop gets it up. */
const WALL_NEAR = 70;
const WALL_MOST = 75;
/** It backs off for so long to take a run-up, and longer every time that was in vain. */
const BACKS = 40;
/** A patrol that has tried so often to get past something turns round. */
const TRIES = 5;
/** How it flies: speed, lean, how far rising and sinking may be off. (`risks` is not used here.) */
const STYLE = { speed: 210, lean: 34, band: 16, risks: 0.75 };
/** A flier passes a stop at this distance, gives it up after so long, and has left the ground when it is so far above it. */
const PASSES = 55;
const GIVES_UP = 900;
const OFF = 40;
/** Rested enough to go up again: this much fuel, or nearly a full tank if that is less. */
const RESTED = 200;

type Shooter = { range: number; slack: number; every: number; crooked?: number };
interface Mark { seat: number; x: number; y: number; vx: number; vy: number; far: number }

/** The nearest rig of the other side that it is to fight (`FoeDef.aims`), no further away than `range`. */
function nearestFoe(c: Combat, seat: number, range: number): Mark | null {
  const w = c.world;
  const defs = missionOf(c.before)?.foes ?? [];
  const own = defs[seat - 1];
  let aims = own?.friend ? undefined : own?.aims;
  if (aims === 'ward' && !defs.some((f, i) => f.ward && w.rigAlive[c.rigOf[i + 1]!] !== 0)) aims = undefined;
  const me = w.rigCore[c.rigOf[seat]!]!;
  let best: Mark | null = null;
  for (let s = 0; s < c.rigOf.length; s++) {
    const r = c.rigOf[s]!;
    if (r < 0 || w.rigAlive[r] === 0 || allied(c.before, seat, s)) continue;
    if ((aims === 'player' && s !== PLAYER) || (aims === 'ward' && !defs[s - 1]?.ward)) continue;
    const j = w.rigCore[r]!;
    const dx = w.jx[j]! - w.jx[me]!, dy = w.jy[j]! - w.jy[me]!;
    const far = Math.sqrt(dx * dx + dy * dy);
    if (far <= range && (!best || far < best.far)) best = { seat: s, x: w.jx[j]!, y: w.jy[j]!, vx: w.jvx[j]!, vy: w.jvy[j]!, far };
  }
  return best;
}

/** Whether what is known of the outline of the piece that holds a Core is of this moment. (Not before the first tick, nor just after it broke.) */
function outlined(w: World, core: number): boolean {
  const b = w.jBody[core]!;
  return w.tick > 0 && w.bodyX0[b]! <= w.jx[core]! && w.bodyX1[b]! >= w.jx[core]! && w.bodyY1[b]! >= w.jy[core]!;
}
/** How far a rig reaches to one side, and down. (What has come off it does not count, as it does in the box of the whole rig.) */
function frontOf(w: World, r: number, dir: number): number {
  const core = w.rigCore[r]!;
  const own = outlined(w, core);
  return dir > 0 ? (own ? w.bodyX1[w.jBody[core]!]! : w.rigX1[r]!) : own ? w.bodyX0[w.jBody[core]!]! : w.rigX0[r]!;
}
function footOf(w: World, r: number): number {
  const core = w.rigCore[r]!;
  return outlined(w, core) ? w.bodyY1[w.jBody[core]!]! : w.rigY1[r]!;
}

/** One gun after the other at the nearest of the other side, no more than one shot in `every` seconds. */
class Guns {
  private noticed = -1;
  private next = 0;
  private gun = 0;
  /** The angle it tries now, and how many it has tried in vain. */
  private lob = 0;
  private vain = 0;

  constructor(private readonly seat: number, private readonly how: Shooter) {}

  /** Up to `slack` to each side: drawn from the seed of the mission and the tick, so that the same try goes the same way. */
  private err(c: Combat, what: number): number {
    return ((hash3(c.before.seed, c.tick, this.seat * 16 + what) / 4294967295) * 2 - 1) * this.how.slack;
  }

  shoot(c: Combat, acts: LiveAct[]): void {
    const foe = nearestFoe(c, this.seat, this.how.range);
    if (!foe) { this.noticed = -1; return; }
    if (this.noticed < 0) { this.noticed = c.tick; this.next = Math.max(this.next, c.tick + REACTS); }
    if (c.tick < this.next) return;
    const w = c.world;
    const r = c.rigOf[this.seat]!;
    const tilt = rigTilt(w, r);
    if (tilt > LIES || tilt < -LIES) return;
    // (Under water its guns are silent: whoever has sunk it is not to be shot at from down there.)
    if (c.ruin.kind === 'flood' && w.jy[w.rigCore[r]!]! > c.ruin.floor) return;
    const guns = c.rigs[this.seat]!.parts.filter((p) => isGun(p.kind) && loaded(c, this.seat, p.at) >= 1);
    if (guns.length === 0) return;
    for (let flights = 0; flights < FLIGHTS;) {
      const gun = guns[this.gun % guns.length]!;
      const row = PARTS[partIndex(gun.kind)]!;
      const kind = shellIndex(row.shell!);
      const s = SHELLS[kind]!;
      const j = jointOf(w, r, gun.at);
      const x = w.jx[j]!, y = w.jy[j]!;
      const muzzle = row.r + 3;
      const flat = s.drop < 0.1;
      const good = 25 + s.blastR * 0.4;
      /** A flight at `lob` degrees above the straight line to a point, or null if it does not get there. */
      const fly = (tx: number, ty: number): { angle: number; power: number; ticks: number } | null => {
        const straight = atan2Deg(y - ty, tx - x);
        const angle = wholeAngle(straight + (flat ? 0 : tx >= x ? LOBS[this.lob]! : -LOBS[this.lob]!));
        if (Math.abs(turnBetween(swungOver(gun.facing, tilt, angle), angle)) > row.arc) return null;
        const power = flat ? 100 : Math.round(powerFor(angle, tx - x, ty - y, c.before.wind * s.drift, GRAVITY * s.drop, s.speed, s.life, muzzle));
        if (power < 8 || power > 100) return null;
        flights++;
        // (The ground of this moment, holes and all.)
        const path = shellPath(w.terrain!, c.before.wind, kind, x + cosDeg(angle) * muzzle, y - sinDeg(angle) * muzzle, angle, power).points;
        const { miss, ticks } = nearest(path, tx, ty);
        return miss <= good ? { angle, power, ticks } : null;
      };
      let shot = fly(foe.x, foe.y);
      if (shot && this.how.slack < LEADS) {
        const t = shot.ticks / 60;
        const ahead = (v: number): number => Math.max(-LEAD_MOST, Math.min(LEAD_MOST, v * t));
        shot = fly(foe.x + ahead(foe.vx), foe.y + ahead(foe.vy)) ?? shot;
      }
      if (shot) {
        // (Of the angle alone one would not notice much: near 45 degrees a shell comes down in the same place.)
        const angle = wholeAngle(shot.angle + Math.round(this.err(c, 7)));
        const power = Math.max(1, Math.min(100, Math.round(shot.power * (1 + this.err(c, 8) / 100))));
        acts.push({ t: 'fire', part: gun.at, angle, power, ...(s.split > 0 ? { fuse: Math.max(12, Math.round(shot.ticks * 0.75)) } : {}) });
        const every = this.how.crooked !== undefined && Math.abs(tilt) > CROOKED ? this.how.crooked : this.how.every;
        this.next = c.tick + Math.max(1, Math.round(every * 60));
        // (What worked is where it begins next time.)
        this.gun++;
        this.vain = 0;
        return;
      }
      this.lob = flat ? this.lob : (this.lob + 1) % LOBS.length;
      if (++this.vain >= (flat ? 1 : LOBS.length)) {
        this.vain = 0;
        this.lob = 0;
        // All guns in vain: a pause.
        if (++this.gun % guns.length === 0) { this.next = c.tick + HOPELESS; return; }
      }
    }
  }
}

/** Domes and flak guns are on while a shell of the other side comes near. */
class Watch {
  private until = -1;
  constructor(private readonly seat: number) {}

  guard(c: Combat, acts: LiveAct[]): void {
    const w = c.world;
    const own = c.guards;
    let any = false;
    for (const g of own) if (g.seat === this.seat) any = true;
    if (!any) return;
    const r = c.rigOf[this.seat]!;
    const me = w.rigCore[r]!;
    for (let i = 0; i < w.ns; i++) {
      const by = w.shOwner[i]!;
      if (w.shLive[i] === 0 || by === r || (by >= 0 && allied(c.before, this.seat, w.rigSeat[by]!))) continue;
      const dx = w.shX[i]! - w.jx[me]!, dy = w.shY[i]! - w.jy[me]!;
      if (dx * dx + dy * dy < 520 * 520 && dx * w.shVX[i]! + dy * w.shVY[i]! < 0) { this.until = c.tick + 50; break; }
    }
    for (const g of own) {
      if (g.seat !== this.seat) continue;
      const on = c.tick < this.until && guardLeft(c, this.seat, g.key) > 0;
      if (on !== g.held) acts.push({ t: 'guard', part: g.key, on });
    }
  }
}

/** What all of them have in common: when they look, and what they do nothing in. */
abstract class Pilot implements MindPilot {
  private c: Combat | null = null;
  private readonly watch: Watch;
  constructor(protected readonly seat: number) { this.watch = new Watch(seat); }

  think(c: Combat): LiveAct[] {
    if (c !== this.c) { this.c = c; this.begin(c); }
    // (Not all of them in the same tick.)
    if ((c.tick + this.seat) % LOOK !== 0 || c.tick >= combatTicks(c.before) || coreState(c, this.seat) !== 'seated') return [];
    const acts: LiveAct[] = [];
    this.act(c, acts);
    this.watch.guard(c, acts);
    return acts;
  }
  protected abstract begin(c: Combat): void;
  protected abstract act(c: Combat, acts: LiveAct[]): void;
}

/** All that stay on the ground: turret, patrol, chaser, traveller. */
class Driver extends Pilot {
  private readonly guns: Guns | null;
  private to: number | null = null;
  private noticed = false;
  private armed = false;
  private low = 0;
  private dir: -1 | 0 | 1 = 0;
  private braced = false;
  private markX = 0;
  private markY = 0;
  private markAt = 0;
  private freeX = 0;
  private tries = 0;
  private hopAt = -HOP_RELOAD;
  private backUntil = -1;
  /** What it was held by: where that begins and how high it is. It takes a run-up and hops onto it. */
  private wall: { x: number; y: number } | null = null;

  constructor(seat: number, private readonly mind: Extract<Mind, { t: 'turret' | 'patrol' | 'chaser' | 'traveller' }>) {
    super(seat);
    this.guns = 'every' in mind ? new Guns(seat, mind.t === 'chaser' && mind.shoots !== undefined ? { ...mind, range: mind.shoots } : mind) : null;
  }

  protected begin(c: Combat): void {
    const rig = c.rigs[this.seat]!;
    this.low = shapeOf(rig).bottom;
    this.armed = rig.parts.some((p) => isGun(p.kind));
    this.markX = rig.x;
    this.markY = rig.y;
    // To the farther end of its beat first.
    if (this.mind.t === 'patrol') this.to = Math.abs(this.mind.x0 - rig.x) > Math.abs(this.mind.x1 - rig.x) ? this.mind.x0 : this.mind.x1;
  }

  protected act(c: Combat, acts: LiveAct[]): void {
    this.drive(c, acts);
    this.guns?.shoot(c, acts);
  }

  /** Where it wants to be now; null: right here. */
  private goal(c: Combat, x: number): number | null {
    const { mind } = this;
    switch (mind.t) {
      case 'turret': return null;
      case 'patrol':
        if (Math.abs(x - this.to!) < THERE) this.turn();
        return this.to;
      case 'traveller': return c.tick < mind.wait * 60 || Math.abs(mind.x - x) < THERE || this.behind(c, x, mind.x, mind.keeps ?? 0) ? null : mind.x;
      case 'chaser': {
        const foe = nearestFoe(c, this.seat, this.noticed ? Infinity : mind.range);
        if (!foe) return null;
        this.noticed = true;
        return Math.abs(foe.x - x) < (this.armed ? mind.near ?? STAND_OFF : THERE) ? null : foe.x;
      }
    }
  }
  /** Whether the player is on the way in front of it, too near. (Not on the last of its way: whoever stands there is pushed on.) */
  private behind(c: Combat, x: number, to: number, keeps: number): boolean {
    const r = c.rigOf[PLAYER]!;
    if (keeps <= 0 || Math.abs(to - x) <= LAST_WAY || r < 0 || c.world.rigAlive[r] === 0) return false;
    const p = c.world.jx[c.world.rigCore[r]!]!, dir = to > x ? 1 : -1;
    return (p - x) * dir > 0 && Math.abs(p - x) < keeps && Math.abs(to - p) > keeps;
  }
  private turn(): void {
    if (this.mind.t !== 'patrol') return;
    this.to = this.to === this.mind.x0 ? this.mind.x1 : this.mind.x0;
    this.tries = 0;
    this.backUntil = -1;
    this.wall = null;
  }

  private drive(c: Combat, acts: LiveAct[]): void {
    const w = c.world;
    const r = c.rigOf[this.seat]!;
    const core = w.rigCore[r]!;
    const x = w.jx[core]!, y = w.jy[core]!, vx = w.jvx[core]!;
    const on = grounded(w, r);
    const tilt = rigTilt(w, r);
    const lies = tilt > LIES || tilt < -LIES;
    const to = this.goal(c, x);
    let dir: -1 | 0 | 1 = to === null || lies ? 0 : to > x ? 1 : -1;
    // It holds itself upright while it drives, as a good player does. (Side jets would burn all their fuel that way, legs cannot.)
    if (dir !== 0 && w.rigGear[r] === GEAR_GYRO && c.runs.find((q) => q.seat === this.seat)!.lean === null) acts.push({ t: 'lean', to: 0 });
    let edge = false;
    if (dir !== 0) {
      dir = this.comeFree(c, acts, dir, x, y, on);
      // (Not in the middle of a hop: there the ground is always far down.)
      if (on && this.cliff(c, dir, x)) {
        // Backing off it only stops. Ahead a patrol turns round, and all others are as far as they get.
        if (c.tick < this.backUntil) this.backUntil = c.tick;
        else this.turn();
        edge = true;
        dir = 0;
      }
    }
    if (dir === 0) { this.markX = x; this.markY = y; this.markAt = c.tick; }
    if (dir !== this.dir) { acts.push({ t: 'drive', dir }); this.dir = dir; }
    // Feet in the ground: against the kick of its gun, and to stop before an edge.
    const brace = dir === 0 && on && !lies && (edge || Math.abs(vx) < 30);
    if (brace !== this.braced) { acts.push({ t: 'brace', on: brace }); this.braced = brace; }
  }

  /** Whether the ground ends in front of it, or falls away steeply, within the way it needs to stop. */
  private cliff(c: Combat, dir: number, x: number): boolean {
    const w = c.world;
    const t = w.terrain;
    if (t === null || dir === 0) return false;
    const r = c.rigOf[this.seat]!;
    const front = frontOf(w, r, dir);
    const foot = footOf(w, r);
    const speed = Math.max(0, w.jvx[w.rigCore[r]!]! * dir);
    const wide = t.w * CELL;
    let last = foot;
    for (let d = 0; d <= 36 + speed * 0.5; d += 12) {
      const px = front + dir * d;
      if (px < 10 || px > wide - 10) return true;
      const g = surfaceBelow(t, px, last - 50);
      // (Ground that high is a wall, and no danger.)
      if (g >= 0 && g <= last - 50) return false;
      if (g < 0 || g > last + STEP_DOWN || g > foot + STEP_DOWN + STEEP * (Math.abs(px - x))) return true;
      last = g;
    }
    return false;
  }

  /** Whoever drives and gets nowhere takes a run-up and hops, further back each time, or hops where it stands; a patrol turns round in the end. */
  private comeFree(c: Combat, acts: LiveAct[], dir: -1 | 1, x: number, y: number, on: boolean): -1 | 0 | 1 {
    const back = dir > 0 ? -1 : 1;
    if (c.tick < this.backUntil) return back;
    if (this.wall && (this.wall.x - x) * dir < 0) this.wall = null;
    const ready = on && c.tick >= this.hopAt + HOP_RELOAD && !flies(c, this.seat);
    if (this.wall && ready) {
      const h = this.leap(c, dir, x, y, this.wall);
      if (h && this.lands(c, dir, x, y)) {
        acts.push({ t: 'hop', angle: dir > 0 ? h.angle : 180 - h.angle, power: h.power });
        this.hopAt = c.tick;
        this.wall = null;
        return dir;
      }
    }
    if (Math.abs(x - this.markX) + Math.abs(y - this.markY) > HELD_WAY) {
      this.markX = x;
      this.markY = y;
      this.markAt = c.tick;
      if (Math.abs(x - this.freeX) > 200) this.tries = 0;
      return dir;
    }
    if (!on || c.tick - this.markAt < HELD_TICKS) return dir;
    if (this.tries === 0) this.freeX = x;
    this.markAt = c.tick;
    const n = this.tries++;
    if (this.mind.t === 'patrol' && n >= TRIES) { this.turn(); return 0; }
    this.wall = this.ahead(c, dir, y);
    if (n % 3 === 2 && ready && fuelNow(c, this.seat) >= 80 && this.lands(c, dir, x, y)) {
      acts.push({ t: 'hop', angle: dir > 0 ? 72 : 108, power: 80 });
      this.hopAt = c.tick;
      return dir;
    }
    this.backUntil = c.tick + BACKS + 10 * (n % 4);
    return back;
  }

  /** The first step up in front of it, or null if there is none that a hop could clear. */
  private ahead(c: Combat, dir: number, y: number): { x: number; y: number } | null {
    const w = c.world;
    const r = c.rigOf[this.seat]!;
    const front = frontOf(w, r, dir);
    const foot = y + this.low;
    let last = foot;
    for (let d = -20; d <= WALL_NEAR; d += 4) {
      const g = surfaceBelow(w.terrain!, front + dir * d, foot - WALL_MOST - 20);
      if (g >= 0 && last - g > 6) {
        // Up to its top, if it is no sheer wall.
        let top = g;
        for (let e = d + 4; e <= d + 40; e += 4) { const h = surfaceBelow(w.terrain!, front + dir * e, foot - WALL_MOST - 20); if (h >= 0 && h < top) top = h; }
        return foot - top <= WALL_MOST ? { x: front + dir * d, y: top } : null;
      }
      if (g >= 0) last = g;
    }
    return null;
  }

  /** The weakest hop, at the speed it has, that brings its front over the edge of a step and its Core onto it; null: not from here. */
  private leap(c: Combat, dir: number, x: number, y: number, wall: { x: number; y: number }): { angle: number; power: number } | null {
    const w = c.world;
    const r = c.rigOf[this.seat]!;
    const front = frontOf(w, r, dir);
    const gap = (wall.x - front) * dir;
    if (gap < 4) return null;
    const up = y + this.low - wall.y;
    const mass = rigMass(w, r);
    const lift = mass > HOP_FULL_MASS ? HOP_FULL_MASS / mass : 1;
    const speed = Math.max(0, w.jvx[w.rigCore[r]!]! * dir);
    const fuel = Math.min(100, Math.floor(fuelNow(c, this.seat)));
    for (let power = 40; power <= fuel; power += 10) for (let angle = 60; angle <= 85; angle += 5) {
      const v = (HOP_SPEED * lift * power) / 100;
      const ux = speed + cosDeg(angle) * v;
      // (While the jets burn gravity pulls already.)
      const uy = sinDeg(angle) * v - GRAVITY * 0.07;
      const over = (d: number): number => { const t = d / ux; return uy * t - (GRAVITY * t * t) / 2 - up; };
      if (over(gap) > 8 && over((wall.x - x) * dir + 8) > 2) return { angle, power };
    }
    return null;
  }

  /** Whether there is ground not far down wherever a hop that way could end. */
  private lands(c: Combat, dir: number, x: number, y: number): boolean {
    const t = c.world.terrain!;
    for (let d = 40; d <= 240; d += 25) {
      const g = surfaceBelow(t, x + dir * d, y - 110);
      if (g < 0 || g > y + this.low + 130) return false;
    }
    return true;
  }
}

/** Whether a rig has a gun left that is still on it. */
function gunsLeft(c: Combat, seat: number): boolean {
  const w = c.world, r = c.rigOf[seat]!;
  return c.rigs[seat]!.parts.some((p) => {
    const j = isGun(p.kind) ? jointOf(w, r, p.at) : -1;
    return j >= 0 && w.jPart[j]! >= 0 && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0;
  });
}

/** Flies from stop to stop. It comes down when its fuel runs short, and goes up again when it has rested; without thrusters that lift it, it only shoots. */
class Flier extends Pilot {
  private readonly guns: Guns;
  private wings!: Wings;
  private at = 0;
  private from = { x: 0, y: 0 };
  private since = 0;
  private burning = false;
  private rests = false;
  /** Going up from the ground: from this height, since this tick; or not. */
  private rising: { y: number; at: number } | null = null;
  private turnedAt = 0;
  private armed = false;

  constructor(seat: number, private readonly mind: Extract<Mind, { t: 'flier' }>) {
    super(seat);
    this.guns = new Guns(seat, mind);
  }

  protected begin(c: Combat): void {
    const rig = c.rigs[this.seat]!;
    this.wings = new Wings(shapeOf(rig), c.rigOf[this.seat]!, STYLE, rig.gear === 'jets');
    this.from = { x: rig.x, y: rig.y };
    this.armed = gunsLeft(c, this.seat);
  }

  protected act(c: Combat, acts: LiveAct[]): void {
    const hands = this.mind.stops.length > 0 && flies(c, this.seat) ? this.fly(c) : null;
    if (!hands) this.wings.flight = null;
    const burn = hands !== null && hands.burn;
    if (burn !== this.burning) { acts.push({ t: 'burn', on: burn }); this.burning = burn; }
    const now = c.runs.find((q) => q.seat === this.seat)!.lean;
    const lean = hands ? hands.lean : null;
    if (lean === null || now === null) { if (lean !== now) this.lean(c, acts, lean); } else if ((lean === 0 && now !== 0) || (Math.abs(lean - now) >= 4 && c.tick >= this.turnedAt + 12)) this.lean(c, acts, lean);
    this.guns.shoot(c, acts);
  }
  private lean(c: Combat, acts: LiveAct[], to: number | null): void {
    acts.push({ t: 'lean', to });
    this.turnedAt = c.tick;
  }

  private fly(c: Combat): Hands | null {
    const { wings, seat } = this;
    const w = c.world;
    const r = c.rigOf[seat]!;
    const on = grounded(w, r);
    const tilt = rigTilt(w, r);
    if (wings.flight) {
      const hands = wings.fly(c, seat, this.burning);
      if (hands) return hands;
      this.rests = true;
    }
    const fuel = fuelNow(c, seat);
    // Without a gun it has no business up there any more.
    const beaten = this.armed && !gunsLeft(c, seat);
    if (beaten) this.rests = true;
    if (this.rests) {
      // (Down, but not on its feet yet, or thrown off the ground again.)
      if (!on && c.tick - c.runs.find((q) => q.seat === seat)!.footing > 14) { wings.land(c); return wings.fly(c, seat, this.burning); }
      if (beaten || fuel < Math.min(RESTED, 0.9 * fuelMost(c, seat))) return null;
      this.rests = false;
      this.rising = null;
    }
    const me = wings.craft(c, this.burning);
    if (tilt > 52 || tilt < -52) return { burn: false, lean: 0 };
    if (on && !this.rising) this.rising = { y: me.y, at: c.tick };
    if (this.rising) {
      if (this.rising.y - me.y < OFF && c.tick < this.rising.at + 240) return takeOff(me);
      this.rising = null;
      this.from = { x: me.x, y: me.y };
      this.since = c.tick;
    }
    if (fuel < wings.reserve(c, me)) { wings.land(c); return wings.fly(c, seat, this.burning); }
    const { stops } = this.mind;
    const [x, y] = stops[this.at % stops.length]!;
    const there = Math.abs(x - me.x) < PASSES && Math.abs(y - me.y) < PASSES;
    if (stops.length > 1 && (there || c.tick > this.since + GIVES_UP)) {
      this.at++;
      this.from = { x: me.x, y: me.y };
      this.since = c.tick;
    }
    return this.steer(me);
  }
  private steer(me: Parameters<typeof steer>[0]): Hands {
    const { stops } = this.mind;
    const [x, y] = stops[this.at % stops.length]!;
    return steer(me, { x, y, stops: stops.length === 1, speed: STYLE.speed, lean: this.wings.lean, band: STYLE.band, from: this.from });
  }
}

const STILL: MindPilot = { think: () => [] };

/** How the rig in a seat of a mission behaves. For a seat that has no mind (the player's), it does nothing. */
export function mindFor(state: MatchState, seat: number): MindPilot {
  const mind = mindOf(state, seat);
  if (!mind) return STILL;
  switch (mind.t) {
    case 'idle': return STILL;
    case 'bot': return new LiveBot(seat, mind.level);
    case 'flier': return new Flier(seat, mind);
    default: return new Driver(seat, mind);
  }
}

/** For the session, which knows only seat and level when it asks for a pilot: in a match a computer player of that level, in a mission the mind of that seat. */
export class SeatPilot implements MindPilot {
  private c: Combat | null = null;
  private pilot: MindPilot | null = null;
  constructor(private readonly seat: number, private readonly level: BotLevel) {}

  think(c: Combat): LiveAct[] {
    // (Whose seat is the player's plays by itself only when the player is away: then as in a match.)
    const own = c.before.mission === undefined || this.seat === PLAYER;
    if (!this.pilot || (c !== this.c && !own)) this.pilot = own ? new LiveBot(this.seat, this.level) : mindFor(c.before, this.seat);
    this.c = c;
    return this.pilot.think(c);
  }
}
