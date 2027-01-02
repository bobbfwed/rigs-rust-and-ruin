// The only safe place is a patch of clear air that travels, always at the same pace: a little slower than small wheels. Whoever is held up has the storm from behind, whoever only
// hurries drives out at the front. The climb stops the rig one comes with and nothing better. What a rig gains on the flat is what a detour costs: the cave below the gap is so
// deep that big wheels alone are too late, and the storm so strong that a whole rig stands about ten seconds of it, which is the lead of whoever runs ahead at the end.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, girder, off, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

/** Six humps, each as high as a small wheel can take without a stop. */
const HUMPS = Array.from({ length: 6 }, (_, i) => [3900 + i * 100, 800, 3935 + i * 100, 772, 3965 + i * 100, 772]).flat();
/** The bottom of the gap. */
const PIT = 920;
/** From there a cave leads back under the table. */
const CAVE = 2650;
const ROAD = [
  0, 790, 60, 800, 900, 800, 1500, 900, 2300, 900, 2485, 640, 3100, 640,
  3106, PIT, 3330 - (PIT - 712) * 0.82, PIT, 3330, 712, 3352, 672, 3392, 640,
  3600, 640, ...HUMPS, 4500, 800, 5480, 800, 5600, 780,
];
/** Where nothing may be left that holds a rig: paving that no gun breaks. */
const DOOR = [1560, 900, 1900, 900];

export const mission: MissionDef = {
  id: 's2m11',
  title: 'The Clear Patch',
  hint: 'Small wheels stall on the climb. A fast rig earns a lead on the patch, and a lead pays for a detour.',
  map: {
    w: 5600,
    h: 1300,
    pieces: [
      piece(DIRT, ROAD, [0, 1300, 5600, 1300], 0, 70),
      shape(AIR, [CAVE, PIT, CAVE + 6, PIT - 70, CAVE + 40, PIT - 104, 3040, PIT - 112, 3130, PIT - 112, 3130, PIT], 0, 0, 20),
      // The gate: a wall up to the sky, and in it a leaf of dirt that comes down at the first hit, whole.
      piece(ROCK, [1716, 0, 1824, 0], [1728, 766, 1812, 766], 0),
      slab(ANCHOR, 1745, 1795, 0, 744),
      girder(1718, 760, 1822, 760),
      piece(ANCHOR, DOOR, off(0, 16, DOOR), 0),
      slab(DIRT, 1765, 1775, 782, 90),
      shape(ROCK, [5440, 810, 5452, 720, 5500, 668, 5600, 640, 5600, 820], 6, 0, 24),
      boulder(30, 790, 26),
      slab(ANCHOR, 0, 5600, 1280, 20),
    ],
    // Both edges go at about 100 a second, and soon: who stands at the start only waits. Small wheels make 140 on the flat.
    ruin: { kind: 'storm', from: { left: -100, right: 700, floor: 1300 }, to: { left: 4500, right: 5200, floor: 1300 }, wait: 1, secs: 46, round: 10 },
  },
  seed: 211,
  wind: 0,
  light: 3,
  start: { x: 450, y: 740 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'tank', 'cannon', 'scatter'],
  tunes: true,
  secs: 60,
  foes: [],
  things: [
    { t: 'lamp', id: 'l1', x: 1300, y: 700, r: 22 },
    { t: 'lamp', id: 'l2', x: 3500, y: 520, r: 22 },
    { t: 'cog', id: 'rear', x: 60, y: 760 },
    { t: 'cog', id: 'pit', x: CAVE + 40, y: PIT - 36 },
  ],
  goal: { t: 'reach', zone: { x: 4950, y: 600, w: 300, h: 200 } },
  cogs: [
    { t: 'shoot', ids: ['l1', 'l2'] },
    { t: 'fetch', ids: ['rear', 'pit'] },
    { t: 'time', secs: 40 },
  ],
};
