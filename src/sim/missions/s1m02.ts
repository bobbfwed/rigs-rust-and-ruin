// A ditch that does no harm, to find out about the hop; a gap that any full hop clears; and a second one, a little wider and so close behind
// that the fuel for it is not back yet. The needle is all one has to see.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m02',
  title: 'Mind the Gap',
  hint: 'Hold it longer. And fill the needle before the run-up, not at the edge.',
  map: {
    w: 2700,
    h: 1000,
    pieces: [
      // The sides of the ditch rise 40 degrees: a cart drives out of it again.
      piece(DIRT, [0, 600, 600, 600, 672, 660, 702, 660, 774, 600, 1130, 600], [0, 1000, 1070, 1000], 0, 70),
      piece(DIRT, [1320, 600, 1670, 600], [1390, 1000, 1610, 1000], 0, 70),
      piece(DIRT, [1920, 600, 2200, 600, 2320, 580, 2700, 580], [2000, 1000, 2700, 1000], 0, 70),
      // Nobody rolls off the end of the world.
      piece(ROCK, [0, 480, 30, 490, 66, 610], [0, 800, 66, 800], 4),
      // What is left of the bridges.
      girder(1040, 600, 1150, 600),
      girder(1300, 600, 1400, 600),
      girder(1590, 600, 1690, 600),
      girder(1900, 600, 2000, 600),
      slab(ANCHOR, 0, 1070, 980, 20),
      slab(ANCHOR, 1400, 1600, 980, 20),
      slab(ANCHOR, 1980, 2700, 980, 20),
    ],
  },
  seed: 22,
  wind: 0,
  light: 1,
  start: { x: 220, y: 550 },
  rig: {
    mirror: true,
    beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel']],
    parts: [[4, 3, 'wheel']],
  },
  money: 150,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'tank'],
  secs: 60,
  foes: [],
  things: [
    // Low in the first gap: a full hop goes over it, a shorter one takes it along, and keeps fuel for the second gap.
    { t: 'cog', id: 'low', x: 1222, y: 600, r: 24 },
    // Over the island between the gaps, for a hop straight up. It costs the fuel for the next gap.
    { t: 'cog', id: 'high', x: 1450, y: 452 },
  ],
  goal: { t: 'reach', zone: { x: 2340, y: 400, w: 220, h: 200 } },
  cogs: [
    { t: 'fetch', ids: ['low'] },
    { t: 'time', secs: 15 },
    { t: 'fetch', ids: ['high'] },
  ],
};
