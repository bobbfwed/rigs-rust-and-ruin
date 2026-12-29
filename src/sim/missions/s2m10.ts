// The end of the section: a duel with a foe that has the better rig, and that comes. It stops 480 units away, so the player decides where it will
// stand. The hill is the only thing on the player's side: cover to shoot over, and under its top a deep hollow with water in it.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m10',
  title: 'Pistols at Dusk',
  brief: 'It comes to you. The hill is hollow.',
  hint: 'It walks toward you. Choose where that ends.',
  map: {
    w: 3200,
    h: 1200,
    pieces: [
      piece(DIRT, [0, 800, 860, 800, 1250, 560, 1900, 560, 2300, 800, 3200, 800], [0, 1200, 3200, 1200], 8),
      // (Trodden flat where the rig stands at the start.)
      slab(DIRT, 440, 560, 798, 30),
      piece(ROCK, [0, 900, 1320, 890, 1360, 760, 1752, 760, 1800, 890, 3200, 900], [0, 1200, 3200, 1200], 8),
      // The hollow. Its roof hangs on the near side only, by a thin neck; the rest is too thick for shells that go astray. At the far end there is a crack, on a slant: who looks down it sees ground, and drives on.
      piece(AIR, [1362, 576, 1402, 576, 1412, 612, 1750, 612], [1362, 880, 1420, 894, 1700, 894, 1750, 880]),
      shape(AIR, [1690, 548, 1701, 548, 1766, 622, 1755, 622], 0, 0, 0),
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
  hits: 8,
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
      x: 2700, y: 740, mind: { t: 'chaser', range: 3000, slack: 6, every: 2.6, near: 480 }, hits: 8,
    },
  ],
  things: [
    { t: 'cog', id: 'cog', x: 1600, y: 530 },
    { t: 'lamp', id: 'lamp', x: 2330, y: 640 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'shoot', ids: ['lamp'] },
    { t: 'fetch', ids: ['cog'] },
    { t: 'time', secs: 30 },
  ],
};
