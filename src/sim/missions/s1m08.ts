// A storm of rust comes from behind at nearly the speed of the rig: the first mission against the clock, with a clock one can see. It teaches what an
// engine, a tank or bigger wheels are for, and that a stop costs more than a detour. What is safe is under a roof at the other end.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m08',
  title: 'The Floor Is Rust',
  hint: 'It does not hurry. It just never stops.',
  map: {
    w: 4600,
    h: 1000,
    pieces: [
      // A ditch, a rise to a table with a hole behind it, and a second table that breaks off above a field of scrap.
      piece(DIRT, [0, 650, 900, 650, 960, 700, 1010, 700, 1070, 650, 1500, 650, 1660, 550, 2100, 550], [0, 1000, 2100, 1000], 6, 70),
      piece(DIRT, [2270, 550, 2760, 550, 2776, 690, 2940, 690, 2965, 660, 2990, 690, 3060, 690, 3085, 656, 3110, 690, 3200, 690, 3225, 660, 3250, 690, 3320, 690, 3345, 656, 3370, 690, 3500, 690, 3600, 640, 4600, 640], [2270, 1000, 4600, 1000], 6, 70),
      slab(ANCHOR, 0, 2100, 980, 20),
      slab(ANCHOR, 2270, 4600, 980, 20),
      // A gangway over the field, for whoever still has a hop left.
      girder(2920, 550, 3460, 560, 0, 18),
      slab(ANCHOR, 3170, 3210, 557, 8),
      // The shelter.
      shape(ROCK, [4060, 520, 4100, 490, 4420, 490, 4440, 700, 4380, 700, 4370, 530, 4080, 535], 4, 0, 14),
      slab(ANCHOR, 4130, 4360, 502, 12),
    ],
    ruin: { kind: 'storm', from: { left: -300, right: 4600, floor: 1000 }, to: { left: 4040, right: 4600, floor: 1000 }, secs: 32 },
  },
  seed: 18,
  wind: 0,
  light: 3,
  start: { x: 250, y: 600 },
  rig: 'starter',
  money: 350,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'tank'],
  tunes: true,
  secs: 45,
  foes: [],
  things: [
    { t: 'cog', id: 'cog1', x: 985, y: 675 },
    { t: 'cog', id: 'cog2', x: 3155, y: 662 },
    { t: 'lamp', id: 'lamp1', x: 1960, y: 370, r: 22 },
    { t: 'lamp', id: 'lamp2', x: 4250, y: 390, r: 22 },
  ],
  goal: { t: 'reach', zone: { x: 4110, y: 535, w: 240, h: 105 } },
  cogs: [
    { t: 'time', secs: 25 },
    { t: 'fetch', ids: ['cog1', 'cog2'] },
    { t: 'shoot', ids: ['lamp1', 'lamp2'] },
  ],
};
