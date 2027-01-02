// Three foes that go wherever the player goes, and that a gun alone is slow to bring down. So the player is the bait: the map holds three traps, and each takes what is in it at the
// moment of the shot. Mines hang over the road and once more in the tunnel, and the bridge hangs by one thin neck. They come too far apart for one trap to take them all, and a
// trap sprung for one of them is gone for the others. Two are enough if each is sprung late; nobody who is still whole when the last mines have gone off is left in the tunnel to block it.
// The third comes well behind the other two. (With all three in one pack a single mine took them all at once, and every cog with them.)

import { ANCHOR, DIRT, ROCK } from '../constants';
import { boulder, piece, shape, slab } from '../pieces';
import type { FoeDef, MissionDef, RigSpec } from './types';

/** Heavy, under a lid of plate, with a scattergun for whoever lets it come near. */
const HOUND: RigSpec = {
  mirror: true,
  ballast: 30,
  tread: 2,
  beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, 0, 4, -1, 'steel'], [2, -2, 4, -1, 'plate'], [4, -1, 4, 3, 'plate'], [2, -2, 0, -4, 'plate']],
  parts: [[4, 3, 'wheel'], [0, -4, 'scatter', 180]],
};
// (One hit, under all that plate: whoever a trap has crippled, or has left behind, falls to a few shells and not to a hundred seconds of them.)
const hound = (x: number): FoeDef => ({ name: 'Hound', rig: HOUND, x, y: 740, mind: { t: 'chaser', range: 4000, shoots: 300, near: 120, slack: 4, every: 1.6 }, hits: 1 });
const mine = (id: string, x: number, power: number) => ({ t: 'mine', id, x, y: 680, power }) as const;

export const mission: MissionDef = {
  id: 's2m13',
  title: 'Come and Get Me',
  brief: 'They come for you. You choose where they catch up.',
  hint: 'They follow you anywhere: under the mines, into the tunnel, onto the bridge. Mines hit hardest.',
  map: {
    w: 4700,
    h: 1300,
    pieces: [
      // The far bank in the west ends at a cliff.
      piece(DIRT, [200, 812, 230, 800, 1000, 800], [230, 1300, 1000, 1300], 6, 60),
      piece(ROCK, [226, 880, 980, 880], [250, 1300, 980, 1300], 8, 0),
      piece(DIRT, [1400, 800, 4700, 800], [1400, 1300, 4700, 1300], 6, 60),
      piece(ROCK, [1420, 880, 4700, 880], [1420, 1300, 4700, 1300], 8, 0),
      // The bridge: dirt, and thin. It hangs on the west bank alone, by a neck one shell thick, and only lies beside the other one.
      piece(DIRT, [980, 800, 1397, 800], [980, 814, 1060, 814, 1080, 828, 1397, 826], 0),
      slab(ROCK, 1376, 1440, 842, 50),
      // What is left of a hill, and the road goes through under it.
      shape(ROCK, [1800, 640, 1790, 560, 1820, 450, 1890, 370, 1970, 330, 2060, 340, 2140, 400, 2200, 480, 2214, 580, 2200, 640], 8, 24, 20),
      slab(ANCHOR, 1860, 2140, 520, 16),
      // (Close below the road, so that no blast digs a hole there in which they would stay.)
      slab(ANCHOR, 1440, 4700, 812, 14),
      boulder(4674, 800, 44), boulder(270, 802, 20),
      slab(ANCHOR, 200, 4700, 1280, 20),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 4700, floor: 1150 }, to: { left: 0, right: 4700, floor: 1150 }, round: 33 },
  },
  seed: 213,
  wind: 0,
  light: 4,
  start: { x: 1700, y: 740 },
  rig: 'starter',
  money: 250,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar', 'tank'],
  tunes: true,
  hits: 6,
  secs: 115,
  foes: [hound(3460), hound(3710), hound(4400)],
  things: [
    mine('m1', 2500, 7), mine('m2', 2560, 7), mine('m3', 2620, 7),
    mine('n1', 1950, 10), mine('n2', 2000, 10), mine('n3', 2050, 10),
    { t: 'cog', id: 'bait', x: 2560, y: 760 },
  ],
  goal: { t: 'destroy' },
  cogs: [
    { t: 'fetch', ids: ['bait'] },
    { t: 'money', most: 0 },
    { t: 'time', secs: 12 },
  ],
};
