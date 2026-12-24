// One bitmap with everything soft: glows in every colour, smoke, clods of earth, rings. Drawing many
// pieces of one bitmap in a row is what graphics cards do fastest, so all effects share it.

import { EMBER, FIRE, HOT, LANTERN, SEATS, TEAM_GLOW } from './palette';
import { TAU, context, hash01, makeCanvas, rgba } from './util';
import type { Ctx } from './util';

const CELL_PX = 128;
const COLS = 8;

// Glow colours. Seats follow after the fixed ones.
export const G_WHITE = 0;
export const G_HOT = 1;
export const G_FIRE = 2;
export const G_EMBER = 3;
export const G_COOL = 4;
export const G_LANTERN = 5;
export const G_ELECTRIC = 6;
export const G_RUST = 7;
export const G_SEAT = 8;
const GLOWS = ['#ffffff', '#ffc27a', FIRE, EMBER, '#86c8d6', LANTERN, '#6cc7ff', '#d9603a', ...TEAM_GLOW];

/** Smoke lit by the moon (4 shapes), then the fire inside young smoke, then dust. */
export const S_SMOKE = G_SEAT + SEATS;
export const SMOKES = 4;
export const S_WARM = S_SMOKE + SMOKES;
export const S_DUST = S_WARM + 1;
export const S_RING = S_DUST + 1;
export const S_CLOD = S_RING + 1;
export const CLODS = 5;
export const S_HOTCLOD = S_CLOD + CLODS;
/** Balls of fire that cover what is behind them, and a burst of rays. */
export const S_BALL = S_HOTCLOD + CLODS;
export const BALLS = 3;
export const S_BURST = S_BALL + BALLS;
export const BURSTS = 2;
/** Flames that shoot to the right, their root at the left edge: of a thruster (several shapes), and the thin pale one of a side jet. */
export const S_FLAME = S_BURST + BURSTS;
export const FLAMES = 4;
export const S_JET = S_FLAME + FLAMES;
const COUNT = S_JET + 1;

export class Sprites {
  readonly sheet: HTMLCanvasElement;

  constructor() {
    this.sheet = makeCanvas(COLS * CELL_PX, Math.ceil(COUNT / COLS) * CELL_PX);
    const g = context(this.sheet);
    for (let i = 0; i < COUNT; i++) {
      g.save();
      g.translate((i % COLS) * CELL_PX + CELL_PX / 2, Math.floor(i / COLS) * CELL_PX + CELL_PX / 2);
      // Nothing of one picture may show at the edge of the next.
      g.beginPath();
      g.rect(-CELL_PX / 2, -CELL_PX / 2, CELL_PX, CELL_PX);
      g.clip();
      paint(g, i);
      g.restore();
    }
  }

  /** Sprite `i` with radii rx, ry around (x, y), under the canvas's own transform. */
  draw(g: Ctx, i: number, x: number, y: number, rx: number, ry: number): void {
    // One pixel is left out all round, so the neighbour never shows.
    g.drawImage(this.sheet, (i % COLS) * CELL_PX + 1, Math.floor(i / COLS) * CELL_PX + 1, CELL_PX - 2, CELL_PX - 2, x - rx, y - ry, 2 * rx, 2 * ry);
  }
}

function paint(g: Ctx, i: number): void {
  const R = CELL_PX / 2 - 1;
  const spot = (x: number, y: number, r: number, stops: readonly (readonly [number, string])[]): void => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, c] of stops) gr.addColorStop(at, c);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  if (i < S_SMOKE) {
    const c = GLOWS[i]!;
    spot(0, 0, R, [[0, rgba(c, 1)], [0.22, rgba(c, 0.55)], [0.55, rgba(c, 0.16)], [1, rgba(c, 0)]]);
  } else if (i < S_WARM) {
    // A billow: several soft balls, pale toward the moon, dark below.
    const n = i - S_SMOKE;
    for (let k = 0; k < 9; k++) {
      const a = hash01(n, k) * TAU;
      const d = hash01(n, k + 20) * R * 0.42;
      const r = R * (0.34 + hash01(n, k + 40) * 0.22);
      const x = Math.cos(a) * d;
      const y = Math.sin(a) * d;
      const gr = g.createRadialGradient(x + r * 0.28, y - r * 0.34, r * 0.05, x, y, r);
      gr.addColorStop(0, 'rgba(66,82,120,.62)');
      gr.addColorStop(0.5, 'rgba(32,42,72,.5)');
      gr.addColorStop(1, 'rgba(14,18,34,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  } else if (i === S_WARM) {
    spot(0, R * 0.25, R * 0.72, [[0, 'rgba(255,140,60,.8)'], [0.5, 'rgba(255,100,40,.35)'], [1, 'rgba(255,90,30,0)']]);
  } else if (i === S_DUST) {
    for (let k = 0; k < 7; k++) {
      const r = R * (0.4 + hash01(k, 70) * 0.2);
      spot((hash01(k, 71) - 0.5) * R * 0.8, (hash01(k, 72) - 0.5) * R * 0.5, r, [[0, 'rgba(112,122,150,.34)'], [1, 'rgba(70,82,112,0)']]);
    }
  } else if (i === S_RING) {
    spot(0, 0, R, [[0, 'rgba(255,210,160,0)'], [0.72, 'rgba(255,200,140,0)'], [0.9, 'rgba(255,214,170,.55)'], [0.95, 'rgba(255,240,220,.8)'], [1, 'rgba(255,220,180,0)']]);
  } else if (i === S_JET) {
    for (let k = 0; k < 40; k++) {
      const u = k / 39, r = R * (0.16 + 0.3 * u);
      spot(-R + r * 0.6 + u * (2 * R - 1.6 * r), 0, r, [[0, `rgba(196,222,240,${0.3 * (1 - u) ** 1.4})`], [1, 'rgba(150,190,220,0)']]);
    }
    for (let k = 0; k < 26; k++) {
      const u = k / 25, r = R * (0.13 - 0.05 * u);
      spot(-R + r + u * R * 1.1, 0, r, [[0, `rgba(255,244,226,${0.55 * (1 - u)})`], [1, 'rgba(255,214,160,0)']]);
    }
  } else if (i >= S_FLAME) {
    // From the outside in: a ragged dark orange cloak, the flame, and a hot tongue with the bright knots of a jet.
    const n = i - S_FLAME;
    const tongue = (steps: number, from: number, long: number, wide: number, a: number, inner: string, outer: string, rag: number): void => {
      for (let k = 0; k < steps; k++) {
        const u = (0.93 * k) / (steps - 1), thin = Math.min(1, (0.98 - u) * 5);
        // Leaves the bell at its width, swells a little and runs out to a point.
        const w = wide * (0.62 + 1.5 * u * (1 - u)) * (1 - u ** 2.2) + 0.035;
        const r = R * w;
        const sway = (hash01(n * 31 + Math.floor(u * 7), 500) - 0.5) * rag * u * R;
        spot(-R * from + r * 0.35 + u * long * R, sway, r, [[0, rgba(inner, a * thin * (1 - 0.72 * u))], [0.5, rgba(inner, a * thin * 0.45 * (1 - 0.72 * u))], [1, rgba(outer, 0)]]);
      }
    };
    const len = 1.62 + 0.24 * hash01(n, 510);
    tongue(26, 1, len, 0.62, 0.2, '#ff5a22', '#c02a10', 0.5);
    tongue(26, 1, len * 0.8, 0.4, 0.3, '#ff8a34', '#ff5a22', 0.3);
    tongue(26, 1, len * 0.56, 0.3, 0.7, '#ffdc9c', '#ff9a44', 0.1);
    for (let k = 0; k < 3; k++) spot(-R * (0.86 - k * 0.27), 0, R * (0.27 - k * 0.05), [[0, `rgba(255,250,236,${1 - k * 0.2})`], [0.4, `rgba(255,232,186,${0.6 - k * 0.16})`], [1, 'rgba(255,190,110,0)']]);
  } else if (i >= S_BURST) {
    const n = i - S_BURST;
    // Not too thin, or enlarging the picture would turn the rays into rows of dots.
    for (let k = 0; k < 24; k++) {
      const a = ((k + hash01(n, k + 300)) / 24) * TAU;
      const far = R * (0.45 + 0.55 * hash01(n, k + 340) ** 2);
      const w = 0.03 + 0.03 * hash01(n, k + 380);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, far);
      gr.addColorStop(0, 'rgba(255,236,200,1)');
      gr.addColorStop(0.5, 'rgba(255,190,110,.75)');
      gr.addColorStop(1, 'rgba(255,130,60,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(Math.cos(a - w * 3) * 6, Math.sin(a - w * 3) * 6);
      g.lineTo(Math.cos(a - w * 0.6) * far, Math.sin(a - w * 0.6) * far);
      g.lineTo(Math.cos(a + w * 0.6) * far, Math.sin(a + w * 0.6) * far);
      g.lineTo(Math.cos(a + w * 3) * 6, Math.sin(a + w * 3) * 6);
      g.fill();
    }
  } else if (i >= S_BALL) {
    // Lumps of fire: dark red outside, then orange, with a pale heart.
    const n = i - S_BALL;
    const lumps = (reach: number, size: number, inner: string, outer: string, seed: number): void => {
      for (let k = 0; k < 9; k++) {
        const a = ((k + hash01(n, k + seed) * 0.8) / 9) * TAU;
        const d = R * reach * (0.55 + 0.45 * hash01(n, k + seed + 10));
        spot(Math.cos(a) * d, Math.sin(a) * d, R * size * (0.75 + 0.5 * hash01(n, k + seed + 20)), [[0, inner], [0.45, inner], [1, outer]]);
      }
    };
    lumps(0.5, 0.36, 'rgba(158,44,20,.72)', 'rgba(120,26,20,0)', 400);
    lumps(0.4, 0.36, 'rgba(255,104,34,.85)', 'rgba(235,70,24,0)', 440);
    lumps(0.24, 0.32, 'rgba(255,176,78,.9)', 'rgba(255,130,50,0)', 480);
    spot(0, 0, R * 0.42, [[0, 'rgba(255,246,224,1)'], [0.4, 'rgba(255,226,164,.9)'], [1, 'rgba(255,190,100,0)']]);
  } else {
    const hot = i >= S_HOTCLOD;
    const n = hot ? i - S_HOTCLOD : i - S_CLOD;
    const shape = (o: number): void => {
      g.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU;
        const r = R * (0.5 + hash01(n, k + 90) * 0.4);
        const x = Math.cos(a) * r + o;
        const y = Math.sin(a) * r + o;
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.closePath();
    };
    // Dark, with one lit edge: cool for stones in the moonlight, hot for clods thrown by a fire.
    shape(0);
    g.fillStyle = hot ? HOT : '#8fc0c4';
    g.fill();
    g.save();
    g.clip();
    shape(hot ? 9 : 6);
    g.fillStyle = '#0a0e1b';
    g.fill();
    shape(26);
    g.fillStyle = 'rgba(2,3,9,.7)';
    g.fill();
    g.restore();
  }
}
