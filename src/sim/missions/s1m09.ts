// A pit between two guns, and a shop that has nothing that shoots. What it teaches: what each material is good for, what flak and dome do, and that
// whoever keeps moving is hard to hit. Neither gun can be reached; the time has to be lived through.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, slab } from '../pieces';
import type { FoeDef, MissionDef } from './types';

/** A gun behind its parapet, too heavy to be moved and too tough to fall to its own shells. */
const gun = (name: string, x: number, facing: number, slack: number): FoeDef => ({
  name,
  rig: {
    mirror: true,
    ballast: 600,
    beams: [[2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 2, 1, 4, 'steel'], [0, 2, 1, 4, 'steel'], [2, -2, 0, -4, 'steel'], [2, -2, 5, 0, 'plate'], [2, 0, 5, 0, 'steel']],
    parts: [[0, -4, 'cannon', facing]],
  },
  x,
  y: 400,
  mind: { t: 'turret', range: 2400, slack, every: 4 },
  hits: 40,
});

export const mission: MissionDef = {
  id: 's1m09',
  title: 'The Best Defense is Defense',
  brief: 'Stay alive for 40 seconds.',
  hint: 'Nothing in the shop shoots. Plenty of it stops things.',
  map: {
    w: 2400,
    h: 1000,
    pieces: [
      // Two cliffs with a gun on each, and between them the pit, with ledges that a cart gets onto. The crevices keep everybody out of the dead corner
      // right below a gun.
      piece(DIRT, [0, 480, 440, 480], [0, 1000, 460, 1000], 6, 26),
      piece(DIRT, [540, 640, 680, 645, 815, 778, 900, 782, 1500, 782, 1585, 778, 1720, 645, 1860, 640], [530, 1000, 1870, 1000], 6, 26),
      piece(DIRT, [1960, 480, 2400, 480], [1940, 1000, 2400, 1000], 6, 26),
      slab(ANCHOR, 0, 450, 980, 20),
      slab(ANCHOR, 540, 1860, 980, 20),
      slab(ANCHOR, 1950, 2400, 980, 20),
      slab(ANCHOR, 250, 420, 560, 20),
      slab(ANCHOR, 1980, 2150, 560, 20),
      piece(ROCK, [0, 520, 420, 520], [0, 960, 420, 960], 8),
      piece(ROCK, [1980, 520, 2400, 520], [1980, 960, 2400, 960], 8),
    ],
  },
  seed: 19,
  wind: 0,
  light: 3,
  start: { x: 1200, y: 720 },
  rig: 'bare',
  money: 600,
  mats: ['timber', 'steel', 'stone', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'flak', 'dome'],
  hits: 4,
  secs: 45,
  // (Right aims ahead of whoever moves, Left at where they are.)
  foes: [gun('Left', 330, 40, 4), gun('Right', 2070, 140, 1.9)],
  things: [
    { t: 'cog', id: 'cog1', x: 640, y: 600 },
    { t: 'cog', id: 'cog2', x: 1760, y: 600 },
    { t: 'cog', id: 'cog3', x: 1200, y: 590 },
  ],
  goal: { t: 'survive', secs: 40 },
  cogs: [
    { t: 'money', most: 100 },
    { t: 'fetch', ids: ['cog1', 'cog2'] },
    { t: 'fetch', ids: ['cog3'] },
  ],
};
