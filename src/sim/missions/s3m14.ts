// The nearest a mission comes to a match: two against two, all four with a mind of a player of the match, and a storm that closes from both sides until they
// all stand in one valley. Alone the friend loses. The friend begins in front, on the side of the foes: behind the player it got stuck against the rig, and the
// storm took it. What decides is where the player stands, whom both of them shoot at, and when.

import { ANCHOR, DIRT, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef, RigSpec } from './types';

/** The rig of a foe: the frame of every match in steel, plate at the sides, and a gun on its shoulder. */
const foe = (gun: 'cannon' | 'mortar'): RigSpec => ({
  mirror: true,
  beams: [
    [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, 0, 4, -1, 'steel'], [2, -2, 4, -1, 'steel'], [2, -2, 2, -4, 'steel'], [0, -2, 2, -4, 'steel'],
    [4, -1, 4, 3, 'plate'], [2, -4, 4, -1, 'plate'], [2, -4, 0, -4, 'plate'],
  ],
  parts: [[4, 3, 'wheel'], [2, -4, gun, 180]],
});

export const mission: MissionDef = {
  id: 's3m14',
  title: 'Wingman',
  brief: 'Two against two. The storm closes from both sides.',
  hint: 'Two guns on one foe end it twice as fast. Keep close to your friend, and let the storm bring them to you.',
  map: {
    w: 3600,
    h: 1200,
    pieces: [
      piece(DIRT, [0, 800, 800, 800, 1100, 700, 1500, 700, 1800, 780, 2100, 700, 2500, 700, 2800, 800, 3600, 800], [0, 1200, 3600, 1200], 4, 80),
      shape(ROCK, [-40, 610, 40, 640, 60, 730, 90, 830, -40, 830], 8, 0, 20),
      shape(ROCK, [3640, 620, 3560, 636, 3540, 720, 3510, 830, 3640, 830], 8, 0, 20),
      slab(ANCHOR, 0, 3600, 1180, 20),
      // (Under the crest where the foes come over: in the craters of the first shells one of them got stuck, and the storm beat it instead of the two friends.)
      slab(ANCHOR, 2110, 2490, 714, 24),
    ],
    ruin: { kind: 'storm', from: { left: -400, right: 4000, floor: 1200 }, to: { left: 1500, right: 2100, floor: 1200 }, wait: 12, secs: 48 },
  },
  seed: 314,
  wind: 15,
  light: 6,
  start: { x: 1080, y: 650 },
  rig: 'starter',
  money: 600,
  mats: ['timber', 'steel', 'stone', 'plate', 'reactive'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'cluster', 'emp', 'flak', 'dome', 'thruster', 'tank'],
  gears: ['jets'],
  tunes: true,
  hits: 12,
  secs: 90,
  foes: [
    { name: 'Ally', friend: true, rig: foe('cannon'), x: 1300, y: 640, mind: { t: 'bot', level: 'hard' }, hits: 12 },
    { name: 'Hook', rig: foe('cannon'), x: 2300, y: 640, mind: { t: 'bot', level: 'easy' }, hits: 3 },
    { name: 'Cross', rig: foe('mortar'), x: 3200, y: 740, mind: { t: 'bot', level: 'easy' }, hits: 3 },
  ],
  things: [
    { t: 'lamp', id: 'lamp', x: 1800, y: 560, r: 26 },
    { t: 'cog', id: 'west', x: 220, y: 760 },
    { t: 'cog', id: 'middle', x: 1740, y: 735 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'shoot', ids: ['lamp'] }, { t: 'money', most: 160 }, { t: 'fetch', ids: ['west', 'middle'] }],
};
