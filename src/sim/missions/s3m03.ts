// A heavy load has to cross a mountain: over it by road, over it by air, or through it. What is carried is the best tool for the job, and
// whoever sees that needs to buy next to nothing. The old tunnel in the mountain is shut at both ends; Customs sits on the pass and looks at everybody.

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
      piece(DIRT, [0, 1000, 600, 1000, 1000, 850, 1450, 850, 1755, 460, 1845, 460, 2150, 850, 3300, 850], [0, 1300, 3300, 1300], 8, 80),
      // The mountain is dirt all through, or its tunnel could not be opened again. Only its feet are of rock.
      shape(DIRT, [1480, 846, 1770, 490, 1830, 490, 2120, 846], 0, 0, 40),
      // The tunnel, with its props and its roof.
      slab(AIR, 1600, 2000, 716, 134),
      slab(GIRDER, 1604, 1996, 706, 12),
      slab(ANCHOR, 1700, 1900, 680, 14),
      slab(ROCK, 1360, 2420, 850, 60),
      slab(ANCHOR, 1400, 2400, 856, 10),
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
  hits: 10,
  secs: 100,
  foes: [
    {
      name: 'Customs',
      rig: {
        mirror: true,
        ballast: 200,
        beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -5, 'steel']],
        parts: [[0, -5, 'scatter', 180]],
      },
      x: 1800,
      y: 400,
      mind: { t: 'turret', range: 520, slack: 8, every: 2.5 },
      hits: 3,
    },
  ],
  things: [
    // Beside the pass on both sides, higher than anything on wheels gets there.
    { t: 'cog', id: 'c1', x: 1570, y: 480 },
    { t: 'cog', id: 'c2', x: 2030, y: 480 },
  ],
  goal: { t: 'reach', zone: { x: 2750, y: 650, w: 280, h: 200 }, bring: { part: 'howitzer', n: 2 } },
  cogs: [{ t: 'time', secs: 30 }, { t: 'fetch', ids: ['c1', 'c2'] }, { t: 'money', most: 0 }],
};
