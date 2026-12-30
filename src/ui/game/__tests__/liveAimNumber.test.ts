import { describe, expect, it } from 'vitest';
import { drawLiveAim } from '../liveAim';

/** Where the number of the power is written, for a gun at x, y that aims at this angle. */
function number(x: number, y: number, angle: number, small: boolean): { x: number; y: number } {
  let at = { x: NaN, y: NaN };
  const known: Record<string, unknown> = {
    measureText: (): object => ({ width: 30 }),
    createLinearGradient: (): object => ({ addColorStop: (): void => {} }),
    fillText: (_: string, tx: number, ty: number): void => { at = { x: tx, y: ty }; },
  };
  const g = new Proxy(known, { get: (t, k: string): unknown => t[k] ?? ((): void => {}), set: (): boolean => true }) as unknown as CanvasRenderingContext2D;
  drawLiveAim(g, { x, y, angle, wanted: angle, mid: angle, half: 360, power: 70, ready: 1, small, words: false, W: 844, H: 390 });
  return at;
}

describe('the number at the arrow of the aim', () => {
  it('stays below the bar at the top of a phone, and off the arrow', () => {
    for (const angle of [45, 60, 90, 120, 135]) {
      const n = number(400, 115, angle, true);
      expect(n.y - 11).toBeGreaterThan(50);
      const tip = 400 + Math.cos((angle * Math.PI) / 180) * 111;
      expect(Math.abs(n.x - tip)).toBeGreaterThan(21 + 12);
    }
  });
  it('stands beyond the tip where there is room', () => {
    const n = number(400, 300, 90, true);
    expect(n.x).toBeCloseTo(400);
    expect(n.y).toBeLessThan(300 - 111);
  });
});
