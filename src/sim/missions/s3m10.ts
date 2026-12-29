// The last mission: a journey through what the player knows, a leap, a gallery with mines, one stone in a lake of rust, and behind it the
// Warden on its deck. One rig has to do both, so what is built for the fight has to fit through the door. Nothing on the way is new, and nobody can sit it
// out: the clock is short enough. The ground is what the Warden stands on, too.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { girder, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef, RigSpec } from './types';

/** Wide, plated toward the road, and more guns than anybody else in the campaign. It never moves. */
const WARDEN: RigSpec = {
  ballast: 500,
  beams: [
    [2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [-2, 2, -5, 4, 'steel'], [-2, 0, -5, 4, 'steel'],
    [2, 0, 6, -1, 'steel'], [2, -2, 6, -1, 'steel'], [-2, 0, -6, -1, 'steel'], [-2, -2, -6, -1, 'steel'],
    [-6, -1, -5, 4, 'plate'], [6, -1, 5, 4, 'plate'],
    [2, -2, 3, -6, 'steel'], [0, -2, 3, -6, 'steel'], [-2, -2, -3, -6, 'steel'], [0, -2, -3, -6, 'steel'], [-3, -6, 3, -6, 'steel'],
    [-3, -6, -6, -1, 'plate'], [3, -6, 6, -1, 'plate'], [-3, -6, 0, -9, 'steel'], [3, -6, 0, -9, 'steel'],
  ],
  parts: [[0, -9, 'howitzer', 150], [-6, -1, 'cannon', 170], [6, -1, 'cannon', 10], [-3, -6, 'scatter', 90], [3, -6, 'scatter', 90]],
};
/** The stone in the lake. */
const pillar = (x: number, w: number): MapPiece[] => [shape(ROCK, [x, 850, x + w, 850, x + w - 10, 980, x + w + 14, 1400, x - 14, 1400, x + 10, 980], 3, 0, 12), slab(ANCHOR, x + 40, x + w - 40, 1100, 40)];

export const mission: MissionDef = {
  id: 's3m10',
  title: 'Last Core Standing',
  // Two foes stand there, and the sign only says that one of them counts.
  brief: 'Only the Warden has to go.',
  hint: 'Whatever stands, stands on something.',
  map: {
    w: 5000,
    h: 1400,
    pieces: [
      // The brink one leaps from, with the land 150 lower on the other side.
      piece(DIRT, [0, 690, 200, 700, 590, 700], [0, 1400, 560, 1400], 0, 60),
      piece(DIRT, [890, 850, 1950, 850], [900, 1400, 1930, 1400], 0, 60),
      slab(ANCHOR, 60, 480, 900, 40), slab(ANCHOR, 1000, 1850, 1000, 40),
      // The gallery: a mountain from here to the sky, and a door through it.
      shape(ROCK, [1130, 730, 1110, 640, 1160, 400, 1140, -60, 1800, -60, 1780, 380, 1810, 620, 1770, 730], 5, 0, 24), slab(ANCHOR, 1200, 1720, 300, 40),
      slab(GIRDER, 1130, 1770, 730, 10),
      ...pillar(2115, 340),
      // The Warden's yard: two banks of earth to stand behind, falling toward the pit.
      piece(DIRT, [2620, 850, 3020, 850, 3130, 800, 3200, 800, 3310, 850, 3480, 856, 3600, 806, 3660, 806, 3800, 892, 3990, 900], [2635, 1400, 3970, 1400], 0, 60), slab(ANCHOR, 2700, 3850, 1040, 40),
      // The deck, on two legs of dirt.
      piece(DIRT, [4170, 855, 4206, 855], [4170, 1310, 4206, 1310]), piece(DIRT, [4374, 855, 4410, 855], [4374, 1310, 4410, 1310]),
      slab(ROCK, 4100, 4480, 1300, 100), slab(ANCHOR, 4120, 4460, 1340, 30),
      girder(4110, 850, 4470, 850),
      // Behind it: the last piece of the wall that it was put there to guard.
      shape(ROCK, [4700, 560, 5060, 540, 5060, 1460, 4760, 1460, 4720, 900], 6, 0, 30), slab(ANCHOR, 4800, 4980, 800, 40),
    ],
    // The lake is there from the beginning, and stays as it is.
    ruin: { kind: 'flood', from: { left: 0, right: 5000, floor: 960 }, to: { left: 0, right: 5000, floor: 960 }, round: 8 },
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
  hits: 10,
  secs: 115,
  foes: [
    { name: 'Warden', rig: WARDEN, x: 4290, y: 780, facing: 180, mind: { t: 'turret', range: 1700, slack: 8, every: 4.5 }, hits: 6 },
    { name: 'Porter', rig: { mirror: true, beams: [[2, 2, 4, 3, 'timber'], [2, 0, 4, 3, 'timber'], [2, -2, 0, -4, 'timber']], parts: [[0, -4, 'scatter', 150]] }, x: 2780, y: 800, mind: { t: 'turret', range: 480, slack: 8, every: 3 }, hits: 1, extra: true },
  ],
  things: [
    { t: 'mine', id: 'm1', x: 1300, y: 838, power: 2 }, { t: 'mine', id: 'm2', x: 1600, y: 838, power: 2 },
    { t: 'mine', id: 'm3', x: 4135, y: 838, power: 3 }, { t: 'mine', id: 'm4', x: 4445, y: 838, power: 3 },
    { t: 'cog', id: 'c1', x: 745, y: 640 }, { t: 'cog', id: 'c2', x: 1450, y: 770 }, { t: 'cog', id: 'c3', x: 3165, y: 722 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'fetch', ids: ['c1', 'c2', 'c3'] }, { t: 'money', most: 0 }, { t: 'time', secs: 60 }],
};
