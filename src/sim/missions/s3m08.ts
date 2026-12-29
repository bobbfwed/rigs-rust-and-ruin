// A foe that flies its round over the player and shoots down. It is seldom where the shell comes down, so it has to be met: where it turns, where it passes
// low, or up there. What keeps it in the air is on its back, and does not like being hit.

import { ANCHOR, DIRT, GIRDER } from '../constants';
import { boulder, girder, piece, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m08',
  title: 'What Goes Up',
  hint: 'Straight up, when it is over you. Or shoot the fuel off its back: then it has to land.',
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
  start: { x: 1100, y: 940 },
  rig: 'starter',
  money: 600,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar', 'cluster', 'flak', 'thruster', 'tank'],
  gears: ['gyro', 'jets'],
  hits: 3,
  secs: 75,
  foes: [
    {
      name: 'Buzzard',
      rig: {
        mirror: true,
        beams: [[2, 0, 5, 0, 'steel'], [2, -2, 5, 0, 'steel'], [2, 2, 5, 0, 'steel'], [2, -2, 3, -5, 'timber'], [0, -2, 3, -5, 'timber'], [2, 2, 5, 3, 'steel'], [5, 0, 5, 3, 'steel']],
        // Four thrusters: one good hit is not to end its flight. And the side guns also bear when it has come down.
        parts: [[5, 0, 'thruster'], [2, 0, 'thruster'], [3, -5, 'tank'], [5, 3, 'cannon', 350], [0, 2, 'scatter', 270]],
      },
      // On the roof, out of reach of a first volley.
      x: 2560, y: 800,
      mind: { t: 'flier', stops: [[2250, 480], [1500, 740], [800, 740], [1200, 470], [1700, 560], [900, 600], [1350, 760], [2200, 500]], range: 950, slack: 6, every: 2.5 },
      hits: 4,
      tireless: true,
    },
  ],
  things: [
    // Practice: they move as evenly as it does, and more slowly.
    { t: 'lamp', id: 'l1', x: 450, y: 450, r: 22, path: { x: 850, y: 450, secs: 7 } },
    { t: 'lamp', id: 'l2', x: 1050, y: 380, r: 22, path: { x: 1450, y: 380, secs: 8 } },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'shoot', ids: ['l1', 'l2'] }, { t: 'money', most: 120 }, { t: 'time', secs: 24 }],
};
