// The last mission: a journey through what the player knows, a leap, a gallery with a mine, one stone in a lake of rust, and over the first hill the
// Warden on its deck. One rig has to do both, so what is built for the fight has to fit through the door. The Warden stands so far back that nobody can hit
// it from a place where it cannot hit them: they come into each other's reach on the crest of that hill, and its first shells are long in the air. And it
// does not end at once: see the deck.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef, RigSpec } from './types';

/** On feet far apart, plated toward the road. No single gun of it is much stronger than another: what it does, it does by not stopping. It never moves by itself. */
const WARDEN: RigSpec = {
  ballast: 220,
  beams: [
    [2, 2, 6, 4, 'steel'], [6, 4, 10, 6, 'steel'], [2, 0, 6, 4, 'steel'], [-2, 2, -6, 4, 'steel'], [-6, 4, -10, 6, 'steel'], [-2, 0, -6, 4, 'steel'],
    [2, 0, 7, -1, 'steel'], [2, -2, 7, -1, 'steel'], [-2, 0, -7, -1, 'steel'], [-2, -2, -7, -1, 'steel'],
    [-7, -1, -10, 6, 'steel'], [7, -1, 10, 6, 'steel'], [-7, -1, -6, 4, 'steel'], [7, -1, 6, 4, 'steel'],
    [2, -2, 3, -6, 'steel'], [0, -2, 3, -6, 'steel'], [-2, -2, -3, -6, 'steel'], [0, -2, -3, -6, 'steel'], [-3, -6, 3, -6, 'steel'],
    [-3, -6, -7, -1, 'plate'], [3, -6, 7, -1, 'plate'], [-3, -6, 0, -9, 'steel'], [3, -6, 0, -9, 'steel'],
  ],
  parts: [[0, -9, 'mortar', 120], [-7, -1, 'cannon', 160], [7, -1, 'cannon', 20], [-3, -6, 'cannon', 135], [3, -6, 'cannon', 45]],
};
/** The stone in the lake. */
const pillar = (x: number, w: number): MapPiece[] => [shape(ROCK, [x, 850, x + w, 850, x + w - 10, 980, x + w + 14, 1400, x - 14, 1400, x + 10, 980], 3, 0, 12), slab(ANCHOR, x + 40, x + w - 40, 1100, 40)];

/** What lies between two brinks, 60 lower. Its sides are so steep that wheels need a run or a hop. */
const sunk = (x0: number, x1: number): MapPiece[] => [piece(ROCK, [x0 - 4, 850, x0 + 44, 908, x1 - 44, 908, x1 + 4, 850], [x0 - 4, 940, x1 + 4, 940], 0, 10), slab(ANCHOR, x0 + 20, x1 - 20, 924, 8)];

export const mission: MissionDef = {
  id: 's3m10',
  title: 'Last Core Standing',
  hint: 'It stands on two legs. The second one is reached below its ledge: from the brink, or by a shell that falls from far off.',
  map: {
    w: 5690,
    h: 1400,
    pieces: [
      // The brink one leaps from, with the land 150 lower on the other side.
      piece(DIRT, [0, 690, 200, 700, 590, 700], [0, 1400, 560, 1400], 0, 60),
      piece(DIRT, [890, 850, 1740, 850], [900, 1400, 1720, 1400], 0, 60),
      slab(ANCHOR, 60, 480, 900, 40), slab(ANCHOR, 1000, 1640, 1000, 40),
      // The gallery: a mountain from here to the sky, and a door through it.
      shape(ROCK, [1130, 730, 1110, 640, 1160, 400, 1140, -60, 1590, -60, 1570, 380, 1600, 620, 1560, 730], 5, 0, 24), slab(ANCHOR, 1200, 1510, 300, 40),
      slab(GIRDER, 1130, 1560, 730, 10),
      ...pillar(1875, 405),
      // The road that was here before, sunk just above the lake: whoever falls short lands on it and climbs out, a little later.
      ...sunk(1740, 1875), ...sunk(2280, 2410),
      // The Warden's yard: a hill that hides it, and banks of earth to stand behind, falling toward the pit.
      piece(DIRT, [2410, 850, 2750, 850, 2900, 780, 2970, 780, 3120, 846, 3410, 850, 3530, 800, 3590, 800, 3710, 856, 4010, 862, 4130, 812, 4190, 812, 4330, 884, 4620, 900], [2425, 1400, 4600, 1400], 0, 60),
      slab(ANCHOR, 2490, 4490, 1040, 40),
      // Another mountain over the first hill: nobody lobs a shell out from under it. Without it one could stand where the legs are just in reach and the
      // Warden's guns are not, and win without ever meeting it. Who comes out on the far side sees it, and is seen.
      shape(ROCK, [2580, 630, 2550, 540, 2600, 320, 2570, -60, 3440, -60, 3410, 300, 3460, 520, 3420, 630], 5, 0, 24), slab(ANCHOR, 2640, 3370, 300, 40), slab(ANCHOR, 2590, 3410, 612, 12), slab(GIRDER, 2580, 3420, 624, 10),
      // A tooth of rock near the brink: behind it the Core is safe from flat shots, and the guns look over it.
      shape(ROCK, [4376, 920, 4388, 836, 4412, 822, 4438, 838, 4452, 920], 3, 0, 10),
      // The deck, in two halves. The left one lies on a leg of dirt of its own, and hides a step that belongs to the right one: without that leg the Warden
      // comes down on the step with one foot, crooked, and shoots on. The leg on the right carries all the rest, and is no thicker. The lake is
      // so low that shells get at it below the step, flat from the brink or falling from afar.
      slab(GIRDER, 4740, 4926, 850, 14), piece(DIRT, [4758, 862, 4792, 862], [4758, 1310, 4792, 1310]),
      slab(GIRDER, 4934, 5140, 850, 14), slab(GIRDER, 4934, 4948, 850, 76), slab(GIRDER, 4806, 4948, 912, 14), piece(DIRT, [5004, 862, 5042, 862], [5004, 1310, 5042, 1310]),
      slab(ROCK, 4730, 5150, 1300, 100), slab(ANCHOR, 4750, 5130, 1340, 30),
      // Behind it: the last piece of the wall that it was put there to guard.
      shape(ROCK, [5350, 560, 5750, 540, 5750, 1460, 5410, 1460, 5370, 900], 6, 0, 30), slab(ANCHOR, 5450, 5650, 800, 40),
    ],
    // The lake is there from the beginning. Late in the fight it rises: over the yard, and in the end only the hills are dry.
    ruin: { kind: 'flood', from: { left: 0, right: 5690, floor: 1070 }, to: { left: 0, right: 5690, floor: 828 }, wait: 38, secs: 62, round: 8 },
  },
  seed: 310,
  wind: 0,
  light: 7,
  start: { x: 200, y: 660 },
  rig: 'starter',
  money: 900,
  mats: ['timber', 'steel', 'stone', 'cable', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'cluster', 'drill', 'emp', 'flak', 'thruster', 'tank'],
  gears: ['gyro', 'jets'],
  tunes: true,
  hits: 8,
  refuel: 3,
  secs: 115,
  foes: [
    { name: 'Warden', rig: WARDEN, x: 4940, y: 780, facing: 180, mind: { t: 'turret', range: 2600, slack: 3.5, every: 2.5, crooked: 1.9 }, hits: 15, inView: true },
  ],
  things: [
    { t: 'mine', id: 'm1', x: 1360, y: 838, power: 2 },
    // Whoever comes to the lake with an empty tank is to need patience, and no luck.
    { t: 'can', id: 'f1', x: 2080, y: 815, fuel: 120 }, { t: 'can', id: 'f2', x: 2620, y: 815, fuel: 120 },
    { t: 'cog', id: 'c1', x: 745, y: 640 }, { t: 'cog', id: 'c2', x: 1660, y: 700 }, { t: 'cog', id: 'c3', x: 3560, y: 722 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'fetch', ids: ['c1', 'c2', 'c3'] }, { t: 'money', most: 250 }, { t: 'time', secs: 60 }],
};
