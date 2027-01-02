// The big map of the first section: a mine on four levels, and a wall that reaches the top of the world. Falling is free, so the way begins down a shaft
// from ledge to ledge; then along the gallery under the wall, over the hole in its floor or through it, and up a long incline with steps. No foe: what
// is to be found is the way, and the one rig that can do everything on it.

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** The plain, the gallery, and the deep level. */
const TOP = 700, MAIN = 1500, DEEP = 2000;
const ledge = (x0: number, x1: number, y: number): MapPiece[] => [slab(ROCK, x0, x1, y, 30), slab(ANCHOR, x0 + 20, x1 - 20, y + 12, 12)];

/** The floor of the incline: 35 degrees, and three steps of 45 with a leaning face, each with a level place before it: who hops short slides back a little and tries again. */
const INCLINE = [3214, MAIN, 3370, 1391, 3500, 1391, 3518, 1346, 3700, 1217, 3830, 1217, 3848, 1172, 4020, 1050, 4150, 1050, 4168, 1005, 4490, TOP];
/** ... and its roof, which begins to rise before each step, so that there is room for a hop. */
const ROOF = [3130, 1340, 3370, 1180, 3430, 1140, 3700, 980, 3760, 940, 4020, 780, 4080, 740, 4170, TOP - 8, 4490, TOP - 8];

export const mission: MissionDef = {
  id: 's1m13',
  title: 'The Way Out Is Down',
  hint: 'Falling is free. Every way up costs something: fuel, grip, or time. Choose one before you go down.',
  map: {
    w: 4900,
    h: 2300,
    pieces: [
      piece(ROCK, [0, TOP, 4900, TOP], [0, 2300, 4900, 2300]),
      piece(DIRT, [0, TOP, 1100, TOP], [0, TOP + 60, 1100, TOP + 60]),
      piece(DIRT, [1500, TOP, 1900, TOP], [1500, TOP + 60, 1900, TOP + 60]),
      piece(DIRT, [2200, TOP, 4170, TOP], [2200, TOP + 60, 4170, TOP + 60]),
      piece(DIRT, [4490, TOP, 4900, TOP], [4490, TOP + 60, 4900, TOP + 60]),
      // The wall: no way over it.
      piece(ROCK, [1900, 0, 2200, 0], [1900, TOP, 2200, TOP]),
      slab(ANCHOR, 1960, 2140, 300, 20),
      // The shaft, with a ledge now on the one side, now on the other.
      piece(AIR, [1100, TOP - 10, 1500, TOP - 10], [1100, MAIN, 1500, MAIN]),
      ...ledge(1100, 1325, 890), ...ledge(1265, 1500, 1100), piece(ROCK, [1265, 1086, 1500, 1102], [1265, 1120, 1500, 1120]), ...ledge(1100, 1325, 1300),
      // The gallery, and the old chimney in its roof.
      piece(AIR, [1490, 1340, 3214, 1340], [1490, MAIN, 3214, MAIN]),
      piece(AIR, [1740, 1100, 1860, 1100], [1740, 1350, 1860, 1350]),
      // The winze, the deep level, and the ramp out of it, which runs up under the floor of the gallery until that ends.
      piece(AIR, [2300, MAIN - 4, 2540, MAIN - 4], [2300, DEEP, 2500, DEEP, 2540, 1972]),
      piece(AIR, [2100, 1850, 2310, 1850], [2100, DEEP, 2310, DEEP]),
      piece(AIR, [2530, MAIN + 60, 2940, MAIN + 60], [2530, 1979, 2940, 1692]),
      piece(AIR, [2938, MAIN - 4, 3214, MAIN - 4], [2938, 1693, 3214, MAIN]),
      ...ledge(2420, 2580, 1750),
      slab(ANCHOR, 2600, 2900, MAIN + 24, 12),
      // The incline, and daylight.
      piece(AIR, ROOF, INCLINE),
      slab(ANCHOR, 0, 4900, 2280, 20),
      // The headframe of the pit, with a hook that hangs into the shaft.
      slab(GIRDER, 1520, 1540, 380, 322),
      girder(1180, 380, 1600, 380),
      girder(1430, 470, 1520, 392),
      slab(GIRDER, 1417, 1423, 392, 380),
      // Nobody rolls off the ends of the world.
      piece(ROCK, [0, 540, 40, 560, 80, TOP + 10], [0, TOP + 60, 80, TOP + 60], 6),
      boulder(4850, TOP - 4, 40),
    ],
  },
  seed: 113,
  wind: 0,
  light: 2,
  start: { x: 300, y: 640 },
  // The rig every match starts with, but without its gun.
  rig: {
    mirror: true,
    beams: [
      [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [4, -1, 2, 0, 'steel'], [2, -2, 4, -1, 'steel'], [2, -4, 2, -2, 'steel'], [2, -4, 0, -2, 'steel'], [0, -5, 0, -2, 'steel'],
      [4, -1, 4, 3, 'plate'], [2, -4, 4, -1, 'plate'], [0, -5, 2, -4, 'plate'],
    ],
    parts: [[4, 3, 'wheel']],
  },
  money: 300,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'track', 'tank'],
  tunes: true,
  secs: 95,
  foes: [],
  things: [
    { t: 'cog', id: 'shaft', x: 1420, y: 860, r: 34 },
    { t: 'cog', id: 'sump', x: 2180, y: 1945, r: 34 },
    { t: 'cog', id: 'attic', x: 1800, y: 1277, r: 34 },
  ],
  goal: { t: 'reach', zone: { x: 4540, y: 500, w: 280, h: 200 } },
  cogs: [
    { t: 'fetch', ids: ['shaft'] },
    { t: 'fetch', ids: ['sump', 'attic'] },
    { t: 'time', secs: 36 },
  ],
};
