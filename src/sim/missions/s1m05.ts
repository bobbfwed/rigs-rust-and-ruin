// The first foe, and it shoots back in earnest: it aims at where somebody is, so whoever keeps moving is missed, and whoever stands still in the open is not.
// It cannot move, and it has chosen a bad seat: a tongue of earth over a chasm. So a shell that falls short does its work as well, and there are
// three ways to end it: hit it, cut off what it sits on, or drive up the slope to it.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's1m05',
  title: 'Sitting Duck',
  hint: 'It never moves. You can. And look at what it sits on.',
  map: {
    w: 2700,
    h: 1100,
    pieces: [
      // Flat land, a hollow to hide in, a hump, and the slope up to the rock.
      piece(DIRT, [0, 800, 480, 800, 610, 852, 730, 852, 880, 800, 1010, 800, 1090, 764, 1130, 764, 1220, 800, 1350, 796, 1420, 780, 1590, 664, 1640, 646, 1700, 640], [0, 1100, 1660, 1100], 4, 70),
      piece(ROCK, [0, 690, 26, 700, 60, 810], [0, 1000, 60, 1000], 4),
      // The seat of the Duck, held at one end only.
      shape(DIRT, [1660, 640, 2010, 640, 2016, 652, 1940, 674, 1860, 676, 1790, 664, 1730, 666, 1700, 690, 1660, 700], 0, 0, 10),
      // The far bank, with the post for the lamps.
      piece(DIRT, [2240, 650, 2420, 640, 2700, 640], [2290, 1100, 2700, 1100], 4, 70),
      slab(GIRDER, 2330, 2346, 420, 250),
      girder(2130, 420, 2360, 420),
      slab(ANCHOR, 0, 1640, 1080, 20),
      slab(ANCHOR, 2300, 2700, 1080, 20),
    ],
  },
  seed: 12,
  wind: 0,
  light: 2,
  start: { x: 300, y: 740 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'cannon', 'scatter'],
  // A few shells of its gun: enough to try things, not enough to stand there.
  hits: 2,
  secs: 60,
  foes: [
    {
      name: 'Duck',
      // It sits on its keel, with a tail, and the gun on its neck. So heavy that nobody just drives into it and shoves it down: that would be a win
      // for holding one key.
      rig: {
        ballast: 4000,
        beams: [
          [-2, 2, -5, 2, 'steel'], [-2, 0, -5, 2, 'steel'], [2, 2, 5, 2, 'steel'], [2, 0, 5, 2, 'steel'],
          [-2, -2, -4, -5, 'steel'], [0, -2, -4, -5, 'steel'],
          [0, -2, 5, -4, 'timber'], [2, -2, 5, -4, 'timber'], [2, 0, 5, -4, 'timber'],
        ],
        parts: [[-4, -5, 'cannon', 170]],
      },
      x: 1900,
      y: 560,
      mind: { t: 'turret', range: 1700, slack: 3, every: 4 },
      hits: 1,
    },
  ],
  things: [
    { t: 'lamp', id: 'post', x: 2145, y: 452 },
    { t: 'lamp', id: 'bank', x: 2275, y: 612 },
    // Right in front of its gun, for whoever drives up there.
    { t: 'cog', id: 'cog', x: 1690, y: 590 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'shoot', ids: ['post', 'bank'] },
    { t: 'time', secs: 15 },
    { t: 'fetch', ids: ['cog'] },
  ],
};
