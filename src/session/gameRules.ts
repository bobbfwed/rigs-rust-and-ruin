// The real rules for the session: the simulation, and the bots.

import { SeatPilot } from '../bots/minds';
import { botPlan, planSteps } from '../bots/simple';
import {
  aheadOf, applyBuild, checkPlan, combatDone, combatTicks, createMatch, createMission, finishCombat, giveLive, hashState, missionOf, companyOf, missionResult, readLive, rigMark, startCombat, stepAhead, stepCombat, takeOver,
} from '../sim/index';
import type { Combat, Plan } from '../sim/index';
import type { GameRules } from './rules';

/** In a mission the rigs of the others are as the mission has them. */
const nothing = (): Plan => ({ build: [], orders: [] });

export const gameRules: GameRules<Combat> = {
  createMatch, createMission, applyBuild, checkPlan, startCombat, stepCombat, combatDone, combatTicks, readLive, giveLive, finishCombat, hashState, missionResult,
  missionNames: (state) => ['', ...(missionOf(state)?.foes ?? []).map((f) => f.name)],
  botPlan: (state, seat, level) => (state.mission === undefined ? botPlan(state, seat, level) : nothing()),
  *planSteps(state, seat, level) { return state.mission === undefined ? yield* planSteps(state, seat, level) : nothing(); },
  liveBot: (seat, level) => new SeatPilot(seat, level),
  ahead: { start: aheadOf, take: takeOver, company: companyOf, step: stepAhead, mark: rigMark },
};
