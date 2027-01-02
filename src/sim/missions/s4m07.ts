// Two howitzers on a boom, far to one side, have to be flown up a wall: the thrusters belong under the weight, and the weight is not where the Core is.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's4m07',
  title: 'Off Balance',
  brief: 'Both howitzers have to arrive.',
  hint: 'Put the push under the weight, not under the Core.',
  map: {
    w: 2600,
    h: 1300,
    pieces: [
      piece(ROCK, [0, 890, 140, 900, 1100, 900, 1104, 500, 1180, 500, 2460, 500, 2600, 490], [0, 1300, 2600, 1300], 0),
      piece(DIRT, [0, 1020, 700, 1000, 1060, 1010], [0, 1100, 700, 1090, 1060, 1080], 0),
      piece(DIRT, [1180, 640, 1800, 610, 2600, 650], [1180, 730, 1800, 720, 2600, 740], 0),
      slab(ANCHOR, 0, 2600, 1280, 20),
      boulder(80, 892, 34), boulder(2300, 496, 40),
    ],
  },
  seed: 407,
  wind: 0,
  light: 4,
  start: { x: 500, y: 840 },
  rig: {
    beams: [[2, 2, 7, 3, 'steel'], [-2, 2, -4, 3, 'steel'], [-2, 0, -4, 3, 'steel'], [2, 0, 7, -1, 'steel'], [2, -2, 7, -1, 'steel'], [7, -1, 7, 3, 'steel'], [7, -1, 12, -1, 'steel'], [2, -2, 12, -1, 'steel'], [7, 3, 12, -1, 'steel']],
    parts: [[7, 3, 'wheel'], [-4, 3, 'wheel'], [7, -1, 'howitzer', 40], [12, -1, 'howitzer', 40]],
  },
  keep: true,
  money: 700,
  refuel: 3,
  mats: ['timber', 'steel', 'stone'],
  parts: ['wheel', 'thruster', 'tank'],
  gears: ['jets'],
  secs: 60,
  foes: [],
  things: [{ t: 'cog', id: 'beacon', x: 1250, y: 250 }],
  goal: { t: 'reach', zone: { x: 1400, y: 300, w: 300, h: 200 }, bring: { part: 'howitzer', n: 2 } },
  cogs: [{ t: 'fetch', ids: ['beacon'] }, { t: 'money', most: 220 }, { t: 'time', secs: 11 }],
};
