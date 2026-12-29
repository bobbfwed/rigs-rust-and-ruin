// The flag stands in a closed chamber below the meadow. Shooting at the ground is the skill: where, and with what. A bed of rock runs
// through the roof and down the cliff: only a drill is through it before the time is up. But the roof only hangs by its two ends, and what is cut loose
// there falls. So does the end wall toward the valley, once it is cut through at half its height. Nobody shoots back: there is time to look at the picture.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A hollow in the ground in the shape of an X, with something in it. Too narrow for a wheel: whoever opens it does not get caught in it. */
const cross = (x: number, y: number): MapPiece[] => [1, -1].map((s) => shape(AIR, [x - 22 * s - 7, y - 20, x - 22 * s + 7, y - 20, x + 22 * s + 7, y + 20, x + 22 * s - 7, y + 20], 0, 0, 2));

export const mission: MissionDef = {
  id: 's2m06',
  title: 'X Marks the Spot',
  hint: 'The roof hangs by its two ends, the wall on the far side by its top. Dig there: deep, not wide.',
  map: {
    w: 2800,
    h: 1200,
    pieces: [
      // A meadow with two old mounds, a cliff, and scree below it.
      piece(DIRT, [0, 600, 390, 602, 400, 600, 530, 574, 580, 574, 700, 600, 850, 602, 990, 570, 1050, 570, 1180, 600, 1896, 600, 1897, 828, 1950, 832, 2150, 985, 2450, 1000, 2600, 985, 2720, 800, 2800, 790], [0, 1200, 2800, 1200], 6),
      // Rock where digging is of no use: under the chamber and in the deep.
      piece(ROCK, [0, 800, 700, 790, 1200, 820, 1560, 836, 1885, 836, 2110, 1030, 2560, 1050, 2690, 860, 2800, 850], [0, 1200, 2800, 1200], 6),
      // A bed of rock runs through the meadow over the chamber, down the face of the cliff.
      piece(ROCK, [1430, 634, 1480, 626, 1868, 626, 1868.5, 610, 1896, 610], [1430, 636, 1480, 650, 1868, 650, 1868.5, 802, 1896, 802], 0),
      // The chamber. The middle of its roof hangs between two places that are less thick: with both shot through it falls, and leaves room for any rig.
      piece(AIR, [1546, 730, 1554, 688, 1604, 688, 1616, 712, 1752, 712, 1764, 688, 1804, 688], [1546, 830, 1804, 830]),
      // The wall toward the valley hangs from the roof: what is shot off it falls, and nothing of it stays standing in the way.
      piece(AIR, [1800, 802, 1902, 802], [1800, 830, 1902, 830]),
      // What holds the end of the meadow, wall and all, when the roof is gone.
      slab(ANCHOR, 1846, 1886, 612, 12),
      ...cross(555, 612), ...cross(1020, 612),
      boulder(2520, 994, 30),
      slab(ANCHOR, 1530, 1900, 850, 14),
      slab(ANCHOR, 0, 2800, 1180, 20),
    ],
  },
  seed: 26,
  wind: 0,
  light: 3,
  start: { x: 300, y: 540 },
  rig: 'starter',
  // For one good tool, and not for a row of guns.
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'drill', 'cluster'],
  secs: 70,
  foes: [],
  things: [
    { t: 'cog', id: 'first', x: 555, y: 612 },
    { t: 'cog', id: 'second', x: 1020, y: 612 },
    // From down there no wheel gets back up to the meadow.
    { t: 'cog', id: 'valley', x: 2350, y: 958 },
  ],
  goal: { t: 'reach', zone: { x: 1560, y: 710, w: 230, h: 120 } },
  cogs: [
    { t: 'time', secs: 30 },
    { t: 'fetch', ids: ['first', 'second'] },
    { t: 'fetch', ids: ['valley'] },
  ],
};
