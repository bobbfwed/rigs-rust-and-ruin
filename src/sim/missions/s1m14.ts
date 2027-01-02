// No weapon in the shop, and a foe that nothing harms: it has to be shoved off its table. Weight and grip, which were in the way on the hills, are what
// wins here: a rig too light only creeps, one a little heavier runs it over the edge. Its sides are upright on purpose: against a slanting leg every
// push would press it down, and no weight would be enough. The brink slopes, so that it does not hang on its belly there.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m14',
  title: 'Shove Off',
  brief: 'No guns here. It stands near an edge.',
  hint: 'A light cart only spins its wheels against it. What pushes is heavy: stone beside the Core, and nothing that drags on the ground.',
  map: {
    w: 2800,
    h: 1200,
    pieces: [
      // The yard, and the ramp up to the table.
      piece(DIRT, [0, 900, 700, 900, 1250, 700, 1300, 700], [0, 1200, 1300, 1200], 4, 60),
      // The table, and behind it nothing: what falls in there is out of the world.
      shape(ROCK, [1230, 700, 1856, 700, 1872, 712, 1936, 790, 1930, 860, 1868, 1000, 1880, 1230, 1230, 1230], 0, 0, 8),
      slab(ANCHOR, 1300, 1800, 1000, 20),
      // The far side, with half a bridge.
      shape(ROCK, [2500, 772, 2508, 760, 2840, 760, 2840, 1230, 2540, 1230, 2520, 1000], 3, 0, 14),
      slab(ANCHOR, 2560, 2780, 1000, 20),
      girder(2330, 742, 2560, 752),
      girder(2400, 830, 2530, 772),
      boulder(2740, 756, 30),
      piece(ROCK, [0, 740, 40, 760, 80, 910], [0, 1060, 80, 1060], 6),
      slab(ANCHOR, 0, 1200, 1180, 20),
    ],
  },
  seed: 114,
  wind: 0,
  light: 3,
  start: { x: 400, y: 840 },
  rig: { mirror: true, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel']], parts: [[4, 3, 'wheel']] },
  money: 560,
  mats: ['timber', 'steel', 'stone', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  tunes: true,
  hits: 6,
  secs: 60,
  foes: [
    {
      name: 'Lump',
      rig: {
        mirror: true,
        ballast: 200,
        beams: [[2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [5, 4, 5, -1, 'steel'], [2, -2, 5, -1, 'steel'], [2, -2, 0, -4, 'steel']],
        parts: [[0, -4, 'cannon', 170]],
      },
      x: 1660,
      y: 640,
      mind: { t: 'turret', range: 1300, slack: 4, every: 4 },
      hits: 40,
    },
  ],
  things: [
    { t: 'cog', id: 'brink', x: 1850, y: 650 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'fetch', ids: ['brink'] },
    { t: 'time', secs: 12 },
    { t: 'money', most: 270 },
  ],
};
