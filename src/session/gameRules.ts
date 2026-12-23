// The real rules for the session: the simulation, and the bots.

import { LiveBot } from '../bots/live';
import { botPlan, planSteps } from '../bots/simple';
import {
  applyBuild, checkPlan, combatDone, combatTicks, createMatch, finishCombat, giveLive, hashState, readLive, startCombat, stepCombat,
} from '../sim/index';
import type { Combat } from '../sim/index';
import type { GameRules } from './rules';

export const gameRules: GameRules<Combat> = {
  createMatch, applyBuild, checkPlan, startCombat, stepCombat, combatDone, combatTicks, readLive, giveLive, finishCombat, hashState, botPlan, planSteps,
  liveBot: (seat, level) => new LiveBot(seat, level),
};
