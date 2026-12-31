// The foe sits at the bottom of a well and looks up. What comes in a bow from afar lands on the rim, or is shot down by its flak: the way to it
// is straight down, by whatever means. Down there it shoots faster than anybody can chip at it: who wins has thought of something over his head, or went in just
// after a shot, or both. (The money is for two more guns and a roof of timber. With 20 more there was a third gun
// instead of the roof, and that won every second try, straight in and without a thought.)

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { piece, shape, slab } from '../pieces';
import type { MissionDef } from './types';

export const mission: MissionDef = {
  id: 's3m04',
  title: 'Look Out Below',
  hint: 'What goes up comes back down. Mind your timing, and your head.',
  map: {
    w: 2700,
    h: 1400,
    pieces: [
      piece(DIRT, [0, 660, 160, 672, 300, 692, 1480, 690, 1740, 690, 2100, 696, 2300, 640, 2500, 600, 2700, 590], [0, 1400, 2700, 1400], 4, 90),
      // The well: a neck with stones around its mouth, a chamber below, and a floor that nothing digs through.
      slab(ROCK, 1370, 1840, 690, 500, 2),
      slab(AIR, 1535, 1685, 0, 900),
      shape(AIR, [1535, 830, 1685, 830, 1788, 910, 1788, 1150, 1420, 1150, 1420, 910], 3, 0, 24),
      // (Level with the ground: nothing may hold a wheel there.)
      slab(GIRDER, 1505, 1535, 690, 16),
      slab(GIRDER, 1685, 1715, 690, 16),
      slab(ANCHOR, 1505, 1523, 702, 110), slab(ANCHOR, 1697, 1715, 702, 110),
      slab(ANCHOR, 1390, 1408, 900, 270), slab(ANCHOR, 1800, 1818, 900, 270),
      slab(ANCHOR, 1390, 1818, 1156, 20),
      slab(ANCHOR, 0, 2700, 1380, 20),
    ],
  },
  seed: 34,
  wind: -40,
  light: 6,
  start: { x: 420, y: 640 },
  rig: 'starter',
  money: 220,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'cannon', 'scatter', 'mortar', 'cluster', 'thruster', 'tank'],
  gears: ['jets'],
  // (One of its shells into the open underside, on the way down, costs about half and never more than two thirds: at 5 it left 15%, and with so little a Core
  // refuses to be overcharged, so that the first shell took away the very thing that wins.)
  hits: 7,
  // (Down there it is decided soon. What comes after that is standing still.)
  // (With 34 s a rig with a roof that only chips away at the Mole wins three times in four, with 33 every second time.)
  secs: 33,
  foes: [
    {
      name: 'Mole',
      rig: {
        ballast: 400,
        beams: [
          [2, 2, 5, 3, 'steel'], [2, 0, 5, 3, 'steel'], [2, 0, 5, -2, 'steel'], [2, -2, 5, -2, 'steel'], [5, -2, 5, 3, 'timber'], [2, -2, 0, -4, 'steel'],
          [-2, 2, -5, 3, 'steel'], [-2, 0, -5, 3, 'steel'], [-2, 0, -5, -2, 'steel'], [-2, -2, -5, -2, 'steel'], [-5, -2, -5, 3, 'timber'], [-2, -2, 0, -4, 'steel'],
        ],
        parts: [[-5, -2, 'flak'], [5, -2, 'flak'], [0, -4, 'mortar', 90]],
      },
      x: 1610,
      y: 1100,
      // (As fast as a mortar loads.)
      mind: { t: 'turret', range: 900, slack: 3, every: 4.5 },
      // (So many that the beam of a Core alone does not end it: it takes about two thirds, and more from
      // the side. At 6 two guns and the beam won four times in five, straight in.)
      hits: 7,
    },
  ],
  things: [
    { t: 'lamp', id: 'l1', x: 1555, y: 770, r: 20 },
    // Below the first one: from down there one good shot can take both. (Under the shoulder it cost a second one, and that time nobody has.)
    { t: 'lamp', id: 'l2', x: 1600, y: 860, r: 20 },
    // On the far rim: nobody rolls over it, one has to jump the mouth of the well for it and go in from the other side. (Down in the chamber it came by itself.)
    { t: 'cog', id: 'c1', x: 1790, y: 650 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'shoot', ids: ['l1', 'l2'] }, { t: 'money', most: 160 }, { t: 'fetch', ids: ['c1'] }],
};
