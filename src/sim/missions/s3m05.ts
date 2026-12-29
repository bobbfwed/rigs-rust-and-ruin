// No weapon in the shop, one hit to live, and a mortar that fires every six seconds. It is fixed so that it cannot raise its barrel far: the ground close
// behind a hill is safe, and a shell comes down where somebody was, not where he is. What is left is to get close, and there are two things to do there.
// (The Anvil stands just so far from the edge that a plain cart does not shove it over by driving on. Move it only with the tool at hand.)

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m05',
  title: 'Glass Cannon',
  brief: 'Destroy the Anvil. There are no guns.',
  hint: 'The Core has one shot of its own. Stand close.',
  map: {
    w: 2400,
    h: 1100,
    pieces: [
      // Two hills to hide behind, so high that nothing comes down close behind them. Then the Anvil, with an abyss at its back.
      piece(DIRT, [0, 720, 200, 700, 590, 700, 736, 552, 752, 552, 872, 700, 1050, 700, 1196, 552, 1212, 552, 1332, 700, 1600, 700, 1770, 694, 1790, 1100], [0, 1100, 1790, 1100], 4, 90),
      // (Their hearts are harder than any shell, or there would be no cover left after two.)
      shape(ROCK, [610, 704, 738, 566, 750, 566, 856, 704], 2, 0, 16), slab(ANCHOR, 685, 800, 650, 90), slab(ANCHOR, 730, 756, 590, 80),
      shape(ROCK, [1070, 704, 1198, 566, 1210, 566, 1316, 704], 2, 0, 16), slab(ANCHOR, 1145, 1260, 650, 90), slab(ANCHOR, 1190, 1216, 590, 80),
      piece(ROCK, [2000, 1100, 2030, 640, 2400, 610], [2000, 1100, 2400, 1100], 8),
      slab(ANCHOR, 0, 1770, 1080, 20),
    ],
  },
  seed: 35,
  wind: 0,
  light: 7,
  start: { x: 240, y: 640 },
  // A cart, and nothing else.
  rig: {
    mirror: true,
    beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel']],
    parts: [[4, 3, 'wheel']],
  },
  money: 200,
  mats: ['timber', 'steel', 'stone', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel'],
  hits: 1,
  secs: 60,
  foes: [
    {
      name: 'Anvil',
      rig: {
        ballast: 10,
        beams: [
          [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [-2, 2, -4, 3, 'steel'], [-2, 0, -4, 3, 'steel'],
          [-2, -2, 0, -4, 'steel'], [2, -2, 0, -4, 'steel'],
          [-4, 3, -4, 0, 'plate'], [-2, 0, -4, 0, 'steel'], [-4, 0, -2, -2, 'reactive'],
        ],
        parts: [[0, -4, 'mortar', 206]],
      },
      x: 1705,
      y: 620,
      mind: { t: 'turret', range: 1600, slack: 3, every: 6 },
      hits: 1,
    },
  ],
  things: [
    { t: 'cog', id: 'c1', x: 1225, y: 470 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'money', most: 0 }, { t: 'fetch', ids: ['c1'] }, { t: 'time', secs: 12 }],
};
