// A flag on top of a pillar with no way up. The Core has to be lifted there from beside it, by something that does not fall on its face.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's4m06',
  title: 'High Chair',
  hint: 'Up, and a little over. And something heavy low down, behind.',
  map: {
    w: 2400,
    h: 1000,
    pieces: [
      piece(ROCK, [0, 690, 140, 700, 2400, 700], [0, 1000, 2400, 1000], 0),
      piece(DIRT, [0, 820, 800, 800, 1600, 830, 2400, 800], [0, 900, 800, 890, 1600, 910, 2400, 890], 0),
      // The pillar. No hop gets up there, and no wheel.
      piece(ROCK, [1200, 510, 1420, 510], [1200, 720, 1420, 720], 0),
      slab(ANCHOR, 1265, 1355, 540, 460),
      slab(ANCHOR, 0, 2400, 980, 20),
      boulder(70, 692, 30), boulder(2280, 696, 40),
    ],
  },
  seed: 406,
  wind: 0,
  light: 4,
  start: { x: 600, y: 640 },
  rig: 'bare',
  money: 1800,
  mats: ['timber', 'steel', 'stone', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  secs: 60,
  foes: [],
  things: [{ t: 'cog', id: 'crown', x: 1335, y: 365 }, { t: 'cog', id: 'far', x: 1550, y: 455 }],
  goal: { t: 'reach', zone: { x: 1305, y: 420, w: 100, h: 90 } },
  cogs: [{ t: 'fetch', ids: ['crown'] }, { t: 'money', most: 750 }, { t: 'fetch', ids: ['far'] }],
};
