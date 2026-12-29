// A cart with three full tanks on a rack, and mines. The tanks are what has to arrive; they are also hop fuel, more than anybody needs, and they burn
// all at once. The way forks right at the start: whoever hops off the quay lands on the old conveyor, whoever just drives on drops among the mines.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { girder, piece, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A stretch of the upper road: a girder with something in it that nothing destroys, so that a mine below never brings it down. */
const deck = (x0: number, y0: number, x1: number, y1: number): MapPiece[] => [
  girder(x0, y0, x1, y1, 0, 26),
  slab(ANCHOR, (x0 + x1) / 2 - 30, (x0 + x1) / 2 + 30, (y0 + y1) / 2 + 10, 10),
];

export const mission: MissionDef = {
  id: 's1m06',
  title: 'Fragile, This Way Up',
  brief: 'Bring all three tanks to the flag.',
  hint: 'Three tanks of fuel is a lot of hopping.',
  map: {
    w: 3400,
    h: 1100,
    pieces: [
      // The quay, and the road below it: a crest that hides what lies behind it, a ditch that a cart drives through, and a bank.
      piece(DIRT, [0, 650, 420, 650, 436, 900, 1000, 900, 1200, 910, 1370, 900, 1440, 862, 1500, 900, 2020, 900, 2080, 948, 2170, 948, 2230, 900, 3290, 900, 3340, 800, 3400, 780], [0, 1100, 3400, 1100], 6, 60),
      slab(ANCHOR, 0, 3400, 1080, 20),
      piece(ROCK, [0, 700, 380, 700], [0, 1000, 380, 1000], 12),
      // The old conveyor above it, in three stretches. It breaks off so that whoever drives off its end comes down at the flag.
      ...deck(610, 650, 900, 650),
      ...deck(1080, 650, 1700, 630),
      ...deck(1900, 640, 2760, 665),
    ],
  },
  seed: 16,
  wind: 0,
  light: 2,
  start: { x: 150, y: 600 },
  rig: {
    mirror: true,
    beams: [
      [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'],
      // (One tank on top, and one hung out on either side, right over the wheels.)
      [2, 0, 5, -1, 'timber'], [2, -2, 5, -1, 'timber'], [2, -2, 0, -4, 'timber'],
    ],
    parts: [[4, 3, 'wheel'], [5, -1, 'tank'], [0, -4, 'tank']],
  },
  keep: true,
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter'],
  secs: 70,
  foes: [],
  things: [
    { t: 'mine', id: 'mine1', x: 880, y: 895, power: 2 },
    { t: 'mine', id: 'mine2', x: 1540, y: 895, power: 2 },
    { t: 'mine', id: 'mine3', x: 2440, y: 895, power: 2 },
    // In the air, at the height of a hop: not everything wants to be hopped over.
    { t: 'mine', id: 'mine4', x: 1230, y: 765, power: 2 },
    { t: 'mine', id: 'mine5', x: 1950, y: 748, power: 2 },
    { t: 'mine', id: 'mine6', x: 2130, y: 770, power: 2 },
    { t: 'mine', id: 'mine7', x: 1390, y: 500, power: 2 },
    // The one that lies on the upper road.
    { t: 'mine', id: 'mine8', x: 2420, y: 651, power: 2 },
    // Both for the upper road: over its first hole, and high above the flag, for a hop off its end.
    { t: 'cog', id: 'cog1', x: 990, y: 575 },
    { t: 'cog', id: 'cog2', x: 2840, y: 535 },
    { t: 'lamp', id: 'lamp1', x: 740, y: 480 },
    { t: 'lamp', id: 'lamp2', x: 2060, y: 470 },
  ],
  goal: { t: 'reach', zone: { x: 2830, y: 740, w: 200, h: 160 }, bring: { part: 'tank', n: 3 } },
  cogs: [
    { t: 'time', secs: 16 },
    { t: 'fetch', ids: ['cog1', 'cog2'] },
    { t: 'shoot', ids: ['lamp1', 'lamp2'] },
  ],
};
