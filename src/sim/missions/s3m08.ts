// A foe that flies its round over the player and shoots down. It is seldom where the shell comes down, so it has to be met: where it turns, where it passes
// low, or up there. What keeps it in the air is on its back, and does not like being hit.

import { ANCHOR, DIRT, GIRDER } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m08',
  title: 'What Goes Up',
  hint: 'It carries its fuel on its back.',
  map: {
    w: 3000,
    h: 1300,
    pieces: [
      // A bluff on the left, with a ramp up to it: from there one looks down on the low end of the round. Then a hill below the middle of it.
      piece(DIRT, [0, 600, 200, 610, 520, 610, 960, 990, 1250, 1000, 1500, 950, 1760, 1000, 2300, 1000, 2700, 970, 3000, 950], [0, 1300, 3000, 1300], 6, 80),
      // The shed of whoever flew here before: posts and a roof that holds.
      slab(GIRDER, 2430, 2442, 860, 160), girder(2400, 850, 2720, 850), slab(ANCHOR, 2420, 2700, 854, 8), slab(GIRDER, 2690, 2702, 860, 160),
      boulder(60, 606, 30),
      slab(ANCHOR, 100, 500, 800, 24),
      slab(ANCHOR, 0, 3000, 1280, 20),
    ],
  },
  seed: 38,
  wind: 0,
  light: 5,
  start: { x: 1150, y: 940 },
  rig: 'starter',
  money: 600,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar', 'cluster', 'flak', 'thruster', 'tank'],
  gears: ['gyro', 'jets'],
  hits: 2,
  secs: 75,
  foes: [
    {
      name: 'Buzzard',
      rig: {
        mirror: true,
        beams: [[2, 0, 5, 0, 'steel'], [2, -2, 5, 0, 'steel'], [2, 2, 5, 0, 'timber'], [-2, -2, 0, -4, 'timber']],
        parts: [[5, 0, 'thruster'], [2, -2, 'tank'], [0, -4, 'tank'], [2, 2, 'scatter', 300], [0, 2, 'cannon', 270]],
      },
      x: 2150, y: 940,
      mind: { t: 'flier', stops: [[2100, 600], [1500, 740], [800, 740], [1200, 480]], range: 900, slack: 5, every: 2 },
      hits: 3,
      tireless: true,
    },
  ],
  things: [
    // Practice: they move as evenly as it does, and more slowly.
    { t: 'lamp', id: 'l1', x: 420, y: 330, r: 20, path: { x: 820, y: 330, secs: 6 } },
    { t: 'lamp', id: 'l2', x: 1850, y: 700, r: 20, path: { x: 2350, y: 540, secs: 8 } },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'shoot', ids: ['l1', 'l2'] }, { t: 'money', most: 120 }, { t: 'time', secs: 20 }],
};
