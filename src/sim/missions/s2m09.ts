// Tidal flats: the water comes up everywhere at once, so the deepest dip fills first, and it is the last on the way. It is wet there from the
// beginning, and nobody gets through it alive: over it leads what is left of the old jetty, or the air. Behind the start is a basin that is
// dry for only a while.
// To find out on wheels: a wide first gap, no time to stand about on the jetty, and a bank behind it that is too steep for the rig with all its armour,
// with the water below; and there is money for one thing only. By air: there are no tanks for sale, and what fuel a rig has does not last from the start
// to the flag. Part of the way has to be driven, and over the jetty hangs a gate of rock.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m09',
  title: 'High Tide',
  hint: 'The far end floods first, and it is steep behind it.',
  map: {
    w: 4720,
    h: 1100,
    pieces: [
      piece(DIRT, [
        0, 780, 40, 800, 250, 800, 460, 604, 700, 604, 940, 735, 1260, 742, 1500, 640, 1780, 636, 2000, 786, 2440, 794, 2640, 664, 3100, 660,
        3130, 700, 3200, 910, 3260, 950, 3962, 950, 4313, 560, 4720, 552,
      ], [0, 1100, 4720, 1100], 8, 70),
      // Trodden flat where the rig stands at the start.
      slab(DIRT, 480, 610, 603, 30),
      // The jetty: what still hangs on the shore, and a piece that stands by itself.
      girder(3000, 660, 3400, 660),
      girder(3670, 660, 4050, 660),
      slab(ANCHOR, 3770, 3890, 676, 10),
      // What is left of the cliff that once stood here: a gate over the jetty, from the top of the map down, and hollow inside.
      shape(ROCK, [3680, -20, 4060, -20, 4050, 345, 4025, 435, 3975, 445, 3935, 335, 3890, 300, 3810, 300, 3765, 335, 3745, 435, 3705, 445, 3685, 345], 5, 0, 14),
      slab(ANCHOR, 3730, 4010, 160, 20),
      boulder(2220, 792, 24),
      shape(ROCK, [3060, 676, 3096, 676, 3090, 760, 3140, 940, 3040, 940], 4, 0, 10),
      slab(ANCHOR, 0, 4720, 1080, 20),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 4720, floor: 930 }, to: { left: 0, right: 4720, floor: 600 }, secs: 34, round: 33 },
  },
  seed: 29,
  wind: 0,
  light: 3,
  start: { x: 540, y: 540 },
  rig: 'starter',
  money: 150,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'track', 'thruster'],
  tunes: true,
  secs: 50,
  foes: [],
  things: [
    { t: 'cog', id: 'jetty', x: 3850, y: 375 },
    // Instead of a tank from the shop: enough for the second hop, for whoever comes along the jetty.
    { t: 'can', id: 'can', x: 3790, y: 640, fuel: 160 },
    { t: 'cog', id: 'basin', x: 190, y: 768 },
  ],
  goal: { t: 'reach', zone: { x: 4440, y: 400, w: 200, h: 170 } },
  cogs: [
    { t: 'time', secs: 28 },
    { t: 'fetch', ids: ['jetty'] },
    { t: 'fetch', ids: ['basin'] },
  ],
};
