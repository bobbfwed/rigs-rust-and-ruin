// The first escort: a friend that keeps behind the player and cannot be told anything, over mines and past two nests that care for nobody else.
// With the gun one is given, from as far as the friend stays behind, the storm is quicker. More guns help, and most of all to go and stand below the nests.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef, RigSpec } from './types';

/** The road, from left to right. */
const ROAD = [0, 690, 300, 700, 900, 700, 1180, 690, 1500, 704, 2100, 696, 2700, 704, 3100, 690, 3720, 690] as const;
/** So far below it nothing digs any deeper, and the road is smooth: a friend that cannot get out of a hole by itself is not to find one. */
const BED = 6;
/** A nest with a gun hanging over each side of its perch, so that it can fire straight down. */
const eye: RigSpec = {
  ballast: 300,
  beams: [[-2, 0, -7, 0, 'steel'], [-2, -2, -7, 0, 'steel'], [2, 0, 12, 0, 'steel'], [2, -2, 12, 0, 'steel']],
  parts: [[-7, 0, 'scatter', 240], [12, 0, 'scatter', 300]],
};
/** A perch of rock in the air. Behind the nest it is wide enough that what is left of it stays up there: on the road below, the friend would get stuck on it. */
const perch = (x: number, y: number): MapPiece[] => [shape(ROCK, [x - 44, y, x + 100, y, x + 88, y + 32, x + 30, y + 62, x - 14, y + 56, x - 38, y + 30], 3, 0, 14), slab(ANCHOR, x - 20, x + 70, y + 16, 12)];

export const mission: MissionDef = {
  id: 's2m08',
  title: 'Right Behind You',
  brief: 'Lead Pilgrim to the flag. The Eyes shoot only at Pilgrim.',
  hint: 'The storm will not wait. Nobody shoots at you: go right up to the Eyes, or past them.',
  map: {
    w: 3720,
    h: 1000,
    pieces: [
      piece(DIRT, [...ROAD], [0, 1000, 3720, 1000], 3, 90),
      // (Trodden flat where the rig stands at the start.)
      slab(DIRT, 590, 710, 700, 30),
      piece(ANCHOR, ROAD.map((v, i) => (i % 2 ? v + BED : v)), ROAD.map((v, i) => (i % 2 ? v + BED + 16 : v)), 0),
      boulder(1250, 690, 40),
      // (Hard inside, so that shells do not cut its side into a wall.)
      shape(ANCHOR, [1202, 712, 1216, 682, 1240, 664, 1276, 672, 1300, 712], 0),
      ...perch(1700, 500),
      ...perch(2600, 500),
      // The shelter: a roof and a back wall, so that nobody drives out of the world behind the flag.
      slab(ANCHOR, 3300, 3720, 540, 24),
      slab(ANCHOR, 3640, 3720, 540, 170),
      slab(ANCHOR, 0, 3720, 980, 20),
    ],
    // Whoever stands and waits pays for it: it is where the friend waits for the first nest after 45 seconds, and at the first nest after a minute.
    ruin: { kind: 'storm', from: { left: -1000, right: 3720, floor: 1000 }, to: { left: 3000, right: 3720, floor: 1000 }, secs: 90 },
  },
  seed: 28,
  wind: 0,
  light: 4,
  start: { x: 650, y: 640 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar'],
  tunes: true,
  hits: 10,
  secs: 90,
  foes: [
    {
      name: 'Pilgrim', friend: true, ward: true,
      // (Heavy and with a good grip: a rig that is parked in front of the flag, or on it, it pushes along.)
      rig: { mirror: true, ballast: 200, tread: 3, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel']], parts: [[4, 3, 'track']] },
      x: 420, y: 640, mind: { t: 'traveller', x: 3450, wait: 3, keeps: 220 }, hits: 1,
    },
    { name: 'Left Eye', rig: eye, x: 1700, y: 470, mind: { t: 'turret', range: 540, slack: 1, every: 1.3 }, hits: 3, aims: 'ward' },
    { name: 'Right Eye', rig: eye, x: 2600, y: 470, mind: { t: 'turret', range: 540, slack: 1, every: 1.3 }, hits: 3, aims: 'ward' },
  ],
  things: [
    { t: 'mine', id: 'm1', x: 1000, y: 688, power: 4 },
    { t: 'mine', id: 'm2', x: 1420, y: 688, power: 4 },
    { t: 'mine', id: 'm3', x: 2030, y: 688, power: 4 },
    { t: 'cog', id: 'cog', x: 2240, y: 558 },
    { t: 'lamp', id: 'swing', x: 2000, y: 450, path: { x: 2300, y: 450, secs: 3 } },
    { t: 'lamp', id: 'roof', x: 3400, y: 500 },
  ],
  goal: { t: 'escort', zone: { x: 3330, y: 564, w: 240, h: 130 } },
  cogs: [
    { t: 'time', secs: 62 },
    { t: 'fetch', ids: ['cog'] },
    { t: 'shoot', ids: ['swing', 'roof'] },
  ],
};
