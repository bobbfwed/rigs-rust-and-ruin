// Two lamps hang in a cave under the very cliff the rig stands on. The gun has to get so far out beyond the edge that it sees in below the lintel
// when it looks back, and what is out there, its weight and its kick, has to be held from behind. Or it is let down on a rope.
// One lies deep, in a straight line below the lintel; the other low at the mouth, where only a weak shot drops to. So a rig full of guns that fires
// while it falls off the edge gets one of them, never both.
// (An elbow that is built to reach below the wheels does not help: the balancing of the Core takes the lowest point for a foot and lifts it up to the road.)

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

const TOP = 700;
/** The edge, and the cave in the face below it, whose floor goes down to the mouth. The lintel is of something that no pellet saws through. */
const EDGE = 1500, LINTEL = 800, FLOOR = 985, MOUTH = 1120, BACK = 1120;

export const mission: MissionDef = {
  id: 's4m09',
  title: 'Around the Corner',
  brief: 'Put out both lamps under the cliff.',
  hint: 'Only the gun has to hang over the edge. A weak shot drops on the near lamp.',
  map: {
    w: 3000,
    h: 1600,
    pieces: [
      piece(ROCK, [0, 690, 160, TOP, EDGE, TOP], [0, 1600, EDGE - 130, 1600], 0),
      piece(DIRT, [0, 1180, 700, 1210, 1380, 1170], [0, 1300, 700, 1290, 1380, 1290], 0),
      piece(AIR, [BACK, LINTEL + 60, BACK + 60, LINTEL, EDGE + 20, LINTEL], [BACK, FLOOR - 50, BACK + 60, FLOOR, 1290, FLOOR, 1400, MOUTH, EDGE + 20, MOUTH], 0),
      slab(ANCHOR, 0, EDGE, LINTEL - 30, 30), slab(ANCHOR, 0, 1300, 1500, 40),
      // (Shells that strike the floor below a lamp reach it. It has to stay where it is, or every shot would make the next one weaker.)
      piece(ANCHOR, [BACK + 40, FLOOR, 1290, FLOOR, 1400, MOUTH, EDGE - 20, MOUTH], [BACK + 40, FLOOR + 40, 1290, FLOOR + 40, 1400, MOUTH + 40, EDGE - 20, MOUTH + 40], 0),
      // The far side.
      piece(ROCK, [2450, 820, 3000, 800], [2540, 1600, 3000, 1600], 0), slab(ANCHOR, 2620, 3000, 1500, 40),
      boulder(70, 692, 30),
    ],
  },
  seed: 409,
  wind: 0,
  light: 5,
  start: { x: 1000, y: 640 },
  rig: 'bare',
  money: 1600,
  mats: ['timber', 'steel', 'stone', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon'],
  secs: 75,
  foes: [],
  things: [
    { t: 'lamp', id: 'deep', x: 1220, y: 940, r: 20, hits: 2 }, { t: 'lamp', id: 'low', x: 1400, y: 1085, r: 20, hits: 2 },
    { t: 'cog', id: 'lip', x: 1793, y: 660 },
  ],
  goal: { t: 'destroy', lamps: ['deep', 'low'] },
  cogs: [{ t: 'fetch', ids: ['lip'] }, { t: 'money', most: 270 }, { t: 'time', secs: 16 }],
};
