// A strong wind against the player, and lamps to put out instead of a foe. A shell that flies long is blown back, so whoever shoots from afar has to
// allow for it, and whoever drives up close has the way to go. On the mast a second lamp, of glass, that has to stay whole: not every gun is good for that.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, isle, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m12',
  title: 'Crosswind',
  brief: 'Put out all four yellow lamps.',
  hint: 'The wind takes what flies long. Go closer, and shoot flatter.',
  map: {
    w: 3400,
    h: 1200,
    pieces: [
      // A yard, a hill, a plain in its lee, and a second, lower hill with the last lamp.
      piece(DIRT, [0, 820, 700, 820, 900, 800, 1250, 660, 1400, 640, 1500, 640, 1650, 700, 1800, 820, 2300, 830, 2500, 760, 2700, 700, 3400, 700], [0, 1200, 3400, 1200], 4, 70),
      slab(ANCHOR, 0, 3400, 1180, 20),
      // Nobody rolls off the end of the world.
      piece(ROCK, [0, 640, 40, 660, 80, 830], [0, 980, 80, 980], 6),
      boulder(3290, 696, 40),
      // An island that the wind has worn thin, and on it the mast of an old wind pump, with an arm toward the player.
      ...isle(ROCK, [1985, 585, 2215, 580], 62, 0.5, 4),
      slab(GIRDER, 2124, 2134, 300, 290),
      slab(GIRDER, 2068, 2142, 300, 8),
      slab(GIRDER, 2078, 2082, 308, 20),
      // A post on the far land.
      slab(GIRDER, 2994, 3006, 560, 150),
    ],
  },
  seed: 112,
  wind: -80,
  light: 2,
  start: { x: 350, y: 760 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar'],
  secs: 75,
  foes: [],
  things: [
    { t: 'lamp', id: 'near', x: 1050, y: 700 },
    { t: 'lamp', id: 'lee', x: 1840, y: 770 },
    { t: 'lamp', id: 'mast', x: 2080, y: 270 },
    { t: 'lamp', id: 'far', x: 3000, y: 535 },
    { t: 'lamp', id: 'glass', x: 2080, y: 330 },
    { t: 'cog', id: 'top', x: 1450, y: 505 },
  ],
  goal: { t: 'destroy', lamps: ['near', 'lee', 'mast', 'far'] },
  cogs: [
    { t: 'fetch', ids: ['top'] },
    { t: 'time', secs: 24 },
    { t: 'spare', ids: ['glass'] },
  ],
};
