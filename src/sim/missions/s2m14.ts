// Somebody else has to live, and cannot move: the rig is a shelter built around another rig. One gun shoots flat from the west, the other one throws its shells over the wall at
// Beacon's back. Whatever a shell bursts on has to be far enough from Beacon, and a roof that reaches so far out over somebody else has to be held up.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { FoeDef, MissionDef, RigSpec } from './types';

/** A gun on a heavy stand, which nobody gets rid of. */
const stand = (facing: number): RigSpec => ({
  mirror: true,
  ballast: 600,
  beams: [[2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 2, 1, 4, 'steel'], [0, 2, 1, 4, 'steel'], [2, -2, 0, -4, 'steel'], [2, -2, 5, 0, 'plate'], [2, 0, 5, 0, 'steel']],
  parts: [[0, -4, 'cannon', facing]],
});
/** A mast on feet, which stays where it is. */
const BEACON: RigSpec = { mirror: true, ballast: 900, beams: [[2, 2, 4, 4, 'steel'], [2, 0, 4, 4, 'steel'], [2, 2, 1, 4, 'steel'], [0, 2, 1, 4, 'steel'], [2, -2, 0, -5, 'timber']], parts: [] };
// Both guns hardly ever miss, so that what is built decides: with a high wall alone, or a roof alone, Beacon is lost, and with both it keeps about half of its Core.
// Lob throws the small shells of a cannon: those of a mortar would break any roof at the first strike.
const foes: FoeDef[] = [
  { name: 'Beacon', friend: true, ward: true, rig: BEACON, x: 1240, y: 740, mind: { t: 'idle' }, hits: 3 },
  { name: 'Flat', rig: stand(0), x: 300, y: 640, mind: { t: 'turret', range: 1400, slack: 1, every: 4 }, aims: 'ward', hits: 40 },
  { name: 'Lob', rig: stand(110), x: 2200, y: 720, mind: { t: 'turret', range: 1400, slack: 0.4, every: 5 }, aims: 'ward', hits: 40 },
];

export const mission: MissionDef = {
  id: 's2m14',
  title: 'Cover Me',
  brief: 'Keep Beacon alive for 35 seconds.',
  hint: 'A shell that bursts on you, bursts far from Beacon. One gun shoots flat, the other one from above.',
  map: {
    w: 2600,
    h: 1200,
    pieces: [
      // A rise in the west with the first gun on it, the field, and the other field behind the wall.
      piece(DIRT, [0, 700, 500, 700, 650, 800, 1380, 800], [0, 1200, 1380, 1200], 6, 40),
      piece(DIRT, [1500, 800, 1700, 800, 2000, 776, 2600, 780], [1500, 1200, 2600, 1200], 6, 40),
      piece(ROCK, [760, 802, 790, 772, 810, 760, 850, 760, 870, 772, 900, 802], [760, 900, 900, 900], 2),
      shape(ROCK, [1360, 1200, 1360, 470, 1390, 440, 1480, 440, 1520, 490, 1530, 800, 1560, 1200], 0, 0, 16),
      slab(ANCHOR, 1424, 1464, 480, 580),
      // A peg between Beacon's feet: pushed up to the wall it would stand where the shells from behind cannot come down.
      slab(ANCHOR, 1257, 1269, 788, 40),
      boulder(1560, 802, 30),
      slab(ANCHOR, 0, 2600, 1180, 20), slab(ANCHOR, 180, 460, 760, 20), slab(ANCHOR, 2080, 2320, 840, 20),
    ],
  },
  seed: 214,
  wind: 0,
  light: 4,
  start: { x: 1060, y: 740 },
  rig: 'bare',
  money: 1100,
  mats: ['timber', 'steel', 'stone', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'dome'],
  hits: 6,
  secs: 40,
  foes,
  things: [
    { t: 'cog', id: 'above', x: 1240, y: 600 },
    { t: 'cog', id: 'far', x: 420, y: 680 },
  ],
  goal: { t: 'survive', secs: 35 },
  cogs: [
    { t: 'fetch', ids: ['above'] },
    { t: 'money', most: 350 },
    { t: 'fetch', ids: ['far'] },
  ],
};
