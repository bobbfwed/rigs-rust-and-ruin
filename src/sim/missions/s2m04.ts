// The first thrusters somebody buys, and the first way that goes sideways. Two of them do not lift the rig as it is, and there is no money for a third: something
// has to stay behind. What is left flies half the gulf on one tank, and the less it weighs the better it climbs to the far side, which lies higher. The rock half way
// is the place to rest. The gulf has a floor, and a rig that comes down there lies soft and can fly up again: a mistake costs time, not the try.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m04',
  title: 'Lean Into It',
  hint: 'Weigh less before you buy more. The rock in the middle is a rest stop.',
  map: {
    w: 3000,
    h: 1300,
    pieces: [
      piece(DIRT, [0, 680, 400, 700, 790, 700, 838, 712, 884, 746, 1150, 1016, 1200, 1056, 1260, 1070, 1330, 1080, 1716, 1064, 1722, 682, 1732, 624, 1752, 582, 1784, 554, 1830, 540, 2300, 536, 2560, 520, 3000, 470], [0, 1300, 3000, 1300], 8, 110),
      // The place where the rig stands is level.
      piece(AIR, [410, 660, 610, 660], [410, 700, 610, 700]), piece(DIRT, [410, 700, 610, 700], [410, 720, 610, 720]),
      // The rock half way: a head as wide as four rigs on a thin neck.
      shape(ROCK, [1230, 1100, 1256, 960, 1150, 830, 1106, 760, 1130, 734, 1310, 726, 1470, 732, 1494, 760, 1450, 830, 1370, 960, 1400, 1100], 8, 0, 22),
      boulder(2660, 514, 46),
      slab(ANCHOR, 0, 3000, 1280, 20),
      slab(ANCHOR, 1280, 1360, 800, 16),
    ],
  },
  seed: 204,
  wind: 0,
  light: 4,
  start: { x: 500, y: 640 },
  // Dressed in stone, with a gun on top: whatever is to fly has to leave that behind.
  rig: {
    mirror: true,
    ballast: 130,
    beams: [
      [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'],
      [4, 3, 4, -1, 'stone'], [2, 0, 4, -1, 'stone'], [2, -2, 4, -1, 'stone'],
      [2, -2, 0, -4, 'stone'], [0, -2, 0, -4, 'stone'],
    ],
    parts: [[4, 3, 'wheel'], [0, -4, 'cannon', 40]],
  },
  money: 250,
  mats: ['timber', 'steel'],
  parts: ['thruster', 'tank', 'wheel'],
  secs: 75,
  refuel: 4,
  foes: [],
  things: [
    { t: 'cog', id: 'high', x: 1320, y: 420 },
    { t: 'cog', id: 'under', x: 1630, y: 790 },
  ],
  goal: { t: 'reach', zone: { x: 2020, y: 330, w: 280, h: 210 } },
  cogs: [
    { t: 'money', most: 180 },
    { t: 'time', secs: 17 },
    { t: 'fetch', ids: ['high', 'under'] },
  ],
};
