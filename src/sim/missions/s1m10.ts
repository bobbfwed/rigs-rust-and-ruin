// The end of the first section: two foes at once, on either side. One stands on a needle of rock over an abyss, the other sits in a hole. Whatever
// is good against the one is bad against the other, and both shoot meanwhile. New is that a foe need not be hit: what it stands on will do.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m10',
  title: 'Rock and a Hard Place',
  hint: 'One of them is standing on dirt.',
  map: {
    w: 3600,
    h: 1300,
    pieces: [
      // On the left the end of the world, in the middle a plain with a hollow in it, on the right a hole with a rim of rock.
      piece(DIRT, [640, 888, 660, 882, 700, 900, 1080, 900, 1200, 935, 1330, 935, 1450, 900, 1900, 900, 2060, 868, 2180, 868, 2330, 900, 2770, 900, 2805, 878, 2840, 874, 3000, 1010, 3176, 1010, 3180, 872, 3240, 870, 3600, 880], [700, 1300, 3600, 1300], 6, 90),
      slab(ANCHOR, 720, 3600, 1280, 20),
      piece(ROCK, [2768, 902, 2805, 878, 2840, 874, 2992, 1006], [2768, 1040, 2992, 1040], 3),
      // (The rim on the far side hangs over, thick and under a riveted plate: one is to see that from above nothing gets in there.)
      shape(ROCK, [2990, 860, 3000, 822, 3260, 818, 3310, 880, 3300, 1060, 3180, 1060, 3176, 900, 3020, 888], 3, 0, 12),
      slab(ANCHOR, 3200, 3270, 920, 20),
      girder(2974, 806, 3280, 802, 0, 20),
      // The needle: a pointed stump, a waist of earth, and the head of rock on it.
      shape(ROCK, [340, 1300, 400, 960, 440, 800, 452, 740, 468, 740, 482, 800, 520, 960, 590, 1300], 6, 0, 20),
      slab(ANCHOR, 420, 510, 1200, 60),
      piece(DIRT, [430, 670, 492, 670], [446, 752, 474, 752], 3),
      // (Two cracks in it, for whoever looks.)
      piece(AIR, [474, 696, 500, 688], [474, 699, 500, 708]),
      piece(AIR, [420, 712, 448, 722], [420, 730, 448, 725]),
      shape(ROCK, [372, 588, 390, 572, 530, 572, 548, 588, 520, 640, 486, 684, 436, 684, 402, 640], 3, 0, 14),
    ],
  },
  seed: 20,
  wind: 0,
  light: 3,
  start: { x: 1750, y: 850 },
  rig: 'starter',
  money: 250,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar'],
  hits: 8,
  secs: 80,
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
      hits: 1,
    },
    {
      name: 'Hard Place',
      rig: {
        mirror: true,
        ballast: 500,
        beams: [[2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 2, 1, 4, 'steel'], [0, 2, 1, 4, 'steel'], [2, -2, 0, -4, 'steel']],
        parts: [[0, -4, 'cannon', 165]],
      },
      x: 3095,
      y: 950,
      mind: { t: 'turret', range: 1700, slack: 4, every: 4 },
      hits: 1,
    },
  ],
  things: [
    { t: 'cog', id: 'cog1', x: 680, y: 850 },
    { t: 'cog', id: 'cog2', x: 2975, y: 945 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'time', secs: 22 },
    { t: 'money', most: 0 },
    { t: 'fetch', ids: ['cog1', 'cog2'] },
  ],
};
