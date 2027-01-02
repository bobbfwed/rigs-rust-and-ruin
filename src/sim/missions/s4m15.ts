// Three ways across a valley, one above the other, and each of them is made for another rig: over the gaps of the old viaduct a long one, along the valley floor
// one that has a guard against the Overseer, and through the tunnel one that is no higher than its own cradle. Each way has its cog (that of the tunnel is the money: only the flat rig is so cheap), so that all three take three rigs.

import { AIR, ANCHOR, ROCK } from '../constants';
import { boulder, island, piece, slab } from '../pieces';
import type { MissionDef } from './types';

/** Clear height of the tunnel: a cradle with its wheels under it is 48 high, one that hangs between two big wheels 47. */
const LOW = 47;
/** How far above the valley floor the broken pier ends. */
const HANGS = 96;
/** Top of the valley floor, and the floor of the tunnel under it. */
const VALLEY = 1010, DEEP = 1120;

export const mission: MissionDef = {
  id: 's4m15',
  title: 'One Size Fits None',
  hint: 'The long go over, the guarded go through, and the flat go under. Really flat: with the wheels beside the cradle, not below it.',
  map: {
    w: 4470,
    h: 1400,
    pieces: [
      // The west bank, the slope, and the floor of the valley, down to the tunnel.
      piece(ROCK, [0, 490, 100, 500, 560, 500, 620, 508, 680, 536, 740, 584, 1420, 946, 1500, 984, 1600, VALLEY, 4470, VALLEY], [0, 1400, 4470, 1400], 0),
      piece(AIR, [2135, VALLEY - 10, 2265, VALLEY - 10], [2135, DEEP, 2265, DEEP], 0),
      piece(AIR, [2135, DEEP - LOW, 4030, DEEP - LOW], [2135, DEEP, 4030, DEEP], 0),
      // The east bank over the valley.
      piece(ROCK, [3405, 500, 4470, 500], [3405, 560, 3430, 680, 4070, 860, 4470, 900], 0),
      slab(ANCHOR, 3570, 4450, 540, 60),
      // The viaduct.
      ...[[800, 970], [1170, 1345], [1545, 1715], [2525, 2680]].flatMap(([a, b]) => island(ROCK, a!, b!, 500, 70, 0)),
      // Its third pier: the foot has gone down into the hole, and the rest hangs over it, too low for a hop.
      piece(ROCK, [1920, 500, 2320, 500], [1920, 520, 2010, 540, 2115, 620, 2130, VALLEY - HANGS, 2285, VALLEY - HANGS, 2285, 600, 2320, 540], 0), slab(ANCHOR, 2160, 2240, 540, 300),
      // The last pier of the viaduct, with the post of the Overseer in it: it sees the valley to the west, and nothing of what goes on above or behind.
      piece(ROCK, [2885, 500, 3220, 500], [2885, 540, 2850, 600, 2830, 678, 3110, 678, 3220, 678], 0),
      piece(ROCK, [3110, 670, 3220, 670], [3110, 860, 3220, 800], 0),
      piece(ROCK, [2905, 780, 3120, 780], [2905, 800, 3010, 840, 3120, 860], 0),
      slab(ANCHOR, 2930, 3170, 540, 60), slab(ANCHOR, 3140, 3190, 600, 190),
      slab(ANCHOR, 0, 4470, 1380, 20),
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
  // (A cradle without wheels is flat enough as well, but it creeps: in the tunnel alone it takes longer than this.)
  secs: 45,
  foes: [{
    name: 'Overseer',
    rig: { mirror: true, ballast: 200, beams: [[2, 2, 5, 3, 'steel'], [2, 0, 5, 3, 'steel'], [2, -2, 0, -4, 'steel']], parts: [[5, 3, 'wheel'], [0, -4, 'cannon', 200], [-2, -2, 'mortar', 150], [-2, 0, 'cannon', 200], [-2, 2, 'cannon', 200]] },
    x: 2960, y: 730, mind: { t: 'turret', range: 700, slack: 0.5, every: 0.3 }, hits: 40,
  }],
  things: [{ t: 'cog', id: 'over', x: 2430, y: 330 }, { t: 'cog', id: 'through', x: 2770, y: VALLEY - 40 }],
  goal: { t: 'reach', zone: { x: 3670, y: 400, w: 300, h: DEEP - 400 } },
  cogs: [{ t: 'fetch', ids: ['over'] }, { t: 'money', most: 330 }, { t: 'fetch', ids: ['through'] }],
};
