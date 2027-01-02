// A mountain of six storeys. Every wall can be flown, most can be driven inside, and the needle fills while the rig rolls: so flying and driving take turns, and which wall is
// which has to be seen. The ramps are one line of 35 degrees right through the mountain. The first is open, the second is broken off in the middle, the third is so low that only a
// cradle on wheels fits, in the fourth there are mines, the fifth has fallen in, and the sixth begins high up in its wall. So nobody gets to the top without thrusters.

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** The foot of the mountain, and how high a storey is. */
const FOOT = 3200, STOREY = 380;
/** Where the walls stand, from the first to the sixth. */
const WALL = [500, 1050, 1600, 2150, 2700, 3150] as const;
const top = (storey: number): number => FOOT - storey * STOREY;
/** What 35 degrees rise on one unit to the side. */
const RISE = 0.7;
/** The ramp behind wall n, `clear` high from end to end; it begins `up` above the terrace before the wall, and comes out through the floor of the one behind it. */
function ramp(n: number, clear: number, up = 0): MapPiece {
  const x = WALL[n - 1]!, y = top(n - 1) - up, high = top(n), far = (y - high) / RISE;
  // (The roof reaches a little out of the wall and out of the floor, so that nothing thin is left standing there.)
  return piece(AIR, [x - 2, y - clear, x + far - clear / RISE, high, x + far - clear / RISE + 1, high - 4, x + far + 4, high - 4], [x - 2, y, x + far, high, x + far + 4, high]);
}
/** The height of the floor of ramp n at x. */
const onRamp = (n: number, x: number): number => top(n - 1) - (x - WALL[n - 1]!) * RISE;

const mine = (id: string, x: number, y: number) => ({ t: 'mine', id, x, y, power: 2 }) as const;

export const mission: MissionDef = {
  id: 's2m12',
  title: 'Upward Mobility',
  hint: 'Fly the walls, drive the flats: the needle fills while you roll. Some walls have a way inside.',
  map: {
    w: 3700,
    h: 3400,
    pieces: [
      piece(DIRT, [0, FOOT, 620, FOOT], [0, 3400, 620, 3400], 0, 40),
      // The mountain, and a crag at the other side of the yard.
      shape(ROCK, [
        WALL[0], 3420, WALL[0], top(1), WALL[1], top(1), WALL[1], top(2), WALL[2], top(2), WALL[2], top(3), WALL[3], top(3), WALL[3], top(4),
        WALL[4], top(4), WALL[4], top(5), WALL[5], top(5), WALL[5], top(6), 3760, top(6), 3760, 3420,
      ], 0, 0, 26),
      shape(ROCK, [-60, 2900, 20, 2910, 44, 3000, 36, 3120, 70, 3220, -60, 3220], 6, 0, 30),
      ramp(1, 130), ramp(2, 130), ramp(3, 84), ramp(4, 130), ramp(6, 130, 110),
      // (Where the low one comes out there is room to lift off.)
      piece(AIR, [1890, onRamp(3, 1890) - 84, 1950, top(3), 1951, top(3) - 4, 2060, top(3) - 4], [1890, onRamp(3, 1890) - 40, 2060, onRamp(3, 2060) - 40]),
      // The second ramp is broken off: its upper half begins as a step higher than any hop. Whoever does not get up rolls back.
      piece(AIR, [1248, onRamp(2, 1250) - 20, 1470, onRamp(2, 1470) - 20], [1248, onRamp(2, 1250), 1470, onRamp(2, 1470) + 134]),
      // (And it took a part of its roof along, so that there is room to fly.)
      piece(AIR, [1310, top(2) - 4, 1420, top(2) - 4], [1310, top(2) + 80, 1420, top(2) + 80]),
      // The fifth, as far as it still goes, and what came down in it.
      piece(AIR, [WALL[4] - 2, top(4) - 120, WALL[4] + 60, top(4) - 140, WALL[4] + 90, top(4) - 90], [WALL[4] - 2, top(4), WALL[4] + 60, top(4) - 42, WALL[4] + 90, top(4) - 63]),
      boulder(WALL[4] + 62, top(4) - 50, 26),
      // The third wall leans out over whoever stands below it, and from its rim reaches the arm of an old crane.
      shape(ROCK, [1490, top(3), 1620, top(3), 1620, top(3) + 130, 1596, top(3) + 120, 1500, top(3) + 34], 0, 0, 10),
      girder(1330, top(3) - 14, 1700, top(3) - 14, 0, 14),
      slab(GIRDER, 1346, 1354, top(3), 30),
      // A place for a rest halfway up the fifth.
      shape(ROCK, [2560, 1490, 2710, 1490, 2710, 1590, 2640, 1550, 2566, 1512], 0, 0, 10),
      // What holds it all.
      slab(ANCHOR, 0, 3700, 3380, 20),
      ...[1, 2, 3, 4, 5].map((n) => slab(ANCHOR, WALL[n - 1]! + 40, WALL[n - 1]! + 200, top(n) + 24, 12)),
      slab(ANCHOR, 3600, 3700, top(6) + 24, 12),
      slab(ANCHOR, 2640, 2760, 1510, 10),
    ],
  },
  seed: 212,
  wind: 0,
  light: 3,
  start: { x: 250, y: 3140 },
  rig: 'starter',
  money: 250,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'thruster', 'tank'],
  hits: 6,
  refuel: 5,
  secs: 115,
  foes: [],
  things: [
    { t: 'cog', id: 'crane', x: 1350, y: top(3) + 64, r: 34 },
    mine('w1', 2124, 1890), mine('w2', 2124, 1815),
    ...[2260, 2390, 2520].map((x, i) => mine(`r${i + 1}`, x, onRamp(4, x) - 5)),
  ],
  goal: { t: 'reach', zone: { x: 3400, y: 720, w: 270, h: 200 } },
  cogs: [
    { t: 'fetch', ids: ['crane'] },
    { t: 'money', most: 90 },
    { t: 'time', secs: 66 },
  ],
};
