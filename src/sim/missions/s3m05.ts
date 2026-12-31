// No weapon in the shop: the Core's own beam is all there is, it works once, and it stops at the first Core it meets. But there are two of them. The one on the
// far side of the abyss lobs its shells at whoever is seen, wherever that is, and what stands beside him gets its share; the one on this side is light, and behind
// it the ground ends. (Nobody drives over there: when both stood on this side, a cart that only held the throttle shoved them over the edge, or was one inch short of it.)

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m05',
  title: 'Glass Cannon',
  brief: 'No guns. Overcharge fires your Core once, where you aim.',
  hint: 'One shot, two of them. Let the other one help.',
  map: {
    w: 2580,
    h: 1100,
    pieces: [
      // Two hills, the second one with a level top: from up there one sees over the first of the two. Behind them an abyss, wide enough for a rig to fall all the way.
      piece(DIRT, [0, 700, 590, 700, 736, 552, 752, 552, 872, 700, 1030, 700, 1150, 552, 1262, 552, 1370, 700, 1690, 698], [0, 1100, 1690, 1100], 4, 90),
      // (Their hearts are harder than any shell, or there would be no cover left after two.)
      shape(ROCK, [610, 704, 738, 566, 750, 566, 856, 704], 2, 0, 16), slab(ANCHOR, 685, 800, 650, 90), slab(ANCHOR, 730, 756, 590, 80),
      shape(ROCK, [1048, 704, 1156, 564, 1256, 564, 1354, 704], 2, 0, 16), slab(ANCHOR, 1125, 1290, 640, 100), slab(ANCHOR, 1160, 1252, 572, 80),
      // The far side is higher, so that from close behind the Hammer one still does not see past it, but from beside its wreck one does.
      piece(ROCK, [2280, 640, 2420, 636, 2580, 610], [2280, 1100, 2580, 1100], 4),
      slab(ANCHOR, 0, 1690, 1080, 20),
    ],
  },
  seed: 35,
  wind: 0,
  light: 7,
  start: { x: 240, y: 640 },
  // A cart, and nothing else.
  rig: {
    mirror: true,
    beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel']],
    parts: [[4, 3, 'wheel']],
  },
  money: 200,
  mats: ['timber', 'steel', 'stone', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel'],
  hits: 7,
  secs: 60,
  foes: [
    {
      name: 'Hammer',
      // The one on this side. It only reaches as far as the last hill.
      rig: {
        ballast: 110,
        beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [-2, 2, -4, 3, 'steel'], [-2, 0, -4, 3, 'steel']],
        parts: [[0, -2, 'scatter', 180]],
      },
      x: 1480,
      y: 640,
      mind: { t: 'turret', range: 330, slack: 6, every: 2.7 },
      hits: 1,
    },
    {
      name: 'Anvil',
      rig: {
        ballast: 250,
        beams: [
          [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [-2, 2, -4, 3, 'steel'], [-2, 0, -4, 3, 'steel'],
          [-2, -2, 0, -4, 'steel'], [2, -2, 0, -4, 'steel'],
          // (Its armour is a roof and a skirt. In front of its Core there is nothing, so that the beam does there what it promises.)
          [-4, 3, -4, 1, 'plate'], [-2, 2, -4, 1, 'steel'], [-2, -2, -4, -2, 'reactive'], [0, -4, -4, -2, 'steel'],
        ],
        parts: [[0, -4, 'mortar', 195]],
      },
      x: 2340,
      y: 580,
      // (It is aimed at over a wide gap: the page shows both sides of it.)
      inView: true,
      // (So good a shot that whoever is beside the Hammer is a danger to it.)
      mind: { t: 'turret', range: 1530, slack: 2, every: 6 },
      // (The beam ends it when it strikes the body; into its feet, at about y 620, it does nothing. Whoever loses by that shot has missed, and saw it.)
      hits: 1,
    },
  ],
  things: [
    // (Clearly above what the cart reaches when it bounces over the top, and clearly below a mast of 40.)
    { t: 'cog', id: 'c1', x: 1206, y: 436 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'money', most: 0 }, { t: 'fetch', ids: ['c1'] }, { t: 'time', secs: 30 }],
};
