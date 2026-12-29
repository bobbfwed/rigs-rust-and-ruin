// The missions of the campaign, in order. Data only: the rules are in ../mission.ts. A new mission is a file of its own
// beside this one and a line in the list.

import type { MapDef } from '../terrain';
import type { MatchState } from '../types';
import { mission as s1m01 } from './s1m01';
import { mission as s1m05 } from './s1m05';
import type { MissionDef } from './types';

export const MISSIONS: readonly MissionDef[] = [s1m01, s1m05];

const byId = new Map<string, MissionDef>(MISSIONS.map((m) => [m.id, m]));
const maps = new Map<string, MapDef>();

/** The mission with this id, or undefined. */
export function missionById(id: string): MissionDef | undefined {
  return byId.get(id);
}

/**
 * Lets `createMission` find a mission that is not in the list: for tests, and for trying out a draft. An id stands for one mission as long
 * as the program runs, because its ground is remembered by it: a changed draft needs a new id.
 */
export function addMission(def: MissionDef): MissionDef {
  const old = byId.get(def.id);
  if (old && old !== def) throw new Error(`There is a mission ${def.id} already.`);
  byId.set(def.id, def);
  return def;
}

/** The mission that a state belongs to; undefined for a match. */
export function missionOf(state: Pick<MatchState, 'mission'>): MissionDef | undefined {
  if (state.mission === undefined) return undefined;
  const def = byId.get(state.mission);
  if (!def) throw new Error(`There is no mission ${state.mission}.`);
  return def;
}

/**
 * The round that counts for everything the rules draw by lot or make harder from round to round. In a mission `MatchState.round` only counts the
 * tries, and every try is to be the same.
 */
export function roundOf(state: Pick<MatchState, 'mission' | 'round'>): number {
  return state.mission === undefined ? state.round : 1;
}

/** The map of a mission has the id `m-` and that of the mission. */
export const mapIdOf = (mission: string): string => `m-${mission}`;

/** The map with such an id, for `mapById`; undefined for any other. */
export function missionMap(id: string): MapDef | undefined {
  const known = maps.get(id);
  if (known) return known;
  const def = id.startsWith('m-') ? byId.get(id.slice(2)) : undefined;
  if (!def) return undefined;
  const map: MapDef = { id, name: def.title, w: def.map.w, h: def.map.h, ruin: def.map.ruin?.kind ?? 'none', pieces: def.map.pieces, starts: [def.start.x, def.start.y] };
  maps.set(id, map);
  return map;
}
