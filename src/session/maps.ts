// The maps the host can choose: the list of the simulation. The id goes to GameRules.createMatch as
// MatchSetup.map.

import { GAME_MAPS } from '../sim/maps';

export interface MapInfo { id: string; name: string; note: string }

/** How a map shrinks (PLAN.md 2.4), for players who choose one. */
const NOTES = {
  storm: 'A wall of rust closes in from both sides.',
  crumble: 'The outer ground breaks off, round after round.',
  flood: 'The water rises.',
  none: 'Large, and does not shrink until late.',
} as const;

/** Where a map has more to say than that. */
const OWN_NOTES: Readonly<Record<string, string>> = {
  longgorge: 'Two countries full of tunnels. The storm ends in the canyon between them.',
  yard: 'Open towers over nothing, joined by bridges. The outer towers fall first.',
  hollow: 'A thin crust over caves. The water fills the caves first, and only the hill in the middle stays dry.',
};

export const MAPS: readonly MapInfo[] = GAME_MAPS.map((m) => ({ id: m.id, name: m.name, note: OWN_NOTES[m.id] ?? NOTES[m.ruin] }));

export function isMapId(x: unknown): x is string {
  return MAPS.some(m => m.id === x);
}

export function mapName(id: string): string {
  return MAPS.find(m => m.id === id)?.name ?? id;
}
