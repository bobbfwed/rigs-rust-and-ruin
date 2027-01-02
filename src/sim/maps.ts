// The maps, as data. A map is a list of pieces (see MapPiece in terrain.ts): a piece is the ground
// between a top line and a bottom line, or a closed outline. Later pieces paint over earlier ones, and
// a piece of AIR cuts a cave. Floating slabs need a bit of ANCHOR inside, or the first hole brings them down.
//
// First the three test maps for the physics, then the six maps of the game. What to know when
// drawing one (measured with the starter rig and rigs of 40 to 200 beams):
// - Wheels climb 35 degrees easily and 40 just so; a hop clears a step of 60 to 70 and a gap of 200.
//   A drop of 300 breaks a beam or two at most.
// - The world is flat: a bridge that joins two sides shuts off everything below it, and a cave under a
//   slope means a cliff across that slope. So nearly every bridge here is already broken in one place.
// - A start needs about 300 x 300 units of room, for the rig that will stand there three rounds later.

import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from './constants';
import { missionMap } from './missions/index';
import { boulder, crumb, curtain, girder, island, isle, moved, off, piece, shape, slab, stratum } from './pieces';
import type { MapDef, MapPiece, RuinStep } from './terrain';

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
const terracesTest: MapDef = {
  id: 'terraces-test',
  name: 'Terraces (test)',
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

// --- the maps of the game --------------------------------------------------------------------------

/** The safe areas of a map from left and right borders and floors, one of each per round. */
function plan(left: number[], right: number[], floor: number[]): RuinStep[] {
  return left.map((l, i) => ({ left: l, right: right[i]!, floor: floor[Math.min(i, floor.length - 1)]! }));
}

// All of them are about 10 to 12 thousand units wide, several screens, and stack four to six storeys: a road
// of islands in the sky, the open ground, one or two storeys of galleries, and what lies below. The way up
// is a flight of ramps that turns at each side: up a ramp, then a hop of about 200 units back onto the
// next storey, whose tip hangs over the ramp just high enough for a small rig. The same gaps let shots,
// and whoever slips, through to the storeys below. Where a flight turns back like that there is never more than
// about 170 of clear height, whatever its shape: for grown rigs it is closed. So every start
// (but the one in the hall of the Quarry) also has a way to the middle without such a turn, with 260 of clear height: nothing may hang over it lower
// than that. Roads that built-up rigs have to climb should rise by no more than one in two. Starts lie 1200 apart, and out of each other's line of sight within 2500.
// (The first four turn back like that. The Hanging Yard and Hollow Flats do without: every ramp there leads inward, and the way out is a drop.)
// `node tools/maps.mjs --routes` drives a starter rig and a grown one over all of it; run it after every change.

/** How thick a storey of a tower is, and how far its bits of anchor are apart at most. */
const DECK = 44;

/**
 * A tower of open storeys that hangs in the air: `floors` are their heights from the lowest up, the last one is the roof. Below the lowest it
 * runs out into a root that is `root` deep at `tip`. Its back wall has windows, and every floor has bits of anchor inside.
 */
function tower(x0: number, x1: number, floors: number[], tip: number, root: number): MapPiece[] {
  const low = floors[0]!, top = floors[floors.length - 1]!, out: MapPiece[] = [], windows: number[][] = [];
  const n = Math.round((x1 - x0) / 220);
  for (let i = 0; i + 1 < floors.length; i++) {
    for (let k = 0; k < n; k++) {
      // Not every window is there, and never two storeys alike.
      if ((k * 3 + i * 2 + Math.round(x0 / 10)) % 4 === 0) continue;
      const x = x0 + ((x1 - x0) * (k + 0.5)) / n, y = floors[i]!;
      windows.push([x - 42, y - 225, x + 42, y - 225, x + 42, y - 95, x - 42, y - 95]);
    }
  }
  out.push(shape(ROCK, [x0, top, x1, top, x1, low + 50, x1 - 60, low + 90, tip + 130, low + root * 0.62, tip + 20, low + root, tip - 40, low + root * 0.94, tip - 150, low + root * 0.5, x0 + 60, low + 85, x0, low + 50], 4, 0, 12, windows));
  for (let i = 0; i + 1 < floors.length; i++) out.push(shape(AIR, [x0 - 40, floors[i + 1]! + DECK, x1 + 40, floors[i + 1]! + DECK, x1 + 40, floors[i]!, x0 - 40, floors[i]!], 3, 0, 8));
  for (const y of floors) for (let k = 0; k < 3; k++) { const x = x0 + ((x1 - x0) * (k + 0.5)) / 3; out.push(slab(ANCHOR, x - 60, x + 60, y + 20, 12)); }
  return out;
}

/** A riveted bridge with three bits of anchor inside: whatever is shot out of it, no gap is wider than an easy hop. */
function ramp(x0: number, y0: number, x1: number, y1: number): MapPiece[] {
  const [ax, ay, bx, by] = x0 < x1 ? [x0, y0, x1, y1] : [x1, y1, x0, y0];
  const at = (f: number, d: number): [number, number] => [ax + (bx - ax) * f, ay + (by - ay) * f + d];
  const core = (f: number, g: number): MapPiece => piece(ANCHOR, [...at(f, 6), ...at(g, 6)], [...at(f, 14), ...at(g, 14)]);
  return [girder(ax, ay, bx, by, 0, 18), core(0.14, 0.28), core(0.42, 0.58), core(0.72, 0.86)];
}

/** An opening in the floor of a storey, with a plate of iron over it. */
function hatch(x: number, y: number): MapPiece[] {
  return [shape(AIR, [x - 90, y - 10, x + 90, y - 10, x + 80, y + DECK + 20, x - 80, y + DECK + 20]), girder(x - 100, y, x + 100, y)];
}

/** A crane: a mast of girders on a roof at `y`, a jib from x0 to x1 at the height `up`, and a load on a cable that is `down` long. */
function crane(x: number, y: number, up: number, x0: number, x1: number, load: number, down: number): MapPiece[] {
  const bar = (ax: number, ay: number, bx: number, by: number): MapPiece => shape(GIRDER, [ax - 4, ay, ax + 4, ay, bx + 4, by, bx - 4, by]);
  const out: MapPiece[] = [slab(GIRDER, x - 20, x - 12, up, y - up + 6), slab(GIRDER, x + 12, x + 20, up, y - up + 6), slab(GIRDER, x0, x1, up, 10), slab(GIRDER, x0 + 40, x1 - 40, up + 40, 8)];
  for (let a = up + 46, side = 1; a < y - 60; a += 64, side = -side) out.push(bar(x - 16 * side, a, x + 16 * side, a + 64));
  for (let a = x0 + 40, side = 0; a + 50 <= x1 - 40; a += 50, side = 1 - side) out.push(bar(a, up + 6 + 38 * side, a + 50, up + 44 - 38 * side));
  out.push(slab(GIRDER, load - 3, load + 3, up + 44, down), slab(ROCK, load - 70, load + 70, up + 40 + down, 46, 4));
  out.push(slab(ANCHOR, x - 20, x + 20, y - 12, 24), slab(ANCHOR, x - 20, x + 20, up + 14, 24));
  return out;
}

/** Terraces: high country on both sides steps down to a valley with a hill in it. */
const terraces: MapDef = {
  id: 'terraces',
  name: 'Terraces',
  w: 12000,
  h: 2600,
  ruin: 'storm',
  pieces: [
    shape(DIRT, [
      // The left country, from its peak to the cliff over the valley.
      -300, 640, 330, 642, 545, 780, 860, 968, 980, 1010, 1800, 1015, 2300, 1235, 2440, 1246, 2860, 1250, 3040, 1152, 3180, 1148, 3500, 1345, 3850, 1560,
      4350, 1605, 4450, 1615, 4610, 1720, 4690, 1735, 4850, 1845, 4920, 1862, 5030, 1940, 5140, 1955, 5150, 1985, 5060, 2030, 4750, 2052, 4350, 2050, 4220, 2120, 4200, 2280, 4270, 2365,
      // The valley and its hill.
      5290, 2378, 5380, 2360, 5580, 2250, 5660, 2222, 5740, 2242, 6110, 2242, 6180, 2220, 6270, 2250, 6470, 2365, 6570, 2385, 6910, 2382,
      // The right-hand ledge, the overhang above it, and the ramp on its back.
      7130, 2250, 7220, 2228, 7410, 2110, 7500, 2012, 7800, 2005, 7830, 1900, 7800, 1690, 7450, 1670, 7170, 1680, 7040, 1650, 7010, 1600, 7130, 1605, 7310, 1490, 7390, 1472, 7610, 1315, 7700, 1240,
      // The right country with its basin.
      8300, 1238, 8500, 1245, 8560, 1268, 8760, 1395, 9180, 1585, 9300, 1610, 9820, 1612, 10000, 1598, 10480, 1390, 10700, 1290, 11150, 1270, 11350, 1180, 11650, 965, 11750, 940, 12300, 935,
      12300, 2900, -300, 2900,
    ], 16, 70, 34),
    shape(ROCK, [5380, 2362, 5580, 2250, 5660, 2222, 5740, 2242, 6110, 2242, 6180, 2220, 6270, 2250, 6470, 2367, 6350, 2480, 5500, 2480], 10, 0, 34),
    // The caverns of the left country: in from the top or from the valley.
    shape(AIR, [
      980, 960, 1200, 960, 1202, 1048, 1600, 1190, 2250, 1400, 2700, 1420, 3200, 1390, 3600, 1510, 3740, 1600, 3750, 1980, 3900, 2076, 4320, 2084, 4320, 2370, 3700, 2392,
      1800, 2395, 1650, 2372, 1150, 2138, 930, 2003, 760, 2000, 700, 1900, 800, 1720, 980, 1640,
    ], 10, 0, 34),
    ...stratum(ROCK, [950, 1010, 1000, 1014, 1230, 1155, 1850, 1460, 2000, 1500, 2560, 1635, 3230, 1640], [3230, 1666, 2700, 1770, 2300, 1700, 2000, 1705, 1500, 1630, 950, 1660], 2350, 1690),
    ...stratum(ROCK, [1140, 2000, 1500, 1985, 1750, 1998, 2780, 2000, 3230, 1787, 3450, 1650, 3780, 1645], [3780, 1990, 3450, 1880, 3000, 2050, 2600, 2066, 2200, 2050, 1500, 2060, 1140, 2026], 2500, 2050),
    // The caverns of the right country: in from the basin or from the ledge.
    shape(AIR, [
      9560, 1560, 9810, 1560, 9812, 1645, 10150, 1690, 10700, 1500, 11150, 1490, 11330, 1690, 11300, 2060, 10990, 2072, 10770, 2212, 10370, 2395, 8800, 2392, 8020, 2006, 7740, 2004,
      7740, 1700, 8150, 1720, 8600, 1900, 9000, 2060, 9560, 2060,
    ], 10, 0, 34),
    ...stratum(ROCK, [9530, 1610, 9600, 1613, 9830, 1755, 10560, 2055, 10780, 2068], [10780, 2094, 10500, 2140, 10200, 2100, 9900, 2110, 9530, 2090], 10200, 2010),
    // Second storey over the valley.
    ...isle(DIRT, [5430, 1985, 5520, 1978, 5750, 1984, 5930, 2010], 70, 0.45, 8),
    ...isle(DIRT, [6300, 2025, 6450, 1996, 7010, 1992, 7265, 2002], 76, 0.6, 8),
    girder(5900, 2010, 6010, 2028),
    girder(6215, 2042, 6340, 2020),
    // Third.
    ...isle(ROCK, [4650, 1600, 5520, 1595], 86, 0.55, 8),
    ...isle(ROCK, [5710, 1615, 5790, 1585, 5880, 1580, 5950, 1602, 6130, 1605, 6210, 1575, 6300, 1600], 215, 0.42, 16),
    ...isle(DIRT, [6470, 1605, 6830, 1600], 85, 0.5, 8),
    // Fourth.
    ...isle(DIRT, [4810, 1200, 5000, 1190, 5360, 1192], 82, 0.4, 8),
    ...isle(DIRT, [5560, 1200, 5690, 1172, 5810, 1120, 5930, 1105, 6040, 1140, 6220, 1166], 190, 0.6, 14),
    ...isle(DIRT, [6670, 1212, 7470, 1225], 82, 0.45, 8),
    girder(6425, 1172, 6690, 1212),
    // Over the basin.
    ...isle(DIRT, [8745, 1245, 8940, 1140, 9060, 1130, 9330, 1238], 150, 0.5, 14),
    ...isle(ROCK, [9540, 1240, 9780, 1212, 10120, 1210, 10300, 1255, 10480, 1258], 120, 0.4, 12),
    // The road in the sky, from peak to peak.
    ...isle(DIRT, [545, 650, 760, 655, 900, 630, 1250, 700], 80, 0.6, 10),
    ...isle(ROCK, [1455, 712, 1600, 620, 1760, 590, 1850, 640, 2010, 700, 2300, 740], 180, 0.4, 18),
    girder(1235, 700, 1475, 714, 14),
    ...isle(DIRT, [2505, 755, 2900, 800, 3250, 765], 90, 0.35, 10),
    ...isle(DIRT, [3450, 770, 3620, 690, 3740, 680, 3830, 740, 4090, 795], 210, 0.55, 18),
    ...isle(ROCK, [4295, 800, 4700, 835, 4990, 840], 90, 0.5, 10),
    ...isle(DIRT, [5195, 835, 5400, 780, 5600, 790, 5985, 780], 80, 0.35, 10),
    girder(4975, 842, 5215, 836, 12),
    ...isle(ROCK, [6190, 770, 6330, 670, 6450, 610, 6560, 620, 6680, 700, 6880, 790], 200, 0.55, 18),
    ...isle(DIRT, [7085, 800, 7400, 765, 7790, 825], 95, 0.6, 10),
    ...isle(DIRT, [7995, 830, 8200, 760, 8300, 765, 8420, 860, 8745, 855], 160, 0.3, 16),
    ...isle(ROCK, [8950, 850, 9250, 780, 9480, 785, 9775, 835], 100, 0.6, 12),
    ...isle(DIRT, [9980, 830, 10200, 850, 10330, 790, 10430, 790, 10695, 880], 90, 0.45, 14),
    girder(9755, 836, 10000, 832, 14),
    ...isle(DIRT, [10900, 895, 11150, 870, 11530, 922], 90, 0.4, 10),
    curtain(3080, 2020, 2110), curtain(8900, 2020, 2110), curtain(7560, 1660, 1850),
    boulder(2480, 2000, 28), boulder(5000, 1597, 22), boulder(9450, 1612, 26), boulder(6610, 2384, 24), boulder(3560, 2392, 26), boulder(8270, 1240, 24), boulder(10240, 2395, 26), boulder(2160, 1186, 22),
    slab(ANCHOR, 5900, 5950, 2290, 160),
    slab(ANCHOR, 1500, 1600, 1080, 14),
    slab(ANCHOR, 7300, 7400, 1580, 20),
    slab(ANCHOR, 10500, 10600, 1430, 14),
    slab(ANCHOR, 0, 12000, 2580, 20),
  ],
  starts: [2250, 2300, 2650, 1150, 4010, 1470, 5200, 1090, 6760, 2270, 7950, 1130, 9300, 2280, 9960, 1100],
  extra: { 2: [450, 0], 8: [0, 350, 400, 250, 200, 200, 100, 450] },
  picks: { 2: [2, 6], 3: [2, 4, 6], 4: [1, 3, 4, 7], 5: [1, 2, 4, 5, 7], 6: [0, 1, 3, 4, 5, 7], 7: [0, 1, 2, 3, 4, 5, 7] },
  teams: { extra: { few: [500, 0], many: [0, 0] }, live: { few: [150, 0], many: [150, 0] } },
  ruinPlan: plan([0, 0, 500, 1200, 2050, 2950, 3850, 4650, 5200, 5460], [12000, 12000, 11500, 10800, 9950, 9050, 8150, 7350, 6750, 6440], [2600]),
};

/** The Shelf: two broken countries and a tower of shelves between them, over nothing at all. The sides go first. */
const shelf: MapDef = {
  id: 'shelf',
  name: 'The Shelf',
  w: 11600,
  h: 2600,
  ruin: 'crumble',
  pieces: [
    // The left country, hollow inside.
    shape(DIRT, [
      330, 728, 520, 730, 740, 866, 950, 958, 1330, 955, 1700, 962, 2150, 1000, 2270, 1085, 2660, 1090, 2800, 1030, 2950, 960, 3300, 900, 3500, 905, 3700, 930, 3885, 935, 3895, 970, 3750, 1080, 3700, 1300,
      3700, 1560, 3765, 1632, 3750, 1670, 3450, 1900, 3100, 2080, 2700, 2270, 2300, 2420, 2050, 2480, 1800, 2400, 1400, 2290, 1000, 2120, 700, 1800, 500, 1400, 330, 1000, 310, 760,
    ], 18, 60, 34),
    shape(AIR, [
      1350, 900, 1530, 900, 1532, 1000, 1950, 1180, 2400, 1250, 2700, 1255, 3000, 1130, 3500, 1170, 3800, 1240, 3800, 1640, 3400, 1660, 3400, 1700, 3130, 1716, 2870, 1856, 2440, 2100, 2380, 2143,
      1550, 2145, 1450, 2060, 1430, 1900, 1330, 1800,
    ], 10, 0, 34),
    ...stratum(ROCK, [1300, 950, 1345, 956, 1575, 1100, 2150, 1395, 2380, 1538, 2500, 1604], [2500, 1632, 2400, 1700, 2200, 1750, 1900, 1770, 1300, 1810], 2300, 1640),
    ...stratum(ROCK, [2390, 1400, 2860, 1398], [2860, 1426, 2700, 1460, 2390, 1428], 2620, 1430),
    shape(ROCK, [3250, 1690, 3440, 1634, 3765, 1632, 3765, 1690, 3440, 1740, 3250, 1740], 6, 0, 20),
    // Middle: a ramp, a hook of two decks, and a horn that curls back over its own island.
    ...moved(3850, 500, [
      shape(ROCK, [
        1360, 1085, 1500, 1075, 2420, 1080, 2530, 1110, 2570, 1200, 2560, 1400, 2620, 1480, 2690, 1505, 2670, 1550, 2480, 1600, 2300, 1640, 2120, 1740, 1990, 1850, 1900, 1870, 1820, 1760, 1640, 1660,
        1380, 1610, 1200, 1555, 1130, 1515, 1200, 1498, 2380, 1500, 2470, 1440, 2490, 1300, 2470, 1200, 2380, 1165, 2000, 1175, 1700, 1160, 1500, 1130, 1350, 1112,
      ], 14, 0, 40),
      shape(DIRT, [90, 1130, 390, 1125, 560, 1225, 640, 1240, 860, 1385, 950, 1470, 970, 1500, 900, 1560, 730, 1570, 620, 1680, 540, 1700, 460, 1580, 300, 1480, 180, 1330, 70, 1190], 16, 60, 34),
      ...isle(DIRT, [595, 1100, 1175, 1090], 90, 0.6, 8),
      // The hook is broken off on the right: the lower deck is a road from the right-hand hall, open to the slope beside it, and no hiding place.
      shape(AIR, [2010, 1040, 2750, 1040, 2750, 1490, 2630, 1502, 2010, 1500], 6, 0, 40),
      shape(ROCK, [2650, 1085, 2790, 1075, 2960, 970, 3040, 955, 3220, 815, 3290, 748, 3440, 640, 3510, 638, 3660, 742, 3700, 790, 3650, 960, 3520, 1080, 3300, 1150, 3000, 1160, 2760, 1150, 2660, 1115], 12, 0, 40),
      ...isle(DIRT, [2860, 1498, 3455, 1490], 150, 0.55, 12),
      ...isle(DIRT, [2630, 685, 2800, 708, 3130, 738], 70, 0.4, 8),
      ...isle(ROCK, [1190, 665, 1500, 655, 1900, 668, 2465, 660], 95, 0.55, 12),
      ...isle(ROCK, [215, 425, 540, 420, 800, 575, 860, 582, 1000, 672], 100, 0.55, 10),
      ...isle(ROCK, [1400, 295, 1750, 285, 2120, 290], 80, 0.4, 8),
      girder(2105, 296, 2290, 332),
      slab(ANCHOR, 1880, 1960, 1590, 100),
      slab(ANCHOR, 1860, 1960, 1105, 14),
      slab(ANCHOR, 480, 560, 1400, 14),
      slab(ANCHOR, 3380, 3460, 920, 14),
    ]),
    // Right: a long arm over an open hall, and the body that carries it.
    shape(DIRT, [
      9585, 1236, 10250, 1230, 10720, 968, 11000, 955, 11180, 1000, 11290, 1250, 11260, 1600, 11080, 1900, 10700, 2150, 10200, 2330, 9700, 2430, 9300, 2340, 8900, 2260, 8300, 2190, 7700, 2130, 7480, 2040,
      7470, 2005, 8620, 2000, 8730, 2048, 9150, 2050, 9500, 2010, 10020, 2005, 10400, 1838, 10620, 1700, 10980, 1695, 10990, 1500, 10750, 1400, 10200, 1390, 9900, 1300, 9590, 1266,
    ], 16, 60, 34),
    ...stratum(ROCK, [7700, 1240, 8200, 1225, 8450, 1160, 8750, 1150, 8950, 1225, 9350, 1238, 9580, 1380, 10200, 1690, 10405, 1700], [10405, 1728, 10150, 1780, 9800, 1720, 9500, 1560, 9100, 1560, 8750, 1640, 8300, 1480, 7900, 1400, 7690, 1270], 8900, 1420),
    ...isle(DIRT, [8150, 830, 8420, 800, 8760, 820], 60, 0.4, 8),
    // The road in the sky.
    ...isle(DIRT, [735, 702, 880, 612, 1230, 588, 1455, 645], 48, 0.35, 6),
    ...isle(ROCK, [1660, 665, 1900, 610, 2080, 600, 2300, 640], 70, 0.6, 8),
    ...isle(DIRT, [2510, 645, 2900, 600, 3150, 612], 90, 0.4, 10),
    ...isle(DIRT, [3360, 580, 3500, 490, 3620, 450, 3720, 510, 3950, 570], 120, 0.45, 12),
    girder(3130, 612, 3380, 602, 14),
    ...isle(ROCK, [4155, 560, 4500, 495, 4800, 535], 62, 0.6, 10),
    ...isle(DIRT, [5010, 555, 5160, 500, 5300, 510, 5450, 440, 5700, 500], 150, 0.4, 16),
    ...isle(ROCK, [5905, 500, 6250, 450, 6560, 520], 120, 0.6, 14),
    ...isle(DIRT, [6765, 535, 7100, 600, 7400, 610], 95, 0.35, 10),
    ...isle(DIRT, [7605, 625, 7800, 590, 7950, 640, 8140, 740], 90, 0.4, 10),
    ...isle(ROCK, [8345, 770, 8540, 660, 8640, 640, 8760, 700, 8940, 790], 110, 0.5, 14),
    ...isle(DIRT, [9145, 810, 9300, 810, 9440, 740, 9740, 840], 120, 0.6, 12),
    girder(8920, 792, 9165, 832, 12),
    ...isle(ROCK, [9945, 890, 10250, 875, 10505, 945], 56, 0.4, 10),
    // From both countries onto the tower, until they are shot away.
    girder(3860, 938, 4085, 926), girder(7535, 1243, 7720, 1241),
    curtain(2230, 1740, 1850), curtain(9560, 1540, 1850),
    boulder(8180, 2002, 28), boulder(9320, 2034, 30), boulder(5480, 1999, 24), boulder(8640, 1152, 24), boulder(3380, 902, 24),
    ...crumb(180, 1180, 60), ...crumb(11420, 1380, 56), ...crumb(140, 860, 36),
    slab(ANCHOR, 9600, 9700, 2150, 40),
    slab(ANCHOR, 10800, 10900, 1240, 20),
    slab(ANCHOR, 2000, 2100, 2260, 40),
    slab(ANCHOR, 800, 900, 1300, 20),
    slab(ANCHOR, 3200, 3280, 1010, 16),
  ],
  starts: [1155, 860, 1800, 2040, 2450, 985, 4230, 850, 6730, 1130, 7950, 1130, 8890, 1950, 9780, 1130],
  extra: { 2: [450, 0], 8: [550, 500, 450, 200, 100, 600, 0, 700] },
  picks: { 2: [1, 4], 3: [3, 4, 6], 4: [2, 3, 5, 6], 5: [2, 3, 4, 6, 7], 6: [1, 2, 3, 4, 6, 7], 7: [0, 1, 2, 3, 4, 6, 7] },
  teams: { extra: { few: [200, 0], many: [300, 0] }, live: { few: [0, 350], many: [70, 0] } },
  ruinPlan: plan([0, 0, 0, 600, 1450, 2350, 3150, 3850, 4500, 4950, 5250], [11600, 11600, 11600, 11000, 10150, 9250, 8450, 7700, 7050, 6600, 6300], [2600]),
};

/** Drowned Quarry: one mountain of rock, hollow and mined out below. The water leaves only its top. */
const quarry: MapDef = {
  id: 'quarry',
  name: 'Drowned Quarry',
  w: 9600,
  h: 3400,
  ruin: 'flood',
  pieces: [
    // A road up each side in long benches. The roads rise at less than 30 degrees and are rock, because
    // they must still be passable once they are full of craters.
    shape(ROCK, [
      -300, 2490, 520, 2492, 640, 2485, 1265, 2170, 1480, 2058, 2050, 2058, 2150, 2036, 3015, 1664, 3150, 1648, 3420, 1572, 3935, 1322, 4150, 1210, 4230, 1168, 4310, 1185, 4900, 1185, 4970, 1168, 5050, 1192,
      5700, 1516, 6150, 1550, 6500, 1720, 7400, 1960, 8100, 2250, 8800, 2345, 9900, 2350,
      9900, 3700, -300, 3700,
    ], 18, 0, 44, [
      // Openings right through the mountain.
      [3500, 3130, 3560, 2950, 3800, 2880, 4000, 2900, 4120, 3100, 4050, 3200, 3600, 3220],
      [5000, 3000, 5120, 2880, 5420, 2860, 5600, 2980, 5640, 3180, 5500, 3230, 5100, 3210],
      [3180, 2140, 3300, 1960, 3520, 1880, 3600, 2000, 3560, 2300, 3340, 2380, 3200, 2330],
      [6080, 2120, 6200, 2000, 6420, 2060, 6500, 2260, 6400, 2400, 6160, 2390],
    ]),
    // Earth on the benches and in the hollow of the summit.
    shape(DIRT, [1500, 2060, 1790, 2060, 1750, 2120, 1550, 2110], 6, 0, 24),
    shape(DIRT, [3020, 1666, 3150, 1652, 3410, 1580, 3340, 1690, 3080, 1720], 6, 0, 24),
    shape(DIRT, [4330, 1187, 4880, 1187, 4780, 1240, 4430, 1240], 6, 0, 24),
    shape(DIRT, [6910, 1952, 7390, 1961, 7300, 2030, 6990, 2020], 6, 0, 24),
    shape(DIRT, [8200, 2337, 9500, 2349, 9300, 2430, 8400, 2410], 6, 0, 24),
    // Left workings: down from the second bench to a gallery, and back to the lowest pit.
    shape(AIR, [
      1850, 2000, 2030, 2000, 2032, 2094, 2450, 2170, 2950, 2330, 3500, 2430, 3950, 2300, 4000, 2640, 3170, 2647, 2950, 2785, 2150, 3185, 2060, 3225, 900, 3230, 780, 3100, 900, 2850, 1300, 2700, 1830, 2700,
    ], 10, 0, 34),
    ...stratum(ROCK, [1800, 2057, 1850, 2062, 2080, 2206, 2750, 2546, 2950, 2648], [2950, 2676, 2650, 2790, 2350, 2790, 2150, 2700, 1800, 2720], 2250, 2520),
    // The great hall under the summit, with a flight of ramps from its floor to the right-hand road.
    shape(AIR, [
      6030, 1480, 5850, 1480, 5848, 1574, 5500, 1612, 5100, 1560, 4500, 1510, 3900, 1600, 3600, 1750, 3600, 1900, 3900, 1902, 3930, 2300, 3900, 2645, 6100, 2660, 6330, 2800, 7000, 3120, 7250, 3225, 8300, 3225, 8420, 3080,
      8300, 2950, 7700, 2900, 7850, 2620, 8120, 2482, 8330, 2342, 8330, 2200, 8150, 2200, 8148, 2370, 7700, 2350, 7300, 2560, 6700, 2430, 6200, 2440, 5800, 2400, 5620, 2290, 5620, 2060, 5700, 1900, 6050, 1900,
    ], 10, 0, 34),
    ...stratum(ROCK, [4150, 1902, 5200, 1900, 5400, 1885, 5820, 1690, 6030, 1550, 6090, 1546], [6090, 1900, 5700, 1960, 5300, 2000, 4800, 1965, 4400, 1950, 4150, 1930], 5000, 1945),
    ...stratum(ROCK, [3570, 1900, 3930, 1900, 4150, 2040, 4650, 2285, 4990, 2290], [4990, 2318, 4700, 2400, 4300, 2330, 4000, 2320, 3570, 2320], 4400, 2240),
    ...stratum(ROCK, [4560, 2645, 4990, 2430, 5200, 2292, 5660, 2288], [5660, 2420, 5300, 2440, 5100, 2540, 4800, 2660, 4560, 2670], 5350, 2360),
    ...stratum(ROCK, [6330, 2660, 6800, 2690, 7350, 2830, 7640, 2730, 7900, 2600, 8120, 2482], [8120, 2620, 7800, 2860, 7400, 2960, 6900, 2830, 6330, 2688], 7300, 2880),
    // Islands over the benches, high enough over the roads for a grown rig (300 on the left, 260 on the right). Whoever
    // starts on one drops onto the road; up again it takes thrusters.
    ...isle(DIRT, [260, 1888, 600, 1884, 880, 1696, 960, 1696, 1200, 1836], 95, 0.4, 10),
    ...isle(ROCK, [2420, 1406, 2520, 1400, 2800, 1400, 2846, 1403], 60, 0.45, 6),
    ...isle(ROCK, [3610, 996, 3628, 957, 3662, 957, 3696, 1000, 3945, 1000, 3970, 1003], 40, 0.6, 3),
    ...isle(ROCK, [5700, 1240, 5760, 1236, 6060, 1236, 6230, 1240], 34, 0.6, 3),
    ...isle(DIRT, [6570, 1460, 6700, 1302, 6770, 1300, 6930, 1424, 7170, 1424, 7235, 1382, 7310, 1400], 90, 0.45, 5),
    ...isle(ROCK, [7870, 1868, 8000, 1845, 8500, 1846, 8580, 1802, 8650, 1802, 8760, 1872], 90, 0.35, 5),
    // The last hill, on the summit: whoever comes up either road can drive on nearly to its top, where it stays dry longest. A ramp
    // that began at one end of the summit, as there was once, shuts off whoever comes from the other.
    shape(ROCK, [4215, 1230, 4245, 1176, 4585, 966, 4695, 966, 5035, 1180, 5065, 1230], 6, 0, 40),
    // A spire between its two sides. Without it everybody ended up on the same shoulder at arm's length, and two players had
    // finished each other off by round 4 in half of all planned matches. Shells wear it down. (Twice as high, it parts them so well
    // that most live duels end in the flood.)
    shape(ROCK, [4585, 1010, 4614, 880, 4628, 820, 4652, 820, 4666, 880, 4695, 1010], 5, 0, 20),
    // The crown over it, high above any rig on the hill. Only thrusters get up there.
    ...isle(DIRT, [4270, 442, 4640, 416, 5030, 430], 86, 0.55, 8),
    // Over the openings of the workings in both roads: whoever drives up need not leap them, until they are shot away.
    girder(1835, 2060, 2045, 2062), girder(8135, 2262, 8345, 2290), girder(5835, 1529, 6045, 1545),
    girder(90, 1926, 280, 1888),
    curtain(3700, 2360, 2490), curtain(1750, 2690, 3070), curtain(7850, 2840, 3070), curtain(4650, 1480, 1740),
    boulder(5000, 1901, 24), boulder(4200, 2644, 26), boulder(5900, 2658, 26), boulder(7230, 1957, 24), boulder(560, 2492, 26), boulder(8620, 2344, 26), boulder(1500, 3228, 30),
    slab(ANCHOR, 4580, 4640, 1300, 100),
    slab(ANCHOR, 3000, 3060, 1800, 200),
    slab(ANCHOR, 6700, 6760, 2050, 200),
    slab(ANCHOR, 5550, 5600, 1568, 14),
    slab(ANCHOR, 7800, 7860, 2250, 14),
    slab(ANCHOR, 0, 9600, 3380, 20),
  ],
  starts: [430, 1780, 1620, 1950, 2660, 1310, 3810, 900, 5890, 1140, 7100, 1330, 8300, 1750, 9395, 2245],
  extra: { 8: [300, 600, 300, 0, 0, 450, 600, 550] },
  picks: { 2: [1, 5], 3: [1, 3, 5], 4: [1, 2, 4, 6], 5: [1, 2, 4, 5, 7], 6: [0, 1, 2, 4, 5, 6], 7: [0, 1, 2, 4, 5, 6, 7] },
  teams: { extra: { few: [200, 0], many: [0, 50] }, live: { few: [0, 150], many: [250, 0] } },
  ruinPlan: plan([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [9600, 9600, 9600, 9600, 9600, 9600, 9600, 9600, 9600, 9600, 9600, 9600], [3400, 3400, 3400, 3050, 2700, 2340, 2020, 1780, 1600, 1440, 1310, 1180]),
};

/** Long Gorge: two countries full of tunnels, a canyon between them, and a pillar in it that both can reach. */
const longgorge: MapDef = {
  id: 'longgorge',
  name: 'Long Gorge',
  w: 12000,
  h: 2500,
  ruin: 'storm',
  pieces: [
    shape(DIRT, [
      -300, 1250, 430, 1256, 700, 1250, 860, 1170, 1250, 935, 1700, 930, 2050, 925, 2280, 932, 2440, 836, 2520, 836, 2700, 948, 2940, 935, 3150, 925, 3350, 930, 3560, 945, 3870, 958, 3930, 970, 4180, 1120, 4260, 1132, 4460, 1260, 4560, 1325,
      ...off(3700, 500, [960, 828, 1050, 838, 1330, 834, 1430, 818, 1500, 850, 1520, 960, 1440, 1100, 1500, 1260, 1510, 1330, 1440, 1450, 1490, 1600, 1560, 1715,
        3040, 1722, 3100, 1600, 3160, 1450, 3090, 1330, 3100, 1260, 3170, 1090, 3080, 940, 3090, 830, 3150, 812, 3230, 826, 3560, 824, 3680, 806, 3760, 770, 3850, 768, 3930, 806, 4215, 820, 4170, 900, 4000, 1000, 3860, 1230, 3910, 1262,
        4040, 1180, 4120, 1160, 4340, 1010, 4440, 850]),
      8300, 1345, 8700, 1340, 8850, 1318, 9150, 1318, 9250, 1310, 9270, 1360, 9200, 1500, 9330, 1700, 9345, 1800, 9250, 1900, 9180, 2100, 9270, 2212,
      10260, 2212, 10330, 2060, 10390, 1900, 10330, 1840, 10350, 1700, 10420, 1550, 10310, 1380, 10300, 1300, 10650, 1302, 10950, 1296, 11050, 1260, 11385, 1075, 11600, 950, 12300, 945, 12300, 2800, -300, 2800,
    ], 18, 70, 40),
    // Left: a shaft at the far end, a sinkhole in the plateau, and three storeys of galleries between them and the gorge.
    shape(AIR, [
      450, 1200, 630, 1200, 632, 1290, 1080, 1370, 1500, 1380, 1720, 1330, 1720, 880, 1900, 880, 1902, 965, 2400, 1060, 2900, 1250, 3300, 1420, 3790, 1440, 3920, 1430, 5300, 1400, 5300, 1768, 3810, 1768, 3590, 1907, 2950, 2212,
      900, 2216, 420, 1962, 250, 1955, 220, 1800, 430, 1700,
    ], 12, 0, 36),
    ...stratum(ROCK, [400, 1256, 440, 1258, 660, 1395, 1080, 1605, 1240, 1650], [1240, 1676, 1000, 1700, 700, 1720, 400, 1720], 800, 1590),
    ...stratum(ROCK, [630, 1952, 1000, 1935, 1240, 1792, 1450, 1662, 1730, 1650], [1730, 1900, 1500, 1880, 1100, 2000, 800, 2010, 630, 1980], 1000, 1965),
    ...stratum(ROCK, [1680, 928, 1720, 934, 1940, 1072, 2500, 1350, 3000, 1590, 3280, 1728], [3280, 1754, 3000, 1730, 2600, 1760, 2300, 1880, 1680, 1910], 2600, 1650),
    // The two caves of the left cliff, joined at the back.
    ...moved(3700, 500, [
      shape(AIR, [1600, 1722, 1040, 1716, 800, 1610, 720, 1575, 290, 1288, 220, 1268, 90, 1266, 90, 1060, 200, 940, 500, 915, 1000, 930, 1600, 900, 1600, 1268, 760, 1272, 740, 1290, 820, 1330, 1000, 1362, 1600, 1350], 12, 0, 40),
      // Right: a cave at the bottom, and a tunnel through the cliff.
      shape(AIR, [3000, 1722, 3000, 1370, 3300, 1350, 3700, 1360, 4100, 1420, 4600, 1435, 5100, 1420, 5700, 1440, 5700, 1716, 5170, 1728, 5000, 1700, 4900, 1700, 4720, 1735, 3760, 1722], 12, 0, 70),
      shape(AIR, [3000, 1268, 3000, 940, 3300, 912, 3700, 920, 3980, 900, 4060, 1100, 3920, 1268], 12, 0, 50),
      // The pillar: a passage at the bottom and one half way up.
      shape(ROCK, [2010, 800, 2120, 795, 2200, 768, 2330, 764, 2420, 798, 2590, 795, 2640, 820, 2560, 890, 2530, 1050, 2580, 1260, 2650, 1300, 2540, 1380, 2660, 1500, 2710, 1740, 1890, 1740, 1930, 1500, 2060, 1380, 1950, 1300, 2020, 1260, 2070, 1050, 2040, 890, 1960, 825], 16, 0, 40),
      shape(AIR, [1980, 1262, 2030, 1010, 2150, 935, 2450, 930, 2560, 1010, 2620, 1262], 10, 0, 60),
      shape(AIR, [1850, 1722, 1880, 1520, 2050, 1440, 2300, 1405, 2550, 1440, 2720, 1520, 2760, 1722], 10, 0, 70),
      // The bridges: whole on the upper left, broken everywhere else.
      girder(1480, 846, 1985, 812, 24),
      shape(ROCK, [2570, 802, 2790, 818, 2800, 836, 2680, 858, 2540, 890], 4, 0, 14),
      shape(ROCK, [3130, 824, 2990, 818, 2975, 834, 3060, 880, 3130, 930], 4, 0, 14),
      girder(1490, 1266, 1690, 1300),
      girder(1860, 1300, 1990, 1272),
      girder(2610, 1272, 2790, 1306),
      girder(2950, 1300, 3115, 1268),
      ...isle(DIRT, [675, 430, 740, 416, 860, 416, 1010, 435], 60, 0.6, 8),
      ...isle(DIRT, [1200, 440, 1290, 405, 1420, 380, 1530, 385, 1740, 430], 110, 0.4, 10),
      ...isle(ROCK, [1980, 440, 2100, 400, 2240, 410, 2400, 400, 2520, 372, 2640, 420], 130, 0.6, 12),
      ...isle(DIRT, [2830, 425, 3420, 415], 90, 0.6, 8),
      girder(3400, 424, 3640, 470),
      slab(ANCHOR, 2280, 2340, 840, 60),
      slab(ANCHOR, 2280, 2340, 1320, 60),
      slab(ANCHOR, 1000, 1070, 880, 14),
      slab(ANCHOR, 1150, 1230, 1300, 14),
      slab(ANCHOR, 3560, 3640, 868, 14),
      slab(ANCHOR, 3420, 3500, 1296, 14),
    ]),
    // Right: a gallery from the surface to the second canyon.
    shape(AIR, [8300, 1290, 8518, 1290, 8520, 1376, 8900, 1460, 9400, 1480, 9420, 1792, 9000, 1782, 8300, 1660], 10, 0, 34),
    ...stratum(ROCK, [8270, 1344, 8320, 1346, 8545, 1488, 9040, 1740, 9340, 1790], [9340, 1880, 9000, 1930, 8600, 1900, 8270, 1880], 8800, 1780),
    // The far cliff: a flight of ramps from the canyon floor to its upper gallery.
    shape(AIR, [10200, 2214, 10290, 2210, 10740, 1968, 10950, 1852, 11250, 1845, 11300, 1700, 11150, 1540, 10700, 1500, 10200, 1520], 10, 0, 34),
    ...stratum(ROCK, [10330, 1846, 10500, 1850, 10745, 1850], [10745, 1878, 10560, 1950, 10330, 1930], 10480, 1890),
    // Islands in the second canyon.
    ...isle(ROCK, [9555, 1795, 9800, 1780, 10110, 1825], 100, 0.4, 12),
    ...isle(DIRT, [9460, 1322, 9640, 1220, 9800, 1215, 10090, 1306], 170, 0.6, 12),
    // The road in the sky.
    ...isle(DIRT, [200, 655, 450, 610, 690, 615], 90, 0.4, 10),
    ...isle(ROCK, [900, 600, 1080, 500, 1200, 480, 1290, 530, 1440, 550], 110, 0.5, 12),
    girder(1420, 552, 1670, 562, 14),
    ...isle(DIRT, [1650, 552, 1900, 495, 2050, 510, 2190, 568], 70, 0.35, 10),
    ...isle(DIRT, [2400, 540, 2560, 530, 2690, 460, 2800, 500, 2990, 560], 70, 0.4, 8),
    ...isle(ROCK, [3190, 580, 3400, 535, 3600, 565], 60, 0.5, 6), ...isle(ROCK, [3790, 595, 3950, 580, 4160, 610], 60, 0.6, 8),
    ...isle(DIRT, [4360, 610, 4600, 545, 4760, 550, 4950, 580], 100, 0.4, 12),
    ...isle(DIRT, [5160, 560, 5300, 530, 5420, 440, 5530, 430, 5700, 500], 160, 0.6, 16),
    ...isle(ROCK, [5910, 485, 6100, 430, 6350, 470], 110, 0.5, 12),
    ...isle(DIRT, [6560, 495, 6800, 470, 7050, 545], 90, 0.4, 10),
    ...isle(ROCK, [7260, 560, 7500, 540, 7800, 625], 100, 0.6, 12),
    girder(7030, 546, 7280, 562, 16),
    ...isle(DIRT, [8010, 645, 8200, 540, 8310, 520, 8420, 590, 8700, 640], 200, 0.4, 18),
    ...isle(DIRT, [8910, 655, 9200, 730, 9400, 705], 90, 0.6, 10),
    ...isle(ROCK, [9610, 715, 9780, 600, 9900, 590, 10000, 660, 10150, 700], 170, 0.45, 16),
    girder(9380, 708, 9630, 716, 12),
    ...isle(DIRT, [10360, 745, 10700, 780, 10980, 860], 90, 0.4, 10),
    ...isle(ROCK, [11180, 880, 11385, 930], 60, 0.5, 6),
    curtain(2700, 1780, 1930), curtain(8150, 1880, 1960), curtain(4370, 1370, 1600),
    boulder(1310, 932, 22), boulder(4620, 1330, 22), boulder(7480, 1326, 22), boulder(2350, 2214, 28), boulder(9000, 1320, 22), boulder(10050, 2212, 26),
    slab(ANCHOR, 1300, 1380, 1060, 14),
    slab(ANCHOR, 2550, 2630, 980, 14),
    slab(ANCHOR, 8900, 8980, 1370, 14),
    slab(ANCHOR, 10700, 10780, 1370, 14),
    slab(ANCHOR, 0, 12000, 2480, 20),
  ],
  starts: [1480, 830, 1750, 2110, 3300, 800, 4660, 1660, 7100, 2110, 8880, 1210, 9700, 2110, 10590, 1195],
  extra: { 8: [450, 0, 400, 250, 450, 350, 550, 350] },
  picks: { 2: [3, 5], 3: [3, 4, 6], 4: [2, 3, 4, 5], 5: [2, 3, 4, 5, 6], 6: [1, 2, 3, 4, 5, 7], 7: [1, 2, 3, 4, 5, 6, 7] },
  // The third start from the left comes to the canyon last and the fifth begins in it: a team is not to have either to itself.
  teams: { picks: { 4: [1, 3, 5, 6], 5: [1, 2, 3, 5, 6], 6: [0, 1, 3, 5, 6, 7], 7: [0, 1, 2, 3, 5, 6, 7] }, extra: { few: [0, 200], many: [300, 0] }, live: { few: [100, 0], many: [300, 0] } },
  // Open through round 2; then a storm closes in on the canyon to the right of the pillar, where nothing hides anybody.
  ruinPlan: plan([0, 0, 500, 1200, 2050, 3000, 3950, 4850, 5600, 6150], [12000, 12000, 11500, 10850, 10050, 9250, 8450, 7700, 7150, 6800], [2500]),
};

/** The Hanging Yard: towers of open storeys that hang over nothing, a dark well between them, and riveted bridges that climb from one to the next. */
const yard: MapDef = {
  id: 'yard',
  name: 'Hanging Yard',
  w: 11300,
  h: 2760,
  ruin: 'crumble',
  pieces: [
    // Every bridge leads inward and one storey up, all at the same slope: so each has the height of a storey free above it, grown rigs
    // need no turn anywhere, and the way down is a drop. 900 wide and 360 up is as steep as it may be.
    ...tower(330, 1330, [2400, 2040, 1680], 620, 300),
    ...tower(2230, 3530, [2040, 1680, 1320], 3100, 420),
    ...tower(4430, 5130, [1680, 1320, 960], 4680, 640),
    ...tower(6030, 6930, [1680, 1320, 960, 600], 6400, 760),
    ...tower(7830, 9130, [2040, 1680, 1320], 8330, 480),
    ...tower(10030, 10970, [2400, 2040, 1680, 1320], 10650, 290),
    ...[2400, 2040, 1680].flatMap((y) => ramp(1330, y, 2230, y - 360)),
    ...[2040, 1680, 1320].flatMap((y) => ramp(3530, y, 4430, y - 360)),
    ...[2040, 1680, 1320].flatMap((y) => ramp(7830, y, 6930, y - 360)),
    ...[2400, 2040, 1680].flatMap((y) => ramp(10030, y, 9130, y - 360)),
    // In the well hangs an arch between the two lowest storeys, and a balcony reaches out over it from either side: from the roofs down onto the
    // balconies, and from there onto the arch. The last rounds are fought here, when the towers are gone. (With a platform between the
    // roofs as well, the last two sat on different levels: one match of four players in three lasted 14 rounds and more.)
    ...isle(ROCK, [5470, 1492, 5530, 1480, 5640, 1480, 5700, 1492], 120, 0.5, 5),
    ...ramp(5130, 1680, 5480, 1490), ...ramp(6030, 1680, 5690, 1490),
    ...ramp(5130, 1320, 5385, 1200), ...ramp(6030, 1320, 5785, 1204),
    girder(5125, 960, 5215, 996), girder(5945, 996, 6035, 960),
    // Hatches: a plate of iron over an opening in a floor. One shell, and there is a way down to the next storey.
    ...[[2660, 1320], [2440, 1680], [4900, 1320], [6330, 960], [6630, 1320], [8920, 1680], [8500, 1320], [1000, 2040], [10340, 2040]].flatMap(([x, y]) => hatch(x!, y!)),
    // Soil on the roofs.
    ...[[400, 1260, 1680], [2760, 3460, 1320], [4500, 5000, 960], [6150, 6800, 600], [7900, 8600, 1320], [10120, 10860, 1320]].map(([a, b, y]) => piece(DIRT, [a!, y!, b!, y!], [a!, y! + 12, a! + 60, y! + 20, b! - 60, y! + 20, b!, y! + 12])),
    // Cranes on the roofs, where nobody has to get past their masts. Loads and jibs hang on very little.
    ...crane(372, 1680, 1100, 250, 1560, 1130, 130), ...crane(6880, 600, 290, 5290, 7150, 5560, 170),
  ],
  starts: [830, 1580, 2400, 1940, 3370, 1220, 4960, 1580, 6480, 1220, 7990, 1220, 8960, 1940, 10550, 1580],
  extra: { 4: [0, 350, 450, 200], 8: [200, 0, 700, 800, 800, 700, 0, 200] },
  picks: { 2: [2, 5], 3: [1, 3, 5], 4: [1, 2, 5, 6], 5: [1, 2, 4, 5, 6], 6: [0, 1, 2, 5, 6, 7], 7: [0, 1, 2, 3, 5, 6, 7] },
  teams: { extra: { few: [0, 0], many: [0, 0] }, live: { few: [0, 0], many: [180, 0] } },
  ruinPlan: plan([0, 0, 0, 550, 1500, 2450, 3500, 4450, 4950, 5120], [11300, 11300, 11300, 10800, 9850, 8850, 7750, 6750, 6210, 6040], [2760]),
};

/** Hollow Flats: wide, nearly level land, a thin crust over caverns. The water fills them first, and then comes up through the holes. */
const hollow: MapDef = {
  id: 'hollow',
  name: 'Hollow Flats',
  w: 10600,
  h: 2900,
  ruin: 'flood',
  pieces: [
    // The whole land as it was before the caverns: only its back wall is left of it, and daylight where the sinkholes are.
    shape(ROCK, [
      -300, 1500, 620, 1500, 900, 1440, 1240, 1420, 1480, 1325, 1640, 1320, 1830, 1405, 2000, 1355, 2240, 1292, 2660, 1290, 2660, 1700, 3420, 1300, 3960, 1260, 4400, 1250, 4800, 1215, 5440, 1200, 5440, 1560, 6170, 1200, 6550, 1040, 6800, 1040, 7100, 1200,
      7910, 1580, 7910, 1220, 8300, 1225, 8450, 1250, 8860, 1210, 9100, 1255, 9400, 1420, 9700, 1470, 11100, 1470, 11100, 3200, -300, 3200,
    ], 0, 0, 30),
    piece(AIR, [-300, 900, 11100, 900], [-300, 2860, 11100, 2860]),
    // What does not give way: the floors of the caverns, the ramps up to the next piece of crust, and the butte in the middle. Every ramp
    // rises toward the butte and comes out in a sinkhole 700 wide, with the crust before it ending 330 above: grown rigs need no turn.
    // A low road runs under it all, from cavern to cavern, with a hop of 220 at each of its ends.
    shape(ROCK, [
      -300, 2020, 690, 2020, 1500, 2400, 2620, 2400, 3540, 1990, 3870, 1990, 5100, 2560, 5750, 2590, 6050, 2690, 7250, 2690, 7600, 2590, 8500, 2560, 9720, 1980, 11100, 1980, 11100, 3200, -300, 3200,
    ], 12, 0, 60),
    shape(ROCK, [
      920, 2022, 1660, 2020, 3420, 1262, 3560, 1160, 3660, 1135, 3800, 1160, 3960, 1232, 3960, 1310, 3600, 1330, 3470, 1420, 3420, 1560, 3400, 1740, 3150, 1880, 2620, 2150, 1700, 2190, 1420, 2150, 1000, 2050,
    ], 12, 0, 40),
    shape(ROCK, [
      4090, 1992, 4480, 1990, 6160, 1175, 6360, 1082, 6490, 1010, 6780, 1000, 6920, 1045, 7160, 1175, 8960, 1980, 9500, 1982, 9400, 2030, 8500, 2290, 7700, 2270, 7420, 2050, 7300, 1760, 6950, 1620, 6400, 1600, 6150, 1740,
      5980, 2020, 5800, 2260, 5300, 2330, 4900, 2250, 4240, 2040,
    ], 12, 0, 40),
    // In the heart of the butte two slabs hang over each other.
    ...isle(ROCK, [6140, 2010, 6420, 1985, 6900, 1990, 7210, 2020], 70, 0.45, 10),
    ...isle(ROCK, [6080, 2350, 6200, 2335, 6900, 2330, 7220, 2352], 70, 0.6, 10),
    // The crust: two or three shells go through it, and a bit of it stays up every 600 units.
    shape(DIRT, [
      -300, 1480, 620, 1478, 900, 1420, 1240, 1400, 1480, 1305, 1640, 1300, 1830, 1385, 2000, 1335, 2240, 1272, 2700, 1270, 2712, 1300, 2500, 1345, 2250, 1355, 2000, 1420, 1830, 1475, 1640, 1400, 1480, 1405, 1240, 1490, 900, 1510, 400, 1580, 250, 1700, 200, 1900, 220, 2140, -300, 2140,
    ], 12, 0, 40),
    shape(DIRT, [3800, 1180, 3960, 1232, 4400, 1225, 4800, 1190, 5050, 1176, 5480, 1175, 5492, 1206, 5250, 1250, 4800, 1275, 4400, 1310, 3960, 1318, 3760, 1330], 12, 0, 40),
    shape(DIRT, [
      7866, 1195, 8300, 1200, 8450, 1230, 8700, 1200, 8860, 1185, 9100, 1230, 9400, 1400, 9700, 1450, 11100, 1450, 11100, 2090, 10200, 2090, 10220, 1800, 10150, 1620, 10000, 1545, 9700, 1535, 9400, 1490, 9100, 1325, 8860, 1275, 8450, 1310, 8100, 1275, 7854, 1226,
    ], 12, 0, 40),
    ...[[500, 1525], [1150, 1446], [1800, 1418], [2420, 1302], [4080, 1262], [4700, 1230], [5280, 1206], [8040, 1228], [8680, 1236], [9280, 1380], [9920, 1488]].map(([x, y]) => slab(ANCHOR, x! - 40, x! + 40, y!, 12)),
    // Shelves in the caverns: who falls through the crust lands on them, or beside them.
    ...isle(ROCK, [370, 1745, 600, 1738, 1010, 1750], 55, 0.5, 6),
    ...isle(ROCK, [3590, 1640, 3800, 1625, 4080, 1630], 60, 0.5, 6),
    ...isle(ROCK, [9560, 1745, 9800, 1735, 10130, 1740], 55, 0.5, 6),
    // What is left of an older crust, above the one of today.
    ...isle(DIRT, [610, 1074, 800, 1058, 1330, 1060], 44, 0.4, 6),
    ...isle(DIRT, [4160, 868, 4400, 850, 4690, 862], 44, 0.6, 6),
    ...isle(DIRT, [9300, 1072, 9500, 1060, 9680, 1066], 42, 0.5, 6), ...isle(DIRT, [9830, 1062, 9980, 1056, 10130, 1070], 40, 0.5, 6),
    // Plates of iron over the gaps to the low road, until they are shot away.
    girder(3850, 1990, 4105, 1992), girder(9485, 1982, 9735, 1982), girder(675, 2020, 935, 2022),
    curtain(1250, 1450, 1640), curtain(4480, 1280, 1420), curtain(9750, 1510, 1650), curtain(5560, 2240, 2420), curtain(8050, 2240, 2430), curtain(6550, 1560, 1740),
    boulder(2050, 2400, 28), boulder(5400, 2572, 26), boulder(6900, 2690, 30), boulder(1100, 1406, 22), boulder(4560, 1212, 22), boulder(8600, 1213, 22), boulder(10030, 1450, 24), boulder(8250, 2570, 24),
    slab(ANCHOR, 6460, 6890, 1040, 26),
    slab(ANCHOR, 6150, 6230, 1330, 14),
    slab(ANCHOR, 7030, 7110, 1330, 14),
    slab(ANCHOR, 3580, 3660, 1230, 14),
    slab(ANCHOR, 1300, 1380, 2070, 14),
    slab(ANCHOR, 4380, 4460, 2040, 14),
    slab(ANCHOR, 9100, 9180, 2030, 14),
    slab(ANCHOR, 0, 10600, 2880, 20),
  ],
  starts: [370, 1380, 1480, 1920, 2455, 1170, 4345, 1890, 5260, 1080, 8050, 1100, 9240, 1880, 10370, 1350],
  extra: { 2: [250, 0], 4: [0, 200, 600, 100], 8: [0, 0, 600, 500, 650, 600, 200, 0] },
  picks: { 2: [4, 5], 3: [2, 3, 5], 4: [2, 4, 5, 6], 5: [2, 3, 4, 5, 6], 6: [1, 2, 4, 5, 6, 7], 7: [1, 2, 3, 4, 5, 6, 7] },
  teams: { picks: { 4: [3, 4, 5, 6] }, extra: { few: [300, 0], many: [500, 0] }, live: { few: [150, 0], many: [100, 0] } },
  ruinPlan: plan(Array.from({ length: 12 }, () => 0), Array.from({ length: 12 }, () => 10600), [2900, 2900, 2900, 2740, 2540, 2280, 2010, 1230, 1160, 1120, 1080, 1050]),
};

/** The maps players can choose. */
export const GAME_MAPS: readonly MapDef[] = [terraces, shelf, quarry, longgorge, yard, hollow];

/** Every map, the three test maps first. */
export const MAPS: readonly MapDef[] = [proving, terracesTest, gorge, ...GAME_MAPS];

/** A map by its id; also that of a mission (`m-` and the mission's id), which is in none of the lists. */
export function mapById(id: string): MapDef {
  for (const m of MAPS) if (m.id === id) return m;
  return missionMap(id) ?? MAPS[0]!;
}

/** The starts for a number of players as x, y pairs, one per rig, from left to right. */
export function startsFor(map: MapDef, players: number, teams = false): number[] {
  const pick = (teams ? map.teams?.picks?.[players] : undefined) ?? map.picks?.[players];
  const out: number[] = [];
  const n = pick ? pick.length : Math.min(players, map.starts.length / 2);
  for (let i = 0; i < n; i++) {
    const s = pick ? pick[i]! : i;
    out.push(map.starts[s * 2]!, map.starts[s * 2 + 1]!);
  }
  return out;
}

/** The extra money that goes with the starts for a number of players, in the same order; in a match of teams the first `west` of them belong to the western one. */
export function extraFor(map: MapDef, players: number, west = 0, live = false): number[] {
  if (west > 0 && players > 2 && map.teams) {
    const money = live ? map.teams.live : map.teams.extra;
    const [w, e] = players > 6 ? money.many : money.few;
    return Array.from({ length: players }, (_, i) => (i < west ? w : e));
  }
  return Array.from({ length: players }, (_, i) => map.extra?.[players]?.[i] ?? 0);
}
