// Teams: who belongs together. Without teams everybody is a side of their own.

import type { MatchState } from './types';

/** The team of a seat, or the seat itself if everybody plays for themselves. */
export function teamOf(state: MatchState, seat: number): number {
  return state.teams ? state.teams[seat] ?? -1 : seat;
}

/** Whether two seats are in the same team (or are the same seat). */
export function allied(state: MatchState, a: number, b: number): boolean {
  return a === b || (state.teams !== undefined && state.teams[a] !== undefined && state.teams[a] === state.teams[b]);
}

/** Whether the match is over and this seat, or its team, has won it. */
export function wonBy(state: MatchState, seat: number): boolean {
  if (!state.over || seat < 0) return false;
  return state.teams ? state.winnerTeam !== undefined && state.winnerTeam >= 0 && state.teams[seat] === state.winnerTeam : state.winner === seat;
}
