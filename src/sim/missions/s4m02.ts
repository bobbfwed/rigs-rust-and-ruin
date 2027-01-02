// A viaduct with three spans gone, and no room between them for a run-up. What crosses it is longer than the holes.

import { ANCHOR, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A pier that is left: wider at the top, with the stumps of its arches. */
const pier = (x0: number, x1: number): MapPiece[] => [
  piece(ROCK, [x0, 700, x1, 700], [x0, 716, x0 + 34, 760, x0 + 40, 1300, x1 - 40, 1300, x1 - 34, 760, x1, 716], 0),
  slab(ANCHOR, x0 + 46, x1 - 46, 1240, 30),
];

export const mission: MissionDef = {
  id: 's4m02',
  title: 'The Long Way Over',
  hint: 'Be longer than the hole, and keep your ends up.',
  map: {
    w: 3000,
    h: 1300,
    pieces: [
      piece(ROCK, [0, 690, 140, 700, 900, 700], [0, 1300, 760, 1300, 850, 760, 900, 716], 0), slab(ANCHOR, 0, 740, 1240, 30),
      ...pier(1130, 1280), ...pier(1510, 1660),
      piece(ROCK, [1960, 700, 2860, 700, 3000, 690], [1960, 716, 2010, 760, 2100, 1300, 3000, 1300], 0), slab(ANCHOR, 2120, 3000, 1240, 30),
      boulder(80, 694, 30),
    ],
  },
  seed: 402,
  wind: 0,
  light: 3,
  start: { x: 450, y: 640 },
  rig: 'bare',
  money: 2000,
  mats: ['timber', 'steel', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  secs: 60,
  foes: [],
  things: [{ t: 'cog', id: 'mast', x: 1205, y: 440 }, { t: 'cog', id: 'deep', x: 1926, y: 798 }],
  goal: { t: 'reach', zone: { x: 2300, y: 500, w: 300, h: 200 } },
  cogs: [{ t: 'fetch', ids: ['mast'] }, { t: 'money', most: 1100 }, { t: 'fetch', ids: ['deep'] }],
};
