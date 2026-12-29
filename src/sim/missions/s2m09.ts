// Tidal flats: the water comes up everywhere at once, so the deepest dip fills first, and it is the last on the way. Whoever drives as always is too
// late there: faster, through the air, or along what is left of the old jetty over it.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m09',
  title: 'High Tide',
  hint: 'The far end floods first.',
  map: {
    w: 4380,
    h: 1100,
    pieces: [
      piece(DIRT, [
        0, 590, 400, 600, 640, 755, 960, 762, 1200, 640, 1480, 636, 1740, 815, 2200, 822, 2440, 664, 2800, 660,
        2830, 700, 2900, 880, 2960, 900, 3600, 900, 4080, 560, 4380, 552,
      ], [0, 1100, 4380, 1100], 8, 70),
      // The jetty: what still hangs on the shore, and a piece that stands by itself.
      girder(2700, 660, 3100, 660),
      girder(3320, 660, 3690, 660),
      slab(ANCHOR, 3460, 3550, 676, 10),
      boulder(1960, 820, 26),
      shape(ROCK, [2760, 676, 2796, 676, 2790, 760, 2840, 900, 2740, 900], 4, 0, 10),
      slab(ANCHOR, 0, 4380, 1080, 20),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 4380, floor: 978 }, to: { left: 0, right: 4380, floor: 600 }, secs: 42, round: 33 },
  },
  seed: 29,
  wind: 0,
  light: 3,
  start: { x: 200, y: 540 },
  rig: 'starter',
  money: 350,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'track', 'tank', 'thruster'],
  tunes: true,
  secs: 50,
  foes: [],
  things: [
    { t: 'cog', id: 'jetty', x: 3505, y: 505 },
    { t: 'cog', id: 'deep', x: 3130, y: 870 },
  ],
  goal: { t: 'reach', zone: { x: 4120, y: 400, w: 200, h: 170 } },
  cogs: [
    { t: 'time', secs: 28 },
    { t: 'fetch', ids: ['jetty'] },
    { t: 'fetch', ids: ['deep'] },
  ],
};
