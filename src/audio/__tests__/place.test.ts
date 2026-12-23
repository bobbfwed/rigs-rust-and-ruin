import { describe, expect, it } from 'vitest';
import { DEAF, OPEN, hear, heard } from '../place';

const cam = { x: 1000, y: 500, k: 1, w: 1400 };
const at = (x: number, y: number, ear = cam): ReturnType<typeof heard> => ({ ...hear(ear, x, y, heard()) });

describe('distance and side', () => {
  it('is loud, bright and at once in the middle of the picture', () => {
    const h = at(1000, 500);
    expect(h.gain).toBeCloseTo(1, 1);
    expect(h.cutoff).toBeGreaterThan(OPEN * 0.95);
    expect(h.pan).toBe(0);
    expect(h.delay).toBe(0);
  });
  it('gets quieter, duller and later with distance, without a jump at the edge of the picture', () => {
    let last = at(1000, 500);
    for (let d = 50; d < 6000; d += 50) {
      const h = at(1000 + d, 500);
      expect(h.gain).toBeLessThanOrEqual(last.gain);
      expect(last.gain - h.gain).toBeLessThan(0.12);
      expect(h.cutoff).toBeLessThanOrEqual(last.cutoff);
      expect(h.delay).toBeGreaterThanOrEqual(last.delay);
      last = h;
    }
    expect(last.gain).toBeLessThan(0.06);
    expect(last.cutoff).toBeLessThan(600);
    expect(at(1000 + 700 + DEAF + 1, 500).gain).toBe(0);
  });
  it('puts things on their side, never on one ear alone', () => {
    expect(at(1400, 500).pan).toBeGreaterThan(0.2);
    expect(at(600, 500).pan).toBeCloseTo(-at(1400, 500).pan);
    expect(at(-50000, 500).pan).toBe(-0.8);
  });
  it('is a little quieter seen from far away, but never a whisper', () => {
    const wide = at(1000, 500, { ...cam, k: 0.1 }).gain;
    expect(wide).toBeLessThan(at(1000, 500).gain);
    expect(wide).toBeGreaterThanOrEqual(0.4);
  });
});
