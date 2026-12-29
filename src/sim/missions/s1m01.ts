// The first mission. All there is to find out: a Core creeps, wheels drive, and one builds before one drives. Nobody shoots.
// A bare Core cannot make it: at the crawl of its cradle (36 units a second), and also hopping whenever its fuel allows (28 seconds), it is still on
// its way when the time is up.

import { ANCHOR, DIRT } from '../constants';
import { piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m01',
  title: 'Baby Steps',
  hint: 'Wheels go on the bottom.',
  map: {
    w: 2400,
    h: 1000,
    pieces: [
      // Low waves from one end to the other. No slope is steeper than 14 degrees.
      piece(DIRT, [0, 640, 420, 640, 640, 610, 820, 650, 1040, 620, 1240, 668, 1450, 622, 1650, 640, 1800, 604, 2400, 604], [0, 1000, 2400, 1000], 8, 90),
      slab(ANCHOR, 0, 2400, 980, 20),
    ],
  },
  seed: 11,
  wind: 0,
  light: 1,
  start: { x: 300, y: 560 },
  rig: 'bare',
  money: 300,
  mats: ['timber', 'steel'],
  parts: ['wheel'],
  secs: 24,
  foes: [],
  things: [
    // Over the road, a little higher than a small rig reaches: for whoever hops, or builds a mast.
    { t: 'cog', id: 'cog', x: 1040, y: 505 },
  ],
  goal: { t: 'reach', zone: { x: 1960, y: 400, w: 220, h: 220 } },
  cogs: [
    { t: 'fetch', ids: ['cog'] },
    { t: 'time', secs: 16 },
    // Two wheels cost 80.
    { t: 'money', most: 90 },
  ],
};
