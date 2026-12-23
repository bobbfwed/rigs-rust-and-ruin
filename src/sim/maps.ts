// The maps, as data. A map is a list of pieces (see MapPiece in terrain.ts): each piece is the
// ground between a top line and a bottom line. Later pieces paint over earlier ones, and a piece of
// AIR cuts a cave. Floating slabs need a bit of ANCHOR inside, or the first hole brings them down.
//
// These three are test maps for the physics; the real maps come with the rules.

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from './constants';
import type { MapDef, MapPiece } from './terrain';

function piece(mat: number, top: number[], bottom: number[], rough = 0, skin = 0): MapPiece {
  return { mat, top, bottom, rough, skin };
}

/** A level slab from x0 to x1 with its top at y. */
function slab(mat: number, x0: number, x1: number, y: number, thick: number, rough = 0): MapPiece {
  return piece(mat, [x0, y, x1, y], [x0, y + thick, x1, y + thick], rough);
}

/** A floating island: flat on top, belly below, thin at both ends. */
function island(mat: number, x0: number, x1: number, y: number, thick: number, rough: number): MapPiece[] {
  const mid = (x0 + x1) / 2;
  return [
    piece(mat, [x0, y + 8, x0 + 30, y, x1 - 30, y, x1, y + 8], [x0, y + 16, x0 + 90, y + thick * 0.8, mid, y + thick, x1 - 90, y + thick * 0.8, x1, y + 16], rough),
    slab(ANCHOR, mid - 40, mid + 40, y + thick * 0.35, 16),
  ];
}

/** Flat ground, a 35 degree ramp, small steps and a gentle slope: for measuring how rigs drive. */
const proving: MapDef = {
  id: 'proving',
  name: 'Proving ground',
  w: 2400,
  h: 900,
  ruin: 'none',
  pieces: [
    piece(
      DIRT,
      [0, 700, 700, 700, 900, 560, 1200, 560, 1202, 564, 1260, 564, 1262, 568, 1320, 568, 1322, 572, 1500, 572, 1850, 700, 2400, 700],
      [0, 900, 2400, 900],
      0,
      90,
    ),
    slab(ANCHOR, 0, 2400, 880, 20),
  ],
  starts: [150, 600, 420, 600, 1000, 460, 1400, 470, 1950, 600, 2250, 600, 620, 600, 2100, 600],
};

/** Several levels: cliffs with ledges on both sides, a hill, three floating islands, bridges, caves. */
const terraces: MapDef = {
  id: 'terraces',
  name: 'Terraces',
  w: 4800,
  h: 1600,
  ruin: 'storm',
  pieces: [
    // The valley floor.
    piece(DIRT, [0, 1400, 1100, 1400, 1500, 1360, 2000, 1330, 2400, 1180, 2800, 1180, 3100, 1340, 3700, 1380, 4800, 1400], [0, 1600, 4800, 1600], 16, 70),
    // The left cliff, with a rock ledge reaching out over the valley.
    piece(DIRT, [0, 900, 900, 900, 1010, 960, 1090, 1400], [0, 1420, 1090, 1420], 10, 60),
    piece(ROCK, [860, 900, 1260, 912], [860, 968, 1000, 960, 1260, 936], 4),
    // The right cliff, a little lower, with a second ledge half way up.
    piece(DIRT, [3690, 1400, 3780, 1010, 3900, 960, 4800, 960], [3690, 1420, 4800, 1420], 10, 60),
    piece(ROCK, [3420, 1160, 3760, 1150], [3420, 1182, 3600, 1200, 3760, 1210], 4),
    // Three islands in the air and the riveted bridges between them.
    ...island(DIRT, 1500, 2120, 760, 110, 8),
    ...island(DIRT, 2700, 3320, 720, 120, 8),
    ...island(ROCK, 2160, 2660, 430, 80, 6),
    piece(GIRDER, [1240, 914, 1520, 768], [1240, 924, 1520, 778]),
    piece(GIRDER, [2090, 764, 2730, 726], [2090, 774, 2730, 736]),
    piece(GIRDER, [3300, 728, 3800, 1000], [3300, 738, 3800, 1010]),
    // Caves: one under the left cliff that opens to the valley, one through the hill.
    piece(AIR, [320, 1160, 420, 1100, 760, 1090, 1100, 1150], [320, 1160, 440, 1232, 760, 1240, 1100, 1236]),
    piece(AIR, [1990, 1270, 2300, 1258, 2550, 1262], [1990, 1326, 2550, 1326]),
    piece(AIR, [2650, 1262, 2900, 1258, 3100, 1270], [2650, 1326, 3100, 1326]),
    // What holds the map together when everything else is gone.
    slab(ANCHOR, 0, 4800, 1580, 20),
    slab(ANCHOR, 60, 300, 1000, 20),
    slab(ANCHOR, 4500, 4740, 1060, 20),
    slab(ANCHOR, 2500, 2700, 1340, 14),
    slab(ANCHOR, 2580, 2620, 1230, 90),
  ],
  starts: [200, 800, 4500, 860, 1700, 660, 3000, 620, 2400, 330, 600, 1150, 2600, 1080, 3550, 1100],
};

/** The largest size a map may have: two stepped walls, a spire, islands, long bridges. */
const gorge: MapDef = {
  id: 'gorge',
  name: 'Gorge',
  w: 6400,
  h: 2000,
  ruin: 'crumble',
  pieces: [
    piece(DIRT, [0, 1760, 1400, 1760, 2200, 1700, 2900, 1720, 3200, 1500, 3500, 1720, 4300, 1690, 5000, 1760, 6400, 1760], [0, 2000, 6400, 2000], 20, 80),
    // Left wall in three steps.
    piece(DIRT, [0, 800, 700, 800, 780, 1150, 1250, 1150, 1330, 1450, 1700, 1450, 1790, 1770], [0, 1790, 1790, 1790], 12, 70),
    piece(ROCK, [640, 800, 1000, 812], [640, 880, 1000, 840], 4),
    // Right wall in three steps.
    piece(DIRT, [4610, 1770, 4700, 1420, 5100, 1420, 5180, 1100, 5650, 1100, 5730, 760, 6400, 760], [4610, 1790, 6400, 1790], 12, 70),
    piece(ROCK, [5400, 772, 5760, 760], [5400, 800, 5760, 840], 4),
    // The spire in the middle, with a flat top.
    piece(ROCK, [3000, 1560, 3080, 1060, 3320, 1060, 3400, 1560], [3000, 1700, 3400, 1700], 8),
    // Islands at four heights.
    ...island(DIRT, 1450, 2100, 1000, 120, 8),
    ...island(DIRT, 2250, 2850, 700, 110, 8),
    ...island(ROCK, 2950, 3450, 420, 80, 6),
    ...island(DIRT, 3550, 4150, 700, 110, 8),
    ...island(DIRT, 4300, 4950, 1000, 120, 8),
    // Bridges.
    piece(GIRDER, [990, 818, 1470, 1008], [990, 828, 1470, 1018]),
    piece(GIRDER, [2080, 1006, 3090, 1066], [2080, 1016, 3090, 1076]),
    piece(GIRDER, [3310, 1066, 4320, 1006], [3310, 1076, 4320, 1016]),
    piece(GIRDER, [2830, 706, 3570, 706], [2830, 716, 3570, 716]),
    piece(GIRDER, [4930, 1008, 5410, 778], [4930, 1018, 5410, 788]),
    // Caves.
    piece(AIR, [200, 1560, 320, 1500, 1300, 1490, 1800, 1560], [200, 1560, 340, 1640, 1300, 1650, 1800, 1640]),
    piece(AIR, [4600, 1560, 5100, 1490, 6080, 1500, 6200, 1560], [4600, 1640, 5100, 1650, 6060, 1640, 6200, 1560]),
    piece(AIR, [2990, 1400, 3410, 1400], [2990, 1480, 3410, 1480]),
    slab(ANCHOR, 0, 6400, 1980, 20),
    slab(ANCHOR, 40, 300, 900, 20),
    slab(ANCHOR, 6100, 6360, 860, 20),
    slab(ANCHOR, 3120, 3280, 1200, 20),
  ],
  starts: [300, 700, 6100, 660, 1000, 1050, 5400, 1000, 1750, 900, 4600, 900, 2550, 600, 3850, 600],
};

export const MAPS: readonly MapDef[] = [proving, terraces, gorge];

export function mapById(id: string): MapDef {
  for (const m of MAPS) if (m.id === id) return m;
  return MAPS[0]!;
}
