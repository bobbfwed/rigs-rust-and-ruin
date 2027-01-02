// A lamp in a walled yard with a roof over it. Only a slit between the wall and the roof leads in, 300 above the road, and the only gun for sale
// does not carry far and does not lob: so the gun has to get up there itself, on whatever still stands when it drives.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

const ROAD = 700;
/** The wall: its two faces, and its top. The roof begins above it. */
const X0 = 1200, X1 = 1320, TOP = 400, ROOF = 290;

export const mission: MissionDef = {
  id: 's4m08',
  title: 'Over the Wall',
  brief: 'Put out the lamp in the yard.',
  hint: 'It can be seen from 300 up. So that is where the gun goes.',
  map: {
    w: 2600,
    h: 1100,
    pieces: [
      piece(ROCK, [0, 690, 120, ROAD, 2600, ROAD], [0, 1100, 2600, 1100], 0),
      piece(DIRT, [0, 800, 600, 770, 1300, 830, 2600, 790], [0, 880, 600, 860, 1300, 900, 2600, 880], 0),
      slab(ANCHOR, 0, 2600, 1080, 20),
      // The wall. (With a core that no beam of a Core gets through.)
      slab(ROCK, X0, X1, TOP, ROAD - TOP), slab(ANCHOR, X0 + 30, X1 - 30, TOP + 20, ROAD - TOP),
      // The roof, in one piece with the hill behind the yard.
      piece(ROCK, [X0 + 40, 230, X0 + 90, 170, 1700, 150, 2200, 110, 2600, 100], [X0 + 40, 250, X0 + 90, ROOF, 2170, ROOF, 2210, ROAD, 2600, ROAD], 0),
      slab(ANCHOR, 1400, 2500, 190, 40), slab(ANCHOR, 2270, 2500, 190, 700),
      boulder(70, 690, 30),
    ],
  },
  seed: 408,
  wind: 0,
  light: 4,
  start: { x: 600, y: 640 },
  rig: 'bare',
  money: 1300,
  mats: ['timber', 'steel', 'stone', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'scatter'],
  secs: 75,
  foes: [],
  things: [
    { t: 'lamp', id: 'yard', x: 1640, y: 480, r: 20, hits: 6 },
    { t: 'lamp', id: 'deep', x: 2100, y: 530, r: 22 },
    { t: 'cog', id: 'top', x: 900, y: 290 },
  ],
  goal: { t: 'destroy', lamps: ['yard'] },
  cogs: [{ t: 'fetch', ids: ['top'] }, { t: 'money', most: 430 }, { t: 'shoot', ids: ['deep'] }],
};
