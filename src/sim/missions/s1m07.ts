// A fence of earth between two who cannot hit each other as long as it stands: the neighbour sits in a shed that is open to the fence only. Whoever
// takes the fence down has a clear shot, and so has the neighbour. The other way in is from above, through the turf of the roof.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m07',
  title: 'Good Fences',
  hint: 'Take the fence down, and it is between you two. Or knock on his roof.',
  map: {
    w: 2600,
    h: 1100,
    pieces: [
      // A hillock on this side, garden beds on the other.
      piece(DIRT, [0, 740, 420, 750, 620, 740, 760, 672, 870, 668, 1040, 750, 1400, 750, 1440, 742, 1490, 742, 1530, 750, 1800, 750, 1840, 742, 1890, 742, 1930, 750, 2300, 750, 2420, 690, 2600, 680], [0, 1100, 2600, 1100], 5, 90),
      slab(ANCHOR, 0, 2600, 1080, 20),
      // The fence, tapering to a thin foot, so that little is left standing wherever it breaks. (Rock below, so that shells at the foot dig no ditch.)
      piece(ROCK, [1110, 752, 1330, 752], [1110, 800, 1330, 800], 3),
      shape(DIRT, [1176, 470, 1224, 470, 1222, 630, 1208, 690, 1207, 756, 1193, 756, 1192, 690, 1178, 630], 3, 0, 8),
      // The shed: a back wall of rock, a roof of turf.
      shape(ROCK, [1800, 575, 1842, 575, 1850, 800, 1800, 800], 3, 0, 6),
      slab(ANCHOR, 1812, 1834, 590, 120),
      piece(DIRT, [1566, 596, 1580, 584, 1842, 566], [1566, 602, 1580, 618, 1842, 606], 2),
    ],
  },
  seed: 17,
  wind: 0,
  light: 2,
  start: { x: 320, y: 690 },
  rig: 'starter',
  money: 350,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'scatter', 'mortar'],
  hits: 10,
  secs: 90,
  foes: [
    {
      name: 'Neighbour',
      rig: {
        mirror: true,
        ballast: 500,
        beams: [[2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 2, 1, 4, 'timber'], [0, 2, 1, 4, 'timber'], [2, -2, 0, -4, 'steel']],
        parts: [[0, -4, 'cannon', 160]],
      },
      x: 1710,
      y: 690,
      mind: { t: 'turret', range: 1500, slack: 5, every: 4 },
      hits: 2,
    },
  ],
  things: [
    { t: 'lamp', id: 'lamp1', x: 1460, y: 690 },
    { t: 'lamp', id: 'lamp2', x: 1700, y: 530, r: 22 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'time', secs: 35 },
    { t: 'money', most: 0 },
    { t: 'shoot', ids: ['lamp1', 'lamp2'] },
  ],
};
