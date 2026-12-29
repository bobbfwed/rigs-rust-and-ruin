// The end of the first section: two foes at once, on either side. One stands on a needle of rock over an abyss, the other sits in a hole. Whatever
// is good against the one is bad against the other, and both shoot meanwhile. New is that a foe need not be hit: what it stands on will do.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m10',
  title: 'Rock and a Hard Place',
  hint: 'One of them is standing on dirt.',
  map: {
    w: 3000,
    h: 1300,
    pieces: [
      // On the left the end of the world, in the middle a plain with a hollow in it, on the right a hole with a rim of rock.
      piece(DIRT, [640, 880, 700, 900, 1080, 900, 1200, 935, 1330, 935, 1450, 900, 2170, 900, 2205, 876, 2240, 872, 2400, 1010, 2566, 1010, 2572, 872, 2620, 870, 3000, 880], [700, 1300, 3000, 1300], 6, 90),
      slab(ANCHOR, 720, 3000, 1280, 20),
      piece(ROCK, [2168, 902, 2205, 876, 2240, 872, 2392, 1006], [2168, 1040, 2392, 1040], 3),
      piece(ROCK, [2569, 872, 2620, 870, 2700, 874], [2569, 1040, 2700, 1040], 3),
      // The needle: a pointed stump, a waist of earth, and the head of rock on it.
      shape(ROCK, [340, 1300, 400, 960, 440, 800, 452, 740, 468, 740, 482, 800, 520, 960, 590, 1300], 6, 0, 20),
      slab(ANCHOR, 420, 510, 1200, 60),
      piece(DIRT, [430, 670, 492, 670], [446, 752, 474, 752], 3),
      shape(ROCK, [372, 588, 390, 572, 530, 572, 548, 588, 520, 640, 486, 684, 436, 684, 402, 640], 3, 0, 14),
    ],
  },
  seed: 20,
  wind: 0,
  light: 3,
  start: { x: 1560, y: 850 },
  rig: 'starter',
  money: 500,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar'],
  hits: 12,
  secs: 100,
  foes: [
    {
      name: 'Rock',
      rig: {
        mirror: true,
        ballast: 400,
        beams: [[2, 2, 4, 4, 'steel'], [2, 0, 4, 4, 'steel'], [2, 2, 1, 4, 'steel'], [0, 2, 1, 4, 'steel'], [2, -2, 0, -4, 'steel']],
        parts: [[0, -4, 'cannon', 45]],
      },
      x: 460,
      y: 500,
      mind: { t: 'turret', range: 1700, slack: 6, every: 5 },
      hits: 1.4,
    },
    {
      name: 'Hard Place',
      rig: {
        mirror: true,
        ballast: 500,
        beams: [[2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 2, 1, 4, 'steel'], [0, 2, 1, 4, 'steel'], [2, -2, 0, -4, 'steel']],
        parts: [[0, -4, 'mortar', 110]],
      },
      x: 2490,
      y: 950,
      mind: { t: 'turret', range: 1700, slack: 9, every: 7 },
      hits: 1.4,
    },
  ],
  things: [
    { t: 'cog', id: 'cog1', x: 680, y: 850 },
    { t: 'cog', id: 'cog2', x: 2385, y: 960 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'time', secs: 30 },
    { t: 'money', most: 120 },
    { t: 'fetch', ids: ['cog1', 'cog2'] },
  ],
};
