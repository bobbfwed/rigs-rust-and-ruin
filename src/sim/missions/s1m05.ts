// The first foe: it cannot move, sees no further than 1100 units and aims badly, so there is time to learn the bow of a shell. What it teaches
// is that from below one shoots over the edge of its rise, and that standing still in front of a gun is a choice.

import { ANCHOR, DIRT } from '../constants';
import { piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m05',
  title: 'Sitting Duck',
  hint: 'It never moves. So the second shell only has to be better than the first.',
  map: {
    w: 3000,
    h: 1200,
    pieces: [
      // Flat land, a dip to hide in, and a rise with a level top.
      piece(DIRT, [0, 800, 700, 800, 860, 850, 1020, 850, 1180, 800, 1700, 790, 1960, 640, 2500, 640, 2760, 780, 3000, 780], [0, 1200, 3000, 1200], 8, 90),
      slab(ANCHOR, 0, 3000, 1180, 20),
    ],
  },
  seed: 12,
  wind: 0,
  light: 2,
  start: { x: 420, y: 700 },
  rig: 'starter',
  money: 240,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'cannon'],
  // A Core as tough as in a match would not mind this gun at all.
  hits: 12,
  secs: 75,
  foes: [
    {
      name: 'Duck',
      // A low hut on four legs, one gun on the roof. So heavy that nobody shoves it off its rise and out of the world.
      rig: {
        mirror: true,
        ballast: 500,
        beams: [
          [2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 2, 1, 4, 'steel'], [0, 2, 1, 4, 'steel'],
          [2, -2, 0, -4, 'steel'],
        ],
        parts: [[0, -4, 'cannon', 135]],
      },
      x: 2150,
      y: 560,
      mind: { t: 'turret', range: 1100, slack: 5, every: 5 },
      hits: 2,
    },
  ],
  things: [
    { t: 'lamp', id: 'lamp', x: 2420, y: 560 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'time', secs: 25 },
    { t: 'money', most: 60 },
    { t: 'shoot', ids: ['lamp'] },
  ],
};
