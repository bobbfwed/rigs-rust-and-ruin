// A valley between two hills, and a rig that is a little too heavy for either. To the right the flag, behind two faces; to the left a cog, on a face
// that is steeper than both. More grip gets there, or less weight.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m03',
  title: 'Uphill Both Ways',
  hint: 'More grip, or less to carry.',
  map: {
    w: 2800,
    h: 1200,
    pieces: [
      // From the left: 62 degrees, the valley, a warm-up of 35, a face of 57, a dip, a face of 60.
      piece(DIRT, [0, 730, 300, 730, 335, 748, 440, 945, 470, 950, 860, 950, 900, 936, 1050, 830, 1090, 810, 1190, 810, 1212, 794, 1320, 628, 1350, 610, 1450, 610, 1490, 632, 1570, 740, 1610, 760, 1690, 760, 1715, 742, 1795, 603, 1830, 580, 2800, 580], [0, 1200, 2800, 1200], 4, 70),
      // Nobody rolls off the end of the world.
      piece(ROCK, [0, 560, 40, 580, 80, 740], [0, 900, 80, 900], 6),
      boulder(2700, 576, 40),
      slab(ANCHOR, 0, 2800, 1180, 20),
    ],
  },
  seed: 33,
  wind: 0,
  light: 2,
  start: { x: 640, y: 880 },
  rig: 'starter',
  money: 350,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  tunes: true,
  secs: 60,
  foes: [],
  things: [
    { t: 'cog', id: 'cog', x: 210, y: 690 },
  ],
  goal: { t: 'reach', zone: { x: 2200, y: 400, w: 220, h: 200 } },
  cogs: [
    { t: 'money', most: 0 },
    { t: 'time', secs: 15 },
    { t: 'fetch', ids: ['cog'] },
  ],
};
