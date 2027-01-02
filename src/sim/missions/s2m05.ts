// An old gallery full of mines, and in the middle of it a stretch that is too low for the rig as it stands. All mines can be seen from the
// start: few, and each of them hurts. Rock reaches the top of the world, so there is no way over it.
// One mine lies on the thin neck by which a tongue of dirt hangs over a pit: whoever sets it off, by a shell or with something long in front, has a
// hole to get over afterwards. So no single trick does it all: what clears the way in one place opens a gap in another, or wears off.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** The floor of the gallery: down into the hill and up again. The roof runs along above it. */
const FLOOR = [0, 700, 380, 700, 900, 722, 1080, 736, 1420, 760, 1960, 760, 2300, 734, 2720, 700, 3000, 690];
const floor = (x: number): number => {
  let i = 2;
  while (i < FLOOR.length - 2 && x > FLOOR[i]!) i += 2;
  return Math.round(FLOOR[i - 1]! + ((FLOOR[i + 1]! - FLOOR[i - 1]!) * (x - FLOOR[i - 2]!)) / (FLOOR[i]! - FLOOR[i - 2]!));
};
/** Clear height: the rig one comes with needs 96. In the low stretch 66: a cradle on wheels and hardly more. */
const HIGH = 116, LOW = 66;
const ROOF = [
  [380, 160], [420, HIGH], [900, HIGH], [1025, HIGH], [1070, 190], [1310, 190], [1360, HIGH], [1452, HIGH], [1476, LOW], [1794, LOW], [1818, HIGH], [2300, HIGH], [2680, HIGH], [2720, 160],
].flatMap(([x, up]) => [x!, floor(x!) - up!]);

/** Where the floor is gone, and where that hangs which lies over it. */
const PIT = 1096, FAR = 1220, NECK = 1206;

const mine = (id: string, x: number) => ({ t: 'mine', id, x, y: floor(x) - 4, power: 2.5 }) as const;
const hanging = (id: string, x: number) => ({ t: 'mine', id, x, y: floor(x) - 82, power: 2.5 }) as const;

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
      slab(ANCHOR, 0, PIT, 980, 20), slab(ANCHOR, FAR, 3000, 980, 20),
      // The pit, and over it a tongue of dirt that hangs on the far side by a neck, with a mine on the neck.
      piece(AIR, [PIT, floor(PIT) - 6, FAR, floor(FAR) - 6], [PIT, 1000, FAR, 1000], 0),
      piece(DIRT, [PIT + 12, floor(PIT + 12), FAR, floor(FAR)], [PIT + 12, floor(PIT + 12) + 12, PIT + 44, floor(PIT + 44) + 32, NECK - 24, floor(NECK) + 32, NECK - 12, floor(NECK) + 10, FAR, floor(FAR) + 10], 0),
      // (A dip in the neck for the mine.)
      piece(AIR, [NECK - 12, floor(NECK) - 8, NECK + 12, floor(NECK) - 8], [NECK - 12, floor(NECK - 12), NECK - 6, floor(NECK) + 5, NECK + 6, floor(NECK) + 5, NECK + 12, floor(NECK + 12)], 0),
    ],
  },
  seed: 205,
  wind: 0,
  light: 5,
  start: { x: 200, y: 630 },
  // The rig every match starts with, roof and all, but without its gun: what sets off a mine from afar has to be bought or built.
  rig: {
    mirror: true,
    beams: [
      [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [4, -1, 2, 0, 'steel'], [2, -2, 4, -1, 'steel'], [2, -4, 2, -2, 'steel'], [2, -4, 0, -2, 'steel'], [0, -5, 0, -2, 'steel'],
      [4, -1, 4, 3, 'plate'], [2, -4, 4, -1, 'plate'], [0, -5, 2, -4, 'plate'],
    ],
    parts: [[4, 3, 'wheel']],
  },
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter'],
  // So few that hardly any rig bears a second mine.
  hits: 1,
  secs: 75,
  foes: [],
  things: [
    mine('m1', 640), hanging('h1', 915),
    { ...mine('neck', NECK), y: floor(NECK) + 1 },
    mine('m2', 1640),
    mine('m4', 2200), hanging('h2', 2440),
    // In the shafts, each beside a mine that hangs at its edge: a hop from right below gets there.
    { t: 'cog', id: 'near', x: 975, y: floor(975) - 128 },
    { t: 'cog', id: 'far', x: 2500, y: floor(2500) - 128 },
  ],
  goal: { t: 'reach', zone: { x: 2760, y: 490, w: 200, h: 200 } },
  cogs: [
    { t: 'money', most: 60 },
    { t: 'fetch', ids: ['near', 'far'] },
    { t: 'time', secs: 17 },
  ],
};
