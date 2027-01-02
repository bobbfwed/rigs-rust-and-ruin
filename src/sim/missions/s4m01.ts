// The flag hangs in the air, 150 beyond the edge of a cliff. What holds the Core out there has to be longer behind, or heavier, than in front.

import { ANCHOR, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** The edge. */
const EDGE = 1500;

export const mission: MissionDef = {
  id: 's4m01',
  title: 'Out on a Limb',
  hint: 'What sticks out needs something behind it: length, or weight.',
  map: {
    w: 3000,
    h: 1600,
    pieces: [
      piece(ROCK, [0, 690, 180, 700, EDGE, 700], [0, 1600, 1330, 1600], 0),
      slab(ANCHOR, 0, 1250, 1500, 40),
      // The far side, much too far away.
      piece(ROCK, [2300, 900, 3000, 880], [2380, 1600, 3000, 1600], 0), slab(ANCHOR, 2450, 3000, 1500, 40),
      // An old crane on it that lost its hook: its arm points at the place.
      slab(GIRDER, 2400, 2416, 380, 524), slab(GIRDER, 2464, 2480, 380, 524), slab(ANCHOR, 2390, 2490, 900, 12),
      girder(1690, 380, 2600, 380), girder(2416, 560, 2464, 500), girder(2416, 680, 2464, 620), girder(2416, 800, 2464, 740),
      slab(GIRDER, 2540, 2600, 394, 60), slab(GIRDER, 1690, 1704, 394, 46),
      boulder(90, 696, 30),
    ],
  },
  seed: 401,
  wind: 0,
  light: 3,
  start: { x: 600, y: 640 },
  rig: 'bare',
  money: 1200,
  mats: ['timber', 'steel', 'stone', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  secs: 60,
  foes: [],
  things: [{ t: 'cog', id: 'hook', x: 1697, y: 466 }, { t: 'cog', id: 'tip', x: 1910, y: 610 }],
  goal: { t: 'reach', zone: { x: 1660, y: 610, w: 50, h: 90 } },
  cogs: [{ t: 'fetch', ids: ['hook'] }, { t: 'money', most: 400 }, { t: 'fetch', ids: ['tip'] }],
};
