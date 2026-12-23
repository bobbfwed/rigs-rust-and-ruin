// The eight player colours must stay apart on the dark picture, also for colour-blind players, and each
// has an emblem of its own for whoever cannot tell them apart at all.

import { describe, it, expect } from 'vitest';
import { PLAYER_COLOR_HEX, PLAYER_COLOR_IDS, PLAYER_EMBLEM } from '../playerColors';

type V3 = [number, number, number];
/** How the three kinds of colour blindness see a colour (linear RGB matrices, Machado et al. 2009, full strength). */
const SIGHT: Record<string, number[]> = {
  normal: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
const linear = (hex: string): V3 => [1, 3, 5].map(i => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}) as V3;
const seen = (m: number[], c: V3): V3 => [0, 1, 2].map(r => Math.min(1, Math.max(0, m[3 * r]! * c[0] + m[3 * r + 1]! * c[1] + m[3 * r + 2]! * c[2]))) as V3;
function lab([r, g, b]: V3): V3 {
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const luminance = ([r, g, b]: V3): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe('player colours', () => {
  it('are eight, with eight different emblems', () => {
    expect(PLAYER_COLOR_IDS).toHaveLength(8);
    expect(new Set(PLAYER_COLOR_IDS.map(c => PLAYER_EMBLEM[c])).size).toBe(8);
  });

  for (const [sight, m] of Object.entries(SIGHT)) {
    it(`stay well apart for ${sight} sight`, () => {
      for (const a of PLAYER_COLOR_IDS) {
        for (const b of PLAYER_COLOR_IDS) {
          if (a < b) expect(distance(lab(seen(m, linear(PLAYER_COLOR_HEX[a]))), lab(seen(m, linear(PLAYER_COLOR_HEX[b])))), `${a} and ${b}`).toBeGreaterThan(25);
        }
      }
    });
  }

  it('stand out from the night background (contrast 3 to 1 or more)', () => {
    const night = luminance(linear('#0b1022'));
    for (const c of PLAYER_COLOR_IDS) expect((luminance(linear(PLAYER_COLOR_HEX[c])) + 0.05) / (night + 0.05), c).toBeGreaterThan(3);
  });
});
