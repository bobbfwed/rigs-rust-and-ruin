// The simulation's public face. The session, the interface and the bots use only what is listed here
// (drawing also reads the physics arrays of `Combat.world`, described at the top of physics.ts).

// A match.
export { createMatch, finishCombat, hashState, incomeForecast, roundPay } from './match';
export type { Income } from './match';
export { flies, fuelMost, fuelNow, startCombat, stepCombat, combatDone, combatTicks, standing } from './combat';

// The gravity of a round.
export { gravityOf, gravityRow, pullOf } from './gravity';

// Missions of the campaign.
export { MISSIONS, addMission, mapIdOf, missionById, missionOf, roundOf } from './missions/index';
export { CAN_R, COG_R, LAMP_R, MINE_R, PLAYER, ZONE_TICKS, createMission, mindOf, missionResult, rigOfSpec } from './mission';
export type { MissionRun, ThingRun } from './mission';
export { missionFaults } from './missionFaults';
export type { Challenge, FoeDef, Goal, Mind, MissionDef, MissionResult, RigSpec, ThingDef, Zone } from './missions/types';

// What players do while a battle runs.
export { autoOn, coreState, giveLive, guardLeft, jumpReady, levelReady, levelling, loaded } from './combat';
export { readLive } from './live';

// Teams.
export { allied, teamOf, wonBy } from './teams';

export type { Combat, CombatOptions, Guard } from './combat';

// The own rig ahead of a battle that waits for the host: only for the picture and the hands.
export { Overlay, aheadOf, companyOf, rigMark, shellWay, stepAhead, takeOver } from './ahead';

// Jump fuel and flying.
export { flightOf, fuelCost, fuelTank } from './fuel';
export type { FlightOf } from './fuel';

// Who sees whom, in the dark.
export { seesNow, sightRange, whereabouts } from './sight';
export type { Whereabouts } from './sight';

// Building.
export { applyBuild, beamLength, beamLimit, beamPrice, buildRules, canBeam, forSale, inStock, coreMendCost, Draft, GEAR_NAMES, TUNE_NAMES, gearOf, insideReach, liesOn, mendOps, partName, partPrice, rigWorth, splitOps, splitPoints, tuneCost, tuned } from './build';
export type { BuildRules } from './build';
export { cradleKeys, restLoads } from './physics';
export type { RestResult } from './physics';

// Plans.
export { checkPlan, inArc, swungOver, turnBetween, wholeAngle } from './plan';
export type { PlanCheck } from './plan';
export { aimPath, rehearse, rehearseSteps, runSteps, shellPath, standUp, standUpSteps, startRehearsal } from './rehearse';
export type { Aim, Rehearsal, ShotPath } from './rehearse';

// The map and the tables.
export { groundOf } from './ground';
export { GAME_MAPS, mapById } from './maps';
export { middleX, safeArea } from './ruin';
export type { MapPiece } from './terrain';
export * from './constants';
export * from './types';
