// The pictures the ground is made of: seamless textures, bridges, grass and roots. All drawn in code,
// once. Sizes are in world units.

import { GIRDER } from '../sim/constants';
import type { MapDef } from '../sim/terrain';
import type { Contour } from './contour';
import { MOON_X, MOON_Y, RIM, RIM_BRIGHT } from './palette';
import { Rand, TAU, context, disc, hash01, line, makeCanvas, rgba } from './util';
import type { Ctx } from './util';

/** Side of the large texture and of the fine one, in units. */
export const COARSE = 1024;
export const FINE = 128;
const FINE_PX = 4;
const ROCK_UNITS = 512;

/** Runs `draw` for every copy of a thing of radius r at (x, y) that touches a tile of side s. */
function wrapped(g: Ctx, s: number, x: number, y: number, r: number, draw: () => void): void {
  for (let ox = -s; ox <= s; ox += s) {
    for (let oy = -s; oy <= s; oy += s) {
      if (x + ox + r < 0 || x + ox - r > s || y + oy + r < 0 || y + oy - r > s) continue;
      g.save();
      g.translate(x + ox, y + oy);
      draw();
      g.restore();
    }
  }
}

/** A line across a tile that meets itself at the other side. */
function seam(g: Ctx, s: number, y: number, wave: number, seed: number, step: number): void {
  const p1 = hash01(seed, 1) * TAU;
  const p2 = hash01(seed, 2) * TAU;
  const p3 = hash01(seed, 3) * TAU;
  for (let oy = -s; oy <= s; oy += s) {
    if (y + oy < -wave * 2 || y + oy > s + wave * 2) continue;
    g.beginPath();
    for (let x = -step; x <= s + step; x += step) {
      const u = (x / s) * TAU;
      const yy = y + oy + wave * (0.6 * Math.sin(u + p1) + 0.3 * Math.sin(3 * u + p2) + 0.16 * Math.sin(7 * u + p3));
      if (x < 0) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.stroke();
  }
}

function softBlob(color: string): HTMLCanvasElement {
  const c = makeCanvas(128, 128);
  const g = context(c);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, rgba(color, 1));
  gr.addColorStop(0.45, rgba(color, 0.4));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return c;
}

/** Soft patches, long broken seams, rust flecks, old scrap: laid over the ground's plain gradient. */
export function coarseTexture(): HTMLCanvasElement {
  const S = COARSE;
  const c = makeCanvas(S, S);
  const g = context(c);
  const r = new Rand(77);
  const dark = softBlob('#020308');
  const pale = softBlob('#3a5288');
  for (let i = 0; i < 70; i++) {
    const rad = 50 + r.next() * 120;
    const blob = r.next() < 0.5 ? dark : pale;
    const a = 0.14 + r.next() * 0.16;
    wrapped(g, S, r.next() * S, r.next() * S, rad * 1.7, () => {
      g.globalAlpha = a;
      g.drawImage(blob, -rad * 1.7, -rad * 0.6, rad * 3.4, rad * 1.2);
    });
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 38; i++) {
    const kind = hash01(i, 3);
    g.strokeStyle = kind < 0.42 ? 'rgba(104,134,196,.13)' : kind < 0.8 ? 'rgba(2,3,10,.34)' : 'rgba(186,88,46,.26)';
    g.lineWidth = kind < 0.8 ? 1.5 + hash01(i, 4) * 6 : 1 + hash01(i, 5) * 1.6;
    g.setLineDash([140 + hash01(i, 6) * 420, 14 + hash01(i, 7) * 80]);
    g.lineDashOffset = hash01(i, 8) * 300;
    seam(g, S, (i + hash01(i, 9)) * (S / 38), 16, i, 16);
  }
  g.setLineDash([]);
  for (let i = 0; i < 40; i++) {
    const cx = r.next() * S;
    const cy = r.next() * S;
    const n = 10 + Math.floor(r.next() * 22);
    for (let j = 0; j < n; j++) {
      const a = r.next() * TAU;
      const d = r.next() * r.next() * 36;
      const w = 0.8 + r.next() * 1.8;
      const h = 0.7 + r.next() * 1.2;
      g.fillStyle = `rgba(${Math.floor(155 + r.next() * 50)},${Math.floor(72 + r.next() * 30)},40,${0.16 + r.next() * 0.3})`;
      wrapped(g, S, cx + Math.cos(a) * d * 1.8, cy + Math.sin(a) * d * 0.6, 3, () => g.fillRect(0, 0, w, h));
    }
  }
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = r.next() < 0.5 ? 'rgba(130,160,215,.12)' : 'rgba(0,0,8,.26)';
    g.fillRect(r.next() * S, r.next() * S, 0.8 + r.next() * 1.5, 0.7 + r.next() * 1.0);
  }
  // Old beams and gear wheels, long buried.
  for (let i = 0; i < 26; i++) {
    const l = 14 + r.next() * 30;
    const a = r.next() * Math.PI;
    const gear = 9 + r.next() * 5;
    wrapped(g, S, r.next() * S, r.next() * S, 40, () => {
      g.rotate(a);
      g.strokeStyle = 'rgba(96,120,176,.24)';
      g.lineWidth = 2.6;
      line(g, -l / 2, 0, l / 2, 0);
      g.strokeStyle = 'rgba(4,6,14,.5)';
      g.lineWidth = 0.9;
      line(g, -l / 2, 0, l / 2, 0);
      if (i % 4 === 0) {
        g.strokeStyle = 'rgba(96,120,176,.16)';
        g.lineWidth = 2;
        g.setLineDash([2.2, 2.2]);
        g.beginPath();
        g.arc(0, 0, gear, 0, TAU);
        g.stroke();
        g.setLineDash([]);
      }
    });
  }
  return c;
}

/** Grain, thin soil lines and pebbles for the close view. */
export function fineTexture(): HTMLCanvasElement {
  const S = FINE;
  const c = makeCanvas(S * FINE_PX, S * FINE_PX);
  const g = context(c);
  g.scale(FINE_PX, FINE_PX);
  const r = new Rand(31);
  for (let i = 0; i < 3400; i++) {
    g.fillStyle = r.next() < 0.5 ? 'rgba(140,170,220,.15)' : 'rgba(0,0,8,.28)';
    g.fillRect(r.next() * S, r.next() * S, 0.25 + r.next() * 0.7, 0.25 + r.next() * 0.4);
  }
  for (let i = 0; i < 34; i++) {
    g.strokeStyle = r.next() < 0.5 ? 'rgba(120,150,208,.14)' : 'rgba(0,0,8,.25)';
    g.lineWidth = 0.25 + r.next() * 0.4;
    g.setLineDash([8 + r.next() * 40, 3 + r.next() * 22]);
    seam(g, S, r.next() * S, 2.2, 100 + i, 4);
  }
  g.setLineDash([]);
  for (let i = 0; i < 95; i++) {
    const a = 0.6 + r.next() * 2;
    const b = a * (0.5 + r.next() * 0.3);
    const tilt = (r.next() - 0.5) * 0.8;
    const fill = r.next() < 0.6 ? 'rgba(5,7,16,.6)' : 'rgba(66,90,138,.5)';
    wrapped(g, S, r.next() * S, r.next() * S, 3, () => {
      g.fillStyle = fill;
      g.beginPath();
      g.ellipse(0, 0, a, b, tilt, 0, TAU);
      g.fill();
      g.strokeStyle = rgba(RIM, 0.3);
      g.lineWidth = 0.2;
      g.beginPath();
      g.ellipse(0, 0, a, b, tilt, -1.9, -0.3);
      g.stroke();
    });
  }
  return c;
}

/** A seamless square texture at fewer pixels, halved step by step, so that its shade stays the same. */
export function shrunk(from: HTMLCanvasElement, px: number): HTMLCanvasElement {
  let c = from;
  while (c.width > px) {
    const half = makeCanvas(c.width / 2, c.width / 2);
    context(half).drawImage(c, 0, 0, half.width, half.width);
    c = half;
  }
  return c;
}

/** Rock: paler and colder than dirt, in long beds of slabs. 1 pixel per unit x 2. */
export function rockTexture(): HTMLCanvasElement {
  const S = ROCK_UNITS;
  const px = 2;
  const c = makeCanvas(S * px, S * px);
  const g = context(c);
  g.scale(px, px);
  const beds: number[] = [];
  for (let y = 0, i = 0; y < S - 24; i++) {
    beds.push(y);
    y += 20 + hash01(i, 41) * 38;
  }
  const n = beds.length;
  // Where a bed's upper side runs; it bends a little, and comes back to itself at the texture's edge.
  const top = (j: number, x: number): number => {
    const m = ((j % n) + n) % n;
    const u = (x / S) * TAU;
    return beds[m]! + Math.floor(j / n) * S + 3.4 * Math.sin(u + hash01(m, 1) * TAU) + 1.9 * Math.sin(4 * u + hash01(m, 2) * TAU) + 0.8 * Math.sin(11 * u + hash01(m, 3) * TAU);
  };
  for (let j = -1; j <= n; j++) {
    const m = ((j % n) + n) % n;
    const cuts: number[] = [];
    for (let x = hash01(m, 51) * 60, i = 0; x < S - 30; i++) {
      cuts.push(x);
      x += 42 + hash01(m * 31 + i, 52) * hash01(m * 31 + i, 53) * 230;
    }
    for (let i = 0; i < cuts.length; i++) {
      const x0 = cuts[i]!;
      const x1 = i + 1 < cuts.length ? cuts[i + 1]! : cuts[0]! + S;
      const lean0 = (hash01(m * 31 + i, 54) - 0.5) * 26;
      const lean1 = (hash01(m * 31 + ((i + 1) % cuts.length), 54) - 0.5) * 26;
      const shade = hash01(m * 31 + i, 55);
      for (const o of [-S, 0, S]) {
        if (x1 + o < -10 || x0 + o > S + 10) continue;
        g.beginPath();
        g.moveTo(x0 + o + lean0, top(j, x0 + lean0));
        for (let x = x0 + 15; x < x1 - 14; x += 6) g.lineTo(x + o, top(j, x));
        g.lineTo(x1 + o + lean1, top(j, x1 + lean1));
        g.lineTo(x1 + o - lean1, top(j + 1, x1 - lean1));
        for (let x = x1 - 15; x > x0 + 14; x -= 6) g.lineTo(x + o, top(j + 1, x));
        g.lineTo(x0 + o - lean0, top(j + 1, x0 - lean0));
        g.closePath();
        g.fillStyle = shade < 0.5 ? `rgba(96,116,164,${0.05 + shade * 0.24})` : `rgba(34,46,84,${0.1 + (shade - 0.5) * 0.4})`;
        g.fill();
        g.strokeStyle = 'rgba(3,5,13,.28)';
        g.lineWidth = 1.1;
        g.stroke();
        // The upper edge catches some light.
        g.strokeStyle = 'rgba(150,186,214,.13)';
        g.lineWidth = 0.9;
        g.beginPath();
        for (let x = x0 + 3; x < x1 - 3; x += 6) {
          if (x === x0 + 3) g.moveTo(x + o, top(j, x) + 1.3);
          else g.lineTo(x + o, top(j, x) + 1.3);
        }
        g.stroke();
      }
    }
  }
  const r = new Rand(9);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = r.next() < 0.5 ? 'rgba(170,196,228,.12)' : 'rgba(0,0,8,.25)';
    g.fillRect(r.next() * S, r.next() * S, 0.5 + r.next(), 0.5 + r.next() * 0.7);
  }
  // Short cracks.
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const kinks = [0, 1, 2, 3].map(() => (r.next() - 0.5) * 7);
    const run = 4 + r.next() * 7;
    wrapped(g, S, r.next() * S, r.next() * S, 34, () => {
      g.strokeStyle = 'rgba(3,5,13,.4)';
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(0, 0);
      kinks.forEach((q, n2) => g.lineTo(q, (n2 + 1) * run));
      g.stroke();
    });
  }
  return c;
}
export const ROCK_SCALE = 0.5;

/** Anchors, which nothing can blow away: bolted steel with a warning stripe. */
export function anchorTexture(): HTMLCanvasElement {
  const c = makeCanvas(96, 96);
  const g = context(c);
  g.scale(3, 3);
  g.fillStyle = '#10182b';
  g.fillRect(0, 0, 32, 32);
  g.strokeStyle = 'rgba(214,120,62,.34)';
  g.lineWidth = 3;
  for (let i = -1; i < 5; i++) line(g, i * 10.667, 34, i * 10.667 + 36, -2);
  g.strokeStyle = 'rgba(4,6,14,.8)';
  g.lineWidth = 0.8;
  for (let k = 0; k <= 32; k += 16) {
    line(g, k, 0, k, 32);
    line(g, 0, k, 32, k);
  }
  g.fillStyle = 'rgba(152,174,207,.8)';
  for (let y = 3; y < 32; y += 16) for (let x = 3; x < 32; x += 10) disc(g, x, y, 0.8);
  return c;
}

/** The back wall of holes and caves: nearly black, with faint seams. */
export function wallTexture(): HTMLCanvasElement {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = context(c);
  g.fillStyle = '#0a0f20';
  g.fillRect(0, 0, S, S);
  const r = new Rand(5);
  const dark = softBlob('#03040a');
  const pale = softBlob('#1c2848');
  for (let i = 0; i < 26; i++) {
    const rad = 40 + r.next() * 80;
    const blob = i % 2 ? dark : pale;
    wrapped(g, S, r.next() * S, r.next() * S, rad * 1.5, () => {
      g.globalAlpha = 0.5;
      g.drawImage(blob, -rad * 1.5, -rad * 0.6, rad * 3, rad * 1.2);
    });
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = i % 3 ? 'rgba(104,126,190,.10)' : 'rgba(0,0,0,.35)';
    g.lineWidth = 2 + hash01(i, 40) * 5;
    seam(g, S, (i + hash01(i, 41)) * (S / 26), 9, 400 + i, 16);
  }
  return c;
}

/**
 * Bridges are riveted lattice girders. They are drawn over the plain ground of the map's girder
 * pieces, clipped to what is left of it. `s` is pixels per unit.
 */
export function drawGirders(g: Ctx, map: MapDef, x0: number, y0: number, x1: number, y1: number, s: number): void {
  for (const p of map.pieces) {
    if (p.mat !== GIRDER) continue;
    const { top, bottom } = p;
    for (let i = 2; i < top.length && i < bottom.length; i += 2) {
      const ax = top[i - 2]!;
      const ay = top[i - 1]!;
      const bx = top[i]!;
      const by = top[i + 1]!;
      const ah = bottom[i - 1]! - ay;
      if (bx < x0 || ax > x1 || Math.max(ay, by) + ah < y0 - 20 || Math.min(ay, by) > y1 + 20) continue;
      const len = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
      const ang = Math.atan2(by - ay, bx - ax);
      const h = ah * Math.cos(ang);
      const from = Math.max(0, x0 - ax - 40);
      const to = Math.min(len, (x1 - ax + 40) / Math.cos(ang));
      g.save();
      g.translate(ax, ay);
      g.rotate(ang);
      g.fillStyle = '#070a15';
      g.fillRect(from, -4, to - from, h + 8);
      const pitch = h * 1.6;
      const chord = Math.max(2.2, 1.6 / s);
      g.lineCap = 'butt';
      for (let pass = 0; pass < 2; pass++) {
        g.strokeStyle = pass === 0 ? '#2b3a59' : rgba(RIM, 0.5);
        g.lineWidth = pass === 0 ? 1.7 : 0.45;
        const o = pass === 0 ? 0 : -0.55;
        g.beginPath();
        for (let x = Math.floor(from / pitch) * pitch; x < to; x += pitch) {
          g.moveTo(x + o, h);
          g.lineTo(x + pitch / 2 + o, 0);
          g.lineTo(x + pitch + o, h);
        }
        g.stroke();
      }
      g.fillStyle = '#33435f';
      g.fillRect(from, -1, to - from, chord + 1);
      g.fillStyle = '#26334e';
      g.fillRect(from, h - chord, to - from, chord + 1);
      g.fillStyle = 'rgba(4,6,14,.6)';
      g.fillRect(from, chord, to - from, 0.6);
      if (s >= 1) {
        g.fillStyle = rgba(RIM_BRIGHT, 0.7);
        const every = pitch / 2;
        for (let x = Math.floor(from / every) * every; x < to; x += every) {
          g.fillRect(x - 0.35, chord * 0.45, 0.7, 0.7);
          g.fillRect(x - 0.35, h - chord * 0.6, 0.7, 0.7);
        }
      }
      g.restore();
    }
  }
}

/**
 * Grass, twigs and stones on top of the ground, roots and cables below it. They follow the outline
 * and are picked by place, so a patched piece of ground grows the same grass again.
 * `bare(x, y)` tells where the ground has been blown away or is not earth.
 */
export function drawGrowth(g: Ctx, c: Contour, s: number, bare: (x: number, y: number) => boolean, x0: number, y0: number, x1: number, y1: number): void {
  // In the wide view there is less of it, and larger, or it would vanish between the pixels.
  const wide = s < 1;
  const size = wide ? 1.7 : 1;
  const pitch = wide ? 13 : 5.5;
  g.lineCap = 'round';
  for (let l = 0; l < c.loops; l++) {
    const a = c.start[l]!;
    const b = c.start[l + 1]!;
    for (let i = a; i < b; i++) {
      const k = i + 1 < b ? i + 1 : a;
      const px = c.xs[i]!;
      const py = c.ys[i]!;
      const dx = c.xs[k]! - px;
      const dy = c.ys[k]! - py;
      if (px < x0 - 40 || px > x1 + 40 || py < y0 - 40 || py > y1 + 60) continue;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len < 0.01) continue;
      const up = -dx / len;
      if (up > 0.72) {
        const slot = Math.floor(px / pitch);
        if (Math.floor((px + dx) / pitch) === slot) continue;
        const id = slot * 31 + Math.floor(py / 60);
        const q = hash01(id, 50);
        if (q > 0.8 || bare(px, py)) continue;
        const h = size * (2.6 + hash01(id, 51) * 5.6);
        g.strokeStyle = '#0a1020';
        g.fillStyle = '#0a1020';
        if (q < 0.6) {
          g.lineWidth = Math.max(0.55, 0.8 / s);
          const n = 2 + Math.floor(hash01(id, 52) * 3);
          g.beginPath();
          for (let j = 0; j < n; j++) {
            const lean = (hash01(id, 53 + j) - 0.3) * 3.6 * size;
            const hh = h * (0.6 + 0.5 * hash01(id, 60 + j));
            g.moveTo(px + j * 0.9 * size, py + 1);
            g.quadraticCurveTo(px + j * 0.9 * size + lean * 0.3, py - hh * 0.6, px + j * 0.9 * size + lean, py - hh);
          }
          g.stroke();
          if (!wide && hash01(id, 70) < 0.35) {
            g.fillStyle = rgba(RIM, 0.55);
            g.fillRect(px + (hash01(id, 53) - 0.3) * 3.6 - 0.2, py - h * 0.8, 0.5, 0.5);
          }
        } else if (q < 0.7) {
          g.lineWidth = Math.max(0.8, 0.9 / s);
          g.beginPath();
          g.moveTo(px, py + 1);
          g.lineTo(px + (hash01(id, 54) - 0.5) * 3, py - h * 1.4);
          g.lineTo(px + 3, py - h * 1.4 - 1.5);
          g.stroke();
        } else {
          g.beginPath();
          g.ellipse(px, py + 0.4, size * (2 + hash01(id, 55) * 2.4), size * (1.3 + hash01(id, 56) * 1.3), 0, Math.PI, 0);
          g.fill();
          g.strokeStyle = rgba(RIM, 0.5);
          g.lineWidth = 0.45;
          g.beginPath();
          g.ellipse(px, py + 0.4, 2.2, 1.5, 0, -1.9, -0.4);
          g.stroke();
        }
      } else if (up < -0.5) {
        const slot = Math.floor(px / 21);
        if (Math.floor((px + dx) / 21) === slot) continue;
        const id = slot * 37 + Math.floor(py / 60);
        if (hash01(id, 80) > 0.62 || bare(px, py)) continue;
        const h = 7 + hash01(id, 81) * hash01(id, 82) * 44;
        g.strokeStyle = '#090d1a';
        g.lineWidth = Math.max(0.5 + hash01(id, 83) * 0.6, 0.7 / s);
        g.beginPath();
        g.moveTo(px, py - 1);
        g.quadraticCurveTo(px + 1, py + h * 0.6, px + 3 + hash01(id, 84) * 3, py + h);
        g.stroke();
        if (hash01(id, 85) < 0.3) {
          g.fillStyle = '#090d1a';
          g.fillRect(px + 1.8 + hash01(id, 84) * 3, py + h, 2.6, 2.6);
        }
      }
    }
  }
}

/** Layers of the crust: how far (units) the ground's mask is shifted, along the moon's light or straight up, colour, strength. */
export const CRUST: readonly { x: number; y: number; color: string; alpha: number }[] = [
  { x: -MOON_X * 24, y: -MOON_Y * 24, color: '#1a2c54', alpha: 0.55 },
  { x: -MOON_X * 9, y: -MOON_Y * 9, color: '#2a4672', alpha: 0.62 },
  { x: 0, y: -7, color: '#03050b', alpha: 0.75 },
  { x: -MOON_X * 3.4, y: -MOON_Y * 3.4, color: '#4c98a8', alpha: 0.58 },
  { x: -MOON_X * 1.3, y: -MOON_Y * 1.3, color: RIM, alpha: 1 },
];
export const CRUST_REACH = 26;
