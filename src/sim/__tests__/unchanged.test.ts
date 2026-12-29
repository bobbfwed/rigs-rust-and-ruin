// Matches as they were before the campaign existed. Missions share the code of a live battle, and nothing of them may show in a match: these
// hashes were taken from the sources of version 0.1.9, before the first line of a mission was written.
//
// Whoever changes the rules or the physics of a match on purpose changes these hashes, too. Then: make sure that it was on purpose, and write
// the new ones here (the test prints them).
import { describe, expect, it } from 'vitest';
import { fuzzMatch } from '../fuzz';

const BEFORE = [
  { what: 'planned', seed: 503, map: 'quarry', seats: 4, hash: '8817cb88c30ce447' },
  { what: 'planned, in teams', seed: 505, map: 'terraces', seats: 2, hash: '0969688c04633fde' },
  { what: 'live', seed: 510, map: 'shelf', seats: 3, hash: '00ab35bd63feea6f' },
  { what: 'live, in teams', seed: 511, map: 'quarry', seats: 4, hash: '4628689c48d4030a' },
];

describe('a match without a mission', () => {
  for (const { what, seed, map, seats, hash } of BEFORE) {
    it(`ends as it always has: ${what}`, () => { expect(fuzzMatch(seed, map, seats, 2).hash).toBe(hash); }, 60000);
  }
});
