// Nothing in the shop shoots or digs, and the flag is in a closed cellar. What opens it are the shells of the foe: they come down where the rig was
// when they were fired, so the player has to choose where that is. On the roof, which falls as a whole, or beside the door at the end of the ditch.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m15',
  title: 'With Enemies Like These',
  brief: 'The flag is under the meadow. No guns for sale.',
  hint: 'Its shells dig. They land where you were a moment ago.',
  map: {
    w: 2800,
    h: 1100,
    pieces: [
      // The meadow, and the cliff that the gun stands on.
      piece(DIRT, [0, 700, 1990, 700, 2050, 560, 2110, 500, 2800, 500], [0, 1100, 2800, 1100], 3, 0),
      piece(ROCK, [0, 880, 1960, 880, 2060, 660, 2150, 560, 2800, 560], [0, 1100, 2800, 1100], 5),
      piece(DIRT, [0, 610, 30, 620, 70, 705], [0, 720, 70, 720], 4),
      slab(ANCHOR, 2200, 2760, 620, 20),
      // The walls of the cellar, the ditch down to its door, and a floor that no shell digs up.
      slab(ROCK, 760, 800, 712, 180),
      slab(ROCK, 1400, 1500, 712, 180),
      piece(AIR, [1424, 640, 1790, 640], [1424, 880, 1500, 880, 1780, 700, 1790, 694], 0),
      piece(ANCHOR, [780, 883, 1500, 883, 1786, 700], [780, 903, 1500, 903, 1786, 718], 0),
      // The cellar: the roof of dirt is thin and wide, and comes down as a whole.
      slab(AIR, 800, 1400, 734, 146),
      slab(AIR, 1394, 1430, 742, 138),
      slab(DIRT, 1414, 1424, 742, 136),
      slab(ANCHOR, 0, 2800, 1080, 20),
    ],
  },
  seed: 115,
  wind: 0,
  light: 3,
  start: { x: 300, y: 640 },
  // The rig of a match, without its gun.
  rig: {
    mirror: true,
    beams: [
      [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, 0, 4, -1, 'steel'], [2, -2, 4, -1, 'steel'], [4, -1, 4, 3, 'plate'],
      [2, -2, 2, -4, 'steel'], [4, -1, 2, -4, 'plate'], [0, -2, 2, -4, 'steel'], [2, -4, 0, -5, 'plate'], [0, -2, 0, -5, 'steel'],
    ],
    parts: [[4, 3, 'wheel']],
  },
  money: 400,
  mats: ['timber', 'steel', 'stone', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'flak', 'dome'],
  hits: 4,
  secs: 75,
  foes: [
    {
      name: 'Digger',
      rig: {
        ballast: 500,
        beams: [
          [2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [-2, 2, -5, 4, 'steel'], [-2, 0, -5, 4, 'steel'],
          [-2, -2, 0, -4, 'steel'], [2, -2, 0, -4, 'steel'], [-2, 0, -5, -2, 'steel'], [-2, -2, -5, -2, 'steel'],
        ],
        parts: [[0, -4, 'mortar', 135], [-5, -2, 'cannon', 160]],
      },
      x: 2450,
      y: 440,
      mind: { t: 'turret', range: 2400, slack: 5, every: 2 },
      hits: 40,
    },
  ],
  things: [
    { t: 'cog', id: 'corner', x: 1960, y: 650 },
  ],
  goal: { t: 'reach', zone: { x: 950, y: 760, w: 300, h: 120 } },
  cogs: [
    { t: 'fetch', ids: ['corner'] },
    { t: 'money', most: 0 },
    { t: 'time', secs: 17 },
  ],
};
