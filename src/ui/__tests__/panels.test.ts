import { describe, expect, it } from 'vitest';
import type { Point } from '../panels';
import { cut, fit, panelsFor } from '../panels';

const area = (p: readonly Point[]): number => Math.abs(p.reduce((n, a, i) => { const b = p[(i + 1) % p.length]!; return n + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const SCREENS: [number, number, number][] = [[2503, 1294, 5], [1920, 1080, 5], [1440, 900, 4], [1366, 768, 4], [1024, 768, 3], [844, 390, 2], [750, 298, 2], [390, 844, 2], [568, 320, 1]];

describe('the panels behind the menu', () => {
  it('are one to five, by the size of the screen', () => { for (const [w, h, n] of SCREENS) expect(panelsFor(w, h).length, `${w}x${h}`).toBe(n); });

  it('cover the whole screen without lying on each other, and the eye of each is inside it', () => {
    for (const [w, h] of SCREENS) {
      const all = panelsFor(w, h);
      expect(all.reduce((n, p) => n + area(p.corners), 0)).toBeCloseTo(1, 6);
      for (const { corners, eye } of all) for (let i = 0; i < corners.length; i++) { const a = corners[i]!, b = corners[(i + 1) % corners.length]!; expect((b[0] - a[0]) * (eye[1] - a[1]) - (b[1] - a[1]) * (eye[0] - a[0])).toBeGreaterThan(0); }
    }
  });

  it('are cut a little smaller, the same way every time, and go on to the edge of the screen', () => {
    const [p] = panelsFor(1440, 900), a = cut(p!, 1440, 900, 12, 5, 7);
    expect(a).toEqual(cut(p!, 1440, 900, 12, 5, 7));
    expect(a[0]).toEqual([0, 0]);
    const whole = area(p!.corners) * 1440 * 900;
    expect(area(a)).toBeLessThan(whole); expect(area(a)).toBeGreaterThan(whole * 0.95);
  });

  it('a picture always covers its panel, wherever its heart is and however far it has moved', () => {
    for (const [bw, bh] of [[900, 300], [300, 900], [500, 500]] as const) for (const [x, y] of [[0, 0], [0.5, 0.5], [1, 0.9], [0.2, 0.7]] as const) for (const to of [0, 0.5, 1]) {
      const f = fit(1.55, x, y, bw, bh, bw * to, bh * to, 0.07);
      for (const m of [-0.07, 0.07]) { expect(f.left + m * bw).toBeLessThanOrEqual(1e-6); expect(f.top + m * bh).toBeLessThanOrEqual(1e-6); expect(f.left + f.width + m * bw).toBeGreaterThanOrEqual(bw - 1e-6); expect(f.top + f.height + m * bh).toBeGreaterThanOrEqual(bh - 1e-6); }
    }
    // With room to spare the heart is right where it is wanted.
    const f = fit(1.55, 0.5, 0.5, 300, 900, 150, 450, 0.07);
    expect(f.left + 0.5 * f.width).toBeCloseTo(150);
  });
});
