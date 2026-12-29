// Pieces of the planning screen that belong to the world: the rig close up with its load colours, the
// points a new beam can reach, the beam being drawn, the aim of a gun with its path. Drawing only: what
// is shown comes from the caller, who also decides what is allowed.

import { GEAR_GYRO, GEAR_JETS, MATERIALS, MAT_CABLE, MAT_CRADLE, PARTS, PART_TANK, PART_THRUSTER, PART_TRACK, REACH_DOWN, REACH_SIDE, REACH_UP, gearIndex, materialIndex, partIndex } from '../sim/constants';
import { cradleKeys } from '../sim/physics';
import { GRID, jointKey, jointX, jointY } from '../sim/types';
import type { JointKey, MaterialId, PartId, Rig } from '../sim/types';
import { Chains, drawBelt } from './belts';
import { POD_OUT, findPods } from './devices';
import type { Ground } from './ground';
import { Sway, drawHoist } from './hoist';
import type { Lights } from './lights';
import { FONT, MOON_X, MOON_Y, SEAT_COLOR, loadColor } from './palette';
import {
  P_FOOT, P_JOINT_TEAM, P_LANTERN, P_LIGHT, P_MOUNT, P_PART, R_GLOW, R_TUBE, THICK, detailFor,
} from './rigArt';
import { MIN_BEAM_PX, cableSag, outlineBeams, wheelScale } from './rigs';
import type { Frame, Rigs } from './rigs';
import { G_COOL, G_HOT, G_LANTERN, G_SEAT, G_WHITE } from './sprites';
import type { Sprites } from './sprites';
import { TAU, clamp, hash01, line, roundRect } from './util';
import type { Ctx } from './util';
import { WHEEL_KIND, W_TRACK } from './wheelArt';

/** Everything the planning screen may ask for. Leave out what is not wanted. Angles as in `Part.facing`. */
export interface BuildView {
  /** The rig as planned. Hand over a new object when it changes: the renderer remembers the old one. */
  rig: Rig;
  /** Load of each of rig.beams: 0 calm, 1 (or -1) breaking. Null: no load colours. */
  loads?: ArrayLike<number> | null;
  /**
   * The circle of points a beam from this joint can reach; `radius` in units. Up to `sound` it has its full strength.
   * `near`: where the hand is, in the world: only the points around it are drawn.
   */
  reach?: { from: JointKey; radius: number; sound?: number; near?: { x: number; y: number } | null } | null;
  /** The beam being drawn, and its mirror image. */
  ghost?: { a: JointKey; b: JointKey; mat: MaterialId; ok: boolean; label?: string } | null;
  ghostTwin?: BuildView['ghost'];
  /** The part being placed, and its mirror image. */
  ghostPart?: { at: JointKey; kind: PartId; facing: number; ok: boolean; label?: string } | null;
  ghostPartTwin?: BuildView['ghostPart'];
  /** Marked joint (key) and marked beam (index in rig.beams). */
  joint?: JointKey | null;
  beam?: number | null;
  /** Aim of the gun on a joint: its handle, its path (x, y, x, y ... in world units) and a readout. */
  aim?: {
    at: JointKey; angle: number; power: number; path?: ArrayLike<number> | null; points?: number; label?: string;
    /** Radius of the handle in CSS pixels: 22 or more for fingers. */
    handle?: number;
  } | null;
  /** Text at the most loaded beam, if it is over 0.85. */
  strainLabel?: string;
  /** For touch: where the finger is (CSS pixels), away from the point it moves. */
  finger?: { x: number; y: number } | null;
  /** Supports under a rig that does not stand on the ground yet: from the underside of a joint down to the ground. */
  jacks?: readonly { x: number; y0: number; y1: number }[];
  /** How far the rig is lifted off the ground, in units (its `y` is where it hangs, so already up there). It then hangs from a crane. */
  hoist?: number;
}

/** World distance of the aim handle from its gun for a power of 0 to 100. */
export const HANDLE_NEAR = 34;
export const HANDLE_FAR = 72;
export function handleDistance(power: number): number {
  return HANDLE_NEAR + ((HANDLE_FAR - HANDLE_NEAR) * clamp(power, 0, 100)) / 100;
}
/** The inverse: angle (whole degrees, 0 right, 90 up) and power for a handle at a world point. */
export function aimFromPoint(dx: number, dy: number): { angle: number; power: number } {
  const d = Math.sqrt(dx * dx + dy * dy);
  const angle = (Math.round((Math.atan2(-dy, dx) * 180) / Math.PI) + 360) % 360;
  return { angle, power: Math.round(clamp(((d - HANDLE_NEAR) / (HANDLE_FAR - HANDLE_NEAR)) * 100, 1, 100)) };
}

const LAYER: readonly number[] = MATERIALS.map((m) => ({ cable: 0, timber: 1, steel: 2, cradle: 3, stone: 4, plate: 5, reactive: 6 })[m.id]);
const DASH = [2.2, 1.6];

/** One support: blocks of timber for a small gap, a screw jack on a block for a larger one. */
function jack(g: Ctx, x: number, y0: number, y1: number): void {
  const high = y1 - y0;
  const block = (w: number, top: number, h: number): void => {
    g.fillStyle = '#5a4028';
    g.fillRect(x - w / 2, top, w, h);
    g.fillStyle = '#8a6540';
    g.fillRect(x - w / 2, top, w, Math.min(0.9, h * 0.3));
    g.strokeStyle = '#1a1210';
    g.lineWidth = 0.6;
    g.strokeRect(x - w / 2, top, w, h);
  };
  if (high <= 16) {
    const n = Math.max(1, Math.round(high / 5));
    for (let i = 0; i < n; i++) block(i % 2 ? 13 : 18, y0 + (high * i) / n, high / n + 0.4);
    return;
  }
  block(20, y1 - 5, 6);
  g.lineCap = 'butt';
  g.strokeStyle = '#10141f';
  g.lineWidth = 6;
  g.beginPath(); g.moveTo(x, y1 - 5); g.lineTo(x, y0 + 2); g.stroke();
  g.strokeStyle = '#7f8ea6';
  g.lineWidth = 3.4;
  g.beginPath(); g.moveTo(x, y1 - 5); g.lineTo(x, y0 + 2); g.stroke();
  // The thread of the screw.
  g.strokeStyle = '#3a465c';
  g.lineWidth = 0.7;
  g.beginPath();
  for (let y = y0 + 5; y < y1 - 7; y += 3) { g.moveTo(x - 1.7, y + 1); g.lineTo(x + 1.7, y); }
  g.stroke();
  g.fillStyle = '#c8702e';
  g.fillRect(x - 6, y0, 12, 2.6);
  g.strokeStyle = '#10141f';
  g.lineWidth = 0.6;
  g.strokeRect(x - 6, y0, 12, 2.6);
}
const SOLID: number[] = [];

/** A gusset plate: it covers the bend where two halves of a beam meet. */
function plate(g: Ctx, x: number, y: number, ux: number, uy: number): void {
  g.save();
  g.transform(ux, uy, -uy, ux, x, y);
  g.beginPath();
  g.moveTo(-6.4, -1.5); g.lineTo(-3.6, -2.9); g.lineTo(3.6, -2.9); g.lineTo(6.4, -1.5); g.lineTo(6.4, 1.5); g.lineTo(3.6, 2.9); g.lineTo(-3.6, 2.9); g.lineTo(-6.4, 1.5); g.closePath();
  g.fillStyle = '#3d4d70'; g.fill();
  g.strokeStyle = '#0a0e1c'; g.lineWidth = 0.8; g.stroke();
  g.fillStyle = '#8496b2';
  g.beginPath();
  for (const [px, py] of [[-4.7, 0], [4.7, 0]] as const) { g.moveTo(px + 0.6, py); g.arc(px, py, 0.6, 0, TAU); }
  g.fill();
  g.restore();
}

export class BuildPainter {
  private readonly rigs: Rigs;
  private readonly sprites: Sprites;
  private clock = 0;

  // The rig as flat lists, made again when the caller hands over another one.
  private rig: Rig | null = null;
  private x: number[] = [];
  private y: number[] = [];
  private a: number[] = [];
  private b: number[] = [];
  private mat: number[] = [];
  /** Index in rig.beams, or -1 for the cradle's own. */
  private from: number[] = [];
  private hull = new Uint8Array(0);
  private order: number[] = [];
  private keys: number[] = [];
  private part: number[] = [];
  private facing: number[] = [];
  private partWear: number[] = [];
  private lantern = -1;
  /** Joints with the side jets, left and right; -1: at the cradle. */
  private readonly podJ = new Int32Array(2).fill(-1);
  /** Plates over the joints where a beam that was split is bent a little: x, y, and the way it ran. */
  private plates: number[] = [];
  private readonly sway = new Sway();
  /** How high above the cradle something is built over it: the crane's hook stays above that. */
  private over = 0;
  private readonly chains = new Chains();
  // The belt a new track or beam would make, drawn over the rig.
  private readonly ghostChain = new Chains();
  private readonly look = { k: 1, run: 0, step: 0, swing: 0, big: 1 };

  constructor(rigs: Rigs, sprites: Sprites) {
    this.rigs = rigs;
    this.sprites = sprites;
  }

  private take(rig: Rig): void {
    if (rig === this.rig) return;
    this.rig = rig;
    const at = new Map<number, number>();
    this.x = []; this.y = []; this.a = []; this.b = []; this.mat = []; this.from = []; this.keys = []; this.part = []; this.facing = []; this.partWear = [];
    const joint = (key: JointKey): number => {
      let j = at.get(key);
      if (j === undefined) {
        j = this.x.length;
        at.set(key, j);
        this.keys.push(key);
        this.x.push(rig.x + jointX(key) * GRID);
        this.y.push(rig.y + jointY(key) * GRID);
        this.part.push(-1);
        this.facing.push(0);
        this.partWear.push(0);
      }
      return j;
    };
    const core = joint(jointKey(0, 0));
    const ring = cradleKeys();
    const beam = (a: number, b: number, mat: number, from: number): void => {
      this.a.push(a); this.b.push(b); this.mat.push(mat); this.from.push(from);
    };
    for (let i = 0; i < ring.length; i++) beam(joint(ring[i]!), joint(ring[(i + 1) % ring.length]!), MAT_CRADLE, -1);
    for (const k of ring) beam(core, joint(k), MAT_CRADLE, -2);
    rig.beams.forEach((q, i) => beam(joint(q.a), joint(q.b), materialIndex(q.mat), i));
    for (const p of rig.parts) {
      const j = joint(p.at);
      this.part[j] = partIndex(p.kind);
      this.facing[j] = p.facing;
      this.partWear[j] = p.wear;
    }
    const tracks: number[] = [];
    this.part.forEach((p, j) => { if (p === PART_TRACK) tracks.push(j); });
    const links = this.a.map((_, i) => i).filter((i) => this.part[this.a[i]!] === PART_TRACK && this.part[this.b[i]!] === PART_TRACK);
    this.chains.find(tracks, tracks.length, links.map((i) => this.a[i]!), links.map((i) => this.b[i]!), new Uint8Array(links.length), links.length);
    findPods(this.x.map((x) => x - rig.x), this.y.map((y) => y - rig.y), 0, this.x.length, (j) => this.part[j]! < 0 && j !== core, this.podJ, 0);
    this.over = 0;
    for (let j = 0; j < this.x.length; j++) if (Math.abs(this.x[j]! - rig.x) < 32) this.over = Math.max(this.over, rig.y - 20 - this.y[j]!);
    this.plates = [];
    const halves = new Map<number, string>();
    for (const b of rig.beams) {
      if (!b.line) continue;
      const [p, q] = b.line, dx = jointX(q) - jointX(p), dy = jointY(q) - jointY(p), len = Math.hypot(dx, dy), name = `${p}:${q}`;
      for (const k of [b.a, b.b]) {
        const off = Math.abs(dx * (jointY(k) - jointY(p)) - dy * (jointX(k) - jointX(p))) / len;
        if (halves.get(k) === name && off > 0.12) this.plates.push(rig.x + jointX(k) * GRID, rig.y + jointY(k) * GRID, dx / len, dy / len);
        halves.set(k, name);
      }
    }
    const n = this.a.length;
    this.hull = new Uint8Array(n);
    outlineBeams(this.x, this.y, 0, this.x.length, this.a, this.b, 0, n, this.hull);
    for (let i = 0; i < n; i++) if (this.from[i]! < 0) this.hull[i] = this.from[i] === -1 ? 1 : 0;
    this.order = this.a.map((_, i) => i).sort((p, q) => LAYER[this.mat[p]!]! - LAYER[this.mat[q]!]! || p - q);
    this.lantern = -1;
    let far = -Infinity;
    for (let j = 0; j < this.x.length; j++) {
      if (this.part[j]! >= 0 || j === core || this.y[j]! > rig.y) continue;
      const v = rig.x - this.x[j]! - Math.abs(this.y[j]! - rig.y + 40) * 0.35;
      if (v > far) { far = v; this.lantern = j; }
    }
  }

  addLights(lights: Lights, view: BuildView): void {
    this.take(view.rig);
    lights.add(view.rig.x, view.rig.y + 22, 110, 0.6, G_SEAT + (SEAT_COLOR[view.rig.seat & 7]!));
    if (this.lantern >= 0) lights.add(this.x[this.lantern]!, this.y[this.lantern]! + 10, 95, 0.8, G_LANTERN);
  }

  draw(g: Ctx, f: Frame, view: BuildView, ground: Ground | null, dt: number): void {
    this.clock += dt;
    this.take(view.rig);
    const { K, left, top, ratio } = f;
    const k = K / ratio;
    const { rig } = view;
    const s = this.sprites;
    const seat = SEAT_COLOR[rig.seat & 7]!;
    const art = this.rigs.sheet(detailFor(K));
    const world = (): void => g.setTransform(K, 0, 0, K, -left * K, -top * K);
    const { x, y } = this;
    world();
    // A soft pool of the player's light behind the rig, so dark steel stands out from a dark land.
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.32;
    s.draw(g, G_COOL, rig.x, rig.y - 10, 150, 105);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    const hoist = Math.max(0, view.hoist ?? 0);
    this.sway.step(hoist, dt);
    // Within the first few units the hook comes down and takes hold.
    if (hoist > 0) drawHoist(g, rig.x, rig.y - 20, Math.min(1, hoist / 14), this.sway.x, Math.min(130, this.over + 40), Math.max(200, rig.y - top + 60));
    if (view.jacks) for (const j of view.jacks) jack(g, j.x, j.y0, j.y1);
    // Belts and what is fixed under the cradle lie behind the beams, as in the battle.
    const big = Math.max(1, 0.8 / k);
    this.look.k = k;
    this.look.big = wheelScale(W_TRACK, big);
    this.look.step = rig.tread ?? 0;
    for (let i = 0; i < this.chains.n; i++) drawBelt(g, K, left, top, art.wheels(this.look.step), x, y, this.chains, i, this.look);
    const gear = gearIndex(rig.gear);
    const cx = (rig.x - left) * K, cy = (rig.y - top) * K;
    this.rigs.weights(g, cx, cy, K, 0, rig.ballast ?? 0);
    this.rigs.fittings(g, art, cx, cy, K, 0, gear, rig.engine ?? 0, false);
    if (gear === GEAR_JETS) for (let q = 0; q < 2; q++) {
      const j = this.podJ[q]!, side = q === 0 ? -1 : 1;
      this.rigs.podArt(g, art, ((j < 0 ? rig.x + side * 24 : x[j]! + side * POD_OUT) - left) * K, ((j < 0 ? rig.y : y[j]!) - top) * K, K, 0, q);
    }
    world();
    if (view.reach) this.reach(g, view.reach, rig, k);

    // Load colours: an aura around each beam, cold to hot.
    const loads = view.loads ?? null;
    let worst = -1;
    if (loads) {
      g.lineCap = 'round';
      for (const i of this.order) {
        const n = this.from[i]!;
        if (n < 0) continue;
        const v = Math.abs(loads[n] ?? 0);
        if (worst < 0 || v > Math.abs(loads[this.from[worst]!] ?? 0)) worst = i;
        const load = Math.min(1, v);
        const t = Math.max(THICK[this.mat[i]!]!, MIN_BEAM_PX / k);
        const w = Math.max(0.55 + load * 0.95, 1.1 / k);
        g.strokeStyle = loadColor(load);
        if (load > 0.5) {
          const pulse = v > 0.92 ? 0.75 + 0.25 * Math.sin(this.clock * 17) : 1;
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = (0.14 + 0.36 * (load - 0.5)) * pulse;
          g.lineWidth = t + w * 6.5;
          this.stroke(g, i, n, loads);
          g.globalCompositeOperation = 'source-over';
        }
        g.globalAlpha = 0.55 + 0.45 * load;
        g.lineWidth = t + w * (this.mat[i] === MAT_CABLE ? 1.1 : 2);
        this.stroke(g, i, n, loads);
      }
      g.globalAlpha = 1;
    }
    if (view.beam !== null && view.beam !== undefined) {
      for (let i = 0; i < this.a.length; i++) {
        if (this.from[i] !== view.beam) continue;
        g.lineCap = 'round';
        g.strokeStyle = 'rgba(214,246,240,.95)';
        g.lineWidth = THICK[this.mat[i]!]! + 4 / k + 1;
        this.stroke(g, i, this.from[i]!, loads);
        g.strokeStyle = '#0a1224';
        g.lineWidth = THICK[this.mat[i]!]! + 1.6 / k + 0.8;
        this.stroke(g, i, this.from[i]!, loads);
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      if (pass === 2) g.globalCompositeOperation = 'lighter';
      for (const i of this.order) {
        const ax = x[this.a[i]!]!;
        const ay = y[this.a[i]!]!;
        const dx = x[this.b[i]!]! - ax;
        const dy = y[this.b[i]!]! - ay;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len < 0.5) continue;
        const ux = dx / len;
        const uy = dy / len;
        const mat = this.mat[i]!;
        const n = this.from[i]!;
        if (pass === 0) {
          const face = uy * MOON_X - ux * MOON_Y;
          const flip = face < 0 ? -1 : 1;
          const fat = Math.max(1, (mat === MAT_CABLE ? 1.5 : MIN_BEAM_PX) / (THICK[mat]! * k));
          const sag = mat === MAT_CABLE ? this.sag(len, n, loads) : 0;
          if (sag * k > 0.7) this.rigs.cable(g, art, f, ax, ay, dx, dy, sag, fat, hash01(i, 5) * 60);
          else this.rigs.beam(g, art, f, ax, ay, ux, uy, flip, len, mat, face * flip > 0.5, fat, hash01(i, 5) * 60, n >= 0 ? rig.beams[n]!.wear : 0);
          if (loads && n >= 0 && mat !== MAT_CABLE) {
            const v = Math.min(1, Math.abs(loads[n] ?? 0));
            if (v > 0.3) {
              const t = THICK[mat]! * fat;
              g.setTransform(ux * K, uy * K, -uy * K, ux * K, (ax - left) * K, (ay - top) * K);
              g.globalAlpha = 0.08 + 0.3 * v * v;
              g.fillStyle = loadColor(v);
              g.fillRect(0, -t / 2, len, t);
              g.globalAlpha = 1;
            }
          }
        } else if (this.hull[i] !== 0 && mat !== MAT_CABLE && len >= 10) {
          // Load colours are what counts while they show; the tubes step back.
          g.globalAlpha = (loads ? 0.55 : 0.9) * (pass === 1 ? 1 : 0.4);
          g.setTransform(ux * K, uy * K, -uy * K, ux * K, (ax + ux * 3 - left) * K, (ay + uy * 3 - top) * K);
          art.beam(g, (pass === 1 ? R_TUBE : R_GLOW) + seat, 0, len - 6, pass === 1 ? Math.max(0.55, 1.4 / k) : 0.7);
        }
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    world();
    for (let i = 0; i < this.plates.length; i += 4) plate(g, this.plates[i]!, this.plates[i + 1]!, this.plates[i + 2]!, this.plates[i + 3]!);
    // Parts and joints.
    for (let j = 1; j < x.length; j++) this.jointAt(g, f, j, seat, view);
    if (this.lantern >= 0) {
      const swing = 0.05 * Math.sin(this.clock * 1.6);
      const c = Math.cos(swing) * K;
      const d = Math.sin(swing) * K;
      g.setTransform(c, d, -d, c, (x[this.lantern]! - left) * K, (y[this.lantern]! - top) * K);
      art.put(g, P_LANTERN);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.55;
      s.draw(g, G_LANTERN, 0, 7.6, 30, 30);
      g.globalAlpha = 0.85;
      s.draw(g, G_HOT, 0, 7.6, 7.5, 7.5);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    if (gear === GEAR_GYRO) this.rigs.gyro(g, art, cx, cy, K, 0, 0.4, 0);
    this.rigs.core(g, art, cx, cy, K, seat, rig.core, false, 0, 0, false, seat);
    world();
    g.globalCompositeOperation = 'lighter';
    for (let j = 1; j < x.length; j++) {
      g.globalAlpha = this.part[j]! >= 0 ? 0.7 : 0.4;
      const q = this.part[j]! >= 0 ? 9 : 6;
      s.draw(g, G_SEAT + seat, x[j]!, y[j]!, q, q);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (view.joint !== null && view.joint !== undefined) this.mark(g, rig.x + jointX(view.joint) * GRID, rig.y + jointY(view.joint) * GRID, k);
    if (view.ghostTwin) this.ghost(g, f, view.ghostTwin, rig, k);
    if (view.ghost) this.ghost(g, f, view.ghost, rig, k);
    if (view.ghostPartTwin) this.ghostPart(g, f, view.ghostPartTwin, rig, k);
    if (view.ghostPart) this.ghostPart(g, f, view.ghostPart, rig, k);
    if (loads && worst >= 0 && Math.abs(loads[this.from[worst]!] ?? 0) > 0.85) this.strain(g, f, worst, view.strainLabel ?? '', k);
    if (view.aim) this.aim(g, f, view.aim, rig, ground, k);
    if (view.finger) {
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.fillStyle = 'rgba(200,240,244,.12)';
      g.beginPath();
      g.arc(view.finger.x, view.finger.y, 24, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(200,240,244,.75)';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  private sag(len: number, beam: number, loads: ArrayLike<number> | null): number {
    return cableSag(len, loads && beam >= 0 ? (loads[beam] ?? 0) : 0);
  }
  /** A stroke along a beam; along a cable as it hangs. */
  private stroke(g: Ctx, i: number, beam: number, loads: ArrayLike<number> | null): void {
    const ax = this.x[this.a[i]!]!, ay = this.y[this.a[i]!]!, bx = this.x[this.b[i]!]!, by = this.y[this.b[i]!]!;
    const sag = this.mat[i] === MAT_CABLE ? this.sag(Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay)), beam, loads) : 0;
    g.beginPath();
    g.moveTo(ax, ay);
    g.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 + 2 * sag, bx, by);
    g.stroke();
  }

  private jointAt(g: Ctx, f: Frame, j: number, seat: number, view: BuildView): void {
    const { K, left, top, ratio } = f;
    const k = K / ratio;
    const art = this.rigs.sheet(detailFor(K));
    const big = Math.max(1, 0.8 / k);
    const S = K * big;
    const ex = (this.x[j]! - left) * K;
    const ey = (this.y[j]! - top) * K;
    const p = this.part[j]!;
    const kind = p >= 0 ? WHEEL_KIND[p]! : -1;
    if (kind >= 0) {
      if (kind !== W_TRACK) {
        const q = K * wheelScale(kind, big);
        const c = Math.cos(j) * q;
        const s = Math.sin(j) * q;
        g.setTransform(c, s, -s, c, ex, ey);
        art.wheels(view.rig.tread ?? 0).put(g, kind);
        g.setTransform(q, 0, 0, q, ex, ey);
        art.put(g, P_LIGHT + kind);
      }
      g.setTransform(S * 0.8, 0, 0, S * 0.8, ex, ey);
      art.put(g, P_JOINT_TEAM + seat);
      return;
    }
    if (p >= 0) {
      const aimed = view.aim && view.aim.at === this.keys[j];
      this.gun(g, f, p, this.x[j]!, this.y[j]!, aimed ? view.aim!.angle : this.facing[j]!, big, this.partWear[j]!);
      art.put(g, P_JOINT_TEAM + seat);
      return;
    }
    const gy = jointY(this.keys[j]!);
    if (gy === 2 && Math.abs(jointX(this.keys[j]!)) <= 2) {
      g.setTransform(S, 0, 0, S, ex, ey);
      art.put(g, P_FOOT);
    }
    g.setTransform(S * 0.86, 0, 0, S * 0.86, ex, ey);
    art.put(g, P_JOINT_TEAM + seat);
  }

  /** Leaves the canvas centred on the part, upright. */
  private gun(g: Ctx, f: Frame, part: number, x: number, y: number, facing: number, big: number, wear = 0): void {
    const { K, left, top } = f;
    const art = this.rigs.sheet(detailFor(K));
    const S = K * big;
    if (part === PART_TANK) {
      // Stands upright, and always full: every battle starts that way.
      g.setTransform(S, 0, 0, S, (x - left) * K, (y - top) * K);
      this.rigs.tank(g, art, wear, 1, S);
      return;
    }
    // (Thrusters always point down.)
    const ang = (-(part === PART_THRUSTER ? 90 : facing) * Math.PI) / 180;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const flip = s * MOON_X - c * MOON_Y < 0 ? -1 : 1;
    const ex = (x - left) * K;
    const ey = (y - top) * K;
    g.setTransform(c * S, s * S, -s * S * flip, c * S * flip, ex, ey);
    art.put(g, P_PART + part);
    g.setTransform(S, 0, 0, S, ex, ey);
    art.put(g, P_MOUNT);
  }

  private reach(g: Ctx, at: NonNullable<BuildView['reach']>, rig: Rig, k: number): void {
    const { radius } = at, sound = at.sound ?? radius, near = at.near ?? null;
    const fx = rig.x + jointX(at.from) * GRID;
    const fy = rig.y + jointY(at.from) * GRID;
    g.save();
    // Nothing is built outside the building area: no circle and no points there.
    g.beginPath();
    g.rect(rig.x - (REACH_SIDE + 0.5) * GRID, rig.y - (REACH_UP + 0.5) * GRID, (2 * REACH_SIDE + 1) * GRID, (REACH_UP + REACH_DOWN + 1) * GRID);
    g.clip();
    g.strokeStyle = 'rgba(160,228,232,.5)';
    g.lineWidth = Math.max(0.7, 2.4 / k);
    g.stroke();
    g.fillStyle = 'rgba(127,214,220,.05)';
    g.beginPath();
    g.arc(fx, fy, radius, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(160,228,232,.6)';
    g.lineWidth = Math.max(0.35, 1.2 / k);
    g.setLineDash(DASH);
    g.stroke();
    // Up to here at full strength.
    if (sound < radius) {
      g.fillStyle = 'rgba(127,214,220,.06)';
      g.beginPath();
      g.arc(fx, fy, sound, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(160,228,232,.38)';
      g.stroke();
    }
    g.setLineDash(SOLID);
    // The points: those around the hand, fading out from it; without one, those within the sound length. (In the ground too:
    // the rig is lifted onto whatever is built there.)
    const mx = near ? near.x : fx, my = near ? near.y : fy;
    const wide = near ? Math.max(45, 90 / k) : sound;
    const gx = Math.round((mx - fx) / GRID), gy = Math.round((my - fy) / GRID), n = Math.ceil(wide / GRID);
    const r = Math.max(0.55, 1.25 / k);
    g.fillStyle = 'rgb(196,238,240)';
    for (let ring = 0; ring < (near ? 3 : 1); ring++) {
      g.globalAlpha = near ? [0.8, 0.45, 0.2][ring]! : 0.55;
      const from = near ? (wide * ring) / 3 : 0, to = near ? (wide * (ring + 1)) / 3 : wide + 0.01;
      g.beginPath();
      for (let y = gy - n; y <= gy + n; y++) {
        for (let x = gx - n; x <= gx + n; x++) {
          const px = fx + x * GRID, py = fy + y * GRID, d = Math.hypot(px - mx, py - my);
          if (d < from || d >= to || Math.hypot(x, y) * GRID > radius + 0.01 || (x === 0 && y === 0)) continue;
          g.moveTo(px + r, py);
          g.arc(px, py, r, 0, TAU);
        }
      }
      g.fill();
    }
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(186,240,240,.85)';
    g.lineWidth = Math.max(0.35, 1.3 / k);
    g.beginPath();
    for (let j = 1; j < this.x.length; j++) {
      const dx = this.x[j]! - fx;
      const dy = this.y[j]! - fy;
      if (dx * dx + dy * dy > radius * radius || dx * dx + dy * dy < 1) continue;
      g.moveTo(this.x[j]! + 4.2, this.y[j]!);
      g.arc(this.x[j]!, this.y[j]!, 4.2, 0, TAU);
    }
    g.stroke();
    g.restore();
  }

  private mark(g: Ctx, x: number, y: number, k: number): void {
    g.strokeStyle = 'rgba(210,248,244,.95)';
    g.lineWidth = Math.max(0.6, 1.8 / k);
    g.beginPath();
    g.arc(x, y, Math.max(4.6, 7 / k), 0, TAU);
    g.stroke();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.55;
    this.sprites.draw(g, G_COOL, x, y, 14, 14);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private ghost(g: Ctx, f: Frame, gh: NonNullable<BuildView['ghost']>, rig: Rig, k: number): void {
    const { K, left, top } = f;
    const ax = rig.x + jointX(gh.a) * GRID;
    const ay = rig.y + jointY(gh.a) * GRID;
    const bx = rig.x + jointX(gh.b) * GRID;
    const by = rig.y + jointY(gh.b) * GRID;
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.5) return;
    const ux = dx / len;
    const uy = dy / len;
    const mat = materialIndex(gh.mat);
    const t = Math.max(THICK[mat]!, MIN_BEAM_PX / k);
    const flip = uy * MOON_X - ux * MOON_Y < 0 ? -1 : 1;
    g.globalAlpha = gh.ok ? 0.72 : 0.3;
    // A beam between two tracks gives them one belt.
    if (gh.ok && this.isTrack(gh.a) && this.isTrack(gh.b)) {
      this.ghostChain.find([0, 1], 2, [0], [1], [0], 1);
      drawBelt(g, K, left, top, this.rigs.sheet(detailFor(K)).wheels(rig.tread ?? 0), [ax, bx], [ay, by], this.ghostChain, 0, this.look);
    }
    this.rigs.beam(g, this.rigs.sheet(detailFor(K)), f, ax, ay, ux, uy, flip, len, mat, true, t / THICK[mat]!, 7, 0);
    g.globalAlpha = 1;
    g.setTransform(ux * K, uy * K, -uy * K, ux * K, (ax - left) * K, (ay - top) * K);
    if (!gh.ok) {
      g.fillStyle = 'rgba(255,70,60,.28)';
      g.fillRect(0, -t / 2, len, t);
    }
    g.strokeStyle = gh.ok ? 'rgba(196,244,240,.95)' : 'rgba(255,112,96,.95)';
    g.lineWidth = Math.max(0.35, 1.2 / k);
    g.setLineDash(DASH);
    g.strokeRect(0, -t / 2 - 0.7, len, t + 1.4);
    g.setLineDash(SOLID);
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    const r = Math.max(3.1, 5.5 / k);
    g.lineWidth = Math.max(0.5, 1.6 / k);
    g.beginPath();
    g.arc(bx, by, r, 0, TAU);
    g.stroke();
    if (gh.ok) {
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(bx, by, r * 0.32, 0, TAU);
      g.fill();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.65;
      this.sprites.draw(g, G_COOL, bx, by, 13, 13);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    } else {
      // A cross, so that "not allowed" does not hang on the colour alone.
      line(g, bx - r * 0.55, by - r * 0.55, bx + r * 0.55, by + r * 0.55);
      line(g, bx - r * 0.55, by + r * 0.55, bx + r * 0.55, by - r * 0.55);
    }
    if (gh.label) this.tag(g, f, bx, by, 0, -24, gh.label, gh.ok ? '#ffd9a0' : '#ff9a88', 'center');
  }

  private isTrack(at: JointKey): boolean {
    const j = this.keys.indexOf(at);
    return j >= 0 && this.part[j] === PART_TRACK;
  }

  private ghostPart(g: Ctx, f: Frame, p: NonNullable<BuildView['ghostPart']>, rig: Rig, k: number): void {
    const { K, left, top } = f;
    const x = rig.x + jointX(p.at) * GRID;
    const y = rig.y + jointY(p.at) * GRID;
    const n = partIndex(p.kind);
    const art = this.rigs.sheet(detailFor(K));
    g.globalAlpha = p.ok ? 0.75 : 0.35;
    const kind = WHEEL_KIND[n]!;
    if (kind === W_TRACK) this.ghostTrack(g, f, p.at, rig);
    else if (kind >= 0) {
      g.setTransform(K, 0, 0, K, (x - left) * K, (y - top) * K);
      art.wheels(rig.tread ?? 0).put(g, kind);
      art.put(g, P_LIGHT + kind);
    } else this.gun(g, f, n, x, y, p.facing, 1);
    g.globalAlpha = 1;
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    const r = PARTS[n]!.r + 4;
    g.strokeStyle = p.ok ? 'rgba(196,244,240,.95)' : 'rgba(255,112,96,.95)';
    g.lineWidth = Math.max(0.4, 1.4 / k);
    g.setLineDash(DASH);
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.stroke();
    g.setLineDash(SOLID);
    if (!p.ok) {
      line(g, x - r * 0.7, y - r * 0.7, x + r * 0.7, y + r * 0.7);
    }
    if (p.label) this.tag(g, f, x, y - r, 0, -18, p.label, p.ok ? '#ffd9a0' : '#ff9a88', 'center');
  }

  /** A track on a joint, with the belts it would share with the tracks it is joined to. */
  private ghostTrack(g: Ctx, f: Frame, at: JointKey, rig: Rig): void {
    const x = [rig.x + jointX(at) * GRID], y = [rig.y + jointY(at) * GRID];
    const j = this.keys.indexOf(at);
    const ends: number[] = [];
    if (j >= 0) for (let i = 0; i < this.a.length; i++) {
      const to = this.a[i] === j ? this.b[i]! : this.b[i] === j ? this.a[i]! : -1;
      if (to < 0 || this.part[to] !== PART_TRACK) continue;
      ends.push(x.length);
      x.push(this.x[to]!);
      y.push(this.y[to]!);
    }
    const c = this.ghostChain;
    c.find(x.map((_, i) => i), x.length, ends.map(() => 0), ends, new Uint8Array(ends.length), ends.length);
    for (let i = 0; i < c.n; i++) drawBelt(g, f.K, f.left, f.top, this.rigs.sheet(detailFor(f.K)).wheels(rig.tread ?? 0), x, y, c, i, this.look);
  }

  /** The beam that will go first: it crackles, and a line leads to its label. */
  private strain(g: Ctx, f: Frame, i: number, label: string, k: number): void {
    const ax = this.x[this.a[i]!]!;
    const ay = this.y[this.a[i]!]!;
    const bx = this.x[this.b[i]!]!;
    const by = this.y[this.b[i]!]!;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.45 + 0.15 * Math.sin(this.clock * 17);
    this.sprites.draw(g, G_HOT, mx, my, 24, 24);
    // Sparks: a new handful several times a second.
    const t = this.clock * 2.2;
    const n = Math.floor(t);
    const u = t - n;
    g.globalAlpha = 1 - u;
    g.strokeStyle = '#ffeec8';
    g.lineCap = 'round';
    g.lineWidth = Math.max(0.5, 1.2 / k);
    g.beginPath();
    for (let q = 0; q < 8; q++) {
      const a = -0.3 - 2.5 * hash01(n, q);
      const d = (4 + hash01(n, q + 20) * 12) * Math.sqrt(u);
      const x = mx + Math.cos(a) * d;
      const y = my + Math.sin(a) * d + 9 * u * u;
      g.moveTo(x, y);
      g.lineTo(x - Math.cos(a) * 2.6, y - Math.sin(a) * 2.6 - 2 * u);
    }
    g.stroke();
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (!label) return;
    // To the right of the rig and a little lower, clear of the beams.
    const dx = 58;
    const dy = 46;
    const q = f.ratio;
    g.setTransform(q, 0, 0, q, 0, 0);
    const sx = (mx - f.left) * k;
    const sy = (my - f.top) * k;
    g.strokeStyle = 'rgba(255,211,106,.75)';
    g.lineWidth = 1;
    line(g, sx + 3, sy + 3, sx + dx + 4, sy + dy - 8);
    g.setTransform(f.K, 0, 0, f.K, -f.left * f.K, -f.top * f.K);
    this.tag(g, f, mx, my, dx, dy, label, '#ffffff', 'left', 'rgba(40,18,8,.9)', 'rgba(255,211,106,.8)');
  }

  private aim(g: Ctx, f: Frame, a: NonNullable<BuildView['aim']>, rig: Rig, ground: Ground | null, k: number): void {
    const { K, left, top } = f;
    const x = rig.x + jointX(a.at) * GRID;
    const y = rig.y + jointY(a.at) * GRID;
    const ang = (-a.angle * Math.PI) / 180;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const d = handleDistance(a.power);
    const hx = x + c * d;
    const hy = y + s * d;
    const R = 26;
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    const thin = Math.max(0.35, 1.1 / k);
    // Level line, arc and degree marks.
    const flat = c >= 0 ? 0 : Math.PI;
    g.strokeStyle = 'rgba(255,200,130,.35)';
    g.lineWidth = thin;
    g.setLineDash(DASH);
    line(g, x, y, x + Math.cos(flat) * (R + 14), y);
    g.setLineDash(SOLID);
    g.strokeStyle = 'rgba(255,200,130,.4)';
    g.beginPath();
    for (let i = 0; i <= 12; i++) {
      const q = flat - (Math.cos(flat) * i * Math.PI) / 24;
      g.moveTo(x + Math.cos(q) * R, y + Math.sin(q) * R);
      g.lineTo(x + Math.cos(q) * (R + (i % 3 ? 1.6 : 3)), y + Math.sin(q) * (R + (i % 3 ? 1.6 : 3)));
    }
    g.stroke();
    g.strokeStyle = 'rgba(255,200,130,.85)';
    g.lineWidth = thin * 1.25;
    g.beginPath();
    g.arc(x, y, R, Math.min(flat, ang) , Math.max(flat, ang), Math.abs(ang - flat) > Math.PI);
    g.stroke();
    // The whole path as dots of even spacing, and where it ends.
    const path = a.path;
    const n = Math.min(a.points ?? Infinity, path ? path.length >> 1 : 0);
    if (path && n > 1) {
      const gap = Math.max(5.5, 9 / k);
      let next = gap * 0.5;
      let run = 0;
      let px = path[0]!;
      let py = path[1]!;
      g.fillStyle = 'rgba(255,226,180,.92)';
      g.beginPath();
      const r = Math.max(0.75, 1.55 / k);
      let shown = 0;
      for (let i = 1; i < n; i++) {
        const qx = path[i * 2]!;
        const qy = path[i * 2 + 1]!;
        const l = Math.sqrt((qx - px) * (qx - px) + (qy - py) * (qy - py));
        while (l > 0 && run + l >= next) {
          const u = (next - run) / l;
          const dx = px + (qx - px) * u;
          const dy = py + (qy - py) * u;
          next += gap;
          shown++;
          if ((dx - hx) * (dx - hx) + (dy - hy) * (dy - hy) < 49) continue;
          // Smaller with distance, but never too small to see.
          const rr = r * Math.max(0.72, 1 - shown * 0.004);
          g.moveTo(dx + rr, dy);
          g.arc(dx, dy, rr, 0, TAU);
        }
        run += l;
        px = qx;
        py = qy;
      }
      g.fill();
      if (!ground || ground.solid(px, py + 3) || ground.solid(px, py)) {
        const q = Math.max(4, 7 / k);
        g.strokeStyle = '#ffd9a0';
        g.lineWidth = Math.max(0.6, 1.6 / k);
        g.beginPath();
        g.arc(px, py, q, 0, TAU);
        for (let i = 0; i < 4; i++) {
          const e = i * (Math.PI / 2) + Math.PI / 4;
          g.moveTo(px + Math.cos(e) * q * 0.6, py + Math.sin(e) * q * 0.6);
          g.lineTo(px + Math.cos(e) * q * 1.5, py + Math.sin(e) * q * 1.5);
        }
        g.stroke();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.4;
        this.sprites.draw(g, G_HOT, px, py, q * 3, q * 3);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      }
    }
    // The handle.
    const r = (a.handle ?? 13) / k;
    g.strokeStyle = 'rgba(255,214,160,.75)';
    g.lineWidth = thin;
    line(g, x + c * 30, y + s * 30, hx - c * r, hy - s * r);
    g.fillStyle = 'rgba(255,180,94,.17)';
    g.beginPath();
    g.arc(hx, hy, r, 0, TAU);
    g.fill();
    g.strokeStyle = '#ffd9a0';
    g.lineWidth = Math.max(0.5, 2 / k);
    g.stroke();
    g.fillStyle = '#fff3dc';
    g.beginPath();
    g.arc(hx, hy, Math.max(1.2, 3.6 / k), 0, TAU);
    g.fill();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.45;
    this.sprites.draw(g, G_LANTERN, hx, hy, r * 2.4, r * 2.4);
    g.globalAlpha = 0.5;
    this.sprites.draw(g, G_WHITE, hx, hy, 5 / k, 5 / k);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    if (a.label) this.tag(g, f, hx, hy, c >= 0 ? (a.handle ?? 13) + 10 : -(a.handle ?? 13) - 10, 2, a.label, '#ffe7c4', c >= 0 ? 'left' : 'right', 'rgba(12,12,24,.88)', 'rgba(255,190,110,.55)');
  }

  /** A small label beside a world point; dx, dy in CSS pixels. Leaves the canvas in world units. */
  tag(
    g: Ctx, f: Frame, x: number, y: number, dx: number, dy: number, text: string, color: string, align: 'left' | 'center' | 'right', back = 'rgba(7,11,26,.88)', edge = 'rgba(140,206,214,.42)',
  ): void {
    const q = f.ratio;
    const k = f.K / q;
    g.setTransform(q, 0, 0, q, 0, 0);
    g.font = `600 13px ${FONT}`;
    const w = g.measureText(text).width + 14;
    const W = ((f.right - f.left) * f.K) / q;
    const px = (x - f.left) * k + dx;
    const py = (y - f.top) * k + dy;
    const x0 = clamp(align === 'left' ? px : align === 'right' ? px - w : px - w / 2, 4, Math.max(4, W - w - 4));
    roundRect(g, x0, py - 11, w, 22, 5);
    g.fillStyle = back;
    g.fill();
    g.strokeStyle = edge;
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = color;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(text, x0 + 7, py + 0.8);
    g.setTransform(f.K, 0, 0, f.K, -f.left * f.K, -f.top * f.K);
  }
}
