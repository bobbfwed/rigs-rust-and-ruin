// Precise flying: two walls with one gate each, a mine on every lip, and a great needle that hangs with its point just above the ground: its eye is the
// last gate. What passes easily is small; what is as big as the rig of a match clips something. The second wall has a patch of dirt, for whoever would
// rather shoot a gate without mines. Along the floor there is a crawl hole in every wall, for a low cart that does not mind a bang.

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef, ThingDef } from './types';

const FLOOR = 1100;
/** The crawl holes are this high. */
const CRAWL = 58;

/** A wall from the top of the map down to a crawl hole at the floor, with a gate from `top` to `low`. A sill sticks out at each lip. */
function wall(x: number, top: number, low: number): MapPiece[] {
  const under = FLOOR - CRAWL;
  return [
    slab(ROCK, x - 20, x + 20, 0, top, 4), slab(ROCK, x - 20, x + 20, low, under - low, 4),
    slab(ANCHOR, x - 8, x + 8, 0, top - 14), slab(ANCHOR, x - 8, x + 8, low + 14, under - low - 28),
    slab(GIRDER, x - 30, x + 30, top - 12, 12), slab(GIRDER, x - 30, x + 30, low, 12),
  ];
}
/** The mines of a gate, on its upper and its lower lip, and the one in the crawl hole below. */
function mines(name: string, x: number, top: number, low: number): ThingDef[] {
  return [
    { t: 'mine', id: `${name}-top`, x, y: top + 10 },
    { t: 'mine', id: `${name}-low`, x, y: low - 10 },
    { t: 'mine', id: `${name}-floor`, x, y: FLOOR - 14 },
  ];
}

export const mission: MissionDef = {
  id: 's3m01',
  title: 'Thread the Needle',
  hint: 'The smaller the thread, the bigger the eye.',
  map: {
    w: 2900,
    h: 1300,
    pieces: [
      piece(DIRT, [0, 1080, 460, 1080, 640, FLOOR, 1500, FLOOR, 1530, 1290], [0, 1300, 1530, 1300], 6, 90),
      piece(DIRT, [1990, 1290, 2040, 700, 2100, 680, 2900, 680], [1990, 1300, 2900, 1300], 6, 90),
      ...wall(760, 820, 990),
      ...wall(1240, 570, 760),
      // The patch of dirt in the second wall.
      slab(AIR, 1210, 1270, 810, 180),
      slab(DIRT, 1222, 1258, 810, 180),
      // The needle: a blunt end that comes down from above, the eye, and a point just over the floor.
      shape(GIRDER, [1660, -60, 1740, -60, 1744, 288, 1734, 334, 1712, 346, 1688, 346, 1666, 334, 1656, 288], 0, 0, 24),
      shape(GIRDER, [1666, 548, 1688, 536, 1712, 536, 1734, 548, 1744, 592, 1738, 900, 1706, 1290, 1694, 1290, 1662, 900, 1656, 592], 0, 0, 20),
      slab(ANCHOR, 1690, 1710, 0, 318), slab(ANCHOR, 1692, 1708, 572, 708),
      // (No ground in the chasm: who falls in is out at once.)
      slab(ANCHOR, 0, 1530, 1280, 20), slab(ANCHOR, 1990, 2900, 1280, 20),
    ],
  },
  seed: 31,
  wind: 0,
  light: 5,
  start: { x: 250, y: 1030 },
  rig: 'bare',
  money: 400,
  mats: ['timber', 'steel', 'plate'],
  parts: ['thruster', 'tank', 'wheel', 'cannon', 'scatter'],
  gears: ['jets'],
  hits: 6,
  // It is flown in stages, and waiting for fuel is no fun.
  refuel: 3,
  secs: 100,
  foes: [],
  things: [
    ...mines('a', 760, 820, 990),
    ...mines('b', 1240, 570, 760),
    { t: 'mine', id: 'c-top', x: 1700, y: 358 },
    { t: 'mine', id: 'c-low', x: 1700, y: 526 },
    // Off the straight way: one high up between the walls, one deep behind the needle.
    { t: 'cog', id: 'c1', x: 1000, y: 470 },
    { t: 'cog', id: 'c2', x: 1860, y: 830 },
    { t: 'can', id: 'can', x: 1420, y: 1070, fuel: 120 },
    { t: 'can', id: 'can2', x: 1930, y: 760, fuel: 120 },
  ],
  goal: { t: 'reach', zone: { x: 2480, y: 480, w: 300, h: 200 } },
  cogs: [{ t: 'fetch', ids: ['c1', 'c2'] }, { t: 'money', most: 170 }, { t: 'time', secs: 35 }],
};
