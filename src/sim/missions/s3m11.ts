// A foe that never looks at the player: it is on its way to somebody who cannot move, and it carries more plate than there is time to shoot through. The road
// it takes is what can be shot: a bridge that hangs on one neck, and two mines under stones in the air. It sets out at once, so the first seconds have to be planned.

import { ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { boulder, isle, piece, shape, slab } from '../pieces';
import type { MapPiece } from '../terrain';
import type { MissionDef } from './types';

/** A stone in the air over the road with a hook below it, on which a mine hangs: whoever drives there passes under it. */
const hook = (x: number): MapPiece[] => [...isle(ROCK, [x - 110, 596, x + 90, 590], 46, 0.5, 4), slab(GIRDER, x - 4, x + 4, 616, 30)];

export const mission: MissionDef = {
  id: 's3m11',
  title: 'Road Closed',
  brief: 'Freight is coming for the Depot. Stop it.',
  hint: 'It has eyes for the Depot only, and one road to it: over a bridge, and under two mines.',
  map: {
    w: 4400,
    h: 1400,
    pieces: [
      // The yard, with a wall at its end.
      piece(DIRT, [0, 800, 1316, 800], [0, 1400, 1290, 1400], 0, 60), slab(ANCHOR, 100, 1200, 980, 40),
      shape(ROCK, [-40, 560, 60, 590, 96, 700, 130, 820, -40, 820], 6, 0, 20),
      // The road on the far side, in low waves.
      piece(DIRT, [1700, 800, 2050, 800, 2250, 786, 2700, 800, 2850, 786, 3250, 800, 3600, 790, 4000, 800, 4400, 800], [1716, 1400, 4400, 1400], 0, 60), slab(ANCHOR, 1780, 4300, 980, 40),
      boulder(4350, 800, 34),
      // The bridge: dirt, and thin. It hangs on the near bank by a neck and only lies on the far one, so cut anywhere it drops all that is beyond the cut.
      piece(DIRT, [1300, 800, 1690, 800], [1300, 826, 1500, 830, 1690, 826]),
      slab(ROCK, 1640, 1740, 836, 40),
      // The piers of a better bridge.
      slab(GIRDER, 1424, 1436, 930, 470), slab(GIRDER, 1564, 1576, 960, 440),
      ...hook(2400), ...hook(3000),
      slab(ANCHOR, 0, 4400, 1384, 16),
    ],
    ruin: { kind: 'flood', from: { left: 0, right: 4400, floor: 1200 }, to: { left: 0, right: 4400, floor: 1200 }, round: 33 },
  },
  seed: 311,
  wind: 0,
  light: 5,
  start: { x: 900, y: 740 },
  rig: 'starter',
  money: 500,
  mats: ['timber', 'steel', 'plate'],
  parts: ['wheel', 'bigwheel', 'track', 'cannon', 'scatter', 'mortar', 'drill', 'cluster', 'thruster', 'tank'],
  tunes: true,
  secs: 55,
  foes: [
    { name: 'Depot', friend: true, ward: true, rig: { mirror: true, ballast: 300, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -5, 'timber']], parts: [[4, 3, 'wheel']] }, x: 450, y: 740, mind: { t: 'idle' }, hits: 2 },
    {
      name: 'Freight',
      rig: {
        mirror: true, ballast: 600, engine: 1,
        beams: [
          [2, 2, 5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [2, 0, 5, -1, 'steel'], [2, -2, 5, -1, 'steel'], [2, -2, 2, -4, 'steel'], [0, -2, 2, -4, 'steel'], [0, -2, 0, -5, 'steel'],
          [2, 2, 5, 1, 'steel'], [2, 0, 5, 1, 'steel'], [5, 1, 5, 4, 'plate'], [5, -1, 5, 1, 'plate'], [2, -4, 5, -1, 'plate'], [0, -5, 2, -4, 'plate'],
        ],
        parts: [[5, 4, 'track'], [2, -4, 'cannon', 180]],
      },
      x: 4100, y: 740, mind: { t: 'chaser', range: 9000, shoots: 1300, near: 300, slack: 3, every: 2.5 }, aims: 'ward', hits: 14,
    },
  ],
  things: [
    // (The glass hangs so close below each mine that a cannon shell which sets the mine off breaks it as well: that is a task for pellets.)
    { t: 'mine', id: 'g1', x: 2400, y: 656, power: 10 }, { t: 'mine', id: 'g2', x: 3000, y: 656, power: 10 },
    { t: 'cog', id: 'meet', x: 2100, y: 760 },
    { t: 'lamp', id: 'lantern', x: 1350, y: 742, r: 18 }, { t: 'lamp', id: 'light1', x: 2400, y: 696, r: 18 }, { t: 'lamp', id: 'light2', x: 3000, y: 696, r: 18 },
  ],
  goal: { t: 'destroy' },
  cogs: [{ t: 'fetch', ids: ['meet'] }, { t: 'time', secs: 28 }, { t: 'spare', ids: ['lantern', 'light1', 'light2'] }],
};
