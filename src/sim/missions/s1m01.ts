// The first mission. All there is to find out: a Core creeps, wheels drive, and one builds before one drives. Nobody shoots.
// The ramp stands so close to the start that the bare cradle is stuck on it after some five seconds: it creeps up to it, and climbs nothing steeper
// than 20 degrees, hopping or not. Every pair of wheels climbs 45.

import { ANCHOR, DIRT, GIRDER } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m01',
  title: 'Baby Steps',
  hint: 'It has feet. Feet are not wheels.',
  map: {
    w: 2000,
    h: 800,
    pieces: [
      // The yard, a ramp of 30 degrees, and a road in low waves (never steeper than 12 degrees) to the flag.
      piece(DIRT, [0, 600, 540, 600, 680, 520, 860, 520, 980, 540, 1120, 512, 1240, 512, 1380, 536, 1500, 510, 2000, 510], [0, 800, 2000, 800], 5, 80),
      // The crane of the scrapyard: a tower that also shuts the yard on the left, its arm, and what is left of the hook.
      slab(GIRDER, 130, 156, 330, 290),
      girder(60, 330, 440, 330),
      girder(156, 420, 250, 336),
      slab(GIRDER, 396, 404, 340, 120),
      // Somebody's old weights at the end of the road.
      boulder(1930, 506, 34),
      slab(ANCHOR, 0, 2000, 780, 20),
    ],
  },
  seed: 11,
  wind: 0,
  light: 1,
  start: { x: 370, y: 560 },
  rig: 'bare',
  money: 150,
  mats: ['timber', 'steel'],
  parts: ['wheel'],
  secs: 30,
  foes: [],
  things: [
    // It hangs from the crane, higher than a small cart reaches: for whoever builds upward, or hops. (So close to the start that on a phone it shows
    // in the gap between the signs and the buttons.)
    { t: 'cog', id: 'cog', x: 400, y: 512, r: 22 },
  ],
  goal: { t: 'reach', zone: { x: 1660, y: 330, w: 220, h: 200 } },
  cogs: [
    { t: 'fetch', ids: ['cog'] },
    { t: 'time', secs: 11 },
    // That is one wheel, and little else. It wobbles, and is too slow for the clock.
    { t: 'money', most: 50 },
  ],
};
