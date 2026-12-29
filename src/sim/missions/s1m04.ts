// First shots, at things that do not shoot back: two doors of dirt in walls of rock, and three lamps. Rock stands, dirt goes. Both doors hang,
// with a slit of light under them: the first by a thin neck at the height of the gun, the second with all its width.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { girder, piece, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A sill that no gun breaks: nobody gets stuck in a hole of his own in a doorway. */
const sill = (x0: number, x1: number): MapPiece[] => [slab(ANCHOR, x0 + 6, x1 - 6, 654, 14), slab(GIRDER, x0, x1, 650, 6)];

export const mission: MissionDef = {
  id: 's1m04',
  title: 'Knock Knock',
  hint: 'A door is weakest where it hangs.',
  map: {
    w: 2300,
    h: 900,
    pieces: [
      piece(DIRT, [0, 650, 2300, 650], [0, 900, 2300, 900], 0, 40),
      // Nobody rolls off the end of the world.
      piece(ROCK, [0, 510, 34, 520, 80, 660], [0, 850, 80, 850], 4),
      // The two walls reach the sky, with ANCHOR inside.
      piece(ROCK, [860, 0, 1000, 0], [890, 505, 1000, 505], 0),
      piece(ROCK, [1480, 0, 1640, 0], [1500, 505, 1610, 505], 0),
      slab(ANCHOR, 925, 975, 0, 480),
      slab(ANCHOR, 1530, 1580, 0, 480),
      // Sills and lintels.
      ...sill(850, 1050),
      ...sill(1450, 1670),
      girder(880, 500, 1010, 500),
      girder(1490, 500, 1620, 500),
      // The first door hangs. (Less than 22 of air below it, and it would count as standing: see PROP_CELLS in terrain.ts.)
      slab(DIRT, 943, 957, 510, 80),
      slab(DIRT, 926, 974, 586, 38),
      // The second is one thick block, hanging as well: whatever is cut off below the cut comes down with it.
      slab(DIRT, 1530, 1578, 510, 114),
      // A beam across the yard, for the lamp in the middle.
      girder(990, 290, 1510, 290),
      slab(ANCHOR, 0, 2300, 880, 20),
    ],
  },
  seed: 44,
  wind: 0,
  light: 2,
  start: { x: 420, y: 600 },
  rig: 'starter',
  money: 250,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'cannon', 'scatter'],
  secs: 75,
  foes: [],
  things: [
    { t: 'lamp', id: 'l1', x: 846, y: 440 },
    { t: 'lamp', id: 'l2', x: 1250, y: 322 },
    { t: 'lamp', id: 'l3', x: 1466, y: 350 },
  ],
  goal: { t: 'reach', zone: { x: 1880, y: 450, w: 220, h: 200 } },
  cogs: [
    { t: 'shoot', ids: ['l1', 'l2', 'l3'] },
    { t: 'money', most: 0 },
    { t: 'time', secs: 18 },
  ],
};
