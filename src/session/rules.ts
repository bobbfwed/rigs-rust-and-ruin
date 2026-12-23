// The rules as the session layer sees them: the functions of the table in docs/architecture.md, plus
// the bots' plans. Generic over the battle object, which only the rules look into. Everything the
// session knows about the game goes through this interface.

import type { BuildOp, MatchSetup, MatchState, Plan, Result, Rig } from '../sim/types';
import { TICK_RATE } from '../sim/types';
import type { BotLevel } from './botLevels';

export interface GameRules<B = unknown> {
  createMatch(setup: MatchSetup): MatchState;
  applyBuild(state: MatchState, seat: number, ops: readonly BuildOp[]): Result<Rig>;
  /** Judges a plan from outside and rebuilds it from known fields. `plan` may be anything. */
  checkPlan(state: MatchState, seat: number, plan: unknown): Result<Plan>;
  /** `plans[seat]`, or null for a rig that only stands there. Neither argument is changed. */
  startCombat(state: MatchState, plans: readonly (Plan | null)[]): B;
  stepCombat(battle: B): void;
  combatDone(battle: B): boolean;
  /** The state after the battle: the planning phase of the next round, or a match that is over. */
  finishCombat(battle: B): MatchState;
  hashState(state: MatchState): string;
  botPlan(state: MatchState, seat: number, level: BotLevel): Plan;
  /** The same plan, worked out in short steps: for rules whose bots think for long. */
  planSteps?(state: MatchState, seat: number, level: BotLevel): Generator<void, Plan>;
}

/** A battle that is not over after this many ticks is stopped where it is (a safety net: 2 minutes). */
export const MAX_BATTLE_TICKS = 120 * TICK_RATE;

export interface BattleResult { state: MatchState; hash: string; ticks: number }

/** Run a whole battle at once, without showing it. */
export function runBattle<B>(rules: GameRules<B>, before: MatchState, plans: readonly (Plan | null)[]): BattleResult {
  const battle = rules.startCombat(before, plans);
  let ticks = 0;
  while (!rules.combatDone(battle) && ticks < MAX_BATTLE_TICKS) { rules.stepCombat(battle); ticks++; }
  const state = rules.finishCombat(battle);
  return { state, hash: rules.hashState(state), ticks };
}
