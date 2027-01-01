// The rules as the session layer sees them: the functions of the table in docs/architecture.md, plus
// the bots' plans. Generic over the battle object, which only the rules look into. Everything the
// session knows about the game goes through this interface.

import type { BuildOp, LiveAct, LiveInput, MatchSetup, MatchState, Plan, Result, Rig } from '../sim/types';
import { TICK_RATE } from '../sim/types';
import type { MissionResult } from '../sim/missions/types';
import type { BotLevel } from './botLevels';

export interface GameRules<B = unknown> {
  createMatch(setup: MatchSetup): MatchState;
  /** A mission of the campaign, by its id: seat 0 is the player, all others are bot seats whose `liveBot` behaves as the mission says. */
  createMission?(id: string): MatchState;
  /** The names of its rigs by seat ('' for the player), and what came, or would come now, of a try at it. */
  missionNames?(state: MatchState): string[];
  missionResult?(battle: B): MissionResult;
  applyBuild(state: MatchState, seat: number, ops: readonly BuildOp[]): Result<Rig>;
  /** Judges a plan from outside and rebuilds it from known fields. `plan` may be anything. */
  checkPlan(state: MatchState, seat: number, plan: unknown): Result<Plan>;
  /** `plans[seat]`, or null for a rig that only stands there. Neither argument is changed. */
  startCombat(state: MatchState, plans: readonly (Plan | null)[]): B;
  stepCombat(battle: B): void;
  combatDone(battle: B): boolean;
  /** The full length of the battle that follows `state`; it may end sooner, or a moment later. */
  combatTicks(state: MatchState): number;
  /** A live act from outside: rebuilt from known fields, or null when it is none. */
  readLive(raw: unknown): LiveAct | null;
  /** The act counts from the start of its tick (or of the next one, if that has passed). In the order given. */
  giveLive(battle: B, input: LiveInput): void;
  /** The state after the battle: the planning phase of the next round, or a match that is over. */
  finishCombat(battle: B): MatchState;
  hashState(state: MatchState): string;
  botPlan(state: MatchState, seat: number, level: BotLevel): Plan;
  /** The same plan, worked out in short steps: for rules whose bots think for long. */
  planSteps?(state: MatchState, seat: number, level: BotLevel): Generator<void, Plan>;
  /** A bot that drives and fires by hand in a live battle. */
  liveBot?(seat: number, level: BotLevel): LivePilot<B>;
  /** One rig alone ahead of the battle, for the picture of its player only (aheadRun.ts). */
  ahead?: AheadRules<B>;
}

export interface AheadRules<B = unknown> {
  /** The rig of a seat and those of `seats` (itself among them) as they are now in the battle, as a battle of their own; null if it has none. Never changes `battle`. */
  start(battle: B, seat: number, seats: readonly number[]): B | null;
  /** The same rigs once more as they are now. */
  take(ahead: B, battle: B): void;
  /** Which seats belong in it now: whoever the own rig could touch. */
  company(battle: B, ahead: B | null, seat: number): number[];
  step(ahead: B): void;
  /** Equal numbers: the rig is the same in both. NaN when it is lost. */
  mark(battle: B, seat: number): number;
}

/** Asked once per tick of the battle on the host's page. */
export interface LivePilot<B = unknown> { think(battle: B): LiveAct[] }

/** A battle that is not over after this many ticks is stopped where it is (a safety net: 2 minutes). */
export const MAX_BATTLE_TICKS = 120 * TICK_RATE;

export interface BattleResult { state: MatchState; hash: string; ticks: number }

/**
 * Hands over the live acts due before the step that follows `ticks` finished ones, from place `next` of the
 * list on. Returns the next place. Every browser does it here and only then, never earlier: whatever the
 * rules make of an act, they learn of it at the same moment everywhere.
 */
export function giveDue<B>(rules: GameRules<B>, battle: B, live: readonly LiveInput[], next: number, ticks: number): number {
  let i = next;
  for (; i < live.length && live[i]!.tick <= ticks; i++) {
    const { tick, seat, act: raw } = live[i]!;
    const act = rules.readLive(raw);
    if (act) rules.giveLive(battle, { tick, seat, act });
  }
  return i;
}

/** Run a whole battle at once, without showing it. */
export function runBattle<B>(rules: GameRules<B>, before: MatchState, plans: readonly (Plan | null)[], live: readonly LiveInput[] = []): BattleResult {
  const battle = rules.startCombat(before, plans);
  let ticks = 0, next = 0;
  while (!rules.combatDone(battle) && ticks < MAX_BATTLE_TICKS) {
    next = giveDue(rules, battle, live, next, ticks);
    rules.stepCombat(battle);
    ticks++;
  }
  const state = rules.finishCombat(battle);
  return { state, hash: rules.hashState(state), ticks };
}
