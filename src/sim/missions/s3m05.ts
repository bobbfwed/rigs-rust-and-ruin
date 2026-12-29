// No weapon in the shop: the Core's own beam is all there is, it works once, and it stops at the first Core it meets. But there are two of them. The one behind
// lobs its shells at whoever is seen, wherever that is, and what stands beside him gets its share; the one in front is lighter, and behind both the ground ends.
// (How heavy they are and how far from the edge is measured: driving on with the plain cart shoves neither of them over.)

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m05',
  title: 'Glass Cannon',
  brief: 'No guns. Overcharge fires your Core once, where you aim.',
  hint: 'One shot, two of them. Let the other one help.',
  map: {
    w: 2400,
    h: 1100,
    pieces: [
      // Two hills, the second one with a level top: from up there one sees over the first of the two. Behind them an abyss.
      piece(DIRT, [0, 700, 590, 700, 736, 552, 752, 552, 872, 700, 1030, 700, 1150, 552, 1262, 552, 1370, 700, 1770, 698, 1790, 1100], [0, 1100, 1790, 1100], 4, 90),
      // (Their hearts are harder than any shell, or there would be no cover left after two.)
      shape(ROCK, [610, 704, 738, 566, 750, 566, 856, 704], 2, 0, 16), slab(ANCHOR, 685, 800, 650, 90), slab(ANCHOR, 730, 756, 590, 80),
      shape(ROCK, [1048, 704, 1156, 564, 1256, 564, 1354, 704], 2, 0, 16), slab(ANCHOR, 1125, 1290, 640, 100), slab(ANCHOR, 1160, 1252, 572, 80),
      piece(ROCK, [2000, 1100, 2030, 640, 2400, 610], [2000, 1100, 2400, 1100], 8),
      slab(ANCHOR, 0, 1770, 1080, 20),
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
      // The one in front. It only reaches as far as the last hill.
      rig: {
        ballast: 110,
        beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [-2, 2, -4, 3, 'steel'], [-2, 0, -4, 3, 'steel']],
        parts: [[0, -2, 'scatter', 180]],
      },
      x: 1500,
      y: 640,
      mind: { t: 'turret', range: 330, slack: 6, every: 3 },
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
      x: 1728,
      y: 620,
      mind: { t: 'turret', range: 1000, slack: 3, every: 6 },
      // (Its own shell beside it takes much of it, but not all.)
      hits: 2,
    },
  ],
  things: [
    { t: 'cog', id: 'c1', x: 1206, y: 448 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'money', most: 0 }, { t: 'fetch', ids: ['c1'] }, { t: 'time', secs: 30 }],
};
