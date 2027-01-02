// A foe behind a dome and two flak guns: an honest shell never arrives. But they come on whenever anything flies at them, large or small, they last only some
// seconds in all, a pulse puts them to sleep, and the dome covers one side. The hills on the way are harder than any shell: behind them there is time to tire it, and from the edge of the abyss there is none.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A hill with a heart of rock, to stand behind. */
const hill = (x: number): MapPiece[] => [
  piece(DIRT, [x - 190, 902, x - 40, 780, x + 40, 780, x + 190, 902], [x - 190, 930, x + 190, 930], 2),
  shape(ROCK, [x - 160, 906, x - 36, 794, x + 36, 794, x + 160, 906], 2, 0, 16), slab(ANCHOR, x - 46, x + 46, 850, 50), slab(ANCHOR, x - 24, x + 24, 806, 50),
];

export const mission: MissionDef = {
  id: 's3m13',
  title: 'Nothing Gets Through',
  hint: 'Its shield and its flak get tired, and they can be put to sleep. A small shell wakes them as well as a big one.',
  map: {
    w: 3000,
    h: 1300,
    pieces: [
      piece(DIRT, [0, 900, 1650, 900], [0, 1300, 1620, 1300], 0, 80), slab(ANCHOR, 100, 1560, 1080, 40),
      // An abyss too wide for any hop: whoever could drive up to it had won with two scatterguns from inside its shield.
      piece(ROCK, [1860, 760, 2300, 760, 2420, 900, 3000, 900], [1890, 1300, 3000, 1300], 3),
      ...hill(900), ...hill(1300),
      slab(ANCHOR, 1900, 2270, 776, 60), slab(ANCHOR, 2200, 2900, 1080, 40),
      shape(ROCK, [-40, 640, 50, 660, 90, 780, 130, 920, -40, 920], 6, 0, 20),
      shape(ROCK, [3040, 620, 2950, 650, 2916, 770, 2870, 920, 3040, 920], 6, 0, 20),
      slab(ANCHOR, 0, 3000, 1284, 16),
    ],
  },
  seed: 313,
  wind: 0,
  light: 6,
  start: { x: 500, y: 840 },
  rig: 'starter',
  money: 500,
  mats: ['timber', 'steel', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar', 'cluster', 'emp', 'tank'],
  tunes: true,
  hits: 7,
  secs: 70,
  foes: [
    {
      name: 'Bastion',
      rig: {
        ballast: 500,
        beams: [
          [-2, 2, -5, 4, 'steel'], [-2, 0, -5, 4, 'steel'], [2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [-2, -2, 0, -5, 'steel'], [2, -2, 0, -5, 'steel'],
          [-2, 0, -6, -1, 'steel'], [-2, -2, -6, -1, 'steel'], [2, 0, 6, -1, 'steel'], [2, -2, 6, -1, 'steel'], [-2, -2, -4, -4, 'steel'], [0, -5, -4, -4, 'steel'],
        ],
        parts: [[0, -5, 'cannon', 195], [-4, -4, 'dome', 150], [-6, -1, 'flak'], [6, -1, 'flak'], [-5, 4, 'cannon', 205]],
      },
      x: 2000, y: 700, mind: { t: 'turret', range: 2000, slack: 4, every: 3 }, hits: 3,
    },
  ],
  things: [{ t: 'lamp', id: 'heart', x: 1990, y: 640, r: 16 }],
  goal: { t: 'destroy' },
  cogs: [{ t: 'shoot', ids: ['heart'] }, { t: 'money', most: 100 }, { t: 'time', secs: 26 }],
};
