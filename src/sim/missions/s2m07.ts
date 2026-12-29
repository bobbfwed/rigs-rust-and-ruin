// A flier with nothing but the tank every rig has: no leg is too long for it, but no two of them go into one. Resting on a pillar fills it in a few
// seconds, the cans do it at once. There is no shop: with a tank more it crosses the lake without a stop, with a second thruster it is only harder to fly.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A pillar of rock from the bed of the lake, wider at the foot, with a level top from x0 to x1. */
const pillar = (x0: number, x1: number, y: number): MapPiece[] => [
  shape(ROCK, [x0 - 6, y + 26, x0 + 26, y, x1 - 26, y, x1 + 6, y + 26, x1 + 12, y + 90, x1 - 6, y + 200, x1 + 40, 1340, x0 - 40, 1340, x0 + 8, y + 220, x0 - 10, y + 100], 6, 0, 16),
  slab(ANCHOR, x0 + 50, x1 - 50, y + 60, 14),
];

export const mission: MissionDef = {
  id: 's2m07',
  title: 'Running on Fumes',
  brief: 'Rest on a pillar to refuel. Cans fill you up at once.',
  hint: 'The needle comes back if you sit still. The cans are quicker.',
  map: {
    w: 3840,
    h: 1400,
    pieces: [
      piece(DIRT, [0, 880, 260, 900, 500, 900, 520, 960, 560, 1330, 3230, 1330, 3250, 960, 3270, 900, 3560, 900, 3840, 860], [0, 1400, 3840, 1400], 8, 60),
      ...pillar(780, 1110, 900),
      ...pillar(1385, 1720, 825),
      ...pillar(2020, 2330, 930),
      ...pillar(2640, 2940, 850),
      slab(ANCHOR, 0, 3840, 1380, 20),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 3840, floor: 1150 }, to: { left: 0, right: 3840, floor: 1150 } },
  },
  seed: 27,
  wind: 0,
  light: 4,
  start: { x: 320, y: 840 },
  rig: {
    mirror: true,
    ballast: 10,
    beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel']],
    parts: [[4, 3, 'wheel'], [0, 2, 'thruster']],
  },
  keep: true,
  money: 0,
  mats: [],
  parts: [],
  refuel: 3,
  secs: 100,
  foes: [],
  things: [
    { t: 'can', id: 'k1', x: 990, y: 865, fuel: 100 },
    { t: 'can', id: 'k2', x: 1905, y: 720, fuel: 120 },
    { t: 'can', id: 'k3', x: 2820, y: 815, fuel: 100 },
    { t: 'can', id: 'k4', x: 2400, y: 600, fuel: 160 },
    { t: 'cog', id: 'high', x: 2520, y: 500 },
    { t: 'cog', id: 'low', x: 2450, y: 975 },
  ],
  goal: { t: 'reach', zone: { x: 3430, y: 740, w: 250, h: 160 } },
  cogs: [
    { t: 'time', secs: 65 },
    { t: 'fetch', ids: ['high'] },
    { t: 'fetch', ids: ['low'] },
  ],
};
