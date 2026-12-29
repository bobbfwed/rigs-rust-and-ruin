// A storm of rust comes from behind at nearly the speed of the rig: the first mission against the clock, with a clock one can see. It teaches what an
// engine, a tank or bigger wheels are for, and that a stop costs more than a detour. What is safe is under a roof at the other end.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m08',
  title: 'The Floor Is Rust',
  hint: 'Never stop, and save the full hop for the hole. A slip is not the end: drive on.',
  map: {
    w: 4600,
    h: 1000,
    pieces: [
      // A ditch, a rise to a table with a hole behind it, and a second table that breaks off above a field of scrap.
      piece(DIRT, [0, 650, 900, 650, 960, 700, 1010, 700, 1070, 650, 1500, 650, 1660, 550, 2100, 550], [0, 1000, 2100, 1000], 6, 70),
      piece(DIRT, [2270, 562, 2290, 550, 2745, 550, 2762, 560, 2790, 690, 2930, 690, 2970, 676, 3010, 676, 3050, 690, 3090, 690, 3130, 674, 3170, 674, 3210, 690, 3260, 690, 3300, 676, 3340, 676, 3380, 690, 3480, 690, 3600, 640, 4600, 640], [2270, 1000, 4600, 1000], 6, 70),
      slab(ANCHOR, 0, 2100, 980, 20),
      slab(ANCHOR, 2270, 4600, 980, 20),
      // A gangway over the field, for whoever still has a hop left.
      girder(2920, 550, 3460, 560, 0, 18),
      slab(ANCHOR, 3170, 3210, 557, 8),
      // The shelter.
      shape(ROCK, [4060, 520, 4100, 490, 4420, 490, 4440, 700, 4380, 700, 4370, 530, 4080, 535], 4, 0, 14),
      slab(ANCHOR, 4130, 4360, 502, 12),
    ],
    ruin: { kind: 'storm', from: { left: -350, right: 4600, floor: 1000 }, to: { left: 4040, right: 4600, floor: 1000 }, secs: 31 },
  },
  seed: 18,
  wind: 0,
  light: 3,
  start: { x: 250, y: 600 },
  rig: 'starter',
  money: 350,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'tank', 'cannon'],
  tunes: true,
  secs: 45,
  foes: [],
  things: [
    { t: 'cog', id: 'cog1', x: 85, y: 612 },
    { t: 'cog', id: 'cog2', x: 3150, y: 648 },
    // (Both straight ahead of whoever drives, at the height of a gun.)
    { t: 'lamp', id: 'lamp1', x: 2060, y: 440, r: 24 },
    { t: 'lamp', id: 'lamp2', x: 4180, y: 455, r: 24 },
  ],
  goal: { t: 'reach', zone: { x: 4110, y: 535, w: 240, h: 105 } },
  cogs: [
    { t: 'time', secs: 25 },
    { t: 'fetch', ids: ['cog1', 'cog2'] },
    { t: 'shoot', ids: ['lamp1', 'lamp2'] },
  ],
};
