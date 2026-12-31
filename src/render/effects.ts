// Everything short-lived: shells and their trails, explosions, sparks, splinters, smoke, flashes, the
// railgun's beam, pulses, shields. Fed by the events of each tick and a little by the state. All of it
// lives in pools of fixed size, and all chance comes from the renderer's own random numbers.

import { DOME_HALF, DOME_R, DOME_SOAK, EMP_TICKS, GEAR_JETS, GEAR_LEGS, GRAVITY, MATERIALS, MAT_TIMBER, PARTS, PART_TANK, SHELLS } from '../sim/constants';
import { EV, EV_STRIDE, F_DEAD, F_DEBRIS, F_WHEEL } from '../sim/physics';
import type { World } from '../sim/physics';
import type { Camera } from './camera';
import { Eyes } from './eyes';
import { PIPE_X, PIPE_Y, POD_MOUTH } from './devices';
import type { Ground } from './ground';
import type { Lights } from './lights';
import { SEATS, SEAT_COLOR, TEAM_LINE, TEAM_PALE } from './palette';
import { Pool } from './pool';
import { FLAME_REACH, NOZZLE } from './rigs';
import type { Frame, Rigs } from './rigs';
import { detailFor } from './rigArt';
import {
  CLODS, G_COOL, G_ELECTRIC, G_EMBER, G_FIRE, G_HOT, G_SEAT, G_WHITE, SMOKES, S_CLOD, S_DUST, S_HOTCLOD, S_RING, S_SMOKE, S_WARM,
  BALLS, FLAMES, S_BALL, S_BURST, S_FLAME,
} from './sprites';
import type { Sprites } from './sprites';
import { G_GOAL } from './things';
import { Rand, TAU, clamp, hash01 } from './util';
import type { Ctx } from './util';

/** Length of each weapon's barrel in units, in the order of PARTS: where its flash appears. */
const BARREL: readonly number[] = PARTS.map((p) =>
  ({ cannon: 28, scatter: 18, mortar: 17, drill: 24, railgun: 38, cluster: 16, howitzer: 42, emp: 18, flak: 20 } as Record<string, number>)[p.id] ?? 8);
/** Ticks between two looks at the wheels, and the speed from which they raise dust. */
const DRIVE_EVERY = 4;
const DUST_SPEED = 25;
/** Units per second that a wheel turns more than it rolls, from which it digs. */
const SPIN_SPEED = 18;
/** How far a go of the legs has got when their feet strike the ground. */
const FEET_DOWN = 0.08;
const PELLET = SHELLS.findIndex((s) => s.id === 'pellet');
const RAIL = SHELLS.findIndex((s) => s.id === 'rail');
const SURGE = SHELLS.findIndex((s) => s.id === 'surge');
const EMP = SHELLS.findIndex((s) => s.id === 'emp');
const DRILL = SHELLS.findIndex((s) => s.id === 'drill');

// Kinds of sparks: hot metal, electric, pale chips, then one per seat.
const SPARK_HOT = 0;
const SPARK_COOL = 1;
const SPARK_CHIP = 2;
const SPARK_SEAT = 3;
const SPARK_YOUNG: readonly string[] = ['#ffeec8', '#e2f7ff', '#e9d3a6', ...TEAM_PALE];
const SPARK_OLD: readonly string[] = ['#ff8434', '#5cb4ff', '#a8865a', ...TEAM_LINE];

const TRAILS = 72;
const TRAIL_POINTS = 44;
const DOMES = 24;

/** What clods and splintered beams have in common. */
interface Falling {
  readonly n: number;
  readonly col: Readonly<Record<'x' | 'y' | 'vx' | 'vy' | 'rot' | 'spin' | 'rest', Float32Array>>;
  advance(dt: number): void;
}

/** A shield, kept up to date from the physics. */
interface DomeView {
  on: boolean;
  /** The joint it stands on, and the share of strength it has left. */
  joint: number;
  left: number;
  x: number;
  y: number;
  r: number;
  seat: number;
  /** Middle of the shielded side in radians (y down), and how far it reaches to each side of it. */
  angle: number;
  half: number;
  /** 1 when it has just stopped a shell, and down from there. */
  flash: number;
}

export class Effects {
  /** Share of particles made (quality). */
  amount = 1;
  readonly domes: DomeView[] = [];

  private readonly rand = new Rand(0x7269);
  private readonly sprites: Sprites;
  private readonly rigs: Rigs;
  private readonly camera: Camera;
  private ground: Ground | null = null;
  private wind = 0;
  /** What pulls clods and drops down, beside the normal gravity. */
  private pull = 1;
  private clock = 0;

  readonly flares = new Pool(260, ['x', 'y', 'vx', 'vy', 'r', 'grow', 'flat', 'a', 'c', 'wait']);
  readonly puffs = new Pool(320, ['x', 'y', 'vx', 'vy', 'r', 'grow', 'a', 'warm', 'c', 'rise']);
  readonly sparks = new Pool(700, ['x', 'y', 'vx', 'vy', 'c', 'w', 'drag', 'g']);
  readonly clods = new Pool(180, ['x', 'y', 'vx', 'vy', 'r', 'rot', 'spin', 'c', 'rest']);
  readonly pieces = new Pool(90, ['x', 'y', 'vx', 'vy', 'rot', 'spin', 'len', 'mat', 'seed', 'rest']);
  readonly rings = new Pool(24, ['x', 'y', 'r', 'a']);
  readonly rays = new Pool(20, ['x0', 'y0', 'x1', 'y1', 'c', 'w', 'id']);
  readonly bolts = new Pool(60, ['x0', 'y0', 'x1', 'y1', 'seed']);
  readonly flashes = new Pool(40, ['x', 'y', 'r', 'a', 'c']);
  readonly smokers = new Pool(30, ['x', 'y', 'rate', 'due', 'r', 'warm', 'joint']);
  /** Burning drops of fuel, only at the best quality. */
  readonly drops = new Pool(40, ['x', 'y', 'vx', 'vy', 'rot', 'spin', 'rest', 'r']);
  readonly hits = new Pool(12, ['x', 'y', 'dome', 'angle']);
  /** Flashes in the dark beyond sight: only from which side, and how strong. */
  readonly far = new Pool(8, ['dir', 'a']);

  // Trails: one slot per shell, a ring of points each.
  private readonly tx = new Float32Array(TRAILS * TRAIL_POINTS);
  private readonly ty = new Float32Array(TRAILS * TRAIL_POINTS);
  private readonly tHead = new Int32Array(TRAILS);
  private readonly tLen = new Int32Array(TRAILS);
  private readonly tId = new Int32Array(TRAILS).fill(-1);
  private readonly tKind = new Int32Array(TRAILS);
  private readonly tLive = new Uint8Array(TRAILS);
  private seen = 0;
  // Where each live shell is in the physics' list this tick, by trail slot.
  private readonly tShell = new Int32Array(TRAILS);

  /** How far getting level had got a tick ago, by rig. */
  private readonly wasLevel = new Float32Array(32);

  private readonly eyes: Eyes;

  constructor(sprites: Sprites, rigs: Rigs, camera: Camera, eyes = new Eyes(rigs.hidden)) {
    this.sprites = sprites;
    this.eyes = eyes;
    this.rigs = rigs;
    this.camera = camera;
    for (let i = 0; i < DOMES; i++) this.domes.push({ on: false, joint: 0, left: 1, x: 0, y: 0, r: 0, seat: 0, angle: -Math.PI / 2, half: Math.PI / 2, flash: 0 });
  }

  attach(w: World, ground: Ground | null): void {
    this.ground = ground;
    this.wind = w.wind;
    this.pull = w.gravity / GRAVITY;
    this.seen = w.shSerial;
    for (const p of [this.flares, this.puffs, this.sparks, this.clods, this.pieces, this.rings, this.rays, this.bolts, this.flashes, this.smokers, this.hits, this.far, this.drops]) p.clear();
    this.tId.fill(-1);
    this.tLive.fill(0);
    this.tLen.fill(0);
    for (let r = 0; r < w.nr; r++) this.wasLevel[r] = w.rigLevelT[r]!;
  }

  // --- makers ------------------------------------------------------------------------------------

  private count(n: number): number {
    const v = n * this.amount;
    return Math.floor(v) + (this.rand.next() < v - Math.floor(v) ? 1 : 0);
  }

  flare(x: number, y: number, r: number, a: number, c: number, life: number, grow = 0.25, vx = 0, vy = 0, wait = 0, flat = 1): void {
    const p = this.flares;
    const i = p.add(life + wait);
    const o = p.col;
    o.x[i] = x; o.y[i] = y; o.vx[i] = vx; o.vy[i] = vy; o.r[i] = r; o.grow[i] = grow; o.flat[i] = flat; o.a[i] = a; o.c[i] = c; o.wait[i] = wait;
  }
  puff(x: number, y: number, vx: number, vy: number, r: number, grow: number, a: number, life: number, warm = 0, dust = false, rise = 14): void {
    const p = this.puffs;
    const i = p.add(life);
    const o = p.col;
    o.x[i] = x; o.y[i] = y; o.vx[i] = vx; o.vy[i] = vy; o.r[i] = r; o.grow[i] = grow; o.a[i] = a; o.warm[i] = warm; o.rise[i] = rise;
    o.c[i] = dust ? S_DUST : S_SMOKE + Math.floor(this.rand.next() * SMOKES);
  }
  spark(x: number, y: number, ang: number, speed: number, life: number, c: number, w = 0.8, g = 260): void {
    const p = this.sparks;
    const i = p.add(life);
    const o = p.col;
    o.x[i] = x; o.y[i] = y; o.vx[i] = Math.cos(ang) * speed; o.vy[i] = Math.sin(ang) * speed; o.c[i] = c; o.w[i] = w; o.drag[i] = 2.4; o.g[i] = g;
  }
  /** A spray of sparks around a direction. */
  spray(x: number, y: number, n: number, dir: number, spread: number, speed: number, life: number, c: number): void {
    for (let k = this.count(n); k > 0; k--) {
      this.spark(x, y, dir + (this.rand.next() - 0.5) * 2 * spread, speed * (0.35 + this.rand.next() * 0.9), life * (0.5 + this.rand.next() * 0.8), c);
    }
  }
  clod(x: number, y: number, ang: number, speed: number, r: number, hot: boolean): void {
    const p = this.clods;
    const i = p.add(1.4 + this.rand.next() * 1.2);
    const o = p.col;
    o.x[i] = x; o.y[i] = y; o.vx[i] = Math.cos(ang) * speed; o.vy[i] = Math.sin(ang) * speed; o.r[i] = r; o.rot[i] = this.rand.next() * TAU;
    o.spin[i] = (this.rand.next() - 0.5) * 14; o.c[i] = (hot ? S_HOTCLOD : S_CLOD) + Math.floor(this.rand.next() * CLODS); o.rest[i] = 0;
  }
  light(x: number, y: number, r: number, a: number, c: number, life: number): void {
    const p = this.flashes;
    const i = p.add(life);
    const o = p.col;
    o.x[i] = x; o.y[i] = y; o.r[i] = r; o.a[i] = a; o.c[i] = c;
  }
  ringAt(x: number, y: number, r: number, a: number, life: number): void {
    const p = this.rings;
    const i = p.add(life);
    p.col.x[i] = x; p.col.y[i] = y; p.col.r[i] = r; p.col.a[i] = a;
  }
  /** Smoke rising from a place for a while; or from a joint, wherever it goes. */
  smoker(x: number, y: number, r: number, seconds: number, rate: number, warm: number, joint = -1): void {
    const p = this.smokers;
    const i = p.add(seconds);
    const o = p.col;
    o.x[i] = x; o.y[i] = y; o.r[i] = r; o.rate[i] = rate; o.warm[i] = warm; o.due[i] = 0; o.joint[i] = joint;
  }
  /** A straight beam of light that fades: the railgun's, or a Core's overcharge in the seat's colour. */
  ray(x0: number, y0: number, x1: number, y1: number, life: number, c: number, w: number, id = -1): void {
    const p = this.rays;
    let i = -1;
    if (id >= 0) for (let k = 0; k < p.n; k++) if (p.col.id[k] === id) i = k;
    if (i < 0) {
      i = p.add(life);
      p.col.x0[i] = x0;
      p.col.y0[i] = y0;
    }
    p.age[i] = 0;
    p.col.x1[i] = x1; p.col.y1[i] = y1; p.col.c[i] = c; p.col.w[i] = w; p.col.id[i] = id;
  }

  explosion(x: number, y: number, radius: number, ground: boolean): void {
    const q = this.rand;
    const R = radius * 0.9;
    this.flare(x, y - R * 0.15, R * 2.9, 0.4, G_EMBER, 0.6, 0.15);
    // Balls of fire that hide what is behind them: light alone would add up to a white disc.
    for (let i = this.count(5); i > 0; i--) {
      const a = -Math.PI * (0.02 + 0.96 * q.next());
      const d = R * 0.42 * q.next();
      this.flare(x + Math.cos(a) * d, y + Math.sin(a) * d, R * (0.62 + q.next() * 0.3), 1, S_BALL + (i % BALLS), 0.26 + q.next() * 0.26, 0.4, Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9);
    }
    this.flare(x, y - R * 0.1, R * 2.1, 0.9, S_BURST + (q.next() < 0.5 ? 0 : 1), 0.17, 0.35);
    this.flare(x, y - R * 0.1, R * 0.95, 0.9, G_HOT, 0.24, 0.3);
    this.flare(x, y - R * 0.1, R * 0.5, 1, G_WHITE, 0.13, 0.5);
    this.light(x, y - R * 0.1, 70 + R * 4.2, 1.5, G_HOT, 0.62);
    for (let i = this.count(8); i > 0; i--) {
      const a = -Math.PI * (0.05 + 0.9 * q.next());
      const v = R * (1 + q.next() * 2.2);
      this.flare(x + Math.cos(a) * R * 0.25, y + Math.sin(a) * R * 0.25, R * (0.34 + q.next() * 0.3), i % 2 ? 0.95 : 0.5, i % 2 ? S_BALL + (i % BALLS) : G_FIRE, 0.3 + q.next() * 0.35, 0.35, Math.cos(a) * v, Math.sin(a) * v);
    }
    const slow = 0.7 + R / 90;
    for (let i = this.count(10); i > 0; i--) {
      const a = -Math.PI * (0.02 + 0.96 * q.next());
      const v = R * (0.7 + q.next() * 1.7);
      this.puff(x + Math.cos(a) * R * 0.45, y + Math.sin(a) * R * 0.4, Math.cos(a) * v, Math.sin(a) * v, R * (0.3 + q.next() * 0.22), 1.3, 0.85, slow * (0.8 + q.next() * 0.9), 1);
    }
    for (let i = this.count(26 + R * 0.35); i > 0; i--) {
      const up = ground ? -Math.PI * (-0.03 + 1.06 * q.next()) : q.next() * TAU;
      this.spark(x, y - R * 0.1, up, R * (3.5 + q.next() * 8), 0.3 + q.next() * 0.6, SPARK_HOT, 0.7 + R * 0.006);
    }
    this.ringAt(x, y, R * 2.3, 0.6, 0.34);
    if (ground) {
      for (let i = this.count(9 + R * 0.2); i > 0; i--) {
        const a = -Math.PI * (0.06 + 0.88 * q.next());
        this.clod(x + Math.cos(a) * R * 0.3, y + Math.sin(a) * R * 0.3, a, 90 + R * (1.4 + q.next() * 3.4), 1.6 + q.next() * (1.8 + R * 0.035), q.next() < 0.7);
      }
      for (const s of [-1, 1]) {
        for (let i = this.count(3); i > 0; i--) this.puff(x + s * R * 0.4, y, s * R * (1 + q.next()), -8, R * 0.24, 1.5, 0.55, 0.8 + q.next() * 0.7, 0, true, 4);
      }
      this.smoker(x, y + R * 0.1, R * 0.28 + 3, 2.6 + R * 0.05, 4.5, 0.7);
    }
    this.camera.jolt(1.5 + R * 0.09, x, y);
  }

  /**
   * A fuel tank goes up, `full` 0 to 1. Not the crack of a shell with its rays, ring and clods, but fuel that catches: balls of orange
   * fire that roll upward and turn into black smoke.
   */
  fuelBlast(x: number, y: number, radius: number, full: number, joint = -1): void {
    const q = this.rand;
    const R = radius * 0.8;
    this.flare(x, y - R * 0.3, R * 2.6, 0.55, G_EMBER, 0.75, 0.2, 0, -30);
    this.light(x, y - R * 0.3, 90 + R * 4, 0.7 + 0.6 * full, G_FIRE, 0.8);
    // It swells all round first ...
    for (let i = this.count(4); i > 0; i--) {
      const a = q.next() * TAU;
      this.flare(x + Math.cos(a) * R * 0.2, y + Math.sin(a) * R * 0.2, R * (0.5 + q.next() * 0.25), 1, S_BALL + (i % BALLS), 0.34 + q.next() * 0.16, 0.6, Math.cos(a) * R * 1.8, Math.sin(a) * R * 1.4 - R * 0.6);
    }
    this.flare(x, y, R * 0.7, 0.85, G_HOT, 0.2, 0.5);
    // ... and then rolls up, ball after ball, curling outward.
    for (let i = this.count(5 + 7 * full); i > 0; i--) {
      const side = q.next() * 2 - 1, late = q.next();
      this.flare(x + side * R * 0.5, y - R * 0.2 * late, R * (0.3 + q.next() * 0.26) * (1.1 - 0.3 * late), 1, S_BALL + (i % BALLS), 0.4 + q.next() * 0.36, 0.75, side * R * 1.3, -R * (1.7 + 2.2 * q.next()), late * 0.2);
    }
    for (let i = this.count(5 + 8 * full); i > 0; i--) {
      const side = q.next() * 2 - 1;
      this.puff(x + side * R * 0.6, y - R * (0.3 + 0.6 * q.next()), side * R * 1.1, -R * (0.8 + 1.5 * q.next()), R * (0.32 + q.next() * 0.2), 1.3, 0.9, 0.9 + q.next() * 0.9 + 0.4 * full, 0.9, false, 30);
    }
    // The torn drum flies about.
    this.spray(x, y, 8 + 8 * full, -Math.PI / 2, 2.2, 190 + R * 2, 0.6, SPARK_HOT);
    for (let i = this.count(3); i > 0; i--) this.clod(x, y, -Math.PI * (0.1 + 0.8 * q.next()), 120 + q.next() * 130, 1.6 + q.next() * 1.6, true);
    if (this.amount >= 1) {
      const p = this.drops, o = p.col;
      for (let n = Math.round(4 + 9 * full); n > 0; n--) {
        const i = p.add(1.1 + q.next() * 1.3), a = -Math.PI * (0.06 + 0.88 * q.next()), v = (1.6 + 2.6 * q.next()) * (R + 24);
        o.x[i] = x; o.y[i] = y; o.vx[i] = Math.cos(a) * v; o.vy[i] = Math.sin(a) * v; o.rot[i] = 0; o.spin[i] = 0; o.rest[i] = 0; o.r[i] = 1.4 + q.next() * 1.5;
      }
    }
    this.smoker(x, y, 4 + 4 * full, 2.2 + 2.6 * full, 5, 1, joint);
    this.camera.jolt(1 + R * 0.06, x, y);
  }

  /** The Core of a seat is gone. */
  coreLoss(x: number, y: number, seat: number): void {
    const c = G_SEAT + seat;
    // The player's colour first and largest; white only in the middle, and rays through it all.
    this.flare(x, y, 300, 0.62, c, 1.5, 0.15);
    this.flare(x, y, 150, 0.7, c, 0.9, 0.3);
    for (let i = this.count(6); i > 0; i--) {
      const a = this.rand.next() * TAU;
      this.flare(x + Math.cos(a) * 16, y + Math.sin(a) * 16, 30 + this.rand.next() * 18, 1, S_BALL + (i % BALLS), 0.4 + this.rand.next() * 0.5, 0.5, Math.cos(a) * 70, Math.sin(a) * 70);
    }
    this.flare(x, y, 230, 0.9, S_BURST, 0.5, 0.5);
    this.flare(x, y, 150, 0.8, S_BURST + 1, 0.8, 0.9, 0, 0, 0, 0.05);
    this.flare(x, y, 56, 1, G_WHITE, 0.5, 0.6);
    this.flare(x, y, 420, 0.4, G_WHITE, 0.3, 0.1, 0, 0, 0, 0.03);
    this.light(x, y, 420, 1.5, c, 1.5);
    this.ringAt(x, y, 210, 0.9, 0.55);
    this.ringAt(x, y, 130, 0.7, 0.8);
    this.spray(x, y, 70, -Math.PI / 2, Math.PI, 420, 1.1, SPARK_SEAT + seat);
    this.spray(x, y, 30, -Math.PI / 2, Math.PI, 520, 0.7, SPARK_HOT);
    for (let i = this.count(12); i > 0; i--) {
      const a = this.rand.next() * TAU;
      this.puff(x, y, Math.cos(a) * 60, Math.sin(a) * 50 - 20, 14, 1.6, 0.85, 1.4 + this.rand.next(), 1);
    }
    this.smoker(x, y, 9, 9, 4, 0.8);
    this.camera.jolt(9, x, y);
  }

  // What happens in a mission of the campaign (things.ts draws what lies about in it).

  /** A cog is picked up. */
  private cogTaken(x: number, y: number): void {
    this.flare(x, y, 74, 0.9, G_HOT, 0.5, 0.4);
    this.flare(x, y, 92, 0.8, S_BURST, 0.4, 0.5);
    this.flare(x, y, 24, 1, G_WHITE, 0.22, 0.6);
    this.light(x, y, 210, 1.2, G_HOT, 0.6);
    this.ringAt(x, y, 62, 0.9, 0.42);
    this.spray(x, y, 26, -Math.PI / 2, 1.5, 230, 0.8, SPARK_HOT);
  }
  /** A lamp is struck, and still burns. */
  private lampHit(x: number, y: number): void {
    this.flare(x, y, 46, 0.9, G_HOT, 0.25, 0.4);
    this.spray(x, y, 14, -Math.PI / 2, 2.8, 190, 0.5, SPARK_CHIP);
  }
  /** And this was the last: glass, a flash, and it is dark. */
  private lampOut(x: number, y: number): void {
    this.flare(x, y, 110, 0.9, G_FIRE, 0.45, 0.3);
    this.flare(x, y, 80, 0.9, S_BURST + 1, 0.3, 0.6);
    this.flare(x, y, 26, 1, G_WHITE, 0.16, 0.5);
    this.light(x, y, 240, 1.3, G_FIRE, 0.45);
    this.ringAt(x, y, 58, 0.7, 0.35);
    this.spray(x, y, 26, Math.PI / 2, 2.6, 200, 1, SPARK_CHIP);
    this.spray(x, y, 16, -Math.PI / 2, Math.PI, 240, 0.6, SPARK_COOL);
    for (let i = this.count(5); i > 0; i--) this.puff(x, y, (this.rand.next() - 0.5) * 30, -10 - this.rand.next() * 20, 5, 1.8, 0.6, 1 + this.rand.next() * 0.6, 0.3);
  }
  /** Fuel for the jets. */
  private canTaken(x: number, y: number): void {
    this.flare(x, y, 66, 0.9, G_COOL, 0.5, 0.4);
    this.ringAt(x, y, 46, -0.8, 0.4);
    this.light(x, y, 150, 0.9, G_COOL, 0.5);
    this.spray(x, y, 18, -Math.PI / 2, 1.8, 170, 0.6, SPARK_COOL);
    for (let i = this.count(5); i > 0; i--) this.puff(x, y, (this.rand.next() - 0.5) * 40, -14, 5, 2, 0.5, 0.7 + this.rand.next() * 0.4);
  }
  /** Won: green light goes up from the Core. */
  private triumph(x: number, y: number): void {
    this.flare(x, y, 240, 0.8, G_GOAL, 1.4, 0.3);
    this.flare(x, y - 60, 60, 0.9, G_GOAL, 1.2, 0.5, 0, -170);
    this.flare(x, y, 170, 0.8, S_BURST, 0.7, 0.8);
    this.light(x, y, 380, 1.4, G_GOAL, 1.4);
    this.ringAt(x, y, 120, 0.9, 0.6);
    this.ringAt(x, y, 200, 0.6, 0.9);
    for (const side of [-0.5, 0, 0.5]) this.spray(x, y - 10, 22, -Math.PI / 2 + side, 0.35, 460, 1.3, side === 0 ? SPARK_HOT : SPARK_SEAT + 3);
  }

  pulse(x: number, y: number, r: number): void {
    this.flare(x, y, r * 1.8, 0.7, G_ELECTRIC, 0.7, 0.3);
    this.flare(x, y, r * 0.7, 1, G_WHITE, 0.25, 0.6);
    this.light(x, y, r * 3, 1, G_ELECTRIC, 0.7);
    this.ringAt(x, y, r, -1, 0.5);
    this.ringAt(x, y, r * 1.25, -0.6, 0.8);
    for (let i = this.count(16); i > 0; i--) {
      const a = this.rand.next() * TAU;
      const p = this.bolts;
      const k = p.add(0.25 + this.rand.next() * 0.75);
      const d = r * (0.4 + this.rand.next() * 0.6);
      p.col.x0[k] = x + Math.cos(a) * d * 0.25; p.col.y0[k] = y + Math.sin(a) * d * 0.25;
      p.col.x1[k] = x + Math.cos(a + 0.5) * d; p.col.y1[k] = y + Math.sin(a + 0.5) * d;
      p.col.seed[k] = Math.floor(this.rand.next() * 1000);
    }
    this.spray(x, y, 22, -Math.PI / 2, Math.PI, 260, 0.6, SPARK_COOL);
  }

  /** Something strikes a shield. `whole`: a shell, and that was the end of it: it bursts on the shield, which lights up from end to end. */
  domeHit(dome: number, x: number, y: number, whole = false): void {
    const d = this.domes[dome];
    if (!d) return;
    const i = this.hits.add(0.7);
    const a = Math.atan2(y - d.y, x - d.x);
    this.hits.col.x[i] = d.x + Math.cos(a) * d.r;
    this.hits.col.y[i] = d.y + Math.sin(a) * d.r;
    this.hits.col.dome[i] = dome;
    this.hits.col.angle[i] = a;
    this.spray(d.x + Math.cos(a) * d.r, d.y + Math.sin(a) * d.r, 18, a, 1.4, 170, 0.5, SPARK_HOT);
    this.light(x, y, 120, 0.9, G_SEAT + d.seat, 0.4);
    this.camera.jolt(2, x, y);
    if (!whole) return;
    const px = d.x + Math.cos(a) * (d.r + 5), py = d.y + Math.sin(a) * (d.r + 5);
    d.flash = 1;
    this.burst(px, py, a, 1.5);
    this.spray(px, py, 26, a, 1.1, 300, 0.7, SPARK_SEAT + d.seat);
    this.light(px, py, 260, 1.3, G_SEAT + d.seat, 0.5);
  }

  /** A shield gives out: its whole arc bursts into sparks. */
  private domeOut(d: DomeView): void {
    for (let i = this.count(40); i > 0; i--) {
      const a = d.angle + (this.rand.next() * 2 - 1) * d.half;
      this.spark(d.x + Math.cos(a) * d.r, d.y + Math.sin(a) * d.r, a, 60 + this.rand.next() * 160, 0.4 + this.rand.next() * 0.6, SPARK_SEAT + d.seat, 1);
    }
    this.flare(d.x, d.y, d.r * 1.5, 0.6, G_SEAT + d.seat, 0.4, 0.1);
  }

  /** A flak gun at (gx, gy) has shot down a shell at (x, y). */
  private flak(gx: number, gy: number, x: number, y: number): void {
    const ang = Math.atan2(y - gy, x - gx);
    const mx = gx + Math.cos(ang) * 16;
    const my = gy + Math.sin(ang) * 16;
    // Three tracers, one after the other, and the shell bursts where they meet it.
    this.ray(mx, my, x, y, 0.38, G_HOT, 0.42);
    this.flare(mx, my, 44, 1, G_HOT, 0.2, 0.3);
    this.flare(mx, my, 18, 1, G_WHITE, 0.14, 0.5);
    this.light(mx, my, 130, 1, G_HOT, 0.25);
    this.spray(mx, my, 10, ang, 0.25, 520, 0.35, SPARK_HOT);
    this.burst(x, y, ang, Math.PI);
  }

  /** A shell is stopped in the air, by a shield or by flak: larger and paler than any hit, a ring, and a dark puff that stays for a moment. */
  private burst(x: number, y: number, ang: number, spread: number): void {
    this.flare(x, y, 96, 0.95, S_BURST, 0.32, 0.6);
    this.flare(x, y, 60, 0.9, G_FIRE, 0.45, 0.4);
    for (let i = this.count(3); i > 0; i--) this.flare(x + (this.rand.next() - 0.5) * 14, y + (this.rand.next() - 0.5) * 14, 17 + this.rand.next() * 8, 1, S_BALL + (i % BALLS), 0.34 + this.rand.next() * 0.16, 0.6);
    this.flare(x, y, 26, 1, G_WHITE, 0.16, 0.6);
    this.light(x, y, 210, 1.2, G_HOT, 0.4);
    this.ringAt(x, y, 52, 0.9, 0.36);
    this.spray(x, y, 24, ang, spread, 260, 0.6, SPARK_HOT);
    for (let i = this.count(7); i > 0; i--) this.puff(x, y, (this.rand.next() - 0.5) * 60, (this.rand.next() - 0.5) * 50, 9, 1.5, 0.95, 1 + this.rand.next() * 0.8, 0.6);
  }

  /** A shell goes off in the air. */
  private airburst(x: number, y: number, ang: number, spread: number): void {
    this.flare(x, y, 34, 0.9, G_FIRE, 0.3);
    this.flare(x, y, 14, 1, S_BALL, 0.26, 0.5);
    this.light(x, y, 120, 0.9, G_HOT, 0.3);
    this.spray(x, y, 18, ang, spread, 210, 0.5, SPARK_HOT);
    for (let i = this.count(4); i > 0; i--) this.puff(x, y, (this.rand.next() - 0.5) * 50, (this.rand.next() - 0.5) * 40, 5, 1.6, 0.8, 0.8 + this.rand.next() * 0.6, 0.5);
  }

  /** A side of the map breaks off: dust and stones where it was. */
  private breakOff(x0: number, x1: number, y0: number, y1: number): void {
    const q = this.rand;
    for (let i = this.count(26); i > 0; i--) {
      this.puff(x0 + q.next() * (x1 - x0), y0 + q.next() * (y1 - y0), (q.next() - 0.5) * 40, 30 + q.next() * 60, 14 + q.next() * 16, 1.6, 0.8, 1.4 + q.next() * 1.4, 0, true, -10);
    }
    for (let i = this.count(34); i > 0; i--) this.clod(x0 + q.next() * (x1 - x0), y0 + q.next() * (y1 - y0), Math.PI / 2 + (q.next() - 0.5), 30 + q.next() * 60, 2 + q.next() * 6, false);
    this.camera.jolt(3, (x0 + x1) / 2, (y0 + y1) / 2);
  }

  private muzzle(x: number, y: number, ang: number, part: number, kind: number): void {
    const len = BARREL[part]! + 2;
    const mx = x + Math.cos(ang) * len;
    const my = y + Math.sin(ang) * len;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const row = SHELLS[kind]!;
    const big = kind === PELLET ? 1 : clamp(0.7 + row.mass * 0.13, 0.7, 1.7);
    const cool = kind === RAIL || kind === EMP;
    const a = cool ? G_ELECTRIC : G_FIRE;
    this.flare(mx, my, 62 * big, 0.6, a, 0.24, 0.1);
    this.flare(mx + c * 9 * big, my + s * 9 * big, 25 * big, 1, cool ? G_ELECTRIC : G_HOT, 0.15, 0.5, c * 60, s * 60);
    this.flare(mx + c * 16 * big, my + s * 16 * big, 15 * big, 0.95, cool ? G_COOL : G_HOT, 0.13, 0.5, c * 110, s * 110);
    this.flare(mx + c * 3, my + s * 3, 12 * big, 1, G_WHITE, 0.12, 0.6);
    this.light(mx, my, 120 + 70 * big, 1.25, G_HOT, 0.28);
    this.spray(mx, my, 9 * big, ang, 0.4, 330, 0.3, cool ? SPARK_COOL : SPARK_HOT);
    for (let i = this.count(5 * big); i > 0; i--) {
      const v = 30 + this.rand.next() * 90;
      this.puff(mx + c * i * 2, my + s * i * 2, c * v + (this.rand.next() - 0.5) * 26, s * v + (this.rand.next() - 0.5) * 26, 4 * big, 2, 0.6, 0.7 + this.rand.next() * 0.7, 0.9);
    }
    this.camera.jolt(0.6 + big, x, y);
  }

  /** Something bright happened where it cannot be seen: a dim flash at that side of the sky, no more. */
  private beyond(x: number, y: number, strength: number): void {
    const { dir, far } = this.eyes.from(x, y), p = this.far;
    for (let i = 0; i < p.n; i++) if (p.col.dir[i] === dir && p.age[i]! < 0.25) return;
    const i = p.add(0.7);
    p.col.dir[i] = dir;
    p.col.a[i] = strength * (far === 1 ? 1 : far === 2 ? 0.7 : 0.45);
  }

  /** Behind the ground, in CSS pixels: the flashes beyond sight, low at the edges of the picture. */
  drawFar(g: Ctx, w: number, h: number, horizon: number): void {
    const p = this.far;
    if (p.n === 0) return;
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < p.n; i++) {
      const u = p.age[i]! / p.life[i]!;
      g.globalAlpha = p.col.a[i]! * (1 - u) * (1 - u) * 0.5;
      this.sprites.draw(g, G_EMBER, p.col.dir[i]! > 0 ? w : 0, h * horizon, w * 0.3, h * 0.32);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  // --- one tick of the physics ----------------------------------------------------------------------

  /** Takes in what happened in the tick that has just been made. */
  tick(w: World): void {
    this.wind = w.wind;
    this.pull = w.gravity / GRAVITY;
    const ev = w.events;
    for (let d = 0; d < DOMES; d++) {
      const v = this.domes[d]!;
      v.on = d < w.nd && w.dOn[d] !== 0 && this.rigs.hidden[w.dRig[d]!] === 0;
      if (!v.on) continue;
      v.joint = w.dJoint[d]!;
      v.left = w.dLeft[d]! / DOME_SOAK;
      v.x = w.jx[v.joint]!;
      v.y = w.jy[v.joint]!;
      v.r = DOME_R;
      v.seat = SEAT_COLOR[w.rigSeat[w.dRig[d]!]! & 7]!;
      v.angle = (-w.dFace[d]! * Math.PI) / 180;
      v.half = (DOME_HALF * Math.PI) / 180;
    }
    const eyes = this.eyes;
    let holes = 0;
    for (let n = 0; n < w.nev; n++) if (ev[n * EV_STRIDE] === EV.CARVE) holes++;
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE;
      const x = ev[o + 1]!;
      const y = ev[o + 2]!;
      const a = ev[o + 3]!;
      const b = ev[o + 4]!;
      switch (ev[o]) {
        case EV.EXPLOSION:
          if (!eyes.spot(x, y, ev[o + 5]!)) { if (a >= 38) this.beyond(x, y, 0.8); break; }
          if (a > 0) this.explosion(x, y, a, holes > 0);
          else {
            this.spray(x, y, 6, -Math.PI / 2, 1.2, 190, 0.35, SPARK_HOT);
            this.flare(x, y, 13, 0.8, G_FIRE, 0.14);
            for (let k = this.count(1.6); k > 0; k--) this.puff(x, y, (this.rand.next() - 0.5) * 30, -20, 3.4, 1.6, 0.5, 0.7, 0, true, 6);
          }
          break;
        // (Where the own shell struck is known, also if nobody can be seen there. The place counts, not whose beam it was: a
        // piece torn off a rig in sight may lie far away in the dark.)
        case EV.HIT: if (eyes.spot(x, y, ev[o + 6]!)) this.hit(w, x, y, b, ev[o + 5]!, ev[o + 7]!); break;
        case EV.SNAP: if (a >= 0 ? eyes.rig(a) : eyes.spot(x, y)) this.snap(w, x, y, b, ev[o + 6]!); break;
        case EV.LANDING: if (eyes.rig(a)) this.landing(x, y, b); break;
        case EV.CORE_HIT: {
          if (!eyes.rig(a)) break;
          const seat = SEAT_COLOR[w.rigSeat[a]! & 7]!;
          this.rigs.coreHit(a);
          this.spray(x, y, 14, -Math.PI / 2, 2.6, 230, 0.6, SPARK_SEAT + seat);
          this.ringAt(x, y, 34, 0.7, 0.25);
          break;
        }
        case EV.CORE_OUT: {
          if (!eyes.rig(a)) break;
          const seat = SEAT_COLOR[w.rigSeat[a]! & 7]!;
          this.flare(x, y, 120, 0.9, G_SEAT + seat, 0.7, 0.2);
          this.ringAt(x, y, 70, 0.8, 0.45);
          this.spray(x, y, 26, -Math.PI / 2, Math.PI, 260, 0.7, SPARK_SEAT + seat);
          this.light(x, y, 180, 1, G_SEAT + seat, 0.7);
          break;
        }
        case EV.SHIELD:
          if (a < DOMES && eyes.rig(w.dRig[a]!)) {
            this.domeHit(a, x, y, !this.blast(w, x, y));
            if (ev[o + 5] === 0) this.domeOut(this.domes[a]!);
          }
          break;
        case EV.FLAK: if (eyes.rig(a)) this.flak(b, ev[o + 5]!, x, y); else if (eyes.spot(x, y)) this.airburst(x, y, -Math.PI / 2, Math.PI); break;
        case EV.SURGE: {
          if (!eyes.rig(a)) { this.beyond(x, y, 1); break; }
          const c = G_SEAT + (SEAT_COLOR[w.rigSeat[a]! & 7]!);
          this.flare(x, y, 150, 0.9, c, 0.6, 0.3);
          this.flare(x, y, 60, 1, G_WHITE, 0.25, 0.5);
          this.light(x, y, 260, 1.2, c, 0.6);
          this.camera.jolt(4, x, y);
          break;
        }
        case EV.CARVE:
          if (w.newCarves[ev[o + 7]!]?.shape === 'fall') this.breakOff(a, ev[o + 5]!, b, ev[o + 6]!);
          break;
        case EV.CORE_LOST: if (!eyes.rig(a)) this.beyond(x, y, 1); else this.coreLoss(x, y, SEAT_COLOR[w.rigSeat[a]! & 7]!); break;
        case EV.PART_LOST:
          if ((a >= 0 ? !eyes.rig(a) : !eyes.spot(x, y)) || ev[o + 5] === PART_TANK) break;
          this.flare(x, y, 34, 1, G_FIRE, 0.3);
          this.spray(x, y, 16, -Math.PI / 2, 2.4, 240, 0.7, SPARK_HOT);
          this.smoker(x, y, 5, 3.5, 5, 0.6, b);
          break;
        case EV.TANK:
          // (The place counts, as with beams: a drum torn off a rig in sight may lie far away in the dark.)
          if (eyes.spot(x, y, ev[o + 6]!)) this.fuelBlast(x, y, ev[o + 5]!, b);
          else this.beyond(x, y, 0.4 + 0.5 * b);
          break;
        case EV.GROUND_FALL: this.crumble(w); break;
        case EV.COG: this.cogTaken(x, y); break;
        case EV.LAMP_HIT: this.lampHit(x, y); break;
        case EV.LAMP_OUT: this.lampOut(x, y); break;
        // (The blast is an explosion like any other; this is the lid that flies off.)
        case EV.MINE: this.ringAt(x, y, 80 + 20 * b, 0.9, 0.4); this.spray(x, y, 20, -Math.PI / 2, 0.7, 420, 0.8, SPARK_HOT); break;
        case EV.CAN: this.canTaken(x, y); break;
        case EV.WON: this.triumph(x, y); break;
        case EV.EMP: if (eyes.spot(x, y, b)) this.pulse(x, y, a); this.empOn(w, x, y, a); break;
        case EV.SPLIT:
          if (!eyes.spot(x, y)) break;
          this.flare(x, y, 30, 1, G_HOT, 0.2);
          this.spray(x, y, 12, 0, Math.PI, 160, 0.4, SPARK_HOT);
          this.puff(x, y, 0, -4, 8, 1.6, 0.6, 1, 0.6);
          break;
        default:
      }
    }
    this.shells(w);
    this.levelling(w);
    this.thrusting(w);
    if (w.tick % DRIVE_EVERY === 0) this.driving(w);
  }

  /** Whether something has just gone off near a shield: then it held off a blast. Otherwise it has swallowed a shell, which is gone without one. */
  private blast(w: World, x: number, y: number): boolean {
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE, r = w.events[o + 3]!, dx = w.events[o + 1]! - x, dy = w.events[o + 2]! - y;
      if (w.events[o] === EV.EXPLOSION && r > 0 && dx * dx + dy * dy < (r + 12) * (r + 12)) return true;
    }
    return false;
  }

  /** Side jets blow, and legs strike the ground. */
  private levelling(w: World): void {
    const q = this.rand;
    const { rigs } = this;
    for (let r = 0; r < w.nr; r++) {
      const t = w.rigOut[r] === 0 ? w.rigLevelT[r]! : 0;
      const was = this.wasLevel[r]!;
      this.wasLevel[r] = t;
      if (t <= 0 || rigs.ok[r] === 0 || !this.eyes.rig(r)) continue;
      const fresh = was <= 0 || t < was;
      if (w.rigGear[r] === GEAR_JETS) {
        // Thin vapour, a breath of it every few ticks.
        if ((w.tick + r) % 5 !== 0) continue;
        for (let k = 0; k < 2; k++) {
          const v = rigs.pod[r * 2 + k]!;
          if (Math.abs(v) < 0.5 || this.count(0.7) === 0) continue;
          const d = v > 0 ? 1 : -1, dx = -rigs.sin[r]! * d, dy = rigs.cos[r]! * d, speed = 80 + q.next() * 70;
          this.puff(rigs.podX(r, k) + dx * (POD_MOUTH + 16), rigs.podY(r, k) + dy * (POD_MOUTH + 16), dx * speed + (q.next() - 0.5) * 24, dy * speed + (q.next() - 0.5) * 24, 2 + q.next(), 2.2, 0.4, 0.4 + q.next() * 0.3, 0, true, 4);
        }
      } else if (w.rigGear[r] === GEAR_LEGS && t >= FEET_DOWN && (fresh || was < FEET_DOWN)) {
        for (let k = 0; k < 2; k++) {
          const x = rigs.footX[r * 2 + k]!, y = rigs.footY[r * 2 + k]!;
          for (let i = this.count(5); i > 0; i--) {
            const s = i % 2 ? 1 : -1;
            this.puff(x + s * 4, y - 1, s * (18 + q.next() * 46), -4 - q.next() * 12, 3 + q.next() * 3, 2, 0.65, 0.6 + q.next() * 0.6, 0, true, 5);
          }
          for (let i = this.count(3); i > 0; i--) this.clod(x, y - 1, -Math.PI * (0.15 + 0.7 * q.next()), 60 + q.next() * 70, 0.9 + q.next() * 1.1, false);
        }
      }
    }
  }

  /**
   * Burning thrusters: near the ground they blow lit dust to both sides, higher up they leave thin smoke and a few embers. Every third tick,
   * from one thruster of the rig, so that eight rigs in the air cost little.
   */
  private thrusting(w: World): void {
    const q = this.rand;
    const { rigs } = this;
    for (let r = 0; r < w.nr; r++) {
      const v = rigs.burn[r]!, n = rigs.thrFrom[r + 1]! - rigs.thrFrom[r]!;
      if (v < 0.25 || n === 0 || (w.tick + r) % 3 !== 0 || !this.eyes.rig(r) || !this.near(rigs.midX[r]!, rigs.midY[r]!)) continue;
      // From afar half of it is as good.
      if (this.camera.k < 0.55 && q.next() < 0.5) continue;
      const i = rigs.thrFrom[r]! + Math.floor(q.next() * n), j = rigs.thr[i]!;
      if (!rigs.burns(w, j)) continue;
      const dx = -rigs.sin[r]!, dy = rigs.cos[r]!, x = w.jx[j]! + dx * NOZZLE, y = w.jy[j]! + dy * NOZZLE;
      const room = rigs.room[i]!;
      if (rigs.cough[r]! > 0) { if (this.count(0.8) > 0) this.puff(x, y, dx * 40 + (q.next() - 0.5) * 30, dy * 40, 4 + q.next() * 2, 2.2, 0.8, 0.8 + q.next() * 0.5, 0.25); continue; }
      if (room < FLAME_REACH && dy > 0.3) {
        const near = 1 - room / FLAME_REACH;
        for (let k = this.count(0.6 + 1.5 * near); k > 0; k--) {
          const s = q.next() < 0.5 ? -1 : 1;
          this.puff(x + dx * room + s * (4 + q.next() * 10), y + dy * room - 2, s * (50 + 120 * near * (0.5 + q.next())) + w.jvx[j]! * 0.2, -4 - q.next() * 16, 7 + q.next() * 6, 2.6, 1, 0.8 + q.next() * 0.8, 0.5 * near, true, 6);
        }
        if (room < 40 && q.next() < 0.25 * this.amount) this.clod(x + dx * room, y + dy * room - 2, -Math.PI * (q.next() < 0.5 ? 0.12 + 0.2 * q.next() : 0.68 + 0.2 * q.next()), 70 + q.next() * 90, 0.7 + q.next() * 0.8, q.next() < 0.5);
      } else if (this.count(0.42) > 0) this.puff(x + dx * 40, y + dy * 40, dx * 70 + (q.next() - 0.5) * 26 + w.jvx[j]! * 0.3, dy * 70 + (q.next() - 0.5) * 20 + w.jvy[j]! * 0.3, 3.4 + q.next() * 2.4, 2.6, 0.42, 0.9 + q.next() * 0.7, 0.5);
      if (q.next() < 0.3 * this.amount) this.spark(x + dx * 16, y + dy * 16, Math.atan2(dy, dx) + (q.next() - 0.5) * 0.7, 110 + q.next() * 130, 0.35 + q.next() * 0.5, SPARK_HOT, 0.6);
    }
  }

  /** Whether something there, or its smoke in a moment, can be in the picture. */
  private near(x: number, y: number): boolean {
    const c = this.camera;
    return Math.abs(x - c.x) < c.w / 2 / c.k + 260 && Math.abs(y - c.y) < c.h / 2 / c.k + 260;
  }

  /** Rigs on the move: dust and dirt behind the wheels that touch the ground, the more the bigger they are, and smoke from the back. */
  private driving(w: World): void {
    const q = this.rand;
    const { rigs } = this;
    for (let r = 0; r < w.nr; r++) {
      if (w.rigAlive[r] === 0 || w.rigOut[r] !== 0 || !this.eyes.rig(r) || rigs.shown[r]! < 0.5) continue;
      const pull = w.rigThrottle[r]!;
      const c = w.rigCore[r]!;
      if (w.bodyTouch[w.jBody[c]!] !== 0) {
        let made = 0;
        for (let j = w.rigJ0[r]!; j < w.rigJ1[r]! && made < 4; j++) {
          if ((w.jFlags[j]! & (F_WHEEL | F_DEAD | F_DEBRIS)) !== F_WHEEL) continue;
          const v = w.jvx[j]!, slip = rigs.slip[j]!;
          const spins = slip > SPIN_SPEED || slip < -SPIN_SPEED;
          if ((v < DUST_SPEED && v > -DUST_SPEED && !spins) || !rigs.onGround(w, j)) continue;
          made++;
          const size = w.jr[j]!;
          const big = size / 8;
          const low = w.jy[j]! + size;
          const back = (spins ? slip : v) > 0 ? -1 : 1;
          for (let i = this.count(0.42 + 0.2 * big + (spins ? 0.5 : 0)); i > 0; i--) {
            this.puff(w.jx[j]! + back * size * (0.4 + 0.6 * q.next()), low - 1, v * 0.25 + back * (4 + q.next() * (spins ? 50 : 14)), -4 - q.next() * (8 + 5 * big), (3 + q.next() * 2.4) * (0.6 + 0.4 * big), 2.3, 0.72, 0.75 + q.next() * 0.7, 0, true, 5);
          }
          // Dirt off the tread; a wheel that spins on the spot digs it out.
          if (pull !== 0 && q.next() < (spins ? 0.8 : 0.13 + 0.12 * big) * this.amount) {
            this.clod(w.jx[j]! + back * size * 0.5, low - 1, -Math.PI / 2 + back * (0.4 + q.next() * 0.6), (40 + q.next() * 70) * (0.8 + 0.2 * big), (0.7 + q.next() * 0.7) * (0.75 + 0.25 * big), false);
          }
        }
      }
      if (pull === 0) continue;
      const steps = rigs.engine[r]!;
      if (steps > 0 && rigs.ok[r] !== 0) {
        // Out of its exhausts, one after the other.
        if (this.count(0.38 + 0.14 * steps) > 0) {
          const i = Math.floor(q.next() * steps);
          const x = rigs.placeX(r, PIPE_X[i]!, PIPE_Y - 1), y = rigs.placeY(r, PIPE_X[i]!, PIPE_Y - 1);
          this.puff(x, y, rigs.sin[r]! * 26 + w.jvx[c]! * 0.35, -rigs.cos[r]! * 26 - q.next() * 8, 2 + q.next() * 1.2 + 0.25 * steps, 2.6, 0.5, 0.9 + q.next() * 0.7, 0.16 + 0.06 * steps);
        }
      } else if (w.tick % (DRIVE_EVERY * 2) === 0 && this.count(0.8) > 0) {
        const back = pull > 0 ? -1 : 1;
        this.puff(w.jx[c]! + back * 20, w.jy[c]! - 16, back * (14 + q.next() * 12) + w.jvx[c]! * 0.3, -16 - q.next() * 10, 2.6 + q.next() * 1.4, 2.4, 0.5, 0.9 + q.next() * 0.6, 0.12);
      }
    }
  }

  private hit(w: World, x: number, y: number, beam: number, damage: number, how: number): void {
    const mat = beam >= 0 ? w.bMat[beam]! : 1;
    const soft = MATERIALS[mat]!.id === 'timber' || MATERIALS[mat]!.id === 'stone';
    if (how === 1) {
      if (damage > 0.05) this.spray(x, y, 2, -Math.PI / 2, 1.6, 110, 0.3, soft ? SPARK_CHIP : SPARK_HOT);
      return;
    }
    this.spray(x, y, 5 + 8 * Math.min(1, damage), -Math.PI / 2, 2.6, 210, 0.45, SPARK_HOT);
    if (soft) this.spray(x, y, 7, -Math.PI / 2, 2.6, 150, 0.8, SPARK_CHIP);
    this.flare(x, y, 16 + 14 * Math.min(1, damage), 0.9, G_HOT, 0.13);
  }

  private snap(w: World, x: number, y: number, beam: number, mat: number): void {
    const a = w.bA[beam]!;
    const b = w.bB[beam]!;
    const ax = w.jx[a]!;
    const ay = w.jy[a]!;
    const dx = w.jx[b]! - ax;
    const dy = w.jy[b]! - ay;
    const len = Math.sqrt(dx * dx + dy * dy);
    const ang = Math.atan2(dy, dx);
    const q = this.rand;
    const timber = mat === MAT_TIMBER;
    this.spray(x, y, timber ? 5 : 11, -Math.PI / 2, 2.6, 150, 0.5, timber ? SPARK_CHIP : SPARK_HOT);
    if (timber || MATERIALS[mat]!.id === 'stone') this.spray(x, y, 8, -Math.PI / 2, 2.8, 120, 0.9, SPARK_CHIP);
    else this.flare(x, y, 15, 0.9, G_HOT, 0.12);
    if (len < 4) return;
    const p = this.pieces;
    for (let k = 0; k < 2; k++) {
      const j = k ? b : a;
      const i = p.add(1.6 + q.next() * 1.4);
      const o = p.col;
      const l = len * (0.3 + q.next() * 0.16);
      const f = k ? 1 - l / 2 / len : l / 2 / len;
      o.x[i] = ax + dx * f; o.y[i] = ay + dy * f;
      o.vx[i] = w.jvx[j]! * 0.7 + (q.next() - 0.5) * 70; o.vy[i] = w.jvy[j]! * 0.7 - q.next() * 60;
      o.rot[i] = ang; o.spin[i] = (q.next() - 0.5) * 9; o.len[i] = l; o.mat[i] = mat; o.seed[i] = q.next() * 40; o.rest[i] = 0;
    }
  }

  private landing(x: number, y: number, speed: number): void {
    const n = clamp(speed / 60, 1, 7);
    for (let i = this.count(n * 2); i > 0; i--) {
      const s = i % 2 ? 1 : -1;
      this.puff(x + s * this.rand.next() * 18, y + 2, s * (20 + this.rand.next() * speed * 0.4), -6 - this.rand.next() * 10, 4 + this.rand.next() * 4, 1.9, 0.7, 0.7 + this.rand.next() * 0.8, 0, true, 5);
    }
    if (speed > 160) {
      for (let i = this.count(4); i > 0; i--) this.clod(x, y, -Math.PI * (0.15 + 0.7 * this.rand.next()), 60 + speed * 0.3, 1.2 + this.rand.next() * 1.4, false);
      this.camera.jolt(speed * 0.012, x, y);
    }
  }

  /** Ground that has come loose: dust all along it. */
  private crumble(w: World): void {
    const t = w.terrain;
    if (!t) return;
    const n = Math.min(t.fallCount, t.fallX.length);
    for (let i = 0; i < n; i++) {
      const x = t.fallX[i]!;
      const y = t.fallY[i]!;
      if (!this.eyes.spot(x, y)) continue;
      for (let k = this.count(2.4); k > 0; k--) {
        this.puff(x + (this.rand.next() - 0.5) * 40, y + (this.rand.next() - 0.5) * 24, (this.rand.next() - 0.5) * 30, 10 + this.rand.next() * 40, 9 + this.rand.next() * 10, 1.4, 0.7, 1.2 + this.rand.next(), 0, true, -8);
      }
      for (let k = this.count(2); k > 0; k--) this.clod(x, y, this.rand.next() * TAU, 30 + this.rand.next() * 40, 1.5 + this.rand.next() * 3, false);
    }
  }

  private empOn(w: World, x: number, y: number, r: number): void {
    for (let k = 0; k < w.nr; k++) {
      const c = w.rigCore[k]!;
      const dx = w.jx[c]! - x;
      const dy = w.jy[c]! - y;
      if (dx * dx + dy * dy < (r + 40) * (r + 40)) this.rigs.goDark(k, EMP_TICKS / 60);
    }
  }

  /** New shells flash at their gun; every shell leaves a trail. */
  private shells(w: World): void {
    this.tShell.fill(-1);
    for (let i = 0; i < w.ns; i++) {
      const id = w.shId[i]!;
      const kind = w.shKind[i]!;
      const fresh = id >= this.seen;
      if (!fresh && w.shLive[i] === 0) continue;
      if (!this.eyes.shell(i)) { if (fresh && kind !== PELLET && SHELLS[kind]!.speed > 0) this.beyond(w.shPX[i]!, w.shPY[i]!, 0.6); continue; }
      let sx = w.shPX[i]!;
      let sy = w.shPY[i]!;
      if (fresh && SHELLS[kind]!.speed > 0 && this.eyes.rig(w.shOwner[i]!)) {
        const j = this.gunOf(w, w.shOwner[i]!, kind, sx, sy);
        if (j >= 0) {
          const ang = Math.atan2(w.shVY[i]!, w.shVX[i]!);
          const part = w.jPart[j]!;
          if (this.fired !== w.tick || this.firedJoint !== j) {
            this.fired = w.tick;
            this.firedJoint = j;
            this.rigs.point(j, ang, 1.3, 1);
            this.muzzle(w.jx[j]!, w.jy[j]!, ang, part, kind);
          }
          sx = w.jx[j]! + Math.cos(ang) * BARREL[part]!;
          sy = w.jy[j]! + Math.sin(ang) * BARREL[part]!;
        }
      }
      if (kind === RAIL || kind === SURGE) {
        if (kind === RAIL) this.ray(sx, sy, w.shX[i]!, w.shY[i]!, 0.75, G_HOT, 1, id);
        else if (!this.eyes.rig(w.shOwner[i]!)) this.ray(sx, sy, w.shX[i]!, w.shY[i]!, 0.95, G_HOT, 1.35, id);
        else this.ray(sx, sy, w.shX[i]!, w.shY[i]!, 0.95, G_SEAT + (SEAT_COLOR[w.rigSeat[Math.max(0, w.shOwner[i]!)]! & 7]!), 1.35, id);
        if (w.shLive[i] !== 0 && this.ground && this.ground.solid(w.shX[i]!, w.shY[i]!)) this.flare(w.shX[i]!, w.shY[i]!, 26, 0.8, G_HOT, 0.3);
        continue;
      }
      if (w.shLive[i] === 0) continue;
      let t = -1;
      for (let k = 0; k < TRAILS; k++) if (this.tId[k] === id) { t = k; break; }
      if (t < 0) {
        t = this.trailSlot();
        this.tId[t] = id;
        this.tKind[t] = kind;
        this.tLen[t] = 0;
        this.tHead[t] = 0;
        this.tLive[t] = 1;
        this.trailPoint(t, sx, sy);
      }
      this.tShell[t] = i;
      this.trailPoint(t, w.shX[i]!, w.shY[i]!);
    }
    this.seen = w.shSerial;
    for (let k = 0; k < TRAILS; k++) {
      if (this.tId[k]! < 0) continue;
      this.tLive[k] = this.tShell[k]! >= 0 ? 1 : 0;
      // A trail without its shell shortens from behind.
      if (this.tLive[k] === 0) {
        this.tLen[k] = this.tLen[k]! - 2;
        if (this.tLen[k]! <= 1) this.tId[k] = -1;
      }
    }
  }
  private fired = -1;
  private firedJoint = -1;

  private trailSlot(): number {
    let worst = 0;
    let least = Infinity;
    for (let k = 0; k < TRAILS; k++) {
      if (this.tId[k]! < 0) return k;
      const v = this.tLen[k]! + (this.tLive[k] ? 1000 : 0) + (this.tKind[k] === PELLET ? 0 : 500);
      if (v < least) { least = v; worst = k; }
    }
    return worst;
  }
  private trailPoint(t: number, x: number, y: number): void {
    const h = (this.tHead[t]! + 1) % TRAIL_POINTS;
    this.tHead[t] = h;
    this.tx[t * TRAIL_POINTS + h] = x;
    this.ty[t * TRAIL_POINTS + h] = y;
    if (this.tLen[t]! < TRAIL_POINTS) this.tLen[t] = this.tLen[t]! + 1;
  }

  private gunOf(w: World, rig: number, kind: number, x: number, y: number): number {
    if (rig < 0 || rig >= w.nr) return -1;
    const id = SHELLS[kind]!.id;
    let best = -1;
    let near = 34 * 34;
    for (let j = w.rigJ0[rig]!; j < w.rigJ1[rig]!; j++) {
      const p = w.jPart[j]!;
      if (p < 0 || PARTS[p]!.shell !== id || (w.jFlags[j]! & F_DEAD) !== 0) continue;
      const dx = w.jx[j]! - x;
      const dy = w.jy[j]! - y;
      if (dx * dx + dy * dy < near) { near = dx * dx + dy * dy; best = j; }
    }
    return best;
  }

  // --- time ----------------------------------------------------------------------------------------

  advance(dt: number, w: World | null): void {
    if (dt <= 0) return;
    this.clock += dt;
    const q = this.rand;
    const wind = this.wind;
    this.flares.advance(dt);
    this.rings.advance(dt);
    this.rays.advance(dt);
    this.bolts.advance(dt);
    this.flashes.advance(dt);
    this.hits.advance(dt);
    this.far.advance(dt);
    for (const d of this.domes) if (d.flash > 0) d.flash = Math.max(0, d.flash - dt * 1.7);
    {
      const { x, y, vx, vy } = this.flares.col;
      for (let i = 0; i < this.flares.n; i++) {
        x[i] = x[i]! + vx[i]! * dt;
        y[i] = y[i]! + vy[i]! * dt;
        vx[i] = vx[i]! * (1 - 3 * dt);
        vy[i] = vy[i]! * (1 - 3 * dt);
      }
    }
    this.puffs.advance(dt);
    {
      const { x, y, vx, vy, rise } = this.puffs.col;
      const slow = Math.exp(-2.6 * dt);
      for (let i = 0; i < this.puffs.n; i++) {
        x[i] = x[i]! + (vx[i]! + wind * 0.45) * dt;
        y[i] = y[i]! + (vy[i]! - rise[i]!) * dt;
        vx[i] = vx[i]! * slow;
        vy[i] = vy[i]! * slow;
      }
    }
    this.sparks.advance(dt);
    {
      const { x, y, vx, vy, g, drag } = this.sparks.col;
      for (let i = 0; i < this.sparks.n; i++) {
        const f = 1 - drag[i]! * dt;
        vx[i] = vx[i]! * f;
        vy[i] = vy[i]! * f + g[i]! * dt;
        x[i] = x[i]! + vx[i]! * dt;
        y[i] = y[i]! + vy[i]! * dt;
      }
    }
    this.falling(this.clods, dt, 330 * this.pull);
    this.falling(this.pieces, dt, 330 * this.pull);
    if (this.drops.n > 0) this.falling(this.drops, dt, 330 * this.pull);
    this.smokers.advance(dt);
    {
      const { x, y, r, rate, due, warm, joint } = this.smokers.col;
      for (let i = 0; i < this.smokers.n; i++) {
        const j = joint[i]!;
        if (w && j >= 0 && j < w.nj && (w.jFlags[j]! & F_DEAD) === 0 && this.eyes.rig(w.jRig[j]!)) {
          x[i] = w.jx[j]!;
          y[i] = w.jy[j]!;
        }
        due[i] = due[i]! + rate[i]! * dt * (0.4 + 0.6 * this.amount);
        while (due[i]! >= 1) {
          due[i] = due[i]! - 1;
          const f = 1 - this.smokers.age[i]! / this.smokers.life[i]!;
          this.puff(x[i]! + (q.next() - 0.5) * r[i]!, y[i]! - q.next() * r[i]! * 0.5, (q.next() - 0.5) * 12, -26 - q.next() * 14, r[i]! * (0.6 + 0.5 * f), 2.2, 0.62 * (0.4 + 0.6 * f), 1.6 + q.next() * 1.2, warm[i]! * f * f, false, 20);
        }
      }
    }
  }

  /** Clods and splintered beams fall, and lie still where they meet the ground. */
  private falling(pool: Falling, dt: number, gravity: number): void {
    pool.advance(dt);
    const { x, y, vx, vy, rot, spin, rest } = pool.col;
    const ground = this.ground;
    for (let i = 0; i < pool.n; i++) {
      if (rest[i] !== 0) continue;
      vy[i] = vy[i]! + gravity * dt;
      const nx = x[i]! + vx[i]! * dt;
      const ny = y[i]! + vy[i]! * dt;
      if (ground && vy[i]! > 0 && ground.solid(nx, ny) && !ground.solid(x[i]!, y[i]! - 2)) {
        if (vy[i]! < 90) {
          rest[i] = 1;
          continue;
        }
        vy[i] = -vy[i]! * 0.3;
        vx[i] = vx[i]! * 0.5;
        spin[i] = spin[i]! * 0.5;
        continue;
      }
      x[i] = nx;
      y[i] = ny;
      rot[i] = rot[i]! + spin[i]! * dt;
    }
  }

  // --- drawing -----------------------------------------------------------------------------------------

  addLights(lights: Lights, w: World, alpha: number): void {
    const { x, y, r, a, c } = this.flashes.col;
    for (let i = 0; i < this.flashes.n; i++) {
      const f = 1 - this.flashes.age[i]! / this.flashes.life[i]!;
      lights.add(x[i]!, y[i]!, r[i]!, a[i]! * f * (0.4 + 0.6 * f), c[i]!);
    }
    for (let i = 0; i < w.ns; i++) {
      if (w.shLive[i] === 0 || !this.eyes.shell(i) || w.shKind[i] === PELLET || w.shKind[i] === RAIL || w.shKind[i] === SURGE) continue;
      lights.add(w.shPX[i]! + (w.shX[i]! - w.shPX[i]!) * alpha, w.shPY[i]! + (w.shY[i]! - w.shPY[i]!) * alpha, 72, 0.6, w.shKind[i] === EMP ? G_ELECTRIC : G_FIRE);
    }
    const s = this.rays.col;
    for (let i = 0; i < this.rays.n; i++) {
      const f = 1 - this.rays.age[i]! / this.rays.life[i]!;
      for (let k = 1; k < 4; k++) lights.add(s.x0[i]! + ((s.x1[i]! - s.x0[i]!) * k) / 3, s.y0[i]! + ((s.y1[i]! - s.y0[i]!) * k) / 3, 95, 0.9 * f, G_HOT);
    }
  }

  /** What lies behind the ground: the railgun's beam shows inside a ridge only through its own slot. */
  drawBehind(g: Ctx, f: Frame): void {
    if (this.rays.n > 0) this.drawRays(g, f);
  }

  draw(g: Ctx, w: World, f: Frame, alpha: number): void {
    const { K, left, top, ratio } = f;
    const k = K / ratio;
    const s = this.sprites;
    const world = (): void => g.setTransform(K, 0, 0, K, -left * K, -top * K);
    // Splintered halves of beams.
    if (this.pieces.n > 0) {
      const art = this.rigs.sheet(detailFor(K));
      const { x, y, rot, len, mat, seed } = this.pieces.col;
      const fat = Math.max(1, 1.8 / (2.8 * k));
      for (let i = 0; i < this.pieces.n; i++) {
        const ux = Math.cos(rot[i]!);
        const uy = Math.sin(rot[i]!);
        const l = len[i]!;
        g.globalAlpha = clamp((this.pieces.life[i]! - this.pieces.age[i]!) * 2.5, 0, 1);
        const flip = uy * 0.42 + ux * 0.91 < 0 ? -1 : 1;
        this.rigs.beam(g, art, f, x[i]! - (ux * l) / 2, y[i]! - (uy * l) / 2, ux, uy, flip, l, mat[i]!, true, fat, seed[i]!, 0);
      }
      g.globalAlpha = 1;
    }
    world();
    this.trails(g, k);
    // Clods.
    {
      const { x, y, r, rot, c } = this.clods.col;
      for (let i = 0; i < this.clods.n; i++) {
        const q = Math.max(r[i]!, 1 / k) * 1.35;
        const co = Math.cos(rot[i]!) * K;
        const si = Math.sin(rot[i]!) * K;
        g.globalAlpha = clamp((this.clods.life[i]! - this.clods.age[i]!) * 3, 0, 1);
        g.setTransform(co, si, -si, co, (x[i]! - left) * K, (y[i]! - top) * K);
        s.draw(g, c[i]!, 0, 0, q, q);
      }
      world();
    }
    // Smoke, then the fire inside the young smoke.
    {
      const { x, y, r, grow, a, warm, c } = this.puffs.col;
      const { age, life } = this.puffs;
      const x1 = f.right;
      const y1 = f.bottom;
      for (let i = 0; i < this.puffs.n; i++) {
        const u = age[i]! / life[i]!;
        const q = r[i]! * (1 + grow[i]! * (1 - (1 - u) * (1 - u)));
        if (x[i]! + q < left || x[i]! - q > x1 || y[i]! + q < top || y[i]! - q > y1) continue;
        g.globalAlpha = a[i]! * (1 - u) * Math.min(1, 0.4 + u * 8);
        s.draw(g, c[i]!, x[i]!, y[i]!, q, q);
      }
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this.puffs.n; i++) {
        if (warm[i]! <= 0) continue;
        const u = age[i]! / life[i]!;
        const v = warm[i]! * (1 - u * 2.4);
        if (v <= 0.02) continue;
        const q = r[i]! * (1 + grow[i]! * u);
        g.globalAlpha = Math.min(1, v) * a[i]!;
        s.draw(g, S_WARM, x[i]!, y[i]!, q * 1.1, q * 1.1);
      }
    }
    g.globalCompositeOperation = 'lighter';
    this.shellHeads(g, w, f, alpha);
    world();
    for (let solid = 1; solid >= 0; solid--) {
      g.globalCompositeOperation = solid ? 'source-over' : 'lighter';
      const { x, y, r, grow, flat, a, c, wait } = this.flares.col;
      const { age, life } = this.flares;
      for (let i = 0; i < this.flares.n; i++) {
        if ((c[i]! >= S_BALL && c[i]! < S_BURST) !== (solid === 1)) continue;
        const t = age[i]! - wait[i]!;
        if (t < 0) continue;
        const u = t / (life[i]! - wait[i]!);
        const q = r[i]! * (0.72 + grow[i]! * Math.sqrt(u) + 0.28 * Math.min(1, u * 6));
        g.globalAlpha = Math.min(1, a[i]! * (1 - u * u));
        s.draw(g, c[i]!, x[i]!, y[i]!, q, q * flat[i]!);
      }
    }
    if (this.rings.n > 0) {
      const { x, y, r, a } = this.rings.col;
      for (let i = 0; i < this.rings.n; i++) {
        const u = this.rings.age[i]! / this.rings.life[i]!;
        const q = Math.abs(r[i]!) * (0.2 + 0.8 * (1 - (1 - u) * (1 - u)));
        const cool = a[i]! < 0;
        g.globalAlpha = Math.abs(a[i]!) * (1 - u);
        if (cool) {
          g.strokeStyle = '#8fd4ff';
          g.lineWidth = Math.max(2.4 * (1 - u), 1.4 / k);
          g.beginPath();
          g.arc(x[i]!, y[i]!, q, 0, TAU);
          g.stroke();
        } else s.draw(g, S_RING, x[i]!, y[i]!, q, q);
      }
    }
    if (this.drops.n > 0) this.drawDrops(g, f);
    this.drawSparks(g, k);
    this.drawBolts(g, k);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    this.drawRays(g, f);
    world();
    this.drawDomes(g, k);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** Burning drops: a streak of fire while they fly, a small flame where they lie. */
  private drawDrops(g: Ctx, f: Frame): void {
    const { K, left, top, ratio } = f;
    const s = this.sprites, p = this.drops, least = (1.6 * ratio) / K;
    const { x, y, vx, vy, rest, r } = p.col;
    const beat = Math.floor(this.clock * 24);
    for (let i = 0; i < p.n; i++) {
      const u = p.age[i]! / p.life[i]!, fade = 1 - u * u, q = Math.max(least, r[i]!) * (0.6 + 0.4 * fade);
      g.setTransform(K, 0, 0, K, (x[i]! - left) * K, (y[i]! - top) * K);
      g.globalAlpha = 0.5 * fade;
      s.draw(g, G_FIRE, 0, 0, q * 6, q * 6);
      let ux = 0, uy = -1, long = 5 * q;
      if (rest[i] === 0) {
        const v = Math.sqrt(vx[i]! * vx[i]! + vy[i]! * vy[i]!) || 1;
        ux = -vx[i]! / v;
        uy = -vy[i]! / v;
        long = q * (4 + v * 0.03);
      }
      g.setTransform(ux * K, uy * K, -uy * K, ux * K, (x[i]! - left) * K, (y[i]! - top) * K);
      g.globalAlpha = fade;
      s.draw(g, S_FLAME + ((beat + i) % FLAMES), long * 0.8, 0, long, q * 2.2);
    }
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
  }

  private trails(g: Ctx, k: number): void {
    // All trails of one brightness are one path: six strokes, however many shells there are.
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let pass = 0; pass < 6; pass++) {
      const hot = pass >= 3;
      if (pass === 3) g.globalCompositeOperation = 'lighter';
      const part = pass === 0 ? 1 : pass === 1 ? 0.66 : pass === 2 ? 0.36 : pass === 3 ? 0.4 : pass === 4 ? 0.24 : 0.12;
      let any = false;
      g.beginPath();
      for (let t = 0; t < TRAILS; t++) {
        if (this.tId[t]! < 0 || this.tLen[t]! < 2) continue;
        if (hot && this.tLive[t] === 0) continue;
        const pellet = this.tKind[t] === PELLET;
        if (pellet && !hot) continue;
        const o = t * TRAIL_POINTS;
        const h = this.tHead[t]!;
        const n = Math.max(2, Math.min(this.tLen[t]!, Math.ceil((pellet ? 12 : TRAIL_POINTS) * part)));
        g.moveTo(this.tx[o + h]!, this.ty[o + h]!);
        for (let i = 1; i < n; i++) {
          const p = o + ((h - i + TRAIL_POINTS) % TRAIL_POINTS);
          g.lineTo(this.tx[p]!, this.ty[p]!);
        }
        any = true;
      }
      if (!any) continue;
      g.strokeStyle = pass === 0 ? 'rgba(150,180,212,.10)' : pass === 1 ? 'rgba(150,180,212,.13)' : pass === 2 ? 'rgba(160,190,216,.16)'
        : pass === 3 ? 'rgba(255,120,46,.42)' : pass === 4 ? 'rgba(255,170,84,.7)' : 'rgba(255,240,210,.95)';
      g.lineWidth = Math.max(pass < 3 ? 2.8 - pass * 0.5 : 1.2 + (pass - 3) * 0.4, (pass < 3 ? 1.8 : 1.5) / k);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
  }

  private shellHeads(g: Ctx, w: World, f: Frame, alpha: number): void {
    const { K, left, top, ratio } = f;
    const k = K / ratio;
    const s = this.sprites;
    for (let i = 0; i < w.ns; i++) {
      if (w.shLive[i] === 0 || !this.eyes.shell(i)) continue;
      const kind = w.shKind[i]!;
      if (kind === RAIL || kind === SURGE) continue;
      const row = SHELLS[kind]!;
      const x = w.shPX[i]! + (w.shX[i]! - w.shPX[i]!) * alpha;
      const y = w.shPY[i]! + (w.shY[i]! - w.shPY[i]!) * alpha;
      const pellet = kind === PELLET;
      const size = Math.max(pellet ? 0.35 : clamp(0.6 + row.mass * 0.12, 0.65, 1.4), (pellet ? 0.35 : 0.62) / k);
      const cool = kind === EMP;
      const ang = Math.atan2(w.shVY[i]!, w.shVX[i]!);
      const c = Math.cos(ang) * K * size;
      const d = Math.sin(ang) * K * size;
      g.setTransform(c, d, -d, c, (x - left) * K, (y - top) * K);
      g.globalAlpha = 0.85;
      s.draw(g, cool ? G_ELECTRIC : G_FIRE, 0, 0, 22, 22);
      g.globalAlpha = 1;
      s.draw(g, cool ? G_COOL : G_HOT, -3, 0, 9, 7);
      if (pellet) continue;
      s.draw(g, G_WHITE, -1.5, 0, 6, 5);
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#070912';
      g.beginPath();
      g.ellipse(2.4, 0, kind === DRILL ? 5 : 3.8, kind === DRILL ? 1.3 : 1.8, 0, 0, TAU);
      g.fill();
      g.fillStyle = cool ? '#9fdcff' : '#ffe9c4';
      g.fillRect(-1.6, -0.7, 1.6, 1.4);
      g.globalCompositeOperation = 'lighter';
    }
  }

  private drawSparks(g: Ctx, k: number): void {
    const p = this.sparks;
    if (p.n === 0) return;
    const { x, y, vx, vy, c } = p.col;
    let kinds = 0;
    for (let i = 0; i < p.n; i++) kinds |= 1 << c[i]!;
    g.lineCap = 'round';
    for (let kind = 0; kind < SPARK_SEAT + SEATS; kind++) {
      if ((kinds & (1 << kind)) === 0) continue;
      for (let tier = 0; tier < 2; tier++) {
        g.beginPath();
        let any = false;
        for (let i = 0; i < p.n; i++) {
          if (c[i] !== kind) continue;
          const u = p.age[i]! / p.life[i]!;
          if ((u < 0.55) !== (tier === 0)) continue;
          // A streak as long as it flies in a thirtieth of a second.
          const l = 0.036 * (1 - u * 0.6);
          const px = x[i]!;
          const py = y[i]!;
          g.moveTo(px, py);
          g.lineTo(px - vx[i]! * l, py - vy[i]! * l);
          any = true;
        }
        if (!any) continue;
        g.globalCompositeOperation = kind === SPARK_CHIP ? 'source-over' : 'lighter';
        g.globalAlpha = tier === 0 ? 0.95 : 0.65;
        g.strokeStyle = tier === 0 ? SPARK_YOUNG[kind]! : SPARK_OLD[kind]!;
        g.lineWidth = Math.max(tier === 0 ? 1 : 0.75, (tier === 0 ? 1.15 : 0.9) / k);
        g.stroke();
      }
    }
    g.globalCompositeOperation = 'lighter';
  }

  private drawBolts(g: Ctx, k: number): void {
    const p = this.bolts;
    if (p.n === 0) return;
    const { x0, y0, x1, y1, seed } = p.col;
    const flick = Math.floor(this.clock * 24);
    g.strokeStyle = '#b8e8ff';
    g.lineWidth = Math.max(0.9, 1.2 / k);
    g.globalAlpha = 0.85;
    g.beginPath();
    for (let i = 0; i < p.n; i++) {
      const n = 6;
      const dx = (x1[i]! - x0[i]!) / n;
      const dy = (y1[i]! - y0[i]!) / n;
      g.moveTo(x0[i]!, y0[i]!);
      for (let q = 1; q <= n; q++) {
        const o = (hash01(seed[i]! + q, flick) - 0.5) * 0.9;
        g.lineTo(x0[i]! + dx * q - dy * o, y0[i]! + dy * q + dx * o);
      }
    }
    g.stroke();
  }

  private drawRays(g: Ctx, f: Frame): void {
    const p = this.rays;
    if (p.n === 0) return;
    const { K, left, top, ratio } = f;
    const k = K / ratio;
    const { x0, y0, x1, y1, c, w } = p.col;
    const s = this.sprites;
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < p.n; i++) {
      const dx = x1[i]! - x0[i]!;
      const dy = y1[i]! - y0[i]!;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) continue;
      const u = p.age[i]! / p.life[i]!;
      const a = (1 - u) * (1 - u);
      const seat = c[i]! >= G_SEAT ? c[i]! - G_SEAT : -1;
      g.setTransform((dx / len) * K, (dy / len) * K, (-dy / len) * K, (dx / len) * K, (x0[i]! - left) * K, (y0[i]! - top) * K);
      for (let q = 0; q < 4; q++) {
        g.globalAlpha = a * (q === 0 ? 0.13 : q === 1 ? 0.32 : q === 2 ? 0.8 : 1);
        g.fillStyle = seat >= 0 && q < 3 ? TEAM_LINE[seat]! : q === 0 ? '#ff6a28' : q === 1 ? '#ff9a44' : q === 2 ? '#ffd9a0' : '#ffffff';
        const h = Math.max(q === 0 ? 14 : q === 1 ? 6.5 : q === 2 ? 2.8 : 1.1, (q === 0 ? 8 : q === 1 ? 4 : q === 2 ? 2 : 1) / k) * w[i]! * (1 - 0.45 * u);
        g.fillRect(0, -h / 2, len, h);
      }
      // Rings of pushed-away air along it.
      g.strokeStyle = 'rgba(255,220,170,.8)';
      g.lineWidth = Math.max(0.7, 0.9 / k);
      g.globalAlpha = 0.6 * a;
      g.beginPath();
      for (let d = 26; d < len - 10; d += 46) {
        g.moveTo(d + 2.2 + u * 3, 0);
        g.ellipse(d, 0, 2.2 + u * 3, 7.5 + u * 12, 0, 0, TAU);
      }
      g.stroke();
      g.globalAlpha = a;
      s.draw(g, c[i]!, 0, 0, 34, 34);
      s.draw(g, G_WHITE, 0, 0, 12, 12);
      s.draw(g, c[i]!, len, 0, 30, 30);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private drawDomes(g: Ctx, k: number): void {
    const s = this.sprites;
    for (let n = 0; n < this.domes.length; n++) {
      const d = this.domes[n]!;
      if (!d.on) continue;
      const a0 = d.angle - d.half;
      const a1 = d.angle + d.half;
      const { r } = d;
      // Between two ticks, like the beams it stands on.
      const x = this.rigs.x[d.joint] ?? d.x;
      const y = this.rigs.y[d.joint] ?? d.y;
      // Thinner as it is worn down, and flickering near its end.
      const strong = d.left > 0.3 ? 0.55 + 0.45 * d.left : 0.45 + 0.25 * Math.sin(this.clock * 40);
      const line1 = TEAM_LINE[d.seat]!;
      g.globalCompositeOperation = 'lighter';
      g.save();
      g.beginPath();
      if (d.half < Math.PI - 0.01) g.moveTo(x, y);
      g.arc(x, y, r, a0, a1);
      g.closePath();
      g.clip();
      // The skin: nothing in the middle, more toward the edge.
      g.strokeStyle = line1;
      for (let i = 0; i < 6; i++) {
        g.globalAlpha = (0.17 - i * 0.026) * strong;
        g.lineWidth = r * 0.055;
        g.beginPath();
        g.arc(x, y, r * (0.975 - i * 0.055), a0, a1);
        g.stroke();
      }
      g.globalAlpha = 0.16 * strong;
      g.lineWidth = Math.max(0.6, 0.8 / k);
      g.strokeStyle = TEAM_PALE[d.seat]!;
      g.beginPath();
      for (let i = 0; i < 3; i++) {
        const q = r * (0.3 + i * 0.29);
        g.moveTo(x + q, y);
        g.ellipse(x, y, q, r, 0, 0, TAU);
      }
      for (let i = 0; i < 4; i++) {
        const h = -0.25 + i * 0.36;
        const q = Math.sqrt(1 - h * h) * r;
        g.moveTo(x + q, y - h * r);
        g.ellipse(x, y - h * r, q, q * 0.12, 0, 0, TAU);
      }
      g.stroke();
      for (let i = 0; i < this.hits.n; i++) {
        if (this.hits.col.dome[i] !== n) continue;
        const u = this.hits.age[i]! / this.hits.life[i]!;
        g.lineWidth = Math.max(1.2, 1.2 / k);
        for (let q = 1; q <= 5; q++) {
          g.globalAlpha = Math.max(0, 0.75 - 0.1 * q) * (1 - u);
          g.beginPath();
          g.ellipse(this.hits.col.x[i]!, this.hits.col.y[i]!, q * (6 + u * 10), q * (3.4 + u * 5.5), this.hits.col.angle[i]! + Math.PI / 2, 0, TAU);
          g.stroke();
        }
      }
      g.restore();
      g.lineCap = 'round';
      g.strokeStyle = line1;
      g.globalAlpha = 0.2;
      g.lineWidth = Math.max(5.5, 5 / k);
      g.beginPath();
      g.arc(x, y, r, a0, a1);
      g.stroke();
      g.strokeStyle = TEAM_PALE[d.seat]!;
      g.globalAlpha = 0.85 * strong;
      g.lineWidth = Math.max(1.1, 1.3 / k);
      g.stroke();
      if (d.flash > 0) {
        // It has stopped a shell: all of it alight, from the skin inward.
        g.strokeStyle = TEAM_LINE[d.seat]!;
        for (let i = 0; i < 4; i++) { g.globalAlpha = 0.5 * d.flash; g.lineWidth = Math.max(8 + i * 9, (4 + i * 4) / k); g.stroke(); }
        g.strokeStyle = '#ffffff'; g.globalAlpha = d.flash; g.lineWidth = Math.max(3.4, 3 / k); g.stroke();
      }
      for (let i = 0; i < this.hits.n; i++) {
        if (this.hits.col.dome[i] !== n) continue;
        const u = 1 - this.hits.age[i]! / this.hits.life[i]!;
        const hx = this.hits.col.x[i]!;
        const hy = this.hits.col.y[i]!;
        const ha = this.hits.col.angle[i]!;
        g.globalAlpha = u;
        g.strokeStyle = '#fff0dc';
        g.lineWidth = Math.max(2.2, 2 / k);
        g.beginPath();
        g.arc(x, y, r, ha - 0.2 * (1.6 - u), ha + 0.2 * (1.6 - u));
        g.stroke();
        s.draw(g, G_SEAT + d.seat, hx, hy, 58, 58);
        s.draw(g, G_FIRE, hx, hy, 44 * u, 44 * u);
        s.draw(g, G_WHITE, hx, hy, 20 * u, 20 * u);
      }
    }
  }

  /** How many things are alive, for the debug line. */
  get alive(): number {
    return this.flares.n + this.puffs.n + this.sparks.n + this.clods.n + this.pieces.n + this.rings.n + this.drops.n;
  }
}
