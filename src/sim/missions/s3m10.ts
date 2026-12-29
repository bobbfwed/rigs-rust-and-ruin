// The last mission: a journey through what the player knows, a leap, a gallery with mines, one stone in a lake of rust, and over the first hill the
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

export const mission: MissionDef = {
  id: 's3m10',
  title: 'Last Core Standing',
  hint: 'Whatever stands, stands on something. This stands on two things.',
  map: {
    w: 5900,
    h: 1400,
    pieces: [
      // The brink one leaps from, with the land 150 lower on the other side.
      piece(DIRT, [0, 690, 200, 700, 590, 700], [0, 1400, 560, 1400], 0, 60),
      piece(DIRT, [890, 850, 1950, 850], [900, 1400, 1930, 1400], 0, 60),
      slab(ANCHOR, 60, 480, 900, 40), slab(ANCHOR, 1000, 1850, 1000, 40),
      // The gallery: a mountain from here to the sky, and a door through it.
      shape(ROCK, [1130, 730, 1110, 640, 1160, 400, 1140, -60, 1800, -60, 1780, 380, 1810, 620, 1770, 730], 5, 0, 24), slab(ANCHOR, 1200, 1720, 300, 40),
      slab(GIRDER, 1130, 1770, 730, 10),
      ...pillar(2085, 405),
      // The Warden's yard: a hill that hides it, and banks of earth to stand behind, falling toward the pit.
      piece(DIRT, [2620, 850, 2960, 850, 3110, 780, 3180, 780, 3330, 846, 3620, 850, 3740, 800, 3800, 800, 3920, 856, 4220, 862, 4340, 812, 4400, 812, 4540, 884, 4830, 900], [2635, 1400, 4810, 1400], 0, 60),
      slab(ANCHOR, 2700, 4700, 1040, 40),
      // The deck, in two halves. The left one lies on a leg of dirt of its own, and hides a step that belongs to the right one: without that leg the Warden
      // comes down on the step with one foot, crooked, and shoots on. The leg on the right, behind it, is twice as thick and carries all the rest.
      slab(GIRDER, 4950, 5136, 850, 14), piece(DIRT, [4968, 862, 5002, 862], [4968, 1310, 5002, 1310]),
      slab(GIRDER, 5144, 5350, 850, 14), slab(GIRDER, 5144, 5158, 850, 90), slab(GIRDER, 5012, 5158, 926, 14), piece(DIRT, [5208, 862, 5268, 862], [5208, 1310, 5268, 1310]),
      slab(ROCK, 4940, 5360, 1300, 100), slab(ANCHOR, 4960, 5340, 1340, 30),
      // Behind it: the last piece of the wall that it was put there to guard.
      shape(ROCK, [5560, 560, 5960, 540, 5960, 1460, 5620, 1460, 5580, 900], 6, 0, 30), slab(ANCHOR, 5660, 5860, 800, 40),
    ],
    // The lake is there from the beginning, and stays as it is.
    ruin: { kind: 'flood', from: { left: 0, right: 5900, floor: 985 }, to: { left: 0, right: 5900, floor: 985 }, round: 8 },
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
  hits: 9,
  refuel: 3,
  secs: 115,
  foes: [
    { name: 'Warden', rig: WARDEN, x: 5150, y: 780, facing: 180, mind: { t: 'turret', range: 2050, slack: 5, every: 2.7, crooked: 1.7 }, hits: 15 },
  ],
  things: [
    { t: 'mine', id: 'm1', x: 1300, y: 838, power: 2 }, { t: 'mine', id: 'm2', x: 1600, y: 838, power: 2 },
    // Whoever comes to the lake with an empty tank is to need patience, and no luck.
    { t: 'can', id: 'f1', x: 2290, y: 815, fuel: 120 }, { t: 'can', id: 'f2', x: 2830, y: 815, fuel: 120 },
    { t: 'cog', id: 'c1', x: 745, y: 640 }, { t: 'cog', id: 'c2', x: 1870, y: 700 }, { t: 'cog', id: 'c3', x: 3770, y: 722 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'fetch', ids: ['c1', 'c2', 'c3'] }, { t: 'money', most: 250 }, { t: 'time', secs: 75 }],
};
