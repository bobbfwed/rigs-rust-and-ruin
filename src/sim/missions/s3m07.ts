// The bridge ends too early, and the truck is too heavy to jump the rest. It has a short boom in front already, and what is long enough reaches the other
// side before it tips; what has grip takes the ravine. There are no thrusters here: with two of them one hop was the whole mission, and nobody built anything.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m07',
  title: 'The Bridge Is Out',
  hint: 'Be longer than the hole. Or go through it.',
  map: {
    w: 3200,
    h: 1500,
    pieces: [
      // The near bank, the ravine, and the far bank with a worn edge. Its walls are steep, but no trap: a track or big wheels climb them. Only the
      // last bit is steeper, or a single wheel more would do for everything.
      piece(DIRT, [0, 610, 300, 600, 880, 600, 1300, 1100, 1556, 1100, 1890, 712, 1950, 622, 1974, 598, 2300, 590, 2640, 584, 2790, 496, 3010, 492, 3200, 510], [0, 1500, 3200, 1500], 0, 14),
      // What is left of the bridge and of its piers.
      girder(840, 600, 1682, 600), slab(GIRDER, 996, 1008, 612, 150), slab(GIRDER, 1236, 1248, 612, 110), slab(GIRDER, 1476, 1488, 612, 70),
      boulder(120, 606, 30),
      slab(ANCHOR, 200, 780, 720, 24), slab(ANCHOR, 2150, 2900, 720, 24), slab(ANCHOR, 0, 3200, 1480, 20),
      slab(ROCK, 1306, 1550, 1106, 40),
    ],
  },
  seed: 37,
  wind: 0,
  light: 6,
  start: { x: 420, y: 540 },
  rig: {
    ballast: 280,
    beams: [
      [2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 0, 5, -1, 'steel'], [2, -2, 5, -1, 'steel'], [5, -1, 5, 4, 'steel'], [2, -2, 0, -4, 'steel'],
      [-2, 2, -5, 4, 'steel'], [-2, 0, -5, 4, 'steel'], [-2, 0, -5, -1, 'steel'], [-2, -2, -5, -1, 'steel'], [-5, -1, -5, 4, 'steel'], [-2, -2, 0, -4, 'steel'],
      // The boom.
      [5, 4, 9, 4, 'steel'], [5, -1, 9, -2, 'steel'], [9, -2, 5, 4, 'timber'], [9, -2, 9, 4, 'timber'],
    ],
    parts: [[5, 4, 'wheel'], [-5, 4, 'wheel'], [0, -4, 'cannon', 40]],
  },
  keep: true,
  money: 1000,
  mats: ['timber', 'steel', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'tank', 'cannon'],
  hits: 10,
  refuel: 3,
  secs: 90,
  foes: [
    {
      name: 'Toll Keeper',
      rig: { mirror: true, beams: [[2, 2, 4, 4, 'steel'], [2, 0, 4, 4, 'steel'], [2, -2, 0, -4, 'steel']], parts: [[0, -4, 'cannon', 140]] },
      x: 2880, y: 440, mind: { t: 'turret', range: 1300, slack: 6, every: 5 }, hits: 2,
    },
  ],
  things: [
    // A trail through the ravine, for whoever takes the hole for the end: it is a way as well.
    { t: 'can', id: 'f1', x: 1470, y: 1072, fuel: 120 }, { t: 'can', id: 'f2', x: 1748, y: 846, fuel: 120 },
    { t: 'cog', id: 'c1', x: 1150, y: 820 },
    // Beyond the end of the bridge, and so high above it that no hop alone gets there: it takes a mast, and a full hop at the very end.
    { t: 'cog', id: 'c2', x: 1880, y: 440 },
  ],
  goal: { t: 'reach', zone: { x: 2330, y: 390, w: 260, h: 210 } },
  cogs: [{ t: 'time', secs: 14 }, { t: 'money', most: 200 }, { t: 'fetch', ids: ['c1', 'c2'] }],
};
