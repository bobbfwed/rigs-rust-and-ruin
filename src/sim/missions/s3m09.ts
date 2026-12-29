// A shaft that fills with water, and no road out of it: this is flown. Light and quick in one go, or heavier from shelf to shelf, with a rest as long as the
// water allows. Two guns look across the gap in the middle, and mines hang where it is widest.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { FoeDef, MissionDef, RigSpec } from './types';

/** On a wide foot, so that it does not go over the edge at the first knock. */
const post = (gun: 'scatter' | 'cannon'): RigSpec => ({ mirror: true, ballast: 80, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'timber']], parts: [[0, -4, gun, 90]] });
const lodger: FoeDef = { name: 'Lodger', rig: post('scatter'), x: 560, y: 960, mind: { t: 'turret', range: 450, slack: 8, every: 2.5 }, hits: 1 };
const upstairs: FoeDef = { name: 'Upstairs', rig: post('cannon'), x: 520, y: 500, mind: { t: 'turret', range: 800, slack: 7, every: 4 }, hits: 1 };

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
      // The fourth reaches into the middle: whoever comes straight up has to go around it, and then the other way around the top one.
      ...right(1250, 1020), ...left(1020, 680), ...right(790, 1020), ...left(560, 925), ...right(330, 940),
      // What people climbed here once.
      slab(GIRDER, 1700, 1712, 1364, 130),
      slab(ANCHOR, 0, 1800, 1680, 20),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 1800, floor: 1900 }, to: { left: 0, right: 1800, floor: 400 }, secs: 84, round: 8 },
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
  hits: 8,
  refuel: 3,
  secs: 85,
  foes: [lodger, upstairs],
  things: [
    { t: 'mine', id: 'm1', x: 480, y: 1105, power: 2 },
    { t: 'mine', id: 'm2', x: 760, y: 880, power: 2 },
    { t: 'mine', id: 'm3', x: 1190, y: 530, power: 2 },
    { t: 'can', id: 'f1', x: 1300, y: 1215, fuel: 200 },
    { t: 'can', id: 'f2', x: 1300, y: 755, fuel: 200 },
    // At the edge of the second shelf, for whoever passes close to the Lodger.
    { t: 'can', id: 'f3', x: 655, y: 985, fuel: 200 },
    { t: 'cog', id: 'c1', x: 360, y: 1200 },
    { t: 'cog', id: 'c2', x: 1540, y: 720 },
  ],
  goal: { t: 'reach', zone: { x: 1220, y: 140, w: 420, h: 190 } },
  cogs: [{ t: 'money', most: 250 }, { t: 'fetch', ids: ['c1', 'c2'] }, { t: 'time', secs: 22 }],
};
