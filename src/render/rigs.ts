// Draws every rig of a running battle: beams by material, with wear and damage as shape, joints, parts,
// wheels, Cores, fallen pieces and stones. Reads the arrays of the physics and never writes to them.
//
// Three views, by how thick a beam would be on screen:
//   close and middle: strips of the material, team colour in tubes along the rig's outline, in every
//   joint and in the Core;
//   wide: beams keep a thickness of about 3 pixels with a dark outline, the outline of the rig is all team
//   colour with a bright moonlit edge, and a soft halo lifts it off the ground.

import { MATERIALS, MAT_CABLE, MAT_CRADLE, PARTS, PART_THRUSTER, PART_WHEEL } from '../sim/constants';
import { CRADLE_BEAMS, F_CORE, F_DEAD, F_DEBRIS, F_FOOT, F_RUBBLE } from '../sim/physics';
import type { World } from '../sim/physics';
import { GRID, jointX, jointY } from '../sim/types';
import type { Lights } from './lights';
import { MOON_X, MOON_Y, OUTLINE, SEAT_COLOR, TEAM_LINE } from './palette';
import {
  DETAIL, P_CORE, P_CORE_OUT, P_CRACK, P_CRACKED, P_FOOT, P_JOINT, P_JOINT_TEAM, P_LANTERN, P_MOUNT, P_PART, P_SEAL, P_SPLIT, P_STRAP, P_WHEEL,
  P_WHEEL_LIGHT, R_GLOW, R_HEAT, R_TUBE, R_WARM, RigSheet, STRIP, THICK, WIDE_CABLE, WIDE_DEBRIS, WIDE_HULL, WideSheet, detailFor, rowOf,
} from './rigArt';
import { G_EMBER, G_FIRE, G_HOT, G_LANTERN, G_SEAT, G_WHITE, S_CLOD, CLODS } from './sprites';
import type { Sprites } from './sprites';
import { TAU, clamp, context, hash01, makeCanvas, mix, rgba } from './util';
import type { Ctx } from './util';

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
  private readonly jet = new Float32Array(32);
  private readonly jetX = new Float32Array(32);
  private readonly jetY = new Float32Array(32);
  private readonly coreTurn = new Float32Array(32);
  private readonly hurt = new Float32Array(32);
  private readonly dark = new Float32Array(32);
  private clock = 0;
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
    }
  }

  /** Rigs in the dark are gone at once, without fading: for the first picture of a battle. */
  settle(): void { for (let r = 0; r < this.shown.length; r++) this.shown[r] = this.hidden[r] !== 0 ? 0 : 1; }

  private need(n: number): void {
    if (this.x.length >= n) return;
    this.x = grow(this.x, n); this.y = grow(this.y, n);
    this.spin = grow(this.spin, n); this.aim = grow(this.aim, n); this.aimLeft = grow(this.aimLeft, n); this.aimShown = grow(this.aimShown, n);
    this.kick = grow(this.kick, n); this.turn = grow(this.turn, n); this.guideAngle = grow(this.guideAngle, n);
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
      if (p === PART_WHEEL) this.spin[j] = this.spin[j]! + (jx[j]! - jpx[j]!) / 8;
      else if ((jFlags[j]! & F_RUBBLE) !== 0) this.spin[j] = this.spin[j]! + (jx[j]! - jpx[j]!) / 4 + (jy[j]! - jpy[j]!) / 12;
      if (this.aimLeft[j]! > 0) {
        this.aimLeft[j] = this.aimLeft[j]! - dt;
        let d = this.aim[j]! - this.aimShown[j]!;
        d -= Math.round(d / TAU) * TAU;
        this.aimShown[j] = this.aimShown[j]! + d * Math.min(1, dt * 12);
      }
      if (this.kick[j]! > 0) this.kick[j] = Math.max(0, this.kick[j]! - dt * 4);
    }
    for (let r = 0; r < w.nr; r++) {
      const c = w.rigCore[r]!;
      if (w.rigOut[r] !== 0) this.coreTurn[r] = this.coreTurn[r]! + (jx[c]! - jpx[c]!) / 12;
      if (w.rigHop[r]! > 0) {
        this.jet[r] = 0.34;
        const v = Math.sqrt(w.rigHopX[r]! * w.rigHopX[r]! + w.rigHopY[r]! * w.rigHopY[r]!) || 1;
        this.jetX[r] = w.rigHopX[r]! / v;
        this.jetY[r] = w.rigHopY[r]! / v;
      } else if (this.jet[r]! > 0) this.jet[r] = this.jet[r]! - dt;
      if (this.hurt[r]! > 0) this.hurt[r] = this.hurt[r]! - dt * 3;
      if (this.dark[r]! > 0) this.dark[r] = this.dark[r]! - dt;
    }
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
        const more = hull ? reach : 0;
        // Along the beam in units, across it in CSS pixels.
        g.setTransform(ux * K, uy * K, -uy * ratio * flip, ux * ratio * flip, (ax - ux * more - left) * K, (ay - uy * more - top) * K);
        sheet.beam(g, row, len + 2 * more);
        this.drawn++;
      }
    }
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
          this.beam(g, art, f, ax, ay, ux, uy, flip, len, mat, face * flip > 0.5, fat, this.seed[b]!, bWear[b]!);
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
    this.lanterns(g, w, f, art);
    this.cores(g, w, f, art, Math.max(1, 8 / (12 * k)));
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

  private parts(g: Ctx, w: World, f: Frame, art: RigSheet, big: number, wide: boolean): void {
    const { K, left, top } = f;
    const { x, y } = this;
    const { jFlags, jPart, jRig } = w;
    const S = K * big;
    const flare = this.sprites;
    // Flames go behind the machines that make them.
    g.globalCompositeOperation = 'lighter';
    for (let r = 0; r < w.nr; r++) {
      const v = this.jet[r]!;
      if (v <= 0 || w.rigOut[r] !== 0 || this.mask[r] === 0) continue;
      const a = Math.min(1, v * 4);
      const flick = 0.85 + 0.3 * hash01(Math.floor(this.clock * 60), r);
      for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
        if ((jFlags[j]! & (F_DEAD | F_DEBRIS)) !== 0) continue;
        if (jPart[j] === PART_THRUSTER) this.flame(g, f, flare, x[j]!, y[j]!, this.partAngle(j) + Math.PI, 40 * a * flick, a);
        else if ((jFlags[j]! & F_FOOT) !== 0) this.flame(g, f, flare, x[j]!, y[j]!, Math.atan2(-this.jetY[r]!, -this.jetX[r]!), 24 * a * flick, a);
      }
    }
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
      if (p === PART_WHEEL) {
        const c = Math.cos(this.spin[j]!) * S;
        const s = Math.sin(this.spin[j]!) * S;
        g.setTransform(c, s, -s, c, ex, ey);
        art.put(g, P_WHEEL);
        g.setTransform(S, 0, 0, S, ex, ey);
        art.put(g, P_WHEEL_LIGHT);
        g.setTransform(S * 0.8, 0, 0, S * 0.8, ex, ey);
        art.put(g, live ? P_JOINT_TEAM + seat : P_JOINT);
      } else if (p >= 0) {
        const ang = this.partAngle(j);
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
      const gun = jPart[j]! >= 0;
      g.globalAlpha = gun ? 0.7 : 0.42;
      const q = gun ? 9 : 6.5;
      flare.draw(g, G_SEAT + (SEAT_COLOR[w.rigSeat[r]! & 7]!), px, py, q, q);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private footTurn(w: World, b: number, j: number): number {
    const c = w.bA[b]!;
    const d = w.bB[b]!;
    return Math.atan2(this.y[d]! - this.y[c]!, this.x[d]! - this.x[c]!) - this.guideAngle[j]!;
  }

  private flame(g: Ctx, f: Frame, s: Sprites, x: number, y: number, ang: number, len: number, a: number): void {
    const { K, left, top } = f;
    const c = Math.cos(ang) * K;
    const d = Math.sin(ang) * K;
    g.setTransform(c, d, -d, c, (x - left) * K, (y - top) * K);
    g.globalAlpha = 0.5 * a;
    s.draw(g, G_EMBER, 8 + len * 0.45, 0, len * 0.75, len * 0.36);
    g.globalAlpha = 0.9 * a;
    s.draw(g, G_FIRE, 8 + len * 0.35, 0, len * 0.6, len * 0.2);
    g.globalAlpha = a;
    s.draw(g, G_HOT, 7 + len * 0.22, 0, len * 0.4, len * 0.13);
    s.draw(g, G_WHITE, 7 + len * 0.1, 0, len * 0.22, len * 0.085);
    g.globalAlpha = 1;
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
      this.core(g, art, (x - left) * K, (y - top) * K, K * big, SEAT_COLOR[w.rigSeat[r]! & 7]!, w.rigHp[r]!, w.rigSealed[r] !== 0, w.rigOut[r] !== 0,
        w.rigOut[r] !== 0 ? this.coreTurn[r]! : this.turn[j]!, this.hurt[r]!, this.dark[r]! > 0, r);
    }
  }

  /**
   * One Core at a point in device pixels. Its light shows its state: steady when whole, dimmer the more
   * it is damaged, flickering near the end; cracks run in from the shell. `bare`: out of its cradle.
   */
  core(g: Ctx, art: RigSheet, ex: number, ey: number, S: number, seat: number, hp: number, sealed: boolean, bare: boolean, turn: number, hurt: number, out: boolean, id: number): void {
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
    if (sealed) art.put(g, P_SEAL);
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
