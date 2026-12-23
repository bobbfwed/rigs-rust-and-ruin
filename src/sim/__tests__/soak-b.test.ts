import { describe, expect, it } from 'vitest';
import { soak } from './soak';

// Four files, so that they run side by side: 1008 rigs in all.
describe('soak, second quarter', () => {
  it('256 random rigs thrown on random ground, blasted and shot at: every number stays a number', () => {
    const got = soak(77002, 32);
    expect(got.rigs).toBe(256);
    // The run really was violent.
    expect(got.broken).toBeGreaterThan(1000);
    expect(got.holes).toBeGreaterThan(50);
    expect(got.lost).toBeGreaterThan(2);
  }, 120000);
});
