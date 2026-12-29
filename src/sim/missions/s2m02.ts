// The first flight. The rig flies already; what has to be found out is one button, and when to let go of it. Three wide ledges in an old
// shaft with a cog over each to say where to go, plenty of fuel, nothing that hurts: a fall ends on the ledge below.
// So light a rig on one thruster is the calmest flier there is. (Two thrusters throw it about, and dead weight makes it dive.)

import { ANCHOR, DIRT, ROCK } from '../constants';
import { girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m02',
  title: 'Going Up',
  // Nothing up to here has flown, and what brings the fuel back nobody can see.
  brief: 'This rig can fly. Resting on the ground refuels it.',
  hint: 'Hold to rise. Let go sooner than you think.',
  map: {
    w: 2000,
    h: 1600,
    pieces: [
      // The floor of the shaft, and its walls up to the top of the world.
      piece(DIRT, [0, 1440, 560, 1440, 840, 1450, 1300, 1450, 1640, 1440, 2000, 1440], [0, 1600, 2000, 1600], 6, 60),
      shape(ROCK, [-60, -60, 110, -60, 90, 300, 130, 620, 100, 900, 60, 1200, 90, 1480, -60, 1480], 12, 0, 60),
      shape(ROCK, [2060, -60, 1890, -60, 1920, 260, 1890, 600, 1930, 900, 1900, 1200, 1920, 1480, 2060, 1480], 12, 0, 60),
      // The ledges: right, left, right.
      shape(ROCK, [1300, 1216, 1350, 1206, 2000, 1206, 2000, 1300, 1700, 1280, 1500, 1254, 1310, 1236], 4, 0, 14),
      shape(ROCK, [0, 926, 620, 926, 668, 936, 650, 956, 400, 976, 200, 1014, 0, 1050], 4, 0, 14),
      shape(ROCK, [1290, 656, 1340, 646, 2000, 646, 2000, 750, 1700, 720, 1480, 694, 1300, 676], 4, 0, 14),
      // The beam of the old lift over the last ledge.
      girder(1420, 400, 1940, 400, 0, 14),
      slab(ANCHOR, 0, 2000, 1580, 20),
      slab(ANCHOR, 1800, 1980, 1236, 14),
      slab(ANCHOR, 20, 160, 960, 14),
      slab(ANCHOR, 1800, 1980, 680, 14),
    ],
  },
  seed: 202,
  wind: 0,
  light: 3,
  start: { x: 800, y: 1400 },
  rig: {
    mirror: true,
    beams: [],
    parts: [[0, -2, 'thruster'], [2, 0, 'tank']],
  },
  keep: true,
  // Nothing to buy: this is about one button.
  money: 0,
  mats: [],
  parts: [],
  secs: 110,
  refuel: 3,
  foes: [],
  things: [
    { t: 'cog', id: 'low', x: 1420, y: 1130 },
    { t: 'cog', id: 'mid', x: 520, y: 850 },
    { t: 'cog', id: 'nook', x: 390, y: 1028 },
  ],
  goal: { t: 'reach', zone: { x: 1390, y: 450, w: 340, h: 200 } },
  cogs: [
    { t: 'fetch', ids: ['low', 'mid'] },
    { t: 'time', secs: 10 },
    // Under the ledge on the left: over it one falls, below it one hits one's head.
    { t: 'fetch', ids: ['nook'] },
  ],
};
