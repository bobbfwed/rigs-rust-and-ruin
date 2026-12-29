// The end of the section: a duel on equal terms. The other one drives, hops, aims and comes looking, and it has the better rig. The hill between the
// two is the only thing on the player's side: cover to shoot over, a hump to meet it on, and a hollow under a thin crust.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m10',
  title: 'Pistols at Dusk',
  hint: 'It walks toward you. Choose where that ends.',
  map: {
    w: 3200,
    h: 1200,
    pieces: [
      piece(DIRT, [0, 800, 900, 800, 1300, 560, 1900, 560, 2300, 800, 3200, 800], [0, 1200, 3200, 1200], 8),
      piece(ROCK, [0, 900, 1000, 890, 1380, 740, 1820, 740, 2250, 900, 3200, 900], [0, 1200, 3200, 1200], 8),
      piece(AIR, [1450, 600, 1500, 590, 1700, 590, 1750, 600], [1450, 700, 1500, 720, 1700, 720, 1750, 700]),
      // The ends of the ground: nobody gets out of this.
      shape(ROCK, [0, 610, 70, 640, 110, 730, 170, 830, 0, 830], 8, 0, 20),
      shape(ROCK, [3200, 620, 3120, 636, 3096, 720, 3030, 830, 3200, 830], 8, 0, 20),
      slab(ANCHOR, 0, 3200, 1180, 20),
    ],
  },
  seed: 30,
  wind: 20,
  light: 5,
  start: { x: 500, y: 740 },
  rig: 'starter',
  money: 600,
  mats: ['timber', 'steel', 'stone', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'thruster', 'tank'],
  gears: ['jets'],
  tunes: true,
  hits: 6,
  secs: 115,
  foes: [
    {
      name: 'Second',
      rig: {
        mirror: true,
        beams: [
          [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, 0, 4, -1, 'steel'], [2, -2, 4, -1, 'steel'], [2, -2, 2, -4, 'steel'], [0, -2, 2, -4, 'steel'],
          [4, -1, 4, 3, 'plate'], [2, -4, 4, -1, 'plate'], [2, -4, 0, -4, 'plate'],
        ],
        parts: [[4, 3, 'wheel'], [2, -4, 'cannon', 180]],
      },
      x: 2700, y: 740, mind: { t: 'bot', level: 'medium' }, hits: 5,
    },
  ],
  things: [{ t: 'cog', id: 'cog', x: 1600, y: 530 }],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'money', most: 300 },
    { t: 'fetch', ids: ['cog'] },
    { t: 'time', secs: 40 },
  ],
};
