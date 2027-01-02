// The lamp hangs in a cave under the very cliff the rig stands on. The gun has to get so far out beyond the edge that it sees in below the lintel
// when it looks back, and what is out there, its weight and its kick, has to be held from behind. Or it is let down on a rope.
// (An elbow that is built to reach below the wheels does not help: the balancing of the Core takes the lowest point for a foot and lifts it up to the road.)

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

const TOP = 700;
/** The edge, and the cave in the face below it. The lintel is of something that no pellet saws through. */
const EDGE = 1500, LINTEL = 800, FLOOR = 1000, BACK = 1120;

export const mission: MissionDef = {
  id: 's4m09',
  title: 'Around the Corner',
  brief: 'Put out the lamp under the cliff.',
  hint: 'Only the gun has to see the lamp. You can stay where you are.',
  map: {
    w: 3000,
    h: 1600,
    pieces: [
      piece(ROCK, [0, 690, 160, TOP, EDGE, TOP], [0, 1600, EDGE - 130, 1600], 0),
      piece(DIRT, [0, 1180, 700, 1210, 1380, 1170], [0, 1300, 700, 1290, 1380, 1290], 0),
      piece(AIR, [BACK, LINTEL + 60, BACK + 60, LINTEL, EDGE + 20, LINTEL], [BACK, FLOOR - 50, BACK + 60, FLOOR, EDGE + 20, FLOOR], 0),
      slab(ANCHOR, 0, EDGE, LINTEL - 30, 30), slab(ANCHOR, 0, 1300, 1500, 40),
      // (Shells that strike the floor below the lamp reach it. It has to stay where it is, or every shot would make the next one weaker.)
      slab(ANCHOR, BACK + 40, EDGE - 20, FLOOR, 40),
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
    { t: 'lamp', id: 'under', x: 1220, y: 940, r: 20, hits: 7 },
    { t: 'cog', id: 'lip', x: 1793, y: 660 },
  ],
  goal: { t: 'destroy', lamps: ['under'] },
  cogs: [{ t: 'fetch', ids: ['lip'] }, { t: 'money', most: 270 }, { t: 'time', secs: 15 }],
};
