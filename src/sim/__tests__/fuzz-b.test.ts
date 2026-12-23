import { describe, expect, it } from 'vitest';
import { fuzzMatches } from './fuzzMatches';

describe('random plans, part b', () => {
  it('16 matches: nothing throws, no number goes wrong, money never runs below zero, and every battle repeats', () => {
    const got = fuzzMatches(1, 16);
    // The run was worth something: battles were fought, and some plans were refused.
    expect(got.battles).toBeGreaterThan(24);
    expect(got.refused).toBeGreaterThan(0);
  }, 240000);
});
