// The run shared by fuzz-a to fuzz-d (four files, so that they run side by side): 200 short matches of random
// legal and illegal plans. What is checked is in ../fuzz.ts; `node tools/match.mjs --fuzz=N` plays longer ones.
import { fuzzMatch } from '../fuzz';
import { GAME_MAPS } from '../maps';

export function fuzzMatches(part: number, matches: number): { battles: number; refused: number } {
  const sum = { battles: 0, refused: 0 };
  for (let i = 0; i < matches; i++) {
    const map = GAME_MAPS[(i + part) % GAME_MAPS.length]!.id;
    const got = fuzzMatch(9000 + part * 1000 + i, map, 2 + (i % 5 === 0 ? 6 : i % 3), 2, 300);
    sum.battles += got.battles;
    sum.refused += got.refused;
  }
  return sum;
}
