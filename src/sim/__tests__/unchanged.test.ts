// Matches as they were before the campaign existed. Missions share the code of a live battle, and nothing of them may show in a match: these
// hashes were taken from the sources of version 0.1.9, before the first line of a mission was written.
//
// Whoever changes the rules or the physics of a match on purpose changes these hashes, too. Then: make sure that it was on purpose, and write
// the new ones here (the test prints them).
// 2026-12-29: three of the four are new, because a loose Core moves differently since then (it jumps and rolls further, and passes through rigs).
// The second match has no loose Core and is still that of 0.1.9: nothing else has changed.
// 2026-12-30: the same three are new again, because wheels no longer sink into thin ground, and struts and cradles climb over the rim of a gap.
// (That small crumbs of shot ground fall changes none of them.)
// 2026-12-31: all four are new, because every rig is balanced all the time.
import { describe, expect, it } from 'vitest';
import { fuzzMatch } from '../fuzz';

const BEFORE = [
  { what: 'planned', seed: 503, map: 'quarry', seats: 4, hash: '1a0d26f12822c12e' },
  { what: 'planned, in teams', seed: 505, map: 'terraces', seats: 2, hash: '7019764fc9a158cc' },
  { what: 'live', seed: 510, map: 'shelf', seats: 3, hash: '60317ff43375bd42' },
  { what: 'live, in teams', seed: 511, map: 'quarry', seats: 4, hash: '09f82a9c1346769e' },
];

describe('a match without a mission', () => {
  for (const { what, seed, map, seats, hash } of BEFORE) {
    it(`ends as it always has: ${what}`, () => { expect(fuzzMatch(seed, map, seats, 2).hash).toBe(hash); }, 60000);
  }
});
