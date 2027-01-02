// A tour: four lamps on four levels of a canyon, and two guards that need not be beaten. Nobody is in a hurry at first; what has to be found is the order, and a
// place from which each lamp can be shot. The stair is made of falls, which do a rig no harm, but there is no way back up it for wheels.

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { FoeDef, MissionDef, RigSpec } from './types';

/** On a wide foot, so that it does not go over the edge at the first knock. */
const post = (gun: 'cannon' | 'mortar'): RigSpec => ({ mirror: true, ballast: 80, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'timber']], parts: [[0, -4, gun, 150]] });
const porch: FoeDef = { name: 'Porch', rig: post('cannon'), x: 1980, y: 1040, mind: { t: 'turret', range: 1300, slack: 5, every: 4 }, hits: 3, extra: true };
const cellar: FoeDef = { name: 'Cellar', rig: post('mortar'), x: 3020, y: 2440, mind: { t: 'turret', range: 850, slack: 6, every: 6 }, hits: 3, extra: true };

/** A step of the stair: it grows out of the west wall, each a little further than the one above. */
const step = (y: number, x1: number): MapPiece[] => [shape(ROCK, [840, y, x1, y, x1 + 4, y + 16, x1 - 60, y + 52, 840, y + 90], 5, 0, 16), slab(ANCHOR, 850, x1 - 60, y + 20, 14)];
/** A shelf on the east wall, for whoever flies. */
const shelf = (y: number, x0: number): MapPiece[] => [shape(ROCK, [x0, y, 3360, y, 3360, y + 100, x0 + 60, y + 52, x0 - 4, y + 16], 5, 0, 16), slab(ANCHOR, x0 + 60, 3340, y + 20, 14)];

export const mission: MissionDef = {
  id: 's3m12',
  title: 'Curfew',
  brief: 'Put out all four lamps.',
  hint: 'One burns high, one deep, one inside, and one moves. From the stair you do not come back up: look before you fall.',
  map: {
    w: 3900,
    h: 2800,
    pieces: [
      piece(ROCK, [0, 700, 900, 700, 902, 2500, 3298, 2500, 3300, 500, 3900, 500], [0, 2800, 3900, 2800], 0),
      slab(DIRT, 0, 890, 700, 40), slab(DIRT, 3310, 3900, 500, 40),
      // The cave under the west wall.
      piece(AIR, [480, 2390, 540, 2360, 910, 2352], [480, 2500, 540, 2500, 910, 2500]),
      // (The third is a landing: long enough to stop on.)
      ...step(1000, 1050), ...step(1300, 1200), ...step(1600, 1480), ...step(1900, 1600), ...step(2200, 1720),
      // (The lower one is a roof over the moving lamp: shells from the rim that miss the high lamp came down on it, and two lamps went out at once.)
      ...shelf(1100, 3000), ...shelf(1800, 2640),
      // The pillar: the river has taken its foot, so there is a road below it, and a chimney from there to its top.
      shape(ROCK, [1900, 1100, 2300, 1100, 2296, 2080, 2250, 2230, 2190, 2320, 2010, 2320, 1950, 2230, 1904, 2080], 8, 0, 20),
      // (Between its anchors, level with the lamp in it, it is plain rock: a drill gets in from the side.)
      slab(ANCHOR, 1940, 2030, 1140, 460), slab(ANCHOR, 2170, 2260, 1140, 920), slab(ANCHOR, 1950, 2030, 1810, 250),
      piece(AIR, [2054, 1080, 2146, 1080], [2054, 2200, 2010, 2340, 2190, 2340, 2146, 2200]),
      slab(GIRDER, 2214, 2226, 800, 310),
      // The sump, and the ramp out of it.
      piece(AIR, [2450, 2490, 2920, 2490], [2450, 2680, 2620, 2680, 2920, 2500]),
      boulder(150, 706, 34),
      shape(ROCK, [-40, 440, 40, 460, 70, 580, 100, 720, -40, 720], 6, 0, 20),
      shape(ROCK, [3940, 240, 3860, 260, 3836, 380, 3800, 520, 3940, 520], 6, 0, 20),
      slab(ANCHOR, 60, 400, 900, 1700), slab(ANCHOR, 3450, 3850, 700, 1900), slab(ANCHOR, 0, 3900, 2770, 20), slab(ANCHOR, 750, 800, 800, 1500),
    ],
  },
  seed: 312,
  wind: 0,
  light: 5,
  start: { x: 330, y: 640 },
  rig: 'starter',
  money: 700,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'drill', 'cluster', 'thruster', 'tank'],
  gears: ['gyro', 'jets'],
  hits: 10,
  refuel: 3,
  secs: 110,
  foes: [porch, cellar],
  things: [
    { t: 'lamp', id: 'a', x: 560, y: 2430, r: 20 },
    { t: 'lamp', id: 'b', x: 2220, y: 776, r: 22 },
    { t: 'lamp', id: 'c', x: 2100, y: 1700, r: 20 },
    { t: 'lamp', id: 'd', x: 2750, y: 2000, r: 20, path: { x: 3200, y: 2000, secs: 6 } },
    { t: 'lamp', id: 'glass', x: 670, y: 2402, r: 18 },
    { t: 'cog', id: 'deep', x: 2530, y: 2640, r: 34 },
  ],
  goal: { t: 'destroy', lamps: ['a', 'b', 'c', 'd'] },
  cogs: [{ t: 'fetch', ids: ['deep'] }, { t: 'time', secs: 32 }, { t: 'spare', ids: ['glass'] }],
};
