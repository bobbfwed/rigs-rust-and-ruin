// Three ways across a valley, one above the other, and each of them is made for another rig.

import { AIR, ANCHOR, ROCK } from '../constants';
import { boulder, island, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** Clear height of the tunnel: a cradle with its wheels under it is 48 high. */
const LOW = 47;
/** How far above the valley floor the broken pier ends. */
const HANGS = 96;
/** Top of the valley floor, and the floor of the tunnel under it. */
const VALLEY = 1010, DEEP = 1120;

export const mission: MissionDef = {
  id: 's4m15',
  title: 'One Size Fits None',
  hint: 'The long go over, the armoured go through, and the flat go under.',
  map: {
    w: 3900,
    h: 1400,
    pieces: [
      // The west bank, the slope, and the floor of the valley, down to the tunnel.
      piece(ROCK, [0, 490, 100, 500, 560, 500, 620, 508, 680, 536, 740, 584, 1140, 920, 1220, 972, 1330, VALLEY, 3900, VALLEY], [0, 1400, 3900, 1400], 0),
      piece(AIR, [1765, VALLEY - 10, 1895, VALLEY - 10], [1765, DEEP, 1895, DEEP], 0),
      piece(AIR, [1765, DEEP - LOW, 3460, DEEP - LOW], [1765, DEEP, 3460, DEEP], 0),
      // The east bank over the valley.
      piece(ROCK, [3035, 500, 3900, 500], [3035, 560, 3060, 680, 3500, 840, 3900, 900], 0),
      slab(ANCHOR, 3200, 3880, 540, 60),
      // The viaduct.
      ...[[800, 970], [1170, 1345], [2155, 2310]].flatMap(([a, b]) => island(ROCK, a!, b!, 500, 70, 0)),
      // Its third pier: the foot has gone down into the hole, and the rest hangs over it, too low for a hop.
      piece(ROCK, [1550, 500, 1950, 500], [1550, 520, 1640, 540, 1745, 620, 1760, VALLEY - HANGS, 1915, VALLEY - HANGS, 1915, 600, 1950, 540], 0), slab(ANCHOR, 1790, 1870, 540, 300),
      // The last pier of the viaduct, with the post of the Overseer in it: it sees the valley to the west, and nothing of what goes on above or behind.
      piece(ROCK, [2515, 500, 2850, 500], [2515, 540, 2480, 600, 2460, 678, 2740, 678, 2850, 678], 0),
      piece(ROCK, [2740, 670, 2850, 670], [2740, 860, 2850, 800], 0),
      piece(ROCK, [2535, 780, 2750, 780], [2535, 800, 2640, 840, 2750, 860], 0),
      slab(ANCHOR, 2560, 2800, 540, 60), slab(ANCHOR, 2770, 2820, 600, 190),
      slab(ANCHOR, 0, 3900, 1380, 20),
      boulder(40, 494, 26),
    ],
  },
  seed: 415,
  wind: 0,
  light: 6,
  start: { x: 300, y: 440 },
  rig: 'bare',
  money: 2200,
  mats: ['timber', 'steel', 'stone', 'cable', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'flak', 'dome'],
  tunes: true,
  hits: 1,
  secs: 90,
  foes: [{
    name: 'Overseer',
    rig: { mirror: true, ballast: 200, beams: [[2, 2, 5, 3, 'steel'], [2, 0, 5, 3, 'steel'], [2, -2, 0, -4, 'steel']], parts: [[5, 3, 'wheel'], [0, -4, 'cannon', 200], [-2, -2, 'mortar', 150], [-2, 0, 'cannon', 200]] },
    x: 2590, y: 730, mind: { t: 'turret', range: 700, slack: 1.5, every: 0.5 }, hits: 40,
  }],
  things: [{ t: 'cog', id: 'over', x: 2060, y: 330 }, { t: 'cog', id: 'through', x: 2400, y: VALLEY - 40 }, { t: 'cog', id: 'under', x: 2300, y: DEEP - 22, r: 20 }],
  goal: { t: 'reach', zone: { x: 3100, y: 400, w: 300, h: DEEP - 400 } },
  cogs: [{ t: 'fetch', ids: ['over'] }, { t: 'fetch', ids: ['through'] }, { t: 'fetch', ids: ['under'] }],
};
