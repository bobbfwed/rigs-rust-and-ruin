// The crane that holds a rig off the ground while it is being built: ropes from above the picture, a block with
// a hook, and two chains down to the upper corners of the cradle.

import { MOON_X, OUTLINE, RIM_BRIGHT } from './palette';
import { TAU, disc, line, rgba, ring, roundRect } from './util';
import type { Ctx } from './util';

const LINKS = [3.4, 1.5];
const NONE: number[] = [];
const RIM = rgba(RIM_BRIGHT, 0.9);
/** The hook is at least this far above the cradle. */
const ABOVE = 56;
/** Half the width of the cradle, less a little: where the chains hold it. */
const HOLD = 19;

const smooth = (t: number): number => { const u = t < 0 ? 0 : t > 1 ? 1 : t; return u * u * (3 - 2 * u); };

/**
 * The canvas is in world units. `y`: the top of the cradle. `lift`: 0 the hook is away, above the picture; in between
 * it comes down and takes hold; 1 the rig hangs on it. `sway`: how far the hook has swung to the side. `clear`: how far
 * above the cradle the hook has to stay, over whatever is built there. `far`: length of rope that is drawn.
 */
export function drawHoist(g: Ctx, x: number, y: number, lift: number, sway = 0, clear = ABOVE, far = 2400): void {
  if (lift <= 0) return;
  const down = smooth(lift * 1.6);
  const held = smooth(lift * 2.5 - 1.5);
  const hx = x + sway;
  const hy = y - Math.max(ABOVE, clear) - (1 - down) * 700;
  // Ropes.
  g.lineCap = 'butt';
  g.lineJoin = 'round';
  const top = hy - far;
  for (const s of [-3.6, 3.6]) {
    g.strokeStyle = OUTLINE;
    g.lineWidth = 2;
    line(g, x + s, top, hx + s, hy - 16);
    g.strokeStyle = '#6d819f';
    g.lineWidth = 0.9;
    line(g, x + s, top, hx + s, hy - 16);
  }
  // Chains, hanging straight down until they have hold of the cradle.
  for (const s of [-1, 1]) {
    const ex = hx + s * 4 + (x + s * HOLD - hx - s * 4) * held;
    const ey = hy + 34 + (y - hy - 34) * held;
    const path = (): void => {
      g.beginPath();
      g.moveTo(hx + s * 0.8, hy + 8.5);
      // A little slack, so that they look heavy.
      g.quadraticCurveTo((hx + ex) / 2 - s * 1.5, (hy + 8.5 + ey) / 2 + 3 * held, ex, ey);
      g.stroke();
    };
    g.strokeStyle = OUTLINE;
    g.lineWidth = 3.6;
    path();
    g.strokeStyle = '#4b5a78';
    g.lineWidth = 1;
    path();
    g.setLineDash(LINKS);
    g.strokeStyle = s * MOON_X > 0 ? '#a9bbd4' : '#8496b2';
    g.lineWidth = 2.3;
    path();
    g.setLineDash(NONE);
    g.fillStyle = OUTLINE;
    disc(g, ex, ey, 3.2);
    g.strokeStyle = '#a9bbd4';
    g.lineWidth = 1.1;
    ring(g, ex, ey, 2.1);
  }
  // The hook: a thick bent bar under the block.
  const hook = (): void => {
    g.beginPath();
    g.moveTo(hx, hy - 2);
    g.lineTo(hx, hy + 1.5);
    g.arc(hx, hy + 6, 4.6, -Math.PI / 2, Math.PI * 0.95);
    g.stroke();
  };
  g.lineCap = 'round';
  g.strokeStyle = OUTLINE;
  g.lineWidth = 4.8;
  hook();
  g.strokeStyle = '#7f92b0';
  g.lineWidth = 2.9;
  hook();
  // The block, in the worn paint of a works crane.
  g.fillStyle = OUTLINE;
  roundRect(g, hx - 10, hy - 20, 20, 19, 3.4);
  g.fill();
  g.save();
  roundRect(g, hx - 9, hy - 19, 18, 17, 2.6);
  g.fillStyle = '#b06a2c';
  g.fill();
  g.clip();
  g.fillStyle = '#1a1d2b';
  g.beginPath();
  for (let i = -2; i < 5; i++) {
    const a = hx - 9 + i * 6.4;
    g.moveTo(a, hy - 2);
    g.lineTo(a + 3.2, hy - 2);
    g.lineTo(a + 6.2, hy - 6.4);
    g.lineTo(a + 3, hy - 6.4);
    g.closePath();
  }
  g.fill();
  g.fillStyle = 'rgba(6,8,20,.34)';
  g.fillRect(hx - 9, hy - 11, 18, 9);
  g.restore();
  g.fillStyle = OUTLINE;
  disc(g, hx, hy - 12.4, 5.2);
  g.fillStyle = '#33415f';
  disc(g, hx, hy - 12.4, 4.4);
  g.strokeStyle = '#6b80a8';
  g.lineWidth = 0.8;
  ring(g, hx, hy - 12.4, 3.2);
  g.fillStyle = '#a5bad8';
  g.beginPath();
  g.arc(hx, hy - 12.4, 1.1, 0, TAU);
  g.fill();
  g.strokeStyle = RIM;
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(hx - 6.4, hy - 18.7);
  g.lineTo(hx + 6.4, hy - 18.7);
  g.quadraticCurveTo(hx + 8.7, hy - 18.7, hx + 8.7, hy - 16.2);
  g.lineTo(hx + 8.7, hy - 9);
  g.stroke();
}

/** The hook swings when the rig is moved, and comes to rest. One of these for the build screen. */
export class Sway {
  /** Units to the side. */
  x = 0;
  private v = 0;
  private lift = 0;

  step(hoist: number, dt: number): void {
    const moved = hoist - this.lift;
    this.lift = hoist;
    // (Up pulls it one way, down the other.)
    if (Math.abs(moved) > 0.01) this.v += Math.max(-9, Math.min(9, moved * 1.6));
    const h = Math.min(0.05, dt);
    this.v += (-this.x * 22 - this.v * 1.9) * h;
    this.x = Math.max(-9, Math.min(9, this.x + this.v * h));
  }
}
