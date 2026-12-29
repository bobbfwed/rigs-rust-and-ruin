// An old gallery full of mines, and in the middle of it a stretch that is too low for the rig as it stands. All mines can be seen from the
// start: few, and each of them hurts. Rock reaches the top of the world, so there is no way over it.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** The floor of the gallery: down into the hill and up again. The roof runs along above it. */
const FLOOR = [0, 700, 380, 700, 900, 722, 1290, 760, 1910, 760, 2300, 732, 2720, 700, 3000, 690];
const floor = (x: number): number => {
  let i = 2;
  while (i < FLOOR.length - 2 && x > FLOOR[i]!) i += 2;
  return Math.round(FLOOR[i - 1]! + ((FLOOR[i + 1]! - FLOOR[i - 1]!) * (x - FLOOR[i - 2]!)) / (FLOOR[i]! - FLOOR[i - 2]!));
};
/** Clear height: the rig one comes with needs 96. In the low stretch 66: a cradle on wheels and hardly more. */
const HIGH = 116, LOW = 66;
const ROOF = [
  [380, 160], [420, HIGH], [900, HIGH], [1282, HIGH], [1306, LOW], [1894, LOW], [1918, HIGH], [2300, HIGH], [2680, HIGH], [2720, 160],
].flatMap(([x, up]) => [x!, floor(x!) - up!]);

const mine = (id: string, x: number) => ({ t: 'mine', id, x, y: floor(x) - 4, power: 1.5 }) as const;
const hanging = (id: string, x: number) => ({ t: 'mine', id, x, y: floor(x) - 82, power: 1.5 }) as const;

export const mission: MissionDef = {
  id: 's2m05',
  title: 'Watch Your Step',
  hint: 'Something has to touch them first. It need not be you.',
  map: {
    w: 3000,
    h: 1000,
    pieces: [
      piece(DIRT, FLOOR, [0, 1000, 3000, 1000], 0, 60),
      // The gallery stands in rock, so that mines and shells leave no holes that hold the wheels.
      piece(ROCK, FLOOR.slice(2, -2), FLOOR.slice(2, -2).map((v, i) => (i % 2 ? v + 50 : v)), 0),
      piece(ROCK, [380, 0, 2720, 0], ROOF, 0),
      // Two old air shafts, up to the daylight.
      piece(AIR, [925, 0, 1025, 0], [925, floor(925) - 100, 1025, floor(1025) - 100], 0),
      piece(AIR, [2450, 0, 2550, 0], [2450, floor(2450) - 100, 2550, floor(2550) - 100], 0),
      // What holds the three blocks of the roof up.
      slab(ANCHOR, 600, 700, 60, 20), slab(ANCHOR, 1550, 1650, 60, 20), slab(ANCHOR, 2590, 2670, 60, 20),
      slab(ANCHOR, 0, 3000, 980, 20),
    ],
  },
  seed: 205,
  wind: 0,
  light: 5,
  start: { x: 200, y: 630 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter'],
  // So few that no rig gets through by simply holding a key: one mine is a warning, four are the end.
  hits: 1,
  secs: 75,
  foes: [],
  things: [
    mine('m1', 640), hanging('h1', 915),
    mine('m2', 1480), mine('m3', 1760),
    mine('m4', 2180), hanging('h2', 2440),
    // In the shafts, each beside a mine that hangs at its edge: a hop from right below gets there.
    { t: 'cog', id: 'near', x: 975, y: floor(975) - 128 },
    { t: 'cog', id: 'far', x: 2500, y: floor(2500) - 128 },
  ],
  goal: { t: 'reach', zone: { x: 2760, y: 490, w: 200, h: 200 } },
  cogs: [
    { t: 'money', most: 60 },
    { t: 'fetch', ids: ['near', 'far'] },
    { t: 'time', secs: 28 },
  ],
};
