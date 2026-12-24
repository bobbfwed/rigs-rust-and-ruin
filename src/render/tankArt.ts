// The fuel tank: an old riveted drum, dry and rusty, with a warning band round its middle and a glass at its
// side that shows how full the rig is. It always stands upright on the rig. Units around its joint, y down.

import { OUTLINE, RIM_BRIGHT } from './palette';
import { hash01, line, rgba, roundRect } from './util';
import type { Ctx } from './util';

/** Half the width of the drum, and its top and bottom (without cap and rims). */
const HALF = 6;
const TOP = -7.4;
const LOW = 7.4;
/** Box of the pictures: left, top, width, height. */
export const BOX_TANK = [-9, -11, 18, 20] as const;

/** The glass: where the fuel in it is drawn, from its bottom up. */
export const GLASS_X = 3.2;
export const GLASS_W = 1.3;
export const GLASS_LOW = 5.9;
export const GLASS_HIGH = 2.9;
/** By how worn it is: whole, dented and leaking. */
export const TANK_WORN = 0.4;

/** `worn` 0: dry and rusty, as bought. 1: hit, dented, its seams leaking. */
export function paintTank(g: Ctx, worn: number): void {
  // The filler cap, a little to the left, and a pipe that leaves on the right.
  g.fillStyle = OUTLINE;
  g.fillRect(-4.4, TOP - 2.7, 4.6, 3.4);
  g.fillRect(1.6, TOP - 1.9, 3.2, 2.4);
  g.fillStyle = '#4a5878';
  g.fillRect(-3.8, TOP - 2.1, 3.4, 1.2);
  g.fillStyle = '#6f3a24';
  g.fillRect(-3.2, TOP - 0.9, 2.2, 1.4);
  g.fillRect(2.2, TOP - 1.3, 2, 1.6);

  g.fillStyle = OUTLINE;
  roundRect(g, -HALF - 0.7, TOP - 0.7, 2 * HALF + 1.4, LOW - TOP + 1.4, 2);
  g.fill();
  g.save();
  roundRect(g, -HALF, TOP, 2 * HALF, LOW - TOP, 1.4);
  g.clip();
  const gr = g.createLinearGradient(-HALF, 0, HALF, 0);
  gr.addColorStop(0, '#4b2016');
  gr.addColorStop(0.3, '#8c3f22');
  gr.addColorStop(0.66, '#c46232');
  gr.addColorStop(0.86, '#9c4a28');
  gr.addColorStop(1, '#5a2718');
  g.fillStyle = gr;
  g.fillRect(-HALF, TOP, 2 * HALF, LOW - TOP);
  // Rust has eaten into the paint.
  for (let i = 0; i < 16; i++) {
    const x = (hash01(i, 61) - 0.5) * 2 * HALF, y = TOP + hash01(i, 62) * (LOW - TOP);
    g.fillStyle = hash01(i, 63) < 0.55 ? 'rgba(52,20,16,.5)' : 'rgba(226,142,84,.32)';
    g.beginPath();
    g.ellipse(x, y, 0.4 + hash01(i, 64) * 1.3, 0.3 + hash01(i, 65) * 0.7, 0, 0, 7);
    g.fill();
  }
  // The warning band: what is in here burns.
  g.fillStyle = '#e9a92e';
  g.fillRect(-HALF, -3, 2 * HALF, 5);
  g.fillStyle = '#15101a';
  for (let x = -HALF - 4; x < HALF + 4; x += 4) {
    g.beginPath();
    g.moveTo(x, 2);
    g.lineTo(x + 2, 2);
    g.lineTo(x + 5, -3);
    g.lineTo(x + 3, -3);
    g.fill();
  }
  g.fillStyle = 'rgba(20,8,16,.34)';
  g.fillRect(-HALF, TOP, 2.2, LOW - TOP);
  g.fillStyle = 'rgba(20,8,16,.26)';
  g.fillRect(-HALF, LOW - 2.4, 2 * HALF, 2.4);
  // Ribs with rivets.
  for (const y of [-4.6, 3.6]) {
    g.fillStyle = 'rgba(28,10,12,.8)';
    g.fillRect(-HALF, y + 0.5, 2 * HALF, 0.5);
    g.fillStyle = '#d98450';
    g.fillRect(-HALF, y - 0.3, 2 * HALF, 0.8);
    g.fillStyle = 'rgba(40,14,12,.85)';
    for (let x = -4.9; x < 6; x += 2.45) g.fillRect(x - 0.25, y - 0.12, 0.5, 0.5);
  }
  if (worn > 0) {
    // Dents that no longer catch the light, a split seam, and what runs out of it.
    g.fillStyle = 'rgba(14,6,12,.62)';
    for (const [x, y, r] of [[-3.4, -5.6, 2.3], [2.8, 4.9, 2.6], [-2.6, 1.4, 1.9]] as const) {
      g.beginPath();
      g.ellipse(x, y, r, r * 0.72, 0.5, 0, 7);
      g.fill();
    }
    g.strokeStyle = '#ffb05a';
    g.lineWidth = 0.55;
    g.beginPath();
    g.moveTo(-0.6, -7);
    g.lineTo(0.9, -5);
    g.lineTo(-0.2, -3.4);
    g.lineTo(1.4, -1.2);
    g.stroke();
    g.strokeStyle = '#08060c';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(-1.1, -7);
    g.lineTo(0.4, -5);
    g.lineTo(-0.7, -3.4);
    g.lineTo(0.9, -1.2);
    g.stroke();
    g.fillStyle = 'rgba(10,8,20,.75)';
    g.fillRect(0.6, -1.2, 0.8, 5.6);
    g.fillRect(-3.1, 1.6, 0.7, 4.4);
  }
  g.restore();
  // The glass on the front.
  g.fillStyle = OUTLINE;
  g.fillRect(GLASS_X - 0.6, GLASS_HIGH - 0.6, GLASS_W + 1.2, GLASS_LOW - GLASS_HIGH + 1.2);
  g.fillStyle = '#152036';
  g.fillRect(GLASS_X, GLASS_HIGH, GLASS_W, GLASS_LOW - GLASS_HIGH);
  // Moonlight on the shoulder.
  g.fillStyle = rgba(RIM_BRIGHT, 0.85);
  g.fillRect(-HALF + 1.4, TOP, 2 * HALF - 2.8, 0.55);
  g.fillStyle = rgba(RIM_BRIGHT, 0.55);
  g.fillRect(HALF - 0.5, TOP + 1.4, 0.5, 5);
}

/** What is left on its joint after it went up: the bottom of the drum, torn open and black. */
export function paintTankWreck(g: Ctx): void {
  const edge: readonly (readonly [number, number])[] = [[-7.4, -0.6], [-5.6, 1.6], [-5, -2.6], [-3.2, 1.2], [-1.4, 2.4], [0.4, 0.4], [1.8, 2.6], [3.6, -1.4], [4.8, 1.8], [7.6, 0.2]];
  const shape = (o: number): void => {
    g.beginPath();
    g.moveTo(-HALF - o, LOW + o);
    for (const [x, y] of edge) g.lineTo(x, y - o);
    g.lineTo(HALF + o, LOW + o);
    g.closePath();
    g.fill();
  };
  g.fillStyle = OUTLINE;
  shape(0.7);
  g.fillStyle = '#2a1a1e';
  shape(0);
  g.fillStyle = '#4a2820';
  g.fillRect(-HALF + 0.6, 4.4, 2 * HALF - 1.2, 1);
  g.strokeStyle = '#a65a34';
  g.lineWidth = 0.5;
  for (let i = 1; i < edge.length; i++) line(g, edge[i - 1]![0], edge[i - 1]![1], edge[i]![0], edge[i]![1]);
  g.fillStyle = 'rgba(255,110,40,.55)';
  g.fillRect(-3.6, 5.8, 2.4, 0.6);
  g.fillRect(1.2, 6.2, 2.8, 0.5);
}
