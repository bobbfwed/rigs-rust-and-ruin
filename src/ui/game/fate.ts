// How a plan ends for the own rig, as far as its rehearsal can tell: safe, in the ruin, at a drop, or off the
// map; and what would help.

import type { Ruin } from '../../sim/index';
import { distanceText } from './aimInfo';
import type { Threat } from './aimInfo';
import type { End } from './track';

export type Fate = 'safe' | 'storm' | 'breaks' | 'water' | 'drop' | 'fell';

/** Where a rig is at the end: from its left to its right side, and its lowest point. */
export interface Place { x0: number; x1: number; bottom: number }

/** `drop`: whether there is nothing close under the ground beside this place. */
export function fateOf(ruin: Ruin, p: Place, lost: End['lost'], drop: (x: number, y: number) => boolean): Fate {
  if (lost === 'fell') return 'fell';
  const n = ruin.next;
  if (p.bottom > n.floor) return 'water';
  if (p.x0 < n.left || p.x1 > n.right) return ruin.kind === 'crumble' ? 'breaks' : 'storm';
  return drop(p.x0 - 30, p.bottom) || drop(p.x1 + 30, p.bottom) ? 'drop' : 'safe';
}

const ENDS: Readonly<Record<Exclude<Fate, 'safe'>, string>> = {
  storm: 'ends in the storm', breaks: 'ends where the ground breaks off', water: 'ends in the water', drop: 'ends at the edge of a drop', fell: 'falls off the map',
};
const LEAVES: Readonly<Partial<Record<Fate, string>>> = { storm: 'leaves you in the storm', breaks: 'leaves you where the ground breaks off', water: 'leaves you in the water', fell: 'takes you off the map' };

export interface Warning { text: string; bad: boolean; dir: -1 | 0 | 1; detail: string }

/** How far a rig that started in the ruin's way has come toward safety. */
export function progress(t: Threat, start: Place, end: Place): number {
  return Math.round(t.dir === 0 ? start.bottom - end.bottom : t.dir > 0 ? end.x0 - start.x0 : start.x1 - end.x1);
}

/**
 * The one warning over the picture. `threat`: the ruin reaches the place where the rig stands. `fate`, `got`: how
 * the plan as it is ends, and how far it comes; null while that is not known. `moves`: it does move at all.
 */
export function warningOf(threat: Threat | null, fate: Fate | null, got: number, moves: boolean, detail: string): Warning | null {
  if (!threat) {
    if (fate === null || fate === 'safe' || fate === 'drop') return null;
    return { text: fate === 'fell' ? 'This plan takes you off the map' : `This plan ${ENDS[fate]}`, bad: true, dir: 0, detail: '' };
  }
  if (!moves || fate === null) return { text: threat.text, bad: true, dir: threat.dir, detail };
  if (fate === 'safe' || fate === 'drop') return { text: 'This plan gets you out in time', bad: false, dir: threat.dir, detail: '' };
  const way = threat.dir === 0 ? 'up' : threat.dir > 0 ? 'to the right' : 'to the left';
  const how = got <= 0 ? 'no nearer to safety' : `${distanceText(got)} of ${distanceText(threat.far)} ${way}`;
  return { text: `This plan ${LEAVES[fate] ?? ENDS[fate as 'storm']}: ${fate === 'fell' ? `${distanceText(threat.far)} ${way} is needed` : how}`, bad: true, dir: threat.dir, detail };
}

/** What gets the rig out of the way of the ruin. `reach`: the ground it can get to in this battle, x and y in turn; null: not known yet. */
export function adviceFor(ruin: Ruin, t: Threat, reach: Float32Array | null, tap: string): string {
  const n = ruin.next, out = t.dir === 0 ? 'higher ground' : 'the ground beyond the line';
  if (!reach) return `${tap} ${out}: the rig finds its way there.`;
  for (let i = 0; i < reach.length; i += 2) if (reach[i]! > n.left + 60 && reach[i]! < n.right - 60 && reach[i + 1]! < n.floor - 10) return `${tap} ${out}: it can get there in time.`;
  return 'It cannot get out in this battle. Send it as far that way as it goes, or build it lighter or with more wheels.';
}
