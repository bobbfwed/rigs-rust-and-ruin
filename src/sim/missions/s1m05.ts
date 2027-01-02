// The first foe, and it shoots back in earnest: it aims at where somebody is, so whoever keeps moving is missed, and whoever stands still in the open is not.
// The start is under a roof, out of reach for both guns, so the first thing to do is to drive. The Duck cannot, and it has chosen a bad seat: a
// thin ledge over a chasm.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m05',
  title: 'Sitting Duck',
  hint: 'It never moves. You can. And look at what it sits on.',
  map: {
    w: 3300,
    h: 1200,
    pieces: [
      // The road from the shed: a hollow to hide in, a hump, open land, and the slope up to the ledge.
      piece(DIRT, [0, 800, 700, 800, 830, 852, 960, 852, 1110, 800, 1290, 800, 1370, 762, 1420, 762, 1510, 800, 1740, 796, 1820, 780, 1990, 664, 2040, 646, 2100, 640], [0, 1200, 2060, 1200], 4, 70),
      // The shed: rock with a roof that reaches out so far that no shell gets over to the Duck from below it.
      shape(ROCK, [-40, 480, 330, 500, 560, 560, 640, 592, 636, 612, 420, 640, 90, 640, 76, 820, -40, 820], 4, 0, 20),
      slab(ANCHOR, 30, 480, 580, 22),
      // The seat of the Duck: a ledge, thin where it leaves the rock.
      shape(DIRT, [2060, 640, 2420, 640, 2428, 650, 2340, 672, 2250, 668, 2180, 662, 2130, 662, 2100, 684, 2060, 700], 0, 0, 10),
      // The far bank, with a post for a lamp.
      piece(DIRT, [2640, 650, 2820, 640, 3300, 640], [2690, 1200, 3300, 1200], 4, 70),
      slab(GIRDER, 2760, 2774, 480, 190),
      slab(ANCHOR, 0, 2040, 1180, 20),
      slab(ANCHOR, 2700, 3300, 1180, 20),
    ],
  },
  seed: 12,
  wind: 0,
  light: 2,
  start: { x: 220, y: 740 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'cannon', 'scatter'],
  // A few shells of its gun: enough to try things, not enough to stand there.
  hits: 3,
  secs: 75,
  foes: [
    {
      name: 'Duck',
      // It sits on its keel, with a tail, the gun on its neck, and a roof of plate against what comes down from far away. So heavy that nobody just
      // drives into it and shoves it down: that would be a win for holding one key.
      rig: {
        ballast: 4000,
        beams: [
          [-2, 2, -5, 2, 'steel'], [-2, 0, -5, 2, 'steel'], [2, 2, 5, 2, 'steel'], [2, 0, 5, 2, 'steel'],
          [-2, -2, -4, -5, 'steel'], [0, -2, -4, -5, 'steel'],
          [2, -2, 5, -4, 'steel'], [2, 0, 5, -4, 'steel'],
          [0, -2, 1, -6, 'steel'], [2, -2, 1, -6, 'steel'], [-4, -5, 1, -6, 'plate'], [1, -6, 5, -4, 'plate'],
        ],
        parts: [[-4, -5, 'cannon', 170]],
      },
      x: 2320,
      y: 560,
      mind: { t: 'turret', range: 1800, slack: 2, every: 4 },
      hits: 3,
    },
  ],
  things: [
    { t: 'lamp', id: 'post', x: 2767, y: 460 },
    { t: 'lamp', id: 'bank', x: 2670, y: 616 },
    // Right in front of its gun, for whoever drives up there.
    { t: 'cog', id: 'cog', x: 2100, y: 590 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'shoot', ids: ['post', 'bank'] },
    { t: 'time', secs: 16 },
    { t: 'fetch', ids: ['cog'] },
  ],
};
