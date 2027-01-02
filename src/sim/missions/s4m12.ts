// An old road tunnel: its roof is hardly higher than the cradle, and in the middle of it the floor has fallen in. Long enough for the hole means thin for
// its length, and the Core is heavy: a flat truss of timber breaks over the hole, and steel all over costs twice what steel in the right places does.

import { ANCHOR, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** Clear height over the road: a cradle on small wheels is 48 high, and the next row of joints is at 58. */
const LOW = 56;

export const mission: MissionDef = {
  id: 's4m12',
  title: 'Long and Low',
  hint: 'Long enough for the hole, flat enough for the roof. A flat thing bends most in the middle: that is where the steel belongs.',
  map: {
    w: 3000,
    h: 1300,
    pieces: [
      // The road, and the hole in it: 230 wide, and wider below.
      piece(ROCK, [0, 690, 140, 700, 1300, 700], [0, 1300, 1180, 1300, 1280, 760, 1300, 724], 0),
      piece(ROCK, [1530, 700, 2860, 700, 3000, 690], [1530, 724, 1550, 760, 1650, 1300, 3000, 1300], 0),
      // The hill over it.
      piece(ROCK, [900, 420, 940, 330, 1060, 230, 1320, 180, 1640, 200, 1880, 260, 1960, 350, 2000, 430], [900, 700 - LOW, 2000, 700 - LOW], 0),
      slab(ANCHOR, 1000, 1900, 440, 40),
      slab(ANCHOR, 0, 1160, 1240, 30), slab(ANCHOR, 1670, 3000, 1240, 30),
      // The lining of the two mouths.
      girder(900, 686 - LOW, 1060, 686 - LOW), girder(1840, 686 - LOW, 2000, 686 - LOW), slab(GIRDER, 886, 900, 470, 230 - LOW), slab(GIRDER, 2000, 2014, 470, 230 - LOW),
      boulder(80, 694, 30), boulder(2920, 690, 34),
    ],
  },
  seed: 412,
  wind: 0,
  light: 5,
  start: { x: 450, y: 640 },
  rig: { beams: [], parts: [], ballast: 400 },
  money: 1600,
  mats: ['timber', 'steel', 'cable', 'plate'],
  parts: ['wheel', 'track'],
  tunes: true,
  secs: 60,
  foes: [],
  things: [{ t: 'cog', id: 'under', x: 1415, y: 760, r: 22 }],
  goal: { t: 'reach', zone: { x: 2300, y: 500, w: 300, h: 200 } },
  cogs: [{ t: 'fetch', ids: ['under'] }, { t: 'money', most: 870 }, { t: 'time', secs: 11 }],
};
