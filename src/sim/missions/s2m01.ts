// The gap is twice as wide as any hop, but the far side lies far below, and whoever jumps from high up comes down far away. The road ends
// at the brink in broken girders, and a cog hangs in the air where a good leap goes: that has to say it all. Falling short hurts nobody, and
// the chasm is no trap either: whoever has the wheels for it climbs out on the far side.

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
      // High road, chasm, low road. The far wall rises 58 degrees: too steep for the wheels one comes with, not for better ones. Its upper edge is round,
      // so that whoever lands on it rolls on instead of hanging there.
      piece(DIRT, [0, 400, 640, 400, 900, 412, 1140, 440, 1156, 600, 1150, 1246, 1390, 1240, 1424, 1214, 1644, 856, 1672, 816, 1704, 788, 1744, 770, 1800, 760, 2300, 756, 2700, 720, 3400, 720], [0, 1450, 3400, 1450], 6, 110),
      // The brink is rock, so that it is the same after every try.
      shape(ROCK, [960, 422, 1160, 440, 1170, 470, 1130, 520, 1000, 500], 5, 0, 14),
      // What is left of the bridge: its first yards, and a piece that lies behind the flag.
      girder(1040, 430, 1180, 440, 0, 12),
      shape(GIRDER, [2780, 706, 2796, 700, 2960, 672, 2964, 684, 2800, 724, 2780, 724], 0, 0, 4),
      boulder(2960, 716, 40),
      slab(ANCHOR, 0, 3400, 1430, 20),
      slab(ANCHOR, 60, 260, 600, 20),
    ],
  },
  seed: 201,
  wind: 0,
  light: 3,
  start: { x: 200, y: 340 },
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
