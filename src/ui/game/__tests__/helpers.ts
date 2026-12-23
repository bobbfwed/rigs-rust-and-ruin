import { createMatch } from '../../../sim/index';
import type { MatchState } from '../../../sim/index';

/** A match of two (or more) in its first round, by the real rules. */
export function testMatch(seats = 2): MatchState {
  return createMatch({ map: 'terraces', seed: 5, seats });
}
