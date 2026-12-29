// The first thrusters somebody buys, and the first way that goes sideways. The gulf has a floor, and a rig that comes down there lies soft, gets
// its fuel back and can fly up again: a mistake costs time, not the try. Wheels alone get back up on the near side, but no hop gets from there to the
// rock (380 away). That rock, half way, is the place to rest.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m04',
  title: 'Lean Into It',
  hint: 'Lean, do not climb. The rock in the middle is a rest stop.',
  map: {
    w: 3000,
    h: 1300,
    pieces: [
      piece(DIRT, [0, 680, 400, 700, 790, 700, 838, 712, 884, 746, 1150, 1016, 1200, 1056, 1260, 1070, 1330, 1080, 1716, 1064, 1722, 800, 1732, 742, 1752, 700, 1784, 672, 1830, 658, 2300, 656, 2560, 640, 3000, 590], [0, 1300, 3000, 1300], 8, 110),
      // The place where the rig stands is level.
      piece(AIR, [410, 660, 610, 660], [410, 700, 610, 700]), piece(DIRT, [410, 700, 610, 700], [410, 720, 610, 720]),
      // The rock half way: a head as wide as three rigs on a thin neck.
      shape(ROCK, [1240, 1100, 1268, 960, 1190, 820, 1172, 756, 1196, 732, 1330, 726, 1446, 732, 1468, 758, 1440, 820, 1380, 960, 1400, 1100], 8, 0, 22),
      boulder(2660, 632, 46),
      slab(ANCHOR, 0, 3000, 1280, 20),
      slab(ANCHOR, 1280, 1360, 800, 16),
    ],
  },
  seed: 204,
  wind: 0,
  light: 4,
  start: { x: 500, y: 640 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel'],
  parts: ['thruster', 'tank', 'wheel'],
  secs: 100,
  refuel: 3,
  foes: [],
  things: [
    { t: 'cog', id: 'high', x: 1320, y: 420 },
    { t: 'cog', id: 'under', x: 1640, y: 820 },
  ],
  goal: { t: 'reach', zone: { x: 2020, y: 450, w: 280, h: 210 } },
  cogs: [
    { t: 'money', most: 100 },
    { t: 'time', secs: 17 },
    { t: 'fetch', ids: ['high', 'under'] },
  ],
};
