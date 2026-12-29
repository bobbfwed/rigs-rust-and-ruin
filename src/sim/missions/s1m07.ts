// A foe that cannot be seen from the ground lobs mortar shells over a wall. It teaches that there is more than one way past a wall: over it in a
// high bow, over it from higher up, or through its gate, which is only earth.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m07',
  title: 'Good Fences',
  hint: 'Over it, through it, or from higher up.',
  map: {
    w: 2600,
    h: 1100,
    pieces: [
      // A hillock on this side, garden beds on the other.
      piece(DIRT, [0, 740, 420, 750, 620, 740, 760, 660, 900, 655, 1040, 750, 1400, 750, 1440, 742, 1490, 742, 1530, 750, 1800, 750, 1840, 742, 1890, 742, 1930, 750, 2300, 750, 2420, 690, 2600, 680], [0, 1100, 2600, 1100], 5, 90),
      slab(ANCHOR, 0, 2600, 1080, 20),
      // Paving, so that whoever shoots at the gate from close by does not dig a ditch in front of it.
      piece(ROCK, [1110, 752, 1330, 752], [1110, 800, 1330, 800], 3),
      // The wall, with a gate that somebody has filled up with earth.
      shape(ROCK, [1160, 800, 1156, 500, 1172, 470, 1224, 470, 1240, 500, 1236, 800], 5, 0, 12),
      slab(ANCHOR, 1184, 1212, 500, 80),
      piece(AIR, [1150, 615, 1246, 615], [1150, 750, 1246, 750]),
      piece(DIRT, [1178, 610, 1218, 610], [1178, 754, 1218, 754]),
    ],
  },
  seed: 17,
  wind: 0,
  light: 2,
  start: { x: 320, y: 690 },
  rig: 'starter',
  money: 400,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar'],
  hits: 12,
  secs: 90,
  foes: [
    {
      name: 'Neighbour',
      rig: {
        mirror: true,
        ballast: 500,
        beams: [[2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 2, 1, 4, 'steel'], [0, 2, 1, 4, 'steel'], [2, -2, 0, -4, 'steel']],
        parts: [[0, -4, 'mortar', 120]],
      },
      x: 1680,
      y: 690,
      mind: { t: 'turret', range: 1500, slack: 9, every: 6 },
      hits: 1.6,
    },
  ],
  things: [
    { t: 'lamp', id: 'lamp1', x: 1460, y: 690 },
    { t: 'lamp', id: 'lamp2', x: 1860, y: 690 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'time', secs: 20 },
    { t: 'money', most: 0 },
    { t: 'shoot', ids: ['lamp1', 'lamp2'] },
  ],
};
