// The flag stands in a closed chamber below the meadow. Shooting at the ground is the skill, and where it is thin: the roof in two places, and the wall
// toward the valley. Nobody shoots back, so there is time to look at the picture.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A hollow in the ground in the shape of an X, with something in it. Too narrow for a wheel: whoever opens it does not get caught in it. */
const cross = (x: number, y: number): MapPiece[] => [1, -1].map((s) => shape(AIR, [x - 22 * s - 7, y - 20, x - 22 * s + 7, y - 20, x + 22 * s + 7, y + 20, x + 22 * s - 7, y + 20], 0, 0, 2));

export const mission: MissionDef = {
  id: 's2m06',
  title: 'X Marks the Spot',
  hint: 'The roof is thin in two places, and so is the wall on the far side.',
  map: {
    w: 2800,
    h: 1200,
    pieces: [
      // A meadow with two old mounds, a cliff, and scree below it.
      piece(DIRT, [0, 600, 390, 602, 400, 600, 530, 574, 580, 574, 700, 600, 850, 602, 990, 570, 1050, 570, 1180, 600, 1896, 600, 1897, 828, 1950, 832, 2150, 985, 2450, 1000, 2600, 985, 2720, 800, 2800, 790], [0, 1200, 2800, 1200], 6),
      // Rock where digging is of no use: under the chamber and in the deep.
      piece(ROCK, [0, 800, 700, 790, 1200, 820, 1560, 836, 1885, 836, 2110, 1030, 2560, 1050, 2690, 860, 2800, 850], [0, 1200, 2800, 1200], 6),
      // The chamber. The middle of its roof hangs between two thin places: with both shot through it falls in one piece, and leaves room for any rig.
      piece(AIR, [1580, 700, 1596, 626, 1640, 626, 1652, 650, 1800, 650, 1812, 626, 1856, 626, 1870, 690], [1580, 830, 1870, 830]),
      // The wall toward the valley hangs from the roof: what is shot off it falls, and nothing of it stays standing in the way.
      piece(AIR, [1866, 802, 1902, 802], [1866, 830, 1902, 830]),
      ...cross(555, 612), ...cross(1020, 612),
      boulder(2520, 994, 30),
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
  secs: 100,
  foes: [],
  things: [
    { t: 'cog', id: 'first', x: 555, y: 612 },
    { t: 'cog', id: 'second', x: 1020, y: 612 },
    // From down there no wheel gets back up to the meadow.
    { t: 'cog', id: 'valley', x: 2350, y: 958 },
  ],
  goal: { t: 'reach', zone: { x: 1600, y: 700, w: 250, h: 130 } },
  cogs: [
    { t: 'time', secs: 30 },
    { t: 'fetch', ids: ['first', 'second'] },
    { t: 'fetch', ids: ['valley'] },
  ],
};
