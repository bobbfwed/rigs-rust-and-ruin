// One guardian with three heads in its lair above a gate. It sees nearly the whole way, and whoever is in the open gets a volley: one shell from each
// head. Then all three have to load, and that is the time to run in. Two ways lead past it, and both have to cross the light: the road, with its pit and
// its gap, and the old drain underneath, whose roof has fallen in just in front of the lair. What helps on both: that it sleeps, that it has lost a head, armour.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m02',
  title: 'Cerberus',
  hint: 'What hangs by a thread falls by a shell.',
  map: {
    w: 2500,
    h: 1100,
    pieces: [
      piece(DIRT, [0, 800, 340, 800, 380, 950, 454, 950, 456, 800, 2500, 800], [0, 1100, 2500, 1100], 4, 70),
      // The road, a slab of rock over the drain.
      piece(ROCK, [446, 800, 2500, 800], [446, 900, 2500, 900], 2),
      // The cliff, from the top of the map down.
      piece(ROCK, [1570, 0, 2500, 0], [1570, 800, 2500, 800], 10),
      slab(ANCHOR, 480, 1060, 846, 16), slab(ANCHOR, 1060, 1150, 812, 10), slab(ANCHOR, 1396, 1510, 816, 10), slab(ANCHOR, 1530, 1880, 846, 16), slab(ANCHOR, 1040, 1200, 954, 12), slab(ANCHOR, 1370, 1480, 954, 12),
      slab(ANCHOR, 1640, 1960, 640, 14),
      slab(ANCHOR, 1860, 2460, 60, 300),
      // The lair, with its doorstep.
      shape(ROCK, [1500, 600, 1600, 588, 1720, 588, 1720, 680, 1580, 680, 1530, 640], 3, 0, 16),
      shape(AIR, [1540, 400, 1640, 370, 1760, 400, 1800, 480, 1800, 596, 1540, 596], 4, 0, 30),
      // The gate, and the hall behind it.
      slab(AIR, 1560, 2060, 690, 110),
      shape(AIR, [2040, 800, 2040, 600, 2120, 540, 2330, 540, 2420, 600, 2420, 800], 4, 0, 40),
      // The drain, from the pit to the floor of the hall, and the gap in its roof.
      shape(AIR, [440, 872, 1870, 872, 2060, 798, 2290, 798, 1890, 950, 440, 950], 2, 0, 10),
      shape(AIR, [1190, 790, 1384, 790, 1376, 880, 1070, 880, 1150, 838], 3, 0, 10),
      // (What fell in lies below the gap, and slows down whoever crosses the light.)
      shape(ROCK, [1180, 956, 1220, 928, 1256, 908, 1300, 906, 1340, 926, 1390, 956], 2, 0, 14),
      shape(ANCHOR, [1188, 959, 1224, 933, 1258, 913, 1299, 911, 1337, 930, 1382, 959], 0, 0, 14),
      // What hangs in the drain on a thin neck, a rig's length behind the light: cut there, it falls as a whole, and nothing of it stays. It can be hit from the dark before
      // the light, and by whoever stands in front of it, where no shell comes down.
      // (Its neck begins in a hollow of the roof, so that no stub is left in the way.)
      shape(AIR, [1450, 880, 1468, 838, 1508, 838, 1520, 880], 1, 0, 8),
      shape(DIRT, [1482, 832, 1485, 850, 1481, 862, 1484, 882, 1472, 888, 1468, 906, 1476, 924, 1502, 924, 1510, 906, 1506, 888, 1494, 882, 1491, 864, 1495, 850, 1492, 832], 0, 0, 4),
      // The barricade on the road stands on a thin foot, for the same reason.
      shape(DIRT, [1001, 804, 1001, 772, 984, 764, 988, 704, 1002, 690, 1020, 694, 1034, 722, 1032, 766, 1017, 772, 1017, 804], 1, 0, 8),
      // The crag with the Bone.
      shape(ROCK, [700, 336, 740, 326, 800, 326, 836, 336, 820, 370, 770, 410, 726, 374], 3, 0, 14), slab(ANCHOR, 716, 820, 332, 10), slab(ANCHOR, 750, 790, 344, 30),
      // (Between the cliff and the road a thin hollow was left behind the hall.)
      slab(ROCK, 2426, 2500, 788, 26),
      slab(ANCHOR, 0, 2500, 1080, 20),
    ],
  },
  seed: 32,
  wind: 0,
  light: 6,
  start: { x: 110, y: 740 },
  // Two wheels and a gun, and nothing that stops a shell.
  rig: {
    mirror: true,
    beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'timber']],
    parts: [[4, 3, 'wheel'], [0, -4, 'cannon', 40]],
  },
  money: 500,
  mats: ['timber', 'steel', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar', 'emp', 'thruster', 'tank'],
  hits: 4,
  secs: 90,
  foes: [
    {
      name: 'Cerberus',
      rig: {
        ballast: 900,
        beams: [
          // Four legs and a tail.
          [-2, 2, -4, 4, 'steel'], [0, 2, -4, 4, 'steel'], [-2, 2, -1, 4, 'steel'], [0, 2, -1, 4, 'steel'], [0, 2, 1, 4, 'steel'], [2, 2, 1, 4, 'steel'], [2, 2, 4, 4, 'steel'], [0, 2, 4, 4, 'steel'],
          [2, -2, 6, -5, 'steel'], [2, 0, 6, -5, 'steel'],
          // Three necks, of timber: a good hit breaks one.
          [-2, 0, -8, 0, 'timber'], [-2, -2, -8, 0, 'timber'],
          [-2, -2, -7, -5, 'timber'], [0, -2, -7, -5, 'timber'],
          [-2, -2, -4, -8, 'timber'], [0, -2, -4, -8, 'timber'],
          // Its hide.
          [-2, -2, -4, 1, 'plate'], [-4, 1, -2, 2, 'plate'],
        ],
        parts: [[-4, -8, 'mortar', 150], [-8, 0, 'cannon', 210], [-7, -5, 'cluster', 195]],
      },
      x: 1650,
      y: 540,
      mind: { t: 'turret', range: 1000, slack: 1, every: 0.1 },
      hits: 12,
    },
    {
      // What it gnaws at as long as nobody comes nearer: three shells, a pause, three shells. So its rhythm is to be seen before one is in its light.
      name: 'Bone',
      friend: true,
      rig: { ballast: 600, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [-2, 2, -4, 3, 'steel'], [-2, 0, -4, 3, 'steel']], parts: [] },
      x: 768,
      y: 290,
      mind: { t: 'idle' },
      hits: 400,
    },
  ],
  things: [
    // In the middle of the light, a hand's breadth higher than a rig that just fits the drain: for a hop, or something on top.
    { t: 'cog', id: 'c1', x: 1282, y: 824 },
    // At the very back of the lair: past three heads and a tail.
    { t: 'lamp', id: 'l1', x: 1772, y: 562 },
  ],
  goal: { t: 'reach', zone: { x: 2150, y: 560, w: 250, h: 260 } },
  cogs: [{ t: 'fetch', ids: ['c1'] }, { t: 'shoot', ids: ['l1'] }, { t: 'time', secs: 24 }],
};
