// The real rules for the session: the simulation, and the plans of the bots.

import { botPlan, planSteps } from '../bots/simple';
import {
  applyBuild, checkPlan, combatDone, createMatch, finishCombat, hashState, startCombat, stepCombat,
} from '../sim/index';
import type { Combat } from '../sim/index';
import type { GameRules } from './rules';

export const gameRules: GameRules<Combat> = {
  createMatch, applyBuild, checkPlan, startCombat, stepCombat, combatDone, finishCombat, hashState, botPlan, planSteps,
};
