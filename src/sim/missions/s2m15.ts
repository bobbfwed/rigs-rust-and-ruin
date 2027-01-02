// Only the Core has to arrive, and the last part of the way is too narrow for anything else. The rig is the ride: how far and how high it brings the Core decides how hard the rest
// is. Over the yard, over the chasm, up the chimney and through a passage that not even a bare cradle fits into; or by air to the balcony, and in at the upper door.

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, isle, piece, shape, slab } from '../pieces';
import type { FoeDef, MissionDef } from './types';

/** The yard, the two plateaus, and the floor of what is inside the mountain. */
const YARD = 2700, PLATEAU = 2300, VAULT = 1560;
/** So high is the way for the Core alone: it is 24 across, and a bare cradle 44. */
const LOW = 40;

/** On a wide foot, and light enough that one hit throws it down. */
const porter: FoeDef = {
  name: 'Porter',
  rig: { mirror: true, ballast: 80, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'timber']], parts: [[0, -4, 'scatter', 200]] },
  x: 2120, y: 2040, mind: { t: 'turret', range: 420, slack: 6, every: 2.5 }, hits: 1,
};

export const mission: MissionDef = {
  id: 's2m15',
  title: 'Travel Light',
  brief: 'Only the Core has to arrive. Eject throws it out.',
  hint: 'The rig is only the ride. Take the Core as far and as high as it goes, then let it go.',
  map: {
    w: 3400,
    h: 3000,
    pieces: [
      // The yard with its wall, the ramp, and the ledge it leads to.
      piece(ROCK, [0, YARD, 960, YARD], [0, 3000, 960, 3000], 0, 30),
      shape(ROCK, [-60, 2280, 24, 2290, 46, 2400, 36, 2560, 70, 2720, -60, 2760], 6, 0, 30),
      piece(DIRT, [350, YARD + 4, 560, 2560, 960, 2560], [350, YARD + 40, 560, YARD + 40, 960, YARD + 40], 3, 30),
      // The first wall with the plateau on it, the chasm, and the second plateau at the foot of the mountain.
      shape(ROCK, [900, 3060, 900, PLATEAU, 1500, PLATEAU, 1484, 2420, 1512, 2600, 1490, 2800, 1500, 3060], 0, 0, 14),
      shape(ROCK, [1830, 3060, 1846, 2760, 1822, 2560, 1840, 2420, 1830, PLATEAU, 2240, PLATEAU, 2240, 3060], 0, 0, 14),
      // The mountain, with a brow over the balcony.
      shape(ROCK, [2176, 3060, 2176, 1000, 2196, 700, 2330, 420, 2560, 320, 2900, 300, 3460, 360, 3460, 3060], 0, 0, 40),
      // The shelf of the guard, and the balcony.
      shape(ROCK, [2040, 2080, 2220, 2080, 2220, 2170, 2150, 2130, 2046, 2100], 0, 0, 10),
      shape(ROCK, [1950, VAULT, 2220, VAULT, 2220, 1690, 2120, 1620, 1956, 1584], 0, 0, 10),
      // A rock in the air, to rest on.
      ...isle(ROCK, [1250, 1950, 1550, 1950], 90, 0.55, 3),
      // Inside: the chimney with its doors below and above, its ledges, the pocket, the passage and the vault.
      shape(AIR, [2210, PLATEAU, 2210, 1470, 2240, 1430, 2330, 1430, 2360, 1470, 2360, PLATEAU], 0, 0, 12),
      slab(AIR, 2160, 2214, PLATEAU - LOW, LOW), slab(AIR, 2160, 2214, VAULT - LOW, LOW),
      ...[2177, 1930, 1683].map((y) => slab(GIRDER, 2206, 2262, y, 14)), ...[2053, 1807].map((y) => slab(GIRDER, 2308, 2364, y, 14)),
      slab(AIR, 2358, 2446, 1926, 84),
      slab(AIR, 2358, 2610, VAULT - LOW, LOW), slab(GIRDER, 2316, 2420, VAULT, 14),
      shape(AIR, [2600, VAULT, 2600, 1440, 2640, 1400, 2860, 1400, 2900, 1440, 2900, VAULT], 0, 0, 16),
      // What stood on the yard, and what lies on the plateau.
      boulder(1180, PLATEAU, 26), boulder(210, YARD, 30),
      slab(GIRDER, 2744, 2756, 1400, 30),
      // What holds it all.
      slab(ANCHOR, 0, 3400, 2980, 20),
      slab(ANCHOR, 60, 860, 2740, 14), slab(ANCHOR, 940, 1460, 2340, 14), slab(ANCHOR, 1880, 2160, 2340, 14), slab(ANCHOR, 2250, 3400, 2330, 14),
      slab(ANCHOR, 2420, 3400, 1600, 14), slab(ANCHOR, 2420, 3400, 1100, 14), slab(ANCHOR, 2150, 2200, 2096, 12), slab(ANCHOR, 2130, 2200, 1576, 12),
    ],
    // The lower way is under water after less than a minute.
    ruin: { kind: 'flood', from: { left: 0, right: 3400, floor: 2950 }, to: { left: 0, right: 3400, floor: 2240 }, wait: 20, secs: 40, round: 8 },
  },
  seed: 215,
  wind: 0,
  light: 4,
  start: { x: 250, y: 2640 },
  rig: { mirror: true, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel']], parts: [[4, 3, 'wheel']] },
  money: 350,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'thruster', 'tank'],
  hits: 5,
  refuel: 3,
  secs: 75,
  foes: [porter],
  things: [
    { t: 'cog', id: 'pocket', x: 2412, y: 1982, r: 30 },
    { t: 'cog', id: 'sky', x: 400, y: 200, r: 34 },
  ],
  goal: { t: 'reach', zone: { x: 2620, y: 1400, w: 260, h: 160 }, loose: true },
  cogs: [
    { t: 'fetch', ids: ['pocket'] },
    { t: 'fetch', ids: ['sky'] },
    { t: 'time', secs: 24 },
  ],
};
