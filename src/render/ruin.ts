// What closes in on the players: walls of storm, ground that breaks away, rising water; and the marker of
// the next safe area. Everything comes from the `Ruin` of src/sim/types.ts, which the caller hands over
// with the borders as they are at this moment.

import type { Ruin } from '../sim/types';
import type { Ground } from './ground';
import { FONT, RIM } from './palette';
import type { Frame } from './rigs';
import { CLODS, G_HOT, G_RUST, S_CLOD, S_DUST } from './sprites';
import type { Sprites } from './sprites';
import { Rand, clamp, context, fbm, hash01, makeCanvas, rgba, roundRect } from './util';
import type { Ctx } from './util';

/** Size of a storm strip in units: it repeats downward. */
const STRIP_W = 330;
const STRIP_H = 1152;
/** Where the wall's front stands in the strip; what lies behind it goes on as plain dark. */
const FRONT = 200;
const PX = 0.75;

const BOLT_POINTS = 12;

/** How solid the storm looks to somebody inside it: they must still see their rig and the ground that leads out. */
const INSIDE = 0.34;

/** How much of the view the wall covers: 0 up to about a tenth, 1 from a third on. That is where one's own rig may stand in it. */
function inside(f: Frame, side: number, at: number): number {
  const share = (side === 0 ? at - f.left : f.right - at) / (f.right - f.left);
  return clamp((share - 0.12) / 0.2, 0, 1);
}

export class RuinPainter {
  private layers: HTMLCanvasElement[] = [];
  private water: HTMLCanvasElement | null = null;
  private lost: HTMLCanvasElement | null = null;
  private readonly rand = new Rand(91);
  private clock = 0;
  // One lightning per side: its age (below 0: waiting), its place and its shape.
  private readonly boltAge = new Float32Array([-0.8, -2.4]);
  private readonly boltY = new Float32Array(2);
  private readonly bolt = new Float32Array(2 * BOLT_POINTS * 2);
  private readonly branch = new Float32Array(2 * 5 * 2);

  advance(dt: number): void {
    this.clock += dt;
    for (let s = 0; s < 2; s++) {
      const was = this.boltAge[s]!;
      this.boltAge[s] = was + dt;
      if (was < 0 && this.boltAge[s]! >= 0) {
        this.boltY[s] = this.rand.next();
        let x = 0;
        let y = 0;
        for (let i = 0; i < BOLT_POINTS; i++) {
          const o = (s * BOLT_POINTS + i) * 2;
          this.bolt[o] = x;
          this.bolt[o + 1] = y;
          x += (this.rand.next() - 0.5) * 34 - 4;
          y += 16 + this.rand.next() * 18;
        }
        const from = (s * BOLT_POINTS + 3 + Math.floor(this.rand.next() * 3)) * 2;
        x = this.bolt[from]!;
        y = this.bolt[from + 1]!;
        for (let i = 0; i < 5; i++) {
          this.branch[(s * 5 + i) * 2] = x;
          this.branch[(s * 5 + i) * 2 + 1] = y;
          x += 6 + this.rand.next() * 13;
          y += 9 + this.rand.next() * 15;
        }
      }
      if (this.boltAge[s]! > 0.55) this.boltAge[s] = -0.7 - this.rand.next() * 3;
    }
  }

  draw(g: Ctx, f: Frame, ruin: Ruin, ground: Ground | null, sprites: Sprites): void {
    if (ruin.kind === 'storm') {
      this.storm(g, f, 0, ruin.left, sprites);
      this.storm(g, f, 1, ruin.right, sprites);
    } else if (ruin.kind === 'crumble') {
      this.crumble(g, f, 0, ruin.left, ground, sprites);
      this.crumble(g, f, 1, ruin.right, ground, sprites);
    } else if (ruin.kind === 'flood') this.flood(g, f, ruin.floor);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  // --- storm --------------------------------------------------------------------------------------

  private makeLayers(): void {
    const glow = (color: string): HTMLCanvasElement => {
      const c = makeCanvas(64, 64);
      const q = context(c);
      const gr = q.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, rgba(color, 1));
      gr.addColorStop(0.4, rgba(color, 0.4));
      gr.addColorStop(1, rgba(color, 0));
      q.fillStyle = gr;
      q.fillRect(0, 0, 64, 64);
      return c;
    };
    const make = (off: number, amp: number, rMin: number, rMax: number, front: string, back: string, rim: number, seed: number): void => {
      const r = new Rand(seed);
      const c = makeCanvas(STRIP_W * PX, STRIP_H * PX);
      const q = context(c);
      const m = makeCanvas(STRIP_W * PX, STRIP_H * PX);
      const mq = context(m);
      q.scale(PX, PX);
      const base = FRONT + off;
      q.fillStyle = '#fff';
      q.fillRect(0, 0, base - amp * 0.3, STRIP_H);
      for (let y = 0; y < STRIP_H;) {
        const rad = (rMin + r.next() * r.next() * (rMax - rMin)) * (r.next() < 0.16 ? 1.6 : 1);
        const u = (y / STRIP_H) * Math.PI * 2;
        const wave = Math.sin(u + seed) * 0.5 + Math.sin(3 * u + seed * 2) * 0.35 + (fbm(y * 0.02, 2, seed) - 0.5) * 0.6;
        const x = base + wave * amp - rad * 0.45;
        for (const o of [-STRIP_H, 0, STRIP_H]) {
          q.beginPath();
          q.arc(x, y + o, rad, 0, 6.2832);
          q.fill();
        }
        y += rad * (0.5 + r.next() * 0.5);
      }
      mq.drawImage(c, 0, 0);
      q.globalCompositeOperation = 'source-in';
      const gr = q.createLinearGradient(base + amp, 0, base - 160, 0);
      gr.addColorStop(0, front);
      gr.addColorStop(1, back);
      q.fillStyle = gr;
      q.fillRect(0, 0, STRIP_W, STRIP_H);
      q.globalCompositeOperation = 'source-atop';
      const dark = glow('#06040c');
      const pale = glow(front);
      for (let y = 0; y < STRIP_H; y += 16 + r.next() * 20) {
        const x = base + (r.next() - 0.75) * amp * 3;
        const rad = 26 + r.next() * 50;
        const b = r.next() < 0.5 ? dark : pale;
        q.globalAlpha = 0.42;
        for (const o of [-STRIP_H, 0, STRIP_H]) q.drawImage(b, x - rad, y + o - rad, 2 * rad, 2 * rad);
      }
      q.globalAlpha = 1;
      // A rim on the edge that faces the open and the moon.
      mq.globalCompositeOperation = 'destination-out';
      // The strip repeats, so its neighbours take part, or a line would show at the joint.
      for (const o of [-1, 0, 1]) mq.drawImage(c, -0.9, 2 + o * STRIP_H * PX);
      mq.globalCompositeOperation = 'source-in';
      mq.fillStyle = '#d9b6b0';
      mq.fillRect(0, 0, m.width, m.height);
      q.setTransform(1, 0, 0, 1, 0, 0);
      q.globalAlpha = rim;
      q.drawImage(m, 0, 0);
      this.layers.push(c);
    };
    make(66, 26, 12, 36, '#6b4650', '#2a1a27', 0.35, 1);
    make(28, 28, 18, 54, '#46303d', '#1b1020', 0.6, 5);
    make(-12, 26, 22, 62, '#2c1a28', '#0c070f', 0.42, 9);
  }

  private storm(g: Ctx, f: Frame, side: number, at: number, sprites: Sprites): void {
    const { K, left, top, right, bottom, ratio } = f;
    const k = K / ratio;
    // In the wide view the billows are drawn larger, or the wall would look like fine foam.
    const size = clamp(0.62 / k, 0.8, 1.9);
    const dir = side === 0 ? 1 : -1;
    const reach = (STRIP_W - FRONT) * size;
    if (side === 0 ? at + reach < left : at - reach > right) return;
    if (this.layers.length === 0) this.makeLayers();
    // From here on x runs into the map from the wall's front, whichever side it is on.
    g.setTransform(K * dir, 0, 0, K, (at - left) * K, -top * K);
    const back = side === 0 ? at - left : right - at;
    const solid = 1 - (1 - INSIDE) * inside(f, side, at);
    // Whole pixels, so that no line shows where one strip ends and the next begins.
    const h = Math.round(STRIP_H * size * K) / K;
    for (let n = 0; n < 3; n++) {
      if (n === 2) {
        this.lightning(g, side, size, top, bottom, k, sprites);
        g.globalCompositeOperation = 'source-over';
      }
      g.globalAlpha = n === 0 ? 0.42 * solid : solid;
      // Where the strip begins, on a whole pixel of the screen: the plain dark behind it must meet it exactly.
      const sway = Math.sin(this.clock * (0.5 + n * 0.17) + n * 2) * 5 * size;
      const start = (Math.round((at - left) * K * dir + (-FRONT * size + sway) * K) - (at - left) * K * dir) / K;
      if (back > -start) {
        g.fillStyle = n === 0 ? '#2a1a27' : n === 1 ? '#1b1020' : '#0c070f';
        g.fillRect(-back - 10, top - 10, back + 10 + start, bottom - top + 20);
      }
      const scroll = this.clock * (n === 0 ? 34 : n === 1 ? -20 : 11);
      let y = top + Math.round((Math.floor((top - scroll) / h) * h + scroll - top) * K) / K;
      for (; y < bottom; y += h) g.drawImage(this.layers[n]!, start, y, STRIP_W * size, h);
    }
    // Dust torn off the front.
    g.globalAlpha = 0.16;
    g.strokeStyle = '#d39a8c';
    g.lineWidth = Math.max(0.8, 1 / k);
    g.beginPath();
    for (let i = 0; i < 26; i++) {
      const u = (this.clock * (0.16 + hash01(i, 1) * 0.2) + hash01(i, 2)) % 1;
      const y = top + hash01(i, 3 + Math.floor(this.clock * 0.16 + hash01(i, 2))) * (bottom - top);
      const x = (-30 + u * 210) * size;
      g.moveTo(x, y);
      g.lineTo(x + (20 + hash01(i, 4) * 60) * size * (1 - u * 0.6), y + (hash01(i, 5) - 0.5) * 5);
    }
    g.stroke();
    g.globalAlpha = 1;
  }

  private lightning(g: Ctx, side: number, size: number, top: number, bottom: number, k: number, sprites: Sprites): void {
    const h = bottom - top;
    g.globalCompositeOperation = 'lighter';
    // Something always smoulders inside.
    g.globalAlpha = 0.2 + 0.07 * Math.sin(this.clock * 1.3 + side * 2);
    sprites.draw(g, G_RUST, 0, top + h * (side ? 0.62 : 0.4), 90 * size, 260 * size);
    const age = this.boltAge[side]!;
    if (age < 0) return;
    // It strikes twice.
    const v = Math.max(1 - age / 0.2, age > 0.2 ? 0.85 - (age - 0.2) / 0.4 : 0);
    if (v <= 0) return;
    const y0 = top + (0.05 + this.boltY[side]! * 0.6) * h;
    const x0 = 34 * size;
    g.globalAlpha = 0.6 * v;
    sprites.draw(g, G_RUST, x0 - 14, y0 + 110 * size, 120 * size, 230 * size);
    g.globalAlpha = 0.6 * v;
    sprites.draw(g, G_HOT, x0 - 10, y0 + 110 * size, 60 * size, 130 * size);
    g.lineJoin = 'miter';
    g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let i = 0; i < BOLT_POINTS; i++) {
        const o = (side * BOLT_POINTS + i) * 2;
        if (i) g.lineTo(x0 + this.bolt[o]! * size, y0 + this.bolt[o + 1]! * size);
        else g.moveTo(x0 + this.bolt[o]! * size, y0 + this.bolt[o + 1]! * size);
      }
      for (let i = 0; i < 5; i++) {
        const o = (side * 5 + i) * 2;
        if (i) g.lineTo(x0 + this.branch[o]! * size, y0 + this.branch[o + 1]! * size);
        else g.moveTo(x0 + this.branch[o]! * size, y0 + this.branch[o + 1]! * size);
      }
      g.globalAlpha = pass ? Math.min(1, v * 1.2) : v * 0.28;
      g.strokeStyle = pass ? '#fff4ee' : '#ffb4a0';
      g.lineWidth = pass ? Math.max(1.3 * size, 1.4 / k) : Math.max(5 * size, 5 / k);
      g.stroke();
    }
  }

  // --- crumbling edge --------------------------------------------------------------------------------

  private crumble(g: Ctx, f: Frame, side: number, at: number, ground: Ground | null, sprites: Sprites): void {
    const { K, left, top, right, bottom, ratio } = f;
    const k = K / ratio;
    const dir = side === 0 ? 1 : -1;
    if (side === 0 ? at + 60 < left : at - 60 > right) return;
    if (!this.lost) {
      this.lost = makeCanvas(128, 1);
      const q = context(this.lost);
      const gr = q.createLinearGradient(0, 0, 128, 0);
      gr.addColorStop(0, 'rgba(4,4,11,.93)');
      gr.addColorStop(0.55, 'rgba(6,6,15,.62)');
      gr.addColorStop(1, 'rgba(8,8,20,0)');
      q.fillStyle = gr;
      q.fillRect(0, 0, 128, 1);
    }
    g.setTransform(K * dir, 0, 0, K, (at - left) * K, -top * K);
    const back = side === 0 ? at - left : right - at;
    const soft = Math.max(170, 70 / k);
    g.globalAlpha = 1 - 0.45 * inside(f, side, at);
    if (back > soft) {
      g.fillStyle = 'rgba(4,4,11,.93)';
      g.fillRect(-back - 10, top - 10, back + 10 - soft + 0.5, bottom - top + 20);
    }
    g.drawImage(this.lost, -soft, top - 10, soft, bottom - top + 20);
    g.globalAlpha = 1;
    // The crack itself, only where there is ground to crack.
    const step = Math.max(9, 5 / k);
    const from = Math.floor(top / step);
    const to = Math.ceil(bottom / step);
    const edge = (i: number): number => (hash01(i, side + 60) - 0.5) * 2.6 * step * 0.55 + Math.sin(i * 0.37) * step * 0.5;
    for (let pass = 0; pass < 3; pass++) {
      g.beginPath();
      for (let i = from; i < to; i++) {
        const x = edge(i);
        const y = i * step;
        if (ground && !ground.solid(at + dir * x, y + step / 2)) continue;
        g.moveTo(x, y);
        g.lineTo(edge(i + 1), y + step);
        if (pass === 0 && hash01(i, 77) < 0.3) {
          const q = step / 9;
          const run = (9 + hash01(i, 78) * 22) * q;
          const dip = (hash01(i, 79) - 0.35) * 22 * q;
          g.moveTo(x, y);
          g.lineTo(x + run * 0.45, y + dip * 0.8);
          g.lineTo(x + run, y + dip * 0.6 + 3 * q);
        }
      }
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.globalCompositeOperation = pass === 2 ? 'lighter' : 'source-over';
      g.strokeStyle = pass === 0 ? '#03040a' : pass === 1 ? rgba(RIM, 0.5) : 'rgba(255,120,60,.3)';
      g.lineWidth = pass === 0 ? Math.max(2.2, 2 / k) : pass === 1 ? Math.max(0.9, 1 / k) : Math.max(3, 3 / k);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    // Pieces that have broken off, and the dust they leave.
    const h = bottom - top;
    const big = Math.max(1, 0.55 / k);
    for (let i = 0; i < 15; i++) {
      const u = (this.clock * (0.13 + hash01(i, 90) * 0.12) + hash01(i, 91)) % 1;
      const x = -(6 + hash01(i, 92) * 120) * big;
      const y = top + h * (hash01(i, 93) * 0.55 + u * u * 0.8);
      const r = (3 + hash01(i, 94) * 9) * big;
      g.globalAlpha = Math.min(1, u * 5) * (1 - u) * 1.4 > 1 ? 1 : Math.min(1, u * 5) * (1 - u) * 1.4;
      sprites.draw(g, S_CLOD + (i % CLODS), x, y, r, r);
      if (i % 2) {
        g.globalAlpha *= 0.4;
        sprites.draw(g, S_DUST, x, y - r * 2.4, r * 3, r * 4);
      }
    }
    g.globalAlpha = 1;
  }

  // --- flood -----------------------------------------------------------------------------------------

  private flood(g: Ctx, f: Frame, y0: number): void {
    const { K, left, top, right, bottom, ratio } = f;
    if (y0 > bottom + 20) return;
    const k = K / ratio;
    if (!this.water) {
      this.water = makeCanvas(1, 256);
      const q = context(this.water);
      const gr = q.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, 'rgba(30,96,116,.62)');
      gr.addColorStop(0.06, 'rgba(16,62,84,.74)');
      gr.addColorStop(0.35, 'rgba(8,28,46,.9)');
      gr.addColorStop(1, 'rgba(3,7,16,.97)');
      q.fillStyle = gr;
      q.fillRect(0, 0, 1, 256);
    }
    g.setTransform(K, 0, 0, K, -left * K, -top * K);
    const t = this.clock;
    const step = Math.max(7, 7 / k);
    const amp = Math.max(1.8, 1.4 / k);
    const wave = (x: number): number => y0 + amp * (Math.sin(x * 0.021 + t * 1.1) * 0.6 + Math.sin(x * 0.053 - t * 1.7) * 0.4);
    const x0 = Math.floor(left / step) * step;
    g.save();
    g.beginPath();
    g.moveTo(x0, bottom + 10);
    for (let x = x0; x <= right + step; x += step) g.lineTo(x, wave(x));
    g.lineTo(right + step, bottom + 10);
    g.clip();
    const deep = Math.max(420, 200 / k);
    g.drawImage(this.water, left, y0 - amp * 2, right - left, deep);
    if (y0 + deep < bottom) {
      g.fillStyle = 'rgba(3,7,16,.97)';
      g.fillRect(left, y0 - amp * 2 + deep - 0.5, right - left, bottom - y0 - deep + 20);
    }
    g.restore();
    g.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let x = x0; x <= right + step; x += step) {
        if (x === x0) g.moveTo(x, wave(x));
        else g.lineTo(x, wave(x));
      }
      g.strokeStyle = pass ? 'rgba(196,238,236,.8)' : 'rgba(90,180,190,.25)';
      g.lineWidth = pass ? Math.max(0.9, 1.1 / k) : Math.max(5, 5 / k);
      g.stroke();
    }
    // Glints of the moon and of the last ember light.
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      const cell = Math.max(46, 34 / k);
      for (let i = Math.floor(left / cell); i <= right / cell; i++) {
        if ((hash01(i, 40) < 0.34) !== (pass === 1)) continue;
        const blink = Math.sin(t * (0.8 + hash01(i, 41)) + hash01(i, 42) * 6.28);
        if (blink < -0.2) continue;
        const x = (i + hash01(i, 43)) * cell;
        const y = y0 + (3 + hash01(i, 44) * hash01(i, 45) * 60) * Math.max(1, 0.5 / k);
        g.moveTo(x, y);
        g.lineTo(x + cell * (0.12 + 0.3 * hash01(i, 46)) * (0.4 + blink * 0.6), y);
      }
      g.strokeStyle = pass ? 'rgba(255,160,90,.5)' : 'rgba(160,220,226,.36)';
      g.lineWidth = Math.max(0.8, 1.1 / k);
      g.stroke();
    }
  }

  // --- the next safe area ---------------------------------------------------------------------------------

  /** A dashed line with arrows toward where it will be safe. `label` is optional text beside it. */
  /** `clear`, `beside`: CSS pixels at the top and at the left that panels cover; the label stays clear of them, and of the signs at the edge. */
  drawNext(g: Ctx, f: Frame, ruin: Ruin, label: string, clear = 0, beside = 0): void {
    const { K, left, top, right, bottom, ratio } = f;
    const n = ruin.next;
    const side = (x: number, dir: number): void => {
      if (x < left || x > right) return;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      const px = ((x - left) * K) / ratio;
      const h = ((bottom - top) * K) / ratio;
      g.strokeStyle = 'rgba(244,146,98,.62)';
      g.lineWidth = 1.4;
      g.setLineDash(DASH);
      g.lineDashOffset = 0;
      g.beginPath();
      g.moveTo(px, 0);
      g.lineTo(px, h);
      g.stroke();
      g.setLineDash(NO_DASH);
      g.fillStyle = 'rgba(244,146,98,.7)';
      const slide = (this.clock * 5) % 6;
      for (let y = h * 0.2; y < h; y += 130) {
        g.beginPath();
        g.moveTo(px + dir * (2 + slide), y - 5);
        g.lineTo(px + dir * (9 + slide), y);
        g.lineTo(px + dir * (2 + slide), y + 5);
        g.fill();
      }
      if (label) this.label(g, label, dir > 0 ? Math.max(beside + 34, px + 9) : px - 9, Math.max(h * 0.115, clear + 16), dir);
    };
    if (ruin.kind === 'flood') {
      if (n.floor < ruin.floor - 1 && n.floor > top && n.floor < bottom) {
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        const py = ((n.floor - top) * K) / ratio;
        const w = ((right - left) * K) / ratio;
        g.strokeStyle = 'rgba(244,146,98,.62)';
        g.lineWidth = 1.4;
        g.setLineDash(DASH);
        g.beginPath();
        g.moveTo(0, py);
        g.lineTo(w, py);
        g.stroke();
        g.setLineDash(NO_DASH);
        g.fillStyle = 'rgba(244,146,98,.7)';
        for (let x = 80; x < w; x += 170) {
          g.beginPath();
          g.moveTo(x - 5, py - 3);
          g.lineTo(x, py - 10);
          g.lineTo(x + 5, py - 3);
          g.fill();
        }
        if (label) this.label(g, label, beside > 40 ? beside + 80 : w * 0.5, py - 18, 1); // (while building the rig is in the middle; in a battle it is left of it, and the left thumb below)
      }
      return;
    }
    if (n.left > ruin.left + 1) side(n.left, 1);
    if (n.right < ruin.right - 1) side(n.right, -1);
  }

  private label(g: Ctx, text: string, x: number, y: number, dir: number): void {
    g.font = `600 10.5px ${FONT}`;
    const w = g.measureText(text).width + 12;
    const x0 = dir > 0 ? x : x - w;
    g.fillStyle = 'rgba(20,10,14,.74)';
    roundRect(g, x0, y - 9, w, 18, 5);
    g.fill();
    g.strokeStyle = 'rgba(244,146,98,.42)';
    g.lineWidth = 1;
    g.stroke();
    g.fillStyle = '#f2a078';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(text, x0 + 6, y + 0.5);
  }
}

const DASH = [4, 8];
const NO_DASH: number[] = [];
