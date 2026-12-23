import { describe, expect, it } from 'vitest';
import { soak } from './soak';

// Four files, so that they run side by side: 384 rigs in all.
describe('soak, second quarter', () => {
  it('96 random rigs thrown on random ground, blasted and shot at: every number stays a number', () => {
    const got = soak(77002, 12);
    expect(got.rigs).toBe(96);
    // The run really was violent.
    expect(got.broken).toBeGreaterThan(350);
    expect(got.holes).toBeGreaterThan(18);
    expect(got.lost).toBeGreaterThan(0);
  }, 120000);
});
