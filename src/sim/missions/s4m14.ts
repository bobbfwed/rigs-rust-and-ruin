// The flag is in a slot in a wall, 180 above the ground, and the slot is hardly higher than the cradle. The Core goes in on the end of a boom, and whatever
// carries the boom has to stay outside, and not tip over.

import { AIR, ANCHOR, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** The wall, and the slot in it: 60 high, so that the Core has to come in between 480 and 500. */
const WALL = 1490, SLOT = 460;

// (A rig balances itself, and takes the floor right below its Core for the ground it stands on when its front wheels are close behind the Core and far below it.
// It is then leaned back, out of the slot. With the slot 180 up that happens to booms shorter than about 100, and the flag begins where those do not reach.)
export const mission: MissionDef = {
  id: 's4m14',
  title: 'Letterbox',
  hint: 'Measure twice. The Core goes in on the end of something thin, and what sticks out in front needs weight behind.',
  map: {
    w: 2600,
    h: 1000,
    pieces: [
      piece(ROCK, [0, 690, 140, 700, WALL, 700], [0, 1000, WALL, 1000], 0),
      piece(ROCK, [WALL - 2, 0, 2600, 0], [WALL - 2, 1000, 2600, 1000], 0),
      piece(AIR, [WALL - 12, SLOT, WALL + 280, SLOT], [WALL - 12, SLOT + 60, WALL + 280, SLOT + 60], 0),
      slab(ANCHOR, 1600, 2500, 310, 40), slab(ANCHOR, 1600, 2500, 620, 40),
      slab(ANCHOR, 0, 2600, 980, 20),
      // An old hoist over the slot, with the cog below its end.
      girder(1360, 120, 1500, 120), girder(1400, 152, 1490, 62), slab(GIRDER, 1397, 1403, 134, 26),
      boulder(80, 694, 30),
    ],
  },
  seed: 414,
  wind: 0,
  light: 6,
  start: { x: 700, y: 640 },
  rig: 'bare',
  money: 2000,
  mats: ['timber', 'steel', 'stone', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  secs: 60,
  foes: [],
  things: [{ t: 'cog', id: 'back', x: 1745, y: SLOT + 30, r: 20 }, { t: 'cog', id: 'high', x: 1400, y: 195 }],
  goal: { t: 'reach', zone: { x: 1572, y: SLOT, w: 148, h: 60 } },
  cogs: [{ t: 'fetch', ids: ['back'] }, { t: 'money', most: 1000 }, { t: 'fetch', ids: ['high'] }],
};
