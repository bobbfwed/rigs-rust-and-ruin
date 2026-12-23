import { describe, expect, it } from 'vitest';
import { fuzzMatches } from './fuzzMatches';

describe('random plans, part b', () => {
  it('50 matches: nothing throws, no number goes wrong, money never runs below zero, and every battle repeats', () => {
    const got = fuzzMatches(1, 50);
    // The run was worth something: battles were fought, and some plans were refused.
    expect(got.battles).toBeGreaterThan(80);
    expect(got.refused).toBeGreaterThan(3);
  }, 240000);
});
