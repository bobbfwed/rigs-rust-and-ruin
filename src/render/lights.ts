// Light of fires, flashes and lamps on the ground, on the back wall of caves and on the rigs.
//
// The lit edge comes from a trick that needs no extra bitmaps: the ground minus the ground scaled up a
// little around the light. What is left is a band along exactly those edges that face the light,
// whatever their direction. It is worked out at low resolution for a few lights per frame.

import type { Ground } from './ground';
import { G_SEAT } from './sprites';
import type { Sprites } from './sprites';
import type { Ctx } from './util';
import { context, makeCanvas } from './util';

const MAX = 48;
const COLS = 4;

export class Lights {
  n = 0;
  readonly x = new Float32Array(MAX);
  readonly y = new Float32Array(MAX);
  readonly r = new Float32Array(MAX);
  /** Strength, 0 to about 1.5, and the glow colour (a sprite number). */
  readonly a = new Float32Array(MAX);
  readonly c = new Uint8Array(MAX);
  /** After `choose`: the lights that are drawn this frame, strongest first. */
  readonly pick = new Uint8Array(MAX);
  picked = 0;

  private readonly sprites: Sprites;
  private canvas: HTMLCanvasElement;
  private g: Ctx;
  private px = 0;

  constructor(sprites: Sprites) {
    this.sprites = sprites;
    this.canvas = makeCanvas(1, 1);
    this.g = context(this.canvas);
  }

  clear(): void {
    this.n = 0;
    this.picked = 0;
  }

  add(x: number, y: number, r: number, a: number, color: number): void {
    if (this.n >= MAX || a <= 0.02) return;
    const i = this.n++;
    this.x[i] = x;
    this.y[i] = y;
    this.r[i] = r;
    this.a[i] = a;
    this.c[i] = color;
  }

  /** Picks the `max` strongest lights in view. */
  choose(max: number, x0: number, y0: number, x1: number, y1: number): void {
    this.picked = 0;
    const { x, y, r, a, pick } = this;
    for (let i = 0; i < this.n; i++) {
      if (x[i]! + r[i]! < x0 || x[i]! - r[i]! > x1 || y[i]! + r[i]! < y0 || y[i]! - r[i]! > y1) continue;
      const v = a[i]! * r[i]!;
      let at = this.picked;
      while (at > 0 && a[pick[at - 1]!]! * r[pick[at - 1]!]! < v) at--;
      if (at >= max) continue;
      for (let k = Math.min(this.picked, max - 1); k > at; k--) pick[k] = pick[k - 1]!;
      pick[at] = i;
      if (this.picked < max) this.picked++;
    }
  }

  /** Adds the chosen lights to the ground. `left, top, k`: the picture's corner and device pixels per unit. */
  drawOnGround(g: Ctx, ground: Ground, level: number, left: number, top: number, k: number, px: number): void {
    if (this.picked === 0) return;
    const rows = Math.ceil((this.picked * 2) / COLS);
    if (this.px !== px || this.canvas.height < rows * px) {
      this.px = px;
      this.canvas.width = COLS * px;
      this.canvas.height = Math.max(rows, 2) * px;
    }
    const b = this.g;
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.globalCompositeOperation = 'source-over';
    b.globalAlpha = 1;
    b.clearRect(0, 0, this.canvas.width, this.canvas.height);
    let lit = 0;
    for (let n = 0; n < this.picked; n++) {
      const i = this.pick[n]!;
      const x = this.x[i]!;
      const y = this.y[i]!;
      const r = this.r[i]!;
      const q = px / (2 * r);
      const cell = n * 2;
      const ax = (cell % COLS) * px;
      const ay = Math.floor(cell / COLS) * px;
      b.save();
      b.beginPath();
      b.rect(ax, ay, px, px);
      b.clip();
      b.globalCompositeOperation = 'source-over';
      ground.drawGround(b, level, x - r, y - r, x + r, y + r, x - r, y - r, q, ax, ay);
      b.globalCompositeOperation = 'destination-out';
      // Scaled around the light: a soft wide band and a narrow bright one.
      b.globalAlpha = 0.62;
      this.scaled(b, ground, level, x, y, r, q, ax, ay, 1.035);
      b.globalAlpha = 0.86;
      this.scaled(b, ground, level, x, y, r, q, ax, ay, 1.13);
      b.globalAlpha = 1;
      b.globalCompositeOperation = 'source-in';
      this.sprites.draw(b, this.c[i]!, ax + px / 2, ay + px / 2, px / 2, px / 2);
      b.restore();
      // The wall behind is lit flat, in its own field.
      const bx = ax + px;
      b.save();
      b.beginPath();
      b.rect(bx, ay, px, px);
      b.clip();
      b.globalCompositeOperation = 'source-over';
      if (ground.drawWalls(b, x - r, y - r, x + r, y + r, x - r, y - r, q, bx, ay)) {
        b.globalCompositeOperation = 'destination-out';
        ground.drawGround(b, level, x - r, y - r, x + r, y + r, x - r, y - r, q, bx, ay);
        b.globalCompositeOperation = 'source-in';
        this.sprites.draw(b, this.c[i]!, bx + px / 2, ay + px / 2, px / 2, px / 2);
        lit |= 1 << n;
      }
      b.restore();
    }
    g.globalCompositeOperation = 'lighter';
    for (let n = 0; n < this.picked; n++) {
      const i = this.pick[n]!;
      const r = this.r[i]!;
      const cell = n * 2;
      const ax = (cell % COLS) * px;
      const ay = Math.floor(cell / COLS) * px;
      const dx = (this.x[i]! - r - left) * k;
      const dy = (this.y[i]! - r - top) * k;
      const d = 2 * r * k;
      const a = this.a[i]!;
      // Twice where it is stronger than 1: a canvas cannot add more than all of a picture at once.
      g.globalAlpha = Math.min(1, a);
      g.drawImage(this.canvas, ax, ay, px, px, dx, dy, d, d);
      if (a > 1) {
        g.globalAlpha = Math.min(1, a - 1);
        g.drawImage(this.canvas, ax, ay, px, px, dx, dy, d, d);
      }
      if (lit & (1 << n)) {
        g.globalAlpha = Math.min(1, a * 0.5);
        g.drawImage(this.canvas, ax + px, ay, px, px, dx, dy, d, d);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  private scaled(b: Ctx, ground: Ground, level: number, x: number, y: number, r: number, q: number, ax: number, ay: number, by: number): void {
    const rr = r / by;
    ground.drawGround(b, level, x - rr, y - rr, x + rr, y + rr, x - rr, y - rr, q * by, ax, ay);
  }

  /**
   * How strongly the chosen lights reach a point, for the lit edges of beams. Leaves the direction to the
   * strongest in dirX, dirY.
   */
  at(x: number, y: number): number {
    let best = 0;
    for (let n = 0; n < this.picked; n++) {
      const i = this.pick[n]!;
      if (this.c[i]! >= G_SEAT) continue;
      const dx = this.x[i]! - x;
      const dy = this.y[i]! - y;
      const r = this.r[i]!;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      const v = (1 - Math.sqrt(d2) / r) * this.a[i]!;
      if (v > best) {
        best = v;
        this.dirX = dx;
        this.dirY = dy;
        this.color = this.c[i]!;
      }
    }
    return best;
  }
  dirX = 0;
  dirY = 0;
  color = 0;
}
