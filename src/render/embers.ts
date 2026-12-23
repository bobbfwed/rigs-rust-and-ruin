// Fresh holes glow along their rim and cool down over some seconds. Each hole gets one small bitmap from
// a fixed set: its left half holds a dull red soak that lasts, its right half a bright broken edge that
// fades first.

import { CELL } from '../sim/types';
import type { Ground } from './ground';
import { G_EMBER, G_FIRE } from './sprites';
import type { Lights } from './lights';
import type { Sprites } from './sprites';
import { context, hash01, makeCanvas } from './util';
import type { Ctx } from './util';

const SLOTS = 14;
const PX = 256;
const BRIGHT = 4.5;
const DULL = 11;

interface Scar {
  canvas: HTMLCanvasElement;
  g: Ctx;
  on: boolean;
  age: number;
  /** World rectangle, and pixels per unit. */
  x: number; y: number; w: number; h: number; s: number;
  /** Middle of the hole and its size, for its light. */
  cx: number; cy: number; r: number;
}

export class Embers {
  private readonly scars: Scar[] = [];
  private readonly cut: HTMLCanvasElement;
  private readonly cg: Ctx;
  private readonly mask: HTMLCanvasElement;
  private readonly mg: Ctx;
  // Cells of the hole being made.
  private readonly gx = new Int32Array(24000);
  private readonly gy = new Int32Array(24000);
  private n = 0;

  constructor() {
    this.cut = makeCanvas(PX, PX);
    this.cg = context(this.cut, { willReadFrequently: true });
    this.mask = makeCanvas(PX, PX);
    this.mg = context(this.mask);
  }

  begin(): void {
    this.n = 0;
  }
  /** One cell that has just been blown away. */
  readonly gone = (cx: number, cy: number): void => {
    if (this.n < this.gx.length) {
      this.gx[this.n] = cx;
      this.gy[this.n] = cy;
      this.n++;
    }
  };

  /** All cells of the hole are in: makes its glow. `heat` 0 to 1. */
  end(ground: Ground, heat: number): void {
    if (this.n < 6) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < this.n; i++) {
      const x = this.gx[i]!;
      const y = this.gy[i]!;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      sx += x;
      sy += y;
    }
    // A margin of cells for the soak into the ground around.
    x0 -= 6; y0 -= 6; x1 += 7; y1 += 7;
    const w = (x1 - x0) * CELL;
    const h = (y1 - y0) * CELL;
    // What this hole has taken away no longer glows.
    for (const o of this.scars) {
      if (o.on && o.x < x0 * CELL + w && o.x + o.w > x0 * CELL && o.y < y0 * CELL + h && o.y + o.h > y0 * CELL) this.trim(o, ground);
    }
    const c = this.slot();
    const s = Math.min(2, PX / Math.max(w, h));
    c.on = true;
    c.age = (1 - heat) * BRIGHT;
    c.x = x0 * CELL; c.y = y0 * CELL; c.w = w; c.h = h; c.s = s;
    c.cx = (sx / this.n + 0.5) * CELL;
    c.cy = (sy / this.n + 0.5) * CELL;
    c.r = Math.sqrt((this.n * CELL * CELL) / Math.PI);

    // Where the hole is, a few cells wider: only edges in there glow.
    const cw = Math.min(PX, x1 - x0);
    const ch = Math.min(PX, y1 - y0);
    const img = this.cg.createImageData(cw, ch);
    const d = img.data;
    for (let i = 0; i < this.n; i++) {
      const x = this.gx[i]! - x0;
      const y = this.gy[i]! - y0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < cw && yy < ch) d[(yy * cw + xx) * 4 + 3] = 255;
        }
      }
    }
    this.cg.clearRect(0, 0, PX, PX);
    this.cg.putImageData(img, 0, 0);

    const g = c.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, 2 * PX, PX);
    const q = hash01(Math.round(c.cx), Math.round(c.cy));
    const r = Math.max(8, c.r);
    const wide = Math.min(1.25, 0.55 + r / 45);
    g.lineJoin = 'round';
    for (let half = 0; half < 2; half++) {
      g.save();
      g.beginPath();
      g.rect(half * PX, 0, PX, PX);
      g.clip();
      g.setTransform(s, 0, 0, s, half * PX - c.x * s, -c.y * s);
      g.beginPath();
      if (ground.outline(g, c.x - 8, c.y - 8, c.x + w + 8, c.y + h + 8)) {
        if (half === 0) {
          g.strokeStyle = 'rgba(120,24,12,.55)';
          g.lineWidth = 17 * wide;
          g.stroke();
          g.strokeStyle = 'rgba(196,52,20,.6)';
          g.lineWidth = 7 * wide;
          g.stroke();
        } else {
          g.lineCap = 'round';
          g.setLineDash([r * (0.5 + q * 0.5), r * (0.12 + q * 0.25), r * 0.3, r * (0.18 + q * 0.2)]);
          g.lineDashOffset = q * r * 3;
          g.strokeStyle = 'rgba(240,92,32,.95)';
          g.lineWidth = 5.2 * wide;
          g.stroke();
          g.setLineDash([r * (0.3 + q * 0.4), r * (0.2 + q * 0.25), r * 0.18, r * 0.35]);
          g.strokeStyle = 'rgba(255,214,140,1)';
          g.lineWidth = 2.3 * wide;
          g.stroke();
          g.setLineDash([]);
        }
      }
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(this.cut, 0, 0, cw, ch, c.x, c.y, w, h);
      g.restore();
    }
    this.trim(c, ground);
  }

  private slot(): Scar {
    let best: Scar | undefined;
    for (const c of this.scars) if (!c.on) return c;
    if (this.scars.length < SLOTS) {
      const canvas = makeCanvas(2 * PX, PX);
      best = { canvas, g: context(canvas), on: false, age: 0, x: 0, y: 0, w: 0, h: 0, s: 1, cx: 0, cy: 0, r: 0 };
      this.scars.push(best);
      return best;
    }
    for (const c of this.scars) if (!best || c.age > best.age) best = c;
    return best!;
  }

  /** Keeps only what still lies on ground. */
  private trim(c: Scar, ground: Ground): void {
    const m = this.mg;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.clearRect(0, 0, PX, PX);
    m.setTransform(c.s, 0, 0, c.s, -c.x * c.s, -c.y * c.s);
    m.fillStyle = '#fff';
    if (ground.outline(m, c.x - 8, c.y - 8, c.x + c.w + 8, c.y + c.h + 8)) m.fill();
    const g = c.g;
    for (let half = 0; half < 2; half++) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.beginPath();
      g.rect(half * PX, 0, PX, PX);
      g.clip();
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(this.mask, half * PX, 0);
      g.restore();
    }
  }

  advance(dt: number): void {
    for (const c of this.scars) {
      if (!c.on) continue;
      c.age += dt;
      if (c.age >= DULL) c.on = false;
    }
  }

  /** Fresh holes also give light. */
  addLights(lights: Lights): void {
    for (const c of this.scars) {
      if (!c.on || c.age > BRIGHT) continue;
      const f = 1 - c.age / BRIGHT;
      lights.add(c.cx, c.cy, 30 + c.r * 1.7, 0.75 * f * f, G_FIRE);
    }
  }

  /** `g` is in world units. */
  draw(g: Ctx, sprites: Sprites): void {
    g.globalCompositeOperation = 'lighter';
    for (const c of this.scars) {
      if (!c.on) continue;
      const f = 1 - c.age / DULL;
      const b = Math.max(0, 1 - c.age / BRIGHT);
      const sw = c.w * c.s;
      const sh = c.h * c.s;
      g.globalAlpha = 0.95 * Math.pow(f, 1.5);
      g.drawImage(c.canvas, 0, 0, sw, sh, c.x, c.y, c.w, c.h);
      if (b > 0) {
        g.globalAlpha = Math.pow(b, 0.8);
        g.drawImage(c.canvas, PX, 0, sw, sh, c.x, c.y, c.w, c.h);
        g.globalAlpha = 0.34 * b * b;
        sprites.draw(g, G_EMBER, c.cx, c.cy, c.r * 1.5 + 8, c.r * 1.5 + 8);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  clear(): void {
    for (const c of this.scars) c.on = false;
  }
}
