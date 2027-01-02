// The Core weighs twelve times what it should. It has to get up a hill and over a ditch, and everything under it has to be built for that.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's4m05',
  title: 'Dead Weight',
  hint: 'A wheel right under the weight, and short struts. Then look at the colours.',
  map: {
    w: 3000,
    h: 1100,
    pieces: [
      // The hill, and a ditch on top of it that no rig of this weight gets out of again.
      piece(ROCK, [0, 690, 160, 700, 900, 700, 1300, 500, 1750, 500, 1751, 560, 1859, 560, 1860, 500, 3000, 500], [0, 1100, 3000, 1100], 0),
      piece(DIRT, [0, 880, 900, 860, 1400, 760, 3000, 740], [0, 960, 900, 950, 1400, 860, 3000, 850], 0),
      slab(ANCHOR, 0, 3000, 1080, 20),
      boulder(80, 692, 30), boulder(2880, 496, 36),
    ],
  },
  seed: 405,
  wind: 0,
  light: 4,
  start: { x: 500, y: 640 },
  rig: { ballast: 1250, beams: [], parts: [] },
  money: 1400,
  mats: ['timber', 'steel', 'cable', 'plate'],
  parts: ['wheel', 'bigwheel', 'track'],
  tunes: true,
  secs: 75,
  foes: [],
  things: [{ t: 'cog', id: 'crest', x: 1500, y: 360 }],
  goal: { t: 'reach', zone: { x: 2300, y: 300, w: 300, h: 200 } },
  cogs: [{ t: 'fetch', ids: ['crest'] }, { t: 'money', most: 900 }, { t: 'whole' }],
};
