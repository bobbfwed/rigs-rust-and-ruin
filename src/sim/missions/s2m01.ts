// The road was cut off close behind the last hill, and there is no room there for a run-up: whoever leaps from the start is over the edge before the hop is charged, drops, and
// bumps against the stone that hangs in the gap. The run-up is behind the player, up the hill: with two hundred units of it any rig goes over the stone and well past the far
// edge. (A light rig rolls down at the speed of its wheels, a heavy one slides faster, so only the wheels' own speed is needed.) Falling hurts nobody: a rig without plates and
// gun, or on better wheels, climbs out on the far side in a while.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, crumb, girder, piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's2m01',
  title: 'Leap of Faith',
  hint: 'There is no room for a run-up where you stand. There is some behind you, up the hill.',
  map: {
    w: 3400,
    h: 1450,
    pieces: [
      // Hill, brink, chasm, low road. The far wall is 60 degrees steep, its last stretch 40: whoever touches that drives up.
      piece(DIRT, [0, -40, 50, -20, 84, 60, 130, 86, 200, 90, 645, 90, 695, 102, 745, 128, 1000, 408, 1051, 438, 1140, 440, 1156, 600, 1150, 1160, 1267, 1156, 1301, 1130, 1455, 863, 1565, 766, 1605, 758, 2300, 756, 2700, 720, 3400, 720], [0, 1450, 3400, 1450], 6, 110),
      // The brink is rock, so that it is the same after every try.
      shape(ROCK, [1020, 436, 1160, 440, 1170, 470, 1130, 520, 1000, 500], 0, 0, 14),
      // What is left of the bridge: its first yards, and a piece that lies behind the flag.
      girder(1040, 430, 1180, 440, 0, 12),
      shape(GIRDER, [2780, 706, 2796, 700, 2960, 672, 2964, 684, 2800, 724, 2780, 724], 0, 0, 4),
      // It stops leaps that began too late, and leaves room below those that did not.
      ...crumb(1285, 485, 24),
      boulder(2960, 716, 40),
      slab(ANCHOR, 0, 3400, 1430, 20),
      slab(ANCHOR, 200, 500, 260, 20),
    ],
  },
  seed: 201,
  wind: 0,
  light: 3,
  start: { x: 1130, y: 390 },
  rig: 'starter',
  money: 300,
  mats: ['timber', 'steel'],
  parts: ['wheel', 'bigwheel', 'track', 'tank'],
  tunes: true,
  secs: 60,
  foes: [],
  things: [
    { t: 'cog', id: 'high', x: 1400, y: 380 },
    { t: 'cog', id: 'deep', x: 1215, y: 1119 },
  ],
  goal: { t: 'reach', zone: { x: 2420, y: 540, w: 260, h: 220 } },
  cogs: [
    { t: 'money', most: 0 },
    { t: 'time', secs: 14 },
    // One hangs over the chasm, the other lies at the bottom of it: whoever wants both has to climb.
    { t: 'fetch', ids: ['high', 'deep'] },
  ],
};
