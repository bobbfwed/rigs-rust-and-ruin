// A flier with nothing but the tank every rig has, and a lake that no full tank crosses. On the way there are a high pillar near the shore, a low rock in the middle that
// goes under before long, and two cans high up (close together, so that whoever misses the first may still get the other). Whoever rests on everything comes to the rock
// too late, and whoever flies straight on runs dry within sight of the flag. The water stays below the high pillar and below the far shore, which is level right up to its
// edge: who has arrived there stays there. There is no shop: with a tank more it crosses the lake without a stop.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/**
 * A pillar of rock from the bed of the lake with a level top from x0 to x1. Its shoulders slope gently: whoever comes in a little low or short
 * rolls up instead of falling off or dithering at the rim.
 */
const pillar = (x0: number, x1: number, y: number): MapPiece[] => [
  shape(ROCK, [x0 - 96, y + 50, x0, y, x1, y, x1 + 96, y + 50, x1 + 84, y + 140, x1 + 10, y + 230, x1 + 50, 1340, x0 - 50, 1340, x0 - 10, y + 230, x0 - 84, y + 140], 5, 0, 16),
  slab(ANCHOR, x0 + 40, x1 - 40, y + 60, 14),
];

export const mission: MissionDef = {
  id: 's2m07',
  title: 'Running on Fumes',
  brief: 'Resting on the ground refuels you. A can does it at once.',
  hint: 'One tank is not enough. Be at the low rock early, or go by the cans high up.',
  map: {
    w: 3400,
    h: 1400,
    pieces: [
      piece(DIRT, [0, 880, 260, 900, 480, 900, 520, 940, 540, 1000, 580, 1330, 2746, 1330, 2772, 1000, 2780, 904, 2796, 886, 2900, 868, 2940, 860, 3200, 860, 3400, 820], [0, 1400, 3400, 1400], 8, 60),
      ...pillar(780, 1020, 880),
      ...pillar(1440, 1760, 1010),
      slab(ANCHOR, 0, 3400, 1380, 20),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 3400, floor: 1160 }, to: { left: 0, right: 3400, floor: 900 }, wait: 0, secs: 29 },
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
  secs: 80,
  foes: [],
  things: [
    { t: 'can', id: 'can', x: 1840, y: 650, fuel: 160 },
    { t: 'can', id: 'next', x: 1930, y: 630, fuel: 160 },
    { t: 'cog', id: 'high', x: 2000, y: 500 },
    { t: 'cog', id: 'low', x: 1890, y: 940 },
  ],
  goal: { t: 'reach', zone: { x: 3050, y: 700, w: 250, h: 160 } },
  cogs: [
    { t: 'time', secs: 40 },
    { t: 'fetch', ids: ['high'] },
    { t: 'fetch', ids: ['low'] },
  ],
};
