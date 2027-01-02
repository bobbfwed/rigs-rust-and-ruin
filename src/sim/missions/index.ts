// The missions of the campaign, in order. Data only: the rules are in ../mission.ts. A new mission is a file of its own
// beside this one and a line in the list.

import { mission as s1m01 } from './s1m01';
import { mission as s1m02 } from './s1m02';
import { mission as s1m03 } from './s1m03';
import { mission as s1m04 } from './s1m04';
import { mission as s1m05 } from './s1m05';
import { mission as s1m06 } from './s1m06';
import { mission as s1m07 } from './s1m07';
import { mission as s1m08 } from './s1m08';
import { mission as s1m09 } from './s1m09';
import { mission as s1m10 } from './s1m10';
import { mission as s1m11 } from './s1m11';
import { mission as s1m12 } from './s1m12';
import { mission as s1m13 } from './s1m13';
import { mission as s1m14 } from './s1m14';
import { mission as s1m15 } from './s1m15';
import { mission as s2m01 } from './s2m01';
import { mission as s2m02 } from './s2m02';
import { mission as s2m03 } from './s2m03';
import { mission as s2m04 } from './s2m04';
import { mission as s2m05 } from './s2m05';
import { mission as s2m06 } from './s2m06';
import { mission as s2m07 } from './s2m07';
import { mission as s2m08 } from './s2m08';
import { mission as s2m09 } from './s2m09';
import { mission as s2m10 } from './s2m10';
import { mission as s2m11 } from './s2m11';
import { mission as s2m12 } from './s2m12';
import { mission as s2m13 } from './s2m13';
import { mission as s2m14 } from './s2m14';
import { mission as s2m15 } from './s2m15';
import { mission as s3m01 } from './s3m01';
import { mission as s3m02 } from './s3m02';
import { mission as s3m03 } from './s3m03';
import { mission as s3m04 } from './s3m04';
import { mission as s3m05 } from './s3m05';
import { mission as s3m06 } from './s3m06';
import { mission as s3m07 } from './s3m07';
import { mission as s3m08 } from './s3m08';
import { mission as s3m09 } from './s3m09';
import { mission as s3m10 } from './s3m10';
import { mission as s3m11 } from './s3m11';
import { mission as s3m12 } from './s3m12';
import { mission as s3m13 } from './s3m13';
import { mission as s3m14 } from './s3m14';
import { mission as s3m15 } from './s3m15';
import { mission as s4m01 } from './s4m01';
import { mission as s4m02 } from './s4m02';
import { mission as s4m03 } from './s4m03';
import { mission as s4m04 } from './s4m04';
import { mission as s4m05 } from './s4m05';
import { mission as s4m06 } from './s4m06';
import { mission as s4m07 } from './s4m07';
import { mission as s4m08 } from './s4m08';
import { mission as s4m09 } from './s4m09';
import { mission as s4m10 } from './s4m10';
import { mission as s4m11 } from './s4m11';
import { mission as s4m12 } from './s4m12';
import { mission as s4m13 } from './s4m13';
import { mission as s4m14 } from './s4m14';
import { mission as s4m15 } from './s4m15';
import type { MapDef } from '../terrain';
import type { MatchState } from '../types';
import type { MissionDef } from './types';

export const MISSIONS: readonly MissionDef[] = [
  s1m01, s1m02, s1m03, s1m11, s1m04, s1m05, s1m12, s1m06, s1m13, s1m07, s1m08, s1m14, s1m09, s1m15, s1m10,
  s2m01, s2m02, s2m11, s2m03, s2m04, s2m05, s2m12, s2m09, s2m13, s2m08, s2m14, s2m06, s2m07, s2m15, s2m10,
  s3m03, s3m07, s3m11, s3m06, s3m01, s3m13, s3m05, s3m12, s3m04, s3m02, s3m14, s3m08, s3m09, s3m15, s3m10,
  s4m01, s4m02, s4m03, s4m04, s4m05, s4m06, s4m07, s4m08, s4m09, s4m10, s4m11, s4m12, s4m13, s4m14, s4m15,
];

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
