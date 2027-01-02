// Eight howitzers in a stack on the cradle, and a slab of rock over the road, hardly higher than the cradle itself. The stack has to come down and lie beside the
// cradle, on both sides of it, on wheels enough to carry it up the ramp behind.

import { AIR, ANCHOR, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** Clear height over the road: a cradle on wheels is 48 high, on tracks 51, and the next row of joints is at 58. (Only six parts fit on the cradle itself, beside two wheels.) */
const LOW = 57;

export const mission: MissionDef = {
  id: 's4m03',
  title: 'Low Profile',
  brief: 'All eight howitzers have to arrive.',
  hint: 'Nothing fits on top of the cradle. Beside it there is room.',
  map: {
    w: 2900,
    h: 1000,
    pieces: [
      // The road, and the ramp behind.
      piece(ROCK, [0, 690, 160, 700, 1980, 700, 2040, 684, 2280, 520, 2900, 510], [0, 1000, 2900, 1000], 0),
      // The slab that came down, still a little crooked at the top, and a shaft in it.
      piece(ROCK, [1000, 250, 1060, 190, 1300, 150, 1600, 160, 1790, 240, 1840, 330], [1000, 700 - LOW, 1840, 700 - LOW], 0),
      piece(AIR, [1500, 440, 1560, 420, 1660, 420, 1720, 440], [1500, 700 - LOW, 1720, 700 - LOW], 0),
      // Two girders hold it up.
      slab(GIRDER, 1180, 1200, 0, 190), slab(GIRDER, 1420, 1440, 0, 190), slab(ANCHOR, 1100, 1480, 320, 40), slab(ANCHOR, 1740, 1790, 320, 200),
      girder(1000, 686 - LOW, 1500, 686 - LOW), girder(1720, 686 - LOW, 1840, 686 - LOW),
      slab(ANCHOR, 0, 2900, 980, 20),
      boulder(70, 694, 28), boulder(2830, 512, 34),
    ],
  },
  seed: 403,
  wind: 0,
  light: 4,
  start: { x: 500, y: 640 },
  // (A ladder with one brace in each field: two that cross are hard to take off one by one with a finger.)
  rig: {
    beams: [
      [-2, -2, -2, -6, 'steel'], [2, -2, 2, -6, 'steel'], [-2, -2, 2, -6, 'steel'], [-2, -6, 2, -6, 'steel'],
      [-2, -6, -2, -10, 'steel'], [2, -6, 2, -10, 'steel'], [2, -6, -2, -10, 'steel'], [-2, -10, 2, -10, 'steel'],
      [-2, -10, -2, -14, 'steel'], [2, -10, 2, -14, 'steel'], [-2, -10, 2, -14, 'steel'], [-2, -14, 2, -14, 'steel'],
    ],
    // (Barrels to the sides: pointing up they would cover the legs of the ladder, and no mouse would get at them.)
    parts: [[-2, -2, 'howitzer', 180], [2, -2, 'howitzer', 0], [-2, -6, 'howitzer', 180], [2, -6, 'howitzer', 0], [-2, -10, 'howitzer', 180], [2, -10, 'howitzer', 0], [-2, -14, 'howitzer', 180], [2, -14, 'howitzer', 0]],
  },
  money: 900,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'track'],
  tunes: true,
  secs: 60,
  foes: [],
  things: [{ t: 'cog', id: 'shaft', x: 1610, y: 580, r: 24 }],
  goal: { t: 'reach', zone: { x: 2420, y: 320, w: 300, h: 200 }, bring: { part: 'howitzer', n: 8 } },
  cogs: [{ t: 'fetch', ids: ['shaft'] }, { t: 'money', most: 120 }, { t: 'time', secs: 13 }],
};
