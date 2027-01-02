// Standing water that kills what is low. The first rig that has to be tall, and so the first one in which the bracing counts: long legs fold unless
// something holds them crosswise, and the build screen says so. In the middle a sandbank, where one is dry for a moment.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** Where the water stands. It is 150 deep over the bed: whoever drives through is lost in the second half, unless it hops. */
const WATER = 610;

export const mission: MissionDef = {
  id: 's1m11',
  title: 'Head Above Water',
  hint: 'Long legs keep the Core dry. Long beams fold: brace them, or be through before it matters.',
  map: {
    w: 3600,
    h: 1100,
    pieces: [
      // Bank, ford, sandbank, ford, bank.
      piece(DIRT, [0, 600, 700, 600, 930, 760, 1230, 764, 1490, 598, 1620, 598, 1880, 764, 2260, 760, 2515, 600, 3600, 600], [0, 1100, 3600, 1100], 0, 60),
      // (A bed of rock close below, so that no wheel finds a hole.)
      piece(ROCK, [700, 610, 930, 770, 1230, 774, 1490, 608, 1620, 608, 1880, 774, 2260, 770, 2515, 610], [700, 820, 2515, 820]),
      slab(ANCHOR, 0, 3600, 1080, 20),
      // The old ropeway across the ford: two towers, the rail, and what still hangs from it. The left tower also shuts the yard.
      slab(GIRDER, 110, 134, 250, 352),
      slab(GIRDER, 3230, 3254, 250, 352),
      girder(60, 250, 3300, 250, 0, 12),
      girder(134, 350, 230, 262),
      girder(3134, 262, 3230, 350),
      slab(GIRDER, 1546, 1554, 260, 120),
      slab(GIRDER, 1530, 1570, 376, 8),
      slab(ANCHOR, 1500, 1600, 254, 4),
      boulder(3480, 598, 36),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 3600, floor: WATER }, to: { left: 0, right: 3600, floor: WATER }, round: 10.5 },
  },
  seed: 111,
  wind: 0,
  light: 2,
  start: { x: 300, y: 540 },
  rig: 'bare',
  money: 750,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'tank'],
  tunes: true,
  secs: 60,
  foes: [],
  things: [
    // As high above the sandbank as the Core of a rig on long legs.
    { t: 'cog', id: 'bank', x: 1550, y: 470 },
  ],
  goal: { t: 'reach', zone: { x: 2700, y: 400, w: 300, h: 200 } },
  cogs: [
    { t: 'fetch', ids: ['bank'] },
    { t: 'time', secs: 13 },
    { t: 'money', most: 225 },
  ],
};
