// A truck on its way to the flag, and a ditch in its way, which it does not see. The rig stands in
// the ditch and is the bridge: what counts is its height, its length, and what it bears. Nothing tall pays: a long pole that the truck runs over lies
// under its wheels then, on the road, and holds it. So the one cog above is low enough for a hop, and the other is down a drain with a bend in it.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/**
 * The road before the ditch and behind it, and the floor. Not more than 60 down, or the truck stops at the edge. A deck one step above a cradle without
 * wheels is flush with the road, and one of 7 steps to each side touches both banks: a gap of 10 is enough for the truck's first wheel to get stuck in it.
 */
const ROAD = 600, FAR = 602, FLOOR = 658, X0 = 1047, X1 = 1193;

export const mission: MissionDef = {
  id: 's4m04',
  title: 'Fill the Gap',
  brief: 'Get the Truck to the flag.',
  hint: 'As long as the ditch, and flush with the road. A pole that falls over in front of the Truck stops it.',
  map: {
    w: 2600,
    h: 1000,
    pieces: [
      piece(ROCK, [0, 588, 90, ROAD, X0, ROAD, X0 + 1, FLOOR, X1 - 1, FLOOR, X1, FAR, 2600, FAR], [0, 1000, 2600, 1000], 0),
      slab(ANCHOR, 0, 2600, 980, 20),
      // The drain in the far wall: low, level for as far as a straight arm gets, and then down.
      piece(AIR, [X1 - 6, FLOOR - 38, X1 + 92, FLOOR - 38, X1 + 182, FLOOR + 42, X1 + 210, FLOOR + 42], [X1 - 6, FLOOR, X1 + 65, FLOOR, X1 + 155, FLOOR + 80, X1 + 210, FLOOR + 80], 0),
      // What is under it: earth in layers.
      piece(DIRT, [0, 760, 700, 720, 1500, 770, 2600, 760], [0, 850, 700, 830, 1500, 860, 2600, 840], 0),
      boulder(2480, FAR - 4, 34),
    ],
  },
  seed: 404,
  wind: 0,
  light: 4,
  start: { x: 1120, y: 630 },
  rig: 'bare',
  money: 800,
  mats: ['timber', 'steel', 'stone', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  // (Every bridge is done in about 30. In a minute or more the bare cradle, hopping under it without end, can work the truck out of the ditch.)
  secs: 42,
  foes: [
    {
      name: 'Truck', friend: true, ward: true,
      rig: {
        // (So heavy that no hop gets it out of the ditch, and nothing weak holds it. Its wheels do not pull on another rig, only on the ground: at each end there
        // are two, far enough from the others that some always stand on the road.)
        mirror: true, ballast: 1100,
        beams: [
          [2, -2, 2, -5, 'steel'], [0, -2, 2, -5, 'steel'], [0, -2, 0, -5, 'steel'], [0, -5, 2, -5, 'steel'], [2, -5, 6, -2, 'steel'], [2, -2, 6, -2, 'steel'], [2, 2, 6, -2, 'steel'],
          [6, -2, 9, 4, 'steel'], [6, -2, 6, 4, 'steel'], [6, 4, 9, 4, 'steel'], [2, 2, 6, 4, 'steel'], [2, 2, 9, 4, 'steel'], [2, 0, 9, 4, 'steel'], [2, -2, 9, 4, 'steel'],
        ],
        parts: [[9, 4, 'track'], [6, 4, 'track']],
      },
      x: 300, y: 540, mind: { t: 'traveller', x: 2200, wait: 8 }, hits: 3,
    },
  ],
  things: [{ t: 'cog', id: 'pole', x: 1120, y: 524 }, { t: 'cog', id: 'drain', x: X1 + 172, y: FLOOR + 64 }],
  goal: { t: 'escort', zone: { x: 2050, y: 400, w: 300, h: 200 } },
  cogs: [{ t: 'fetch', ids: ['pole'] }, { t: 'money', most: 290 }, { t: 'fetch', ids: ['drain'] }],
};
