// Tidal flats: the water comes up everywhere at once, so the deepest dip fills first, and it is the last on the way. It is wet there from the
// beginning, and nobody gets through it alive: over it leads what is left of the old jetty, or the air. Behind the start is a basin that is
// dry for only a while.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m09',
  title: 'High Tide',
  hint: 'The far end floods first.',
  map: {
    w: 4720,
    h: 1100,
    pieces: [
      piece(DIRT, [
        0, 780, 40, 800, 250, 800, 460, 604, 700, 604, 940, 735, 1260, 742, 1500, 640, 1780, 636, 2000, 786, 2440, 794, 2640, 664, 3100, 660,
        3130, 700, 3200, 910, 3260, 950, 3880, 950, 4430, 560, 4720, 552,
      ], [0, 1100, 4720, 1100], 8, 70),
      // Trodden flat where the rig stands at the start.
      slab(DIRT, 480, 610, 603, 30),
      // The jetty: what still hangs on the shore, and a piece that stands by itself.
      girder(3000, 660, 3400, 660),
      girder(3640, 660, 4040, 660),
      slab(ANCHOR, 3770, 3890, 676, 10),
      boulder(2220, 792, 24),
      shape(ROCK, [3060, 676, 3096, 676, 3090, 760, 3140, 940, 3040, 940], 4, 0, 10),
      slab(ANCHOR, 0, 4720, 1080, 20),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 4720, floor: 930 }, to: { left: 0, right: 4720, floor: 600 }, secs: 42, round: 33 },
  },
  seed: 29,
  wind: 0,
  light: 3,
  start: { x: 540, y: 540 },
  rig: 'starter',
  money: 400,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'track', 'tank', 'thruster'],
  tunes: true,
  secs: 50,
  foes: [],
  things: [
    { t: 'cog', id: 'jetty', x: 3830, y: 530 },
    { t: 'cog', id: 'basin', x: 190, y: 768 },
  ],
  goal: { t: 'reach', zone: { x: 4470, y: 400, w: 200, h: 170 } },
  cogs: [
    { t: 'time', secs: 24 },
    { t: 'fetch', ids: ['jetty'] },
    { t: 'fetch', ids: ['basin'] },
  ],
};
