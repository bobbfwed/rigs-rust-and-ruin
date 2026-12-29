// The first foe that moves. It drives to and fro on its plateau and out on a tongue of dirt over an abyss, always the same way at the same
// speed: one can aim ahead of it, or see to it that the tongue breaks off while it is out there. If that goes off too early, its way is only shorter.
// Its Core takes more than one gun can give it in the time there is, even if every second shell finds it: with the first rig one has to look around,
// or go and get more guns, and the money is not enough for the best of them twice.

import { AIR, ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m03',
  title: 'Moving Target',
  hint: 'Aim where it is going. Or see to it that it is going nowhere.',
  map: {
    w: 3100,
    h: 1200,
    pieces: [
      // Low land, a slope of 60 degrees that only good wheels climb, the plateau, and an abyss behind it.
      piece(DIRT, [0, 840, 400, 850, 800, 866, 1150, 850, 1350, 850, 1494, 600, 2060, 600, 2084, 700, 2100, 1200], [0, 1200, 2100, 1200], 6, 90),
      piece(DIRT, [2590, 1200, 2610, 800, 2640, 640, 2760, 560, 3100, 540], [2590, 1200, 3100, 1200], 10, 90),
      shape(ROCK, [1500, 602, 2056, 602, 2070, 660, 1980, 690, 1600, 680, 1530, 650], 0, 0, 10),
      // The tongue: a heavy lump of dirt on a thin neck, and nothing under it. One has to see that it wants to break off.
      piece(DIRT, [2040, 600, 2070, 600, 2098, 604, 2126, 600, 2400, 600, 2430, 608], [2040, 660, 2068, 650, 2084, 626, 2112, 626, 2130, 664, 2230, 676, 2340, 654, 2430, 616], 3),
      // The place where the rig stands is level.
      piece(AIR, [510, 820, 690, 820], [510, 858, 690, 858]), piece(DIRT, [510, 858, 690, 858], [510, 880, 690, 880]),
      boulder(300, 852, 40),
      slab(ANCHOR, 0, 2080, 1180, 20),
      slab(ANCHOR, 2600, 3100, 1180, 20),
    ],
  },
  seed: 203,
  wind: 0,
  light: 4,
  start: { x: 600, y: 790 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar', 'tank'],
  hits: 6,
  secs: 75,
  foes: [
    {
      name: 'Sentry',
      // No plates, so that every shell that finds it counts, and on tracks, which are slow.
      rig: {
        mirror: true,
        beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'steel']],
        parts: [[4, 3, 'track'], [0, -4, 'cannon', 135]],
      },
      x: 1700,
      y: 560,
      mind: { t: 'patrol', x0: 1620, x1: 2370, range: 1500, slack: 7, every: 4 },
      hits: 4,
    },
  ],
  things: [
    { t: 'lamp', id: 'low', x: 1560, y: 440, r: 22, path: { x: 1960, y: 440, secs: 5 } },
    { t: 'lamp', id: 'lift', x: 2030, y: 460, r: 24, path: { x: 2030, y: 320, secs: 5 } },
    { t: 'lamp', id: 'slope', x: 1420, y: 660, r: 22, path: { x: 1420, y: 360, secs: 4 } },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'shoot', ids: ['low', 'lift', 'slope'] },
    { t: 'money', most: 0 },
    { t: 'time', secs: 25 },
  ],
};
