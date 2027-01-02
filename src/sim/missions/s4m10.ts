// A gallery with six mines at three heights, and a tank on a mast that has to come through. Every mine has to be met by something else first, far
// enough in front, and what it takes with it must not be what the next one is for. Whoever cuts the mast folds it down or drags the tank, and has
// only four to meet: a way of its own, which the hint names and the coin asks for (the plain low rig costs 213). A step in the road that holds a
// dragging tank holds the rest of everybody's feelers too.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

const ROAD = 700;
/** Clear height of the gallery, and its two ends. */
const ROOF = ROAD - 148, IN = 420, OUT = 2950;

/** `up`: how far above the road. */
const mine = (id: string, x: number, up: number) => ({ t: 'mine', id, x, y: ROAD - up, power: 2.5 }) as const;

export const mission: MissionDef = {
  id: 's4m10',
  title: 'Spare Parts',
  brief: 'Bring the tank to the flag.',
  hint: 'Each mine takes what is near it. Bring six things to lose, well apart, or make the rig lower.',
  map: {
    w: 3300,
    h: 1000,
    pieces: [
      piece(ROCK, [0, 680, 90, ROAD, OUT, ROAD, 3300, ROAD], [0, 1000, 3300, 1000], 0),
      piece(ROCK, [IN - 30, 300, IN + 60, 230, 1200, 170, 2100, 190, 3300, 150], [IN - 30, ROOF - 60, IN + 20, ROOF, OUT, ROOF, 3300, ROOF], 0),
      piece(DIRT, [0, 820, 900, 790, 2000, 840, 3300, 800], [0, 900, 900, 880, 2000, 910, 3300, 890], 0),
      slab(ANCHOR, 600, 3200, 300, 40), slab(ANCHOR, 0, 3300, 980, 20),
      // A nook in the roof: a rig that still stands upright brushes along below it.
      piece(AIR, [2230, ROOF - 50, 2350, ROOF - 50], [2210, ROOF + 2, 2370, ROOF + 2], 0),
      // The end, and the slot in it.
      piece(ROCK, [OUT, ROOF, 3300, ROOF], [OUT, ROAD - 62, 3300, ROAD - 62], 0), slab(ROCK, OUT, 3300, ROAD - 22, 22), slab(ROCK, 3100, 3300, ROOF, 148),
      boulder(60, 690, 30),
    ],
  },
  seed: 410,
  wind: 0,
  light: 5,
  start: { x: 200, y: 640 },
  rig: {
    beams: [[2, 2, 5, 3, 'steel'], [2, 0, 5, 3, 'steel'], [-2, 2, -5, 3, 'steel'], [-2, 0, -5, 3, 'steel'], [-2, -2, -1, -6, 'steel'], [2, -2, -1, -6, 'steel'], [2, -2, 1, -6, 'steel'], [-1, -6, 1, -6, 'steel'], [-1, -6, 0, -10, 'steel'], [1, -6, 0, -10, 'steel']],
    parts: [[5, 3, 'wheel'], [-5, 3, 'wheel'], [0, -10, 'tank']],
  },
  keep: true,
  money: 900,
  mats: ['timber', 'steel', 'cable', 'reactive'],
  parts: ['wheel', 'bigwheel'],
  hits: 1,
  secs: 75,
  foes: [],
  things: [
    mine('m1', 800, 10), mine('m2', 1130, 122), mine('m3', 1460, 10), mine('m4', 1790, 122), mine('m5', 2120, 66), mine('m6', 2450, 66),
    { t: 'cog', id: 'nook', x: 2290, y: ROOF - 20, r: 24 },
    { t: 'cog', id: 'slot', x: 3015, y: ROAD - 42, r: 20 },
  ],
  goal: { t: 'reach', zone: { x: 2770, y: 600, w: 80, h: 100 }, bring: { part: 'tank', n: 1 } },
  cogs: [{ t: 'fetch', ids: ['nook'] }, { t: 'money', most: 230 }, { t: 'fetch', ids: ['slot'] }],
};
