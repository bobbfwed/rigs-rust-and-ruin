// The sky and the far land: drawn once into a few wide bitmaps, then only laid over each other. They
// shift a little against each other as the camera moves. The horizon glows where the sun went down.

import { G_COOL } from './sprites';
import type { Sprites } from './sprites';
import { Rand, clamp, context, disc, fbm, line, makeCanvas, mix, ring, rgba } from './util';
import type { Ctx } from './util';

interface Layer {
  canvas: HTMLCanvasElement;
  /** Height in CSS pixels, and where the horizon is in it. */
  h: number;
  hy: number;
  /** Share of the picture's width it moves by from one end of the map to the other, and down. */
  px: number;
  py: number;
}

/** Width of the layers, as a share of the picture's. */
const WIDE = 1.36;
/** The sky's colours in deep night, for the same heights as at dusk. */
const DEEP: readonly string[] = ['#02040c', '#040a1c', '#07132c', '#0a1d3a', '#0f2a48', '#143450', '#183c56', '#1c435a', '#20495e', '#254f62'];

export class Sky {
  private w = 0;
  private h = 0;
  private res = 1;
  private back: Layer | null = null;
  private layers: Layer[] = [];
  private clouds: HTMLCanvasElement | null = null;
  private cloudH = 0;
  private vignette: HTMLCanvasElement | null = null;

  private night = 0;

  /**
   * Draws the bitmaps again if the picture's size or the time of night has changed. `night`: 0 is the last
   * ember of sunset, 1 deep night: the glow is gone, the stars are out and the moon gives the light.
   */
  resize(w: number, h: number, ratio: number, night = 0): void {
    const res = Math.min(ratio, 1.5);
    if ((w === this.w && h === this.h && res === this.res && night === this.night) || w < 2) return;
    this.night = night;
    this.w = w;
    this.h = h;
    this.res = res;
    const sc = Math.max(0.5, h / 900);
    const W = Math.ceil(w * WIDE);
    this.back = this.paintBack(W, sc);
    this.layers = [
      this.paintLand(W, sc, 70 * sc, 230 * sc, 0.1, 0.03, far),
      this.paintLand(W, sc, 40 * sc, 320 * sc, 0.17, 0.06, middle),
      this.paintLand(W, sc, 30 * sc, 420 * sc, 0.27, 0.11, near),
    ];
    this.paintClouds(W, sc);
    const v = makeCanvas(256, 144);
    const g = context(v);
    g.scale(1, 144 / 256);
    const gr = g.createRadialGradient(128, 124, 70, 128, 128, 150);
    gr.addColorStop(0, 'rgba(2,3,10,0)');
    gr.addColorStop(1, 'rgba(2,3,10,.34)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    this.vignette = v;
  }

  private sheet(W: number, h: number): [HTMLCanvasElement, Ctx] {
    const c = makeCanvas(W * this.res, h * this.res);
    const g = context(c);
    g.scale(this.res, this.res);
    return [c, g];
  }

  private paintBack(W: number, sc: number): Layer {
    const H = this.h;
    // Room above and below, for screens that put the horizon elsewhere.
    const h = H * 1.55;
    const hy = H * 0.95;
    const [canvas, g] = this.sheet(W, h);
    const ex = W * 0.42;
    let gr = g.createLinearGradient(0, hy - 700 * sc, 0, hy);
    const stops: [number, string][] = [
      [0, '#040714'], [0.22, '#081230'], [0.45, '#0c2349'], [0.64, '#0f4163'], [0.79, '#1a6677'], [0.885, '#3a5a93'], [0.94, '#734c93'],
      [0.972, '#a94a72'], [0.992, '#e56b3c'], [1, '#ffb866'],
    ];
    const n = this.night;
    const dusk = Math.pow(1 - n, 1.4);
    for (let i = 0; i < stops.length; i++) gr.addColorStop(stops[i]![0], mix(stops[i]![1], DEEP[i]!, Math.pow(n, 0.75)));
    g.fillStyle = gr;
    g.fillRect(0, 0, W, hy);
    const r = new Rand(11);
    const stars = Math.round(W * (0.24 + 0.2 * n));
    for (let i = 0; i < stars; i++) {
      const y = hy - 130 * sc - Math.pow(r.next(), 0.7) * (hy - 130 * sc);
      const x = r.next() * W;
      const a = Math.pow(clamp((hy - y) / ((640 - 330 * n) * sc), 0, 1), 1.5) * (0.25 + r.next() * 0.75) * (0.85 + 0.15 * n);
      const q = 0.35 + r.next() * r.next() * 1.1;
      g.fillStyle = `rgba(${Math.floor(205 + r.next() * 50)},${Math.floor(225 + r.next() * 30)},255,${a})`;
      disc(g, x, y, q);
      if (r.next() < 0.035) {
        g.globalAlpha = 0.5;
        g.fillRect(x - 3, y - 0.3, 6, 0.6);
        g.fillRect(x - 0.3, y - 3, 0.6, 6);
        g.globalAlpha = 1;
      }
    }
    const glow = (color: string, x: number, y: number, rx: number, ry: number, a: number): void => {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.translate(x, y);
      g.scale(1, ry / rx);
      const q = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      q.addColorStop(0, rgba(color, a));
      q.addColorStop(0.22, rgba(color, a * 0.55));
      q.addColorStop(0.55, rgba(color, a * 0.16));
      q.addColorStop(1, rgba(color, 0));
      g.fillStyle = q;
      g.fillRect(-rx, -rx, 2 * rx, 2 * rx);
      g.restore();
    };
    glow('#b0406e', ex, hy, 760 * sc, 160 * sc, 0.36 * dusk);
    glow('#ff6a30', ex, hy, 520 * sc, 50 * sc, 0.62 * dusk);
    glow('#ffc27a', ex, hy, 260 * sc, 15 * sc, 0.75 * dusk);
    // Late at night the moon alone lightens the haze over the land.
    if (n > 0.2) glow('#3f7f9c', W * 0.7, hy, 900 * sc, 130 * sc, 0.3 * n);
    // The moon.
    const mx = W * 0.7;
    const my = hy - 355 * sc;
    const mr = 29 * sc;
    glow('#7cc4e0', mx, my, mr * (9 + 5 * n), mr * (9 + 5 * n), 0.22 + 0.12 * n);
    glow('#cfeeff', mx, my, mr * 2.6, mr * 2.6, 0.5);
    g.strokeStyle = 'rgba(170,220,240,.075)';
    g.lineWidth = 1.2;
    ring(g, mx, my, mr * 4.3);
    gr = g.createRadialGradient(mx + mr * 0.3, my - mr * 0.3, 0, mx, my, mr);
    gr.addColorStop(0, '#fbfeff');
    gr.addColorStop(0.7, '#dcecf7');
    gr.addColorStop(1, '#b9d2e6');
    g.fillStyle = gr;
    disc(g, mx, my, mr);
    g.save();
    g.beginPath();
    g.arc(mx, my, mr, 0, 6.2832);
    g.clip();
    g.fillStyle = 'rgba(120,150,185,.30)';
    for (const [x, y, q] of [[-0.3, -0.25, 0.34], [0.22, 0.05, 0.26], [-0.1, 0.38, 0.3], [0.42, -0.42, 0.16], [-0.52, 0.18, 0.15]] as const) {
      disc(g, mx + x * mr, my + y * mr, q * mr);
    }
    g.fillStyle = 'rgba(12,30,62,.34)';
    disc(g, mx - mr * 1.52, my + mr * 0.3, mr * 1.5);
    g.restore();
    // Everything below the horizon is hidden by the land; its colour only matters far down.
    gr = g.createLinearGradient(0, hy, 0, h);
    gr.addColorStop(0, '#1b2046');
    gr.addColorStop(0.12, '#0c1128');
    gr.addColorStop(1, '#04060e');
    g.fillStyle = gr;
    g.fillRect(0, hy, W, h - hy);
    g.globalAlpha = dusk;
    gr = g.createLinearGradient(ex - 800 * sc, 0, ex + 800 * sc, 0);
    gr.addColorStop(0, 'rgba(255,120,60,0)');
    gr.addColorStop(0.3, 'rgba(255,130,64,.75)');
    gr.addColorStop(0.5, 'rgba(255,214,150,1)');
    gr.addColorStop(0.7, 'rgba(255,130,64,.75)');
    gr.addColorStop(1, 'rgba(255,120,60,0)');
    g.fillStyle = gr;
    g.fillRect(0, hy - 1.6 * sc, W, 2.4 * sc);
    g.globalAlpha = 1;
    return { canvas, h, hy, px: 0.05, py: 0.012 };
  }

  private paintLand(W: number, sc: number, above: number, below: number, px: number, py: number, paint: (g: Ctx, W: number, hy: number, h: number, sc: number) => void): Layer {
    const h = above + below;
    const [canvas, g] = this.sheet(W, h);
    paint(g, W, above, h, sc);
    return { canvas, h, hy: above, px, py };
  }

  /** Long thin clouds, on a strip that repeats, so they can drift for ever. */
  private paintClouds(W: number, sc: number): void {
    this.cloudH = 470 * sc;
    const [canvas, g] = this.sheet(W, this.cloudH);
    const r = new Rand(5);
    for (let i = 0; i < 13; i++) {
      const up = (24 + Math.pow(r.next(), 1.4) * 420) * sc;
      const y = this.cloudH - up;
      const w = (170 + r.next() * 520) * sc;
      const at = r.next() * W;
      const h = (2.5 + r.next() * 7) * sc;
      const near = 1 - clamp(up / (170 * sc), 0, 1);
      for (const x of [at - W, at, at + W]) {
        if (x + w < 0 || x - w > W) continue;
        g.fillStyle = `rgba(${Math.floor(8 + near * 30 * (1 - this.night))},${Math.floor(14 + near * 6)},${Math.floor(40 + near * 20)},${0.5 + near * 0.25})`;
        g.beginPath();
        g.ellipse(x, y, w / 2, h, 0, 0, 6.2832);
        g.fill();
        g.beginPath();
        g.ellipse(x + w * 0.18, y - h * 0.7, w * 0.28, h * 0.8, 0, 0, 6.2832);
        g.fill();
        g.lineWidth = 1.1 * sc;
        if (near > 0.05) {
          g.strokeStyle = `rgba(255,160,96,${near * 0.5 * (1 - this.night)})`;
          g.beginPath();
          g.ellipse(x, y, w / 2, h, 0, 0.25, 2.9);
          g.stroke();
        } else {
          g.strokeStyle = 'rgba(150,205,230,.13)';
          g.beginPath();
          g.ellipse(x, y, w / 2, h, 0, 3.5, 5.9);
          g.stroke();
        }
      }
    }
    this.clouds = canvas;
  }

  /**
   * Fills the picture. `u, v`: where the camera is on the map, 0 to 1 each way. `horizon`: height of the
   * horizon as a share of the picture. `g` is in CSS pixels. `drift` moves the clouds, in CSS pixels.
   */
  draw(g: Ctx, u: number, v: number, horizon: number, drift: number, sprites: Sprites, mist: boolean): void {
    const { w: W, h: H } = this;
    if (!this.back) return;
    const du = 0.5 - clamp(u, 0, 1);
    const dv = 0.5 - clamp(v, 0, 1);
    const room = (WIDE - 1) / 2;
    const base = H * horizon;
    const put = (l: Layer): void => {
      const x = Math.max(-2 * room, Math.min(0, -room + du * l.px)) * W;
      const y = base + dv * l.py * H * 2 - l.hy;
      g.drawImage(l.canvas, x, y, W * WIDE, l.h);
    };
    put(this.back);
    const cw = W * WIDE;
    const cx = (((du * 0.08 * W + drift) % cw) + cw) % cw;
    const cy = base + dv * 0.03 * H * 2 - this.cloudH;
    g.drawImage(this.clouds!, cx - cw, cy, cw, this.cloudH);
    if (cx < W) g.drawImage(this.clouds!, cx, cy, cw, this.cloudH);
    for (const l of this.layers) put(l);
    if (mist) {
      g.globalAlpha = 0.16;
      const sway = Math.sin(drift * 0.02) * 0.04;
      sprites.draw(g, G_COOL, W * (0.3 + sway), base + H * 0.075, W * 0.42, H * 0.045);
      sprites.draw(g, G_COOL, W * (0.78 - sway), base + H * 0.12, W * 0.36, H * 0.05);
      g.globalAlpha = 1;
    }
    // Far below the horizon the layers may end: the abyss goes on.
    const last = this.layers[2]!;
    const end = base + dv * last.py * H * 2 - last.hy + last.h - 1;
    if (end < H) {
      g.fillStyle = ABYSS;
      g.fillRect(0, end, W, H - end);
    }
  }

  drawVignette(g: Ctx): void {
    if (this.vignette) g.drawImage(this.vignette, 0, 0, this.w, this.h);
  }
}

/** The depths below the last hills. */
const ABYSS = '#0a1026';

// --- the land ---------------------------------------------------------------------------------

function ridge(g: Ctx, W: number, h: number, sc: number, y0: number, amp: number, fr: number, seed: number, color: string | CanvasGradient, steps: number): void {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(-10, h + 10);
  for (let x = -10; x <= W + 10; x += 4) {
    let v = fbm((x / sc) * fr + 3, 4, seed);
    if (steps) v = (Math.floor(v * steps) / steps) * 0.6 + v * 0.4;
    g.lineTo(x, y0 - (v - 0.32) * amp * sc);
  }
  g.lineTo(W + 10, h + 10);
  g.fill();
}

function mistBand(g: Ctx, W: number, y: number, h: number, a: number): void {
  const gr = g.createLinearGradient(0, y - h, 0, y + h);
  gr.addColorStop(0, 'rgba(120,190,205,0)');
  gr.addColorStop(0.5, `rgba(120,190,205,${a})`);
  gr.addColorStop(1, 'rgba(120,190,205,0)');
  g.fillStyle = gr;
  g.fillRect(0, y - h, W, 2 * h);
}

function far(g: Ctx, W: number, hy: number, h: number, sc: number): void {
  ridge(g, W, h, sc, hy + 3 * sc, 46, 0.0035, 3, 'rgba(48,52,104,.8)', 7);
  mistBand(g, W, hy + 6 * sc, 22 * sc, 0.2);
  ridge(g, W, h, sc, hy + 20 * sc, 62, 0.0052, 9, '#151b3c', 5);
  // Pylons, cranes and wheels of dead mines on the skyline.
  g.strokeStyle = '#0b0f24';
  g.lineCap = 'round';
  const r = new Rand(23);
  let px = -40 * sc;
  let lx = 0;
  let ly = 0;
  let wired = false;
  while (px < W + 60 * sc) {
    const ht = (34 + r.next() * 30) * sc;
    const by = hy + (10 + r.next() * 8) * sc;
    const lean = (r.next() - 0.5) * 0.18;
    const kind = r.next();
    g.save();
    g.translate(px, by);
    g.rotate(lean);
    g.lineWidth = 1.1 * sc;
    if (kind < 0.62) {
      const w = ht * 0.2;
      line(g, -w, 0, -w * 0.25, -ht);
      line(g, w, 0, w * 0.25, -ht);
      g.lineWidth = 0.6 * sc;
      for (let k = 0; k < 5; k++) {
        const y0 = (-ht * k) / 5;
        const y1 = (-ht * (k + 1)) / 5;
        const w0 = w * (1 - (0.75 * k) / 5);
        const w1 = w * (1 - (0.75 * (k + 1)) / 5);
        line(g, -w0, y0, w1, y1);
        line(g, w0, y0, -w1, y1);
      }
      g.lineWidth = sc;
      line(g, -ht * 0.3, -ht * 0.8, ht * 0.3, -ht * 0.8);
      line(g, -ht * 0.22, -ht * 0.93, ht * 0.22, -ht * 0.93);
      g.restore();
      const tx = px + Math.sin(lean) * ht * 0.8;
      const ty = by - Math.cos(lean) * ht * 0.8;
      if (wired && r.next() < 0.8) {
        g.lineWidth = 0.5 * sc;
        g.beginPath();
        g.moveTo(lx, ly);
        g.quadraticCurveTo((lx + tx) / 2, Math.max(ly, ty) + 16 * sc, tx, ty);
        g.stroke();
      }
      lx = tx;
      ly = ty;
      wired = true;
    } else if (kind < 0.8) {
      g.lineWidth = 1.6 * sc;
      line(g, 0, 0, 0, -ht * 0.7);
      g.lineWidth = 1.1 * sc;
      line(g, 0, -ht * 0.7, ht * 0.9, -ht * 0.95);
      line(g, 0, -ht * 0.7, -ht * 0.3, -ht * 0.6);
      g.lineWidth = 0.5 * sc;
      line(g, ht * 0.9, -ht * 0.95, ht * 0.86, -ht * 0.4);
      line(g, 0, -ht * 0.98, ht * 0.9, -ht * 0.95);
      line(g, 0, -ht * 0.98, 0, -ht * 0.7);
      g.restore();
      wired = false;
    } else {
      g.lineWidth = 1.3 * sc;
      g.beginPath();
      g.arc(0, 0, ht * 0.55, 3.3, 6.0);
      g.stroke();
      g.lineWidth = 0.6 * sc;
      for (let k = 0; k < 5; k++) line(g, 0, 0, Math.cos(3.4 + k * 0.6) * ht * 0.55, Math.sin(3.4 + k * 0.6) * ht * 0.55);
      g.restore();
      wired = false;
    }
    px += (70 + r.next() * 150) * sc;
  }
}

function middle(g: Ctx, W: number, hy: number, h: number, sc: number): void {
  mistBand(g, W, hy + 26 * sc, 30 * sc, 0.17);
  const gr = g.createLinearGradient(0, hy + 40 * sc, 0, h);
  gr.addColorStop(0, '#0f1531');
  gr.addColorStop(1, '#0d1430');
  ridge(g, W, h, sc, hy + 62 * sc, 84, 0.0068, 15, gr, 0);
  mistBand(g, W, hy + 84 * sc, 42 * sc, 0.12);
}

function near(g: Ctx, W: number, hy: number, h: number, sc: number): void {
  const gr = g.createLinearGradient(0, hy + 90 * sc, 0, h);
  gr.addColorStop(0, '#0b122b');
  gr.addColorStop(0.5, '#0d1633');
  gr.addColorStop(1, ABYSS);
  ridge(g, W, h, sc, hy + 134 * sc, 96, 0.009, 21, gr, 0);
  // Haze in the depths, so that hanging rock stands out against it.
  mistBand(g, W, hy + 150 * sc, 44 * sc, 0.1);
  mistBand(g, W, hy + 236 * sc, 70 * sc, 0.09);
  mistBand(g, W, hy + 330 * sc, 90 * sc, 0.06);
}
