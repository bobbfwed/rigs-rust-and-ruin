// First shots, at things that do not shoot back: two doors of dirt in walls of rock, and three lamps. Rock stands, dirt goes. The first door
// is one leaf, the second two: knock, and knock again.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { girder, off, piece, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** Paving that no gun breaks, along a line: nobody gets stuck in a hole of his own in a doorway. */
const paved = (line: number[]): MapPiece => piece(ANCHOR, line, off(0, 16, line));

/**
 * A leaf of a door: dirt that hangs free, a crack below the lintel. Whatever hits it anywhere, all of it comes down, and nothing stays behind that
 * could hold a rig. (Ground that hangs on nothing falls at the first hole near it, if there is more than 20 of air below or it is only a crumb: see PROP_CELLS in
 * terrain.ts. The leaf has to be thin: a hole gets narrower toward the back, and the upper half would stay propped on the lower one.)
 */
const leaf = (x0: number, x1: number, y0: number, y1: number): MapPiece => slab(DIRT, x0, x1, y0, y1 - y0);

export const mission: MissionDef = {
  id: 's1m04',
  title: 'Knock Knock',
  hint: 'Rock stands. Dirt gives way.',
  map: {
    w: 2300,
    h: 900,
    pieces: [
      // The road goes down a little before every door, so that a rig passes below whatever a shot at the height of its gun has left hanging there.
      piece(DIRT, [0, 650, 780, 650, 870, 674, 1390, 674, 1480, 698, 2300, 698], [0, 900, 2300, 900], 0, 40),
      // The rock behind the start, and a larder in it with a door of its own.
      piece(ROCK, [0, 380, 120, 390, 200, 430, 236, 500, 240, 655], [0, 850, 240, 850], 4),
      piece(AIR, [96, 540, 240, 540, 350, 640], [96, 674, 260, 674, 350, 650]),
      slab(ANCHOR, 20, 200, 470, 20),
      paved([96, 674, 260, 674, 350, 650]),
      girder(150, 526, 256, 526),
      leaf(209, 219, 542, 648),
      // The two walls reach the sky, with ANCHOR inside.
      piece(ROCK, [860, 0, 1000, 0], [890, 532, 1000, 532], 0),
      piece(ROCK, [1480, 0, 1640, 0], [1500, 556, 1610, 556], 0),
      slab(ANCHOR, 925, 975, 0, 510),
      slab(ANCHOR, 1530, 1580, 0, 530),
      // Paving and lintels.
      paved([350, 650, 780, 650, 870, 674, 1390, 674, 1480, 698, 1690, 698]),
      girder(880, 526, 1010, 526),
      girder(1490, 550, 1620, 550),
      leaf(945, 955, 542, 648),
      leaf(1504, 1514, 566, 672),
      leaf(1602, 1612, 566, 672),
      // A beam across the yard, for the lamp in the middle.
      girder(990, 370, 1510, 370),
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
    { t: 'lamp', id: 'l2', x: 1250, y: 402 },
    { t: 'lamp', id: 'l3', x: 1466, y: 440 },
    { t: 'cog', id: 'cog', x: 140, y: 620 },
  ],
  goal: { t: 'reach', zone: { x: 1880, y: 498, w: 220, h: 200 } },
  cogs: [
    { t: 'shoot', ids: ['l1', 'l2', 'l3'] },
    { t: 'fetch', ids: ['cog'] },
    { t: 'time', secs: 15 },
  ],
};
