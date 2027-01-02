// A tower of four floors with its owner on the top one. The floors are of earth and hang between two walls of rock: it can be climbed outside from balcony to
// balcony, climbed inside through the holes in the floors, or taken down one floor after the other, until the owner stands in the cellar, in the water.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef, RigSpec } from './types';

/** The last Warden's frame, without its two lower guns. */
const LANDLORD: RigSpec = {
  ballast: 200,
  beams: [
    [2, 2, 6, 4, 'steel'], [6, 4, 10, 6, 'steel'], [2, 0, 6, 4, 'steel'], [-2, 2, -6, 4, 'steel'], [-6, 4, -10, 6, 'steel'], [-2, 0, -6, 4, 'steel'],
    [2, 0, 7, -1, 'steel'], [2, -2, 7, -1, 'steel'], [-2, 0, -7, -1, 'steel'], [-2, -2, -7, -1, 'steel'],
    [-7, -1, -10, 6, 'steel'], [7, -1, 10, 6, 'steel'], [-7, -1, -6, 4, 'steel'], [7, -1, 6, 4, 'steel'],
    [2, -2, 3, -6, 'steel'], [0, -2, 3, -6, 'steel'], [-2, -2, -3, -6, 'steel'], [0, -2, -3, -6, 'steel'], [-3, -6, 3, -6, 'steel'],
    [-3, -6, -7, -1, 'plate'], [3, -6, 7, -1, 'plate'], [-3, -6, 0, -9, 'steel'], [3, -6, 0, -9, 'steel'],
  ],
  parts: [[0, -9, 'mortar', 120], [-3, -6, 'cannon', 135], [3, -6, 'cannon', 45]],
};
/** On a wide foot, and with a scattergun for whoever comes from above and two for whoever stands beside it. */
const TENANT: RigSpec = { mirror: true, ballast: 80, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'timber']], parts: [[0, -4, 'scatter', 60], [2, 2, 'scatter', 60]] };

/** The inside of the tower, from wall to wall. */
const W = 1360, E = 1960;
/** A floor from x0 to x1: thick in the middle, and thin where it lies on a wall. (The walls end below it: no stump is left in the way of shots at its ends.) */
const floor = (y: number, x0: number, x1: number): MapPiece[] => [
  slab(DIRT, x0 === W ? W + 150 : x0, x1 === E ? E - 150 : x1, y, 40),
  ...(x0 === W ? [slab(DIRT, W - 60, W + 154, y, 14)] : []), ...(x1 === E ? [slab(DIRT, E - 154, E + 60, y, 14)] : []),
];
/** The openings in both walls, above the floor at y. */
const windows = (y: number): MapPiece[] => [slab(AIR, W - 64, W, y - 260, 268), slab(AIR, E, E + 64, y - 260, 268)];
/** A kerb in an opening, high outside and sloping to the inside: whatever rolls against it from the inside rolls back. */
const kerb = (y: number, side: -1 | 1, high: number): MapPiece => { const x = side < 0 ? W : E, at = (d: number) => x + side * d; return side < 0 ? piece(ANCHOR, [at(60), y - high, at(56), y - high, at(-46), y + 4], [at(60), y + 20, at(40), y + 20, at(-46), y + 20], 0) : piece(ANCHOR, [at(-46), y + 4, at(56), y - high, at(60), y - high], [at(-46), y + 20, at(40), y + 20, at(60), y + 20], 0); };
const balcony = (y: number): MapPiece[] => [shape(ROCK, [1120, y, 1310, y, 1310, y + 100, 1230, y + 46, 1118, y + 16], 3, 0, 10), slab(ANCHOR, 1210, 1300, y + 16, 12)];

export const mission: MissionDef = {
  id: 's3m15',
  title: 'Room at the Top',
  brief: 'Only the Landlord has to go. The Tenant just lives there.',
  hint: 'Every floor hangs between two walls. There is water in the cellar.',
  map: {
    w: 3000,
    h: 2050,
    pieces: [
      // The hill, and the ground on both sides of the tower.
      piece(ROCK, [0, 950, 900, 950, 914, 1290, 940, 1310, 958, 1650, 1310, 1650], [0, 2050, 1310, 2050], 0),
      piece(ROCK, [2010, 1650, 3000, 1650], [2010, 2050, 3000, 2050], 0),
      // (Hardly any shell digs into the hill: a rig that is shot at there for a minute has to get away from it again.)
      slab(ANCHOR, 40, 860, 960, 30), slab(DIRT, 2020, 3000, 1650, 40),
      slab(ROCK, 1290, 2040, 1930, 120),
      // The two walls of the tower, and the doors.
      slab(ROCK, W - 60, W, 458, 1482), slab(ROCK, E, E + 60, 458, 1482),
      ...windows(850), slab(AIR, W - 64, W, 990, 268), slab(AIR, E, E + 64, 1086, 172), slab(AIR, W - 64, W, 1390, 260), slab(AIR, E, E + 64, 1390, 260),
      // (Each piece of wall between two openings holds by itself.)
      ...[450, 850].flatMap((y) => [slab(ANCHOR, W - 42, W - 18, y + 34, 96), slab(ANCHOR, E + 18, E + 42, y + 34, y === 850 ? 186 : 96)]),
      slab(ANCHOR, W - 42, W - 18, 1284, 86), slab(ANCHOR, E + 18, E + 42, 1284, 86), slab(ANCHOR, W - 42, W - 18, 1670, 250), slab(ANCHOR, E + 18, E + 42, 1670, 250),
      ...floor(450, W, E), ...floor(850, W, 1820), ...floor(1250, 1500, E), ...floor(1650, W, E),
      // (Bare and rolling, the Landlord's Core got out onto the bank there, where it does not drown and hardly anything hits it. On the right the kerb is low:
      // from that bank one shoots at the last floor.)
      kerb(1650, -1, 60), kerb(1650, 1, 26), kerb(1250, 1, 30),
      ...balcony(850), ...balcony(1250),
      boulder(120, 954, 30),
      shape(ROCK, [-40, 640, 30, 660, 60, 800, 90, 970, -40, 970], 5, 0, 20),
      slab(ANCHOR, 100, 600, 1200, 700), slab(ANCHOR, 2100, 2900, 1800, 150), slab(ANCHOR, 0, 3000, 2030, 20),
    ],
    // It stands in the cellar, and does not rise.
    ruin: { kind: 'flood', from: { left: 0, right: 3000, floor: 1710 }, to: { left: 0, right: 3000, floor: 1710 }, round: 8 },
  },
  seed: 315,
  wind: 0,
  light: 6,
  start: { x: 400, y: 890 },
  rig: 'starter',
  money: 800,
  mats: ['timber', 'steel', 'stone', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'cluster', 'drill', 'emp', 'flak', 'thruster'],
  gears: ['gyro', 'jets'],
  tunes: true,
  hits: 10,
  refuel: 3,
  secs: 115,
  foes: [
    { name: 'Landlord', rig: LANDLORD, x: 1660, y: 390, facing: 180, mind: { t: 'turret', range: 2400, slack: 6, every: 5, crooked: 1.6 }, hits: 24, inView: true },
    { name: 'Tenant', rig: TENANT, x: 1740, y: 1190, facing: 180, mind: { t: 'turret', range: 450, slack: 2, every: 1.2 }, hits: 4, extra: true },
  ],
  things: [
    { t: 'lamp', id: 'bell', x: 1660, y: 200, r: 22 },
    { t: 'can', id: 'b1', x: 1215, y: 810, fuel: 120 }, { t: 'can', id: 'b2', x: 1215, y: 1210, fuel: 120 }, { t: 'can', id: 'b3', x: 1600, y: 1610, fuel: 120 },
    { t: 'cog', id: 'f2', x: 1740, y: 1060, r: 34 }, { t: 'cog', id: 'f3', x: 1430, y: 790, r: 34 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'shoot', ids: ['bell'] }, { t: 'fetch', ids: ['f2', 'f3'] }, { t: 'money', most: 320 }],
};
