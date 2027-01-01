import { describe, expect, it } from 'vitest';
import type { Point } from '../panels';
import { SPARE, cut, drift, fit, moves, panelsFor } from '../panels';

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

  it('however a picture moves and turns in any panel of any screen, no edge of it is ever seen, and it is never quite straight', () => {
    for (const [W, H] of SCREENS) for (const p of panelsFor(W, H)) {
      const line = cut(p, W, H, 12, 5, 3), xs = line.map(q => q[0]), ys = line.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), bw = Math.max(...xs) - x0, bh = Math.max(...ys) - y0;
      for (const [hx, hy] of [[0.37, 0.37], [0.5, 0.5], [0.54, 0.57], [0.25, 0.75]] as const) for (let way = 0; way < 1; way += 0.0625) for (const near of [0, 1]) for (const turn of [0.1, 0.4, 0.6, 0.9]) {
        const f = fit(1400 / 900, hx, hy, bw, bh, p.eye[0] * W - x0, p.eye[1] * H - y0, SPARE), [a, b] = moves(bw, bh, way, near, turn), ox = f.left + hx * f.width, oy = f.top + hy * f.height;
        for (let t = 0; t <= 1; t += 0.25) {
          const m = (k: 'x' | 'y' | 'scale' | 'turn'): number => a[k] + (b[k] - a[k]) * t, r = (m('turn') * Math.PI) / 180;
          expect(Math.abs(m('turn'))).toBeGreaterThan(0.2);
          // Each corner of the panel, seen from the picture, lies inside the picture.
          for (const [cx, cy] of [[0, 0], [bw, 0], [0, bh], [bw, bh]] as const) {
            const dx = (cx - ox - m('x')) / m('scale'), dy = (cy - oy - m('y')) / m('scale'), ux = dx * Math.cos(r) + dy * Math.sin(r) + hx * f.width, uy = -dx * Math.sin(r) + dy * Math.cos(r) + hy * f.height;
            expect(ux >= -0.5 && uy >= -0.5 && ux <= f.width + 0.5 && uy <= f.height + 0.5, `${W}x${H} way ${way} near ${near} turn ${turn} at ${t}: ${ux.toFixed(1)},${uy.toFixed(1)} of ${f.width.toFixed(0)}x${f.height.toFixed(0)}`).toBe(true);
          }
        }
      }
    }
    expect(drift(900, 500, 0.1, 0, 0.1)[0]).toMatch(/^translate\(.*px\) scale\(1\) rotate\(-?0\.\d+deg\)$/);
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
