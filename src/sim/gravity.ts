// How strongly things are pulled down in a round. Like the wind it follows from the match alone, so it is never stored or sent.

import { CORE_AIR_PUSH, GRAVITIES, GRAVITY } from './constants';
import type { GravityRow } from './constants';
import { hash3 } from './fixed';
import type { GravityId, MatchState } from './types';

/** The row of a gravity; the normal one for a name that nobody knows. */
export function gravityRow(id: GravityId | undefined): GravityRow {
  return GRAVITIES.find((g) => g.id === id) ?? GRAVITIES[0]!;
}

/** What pulls in a round, as a share of the normal gravity. Missions always have the normal one. */
export function pullOf(state: Pick<MatchState, 'gravity' | 'seed' | 'round' | 'mission'>, round = state.round): number {
  if (state.gravity === undefined || state.mission !== undefined) return 1;
  const { shares, by } = gravityRow(state.gravity);
  const n = shares.length;
  const last = Math.max(1, round);
  if (by === 'round') return shares[Math.min(n, last) - 1]!;
  // From one round to the next it moves on by 1 to n - 1 places in a ring, so it always changes.
  let at = hash3(state.seed, 1, 78) % n;
  for (let r = 2; r <= last; r++) at = (at + 1 + (hash3(state.seed, r, 78) % (n - 1))) % n;
  return shares[at]!;
}

/** How strongly a Core that is out can push itself to a side in the air: always less than gravity, or it would creep up walls that it is steered against. */
export const corePush = (gravity: number): number => CORE_AIR_PUSH * Math.min(1, gravity / GRAVITY);

/** The same as an acceleration, for `World.gravity` and everything that reckons with a fall. */
export function gravityOf(state: Pick<MatchState, 'gravity' | 'seed' | 'round' | 'mission'>, round = state.round): number {
  return GRAVITY * pullOf(state, round);
}
