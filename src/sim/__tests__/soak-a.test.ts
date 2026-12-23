import { describe, expect, it } from 'vitest';
import { soak } from './soak';

describe('soak, first half', () => {
  it('500 random rigs thrown on random ground, blasted and shot at: every number stays a number', () => {
    const got = soak(1001, 63);
    expect(got.rigs).toBe(504);
    // The run really was violent.
    expect(got.broken).toBeGreaterThan(2000);
    expect(got.holes).toBeGreaterThan(100);
    expect(got.lost).toBeGreaterThan(5);
  }, 120000);
});
