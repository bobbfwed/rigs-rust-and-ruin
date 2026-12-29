// The end of the section: a duel with a foe that has the better rig, and that comes. It stops 480 units away, so the player decides where it will
// stand. In an open fight its two guns win nearly always, also against three. The hill is the only thing on the player's side: cover to shoot over, and
// under its top a deep hollow with water in it. The roof of it hangs by two necks, so one shell for luck does nothing, and it does not drive over a
// hole it sees: there is an order to it, and little time, as its shells find whoever stands still.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m10',
  title: 'Pistols at Dusk',
  brief: 'It comes to you.',
  hint: 'The roof hangs by two necks. It will not cross a hole, but it may stop beside one.',
  map: {
    w: 3200,
    h: 1200,
    pieces: [
      piece(DIRT, [0, 800, 860, 800, 1250, 560, 1900, 560, 2300, 800, 3200, 800], [0, 1200, 3200, 1200], 8),
      // (Trodden flat where the rig stands at the start.)
      slab(DIRT, 440, 560, 798, 30),
      piece(ROCK, [0, 900, 1320, 890, 1360, 760, 1752, 760, 1800, 890, 3200, 900], [0, 1200, 3200, 1200], 8),
      // The hollow. Its roof hangs by a neck at each end, two or three cannon shells thick; in the middle it is too thick for shells that go astray.
      piece(AIR, [1362, 594, 1402, 594, 1416, 644, 1696, 644, 1710, 594, 1750, 594], [1362, 880, 1420, 894, 1700, 894, 1750, 880]),
      // The ends of the ground: nobody gets out of this.
      shape(ROCK, [0, 610, 70, 640, 110, 730, 170, 830, 0, 830], 8, 0, 20),
      shape(ROCK, [3200, 620, 3120, 636, 3096, 720, 3030, 830, 3200, 830], 8, 0, 20),
      slab(ANCHOR, 0, 3200, 1180, 20),
    ],
    // Water at the bottom of the hollow, which no shell can clear away. It lies deeper than the land outside.
    ruin: { kind: 'flood', from: { left: 0, right: 3200, floor: 830 }, to: { left: 0, right: 3200, floor: 830 }, round: 33 },
  },
  seed: 30,
  wind: 20,
  light: 5,
  start: { x: 500, y: 740 },
  rig: 'starter',
  money: 400,
  mats: ['timber', 'steel', 'stone', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'thruster', 'tank'],
  gears: ['jets'],
  tunes: true,
  hits: 4,
  secs: 115,
  foes: [
    {
      name: 'Second',
      rig: {
        mirror: true,
        beams: [
          [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, 0, 4, -1, 'steel'], [2, -2, 4, -1, 'steel'], [2, -2, 2, -4, 'steel'], [0, -2, 2, -4, 'steel'],
          [4, -1, 4, 3, 'plate'], [2, -4, 4, -1, 'plate'], [2, -4, 0, -4, 'plate'],
        ],
        parts: [[4, 3, 'wheel'], [2, -4, 'cannon', 180]],
      },
      x: 2700, y: 740, mind: { t: 'chaser', range: 3000, slack: 6, every: 2.1, near: 480 }, hits: 8,
    },
  ],
  things: [
    // On the brow, where one stands in plain view; and behind its back.
    { t: 'cog', id: 'cog', x: 1250, y: 515 },
    { t: 'lamp', id: 'lamp', x: 2080, y: 500, r: 20 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'shoot', ids: ['lamp'] },
    { t: 'fetch', ids: ['cog'] },
    { t: 'time', secs: 30 },
  ],
};
