// Draws every rig of a running battle: beams by material, with wear and damage as shape, joints, parts,
// wheels, Cores, fallen pieces and stones. Reads the arrays of the physics and never writes to them.
//
// Three views, by how thick a beam would be on screen:
//   close and middle: strips of the material, team colour in tubes along the rig's outline, in every
//   joint and in the Core;
//   wide: beams keep a thickness of about 3 pixels with a dark outline, the outline of the rig is all team
//   colour with a bright moonlit edge, and a soft halo lifts it off the ground.

import { GEAR_GYRO, GEAR_JETS, GEAR_LEGS, ENGINE_SPEED, MATERIALS, MAT_CABLE, MAT_CRADLE, PARTS, PART_TANK, PART_THRUSTER, PART_TRACK, TREAD_GRIP } from '../sim/constants';
import { CRADLE_BEAMS, F_CORE, F_DEAD, F_DEBRIS, F_FOOT, F_RUBBLE } from '../sim/physics';
import type { World } from '../sim/physics';
import { solidAt } from '../sim/terrain';
import { GRID, jointX, jointY } from '../sim/types';
import { Chains, drawBelt } from './belts';
import { GYRO_X, GYRO_Y, HIP_X, HIP_Y, PIPE_X, PIPE_Y, POD_MOUTH, POD_OUT, drawBallast, drawStrut, findPods, groundUnder, legsOut } from './devices';
import type { Lights } from './lights';
import { MOON_X, MOON_Y, OUTLINE, SEAT_COLOR, TEAM_LINE } from './palette';
import {
  DETAIL, P_CORE, P_CORE_OUT, P_CRACK, P_CRACKED, P_FOOT, P_GYRO, P_JOINT, P_JOINT_TEAM, P_LANTERN, P_LEG, P_LEG_FOOT, P_LIGHT, P_MOUNT, P_PART, P_PIPE, P_POD, P_RING,
  P_SPLIT, P_STRAP, P_TANK_WORN, P_TANK_WRECK, R_GLOW, R_HEAT, R_TUBE, R_WARM, RigSheet, STRIP, THICK, WIDE_CABLE, WIDE_DEBRIS, WIDE_HULL, WideSheet, detailFor, rowOf,
} from './rigArt';
import { FLAMES, G_FIRE, G_HOT, G_LANTERN, G_SEAT, G_WHITE, S_CLOD, S_FLAME, S_JET, CLODS } from './sprites';
import type { Sprites } from './sprites';
import { GLASS_HIGH, GLASS_LOW, GLASS_W, GLASS_X, TANK_WORN } from './tankArt';
import { TAU, clamp, context, hash01, makeCanvas, mix, rgba } from './util';
import type { Ctx } from './util';
import { WHEEL_KIND, WHEEL_SIZE, W_TRACK } from './wheelArt';

/** Thinnest beam on screen, in CSS pixels, without its outline. */
export const MIN_BEAM_PX = 3;
/** Below this many CSS pixels per unit the wide view is drawn. */
export const WIDE_BELOW = 0.8;

const WIDE_DARK = rgba(OUTLINE, 0.8);
/** Colour of the inner beams from afar. */
const INNER: readonly string[] = TEAM_LINE.map((c) => mix(c, '#141c30', 0.42));

/** Order of drawing: cables behind, armour in front. */
const LAYER: readonly number[] = MATERIALS.map((m) => ({ cable: 0, timber: 1, steel: 2, cradle: 3, stone: 4, plate: 5, reactive: 6 })[m.id]);

/**
 * Which beams make up the outline of a rig: those with joints on one side only, looking no further
 * than `reach` units around. Works on plain lists, so it can be tested.
 */
export function outlineBeams(
  xs: ArrayLike<number>, ys: ArrayLike<number>, j0: number, j1: number, a: ArrayLike<number>, b: ArrayLike<number>, b0: number, b1: number, out: Uint8Array, reach = 34,
): void {
  for (let i = b0; i < b1; i++) {
    const ax = xs[a[i]!]!;
    const ay = ys[a[i]!]!;
    const dx = xs[b[i]!]! - ax;
    const dy = ys[b[i]!]! - ay;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    let left = 0;
    let right = 0;
    for (let j = j0; j < j1; j++) {
      const px = xs[j]! - ax;
      const py = ys[j]! - ay;
      const along = (px * dx + py * dy) / len;
      if (along < -4 || along > len + 4) continue;
      const side = (px * dy - py * dx) / len;
      if (side > 3 && side < reach) left++;
      else if (side < -3 && side > -reach) right++;
    }
    out[i] = left === 0 || right === 0 ? 1 : 0;
  }
}

type Numbers = Float32Array<ArrayBuffer>;
function grow(a: Numbers, n: number): Numbers {
  const b = new Float32Array(Math.max(n, a.length * 2));
  b.set(a);
  return b;
}

/** Where the picture is: device pixels per unit, and the world point in its corner. */
export interface Frame {
  K: number;
  left: number;
  top: number;
  /** World coordinates of the right and bottom edge. */
  right: number;
  bottom: number;
  /** Device pixels per CSS pixel. */
  ratio: number;
}

/** By how much a wheel is drawn larger when everything small is drawn `big` times its size: large ones hardly are. */
export const wheelScale = (kind: number, big: number): number => Math.max(1, big * Math.sqrt(WHEEL_SIZE[0]! / WHEEL_SIZE[kind]!));

/**
 * How far a cable of this length hangs through in its middle, by its load (0 none, 1 breaking); `slack` is how much longer
 * than the way between its ends it is.
 */
export function cableSag(len: number, load: number, slack = 0): number {
  const own = len * len * 0.0001 * Math.max(0, 1 - Math.abs(load) * 5);
  const loose = slack > 0.2 ? Math.sqrt(0.375 * len * slack) : 0;
  return Math.min(len * 0.16, Math.max(own < len * 0.025 ? own : len * 0.025, loose));
}
/** Pieces a hanging cable is drawn in. */
const sagPieces = (len: number, wide: boolean): number => Math.min(wide ? 6 : 14, Math.max(wide ? 3 : 5, Math.ceil(len / (wide ? 80 : 28))));

/** Mouth of a thruster below its joint, and how long its flame is at full power, in units. */
export const NOZZLE = 8.2;
export const FLAME = 50;
/** How near the ground must be for a flame to strike it. */
export const FLAME_REACH = 84;
/** Below this share of its fuel a rig's flames stutter now and then. */
const LOW_FUEL = 0.1;
/** Seconds that thrusters cough on after the last drop. */
const COUGH = 1.1;

/** Seconds a rig takes to come out of the dark, or to go. */
const FADE = 0.4;

export class Rigs {
  /** Joint positions between the last tick and this one. */
  x = new Float32Array(512);
  y = new Float32Array(512);
  /** Box of each rig's living part, and whether it has any. */
  readonly boxX0 = new Float32Array(32);
  readonly boxY0 = new Float32Array(32);
  readonly boxX1 = new Float32Array(32);
  readonly boxY1 = new Float32Array(32);
  /** Beams drawn in the last frame, for the debug line. */
  drawn = 0;

  private readonly sheets: (RigSheet | null)[] = DETAIL.map(() => null);
  private wide: WideSheet | null = null;
  private readonly sprites: Sprites;
  private readonly lights: Lights;

  private world: World | null = null;
  private order = new Int32Array(0);
  private hull = new Uint8Array(0);
  private seed = new Float32Array(0);
  private nb = 0;
  // Per joint: how far a wheel has turned, where a gun points, how long it stays there, its kick; the beam
  // that tells how far the joint has turned with its rig, and that beam's angle when built.
  private spin = new Float32Array(512);
  private aim = new Float32Array(512);
  private aimLeft = new Float32Array(512);
  private aimShown = new Float32Array(512);
  private kick = new Float32Array(512);
  private turn = new Float32Array(512);
  private guide = new Int32Array(512).fill(-1);
  private guideAngle = new Float32Array(512);
  private readonly lantern = new Int32Array(32).fill(-1);
  /** How strongly the thrusters of each rig burn, 0 to 1: the strongest of `fire`. */
  readonly burn = new Float32Array(32);
  /** Seconds that they still cough because the fuel has run out. */
  readonly cough = new Float32Array(32);
  private readonly wasBurn = new Uint8Array(32);
  /** Every joint that had a thruster, rig by rig; those of rig r are from thrFrom[r] up to thrFrom[r + 1]. */
  thr = new Int32Array(0);
  readonly thrFrom = new Int32Array(33);
  /** By thruster: how strong its flame is, 0 to 1. It dies down a little more slowly than the push does. */
  private fire = new Float32Array(0);
  /** By thruster: the way from its mouth down to the ground, at most FLAME_REACH. */
  room = new Float32Array(0);
  /** By joint: 1 where a fuel tank was at the start. */
  private hadTank = new Uint8Array(0);
  /** Joints with the side jets of each rig (left, right), and how hard each blows: above 0 downward, below 0 upward. */
  readonly podJ = new Int32Array(64).fill(-1);
  readonly pod = new Float32Array(64);
  private gx = new Float32Array(0);
  private gy = new Float32Array(0);
  private readonly jet = new Float32Array(32);
  private readonly jetX = new Float32Array(32);
  private readonly jetY = new Float32Array(32);
  private readonly coreTurn = new Float32Array(32);
  private readonly hurt = new Float32Array(32);
  private readonly dark = new Float32Array(32);
  private clock = 0;
  // Per joint with a wheel: how fast it turns more than it rolls, in units per second (on the spot, in the air).
  slip = new Float32Array(512);
  // Tracks: joints that had one, and the beams between them.
  private trackJ = new Int32Array(0);
  private trackA = new Int32Array(0);
  private trackB = new Int32Array(0);
  private trackBeam = new Int32Array(0);
  private trackCut = new Uint8Array(0);
  private trackLive = new Uint8Array(0);
  private liveJ = new Int32Array(0);
  private readonly chains = new Chains();
  private readonly look = { k: 1, run: 0, step: 0, swing: 0, big: 1 };
  // Per rig: steps of engine and tread, the frame of its cradle (middle, cosine and sine; ok 0: it is no more).
  readonly engine = new Uint8Array(32);
  readonly tread = new Uint8Array(32);
  /** Dead weight on the cradle, by rig (only in missions; whoever loads a world sets it). */
  readonly ballast = new Float32Array(32);
  readonly midX = new Float32Array(32);
  readonly midY = new Float32Array(32);
  readonly cos = new Float32Array(32);
  readonly sin = new Float32Array(32);
  readonly ok = new Uint8Array(32);
  // The gyro's ring; the legs: which side of the cradle they came out of, and where their feet stand (left, right).
  private readonly gyroTurn = new Float32Array(32);
  private readonly gyroRate = new Float32Array(32);
  private readonly legSide = new Uint8Array(32);
  private readonly legLast = new Float32Array(32);
  /** Seconds since the legs came out of that side: as the rig rights itself they move on to the next one. */
  private readonly legNew = new Float32Array(32);
  readonly footX = new Float32Array(64);
  readonly footY = new Float32Array(64);
  /** Rigs the player at this screen cannot see: not drawn, nor their lights and signs. By index in the world. */
  readonly hidden = new Uint8Array(32);
  /** How much of each rig shows, 0 to 1: it fades in and out. */
  readonly shown = new Float32Array(32).fill(1);
  /** 1 for the rigs that the drawing under way is about. */
  private readonly mask = new Uint8Array(32).fill(1);
  private veil: HTMLCanvasElement | null = null;

  constructor(sprites: Sprites, lights: Lights) {
    this.sprites = sprites;
    this.lights = lights;
  }

  sheet(level: number): RigSheet {
    return (this.sheets[level] ??= new RigSheet(level));
  }

  /** Makes the bitmaps for the usual views before the battle, so it does not stutter later. */
  warmUp(): void {
    for (let i = 0; i < 3; i++) this.sheet(i);
    this.wide ??= new WideSheet();
  }

  attach(w: World): void {
    this.world = w;
    this.nb = w.nb;
    this.need(w.nj);
    this.guide.fill(-1);
    this.spin.fill(0); this.aimLeft.fill(0); this.kick.fill(0); this.turn.fill(0);
    this.slip.fill(0); this.gyroRate.fill(0); this.legLast.fill(0);
    this.burn.fill(0); this.cough.fill(0); this.wasBurn.fill(0); this.pod.fill(0); this.podJ.fill(-1);
    this.jet.fill(0); this.coreTurn.fill(0); this.hurt.fill(0); this.dark.fill(0);
    this.order = new Int32Array(w.nb);
    for (let i = 0; i < w.nb; i++) this.order[i] = i;
    // Rig by rig (so whole rigs can be skipped), and within a rig from back to front.
    this.order.sort((p, q) => w.bRig[p]! - w.bRig[q]! || LAYER[w.bMat[p]!]! - LAYER[w.bMat[q]!]! || p - q);
    this.seed = new Float32Array(w.nb);
    this.hull = new Uint8Array(w.nb);
    // The shape as designed: joints by their place on the grid.
    const gx = new Float32Array(w.nj);
    const gy = new Float32Array(w.nj);
    for (let j = 0; j < w.nj; j++) {
      const key = w.jKey[j]!;
      gx[j] = key >= 0 ? jointX(key) * GRID : w.jx[j]!;
      gy[j] = key >= 0 ? jointY(key) * GRID : w.jy[j]!;
    }
    for (let b = 0; b < w.nb; b++) {
      this.seed[b] = hash01(b, 5) * 60;
      const p = w.bA[b]!;
      const q = w.bB[b]!;
      const ang = Math.atan2(gy[q]! - gy[p]!, gx[q]! - gx[p]!);
      if (w.bMat[b] === MAT_CABLE) continue;
      if (this.guide[p]! < 0) { this.guide[p] = b; this.guideAngle[p] = ang; }
      if (this.guide[q]! < 0) { this.guide[q] = b; this.guideAngle[q] = ang; }
    }
    for (let r = 0; r < w.nr; r++) {
      outlineBeams(gx, gy, w.rigJ0[r]!, w.rigJ1[r]!, w.bA, w.bB, w.rigB0[r]!, w.rigB1[r]!, this.hull);
      // The cradle always wears the colour; its spokes never do.
      const b0 = w.rigB0[r]!;
      for (let b = b0; b < b0 + CRADLE_BEAMS; b++) this.hull[b] = b < b0 + 8 ? 1 : 0;
      // A lantern hangs from the outermost joint above the Core: left for one rig, right for the next.
      const side = r % 2 === 0 ? -1 : 1;
      let best = -1;
      let far = -Infinity;
      for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
        if (w.jPart[j]! >= 0 || (w.jFlags[j]! & (F_CORE | F_FOOT)) !== 0 || gy[j]! > 0) continue;
        const v = gx[j]! * side - Math.abs(gy[j]! + 40) * 0.35;
        if (v > far) { far = v; best = j; }
      }
      this.lantern[r] = best;
      this.readTuning(w, r);
    }
    this.readTracks(w);
    this.gx = gx;
    this.gy = gy;
    this.hadTank = new Uint8Array(w.nj);
    const thr: number[] = [];
    for (let r = 0; r < w.nr; r++) {
      this.thrFrom[r] = thr.length;
      for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
        if (w.jPart[j] === PART_THRUSTER) thr.push(j);
        else if (w.jPart[j] === PART_TANK) this.hadTank[j] = 1;
      }
      this.pods(w, r);
    }
    this.thrFrom.fill(thr.length, w.nr);
    this.thr = Int32Array.from(thr);
    this.fire = new Float32Array(thr.length);
    this.room = new Float32Array(thr.length).fill(FLAME_REACH);
  }

  /** Finds the joints that carry the side jets, now that some may have gone. */
  private pods(w: World, r: number): void {
    if (w.rigGear[r] !== GEAR_JETS) { this.podJ[r * 2] = -1; this.podJ[r * 2 + 1] = -1; return; }
    findPods(this.gx, this.gy, w.rigJ0[r]!, w.rigJ1[r]!, (j) => w.jPart[j]! < 0 && w.jKey[j]! >= 0 && (w.jFlags[j]! & (F_CORE | F_DEAD | F_DEBRIS)) === 0, this.podJ, r * 2);
  }
  private podGone(w: World, j: number): boolean { return j >= 0 && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) !== 0; }

  /** Steps of engine and tread, read back from what they did to the first wheel. */
  private readTuning(w: World, r: number): void {
    this.engine[r] = 0;
    this.tread[r] = 0;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
      const rolls = w.jPart[j]! >= 0 ? PARTS[w.jPart[j]!]!.rolls : undefined;
      if (!rolls) continue;
      this.engine[r] = clamp(Math.round((w.jSpeed[j]! / rolls.speed - 1) / ENGINE_SPEED), 0, 3);
      this.tread[r] = clamp(Math.round((w.jGrip[j]! / rolls.grip - 1) / TREAD_GRIP), 0, 3);
      return;
    }
  }

  private readTracks(w: World): void {
    const joints: number[] = [];
    for (let j = 0; j < w.nj; j++) if (w.jPart[j] === PART_TRACK) joints.push(j);
    const beams: number[] = [];
    if (joints.length > 1) for (let b = 0; b < w.nb; b++) if (w.jPart[w.bA[b]!] === PART_TRACK && w.jPart[w.bB[b]!] === PART_TRACK) beams.push(b);
    this.trackJ = Int32Array.from(joints);
    this.liveJ = new Int32Array(joints.length);
    this.trackLive = new Uint8Array(joints.length);
    this.trackBeam = Int32Array.from(beams);
    this.trackA = Int32Array.from(beams, (b) => w.bA[b]!);
    this.trackB = Int32Array.from(beams, (b) => w.bB[b]!);
    this.trackCut = new Uint8Array(beams.length);
    this.chains.n = 0;
    this.belts(w, true);
  }

  /** Looks whether a track or a beam between two of them has gone, and sorts out the belts again if so. */
  private belts(w: World, first: boolean): void {
    let changed = first;
    for (let i = 0; i < this.trackJ.length; i++) {
      const j = this.trackJ[i]!;
      const live = w.jPart[j] === PART_TRACK && (w.jFlags[j]! & F_DEAD) === 0 ? 1 : 0;
      if (live !== this.trackLive[i]) { this.trackLive[i] = live; changed = true; }
    }
    for (let e = 0; e < this.trackBeam.length; e++) {
      const a = this.trackA[e]!, b = this.trackB[e]!;
      const cut = w.bBroken[this.trackBeam[e]!] !== 0 || w.jPart[a] !== PART_TRACK || w.jPart[b] !== PART_TRACK ? 1 : 0;
      if (cut !== this.trackCut[e]) { this.trackCut[e] = cut; changed = true; }
    }
    if (!changed) return;
    let n = 0;
    for (let i = 0; i < this.trackJ.length; i++) if (this.trackLive[i] !== 0) this.liveJ[n++] = this.trackJ[i]!;
    this.chains.find(this.liveJ, n, this.trackA, this.trackB, this.trackCut, this.trackBeam.length);
  }

  /** Rigs in the dark are gone at once, without fading: for the first picture of a battle. */
  settle(): void { for (let r = 0; r < this.shown.length; r++) this.shown[r] = this.hidden[r] !== 0 ? 0 : 1; }

  private need(n: number): void {
    if (this.x.length >= n) return;
    this.x = grow(this.x, n); this.y = grow(this.y, n);
    this.spin = grow(this.spin, n); this.aim = grow(this.aim, n); this.aimLeft = grow(this.aimLeft, n); this.aimShown = grow(this.aimShown, n);
    this.kick = grow(this.kick, n); this.turn = grow(this.turn, n); this.guideAngle = grow(this.guideAngle, n); this.slip = grow(this.slip, n);
    const g = new Int32Array(this.x.length).fill(-1);
    g.set(this.guide);
    this.guide = g;
  }

  // --- once per tick -----------------------------------------------------------------------------

  /** A gun has fired or is about to: it turns to this angle (radians, y down) and stays there a while. */
  point(joint: number, angle: number, hold: number, kick: number): void {
    if (joint < 0 || joint >= this.aim.length) return;
    if (this.aimLeft[joint]! <= 0) this.aimShown[joint] = this.restAngle(joint);
    this.aim[joint] = angle;
    this.aimLeft[joint] = hold;
    if (kick > 0) {
      this.kick[joint] = kick;
      this.aimShown[joint] = angle;
    }
  }
  private restAngle(j: number): number {
    return (-this.world!.jPartFacing[j]! * Math.PI) / 180 + this.turn[j]!;
  }
  /** Direction a part points now, in radians (y down). */
  partAngle(j: number): number {
    const rest = this.restAngle(j);
    if (this.aimLeft[j]! <= 0) return rest;
    // Back to rest over the last half second.
    const f = clamp(this.aimLeft[j]! * 2, 0, 1);
    let d = this.aimShown[j]! - rest;
    d -= Math.round(d / TAU) * TAU;
    return rest + d * f;
  }

  coreHit(rig: number): void {
    this.hurt[rig] = 1;
  }
  /** Switched off by an EMP: lamps go out for a while. */
  goDark(rig: number, seconds: number): void {
    this.dark[rig] = Math.max(this.dark[rig]!, seconds);
  }

  tick(w: World, dt: number): void {
    if (w !== this.world || w.nb !== this.nb) this.attach(w);
    this.need(w.nj);
    const { jPart, jFlags, jx, jy, jpx, jpy } = w;
    for (let j = 0; j < w.nj; j++) {
      if ((jFlags[j]! & F_DEAD) !== 0) continue;
      const p = jPart[j]!;
      if (p < 0 && (jFlags[j]! & (F_CORE | F_RUBBLE)) === 0) continue;
      const b = this.guide[j]!;
      if (b >= 0 && w.bBroken[b] === 0) {
        const c = w.bA[b]!;
        const d = w.bB[b]!;
        this.turn[j] = Math.atan2(jy[d]! - jy[c]!, jx[d]! - jx[c]!) - this.guideAngle[j]!;
      }
      if (p >= 0 && WHEEL_KIND[p]! >= 0) this.roll(w, j, p, dt);
      else if ((jFlags[j]! & F_RUBBLE) !== 0) this.spin[j] = this.spin[j]! + (jx[j]! - jpx[j]!) / 4 + (jy[j]! - jpy[j]!) / 12;
      if (this.aimLeft[j]! > 0) {
        this.aimLeft[j] = this.aimLeft[j]! - dt;
        let d = this.aim[j]! - this.aimShown[j]!;
        d -= Math.round(d / TAU) * TAU;
        this.aimShown[j] = this.aimShown[j]! + d * Math.min(1, dt * 12);
      }
      if (this.kick[j]! > 0) this.kick[j] = Math.max(0, this.kick[j]! - dt * 4);
    }
    if (this.trackJ.length > 0) this.belts(w, false);
    for (let r = 0; r < w.nr; r++) {
      const c = w.rigCore[r]!;
      if (w.rigOut[r] !== 0) this.coreTurn[r] = this.coreTurn[r]! + (jx[c]! - jpx[c]!) / 12;
      if (w.rigHop[r]! > 0) {
        this.jet[r] = 0.34;
        const v = Math.sqrt(w.rigHopX[r]! * w.rigHopX[r]! + w.rigHopY[r]! * w.rigHopY[r]!) || 1;
        this.jetX[r] = w.rigHopX[r]! / v;
        this.jetY[r] = w.rigHopY[r]! / v;
      } else if (this.jet[r]! > 0) this.jet[r] = this.jet[r]! - dt;
      this.frameOf(w, r, jx, jy);
      this.device(w, r, dt);
      this.thrust(w, r, dt);
      if (this.hurt[r]! > 0) this.hurt[r] = this.hurt[r]! - dt * 3;
      if (this.dark[r]! > 0) this.dark[r] = this.dark[r]! - dt;
    }
  }

  /** Thrusters catch, burn, die down, or cough because they are dry; side jets open and close. */
  private thrust(w: World, r: number, dt: number): void {
    const on = w.rigBurn[r]!;
    if (on !== 0) this.cough[r] = 0;
    else if (this.wasBurn[r] !== 0 && w.rigDry[r] !== 0 && dt > 0) this.cough[r] = COUGH;
    else if (this.cough[r]! > 0) this.cough[r] = Math.max(0, this.cough[r]! - dt);
    this.wasBurn[r] = on;
    const beat = Math.floor(w.tick / 4), dying = Math.exp(-11 * dt);
    const cough = this.cough[r]! > 0 && hash01(beat, r + 40) < this.cough[r]! * 0.5 ? 0.6 : 0;
    const stutter = on !== 0 && w.rigFull[r]! < LOW_FUEL && hash01(beat, r + 80) < 0.3 ? 0.4 : 1;
    const dx = -this.sin[r]!, dy = this.cos[r]!;
    let most = 0;
    for (let i = this.thrFrom[r]!; i < this.thrFrom[r + 1]!; i++) {
      const j = this.thr[i]!;
      // (dt 0: the world was set to another moment, and everything is as it is there.)
      let v = this.burns(w, j) ? Math.max(w.jThrust[j]! * stutter, cough, dt === 0 || stutter < 1 ? 0 : this.fire[i]! * dying) : 0;
      if (v < 0.03) v = 0;
      this.fire[i] = v;
      if (v > most) most = v;
      if (v > 0 && (w.tick % 2 === 0 || dt === 0)) this.room[i] = this.clear(w, w.jx[j]! + dx * NOZZLE, w.jy[j]! + dy * NOZZLE, dx, dy);
    }
    this.burn[r] = most;
    if (w.rigGear[r] !== GEAR_JETS) return;
    if (this.podGone(w, this.podJ[r * 2]!) || this.podGone(w, this.podJ[r * 2 + 1]!)) this.pods(w, r);
    for (let k = 0; k < 2; k++) {
      const i = r * 2 + k, want = this.blows(w, r, k);
      this.pod[i] = dt === 0 ? want : this.pod[i]! + (want - this.pod[i]!) * Math.min(1, dt * 16);
      if (want === 0 && this.pod[i]! < 0.03 && this.pod[i]! > -0.03) this.pod[i] = 0;
    }
  }
  /** Units from a point along a direction until the ground begins. */
  private clear(w: World, x: number, y: number, dx: number, dy: number): number {
    const t = w.terrain;
    for (let d = 0; d < FLAME_REACH; d += 4) if (y + dy * d >= w.floorY || (t && solidAt(t, x + dx * d, y + dy * d))) return d;
    return FLAME_REACH;
  }
  /** Whether a joint has a thruster that can burn. */
  burns(w: World, j: number): boolean { return w.jPart[j] === PART_THRUSTER && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0; }
  /** Middle of a side jet in the world (0: left, 1: right); without a joint for it, the side of the cradle. */
  podX(r: number, k: number): number { const j = this.podJ[r * 2 + k]!, q = k === 0 ? -1 : 1; return j < 0 ? this.placeX(r, q * 24, 0) : this.x[j]! + q * POD_OUT * this.cos[r]!; }
  podY(r: number, k: number): number { const j = this.podJ[r * 2 + k]!, q = k === 0 ? -1 : 1; return j < 0 ? this.placeY(r, q * 24, 0) : this.y[j]! + q * POD_OUT * this.sin[r]!; }

  /** Turns a wheel by the ground it has covered; and on, where it spins on the spot or in the air. */
  private roll(w: World, j: number, part: number, dt: number): void {
    const r = w.jRig[j]!;
    const dx = w.jx[j]! - w.jpx[j]!, dy = w.jy[j]! - w.jpy[j]!;
    const t = this.turn[j]!;
    // Along the rig's own floor, which lies along the slope; unless the rig itself lies on its side.
    const c = Math.cos(t);
    const d = c > 0.5 ? dx * c + dy * Math.sin(t) : dx;
    let slip = 0;
    if (r >= 0 && w.rigOut[r] === 0 && w.rigBrace[r] === 0 && (w.jFlags[j]! & F_DEBRIS) === 0 && dt > 0) {
      const want = w.rigThrottle[r]! * w.jSpeed[j]!;
      if (want !== 0) {
        if (!this.onGround(w, j)) slip = want - d / dt;
        // Tracks bite: they never spin.
        else if (part !== PART_TRACK && Math.abs(d / dt) < 0.25 * Math.abs(want)) slip = want * 0.55;
      }
    }
    this.slip[j] = this.slip[j]! + (slip - this.slip[j]!) * Math.min(1, dt * 9);
    this.spin[j] = this.spin[j]! + (d + this.slip[j]! * dt) / w.jr[j]!;
  }

  /** Whether a wheel stands on something. */
  onGround(w: World, j: number): boolean {
    const r = w.jr[j]!, x = w.jx[j]!, y = w.jy[j]!;
    if (y + r + 2 > w.floorY) return true;
    const t = w.terrain;
    return t !== null && (solidAt(t, x, y + r + 2) || solidAt(t, x - r * 0.75, y + r * 0.75 + 1.5) || solidAt(t, x + r * 0.75, y + r * 0.75 + 1.5));
  }

  /** The gyro's ring, and the feet of the legs: they stand where they first met the ground. */
  private device(w: World, r: number, dt: number): void {
    const gear = w.rigGear[r]!;
    const t = w.rigOut[r] === 0 ? w.rigLevelT[r]! : 0;
    if (gear === GEAR_GYRO) {
      const rate = t > 0 || w.rigTilting[r] !== 0 ? 13 : 0;
      this.gyroRate[r] = this.gyroRate[r]! + (rate - this.gyroRate[r]!) * Math.min(1, dt * (rate > 0 ? 6 : 1.6));
      this.gyroTurn[r] = (this.gyroTurn[r]! + this.gyroRate[r]! * dt) % TAU;
      return;
    }
    if (gear !== GEAR_LEGS) return;
    if (t > 0) {
      // Out of the side of the cradle that is lowest now. (A little beyond the corner before they change.)
      const s = this.sin[r]!, c = this.cos[r]!;
      const low = Math.abs(c) >= Math.abs(s) ? (c > 0 ? 0 : 2) : s > 0 ? 1 : 3;
      const first = this.legLast[r]! <= 0 || t < this.legLast[r]!;
      const fresh = first || (low !== this.legSide[r] && Math.abs(Math.abs(c) - Math.abs(s)) > 0.2);
      if (fresh) this.legSide[r] = low;
      this.legNew[r] = first ? 1 : fresh ? 0 : this.legNew[r]! + dt;
      for (let k = 0; k < 2; k++) {
        const i = r * 2 + k;
        const hx = this.hipX(r, k), hy = this.hipY(r, k);
        const out = Math.sign(hx - this.midX[r]!) || 1;
        // A rig that drives on drags its feet along.
        this.footX[i] = fresh ? hx + out * 7 : clamp(this.footX[i]!, hx - 24, hx + 24);
        this.footY[i] = groundUnder(w, this.footX[i]!, hy, 84);
      }
    }
    this.legLast[r] = t;
  }
  private hipX(r: number, k: number): number {
    const q = this.legSide[r]!, s = k === 0 ? -HIP_X : HIP_X;
    const lx = q === 0 ? s : q === 1 ? HIP_Y : q === 2 ? -s : -HIP_Y;
    const ly = q === 0 ? HIP_Y : q === 1 ? -s : q === 2 ? -HIP_Y : s;
    return this.midX[r]! + lx * this.cos[r]! - ly * this.sin[r]!;
  }
  private hipY(r: number, k: number): number {
    const q = this.legSide[r]!, s = k === 0 ? -HIP_X : HIP_X;
    const lx = q === 0 ? s : q === 1 ? HIP_Y : q === 2 ? -s : -HIP_Y;
    const ly = q === 0 ? HIP_Y : q === 1 ? -s : q === 2 ? -HIP_Y : s;
    return this.midY[r]! + lx * this.sin[r]! + ly * this.cos[r]!;
  }

  /** Where the cradle is and how it lies, from the joints left and right of its middle. */
  private frameOf(w: World, r: number, x: ArrayLike<number>, y: ArrayLike<number>): void {
    // (The ring follows the Core, clockwise from its upper left corner.)
    const a = w.rigJ0[r]! + 8, b = w.rigJ0[r]! + 4;
    const dx = x[b]! - x[a]!, dy = y[b]! - y[a]!;
    const len = Math.sqrt(dx * dx + dy * dy);
    this.ok[r] = (w.jFlags[a]! & F_DEAD) === 0 && (w.jFlags[b]! & F_DEAD) === 0 && len > 28 && len < 54 ? 1 : 0;
    this.midX[r] = (x[a]! + x[b]!) / 2;
    this.midY[r] = (y[a]! + y[b]!) / 2;
    this.cos[r] = len > 0 ? dx / len : 1;
    this.sin[r] = len > 0 ? dy / len : 0;
  }
  /** A point of the cradle's own frame in the world. */
  placeX(r: number, x: number, y: number): number { return this.midX[r]! + x * this.cos[r]! - y * this.sin[r]!; }
  placeY(r: number, x: number, y: number): number { return this.midY[r]! + x * this.sin[r]! + y * this.cos[r]!; }
  /**
   * How hard a side jet should blow (0: left, 1: right): above 0 downward, below 0 upward. Clockwise is dir 1: the left end goes
   * up and the right one down. They blow only while they really push; a rig that needs no help is held without fire.
   */
  blows(w: World, r: number, side: number): number {
    if (w.rigWork[r] === 0 || w.rigGear[r] !== GEAR_JETS || w.rigOut[r] !== 0) return 0;
    const dir = w.rigLevelDir[r]!;
    return dir === 0 ? 0.3 : (dir > 0) === (side === 0) ? 1 : -1;
  }

  // --- once per frame ----------------------------------------------------------------------------

  /** Positions for this frame, `alpha` of the way from the last tick to this one; and the rigs' own lights. */
  prepare(w: World, alpha: number, dt: number, close: boolean): void {
    if (w !== this.world || w.nb !== this.nb) this.attach(w);
    this.need(w.nj);
    this.clock += dt;
    const { jx, jy, jpx, jpy, jFlags, jRig } = w;
    const { x, y, boxX0, boxY0, boxX1, boxY1 } = this;
    for (let r = 0; r < w.nr; r++) {
      boxX0[r] = Infinity; boxY0[r] = Infinity; boxX1[r] = -Infinity; boxY1[r] = -Infinity;
    }
    for (let j = 0; j < w.nj; j++) {
      const f = jFlags[j]!;
      if ((f & F_DEAD) !== 0) continue;
      const px = jpx[j]! + (jx[j]! - jpx[j]!) * alpha;
      const py = jpy[j]! + (jy[j]! - jpy[j]!) * alpha;
      x[j] = px;
      y[j] = py;
      const r = jRig[j]!;
      if (r < 0 || (f & F_DEBRIS) !== 0) continue;
      if (px < boxX0[r]!) boxX0[r] = px;
      if (px > boxX1[r]!) boxX1[r] = px;
      if (py < boxY0[r]!) boxY0[r] = py;
      if (py > boxY1[r]!) boxY1[r] = py;
    }
    for (let r = 0; r < w.nr; r++) {
      this.frameOf(w, r, x, y);
      const to = this.hidden[r] !== 0 ? 0 : 1;
      const step = dt / FADE;
      this.shown[r] = to > this.shown[r]! ? Math.min(to, this.shown[r]! + step) : Math.max(to, this.shown[r]! - step);
      if (w.rigAlive[r] === 0 || this.shown[r]! < 0.5) continue;
      const c = w.rigCore[r]!;
      const seat = SEAT_COLOR[w.rigSeat[r]! & 7]!;
      if (close && this.dark[r]! <= 0) this.lights.add(x[c]!, y[c]! + 6, w.rigOut[r] !== 0 ? 70 : 84, 0.42, G_SEAT + seat);
      const l = this.lantern[r]!;
      if (close && l >= 0 && (jFlags[l]! & (F_DEAD | F_DEBRIS)) === 0 && this.dark[r]! <= 0) this.lights.add(x[l]!, y[l]! + 8, 62, 0.4, G_LANTERN);
      // While it drives, its lamp shines ahead.
      const pull = w.rigThrottle[r]!;
      if (pull !== 0 && w.rigOut[r] === 0 && this.dark[r]! <= 0) this.lights.add((pull > 0 ? boxX1[r]! : boxX0[r]!) + 46 * pull, y[c]! + 14, 92, 0.42 * Math.abs(pull), G_LANTERN);
      if (this.jet[r]! > 0) this.lights.add(x[c]!, y[c]! + 34, 120, this.jet[r]! * 2.6, G_FIRE);
    }
  }

  /**
   * Burning rigs light the ground, but only the `most` nearest to it that are in the picture: working out a light on the ground costs
   * more than all the flames together.
   */
  fireLights(w: World, f: Frame, most: number, reach: number): void {
    const { fireOf } = this;
    fireOf.fill(0);
    for (let r = 0; r < w.nr; r++) {
      if (this.burn[r]! <= 0 || w.rigAlive[r] === 0 || this.shown[r]! < 0.5) continue;
      if (this.boxX1[r]! + 160 < f.left || this.boxX0[r]! - 160 > f.right || this.boxY1[r]! + 160 < f.top || this.boxY0[r]! - 160 > f.bottom) continue;
      let near = FLAME_REACH;
      for (let i = this.thrFrom[r]!; i < this.thrFrom[r + 1]!; i++) if (this.fire[i]! > 0 && this.room[i]! < near) near = this.room[i]!;
      // (By the rig as well, so that two at the same height do not take turns.)
      fireOf[r] = this.burn[r]! * (1.5 - near / FLAME_REACH) + 0.001 * (32 - r);
    }
    for (let n = 0; n < most; n++) {
      let best = -1, high = 0;
      for (let r = 0; r < w.nr; r++) if (fireOf[r]! > high) { high = fireOf[r]!; best = r; }
      if (best < 0) return;
      fireOf[best] = 0;
      this.fireLight(w, best, reach);
    }
  }
  private readonly fireOf = new Float32Array(32);

  /** One light for all flames of a rig, below them; stronger where they strike the ground. */
  private fireLight(w: World, r: number, reach: number): void {
    let n = 0, sx = 0, sy = 0, near = FLAME_REACH;
    for (let i = this.thrFrom[r]!; i < this.thrFrom[r + 1]!; i++) {
      const j = this.thr[i]!;
      if (!this.burns(w, j)) continue;
      n++;
      sx += this.x[j]!;
      sy += this.y[j]!;
      if (this.room[i]! < near) near = this.room[i]!;
    }
    if (n === 0) return;
    const down = NOZZLE + Math.min(26, near * 0.6), v = this.burn[r]! * (0.88 + 0.24 * hash01(Math.floor(this.clock * 24), r));
    this.lights.add(sx / n - this.sin[r]! * down, sy / n + this.cos[r]! * down, reach + 8 * Math.min(5, n), v * (1.35 - 0.5 * (near / FLAME_REACH)), G_FIRE);
  }

  draw(g: Ctx, w: World, f: Frame): void {
    this.drawn = 0;
    const { mask, shown } = this;
    let most = 0;
    for (let r = 0; r < w.nr; r++) {
      mask[r] = shown[r]! >= 0.99 ? 1 : 0;
      if (mask[r] === 0) most = Math.max(most, shown[r]!);
    }
    this.pass(g, w, f);
    if (most > 0.01) {
      // The ones that fade are drawn on a sheet of their own, and that is laid over the picture.
      const { width, height } = g.canvas;
      if (this.veil?.width !== width || this.veil.height !== height) this.veil = makeCanvas(width, height);
      const veil = this.veil;
      const v = context(veil);
      v.setTransform(1, 0, 0, 1, 0, 0);
      v.clearRect(0, 0, width, height);
      for (let r = 0; r < w.nr; r++) mask[r] = shown[r]! < 0.99 && shown[r]! > 0.01 ? 1 : 0;
      this.pass(v, w, f);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = most;
      g.drawImage(veil, 0, 0);
      g.globalAlpha = 1;
    }
    for (let r = 0; r < w.nr; r++) mask[r] = shown[r]! > 0.01 ? 1 : 0;
  }

  private pass(g: Ctx, w: World, f: Frame): void {
    const k = f.K / f.ratio;
    if (k < WIDE_BELOW) this.drawWide(g, w, f);
    else this.drawClose(g, w, f, k);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** True if a rig's joints (fallen ones too) may be in the picture. Uses the physics' own box. */
  private seen(w: World, r: number, f: Frame): boolean {
    const m = 60;
    return this.mask[r] !== 0 && !(w.rigX1[r]! + m < f.left || w.rigX0[r]! - m > f.right || w.rigY1[r]! + m < f.top || w.rigY0[r]! - m > f.bottom);
  }

  private drawWide(g: Ctx, w: World, f: Frame): void {
    const sheet = (this.wide ??= new WideSheet());
    const { K, left, top, ratio } = f;
    const { x, y } = this;
    const s = this.sprites;
    const k = K / ratio;
    // Halo: a pool of the player's light around each living rig.
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    g.globalCompositeOperation = 'lighter';
    for (let r = 0; r < w.nr; r++) {
      if (w.rigAlive[r] === 0 || !this.seen(w, r, f) || this.boxX1[r]! < this.boxX0[r]!) continue;
      const rx = Math.max(30 / k, (this.boxX1[r]! - this.boxX0[r]!) * 0.85 + 16 / k);
      const ry = Math.max(30 / k, (this.boxY1[r]! - this.boxY0[r]!) * 0.8 + 16 / k);
      g.globalAlpha = this.dark[r]! > 0 ? 0.08 : 0.34;
      s.draw(g, G_SEAT + (SEAT_COLOR[w.rigSeat[r]! & 7]!), (this.boxX0[r]! + this.boxX1[r]!) / 2, (this.boxY0[r]! + this.boxY1[r]!) / 2, rx, ry);
    }
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    // Inner beams first, then the outline, so the shape of the rig stays clear.
    const { bA, bB, bBroken, bMat, bRig, jFlags } = w;
    // The outline's beams run on a little, so that they meet at the corners.
    const reach = 1.1 / k;
    this.under(g, w, f, this.sheet(1), Math.max(1, 0.62 / k), true);
    this.insides(g, w, f);
    for (let pass = 0; pass < 2; pass++) {
      let rig = -2;
      let show = true;
      for (let n = 0; n < this.nb; n++) {
        const b = this.order[n]!;
        if (bBroken[b] !== 0) continue;
        const r = bRig[b]!;
        if (r !== rig) {
          rig = r;
          show = r < 0 || this.seen(w, r, f);
        }
        if (!show) continue;
        const a = bA[b]!;
        const debris = (jFlags[a]! & F_DEBRIS) !== 0 || r < 0;
        const hull = !debris && this.hull[b] !== 0;
        if (hull !== (pass === 1)) continue;
        if (!hull && !debris && bMat[b] !== MAT_CABLE) continue;
        const c = bB[b]!;
        const ax = x[a]!;
        const ay = y[a]!;
        const dx = x[c]! - ax;
        const dy = y[c]! - ay;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.5) continue;
        const seat = r < 0 ? 0 : SEAT_COLOR[w.rigSeat[r]! & 7]!;
        const row = bMat[b] === MAT_CABLE ? WIDE_CABLE : debris ? WIDE_DEBRIS : WIDE_HULL + seat;
        const ux = dx / len;
        const uy = dy / len;
        const flip = uy * MOON_X - ux * MOON_Y < 0 ? -1 : 1;
        if (row === WIDE_CABLE) {
          const sag = cableSag(len, w.bLoad[b]!, w.bLen[b]! - len);
          if (sag * k > 0.7) { this.hanging(g, null, f, ax, ay, dx, dy, sag, sagPieces(len, true), 1, false, 0); this.drawn++; continue; }
        }
        const more = hull ? reach : 0;
        // Along the beam in units, across it in CSS pixels.
        g.setTransform(ux * K, uy * K, -uy * ratio * flip, ux * ratio * flip, (ax - ux * more - left) * K, (ay - uy * more - top) * K);
        sheet.beam(g, row, len + 2 * more);
        this.drawn++;
      }
    }
    // (Over the outline here: from afar nothing would be seen of them behind it.)
    for (let r = 0; r < w.nr; r++) if (this.ballast[r]! > 0 && this.ok[r] !== 0 && this.seen(w, r, f)) this.weights(g, (this.midX[r]! - left) * K, (this.midY[r]! - top) * K, this.cos[r]! * K, this.sin[r]! * K, this.ballast[r]!);
    // Parts keep a readable size.
    const art = this.sheet(1);
    const grow1 = Math.max(1, 0.62 / k);
    this.parts(g, w, f, art, grow1, true);
    this.stones(g, w, f, Math.max(1, 0.5 / k));
    this.cores(g, w, f, art, Math.max(1, 7 / (12 * k)));
  }

  /** Rigs that the storm has swallowed still show as a glow in their player's colour. Drawn over the storm. */
  shineThrough(g: Ctx, w: World, f: Frame, x0: number, x1: number): void {
    const { K, left, top, ratio } = f;
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    g.globalCompositeOperation = 'lighter';
    for (let r = 0; r < w.nr; r++) {
      const x = this.x[w.rigCore[r]!]!;
      const y = this.y[w.rigCore[r]!]!;
      if (w.rigAlive[r] === 0 || this.shown[r]! < 0.5 || (x > x0 + 20 && x < x1 - 20)) continue;
      const c = G_SEAT + (SEAT_COLOR[w.rigSeat[r]! & 7]!);
      const q = Math.max(60, (26 * ratio) / K);
      g.globalAlpha = 0.6 + 0.12 * Math.sin(this.clock * 5 + r);
      this.sprites.draw(g, c, x, y, q * 1.5, q * 1.5);
      g.globalAlpha = 0.8;
      this.sprites.draw(g, c, x, y, q * 0.45, q * 0.45);
      this.sprites.draw(g, G_WHITE, x, y, q * 0.18, q * 0.18);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** The inner beams of every rig, as two strokes for all of them: calmer to look at than strips, and quicker. */
  private insides(g: Ctx, w: World, f: Frame): void {
    const { K, left, top, ratio } = f;
    const { x, y } = this;
    const { bA, bB, bBroken, bMat, bRig, jFlags } = w;
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    g.lineCap = 'butt';
    let n = 0;
    while (n < this.nb) {
      const r = bRig[this.order[n]!]!;
      const show = r >= 0 && this.seen(w, r, f);
      if (show) g.beginPath();
      for (; n < this.nb; n++) {
        const b = this.order[n]!;
        if (bRig[b] !== r) break;
        if (!show || bBroken[b] !== 0 || this.hull[b] !== 0 || bMat[b] === MAT_CABLE || (jFlags[bA[b]!]! & F_DEBRIS) !== 0) continue;
        g.moveTo(x[bA[b]!]!, y[bA[b]!]!);
        g.lineTo(x[bB[b]!]!, y[bB[b]!]!);
        this.drawn++;
      }
      if (!show) continue;
      const k = K / ratio;
      g.strokeStyle = WIDE_DARK;
      g.lineWidth = 4.6 / k;
      g.stroke();
      g.strokeStyle = INNER[SEAT_COLOR[w.rigSeat[r]! & 7]!]!;
      g.lineWidth = 1.7 / k;
      g.stroke();
    }
  }

  private drawClose(g: Ctx, w: World, f: Frame, k: number): void {
    const { K, left, top } = f;
    const { x, y } = this;
    const art = this.sheet(detailFor(K));
    const { bA, bB, bBroken, bMat, bRig, bWear, bLoad, jFlags } = w;
    const lit = this.lights.picked > 0;
    this.under(g, w, f, art, Math.max(1, 0.8 / k), false);
    // Pass 0: the beams. Pass 1: firelight and strain on them. Pass 2: tubes in team colour.
    for (let pass = 0; pass < 4; pass++) {
      if (pass === 1 || pass === 3) g.globalCompositeOperation = 'lighter';
      else g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      let rig = -2;
      let show = true;
      for (let n = 0; n < this.nb; n++) {
        const b = this.order[n]!;
        if (bBroken[b] !== 0) continue;
        const r = bRig[b]!;
        if (r !== rig) {
          rig = r;
          show = r < 0 || this.seen(w, r, f);
        }
        if (!show) continue;
        const a = bA[b]!;
        const debris = r < 0 || (jFlags[a]! & F_DEBRIS) !== 0;
        if (pass >= 2 && (debris || this.hull[b] === 0)) continue;
        const c = bB[b]!;
        const ax = x[a]!;
        const ay = y[a]!;
        const dx = x[c]! - ax;
        const dy = y[c]! - ay;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.5) continue;
        if (Math.max(ax, ax + dx) < left - 8 || Math.min(ax, ax + dx) > f.right + 8 || Math.max(ay, ay + dy) < top - 8 || Math.min(ay, ay + dy) > f.bottom + 8) continue;
        const ux = dx / len;
        const uy = dy / len;
        const mat = bMat[b]!;
        const t = THICK[mat]!;
        const fat = mat === MAT_CABLE ? Math.max(1, 1.5 / (t * k)) : Math.max(1, MIN_BEAM_PX / (t * k));
        if (pass === 0) {
          const face = uy * MOON_X - ux * MOON_Y;
          const flip = face < 0 ? -1 : 1;
          const sag = mat === MAT_CABLE ? cableSag(len, bLoad[b]!, w.bLen[b]! - len) : 0;
          if (sag * k > 0.7) this.hanging(g, art, f, ax, ay, dx, dy, sag, sagPieces(len, false), fat, face * flip > 0.5, this.seed[b]!);
          else this.beam(g, art, f, ax, ay, ux, uy, flip, len, mat, face * flip > 0.5, fat, this.seed[b]!, bWear[b]!);
          this.drawn++;
        } else if (pass === 1) {
          const load = Math.abs(bLoad[b]!);
          if (load > 0.72 && mat !== MAT_CRADLE) {
            // About to give way: the beam glows and trembles.
            const v = Math.min(1, (load - 0.72) * 2.6) * (0.75 + 0.25 * Math.sin(this.clock * 31 + b));
            g.globalAlpha = v;
            g.setTransform(ux * K, uy * K, -uy * K, ux * K, (ax - left) * K, (ay - top) * K);
            art.beam(g, R_HEAT, 0, len, Math.max(0.8, 5 / (12 * k)) * (0.6 + t * 0.14));
          }
          if (!lit) continue;
          const v = this.lights.at(ax + dx / 2, ay + dy / 2);
          if (v < 0.06) continue;
          const side = -uy * this.lights.dirX + ux * this.lights.dirY;
          const flip = side < 0 ? 1 : -1;
          g.globalAlpha = Math.min(1, v * 1.5);
          g.setTransform(ux * K, uy * K, -uy * K * flip, ux * K * flip, (ax - left) * K, (ay - top) * K);
          art.beam(g, R_WARM, 0, len, (t * fat) / 4);
        } else {
          const seat = SEAT_COLOR[w.rigSeat[r]! & 7]!;
          const out = this.dark[r]! > 0;
          if (len < 8) continue;
          // Close up the materials speak, and the tubes draw back to a thin line.
          const wide = Math.max(clamp(1.3 - 0.27 * k, 0.55, 1), 1.5 / (1.1 * k));
          g.setTransform(ux * K, uy * K, -uy * K, ux * K, (ax + ux * 2.6 - left) * K, (ay + uy * 2.6 - top) * K);
          if (pass === 2) {
            g.globalAlpha = out ? 0.3 : 1;
            art.beam(g, R_TUBE + seat, 0, len - 5.2, wide);
          } else if (!out) {
            g.globalAlpha = k < 1.6 ? 0.62 : 0.42;
            art.beam(g, R_GLOW + seat, 0, len - 5.2, Math.max(0.85, 0.7 * wide));
          }
        }
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    this.parts(g, w, f, art, Math.max(1, 0.8 / k), false);
    this.stones(g, w, f, 1);
    for (let r = 0; r < w.nr; r++) {
      if (w.rigGear[r] !== GEAR_GYRO || this.ok[r] === 0 || !this.seen(w, r, f)) continue;
      this.gyro(g, art, (this.midX[r]! - left) * K, (this.midY[r]! - top) * K, this.cos[r]! * K, this.sin[r]! * K, this.gyroTurn[r]!, this.gyroRate[r]! / 13);
    }
    this.lanterns(g, w, f, art);
    this.cores(g, w, f, art, Math.max(1, 8 / (12 * k)));
  }

  /** A cable that hangs through by `sag` in its middle, as short straight pieces. Without `art`: as seen from afar. */
  private hanging(g: Ctx, art: RigSheet | null, f: Frame, ax: number, ay: number, dx: number, dy: number, sag: number, n: number, fat: number, strong: boolean, seed: number): void {
    const { K, left, top, ratio } = f;
    let px = ax, py = ay;
    for (let i = 1; i <= n; i++) {
      const u = i / n;
      const qx = ax + dx * u;
      const qy = ay + dy * u + 4 * sag * u * (1 - u);
      const l = Math.sqrt((qx - px) * (qx - px) + (qy - py) * (qy - py)) || 1;
      const ux = (qx - px) / l, uy = (qy - py) / l;
      const flip = uy * MOON_X - ux * MOON_Y < 0 ? -1 : 1;
      if (art) {
        g.setTransform(ux * K, uy * K, -uy * K * flip, ux * K * flip, (px - left) * K, (py - top) * K);
        art.beam(g, rowOf(MAT_CABLE, strong), (seed + i * 7) % 60, l + 0.3, fat);
      } else {
        g.setTransform(ux * K, uy * K, -uy * ratio * flip, ux * ratio * flip, (px - left) * K, (py - top) * K);
        this.wide!.beam(g, WIDE_CABLE, l + 0.3);
      }
      px = qx;
      py = qy;
    }
  }
  /** The same for the build screen: a cable between two points in the world. */
  cable(g: Ctx, art: RigSheet, f: Frame, ax: number, ay: number, dx: number, dy: number, sag: number, fat: number, seed: number): void {
    this.hanging(g, art, f, ax, ay, dx, dy, sag, sagPieces(Math.sqrt(dx * dx + dy * dy), false), fat, true, seed);
  }

  /** One beam of a material with its wear, between a point and the point `len` further on. */
  beam(
    g: Ctx, art: RigSheet, f: Frame, ax: number, ay: number, ux: number, uy: number, flip: number, len: number, mat: number, strong: boolean, fat: number, seed: number, wear: number,
  ): void {
    const { K, left, top } = f;
    const row = rowOf(mat, strong);
    const from = seed * Math.max(0, Math.min(1, (STRIP - len) / 60));
    const a = ux * K;
    const b = uy * K;
    const c = -uy * K * flip;
    const d = ux * K * flip;
    const ex = (ax - left) * K;
    const ey = (ay - top) * K;
    const t = THICK[mat]! * fat;
    const detail = K >= 1.6 && mat !== MAT_CABLE;
    if (wear < 0.62 || !detail || len < 10) {
      g.setTransform(a, b, c, d, ex, ey);
      art.beam(g, row, from, len, fat);
    } else {
      // Badly worn: bent at a break that only a few fibres hold.
      const at = len * (0.42 + 0.0027 * seed);
      const sag = t * 0.62;
      const l1 = Math.sqrt(at * at + sag * sag);
      const l2 = Math.sqrt((len - at) * (len - at) + sag * sag);
      const c1 = at / l1;
      const s1 = sag / l1;
      g.setTransform(a * c1 + c * s1, b * c1 + d * s1, c * c1 - a * s1, d * c1 - b * s1, ex, ey);
      art.beam(g, row, from, l1, fat);
      const c2 = (len - at) / l2;
      const s2 = -sag / l2;
      const mx = ex + a * at + c * sag;
      const my = ey + b * at + d * sag;
      const a2 = a * c2 + c * s2;
      const b2 = b * c2 + d * s2;
      const cc2 = c * c2 - a * s2;
      const d2 = d * c2 - b * s2;
      g.setTransform(a2, b2, cc2, d2, mx, my);
      art.beam(g, row, Math.min(from + at, STRIP - 1), l2, fat);
      const q = t / 4;
      g.setTransform(a * q, b * q, c * q, d * q, mx, my);
      art.put(g, P_SPLIT + (mat === 0 ? 0 : 1));
      g.setTransform(a, b, c, d, ex, ey);
    }
    if (!detail) return;
    if (wear > 0.22 && len > 10) {
      const q = t / 4;
      const n = wear > 0.42 ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const u = len * (i === 0 ? 0.32 : i === 1 ? 0.72 : 0.2);
        const m = i % 2 ? -1 : 1;
        g.setTransform(a * q, b * q, c * q * m, d * q * m, ex + a * u, ey + b * u);
        art.put(g, P_CRACK + (mat === 0 ? 0 : 1));
      }
      g.setTransform(a, b, c, d, ex, ey);
    }
    if (mat === 0 && K >= 3 && len > 14) {
      for (let i = 0; i < 2; i++) {
        const u = i ? len - 4.2 : 4.2;
        g.setTransform(a, b, c, d, ex + a * u, ey + b * u);
        art.put(g, P_STRAP);
      }
    }
  }

  /** What lies behind the beams: belts, exhausts, side jets, legs. */
  private under(g: Ctx, w: World, f: Frame, art: RigSheet, big: number, wide: boolean): void {
    const { K, left, top } = f;
    const { x, y, chains, look } = this;
    look.k = K / f.ratio;
    look.big = wheelScale(W_TRACK, big);
    for (let i = 0; i < chains.n; i++) {
      const j = chains.seq[chains.start[i]!]!;
      const r = w.jRig[j]!;
      if (r >= 0 && !this.seen(w, r, f)) continue;
      look.run = this.spin[j]! * w.jr[j]!;
      look.step = r >= 0 ? this.tread[r]! : 0;
      look.swing = clamp((w.jpx[j]! - w.jx[j]!) * 2, -5, 5) + 0.8 * Math.sin(this.clock * 2.3 + j);
      drawBelt(g, K, left, top, art.wheels(look.step), x, y, chains, i, look);
    }
    for (let r = 0; r < w.nr; r++) {
      if (this.ok[r] === 0 || !this.seen(w, r, f)) continue;
      const gear = w.rigGear[r]!;
      const ex = (this.midX[r]! - left) * K, ey = (this.midY[r]! - top) * K;
      const c = this.cos[r]! * K, s = this.sin[r]! * K;
      const out = gear === GEAR_LEGS ? legsOut(w.rigOut[r] === 0 ? w.rigLevelT[r]! : 0) * Math.min(1, 0.25 + this.legNew[r]! * 8) : 0;
      if (gear === GEAR_JETS && this.dark[r]! <= 0) this.sideJets(g, f, r, big);
      if (out > 0.02) this.legs(g, art, f, r, out);
      if (wide) continue;
      this.weights(g, ex, ey, c, s, this.ballast[r]!);
      this.fittings(g, art, ex, ey, c, s, gear, this.engine[r]!, out > 0.02);
      if (gear === GEAR_JETS) for (let k = 0; k < 2; k++) this.podArt(g, art, (this.podX(r, k) - left) * K, (this.podY(r, k) - top) * K, c, s, k);
    }
  }

  /** A side jet at a point in device pixels, on a rig that lies along (c, s). Also for the build screen. */
  podArt(g: Ctx, art: RigSheet, ex: number, ey: number, c: number, s: number, side: number): void {
    const q = side === 0 ? -1 : 1;
    g.setTransform(c * q, s * q, -s, c, ex, ey);
    art.put(g, P_POD);
  }

  /** The thin pale jets at both ends of a rig. */
  private sideJets(g: Ctx, f: Frame, r: number, big: number): void {
    const { K, left, top } = f;
    for (let k = 0; k < 2; k++) {
      const v = this.pod[r * 2 + k]!;
      if (v === 0) continue;
      const a = Math.min(1, Math.abs(v)), d = v > 0 ? 1 : -1;
      const c = -this.sin[r]! * d, s = this.cos[r]! * d;
      const long = (12 + 30 * a) * (0.86 + 0.28 * hash01(Math.floor(this.clock * 50), r * 2 + k)) * Math.sqrt(big);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.35 + 0.65 * a;
      g.setTransform(c * K, s * K, -s * K, c * K, (this.podX(r, k) + c * (POD_MOUTH - 1) - left) * K, (this.podY(r, k) + s * (POD_MOUTH - 1) - top) * K);
      this.sprites.draw(g, S_JET, long / 2, 0, long / 2, 4.6 * big);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** Ballast on a cradle whose frame in device pixels is given. Also for the build screen. */
  weights(g: Ctx, ex: number, ey: number, c: number, s: number, mass: number): void {
    if (mass <= 0) return;
    g.setTransform(c, s, -s, c, ex, ey);
    drawBallast(g, mass);
  }

  /** Exhausts and folded legs on a cradle whose frame in device pixels is given. Also for the build screen. */
  fittings(g: Ctx, art: RigSheet, ex: number, ey: number, c: number, s: number, gear: number, engine: number, busy: boolean): void {
    for (let i = 0; i < engine; i++) {
      const px = PIPE_X[i]!;
      const py = PIPE_Y + i * 1.6;
      g.setTransform(c, s, -s, c, ex + px * c - py * s, ey + px * s + py * c);
      art.put(g, P_PIPE);
    }
    if (gear === GEAR_LEGS && !busy) {
      for (let q = -1; q <= 1; q += 2) {
        g.setTransform(c * q, s * q, -s, c, ex + q * HIP_X * c - HIP_Y * s, ey + q * HIP_X * s + HIP_Y * c);
        art.put(g, P_LEG);
      }
    }
  }

  /** The gyro in the corner of the cradle; `turn` is how far its ring has spun. */
  gyro(g: Ctx, art: RigSheet, ex: number, ey: number, c: number, s: number, turn: number, work: number): void {
    const x = ex + GYRO_X * c - GYRO_Y * s, y = ey + GYRO_X * s + GYRO_Y * c;
    g.setTransform(c, s, -s, c, x, y);
    art.put(g, P_GYRO);
    if (work > 0.02) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.7 * work;
      this.sprites.draw(g, G_LANTERN, 0, 0, 14, 14);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    // Two rings, a quarter turn apart, leaning; each is squeezed to a line and opens again.
    for (let i = 0; i < 2; i++) {
      const a = 0.5 + i * 1.57;
      let q = Math.cos(turn + i * 1.57 + 0.9);
      if (q < 0.12 && q > -0.12) q = 0.12;
      const co = Math.cos(a), si = Math.sin(a);
      g.setTransform((c * co - s * si) * q, (s * co + c * si) * q, -(s * co + c * si), c * co - s * si, x, y);
      art.put(g, P_RING);
    }
  }

  private legs(g: Ctx, art: RigSheet, f: Frame, r: number, out: number): void {
    const { K, left, top } = f;
    const px = f.ratio / K;
    for (let k = 0; k < 2; k++) {
      const hx = this.hipX(r, k), hy = this.hipY(r, k);
      const fx = hx + (this.footX[r * 2 + k]! - hx) * out;
      const fy = hy + (this.footY[r * 2 + k]! - hy) * out;
      g.setTransform(K, 0, 0, K, -left * K, -top * K);
      drawStrut(g, hx, hy, fx, fy, px);
      const S = K * Math.max(1, 0.8 * px);
      g.setTransform(S, 0, 0, S, (fx - left) * K, (fy - top) * K);
      art.put(g, P_LEG_FOOT);
    }
  }

  private parts(g: Ctx, w: World, f: Frame, art: RigSheet, big: number, wide: boolean): void {
    const { K, left, top } = f;
    const { x, y } = this;
    const { jFlags, jPart, jRig } = w;
    const S = K * big;
    const flare = this.sprites;
    // Flames go behind the machines that make them.
    g.globalCompositeOperation = 'lighter';
    const beat = Math.floor(this.clock * 30);
    for (let glow = 1; glow >= 0; glow--) {
      // First the glow of all, added to the picture; then the flames, which cover it: added up they would go pale before a bright sky.
      if (glow === 0) g.globalCompositeOperation = 'source-over';
      for (let r = 0; r < w.nr; r++) this.flames(g, w, f, r, big, beat, glow === 1);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    for (let j = 0; j < w.nj; j++) {
      const fl = jFlags[j]!;
      if ((fl & (F_DEAD | F_RUBBLE | F_CORE)) !== 0) continue;
      const px = x[j]!;
      const py = y[j]!;
      if (px < left - 50 || px > f.right + 50 || py < top - 50 || py > f.bottom + 50) continue;
      const r = jRig[j]!;
      if (r >= 0 && this.mask[r] === 0) continue;
      const p = jPart[j]!;
      const seat = r < 0 ? 0 : SEAT_COLOR[w.rigSeat[r]! & 7]!;
      const live = r >= 0 && (fl & F_DEBRIS) === 0;
      const ex = (px - left) * K;
      const ey = (py - top) * K;
      const kind = p >= 0 ? WHEEL_KIND[p]! : -1;
      if (kind >= 0) {
        // (The rollers of tracks are there already, under the beams.)
        if (kind !== W_TRACK) {
          const q = K * wheelScale(kind, big);
          const c = Math.cos(this.spin[j]!) * q;
          const s = Math.sin(this.spin[j]!) * q;
          g.setTransform(c, s, -s, c, ex, ey);
          art.wheels(r >= 0 ? this.tread[r]! : 0).put(g, kind);
          g.setTransform(q, 0, 0, q, ex, ey);
          art.put(g, P_LIGHT + kind);
        }
        g.setTransform(S * 0.8, 0, 0, S * 0.8, ex, ey);
        art.put(g, live ? P_JOINT_TEAM + seat : P_JOINT);
      } else if (p === PART_TANK) {
        const c = (live && this.ok[r] !== 0 ? this.cos[r]! : Math.cos(this.turn[j]!)) * S, s = (live && this.ok[r] !== 0 ? this.sin[r]! : Math.sin(this.turn[j]!)) * S;
        g.setTransform(c, s, -s, c, ex, ey);
        this.tank(g, art, w.jPartWear[j]!, live ? w.rigFull[r]! : 0, S);
        g.setTransform(S * 0.8, 0, 0, S * 0.8, ex, ey);
        art.put(g, live ? P_JOINT_TEAM + seat : P_JOINT);
      } else if (p >= 0) {
        const ang = p !== PART_THRUSTER ? this.partAngle(j) : (live && this.ok[r] !== 0 ? Math.atan2(this.sin[r]!, this.cos[r]!) : this.turn[j]!) - Math.PI / 2;
        const back = this.kick[j]! * this.kick[j]! * 7;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        // Barrels keep their lit edge toward the moon.
        const flip = s * MOON_X - c * MOON_Y < 0 ? -1 : 1;
        g.setTransform(c * S, s * S, -s * S * flip, c * S * flip, ex - c * back * K, ey - s * back * K);
        art.put(g, P_PART + p);
        g.setTransform(S, 0, 0, S, ex, ey);
        art.put(g, P_MOUNT);
        art.put(g, live ? P_JOINT_TEAM + seat : P_JOINT);
      } else {
        if (this.hadTank[j] !== 0) {
          const c = Math.cos(this.turn[j]!) * S, s = Math.sin(this.turn[j]!) * S;
          g.setTransform(c, s, -s, c, ex, ey);
          art.put(g, P_TANK_WRECK);
        }
        if ((fl & F_FOOT) !== 0 && !wide) {
          const b = this.guide[j]!;
          const t = b >= 0 && w.bBroken[b] === 0 ? this.footTurn(w, b, j) : 0;
          const c = Math.cos(t) * S;
          const s = Math.sin(t) * S;
          g.setTransform(c, s, -s, c, ex, ey);
          art.put(g, P_FOOT);
        }
        // From afar plain joints would only chop up the coloured outline.
        if (wide) continue;
        const q = S * 0.86;
        g.setTransform(q, 0, 0, q, ex, ey);
        art.put(g, live ? P_JOINT_TEAM + seat : P_JOINT);
      }
    }
    // Lamps: a small glow at each living gun and wheel hub.
    if (wide) return;
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    g.globalCompositeOperation = 'lighter';
    for (let j = 0; j < w.nj; j++) {
      const r = jRig[j]!;
      if (r < 0 || this.mask[r] === 0 || (jFlags[j]! & (F_DEAD | F_DEBRIS | F_CORE)) !== 0 || this.dark[r]! > 0) continue;
      const px = x[j]!;
      const py = y[j]!;
      if (px < left || px > f.right || py < top || py > f.bottom) continue;
      const gun = jPart[j]! >= 0 && jPart[j] !== PART_TANK;
      g.globalAlpha = gun ? 0.7 : 0.42;
      const q = gun ? 9 : 6.5;
      flare.draw(g, G_SEAT + (SEAT_COLOR[w.rigSeat[r]! & 7]!), px, py, q, q);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** A fuel tank under the canvas's transform, S device pixels per unit. `full`: 0 to 1. Also for the build screen. */
  tank(g: Ctx, art: RigSheet, worn: number, full: number, S: number): void {
    art.put(g, worn >= TANK_WORN ? P_TANK_WORN : P_PART + PART_TANK);
    if (S < 1.3) return;
    const h = (GLASS_LOW - GLASS_HIGH) * full;
    if (h <= 0) return;
    g.fillStyle = full < 0.25 ? '#ff6a3a' : '#ffd27a';
    g.fillRect(GLASS_X, GLASS_LOW - h, GLASS_W, h);
  }

  private footTurn(w: World, b: number, j: number): number {
    const c = w.bA[b]!;
    const d = w.bB[b]!;
    return Math.atan2(this.y[d]! - this.y[c]!, this.x[d]! - this.x[c]!) - this.guideAngle[j]!;
  }

  /** The flames of one rig: its thrusters always toward its bottom, whatever their facing; in a hop also the feet of the cradle. */
  private flames(g: Ctx, w: World, f: Frame, r: number, big: number, beat: number, glow: boolean): void {
    const hop = w.rigOut[r] === 0 ? Math.min(1, Math.max(0, this.jet[r]! * 4)) : 0;
    if ((hop <= 0 && this.burn[r]! <= 0) || !this.seen(w, r, f)) return;
    if (glow && f.K / f.ratio < WIDE_BELOW) { this.farGlow(g, w, f, r, Math.max(hop, this.burn[r]!)); return; }
    for (let i = this.thrFrom[r]!; i < this.thrFrom[r + 1]!; i++) {
      const j = this.thr[i]!, v = Math.max(hop, this.fire[i]!);
      if (v > 0 && this.burns(w, j)) this.flame(g, f, this.x[j]!, this.y[j]!, -this.sin[r]!, this.cos[r]!, NOZZLE * big, FLAME, v, big, beat + j * 7, hop > 0 ? FLAME_REACH : this.room[i]!, glow);
    }
    if (hop <= 0) return;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
      if ((w.jFlags[j]! & (F_DEAD | F_DEBRIS | F_FOOT)) === F_FOOT) this.flame(g, f, this.x[j]!, this.y[j]!, -this.jetX[r]!, -this.jetY[r]!, 3, 30, hop, big * 0.6, beat + j * 7, FLAME_REACH, glow);
    }
  }

  /** From afar all flames of a rig share one glow. */
  private farGlow(g: Ctx, w: World, f: Frame, r: number, v: number): void {
    let n = 0, sx = 0, sy = 0, x0 = Infinity, x1 = -Infinity;
    for (let i = this.thrFrom[r]!; i < this.thrFrom[r + 1]!; i++) {
      const j = this.thr[i]!, x = this.x[j]!;
      if (!this.burns(w, j)) continue;
      n++;
      sx += x;
      sy += this.y[j]!;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
    }
    if (n === 0) return;
    const { K, left, top } = f, px = f.ratio / K;
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    g.globalAlpha = 0.5 * v;
    this.sprites.draw(g, G_FIRE, sx / n - this.sin[r]! * 26, sy / n + this.cos[r]! * 26, (x1 - x0) * 0.6 + 34 + 10 * px, 34 + 10 * px);
  }

  /**
   * One flame, `from` units below a joint along (dx, dy), `long` at full power `v` = 1. `beat` picks its shape of the moment; `room` is the way to
   * the ground: a flame that is longer splashes along it. Two pictures each, for there may be fifty of them.
   */
  private flame(g: Ctx, f: Frame, x: number, y: number, dx: number, dy: number, from: number, long: number, v: number, big: number, beat: number, room: number, glow: boolean): void {
    const { K, left, top } = f;
    const s = this.sprites;
    const flick = 0.84 + 0.32 * hash01(beat, 11);
    const all = long * (0.3 + 0.7 * v) * flick * Math.sqrt(big);
    const len = Math.min(all, Math.max(9, room + 5));
    const c = dx * K, d = dy * K;
    g.setTransform(c, d, -d, c, (x - left) * K, (y - top) * K);
    if (glow) {
      g.globalAlpha = 0.34 * v;
      s.draw(g, G_FIRE, from + len * 0.3, 0, 26 * big + len * 0.25, 22 * big);
      if (len >= all) return;
      const over = Math.min(1, (all - len) / 24);
      g.globalAlpha = 0.75 * over * v;
      s.draw(g, G_HOT, from + len - 3, 0, 5 * big, (14 + 16 * over) * big);
      return;
    }
    g.globalAlpha = Math.min(1, 0.45 + 0.7 * v);
    s.draw(g, S_FLAME + ((beat & 0x7fffffff) % FLAMES), from - 1.5 + len / 2, 0, len / 2 + 1.5, (long === FLAME ? 11 : 7) * big * (0.8 + 0.2 * v));
  }

  private stones(g: Ctx, w: World, f: Frame, big: number): void {
    const { K, left, top } = f;
    for (let j = 0; j < w.nj; j++) {
      if ((w.jFlags[j]! & (F_RUBBLE | F_DEAD)) !== F_RUBBLE) continue;
      const r = (3.6 + hash01(j, 9) * 3.4) * big;
      const c = Math.cos(this.spin[j]!) * K;
      const s = Math.sin(this.spin[j]!) * K;
      g.globalAlpha = Math.min(1, w.jLife[j]! / 60);
      g.setTransform(c, s, -s, c, (this.x[j]! - left) * K, (this.y[j]! - top) * K);
      this.sprites.draw(g, S_CLOD + (j % CLODS), 0, 0, r * 1.25, r * 1.25);
    }
    g.globalAlpha = 1;
  }

  private lanterns(g: Ctx, w: World, f: Frame, art: RigSheet): void {
    const { K, left, top } = f;
    for (let r = 0; r < w.nr; r++) {
      const j = this.lantern[r]!;
      if (j < 0 || this.mask[r] === 0 || (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) !== 0) continue;
      const x = this.x[j]!;
      const y = this.y[j]!;
      if (x < left - 40 || x > f.right + 40 || y < top - 40 || y > f.bottom + 40) continue;
      const swing = clamp((w.jpx[j]! - w.jx[j]!) * 0.35, -0.9, 0.9) + 0.06 * Math.sin(this.clock * 1.7 + r * 2);
      const c = Math.cos(swing) * K;
      const s = Math.sin(swing) * K;
      g.setTransform(c, s, -s, c, (x - left) * K, (y - top) * K);
      art.put(g, P_LANTERN);
      if (this.dark[r]! > 0) continue;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.5;
      this.sprites.draw(g, G_LANTERN, 0, 7.6, 27, 27);
      g.globalAlpha = 0.75;
      this.sprites.draw(g, G_HOT, 0, 7.6, 7, 7);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }

  private cores(g: Ctx, w: World, f: Frame, art: RigSheet, big: number): void {
    const { K, left, top } = f;
    for (let r = 0; r < w.nr; r++) {
      if (w.rigAlive[r] === 0 || this.mask[r] === 0) continue;
      const j = w.rigCore[r]!;
      const x = this.x[j]!;
      const y = this.y[j]!;
      if (x < left - 80 || x > f.right + 80 || y < top - 80 || y > f.bottom + 80) continue;
      this.core(g, art, (x - left) * K, (y - top) * K, K * big, SEAT_COLOR[w.rigSeat[r]! & 7]!, w.rigHp[r]!, w.rigOut[r] !== 0,
        w.rigOut[r] !== 0 ? this.coreTurn[r]! : this.turn[j]!, this.hurt[r]!, this.dark[r]! > 0, r);
    }
  }

  /**
   * One Core at a point in device pixels. Its light shows its state: steady when whole, dimmer the more
   * it is damaged, flickering near the end; cracks run in from the shell. `bare`: out of its cradle.
   */
  core(g: Ctx, art: RigSheet, ex: number, ey: number, S: number, seat: number, hp: number, bare: boolean, turn: number, hurt: number, out: boolean, id: number): void {
    const s = this.sprites;
    const near = hp < 0.35 ? 0.72 + 0.28 * Math.sin(this.clock * (9 + id) + Math.sin(this.clock * 23)) : 0.94 + 0.06 * Math.sin(this.clock * 2.1 + id);
    const light = out ? 0.12 : (0.42 + 0.58 * hp) * near;
    g.setTransform(S, 0, 0, S, ex, ey);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = Math.min(1, light * (bare ? 0.95 : 0.7));
    s.draw(g, G_SEAT + seat, 0, 0, bare ? 46 : 36, bare ? 46 : 36);
    g.globalCompositeOperation = 'source-over';
    const c = Math.cos(turn) * S;
    const d = Math.sin(turn) * S;
    g.setTransform(c, d, -d, c, ex, ey);
    g.globalAlpha = 1;
    art.put(g, P_CORE_OUT);
    if (light < 1) {
      g.globalAlpha = 1;
      g.fillStyle = '#0a0f1e';
      g.beginPath();
      g.arc(0, 0, 9.3, 0, TAU);
      g.fill();
    }
    g.globalAlpha = Math.max(0.16, light);
    art.put(g, P_CORE + seat);
    g.globalAlpha = 1;
    if (hp < 0.7) art.put(g, P_CRACKED + (hp < 0.36 ? 1 : 0));
    g.setTransform(S, 0, 0, S, ex, ey);
    g.globalCompositeOperation = 'lighter';
    if (!out) {
      g.globalAlpha = 0.72 * light;
      s.draw(g, G_WHITE, 0, 0, 11, 11);
    }
    if (hurt > 0) {
      g.globalAlpha = Math.min(1, hurt);
      s.draw(g, G_WHITE, 0, 0, 30, 30);
      s.draw(g, G_FIRE, 0, 0, 44, 44);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}

/** Radius a part takes up, for markers and selection rings. */
export function partRadius(row: number): number {
  return PARTS[row]?.r ?? 3;
}
