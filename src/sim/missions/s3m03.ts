// A heavy load has to cross a mountain: over it by road, over it by air, or through it. What is carried is the best tool for the job, and
// whoever sees that needs to buy next to nothing. The old tunnel in the mountain has fallen in where it begins; Customs sits on the pass and looks at everybody.

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m03',
  title: 'Special Delivery',
  brief: 'Both howitzers have to arrive.',
  hint: 'You are carrying two answers.',
  map: {
    w: 3300,
    h: 1300,
    pieces: [
      piece(DIRT, [0, 1000, 600, 1000, 1000, 850, 1450, 850, 1755, 460, 1845, 460, 2070, 740, 3300, 740], [0, 1300, 3300, 1300], 8, 80),
      // The mountain is dirt all through, or its tunnel could not be opened again. Only its feet are of rock.
      shape(DIRT, [1480, 846, 1770, 490, 1830, 490, 2040, 736, 2040, 846], 0, 0, 40),
      // The road below it, on both sides: hard enough that no hole keeps anybody.
      piece(ROCK, [1360, 850, 1700, 850, 1850, 740, 2340, 740], [1360, 910, 2340, 910], 2),
      piece(ANCHOR, [1400, 857, 1703, 857, 1853, 747, 2320, 747], [1400, 868, 1707, 868, 1857, 758, 2320, 758]),
      // The old tunnel: shut on the left, up a ramp in the middle, and out on the right. With its roof.
      shape(AIR, [1555, 850, 1555, 716, 1690, 716, 1840, 606, 2100, 606, 2100, 740, 1850, 740, 1700, 850], 0, 0, 6),
      piece(GIRDER, [1590, 706, 1688, 706, 1838, 596, 1960, 596], [1590, 718, 1692, 718, 1842, 608, 1960, 608]),
      // (What holds the mountain up is the roof of the tunnel, and no shell brings that down.)
      piece(ANCHOR, [1600, 709, 1689, 709, 1839, 599, 1950, 599], [1600, 715, 1691, 715, 1841, 605, 1950, 605]),
      shape(ANCHOR, [1700, 690, 1790, 540, 1810, 540, 1840, 592], 0, 0, 10),
      slab(ANCHOR, 0, 3300, 1280, 20),
    ],
  },
  seed: 33,
  wind: 0,
  light: 5,
  start: { x: 260, y: 940 },
  rig: {
    mirror: true,
    beams: [
      [2, 2, 5, 3, 'steel'], [2, 0, 5, 3, 'steel'],
      [2, -2, 5, -3, 'steel'], [2, 0, 5, -3, 'steel'], [5, -3, 5, 3, 'steel'], [2, -2, 0, -4, 'steel'], [0, -4, 5, -3, 'steel'],
    ],
    parts: [[5, 3, 'wheel'], [5, -3, 'howitzer', 38]],
  },
  keep: true,
  money: 600,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'thruster', 'tank'],
  gears: ['jets'],
  tunes: true,
  hits: 9,
  refuel: 3,
  secs: 100,
  foes: [
    {
      name: 'Customs',
      rig: {
        mirror: true,
        ballast: 300,
        beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 4, 0, 'plate'], [4, 0, 4, 3, 'plate'], [2, 0, 4, 0, 'steel'], [2, -2, 0, -5, 'plate']],
        parts: [[0, -5, 'mortar', 118]],
      },
      x: 1800,
      y: 400,
      mind: { t: 'turret', range: 1300, slack: 4, every: 4.5 },
      hits: 7,
    },
  ],
  things: [
    // Beside the pass on both sides, higher than anything on wheels gets there.
    { t: 'cog', id: 'c1', x: 1570, y: 480 },
    { t: 'cog', id: 'c2', x: 2030, y: 480 },
    // What is heavy flies thirstily.
    { t: 'can', id: 'can1', x: 1390, y: 815, fuel: 120 },
    { t: 'can', id: 'can2', x: 2230, y: 705, fuel: 120 },
  ],
  goal: { t: 'reach', zone: { x: 2750, y: 540, w: 280, h: 200 }, bring: { part: 'howitzer', n: 2 } },
  cogs: [{ t: 'time', secs: 30 }, { t: 'fetch', ids: ['c1', 'c2'] }, { t: 'money', most: 0 }],
};
