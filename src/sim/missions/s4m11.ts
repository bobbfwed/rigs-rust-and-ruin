// A friend keeps behind the player through a gorge with four shafts in its roof, and out of every shaft somebody shoots down at the friend.
// Nobody up there can be silenced: what the friend needs is a roof over its head, held out behind the rig, just where the friend keeps.

import { ANCHOR, GIRDER, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef, RigSpec } from './types';

/** The underside of the ridge over the road, and how high its nests stand. */
const LID = 500;
const NEST = 300;
/** The left edges of the shafts, and how wide they are. */
const SHAFTS = [1240, 1780, 2320, 2860] as const;
const WIDE = 220;
/** Four guns on an arm over the middle of the shaft. */
const eye: RigSpec = {
  ballast: 400,
  beams: [[-2, 0, -5, 0, 'steel'], [-2, -2, -5, 0, 'steel'], [-2, -2, -5, -3, 'steel'], [-5, 0, -5, -3, 'steel'], [-5, 0, -8, 0, 'steel'], [-5, -3, -8, 0, 'steel'], [-8, 0, -11, 0, 'steel'], [-5, -3, -8, -3, 'steel'], [-8, 0, -8, -3, 'steel'], [-8, -3, -11, 0, 'steel']],
  parts: [[-5, 0, 'scatter', 270], [-8, 0, 'scatter', 270], [-11, 0, 'scatter', 270], [-5, -3, 'scatter', 270], [-8, -3, 'scatter', 270], [-2, 0, 'scatter', 270]],
};
/** What the nest stands on: a tooth of rock in the right wall of its shaft. */
const tooth = (x: number): MapPiece[] => [
  piece(ROCK, [x + WIDE - 76, NEST, x + WIDE + 30, NEST], [x + WIDE - 76, NEST + 14, x + WIDE - 40, NEST + 30, x + WIDE + 30, NEST + 60], 0),
  slab(ANCHOR, x + WIDE - 66, x + WIDE + 40, NEST + 6, 8),
];

export const mission: MissionDef = {
  id: 's4m11',
  title: 'Shade',
  brief: 'Pilgrim follows you. The Eyes shoot only at Pilgrim.',
  hint: 'Pilgrim keeps 220 behind you: there belongs your roof. Pellets go through one plate and shoot away the beam below it.',
  map: {
    w: 3940,
    h: 1000,
    pieces: [
      piece(ROCK, [0, 690, 200, 700, 3740, 700, 3940, 690], [0, 1000, 3940, 1000], 0),
      slab(ANCHOR, 0, 3940, 730, 20),
      piece(ROCK, [940, 440, 1000, 300, 1100, 210, 1240, 180], [940, LID - 20, 980, LID, 1240, LID], 0),
      ...SHAFTS.slice(0, -1).flatMap((x, i) => [
        piece(ROCK, [x + WIDE, [170, 130, 150][i]!, x + WIDE + 170, [140, 110, 170][i]!, SHAFTS[i + 1]!, [150, 140, 180][i]!], [x + WIDE, LID, SHAFTS[i + 1]!, LID], 0),
        slab(ANCHOR, x + WIDE + 60, SHAFTS[i + 1]! - 60, 400, 40), slab(GIRDER, x + WIDE, SHAFTS[i + 1]!, LID - 14, 14),
      ]),
      piece(ROCK, [3080, 180, 3200, 210, 3300, 300, 3360, 440], [3080, LID, 3320, LID, 3360, LID - 20], 0),
      slab(ANCHOR, 1060, 1200, 400, 40), slab(ANCHOR, 3130, 3270, 400, 40), slab(GIRDER, 1000, 1240, LID - 14, 14), slab(GIRDER, 3080, 3310, LID - 14, 14),
      ...SHAFTS.flatMap(tooth),
      boulder(60, 690, 30), boulder(3880, 690, 34),
    ],
  },
  seed: 411,
  wind: 0,
  light: 5,
  start: { x: 650, y: 640 },
  rig: 'bare',
  money: 1500,
  mats: ['timber', 'steel', 'cable', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'track', 'dome'],
  secs: 90,
  foes: [
    {
      name: 'Pilgrim', friend: true, ward: true,
      rig: { mirror: true, ballast: 200, engine: 1, tread: 3, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel']], parts: [[4, 3, 'track']] },
      x: 420, y: 640, mind: { t: 'traveller', x: 3640, wait: 0, keeps: 220 }, hits: 1,
    },
    ...SHAFTS.map((x, i) => ({
      name: `${['First', 'Second', 'Third', 'Fourth'][i]!} Eye`, rig: eye, x: x + WIDE - 46, y: NEST - 30, mind: { t: 'turret', range: 540, slack: 1, every: 0.5 } as const, hits: 80, aims: 'ward' as const,
    })),
  ],
  things: [{ t: 'cog', id: 'high', x: 1890, y: 540 }],
  goal: { t: 'escort', zone: { x: 3480, y: 540, w: 300, h: 160 } },
  cogs: [{ t: 'fetch', ids: ['high'] }, { t: 'money', most: 710 }, { t: 'whole' }],
};
