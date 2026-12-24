// The bitmaps rigs are put together from: a strip for each material, and a picture for each part, joint,
// wheel and Core. Everything is drawn once per level of detail; a beam on screen is then one stretch
// of a strip, turned and laid between its two joints. That keeps thousands of beams cheap.
//
// Every strip and every barrel has its moonlit edge on the upper side (-y); whoever draws it flips it so
// that this side faces the moon.

import { MATERIALS, PARTS } from '../sim/constants';
import type { PartId } from '../sim/types';
import { BOX_FOOT, BOX_GYRO, BOX_LEG, BOX_PIPE, BOX_POD, BOX_RING, paintFoot, paintGyro, paintLeg, paintPipe, paintPod, paintRing } from './devices';
import { BOX_TANK, paintTank, paintTankWreck } from './tankArt';
import { DARK_METAL, HOT, LANTERN_CORE, OUTLINE, RIM_BRIGHT, SEATS, TEAM, TEAM_GLOW, TEAM_LINE, TEAM_PALE } from './palette';
import { TAU, context, disc, hash01, line, makeCanvas, mix, rgba, ring, roundRect } from './util';
import type { Ctx } from './util';
import { TREADS, WHEEL_KIND, WHEEL_SIZE, WheelSheet, lightBox, wheelLight } from './wheelArt';

/** Pixels per unit of the levels of detail. */
export const DETAIL: readonly number[] = [1, 2, 4, 8];
export function detailFor(k: number): number {
  for (let i = 0; i < DETAIL.length; i++) if (DETAIL[i]! >= k * 0.85) return i;
  return DETAIL.length - 1;
}

/** Drawn thickness of each material in units, in the order of MATERIALS. */
export const THICK: readonly number[] = MATERIALS.map((m) =>
  ({ timber: 3.0, steel: 2.8, stone: 4.6, cable: 1.0, plate: 4.8, reactive: 5.2, cradle: 3.2 })[m.id]);
const MAT_N = MATERIALS.length;

/** Length of a strip in units; longer beams stretch it. */
export const STRIP = 128;
/** Height of a strip's row in units, the outline included. */
export const ROW = 9;
const TUBE_ROW = 5;
const GLOW_ROW = 12;

// Rows of strips.
/** Material m, lit from the side (rim 0) or square on (rim 1). */
export function rowOf(mat: number, strong: boolean): number {
  return mat * 2 + (strong ? 1 : 0);
}
export const R_TUBE = MAT_N * 2;
export const R_GLOW = R_TUBE + SEATS;
/** One more glow, for beams near their limit. */
export const R_HEAT = R_GLOW + SEATS;
/** A thin hot line along the upper edge: firelight. The row is exactly as high as the beam. */
export const R_WARM = R_HEAT + 1;
const ROWS = R_WARM + 1;

// Pictures.
export const P_PART = 0; // + row of PARTS (what rolls is in wheelArt.ts)
export const P_LIGHT = PARTS.length; // + kind of wheel: small, big, giant
export const P_MOUNT = P_LIGHT + 3;
export const P_FOOT = P_LIGHT + 4;
export const P_JOINT = P_LIGHT + 5; // debris
export const P_LANTERN = P_LIGHT + 6;
export const P_CRACK = P_LIGHT + 7; // timber, others
export const P_SPLIT = P_LIGHT + 9; // timber, others
export const P_CORE_OUT = P_LIGHT + 11;
export const P_CRACKED = P_LIGHT + 12; // two stages
export const P_SEAL = P_LIGHT + 14;
export const P_STRAP = P_LIGHT + 15;
// What sits on the cradle (devices.ts).
export const P_GYRO = P_LIGHT + 16;
export const P_RING = P_LIGHT + 17;
export const P_POD = P_LIGHT + 18;
export const P_LEG = P_LIGHT + 19;
export const P_LEG_FOOT = P_LIGHT + 20;
export const P_PIPE = P_LIGHT + 21;
/** A fuel tank that has been hit, and what is left of one that went up. */
export const P_TANK_WORN = P_LIGHT + 22;
export const P_TANK_WRECK = P_LIGHT + 23;
export const P_JOINT_TEAM = P_LIGHT + 24; // + seat
export const P_CORE = P_JOINT_TEAM + SEATS; // + seat
const PICTURES = P_CORE + SEATS;

const DEVICE_BOX = [BOX_GYRO, BOX_RING, BOX_POD, BOX_LEG, BOX_FOOT, BOX_PIPE, BOX_TANK, BOX_TANK];
const DEVICE_ART: ((g: Ctx) => void)[] = [paintGyro, paintRing, paintPod, paintLeg, paintFoot, paintPipe, (g): void => paintTank(g, 1), paintTankWreck];

/** Boxes of the pictures: left, top, width, height in units around their pivot. */
function boxOf(id: number): readonly [number, number, number, number] {
  if (id < P_LIGHT) return WHEEL_KIND[id]! >= 0 ? [0, 0, 1, 1] : [-13, -10.5, 58, 21];
  if (id < P_MOUNT) return lightBox(WHEEL_SIZE[id - P_LIGHT]!);
  if (id === P_MOUNT) return [-6, -6, 12, 12];
  if (id === P_FOOT) return [-6, -4, 12, 8];
  if (id === P_LANTERN) return [-3.5, -1, 7, 13];
  if (id >= P_GYRO && id < P_JOINT_TEAM) return DEVICE_BOX[id - P_GYRO]!;
  if (id < P_CORE_OUT) return [-4, -5, 8, 10];
  if (id === P_CORE_OUT || id === P_CRACKED || id === P_CRACKED + 1 || id === P_SEAL || id >= P_CORE) return [-17, -17, 34, 34];
  return [-4, -4, 8, 8];
}

/** Everything at one level of detail. */
export class RigSheet {
  readonly strips: HTMLCanvasElement;
  readonly pictures: HTMLCanvasElement;
  readonly q: number;
  private readonly rowY = new Float32Array(ROWS + 1);
  private readonly sx = new Float32Array(PICTURES);
  private readonly sy = new Float32Array(PICTURES);
  private readonly box: (readonly [number, number, number, number])[] = [];
  private readonly rolling: (WheelSheet | null)[] = new Array<null>(TREADS).fill(null);

  constructor(level: number) {
    const q = (this.q = DETAIL[level]!);
    // --- strips ---
    let y = 0;
    for (let r = 0; r < ROWS; r++) {
      this.rowY[r] = y;
      y += (r < R_TUBE ? ROW : r < R_GLOW ? TUBE_ROW : r <= R_HEAT ? GLOW_ROW : 4) + 1;
    }
    this.rowY[ROWS] = y;
    this.strips = makeCanvas(STRIP * q, y * q);
    const g = context(this.strips);
    for (let r = 0; r < ROWS; r++) {
      const h = this.rowHeight(r);
      g.save();
      g.beginPath();
      g.rect(0, Math.round(this.rowY[r]! * q), STRIP * q, Math.round(h * q));
      g.clip();
      g.setTransform(q, 0, 0, q, 0, Math.round(this.rowY[r]! * q) + (h * q) / 2);
      if (r < R_TUBE) strip(g, r >> 1, (r & 1) === 1, q);
      else if (r < R_GLOW) tube(g, r - R_TUBE);
      else if (r <= R_HEAT) softLine(g, r === R_HEAT ? '#ff5a30' : TEAM_GLOW[r - R_GLOW]!);
      else {
        g.fillStyle = rgba(HOT, 0.95);
        g.fillRect(0, -1.86, STRIP, 0.62);
        g.fillStyle = 'rgba(255,170,90,.5)';
        g.fillRect(0, -1.24, STRIP, 0.6);
      }
      g.restore();
    }
    // --- pictures, on shelves ---
    const W = 256;
    let px = 0;
    let py = 0;
    let shelf = 0;
    for (let i = 0; i < PICTURES; i++) {
      const b = boxOf(i);
      this.box.push(b);
      if (px + b[2] > W) {
        px = 0;
        py += shelf + 1;
        shelf = 0;
      }
      this.sx[i] = px;
      this.sy[i] = py;
      px += b[2] + 1;
      shelf = Math.max(shelf, b[3]);
    }
    this.pictures = makeCanvas(W * q, (py + shelf) * q);
    const p = context(this.pictures);
    for (let i = 0; i < PICTURES; i++) {
      const b = this.box[i]!;
      p.save();
      p.setTransform(q, 0, 0, q, (this.sx[i]! - b[0]) * q, (this.sy[i]! - b[1]) * q);
      p.beginPath();
      p.rect(b[0], b[1], b[2], b[3]);
      p.clip();
      picture(p, i);
      p.restore();
    }
  }

  /** The wheels and rollers with so many steps of tread (0 to 3). Made when first asked for. */
  wheels(step: number): WheelSheet {
    const n = step > 0 ? Math.min(step, TREADS - 1) : 0;
    return (this.rolling[n] ??= new WheelSheet(this.q, n));
  }

  private rowHeight(r: number): number {
    return this.rowY[r + 1] ? this.rowY[r + 1]! - this.rowY[r]! - 1 : 4;
  }

  /**
   * One beam, or part of one: `from` along the strip, `len` units long, the row stretched by `fat` across.
   * The canvas's x axis runs along the beam, its origin is where the beam starts; units.
   */
  beam(g: Ctx, row: number, from: number, len: number, fat: number): void {
    const q = this.q;
    const h = row < R_TUBE ? ROW : row < R_GLOW ? TUBE_ROW : row <= R_HEAT ? GLOW_ROW : 4;
    if (from + len <= STRIP || row >= R_TUBE) {
      // (Tubes and glows look the same all along: those are stretched.)
      const src = from + len > STRIP ? STRIP - from : len;
      g.drawImage(this.strips, from * q, this.rowY[row]! * q, src * q, h * q, 0, (-h / 2) * fat, len, h * fat);
      return;
    }
    // A material longer than its strip: piece after piece, each a little under the next so that no gap shows.
    let at = from;
    for (let x = 0; x < len;) {
      const piece = Math.min(STRIP - at, len - x);
      const lap = x > 0 ? Math.min(0.5, at) : 0;
      if (piece > 0.01) g.drawImage(this.strips, (at - lap) * q, this.rowY[row]! * q, (piece + lap) * q, h * q, x - lap, (-h / 2) * fat, piece + lap, h * fat);
      x += piece;
      at = 0;
    }
  }

  /** One picture around the canvas's origin, in units. */
  put(g: Ctx, id: number): void {
    const b = this.box[id]!;
    const q = this.q;
    g.drawImage(this.pictures, this.sx[id]! * q, this.sy[id]! * q, b[2] * q, b[3] * q, b[0], b[1], b[2], b[3]);
  }
}

/** Strips for the wide view, where beams are a few pixels thick. One unit of theirs is one CSS pixel. */
export const WIDE_ROW = 8;
export const WIDE_HULL = 0; // + seat
export const WIDE_DEBRIS = SEATS;
export const WIDE_CABLE = WIDE_DEBRIS + 1;
export class WideSheet {
  readonly canvas: HTMLCanvasElement;
  private readonly q = 4;

  constructor() {
    const q = this.q;
    this.canvas = makeCanvas(16, (WIDE_CABLE + 1) * WIDE_ROW * q);
    const g = context(this.canvas);
    const bands = (row: number, list: readonly (readonly [number, number, string])[]): void => {
      for (const [y, h, c] of list) {
        g.fillStyle = c;
        g.fillRect(0, (row * WIDE_ROW + WIDE_ROW / 2 + y) * q, 16, h * q);
      }
    };
    for (let s = 0; s < SEATS; s++) {
      const c = TEAM_LINE[s]!;
      bands(WIDE_HULL + s, [[-2.9, 5.8, rgba(OUTLINE, 0.9)], [-1.7, 3.4, c], [-1.7, 1.1, mix(c, RIM_BRIGHT, 0.72)], [1.1, 0.6, mix(c, OUTLINE, 0.4)]]);
    }
    bands(WIDE_DEBRIS, [[-2.3, 4.6, rgba(OUTLINE, 0.8)], [-1.5, 3, '#2a3246'], [-1.5, 0.8, '#6d8a92']]);
    bands(WIDE_CABLE, [[-1.2, 2.4, rgba(OUTLINE, 0.7)], [-0.6, 1.2, '#7d99a4']]);
  }

  /** The canvas's axes: x along the beam in units, y in CSS pixels. */
  beam(g: Ctx, row: number, len: number): void {
    const q = this.q;
    g.drawImage(this.canvas, 0, row * WIDE_ROW * q, 16, WIDE_ROW * q, 0, -WIDE_ROW / 2, len, WIDE_ROW);
  }
}

// --- materials --------------------------------------------------------------------------------

function strip(g: Ctx, mat: number, strong: boolean, q: number): void {
  const id = MATERIALS[mat]!.id;
  const t = THICK[mat]!;
  const h = t / 2;
  const L = STRIP;
  const rim = strong ? 0.95 : 0.45;
  // At low detail the rim and the outline must stay at least about a pixel thick.
  const hair = Math.max(0.36, 0.95 / q);
  const edge = Math.max(0.4, 0.8 / q);
  if (id === 'cable') {
    g.fillStyle = rgba(OUTLINE, 0.85);
    g.fillRect(0, -h - edge * 0.6, L, t + edge * 1.2);
    g.fillStyle = '#5c7288';
    g.fillRect(0, -h, L, t);
    g.fillStyle = rgba(RIM_BRIGHT, rim);
    for (let x = 0; x < L; x += 1.6) g.fillRect(x, -h, 0.85, t * 0.6);
    return;
  }
  g.fillStyle = OUTLINE;
  g.fillRect(0, -h - edge, L, t + 2 * edge);
  const lit = (a: number): void => {
    g.fillStyle = rgba(RIM_BRIGHT, a * rim);
    g.fillRect(0, -h, L, hair);
  };
  if (id === 'timber') {
    g.fillStyle = '#7d5a3f';
    g.fillRect(0, -h, L, t);
    g.fillStyle = 'rgba(12,8,18,.42)';
    g.fillRect(0, 0, L, h);
    g.strokeStyle = 'rgba(34,17,12,.62)';
    g.lineWidth = t * 0.06;
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      const y = -h + t * (0.24 + 0.18 * i);
      for (let x = 0; x <= L; x += 1.5) {
        const yy = y + Math.sin(x * 0.7 + i * 2) * t * 0.045;
        if (x) g.lineTo(x, yy);
        else g.moveTo(x, yy);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(30,14,10,.7)';
    for (let x = 5; x < L; x += 9 + hash01(Math.floor(x), 1) * 9) {
      g.beginPath();
      g.ellipse(x, (hash01(Math.floor(x), 2) - 0.5) * t * 0.5, 0.8, 0.42, 0, 0, TAU);
      g.fill();
    }
    lit(0.8);
  } else if (id === 'steel' || id === 'cradle') {
    const cradle = id === 'cradle';
    g.fillStyle = cradle ? '#1a2238' : '#26324d';
    g.fillRect(0, -h, L, t);
    g.fillStyle = cradle ? '#46546f' : '#5b7090';
    g.fillRect(0, -h, L, t * 0.28);
    g.fillRect(0, h - t * 0.28, L, t * 0.28);
    g.fillStyle = 'rgba(8,9,20,.45)';
    g.fillRect(0, h - t * 0.28, L, t * 0.28);
    if (cradle) {
      g.strokeStyle = 'rgba(120,146,184,.5)';
      g.lineWidth = 0.3;
      g.beginPath();
      for (let x = 0; x < L; x += 3.2) {
        g.moveTo(x, h - t * 0.28);
        g.lineTo(x + 1.6, -h + t * 0.28);
        g.lineTo(x + 3.2, h - t * 0.28);
      }
      g.stroke();
    } else {
      g.fillStyle = 'rgba(8,10,22,.7)';
      for (let x = 2.4; x < L; x += 4.8) g.fillRect(x, -h + t * 0.28, 0.4, t * 0.44);
    }
    lit(1);
    g.fillStyle = 'rgba(196,216,238,.85)';
    for (let x = 1.2; x < L; x += 2.4) {
      disc(g, x, -h + t * 0.17, 0.22);
      disc(g, x, h - t * 0.14, 0.2);
    }
  } else if (id === 'stone') {
    let x = 0;
    for (let i = 0; x < L; i++) {
      const w = Math.min(L - x, t * (0.78 + hash01(i, 3) * 0.55));
      const dy = (hash01(i, 4) - 0.5) * t * 0.14;
      g.fillStyle = mix('#6b6d8a', '#a3a4bd', hash01(i, 5));
      roundRect(g, x + 0.2, -h + dy, w - 0.4, t, 0.6);
      g.fill();
      g.fillStyle = 'rgba(10,10,26,.4)';
      g.fillRect(x + 0.2, dy + t * 0.04, w - 0.4, h);
      g.fillStyle = rgba(RIM_BRIGHT, 0.85 * rim);
      g.fillRect(x + 0.4, -h + dy, w - 0.8, hair);
      g.fillStyle = 'rgba(20,20,40,.5)';
      for (let k = 0; k < 3; k++) g.fillRect(x + 0.5 + hash01(i, 10 + k) * (w - 1.2), -h + dy + 0.6 + hash01(i, 20 + k) * (t - 1.2), 0.4, 0.32);
      x += w;
    }
  } else if (id === 'plate') {
    g.fillStyle = '#33405a';
    g.fillRect(0, -h, L, t);
    g.fillStyle = '#4b5b7a';
    g.fillRect(0, -h, L, t * 0.42);
    g.fillStyle = 'rgba(5,6,14,.5)';
    g.fillRect(0, h - t * 0.18, L, t * 0.18);
    lit(0.9);
    for (let x = 4.5; x < L; x += 9) {
      g.fillStyle = 'rgba(4,6,14,.9)';
      g.fillRect(x, -h, 0.5, t);
    }
    for (let x = 2.2; x < L; x += 4.5) {
      g.fillStyle = '#a5bad8';
      disc(g, x, 0.1, 0.62);
      g.fillStyle = 'rgba(6,8,18,.8)';
      disc(g, x + 0.14, 0.26, 0.3);
    }
  } else {
    // Reactive: orange tiles on a steel back.
    g.fillStyle = '#232c42';
    g.fillRect(0, h - t * 0.28, L, t * 0.28);
    const tw = 4.4;
    const hh = t * 0.74;
    for (let x = 0.25; x < L; x += tw) {
      const w = tw - 0.55;
      g.fillStyle = '#a04f30';
      roundRect(g, x, -h, w, hh, 0.5);
      g.fill();
      g.fillStyle = 'rgba(18,6,8,.42)';
      g.fillRect(x, -h + hh * 0.56, w, hh * 0.44);
      g.fillStyle = 'rgba(255,214,180,.7)';
      g.fillRect(x + 0.3, -h, w - 0.6, hair);
      g.strokeStyle = 'rgba(20,8,10,.6)';
      g.lineWidth = 0.24;
      line(g, x + 0.5, -h + hh - 0.5, x + w - 0.5, -h + 0.5);
      g.fillStyle = '#ffb14a';
      disc(g, x + w / 2, -h + hh / 2, 0.55);
    }
  }
}

function tube(g: Ctx, seat: number): void {
  g.fillStyle = '#070b17';
  g.fillRect(0, -0.75, STRIP, 1.5);
  g.fillStyle = TEAM_LINE[seat]!;
  g.fillRect(0, -0.46, STRIP, 0.92);
  g.fillStyle = TEAM_PALE[seat]!;
  g.fillRect(0, -0.2, STRIP, 0.36);
}

function softLine(g: Ctx, color: string): void {
  const h = GLOW_ROW / 2;
  const gr = g.createLinearGradient(0, -h, 0, h);
  gr.addColorStop(0, rgba(color, 0));
  gr.addColorStop(0.3, rgba(color, 0.2));
  gr.addColorStop(0.5, rgba(color, 0.62));
  gr.addColorStop(0.7, rgba(color, 0.2));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr;
  g.fillRect(0, -h, STRIP, 2 * h);
}

// --- parts --------------------------------------------------------------------------------------

const STEEL_DARK = '#1d2740';
const STEEL_MID = '#33415f';
const STEEL_LIT = '#55688c';

/** A solid shape with a dark outline and moonlight along its top. */
function block(g: Ctx, x: number, y: number, w: number, h: number, color: string, r = 0.3, rim = 0.8): void {
  g.fillStyle = OUTLINE;
  roundRect(g, x - 0.5, y - 0.5, w + 1, h + 1, r + 0.4);
  g.fill();
  g.fillStyle = color;
  roundRect(g, x, y, w, h, r);
  g.fill();
  g.fillStyle = 'rgba(4,6,14,.35)';
  g.fillRect(x, y + h * 0.62, w, h * 0.38);
  if (rim > 0) {
    g.fillStyle = rgba(RIM_BRIGHT, rim);
    g.fillRect(x + r * 0.5, y, w - r, 0.5);
  }
}

/** A tapering barrel along +x. */
function barrel(g: Ctx, x0: number, x1: number, w0: number, w1: number, color = STEEL_MID): void {
  const shape = (o: number): void => {
    g.beginPath();
    g.moveTo(x0, -w0 / 2 - o);
    g.lineTo(x1 + o, -w1 / 2 - o);
    g.lineTo(x1 + o, w1 / 2 + o);
    g.lineTo(x0, w0 / 2 + o);
    g.closePath();
    g.fill();
  };
  g.fillStyle = OUTLINE;
  shape(0.5);
  g.fillStyle = color;
  shape(0);
  g.fillStyle = 'rgba(4,6,14,.4)';
  g.beginPath();
  g.moveTo(x0, w0 * 0.1);
  g.lineTo(x1, w1 * 0.1);
  g.lineTo(x1, w1 / 2);
  g.lineTo(x0, w0 / 2);
  g.fill();
  g.fillStyle = rgba(RIM_BRIGHT, 0.85);
  g.beginPath();
  g.moveTo(x0, -w0 / 2);
  g.lineTo(x1, -w1 / 2);
  g.lineTo(x1, -w1 / 2 + 0.55);
  g.lineTo(x0, -w0 / 2 + 0.55);
  g.fill();
}

function muzzle(g: Ctx, x: number, w: number, len: number): void {
  block(g, x, -w / 2, len, w, STEEL_DARK, 0.4);
  g.fillStyle = '#05070e';
  g.fillRect(x + len * 0.28, -w / 2, len * 0.16, w);
  g.fillRect(x + len * 0.66, -w / 2, len * 0.16, w);
}

const PART_ART: Record<PartId, (g: Ctx) => void> = {
  // What rolls has pictures of its own.
  wheel: () => undefined, bigwheel: () => undefined, giantwheel: () => undefined, track: () => undefined,
  // Stands upright on the rig, whatever its facing: drawn as it stands, not along +x.
  tank: (g) => paintTank(g, 0),
  thruster: (g) => {
    // Pushes toward +x, so the bell opens toward -x.
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.moveTo(1, -3);
    g.lineTo(-8.6, -6.1);
    g.lineTo(-8.6, 6.1);
    g.lineTo(1, 3);
    g.fill();
    g.fillStyle = STEEL_MID;
    g.beginPath();
    g.moveTo(1, -2.4);
    g.lineTo(-8, -5.4);
    g.lineTo(-8, 5.4);
    g.lineTo(1, 2.4);
    g.fill();
    g.fillStyle = 'rgba(4,6,14,.4)';
    g.fillRect(-8, 0.8, 9, 3);
    g.strokeStyle = 'rgba(8,10,22,.7)';
    g.lineWidth = 0.5;
    line(g, -3, -3.6, -3, 3.6);
    line(g, -5.6, -4.5, -5.6, 4.5);
    g.strokeStyle = rgba(RIM_BRIGHT, 0.85);
    g.lineWidth = 0.55;
    line(g, 1, -2.3, -8, -5.2);
    g.fillStyle = '#e0672c';
    g.fillRect(-8.4, -4.9, 0.9, 9.8);
    block(g, 0, -3.4, 6, 6.8, STEEL_DARK, 1.4);
  },
  cannon: (g) => {
    block(g, 2, 1.6, 9, 2, STEEL_DARK, 0.4, 0);
    barrel(g, 0, 24, 4.4, 3.3);
    block(g, 9.5, -2.2, 1.3, 4.4, STEEL_DARK, 0.2);
    block(g, 16, -2, 1.3, 4, STEEL_DARK, 0.2);
    muzzle(g, 23, 5.4, 5.2);
    block(g, -5.4, -3.6, 9.6, 7.2, STEEL_DARK, 1);
  },
  scatter: (g) => {
    barrel(g, 0, 14, 6.4, 6.4);
    for (const y of [-2.6, 2.4, -0.1]) {
      g.save();
      g.translate(0, y);
      g.rotate(y * 0.03);
      barrel(g, 0, 15, 2.1, 2.3);
      g.restore();
    }
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.moveTo(12.5, -4.3);
    g.lineTo(18.4, -6);
    g.lineTo(18.4, 6);
    g.lineTo(12.5, 4.3);
    g.fill();
    g.fillStyle = STEEL_MID;
    g.beginPath();
    g.moveTo(13, -3.7);
    g.lineTo(17.8, -5.2);
    g.lineTo(17.8, 5.2);
    g.lineTo(13, 3.7);
    g.fill();
    g.strokeStyle = rgba(RIM_BRIGHT, 0.85);
    g.lineWidth = 0.55;
    line(g, 13, -3.5, 17.8, -5);
    g.fillStyle = '#b5552b';
    g.fillRect(9, -3.8, 1.4, 7.6);
    block(g, -4.6, -4, 8.4, 8, STEEL_DARK, 1.2);
  },
  mortar: (g) => {
    barrel(g, 0, 15.5, 6.4, 7.4);
    block(g, 6, -3.9, 1.7, 7.8, STEEL_DARK, 0.3);
    block(g, 13.4, -4.7, 3.6, 9.4, STEEL_DARK, 0.7);
    g.fillStyle = '#05070e';
    g.fillRect(16.4, -3.4, 0.8, 6.8);
    block(g, -4.8, -4.4, 7.4, 8.8, STEEL_DARK, 1.2);
  },
  drill: (g) => {
    barrel(g, 0, 13, 5.6, 6.2);
    block(g, 4.6, -3.5, 1.5, 7, '#9c5a2e', 0.3);
    block(g, 11, -4, 2.4, 8, STEEL_DARK, 0.5);
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.moveTo(13, -3.9);
    g.lineTo(26, 0);
    g.lineTo(13, 3.9);
    g.fill();
    g.fillStyle = '#8a9ab4';
    g.beginPath();
    g.moveTo(13.4, -3.2);
    g.lineTo(24.6, 0);
    g.lineTo(13.4, 3.2);
    g.fill();
    g.strokeStyle = '#232c42';
    g.lineWidth = 0.9;
    for (let i = 0; i < 4; i++) {
      const x = 14.8 + i * 2.5;
      const w = 3.1 * (1 - i * 0.24);
      line(g, x, w, x + 1.7, -w);
    }
    g.strokeStyle = rgba(RIM_BRIGHT, 0.9);
    g.lineWidth = 0.5;
    line(g, 13.4, -3, 24.4, -0.1);
    block(g, -4.8, -3.8, 8, 7.6, STEEL_DARK, 1);
  },
  railgun: (g) => {
    g.fillStyle = OUTLINE;
    g.fillRect(-2, -4, 40, 8);
    g.fillStyle = '#0d1424';
    g.fillRect(-1.5, -3.5, 39, 7);
    g.fillStyle = 'rgba(108,199,255,.5)';
    g.fillRect(2, -0.5, 35, 1);
    block(g, 0, -3.6, 37.5, 1.9, STEEL_LIT, 0.2);
    block(g, 0, 1.7, 37.5, 1.9, STEEL_MID, 0.2, 0.3);
    for (let i = 0; i < 6; i++) block(g, 6 + i * 5, -4.6, 1.7, 9.2, STEEL_DARK, 0.3);
    block(g, -8.5, -5, 11.5, 10, STEEL_DARK, 1.2);
    g.fillStyle = '#6cc7ff';
    for (let i = 0; i < 3; i++) g.fillRect(-6.8 + i * 3, -2.6, 1.5, 5);
  },
  cluster: (g) => {
    block(g, -4, -6.4, 17.5, 12.8, STEEL_DARK, 1);
    for (let i = 0; i < 3; i++) {
      const y = -4 + i * 4;
      block(g, 1, y - 1.6, 14.2, 3.2, STEEL_MID, 0.4, i === 0 ? 0.8 : 0.35);
      g.fillStyle = '#05070e';
      g.fillRect(14.2, y - 1.2, 1.2, 2.4);
      g.fillStyle = '#e0803c';
      g.beginPath();
      g.moveTo(14.4, y - 1.1);
      g.lineTo(17.2, y);
      g.lineTo(14.4, y + 1.1);
      g.fill();
    }
    g.fillStyle = 'rgba(224,128,60,.8)';
    g.fillRect(-2.4, -5.2, 1.3, 10.4);
  },
  howitzer: (g) => {
    block(g, 0, 2.6, 17, 2.8, STEEL_DARK, 0.6, 0);
    block(g, 0, -5.2, 13, 2.6, STEEL_DARK, 0.6);
    barrel(g, 0, 35, 6.6, 4.8);
    block(g, 12, -3.4, 1.8, 6.8, STEEL_DARK, 0.3);
    block(g, 22, -3.1, 1.6, 6.2, STEEL_DARK, 0.3);
    muzzle(g, 34, 8.4, 7.6);
    block(g, -9, -5.6, 14, 11.2, STEEL_DARK, 1.6);
    g.fillStyle = '#b5552b';
    g.fillRect(-7, -5, 1.4, 10);
  },
  emp: (g) => {
    barrel(g, 0, 13, 3.4, 2.6);
    g.lineWidth = 1.3;
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = OUTLINE;
      g.lineWidth = 2.3;
      g.beginPath();
      g.ellipse(4.5 + i * 2.7, 0, 1, 4.4 - i * 0.5, 0, 0, TAU);
      g.stroke();
      g.strokeStyle = i % 2 ? '#5fa9d8' : STEEL_LIT;
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(4.5 + i * 2.7, 0, 1, 4.4 - i * 0.5, 0, 0, TAU);
      g.stroke();
    }
    g.fillStyle = OUTLINE;
    disc(g, 16.2, 0, 3.6);
    g.fillStyle = '#2f86b8';
    disc(g, 16.2, 0, 3);
    g.fillStyle = '#cdeeff';
    disc(g, 16.6, -0.7, 1.4);
    block(g, -4.6, -3.6, 7.6, 7.2, STEEL_DARK, 1);
  },
  flak: (g) => {
    for (const y of [-3.4, 3.2, -1.3, 1.1]) {
      g.save();
      g.translate(0, y);
      barrel(g, 0, 19, 1.5, 1.3);
      block(g, 17.6, -1, 2, 2, STEEL_DARK, 0.2);
      g.restore();
    }
    g.fillStyle = OUTLINE;
    g.beginPath();
    g.moveTo(3.2, -7.6);
    g.lineTo(7.2, -6.2);
    g.lineTo(7.2, 6.2);
    g.lineTo(3.2, 7.6);
    g.fill();
    g.fillStyle = STEEL_MID;
    g.beginPath();
    g.moveTo(3.8, -6.8);
    g.lineTo(6.6, -5.8);
    g.lineTo(6.6, 5.8);
    g.lineTo(3.8, 6.8);
    g.fill();
    g.fillStyle = rgba(RIM_BRIGHT, 0.8);
    g.fillRect(3.8, -6.7, 2.6, 0.6);
    block(g, -4.6, -3.8, 8, 7.6, STEEL_DARK, 1);
  },
  dome: (g) => {
    barrel(g, 0, 9, 2.6, 2);
    for (const [w, c] of [[3, OUTLINE], [1.8, STEEL_LIT]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.beginPath();
      g.arc(4, 0, 7.6, -1.15, 1.15);
      g.stroke();
    }
    g.strokeStyle = 'rgba(160,226,255,.9)';
    g.lineWidth = 0.6;
    g.beginPath();
    g.arc(4, 0, 7.6, -1.05, 1.05);
    g.stroke();
    g.fillStyle = OUTLINE;
    disc(g, 8.6, 0, 2.1);
    g.fillStyle = '#e8fbff';
    disc(g, 8.6, 0, 1.5);
    block(g, -4.6, -4, 8, 8, STEEL_DARK, 1.6);
  },
  repair: (g) => {
    // A small crane with a claw.
    for (const [w, c] of [[2.6, OUTLINE], [1.5, STEEL_LIT]] as const) {
      g.strokeStyle = c;
      g.lineWidth = w;
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(8, -4.6);
      g.lineTo(15, 0.4);
      g.stroke();
    }
    g.fillStyle = OUTLINE;
    disc(g, 8, -4.6, 1.9);
    g.fillStyle = '#93e0c0';
    disc(g, 8, -4.6, 1);
    for (const s of [-1, 1]) {
      g.strokeStyle = OUTLINE;
      g.lineWidth = 2.1;
      g.beginPath();
      g.arc(17.4, 0.4, 2.8, s * 0.6, s * 2.7, s < 0);
      g.stroke();
      g.strokeStyle = '#8a9ab4';
      g.lineWidth = 1.1;
      g.stroke();
    }
    block(g, -5.4, -4.6, 9.6, 9.2, STEEL_DARK, 1);
    g.fillStyle = '#93e0c0';
    g.fillRect(-1.4, -2.9, 1.7, 5.8);
    g.fillRect(-3.5, -0.85, 5.9, 1.7);
  },
};

const LA = Math.atan2(-0.91, 0.42);

function core(g: Ctx, seat: number): void {
  const c = TEAM[seat]!;
  const line2 = TEAM_LINE[seat]!;
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 9);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.34, mix(line2, '#ffffff', 0.7));
  gr.addColorStop(0.72, line2);
  gr.addColorStop(1, mix(c, '#081022', 0.45));
  g.fillStyle = gr;
  disc(g, 0, 0, 9);
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = i * 1.0472 - 0.5236;
    if (i) g.lineTo(Math.cos(a) * 4.2, Math.sin(a) * 4.2);
    else g.moveTo(Math.cos(a) * 4.2, Math.sin(a) * 4.2);
  }
  g.fill();
  g.strokeStyle = rgba(c, 0.6);
  g.lineWidth = 0.4;
  for (let i = 0; i < 3; i++) {
    const a = i * 1.0472 - 0.5236;
    line(g, Math.cos(a) * 4.2, Math.sin(a) * 4.2, -Math.cos(a) * 4.2, -Math.sin(a) * 4.2);
  }
  g.strokeStyle = 'rgba(255,255,255,.7)';
  g.lineWidth = 0.6;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, 0, 7, -2.5, -1.5);
  g.stroke();
}

function picture(g: Ctx, id: number): void {
  if (id < P_LIGHT) {
    PART_ART[PARTS[id]!.id](g);
    return;
  }
  if (id < P_MOUNT) {
    wheelLight(g, id - P_LIGHT, WHEEL_SIZE[id - P_LIGHT]!);
    return;
  }
  if (id >= P_GYRO && id < P_JOINT_TEAM) {
    DEVICE_ART[id - P_GYRO]!(g);
    return;
  }
  if (id >= P_CORE) {
    core(g, id - P_CORE);
    return;
  }
  if (id >= P_JOINT_TEAM || id === P_JOINT) {
    const seat = id - P_JOINT_TEAM;
    const team = id !== P_JOINT;
    g.fillStyle = OUTLINE;
    disc(g, 0, 0, 2.9);
    g.fillStyle = '#1a2339';
    disc(g, 0, 0, 2.35);
    g.strokeStyle = '#3d4e70';
    g.lineWidth = 0.45;
    ring(g, 0, 0, 1.8);
    g.strokeStyle = rgba(RIM_BRIGHT, team ? 0.95 : 0.5);
    g.lineWidth = 0.5;
    g.beginPath();
    g.arc(0, 0, 2.15, LA - 1.25, LA + 1.25);
    g.stroke();
    if (team) {
      g.fillStyle = TEAM_LINE[seat]!;
      disc(g, 0, 0, 1.15);
      g.fillStyle = TEAM_PALE[seat]!;
      disc(g, 0, 0, 0.55);
    } else {
      g.fillStyle = '#46546f';
      disc(g, 0, 0, 0.7);
    }
    return;
  }
  switch (id) {
    case P_MOUNT:
      g.fillStyle = OUTLINE;
      disc(g, 0, 0, 5);
      g.fillStyle = '#161e33';
      disc(g, 0, 0, 4.4);
      g.strokeStyle = '#46577c';
      g.lineWidth = 0.75;
      ring(g, 0, 0, 3.1);
      g.strokeStyle = rgba(RIM_BRIGHT, 0.9);
      g.lineWidth = 0.6;
      g.beginPath();
      g.arc(0, 0, 4.1, LA - 1.2, LA + 1.2);
      g.stroke();
      break;
    case P_FOOT:
      block(g, -4.6, -0.6, 9.2, 3, STEEL_DARK, 0.6);
      g.fillStyle = STEEL_MID;
      g.fillRect(-2.4, -2.4, 4.8, 2);
      break;
    case P_LANTERN:
      g.strokeStyle = DARK_METAL;
      g.lineWidth = 0.55;
      line(g, 0, -1, 0, 4);
      g.fillStyle = '#0d1322';
      g.beginPath();
      g.moveTo(-2.4, 5);
      g.lineTo(0, 3);
      g.lineTo(2.4, 5);
      g.fill();
      g.fillRect(-1.9, 5, 3.8, 5.2);
      g.fillStyle = LANTERN_CORE;
      g.fillRect(-1.3, 5.6, 2.6, 4);
      g.fillStyle = '#0d1322';
      g.fillRect(-0.18, 5.6, 0.36, 4);
      g.fillRect(-2.2, 10, 4.4, 0.7);
      break;
    case P_CRACK:
    case P_CRACK + 1: {
      // Across the beam, x along it; as high as a beam of 4 units.
      const pale = id === P_CRACK ? '#f0d8a8' : '#cfe0ea';
      const path = (): void => {
        g.beginPath();
        g.moveTo(-0.9, -2.3);
        g.lineTo(0.8, -0.9);
        g.lineTo(-0.5, 0.2);
        g.lineTo(0.7, 1.4);
      };
      g.lineJoin = 'miter';
      g.save();
      g.translate(0.5, 0);
      g.strokeStyle = pale;
      g.lineWidth = 0.75;
      path();
      g.stroke();
      g.restore();
      g.strokeStyle = '#04050b';
      g.lineWidth = 0.75;
      path();
      g.stroke();
      g.fillStyle = '#04050b';
      g.beginPath();
      g.moveTo(-2, -2.5);
      g.lineTo(0.7, -2.5);
      g.lineTo(-0.6, -1.1);
      g.fill();
      break;
    }
    case P_SPLIT:
    case P_SPLIT + 1: {
      // A break held by its last fibres.
      const pale = id === P_SPLIT ? '#f0d8a8' : '#cfe0ea';
      g.fillStyle = '#04050b';
      g.fillRect(-1, -2.4, 2, 4.8);
      g.fillStyle = pale;
      for (let i = 0; i < 8; i++) {
        const y = -2.1 + (4.2 * (i + 0.5)) / 8;
        const d = i % 2 ? 1 : -1;
        g.beginPath();
        g.moveTo(-1.9 * d, y - 0.3);
        g.lineTo((0.9 + hash01(i, 7) * 2.6) * d, y + (hash01(i, 8) - 0.5) * 0.9);
        g.lineTo(-1.9 * d, y + 0.3);
        g.fill();
      }
      break;
    }
    case P_STRAP:
      block(g, -0.6, -2.2, 1.2, 4.4, '#222b40', 0.1, 0.7);
      break;
    case P_CORE_OUT: {
      // The shell around the Core's light.
      g.strokeStyle = OUTLINE;
      g.lineWidth = 4.6;
      ring(g, 0, 0, 11);
      g.strokeStyle = '#212c48';
      g.lineWidth = 3.4;
      ring(g, 0, 0, 11);
      g.strokeStyle = '#5f7399';
      g.lineWidth = 0.7;
      ring(g, 0, 0, 12.3);
      ring(g, 0, 0, 9.7);
      g.fillStyle = '#a5bad8';
      for (let i = 0; i < 8; i++) disc(g, Math.cos(i * 0.785 + 0.39) * 11, Math.sin(i * 0.785 + 0.39) * 11, 0.62);
      break;
    }
    case P_CRACKED:
    case P_CRACKED + 1: {
      const n = id === P_CRACKED ? 3 : 7;
      g.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        let a = i * 2.3 + 0.6;
        let x = Math.cos(a) * 12;
        let y = Math.sin(a) * 12;
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          a += (hash01(i, 30 + k) - 0.5) * 1.5;
          x -= Math.cos(a) * 2.6;
          y -= Math.sin(a) * 2.6;
          g.lineTo(x, y);
        }
        g.strokeStyle = 'rgba(3,4,10,.9)';
        g.lineWidth = 1.1;
        g.stroke();
      }
      break;
    }
    case P_SEAL:
      // The factory seal: six clamps and a second ring.
      g.strokeStyle = OUTLINE;
      g.lineWidth = 2.4;
      ring(g, 0, 0, 14.4);
      g.strokeStyle = '#8fa3bd';
      g.lineWidth = 1.3;
      ring(g, 0, 0, 14.4);
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate(i * 1.0472);
        block(g, 11.2, -2.1, 5, 4.2, '#7487a3', 0.6, 0.8);
        g.fillStyle = '#e8743a';
        g.fillRect(13, -0.8, 1.6, 1.6);
        g.restore();
      }
      break;
    default:
  }
}
