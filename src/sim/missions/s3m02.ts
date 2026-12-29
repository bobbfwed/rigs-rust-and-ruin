// One guardian with three heads in its lair above a gate. It cannot follow and cannot look below its own feet, but it aims ahead of whoever runs, and
// it is far too tough to be shot to pieces in the time there is. So it is to be passed, not beaten: asleep, blind, or underneath.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m02',
  title: 'Cerberus',
  hint: 'Three heads, one sleep. Or mind the drain.',
  map: {
    w: 2500,
    h: 1100,
    pieces: [
      // The road to the gate, with a pit in it: the hop over it is short, and whoever drops in finds the drain.
      piece(DIRT, [0, 790, 300, 796, 520, 800, 564, 950, 644, 950, 646, 800, 1600, 800, 2500, 800], [0, 1100, 2500, 1100], 5, 70),
      // The cliff, from the top of the map down.
      piece(ROCK, [1570, 0, 2500, 0], [1570, 800, 2500, 800], 10),
      piece(ROCK, [640, 800, 2500, 800], [640, 900, 2500, 900], 2),
      slab(ANCHOR, 670, 2050, 846, 16),
      slab(ANCHOR, 1640, 1960, 640, 14),
      slab(ANCHOR, 1860, 2460, 60, 300),
      // The lair, with its doorstep.
      shape(ROCK, [1500, 600, 1600, 588, 1720, 588, 1720, 680, 1580, 680, 1530, 640], 3, 0, 16),
      shape(AIR, [1540, 400, 1640, 370, 1760, 400, 1800, 480, 1800, 596, 1540, 596], 4, 0, 30),
      // The gate, and the hall behind it.
      slab(AIR, 1560, 2060, 690, 110),
      shape(AIR, [2040, 800, 2040, 600, 2120, 540, 2330, 540, 2420, 600, 2420, 800], 4, 0, 40),
      // The drain, from the pit to the floor of the hall.
      shape(AIR, [630, 876, 2060, 876, 2150, 798, 2280, 798, 2100, 950, 630, 950], 2, 0, 10),
      slab(DIRT, 760, 790, 870, 84),
      // The barricade on its thin foot: nobody runs past in one go who has not shot it down before.
      shape(DIRT, [1311, 804, 1311, 772, 1294, 764, 1298, 704, 1312, 690, 1330, 694, 1344, 722, 1342, 766, 1327, 772, 1327, 804], 1, 0, 8),
      slab(ANCHOR, 0, 2500, 1080, 20),
    ],
  },
  seed: 32,
  wind: 0,
  light: 6,
  start: { x: 140, y: 740 },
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
          // Three necks.
          [-2, 0, -8, 0, 'steel'], [-2, -2, -8, 0, 'steel'],
          [-2, -2, -8, -6, 'steel'], [0, -2, -8, -6, 'steel'],
          [-2, -2, -4, -10, 'steel'], [0, -2, -4, -10, 'steel'],
          // Its hide.
          [-2, -2, -4, 1, 'plate'], [-4, 1, -2, 2, 'plate'],
        ],
        parts: [[-8, 0, 'scatter', 215], [-8, -6, 'railgun', 195], [-4, -10, 'cannon', 175]],
      },
      x: 1650,
      y: 540,
      mind: { t: 'turret', range: 850, slack: 0.6, every: 0.4 },
      hits: 12,
    },
  ],
  things: [
    { t: 'lamp', id: 'l1', x: 1535, y: 330 },
    { t: 'lamp', id: 'l2', x: 1535, y: 230 },
    { t: 'lamp', id: 'l3', x: 1490, y: 670 },
  ],
  goal: { t: 'reach', zone: { x: 2170, y: 560, w: 230, h: 270 } },
  cogs: [{ t: 'shoot', ids: ['l1', 'l2', 'l3'] }, { t: 'money', most: 200 }, { t: 'time', secs: 30 }],
};
