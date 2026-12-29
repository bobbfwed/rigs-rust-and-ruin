// The flag stands in a closed chamber below the meadow. Digging down is the skill: aiming at the ground under one's own feet, and which gun
// makes a hole that a rig fits into. Nobody shoots, so there is time to look at the picture.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A hollow in the ground in the shape of an X, with something in it. */
const cross = (x: number, y: number): MapPiece[] => [1, -1].map((s) => shape(AIR, [x - 28 * s - 11, y - 28, x - 28 * s + 11, y - 28, x + 28 * s + 11, y + 28, x + 28 * s - 11, y + 28], 0, 0, 2));

export const mission: MissionDef = {
  id: 's2m06',
  title: 'X Marks the Spot',
  hint: 'There is a thin wall on the far side. Or bring something that digs.',
  map: {
    w: 2800,
    h: 1200,
    pieces: [
      // A meadow with three old mounds, a cliff, and scree below it.
      piece(DIRT, [0, 600, 390, 602, 420, 596, 500, 558, 540, 558, 620, 598, 770, 602, 790, 598, 880, 550, 920, 550, 1010, 598, 1110, 600, 1130, 596, 1230, 542, 1270, 542, 1380, 600, 1896, 600, 1897, 808, 1950, 812, 2150, 985, 2450, 1000, 2600, 985, 2720, 800, 2800, 790], [0, 1200, 2800, 1200], 6),
      // Rock where digging is of no use: under the chamber and in the deep.
      piece(ROCK, [0, 800, 700, 790, 1200, 820, 1560, 836, 1885, 836, 2110, 1030, 2560, 1050, 2690, 860, 2800, 850], [0, 1200, 2800, 1200], 6),
      piece(AIR, [1600, 680, 1640, 656, 1730, 648, 1830, 654, 1870, 690], [1600, 830, 1870, 830]),
      ...cross(520, 604), ...cross(900, 620), ...cross(1250, 630),
      boulder(2440, 1000, 30),
      slab(ANCHOR, 1560, 1900, 850, 14),
      slab(ANCHOR, 0, 2800, 1180, 20),
    ],
  },
  seed: 26,
  wind: 0,
  light: 3,
  start: { x: 300, y: 540 },
  rig: 'starter',
  money: 450,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'drill', 'cluster'],
  secs: 90,
  foes: [],
  things: [
    { t: 'cog', id: 'shallow', x: 520, y: 604 },
    { t: 'cog', id: 'deeper', x: 900, y: 620 },
    { t: 'cog', id: 'deep', x: 1250, y: 630 },
  ],
  goal: { t: 'reach', zone: { x: 1620, y: 700, w: 230, h: 130 } },
  cogs: [
    { t: 'time', secs: 35 },
    { t: 'money', most: 0 },
    { t: 'fetch', ids: ['shallow', 'deeper', 'deep'] },
  ],
};
