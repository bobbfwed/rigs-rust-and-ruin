// A trench across the road, and a heavy friend who drives straight on. He needs a ferry: a deck that is flush with the road, and runs along the trench with him on it.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/**
 * The road, and the floor of the trench. Not more than 60 down, or the Rider stops at the edge. A deck one step above a cradle on small wheels is flush with the road.
 * The far wall is so high that no rig on the floor, and no Rider pushed from behind, gets up there.
 */
const ROAD = 598, FLOOR = 658, X0 = 800, X1 = 1900, WALL = 510;

export const mission: MissionDef = {
  id: 's4m13',
  title: 'All Aboard',
  brief: 'Bring the Rider to the flag.',
  hint: 'He drives by himself. Be flush with the road, leave no gap, and go when he is on board.',
  map: {
    w: 2700,
    h: 1000,
    pieces: [
      piece(ROCK, [0, 588, 90, ROAD, X0, ROAD, X0 + 1, FLOOR, X1 - 1, FLOOR, X1, WALL, 2700, WALL], [0, 1000, 2700, 1000], 0),
      slab(ANCHOR, 0, 2700, 980, 20),
      piece(DIRT, [0, 760, 700, 730, 1500, 780, 2700, 740], [0, 850, 700, 830, 1500, 870, 2700, 850], 0),
      boulder(2560, WALL - 4, 34),
    ],
  },
  seed: 413,
  wind: 0,
  light: 5,
  start: { x: 923, y: 620 },
  rig: 'bare',
  money: 1600,
  mats: ['timber', 'steel', 'stone', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  secs: 40,
  // (His wheels are close together, or he leans against the far wall, and is in the flag area without a ferry.)
  foes: [{
    name: 'Rider', friend: true, ward: true,
    rig: { mirror: true, ballast: 900, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 4, 3, 'steel']], parts: [[4, 3, 'track']] },
    x: 250, y: 540, mind: { t: 'traveller', x: 1970, wait: 3 }, hits: 3,
  }],
  things: [{ t: 'cog', id: 'far', x: 1935, y: 450 }],
  // Its lower edge is above a Rider who stands on the floor of the trench: only who rides on a deck is in it.
  goal: { t: 'escort', zone: { x: 1685, y: 400, w: 365, h: 180 } },
  cogs: [{ t: 'fetch', ids: ['far'] }, { t: 'money', most: 560 }, { t: 'whole' }],
};
