// Many weak foes at night, from both sides: whoever looks at one side has the other in the back. They come in two gangs, and each gang has to cross
// a thin bridge over a hole without a floor. One of them alone is nothing.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { FoeDef, MissionDef, RigSpec } from './types';

/** As little as can drive and shoot: a cradle on two wheels, with a scattergun on its back. */
const MITE: RigSpec = { mirror: true, beams: [], parts: [[2, 2, 'wheel'], [0, -2, 'scatter', 90]] };
const mite = (x: number): FoeDef => ({ name: 'Mite', rig: MITE, x, y: 640, mind: { t: 'chaser', range: 3000, shoots: 1000, slack: 5, every: 2.5 }, hits: 1 });
/** One in each gang is worth more than all the others: a lid of plate and a cannon. Better it never gets up the hill. */
const THUMP: RigSpec = {
  mirror: true,
  beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, 0, 4, -1, 'steel'], [2, -2, 4, -1, 'plate'], [4, -1, 4, 3, 'plate'], [2, -2, 0, -4, 'plate']],
  parts: [[4, 3, 'bigwheel'], [0, -4, 'cannon', 90]],
};
const thump = (x: number): FoeDef => ({ name: 'Thump', rig: THUMP, x, y: 640, mind: { t: 'chaser', range: 3000, shoots: 1000, slack: 5, every: 4 }, hits: 1 });

export const mission: MissionDef = {
  id: 's3m06',
  title: 'Things That Go Bump',
  hint: 'There are two ways to your door, and both are thin.',
  map: {
    w: 4400,
    h: 1100,
    pieces: [
      piece(DIRT, [0, 690, 300, 700, 900, 690, 1400, 704, 1520, 704], [0, 1100, 1510, 1100], 8, 80),
      // The hill in the middle, with a head of rock, and so broad on top that whoever comes up stands on it, and not below its edge.
      piece(DIRT, [1840, 705, 1990, 700, 2170, 632, 2630, 632, 2810, 700, 2960, 705], [1870, 1100, 2930, 1100], 8, 60),
      piece(DIRT, [3280, 704, 3400, 704, 3700, 690, 4100, 700, 4400, 690], [3290, 1100, 4400, 1100], 8, 80),
      slab(ROCK, 2300, 2500, 660, 60),
      // The two bridges: dirt, and thin. Each hangs on the bank of the hill alone and only lies beside the other: cut there, it falls as a whole.
      piece(DIRT, [1530, 704, 1880, 704], [1530, 728, 1690, 724, 1880, 730], 0),
      piece(DIRT, [2920, 704, 3270, 704], [2920, 730, 3110, 724, 3270, 728], 0),
      // (Below the crack: who drives over it is not to take it for an abyss.)
      slab(ROCK, 1480, 1560, 744, 40), slab(ROCK, 3240, 3320, 744, 40),
      // The piers of better bridges.
      slab(GIRDER, 1684, 1696, 860, 240), slab(GIRDER, 3104, 3116, 860, 240),
      boulder(60, 690, 34), boulder(4340, 692, 30),
      slab(ANCHOR, 2300, 2500, 900, 30), slab(ANCHOR, 200, 1300, 1000, 30), slab(ANCHOR, 3500, 4200, 1000, 30),
    ],
  },
  seed: 36,
  wind: 0,
  light: 8,
  dark: true,
  start: { x: 2400, y: 570 },
  rig: 'starter',
  money: 500,
  mats: ['timber', 'steel', 'stone', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar', 'cluster', 'thruster', 'tank'],
  hits: 6,
  secs: 90,
  foes: [mite(900), mite(3900), thump(3990), mite(4080), mite(290), thump(200), mite(110)],
  things: [
    { t: 'mine', id: 'm1', x: 2060, y: 662 },
    { t: 'mine', id: 'm2', x: 2740, y: 662 },
    { t: 'cog', id: 'c1', x: 2060, y: 590 }, { t: 'cog', id: 'c2', x: 2740, y: 590 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'money', most: 120 }, { t: 'time', secs: 29 }, { t: 'fetch', ids: ['c1', 'c2'] }],
};
