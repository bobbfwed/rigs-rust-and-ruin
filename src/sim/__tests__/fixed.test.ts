import { describe, expect, it } from 'vitest';
import { atan2Deg, cosDeg, hash3, makeRng, noise2, rngFloat, rngInt, rngRange, sinDeg } from '../fixed';

describe('sine and cosine table', () => {
  it('agrees with the real functions to 14 digits at every whole degree', () => {
    for (let d = -720; d <= 720; d++) {
      expect(Math.abs(sinDeg(d) - Math.sin((d * Math.PI) / 180))).toBeLessThan(1e-14);
      expect(Math.abs(cosDeg(d) - Math.cos((d * Math.PI) / 180))).toBeLessThan(1e-14);
    }
  });

  it('is exact where it matters and symmetric', () => {
    expect(sinDeg(0)).toBe(0);
    expect(sinDeg(90)).toBe(1);
    expect(sinDeg(180)).toBe(0);
    expect(sinDeg(270)).toBe(-1);
    expect(cosDeg(90)).toBe(0);
    expect(cosDeg(180)).toBe(-1);
    for (let d = 0; d < 360; d++) expect(sinDeg(d) + sinDeg(-d)).toBe(0);
  });

  it('finds the whole degree of a direction', () => {
    for (let d = 0; d < 360; d++) expect(atan2Deg(sinDeg(d) * 7, cosDeg(d) * 7)).toBe(d);
  });
});

describe('seeded random numbers', () => {
  it('give these exact values (they must never change between engines or versions)', () => {
    const r = makeRng(12345);
    expect([rngInt(r), rngInt(r), rngInt(r)]).toEqual([4207900869, 1317490944, 2079646450]);
    expect(hash3(1, 2, 3)).toBe(hash3(1, 2, 3));
  });

  it('stay in range and repeat for the same seed', () => {
    const a = makeRng(7);
    const b = makeRng(7);
    for (let i = 0; i < 1000; i++) {
      const f = rngFloat(a);
      expect(f).toBe(rngFloat(b));
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
      const n = rngRange(a, -3, 3);
      expect(n).toBe(rngRange(b, -3, 3));
      expect(n).toBeGreaterThanOrEqual(-3);
      expect(n).toBeLessThanOrEqual(3);
    }
  });

  it('smooth noise stays between -1 and 1', () => {
    for (let i = 0; i < 2000; i++) {
      const v = noise2(i * 0.37, i * 0.91, 5);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
  });
});
