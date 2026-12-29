// The first foe: it cannot move, sees no further than 1100 units and aims badly, so there is time to learn the bow of a shell. What it teaches
// is that from below one shoots over the edge of its rise, and that standing still in front of a gun is a choice. Whoever would rather
// drive up to it finds a scattergun in the shop, and a slope that the first rig climbs.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m05',
  title: 'Sitting Duck',
  hint: 'It never moves. So the second shell only has to be better than the first.',
  map: {
    w: 2700,
    h: 1100,
    pieces: [
      // Flat land, a hollow to hide in, and a rise with a level top.
      piece(DIRT, [0, 800, 500, 800, 640, 850, 800, 850, 940, 800, 1420, 792, 1480, 780, 1680, 650, 1730, 640, 2330, 640, 2520, 760, 2700, 770], [0, 1100, 2700, 1100], 5, 80),
      piece(ROCK, [0, 690, 26, 700, 60, 810], [0, 1000, 60, 1000], 4),
      boulder(1130, 806, 22),
      // The gallows behind it, for the second lamp.
      slab(GIRDER, 2240, 2256, 430, 250),
      girder(2110, 430, 2270, 430),
      slab(ANCHOR, 0, 2700, 1080, 20),
    ],
  },
  seed: 12,
  wind: 0,
  light: 2,
  start: { x: 300, y: 740 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'cannon', 'scatter'],
  // A Core as tough as in a match would not mind this gun at all.
  hits: 12,
  secs: 75,
  foes: [
    {
      name: 'Duck',
      // A breast, a back and a tail around the Core, and on its neck the gun. What comes from the front goes off at that body: it takes some shells, and none
      // ends it all by luck. So heavy that nobody shoves it off its rise and out of the world.
      rig: {
        ballast: 500,
        beams: [
          [-2, 2, -4, 4, 'steel'], [-2, 0, -4, 4, 'steel'], [2, 2, 4, 4, 'steel'], [2, 0, 4, 4, 'steel'],
          [-2, 0, -6, -1, 'steel'], [-2, 2, -6, -1, 'steel'],
          [-2, -2, -5, -6, 'plate'], [0, -2, -5, -6, 'steel'], [-6, -1, -5, -6, 'plate'],
          [0, -2, 1, -5, 'steel'], [2, -2, 1, -5, 'steel'], [1, -5, -5, -6, 'plate'],
          [2, -2, 7, -4, 'steel'], [2, 0, 7, -4, 'steel'], [1, -5, 7, -4, 'steel'],
        ],
        parts: [[-5, -6, 'cannon', 170]],
      },
      x: 1930,
      y: 560,
      mind: { t: 'turret', range: 1100, slack: 6, every: 5 },
      hits: 1,
    },
  ],
  things: [
    { t: 'lamp', id: 'front', x: 1745, y: 590 },
    { t: 'lamp', id: 'back', x: 2125, y: 462 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'shoot', ids: ['front', 'back'] },
    { t: 'time', secs: 20 },
    { t: 'money', most: 0 },
  ],
};
