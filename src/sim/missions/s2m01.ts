// The road was cut off close behind the last hill: from where one stands the leap falls short, whatever the hop. The run-up is up there, behind the player:
// down that slope a rig gets three times as fast as its wheels, and then the leap carries far beyond the edge. The other ways cost money and patience:
// down into the chasm, which hurts nobody, and up its far wall, which is too steep for the rig as it is.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m01',
  title: 'Leap of Faith',
  hint: 'Full run-up, full hop, and do not look down.',
  map: {
    w: 3400,
    h: 1450,
    pieces: [
      // Hill, brink, chasm, low road. The hill is just steep enough (48 degrees) that wheels slide down it instead of braking, and not too steep for the first rig to
      // back up. The far wall (62 degrees) asks for better wheels. Its upper edge is round, so that whoever lands on it rolls on instead of hanging there.
      piece(DIRT, [0, -40, 50, -20, 84, 60, 130, 86, 200, 90, 645, 90, 695, 102, 745, 128, 1000, 408, 1051, 438, 1140, 440, 1156, 600, 1150, 1246, 1535, 1240, 1569, 1214, 1759, 856, 1787, 816, 1819, 788, 1859, 770, 1915, 760, 2300, 756, 2700, 720, 3400, 720], [0, 1450, 3400, 1450], 6, 110),
      // The brink is rock, so that it is the same after every try.
      shape(ROCK, [1020, 436, 1160, 440, 1170, 470, 1130, 520, 1000, 500], 0, 0, 14),
      // What is left of the bridge: its first yards, and a piece that lies behind the flag.
      girder(1040, 430, 1180, 440, 0, 12),
      shape(GIRDER, [2780, 706, 2796, 700, 2960, 672, 2964, 684, 2800, 724, 2780, 724], 0, 0, 4),
      boulder(2960, 716, 40),
      slab(ANCHOR, 0, 3400, 1430, 20),
      slab(ANCHOR, 200, 500, 260, 20),
    ],
  },
  seed: 201,
  wind: 0,
  light: 3,
  start: { x: 1090, y: 390 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'track', 'tank'],
  tunes: true,
  secs: 60,
  foes: [],
  things: [
    { t: 'cog', id: 'high', x: 1400, y: 380 },
    { t: 'cog', id: 'deep', x: 1225, y: 1205 },
  ],
  goal: { t: 'reach', zone: { x: 2420, y: 540, w: 260, h: 220 } },
  cogs: [
    { t: 'money', most: 0 },
    { t: 'time', secs: 14 },
    // One hangs over the chasm, the other lies at the bottom of it: whoever wants both has to climb.
    { t: 'fetch', ids: ['high', 'deep'] },
  ],
};
