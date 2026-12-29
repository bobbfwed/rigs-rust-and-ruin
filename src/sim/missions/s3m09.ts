// A shaft that fills with water, and no road out of it: this is flown. Light and quick in one go, or from shelf to shelf, with a rest as long as the water
// allows. What makes it hard is to be worked out, not the hands: there is room for a wide bow around every shelf, whoever drops mostly lands on the next one, not
// at the bottom, nobody is shot at where one rests on the first shelf, and the mines hang where only a detour leads.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { FoeDef, MissionDef, RigSpec } from './types';

/** On a wide foot, so that it does not go over the edge at the first knock. */
const post = (gun: 'scatter' | 'cannon'): RigSpec => ({ mirror: true, ballast: 80, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'timber']], parts: [[0, -4, gun, 90]] });
// Right at the end of the second shelf, which looks like the place for the next rest.
const lodger: FoeDef = { name: 'Lodger', rig: post('scatter'), x: 660, y: 720, mind: { t: 'turret', range: 460, slack: 5, every: 2 }, hits: 1 };
const upstairs: FoeDef = { name: 'Upstairs', rig: post('cannon'), x: 1640, y: 360, mind: { t: 'turret', range: 700, slack: 7, every: 4 }, hits: 1 };

/** A shelf that grows out of the wall and thins toward the gap. */
const left = (y: number, x1: number): MapPiece[] => [shape(ROCK, [-60, y, x1, y, x1 + 6, y + 14, x1 - 160, y + 46, 120, y + 74, -60, y + 110], 5, 0, 16), slab(ANCHOR, 40, x1 - 120, y + 20, 12)];
const right = (y: number, x0: number): MapPiece[] => [shape(ROCK, [x0, y, 1860, y, 1860, y + 110, 1680, y + 74, x0 + 160, y + 46, x0 - 6, y + 14], 5, 0, 16), slab(ANCHOR, x0 + 120, 1760, y + 20, 12)];

export const mission: MissionDef = {
  id: 's3m09',
  title: "Don't Look Down",
  hint: 'Light and quick, or shelf by shelf. The water does not mind which.',
  map: {
    w: 1800,
    h: 1700,
    pieces: [
      piece(DIRT, [0, 1490, 300, 1500, 1300, 1500, 1800, 1480], [0, 1700, 1800, 1700], 5, 40),
      // Three, by turns from either side, and each reaches a little over the next: whoever drops mostly falls onto it, and not into the water.
      ...right(1140, 800), ...left(780, 960), ...right(420, 800),
      // The walls of the shaft, so that nobody drifts out of the world.
      slab(ROCK, -60, 26, 0, 1700), slab(ROCK, 1774, 1860, 0, 1700), slab(ANCHOR, 0, 12, 0, 1700), slab(ANCHOR, 1788, 1800, 0, 1700),
      // What people climbed here once.
      slab(GIRDER, 1700, 1712, 1364, 130),
      slab(ANCHOR, 0, 1800, 1680, 20),
    ],
    // It stands just below the floor at first, for all to see, and waits a moment.
    ruin: { kind: 'flood', from: { left: 0, right: 1800, floor: 1600 }, to: { left: 0, right: 1800, floor: 400 }, wait: 18, secs: 88, round: 8 },
  },
  seed: 39,
  wind: 0,
  light: 6,
  start: { x: 500, y: 1440 },
  rig: 'starter',
  money: 500,
  mats: ['timber', 'steel', 'plate'],
  parts: ['thruster', 'tank', 'wheel', 'cannon', 'scatter'],
  gears: ['gyro', 'jets'],
  hits: 7,
  refuel: 3,
  secs: 106,
  foes: [lodger, upstairs],
  things: [
    { t: 'mine', id: 'm1', x: 470, y: 930, power: 2 },
    { t: 'mine', id: 'm2', x: 1680, y: 620, power: 2 },
    { t: 'mine', id: 'm3', x: 250, y: 520, power: 2 },
    { t: 'can', id: 'f1', x: 1200, y: 1105, fuel: 200 },
    { t: 'can', id: 'f2', x: 300, y: 745, fuel: 200 },
    { t: 'cog', id: 'c1', x: 260, y: 960 },
    { t: 'cog', id: 'c2', x: 1580, y: 1080 },
  ],
  goal: { t: 'reach', zone: { x: 1080, y: 220, w: 460, h: 200 } },
  cogs: [{ t: 'money', most: 100 }, { t: 'fetch', ids: ['c1', 'c2'] }, { t: 'time', secs: 24 }],
};
