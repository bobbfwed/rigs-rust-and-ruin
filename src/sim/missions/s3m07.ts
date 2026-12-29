// The bridge ends too early, and the truck is too heavy to jump the rest. What is long enough reaches the other side before it tips; what has grip takes
// the ravine; what has enough thrusters needs no bridge. The cargo cannot be left behind, so nobody gets around the question.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m07',
  title: 'The Bridge Is Out',
  hint: 'Be longer than the hole. Or be elsewhere.',
  map: {
    w: 3200,
    h: 1400,
    pieces: [
      // The near bank, the ravine (50 degrees on this side, 56 on the other), and the far bank, a little higher.
      piece(DIRT, [0, 610, 300, 600, 1100, 600, 1435, 1000, 1702, 1000, 1985, 586, 2300, 582, 2640, 584, 2790, 496, 3010, 492, 3200, 510], [0, 1400, 3200, 1400], 0, 14),
      // What is left of the bridge and of its piers.
      girder(1060, 600, 1665, 600), slab(GIRDER, 1196, 1208, 612, 130), slab(GIRDER, 1456, 1468, 612, 90),
      boulder(120, 606, 30),
      slab(ANCHOR, 300, 1000, 720, 24), slab(ANCHOR, 2150, 2900, 720, 24), slab(ANCHOR, 0, 3200, 1380, 20),
      slab(ROCK, 1440, 1696, 1006, 40),
    ],
  },
  seed: 37,
  wind: 0,
  light: 6,
  start: { x: 420, y: 540 },
  rig: {
    mirror: true,
    ballast: 220,
    beams: [
      [2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 0, 5, -1, 'steel'], [2, -2, 5, -1, 'steel'], [5, -1, 5, 4, 'steel'],
      [2, -2, 0, -4, 'steel'],
    ],
    parts: [[5, 4, 'wheel'], [0, -4, 'cannon', 40]],
  },
  keep: true,
  money: 900,
  mats: ['timber', 'steel', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'thruster', 'tank', 'cannon'],
  hits: 10,
  secs: 90,
  foes: [
    {
      name: 'Toll Keeper',
      rig: { mirror: true, beams: [[2, 2, 4, 4, 'steel'], [2, 0, 4, 4, 'steel'], [2, -2, 0, -4, 'steel']], parts: [[0, -4, 'cannon', 140]] },
      x: 2880, y: 440, mind: { t: 'turret', range: 1300, slack: 6, every: 5 }, hits: 2,
    },
  ],
  things: [
    { t: 'mine', id: 'm1', x: 1840, y: 350, power: 2 },
    // Where one slides down who only drives off the end.
    { t: 'mine', id: 'm2', x: 1766, y: 890, power: 2 },
    { t: 'cog', id: 'c1', x: 1300, y: 750 },
  ],
  goal: { t: 'reach', zone: { x: 2330, y: 390, w: 260, h: 210 } },
  cogs: [{ t: 'time', secs: 25 }, { t: 'money', most: 200 }, { t: 'fetch', ids: ['c1'] }],
};
