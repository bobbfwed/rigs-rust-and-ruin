import { describe, expect, it } from 'vitest';
import { AIR, ANCHOR, DIRT, GIRDER, ROCK } from '../constants';
import { cosDeg, makeRng, rngFloat, rngRange, sinDeg } from '../fixed';
import { MAPS, mapById } from '../maps';
import { buildTerrain, carveTerrain, density, emptyTerrain, finishTerrain, groundGap, materialAt, rayGround, solidAt, surfaceBelow } from '../terrain';
import type { Terrain } from '../terrain';
import { CELL } from '../types';
import type { Carve } from '../types';

function randomCarves(t: Terrain, n: number, seed: number): Carve[] {
  const rng = makeRng(seed);
  const shapes = ['blast', 'blast', 'blast', 'scoop', 'bore', 'slot'] as const;
  const w = t.w * CELL;
  const h = t.h * CELL;
  const out: Carve[] = [];
  for (let i = 0; i < n; i++) {
    const x = rngRange(rng, 40, w - 40);
    let y = surfaceBelow(t, x, rngRange(rng, 0, h - 300));
    if (y < 0) y = h / 2;
    const shape = shapes[rngRange(rng, 0, shapes.length - 1)]!;
    // A realistic mix: mostly cannon and mortar sized, a howitzer crater every twelfth.
    const r = shape === 'slot' ? 4 : shape === 'bore' ? 7 : i % 12 === 0 ? 58 : rngRange(rng, 11, 44);
    const long = shape === 'slot' || shape === 'bore';
    const len = shape === 'slot' ? 420 : 70;
    const ux = rngFloat(rng) * 2 - 1;
    const uy = Math.sqrt(1 - ux * ux);
    out.push({ shape, x, y: Math.round(y), r, x2: long ? Math.round(x + ux * len) : x, y2: long ? Math.round(y + uy * len) : Math.round(y), n: rngRange(rng, 0, 65535) });
  }
  return out;
}

function count(t: Terrain, mat: number): number {
  let n = 0;
  for (let i = 0; i < t.mat.length; i++) if (t.mat[i] === mat) n++;
  return n;
}

describe('maps', () => {
  it('build the same ground for the same seed, and different ground for another', () => {
    const a = buildTerrain(mapById('terraces-test'), 11, []);
    const b = buildTerrain(mapById('terraces-test'), 11, []);
    const c = buildTerrain(mapById('terraces-test'), 12, []);
    expect(Buffer.from(a.mat).equals(Buffer.from(b.mat))).toBe(true);
    expect(Buffer.from(a.mat).equals(Buffer.from(c.mat))).toBe(false);
  });

  it('have every kind of ground, and a start with open sky for all eight seats', () => {
    for (const map of MAPS) {
      const t = buildTerrain(map, 3, []);
      expect(count(t, DIRT)).toBeGreaterThan(1000);
      expect(count(t, ROCK)).toBeGreaterThan(1000);
      expect(count(t, ANCHOR)).toBeGreaterThan(100);
      expect(map.starts.length).toBe(16);
      for (let s = 0; s < 8; s++) {
        const x = map.starts[s * 2]!;
        const y = map.starts[s * 2 + 1]!;
        expect(solidAt(t, x, y), `${map.id} start ${s} is in the air`).toBe(false);
        const ground = surfaceBelow(t, x, y);
        expect(ground, `${map.id} start ${s} has ground below`).toBeGreaterThan(y);
        expect(ground - y).toBeLessThan(200);
      }
    }
  });

  it('the multi-level map really has several levels with air between them', () => {
    const t = buildTerrain(mapById('terraces-test'), 3, []);
    // Going down through the middle of the first island: air, island, air, valley floor.
    const x = 1800;
    const top = surfaceBelow(t, x, 0);
    expect(top).toBeGreaterThan(700);
    expect(top).toBeLessThan(800);
    let y = top;
    while (solidAt(t, x, y)) y += 2;
    const floor = surfaceBelow(t, x, y);
    expect(floor - y).toBeGreaterThan(300);
    expect(count(t, GIRDER)).toBeGreaterThan(500);
    // And the cave under the left cliff is open.
    expect(solidAt(t, 700, 1160)).toBe(false);
    expect(solidAt(t, 700, 1000)).toBe(true);
  });

  it('give the largest map in well under the time allowed', () => {
    const map = mapById('gorge');
    expect(map.w).toBe(6400);
    expect(map.h).toBe(2000);
    buildTerrain(map, 1, []);
    const t0 = performance.now();
    buildTerrain(map, 2, []);
    expect(performance.now() - t0).toBeLessThan(10_000);
  });
});

describe('holes', () => {
  it('rebuilding from the list gives exactly the ground that making the holes one by one gave', () => {
    for (const map of MAPS) {
      const live = buildTerrain(map, 5, []);
      const carves = randomCarves(live, 70, 99);
      for (const c of carves) carveTerrain(live, c);
      const rebuilt = buildTerrain(map, 5, carves);
      expect(Buffer.from(live.mat).equals(Buffer.from(rebuilt.mat)), map.id).toBe(true);
      expect(Buffer.from(live.den).equals(Buffer.from(rebuilt.den)), map.id).toBe(true);
    }
  });

  // The real number comes from tools/sim-bench.mjs, which runs the code bundled as the game ships
  // it (about 125 ms). Under the test runner the same code is roughly three times slower, so this
  // only guards against a gross slip, also on a busy computer.
  it('rebuilding the largest map from 200 holes stays quick', () => {
    const map = mapById('gorge');
    const base = buildTerrain(map, 5, []);
    const carves = randomCarves(base, 200, 4);
    buildTerrain(map, 5, carves);
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      buildTerrain(map, 5, carves);
      best = Math.min(best, performance.now() - t0);
    }
    expect(best).toBeLessThan(10_000);
  });

  it('report a rectangle that holds every change, and never touch an anchor', () => {
    const t = buildTerrain(mapById('terraces-test'), 5, []);
    const anchors = count(t, ANCHOR);
    const carves = randomCarves(t, 80, 17);
    for (const c of carves) {
      const mat = t.mat.slice();
      const den = t.den.slice();
      const changed = carveTerrain(t, c);
      let any = false;
      for (let i = 0; i < mat.length; i++) {
        if (mat[i] === t.mat[i] && den[i] === t.den[i]) continue;
        any = true;
        const x = (i % t.w) * CELL;
        const y = Math.floor(i / t.w) * CELL;
        if (x < t.rx0 || x >= t.rx1 || y < t.ry0 || y >= t.ry1) throw new Error(`change at ${x},${y} outside ${t.rx0},${t.ry0}..${t.rx1},${t.ry1}`);
      }
      expect(any).toBe(changed);
    }
    expect(count(t, ANCHOR)).toBe(anchors);
  });

  it('leave no sliver and no needle pit behind', () => {
    const t = buildTerrain(mapById('proving'), 5, []);
    const carves = randomCarves(t, 60, 3);
    const solid = (x: number, y: number): boolean => x < 0 || y < 0 || x >= t.w || y >= t.h || t.mat[y * t.w + x] !== AIR;
    for (const c of carves) {
      if (!carveTerrain(t, c)) continue;
      // Inside the changed rectangle (less the margin for the smoothing): no ground one cell thin,
      // and no pit one cell wide (a pit has a floor; a narrow gap with air below is a chimney).
      const x0 = t.rx0 / CELL + 6, x1 = t.rx1 / CELL - 6, y0 = t.ry0 / CELL + 6, y1 = t.ry1 / CELL - 6;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const m = t.mat[y * t.w + x]!;
          if (m === ANCHOR) continue;
          if (m !== AIR) {
            expect(!solid(x - 1, y) && !solid(x + 1, y), `sliver at ${x},${y}`).toBe(false);
            expect(!solid(x, y - 1) && !solid(x, y + 1), `sliver at ${x},${y}`).toBe(false);
          } else {
            expect(x > 0 && x < t.w - 1 && solid(x - 1, y) && solid(x + 1, y) && solid(x, y + 1), `needle pit at ${x},${y}`).toBe(false);
          }
        }
      }
    }
  });

  it('are bigger in dirt than in rock, and a round crater in dirt gets sides a wheel can climb', () => {
    const t = emptyTerrain(800, 400);
    for (let y = 100; y < t.h; y++) for (let x = 0; x < t.w; x++) t.mat[y * t.w + x] = x < 200 ? DIRT : ROCK;
    for (let x = 0; x < t.w; x++) t.mat[(t.h - 1) * t.w + x] = ANCHOR;
    finishTerrain(t);
    const before = count(t, AIR);
    carveTerrain(t, { shape: 'blast', x: 200, y: 200, r: 50, x2: 200, y2: 200, n: 1 });
    const inDirt = count(t, AIR) - before;
    carveTerrain(t, { shape: 'blast', x: 600, y: 200, r: 50, x2: 600, y2: 200, n: 1 });
    const inRock = count(t, AIR) - before - inDirt;
    expect(inDirt).toBeGreaterThan(inRock * 1.8);
    // The dirt crater: nowhere along its sides does the ground rise more than 12 units in 10.
    let steepest = 0;
    for (let x = 96; x < 300; x += 2) steepest = Math.max(steepest, Math.abs(surfaceBelow(t, x + 10, 100) - surfaceBelow(t, x, 100)));
    expect(steepest).toBeLessThan(12);
    expect(surfaceBelow(t, 200, 100)).toBeGreaterThan(235);
  });

  it('the roof of a tunnel stays up although the tunnel cuts it off; a wide cave brings it down', () => {
    const t = emptyTerrain(600, 400);
    // A hill 200 wide and 150 high on a floor.
    for (let y = 0; y < t.h; y++) {
      for (let x = 0; x < t.w; x++) {
        if (y >= 190) t.mat[y * t.w + x] = ANCHOR;
        else if (y >= 150 || (x >= 100 && x < 200 && y >= 75)) t.mat[y * t.w + x] = DIRT;
      }
    }
    finishTerrain(t);
    // A thin slot right through the hill, from side to side.
    expect(carveTerrain(t, { shape: 'slot', x: 180, y: 250, r: 4, x2: 420, y2: 250, n: 9 })).toBe(true);
    expect(t.fallCells).toBe(0);
    expect(materialAt(t, 300, 250)).toBe(AIR);
    expect(materialAt(t, 300, 200)).toBe(DIRT);
    // Blasts widen part of it into a cave: the roof still rests on what is left of the slot's ends.
    let fell = 0;
    for (const x of [270, 310, 350]) {
      carveTerrain(t, { shape: 'blast', x, y: 252, r: 16, x2: x, y2: 252, n: x });
      fell += t.fallCells;
    }
    expect(fell).toBe(0);
    expect(materialAt(t, 300, 200)).toBe(DIRT);
    // Blown out from side to side there is nothing left to rest on: the top of the hill comes down.
    for (const x of [202, 232, 380, 398]) {
      carveTerrain(t, { shape: 'blast', x, y: 252, r: 16, x2: x, y2: 252, n: x });
      fell += t.fallCells;
    }
    expect(fell).toBeGreaterThan(1000);
    expect(materialAt(t, 300, 200)).toBe(AIR);
  });

  it('a crumb falls although the ground is close below it; what is bigger than a cradle rests on it', () => {
    // Walls on a floor, each shot through at its foot, so that hardly 20 units of air are left below what stood on it.
    const cut = (wide: number, high: number): Terrain => {
      const t = emptyTerrain(600, 400);
      for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) if (y >= 150) t.mat[y * t.w + x] = ANCHOR;
      for (let y = 150 - high; y < 150; y++) for (let x = 100; x < 100 + wide; x++) t.mat[y * t.w + x] = DIRT;
      finishTerrain(t);
      carveTerrain(t, { shape: 'slot', x: 180, y: 292, r: 4, x2: 480, y2: 292, n: 5 });
      return t;
    };
    // 10 units thick and 60 high, like what is left of a wall: nothing of it hangs in the air.
    const crumb = cut(5, 30);
    expect(crumb.fallCells).toBeGreaterThan(80);
    expect(materialAt(crumb, 205, 270)).toBe(AIR);
    // 80 wide and 60 high: that is a roof, and a rig can drive under it or shoot it down.
    const block = cut(40, 30);
    expect(block.fallCells).toBe(0);
    expect(materialAt(block, 240, 292)).toBe(AIR);
    expect(materialAt(block, 240, 270)).toBe(DIRT);
  });

  it('a slab cut loose from its anchor crumbles, and one still held stays', () => {
    const t = emptyTerrain(600, 400);
    // Two slabs in the air: the left one hangs on an anchor at its left end, the right one in its middle.
    for (let y = 50; y < 60; y++) {
      for (let x = 20; x < 120; x++) t.mat[y * t.w + x] = x < 26 ? ANCHOR : DIRT;
      for (let x = 160; x < 280; x++) t.mat[y * t.w + x] = x >= 215 && x < 225 ? ANCHOR : ROCK;
    }
    finishTerrain(t);
    const slabCells = count(t, DIRT);
    expect(carveTerrain(t, { shape: 'blast', x: 130, y: 110, r: 14, x2: 130, y2: 110, n: 3 })).toBe(true);
    // Everything to the right of the cut fell; the part on the anchor is still there.
    expect(t.fallCells).toBeGreaterThan(200);
    expect(t.fallCount).toBeGreaterThan(0);
    expect(materialAt(t, 200, 110)).toBe(AIR);
    expect(materialAt(t, 70, 110)).toBe(DIRT);
    expect(materialAt(t, 44, 110)).toBe(ANCHOR);
    expect(count(t, DIRT)).toBeLessThan(slabCells - 200);
    // The changed rectangle reaches to the far end of the piece that fell.
    expect(t.rx1).toBeGreaterThanOrEqual(238);
    // The other slab is cut next to its anchor: the loose end falls, the anchored part holds.
    carveTerrain(t, { shape: 'blast', x: 490, y: 110, r: 26, x2: 490, y2: 110, n: 3 });
    expect(materialAt(t, 540, 110)).toBe(AIR);
    expect(materialAt(t, 440, 110)).toBe(ANCHOR);
    expect(materialAt(t, 380, 110)).toBe(ROCK);
  });
});

describe('contact with the ground', () => {
  it('the smoothed surface of flat ground is exactly where the cells end, with an upright normal', () => {
    const t = emptyTerrain(200, 200);
    for (let y = 50; y < t.h; y++) for (let x = 0; x < t.w; x++) t.mat[y * t.w + x] = DIRT;
    finishTerrain(t);
    expect(surfaceBelow(t, 100, 20)).toBeCloseTo(100, 1);
    expect(density(t, 100, 100)).toBeCloseTo(12.5, 6);
    expect(t.gx).toBeCloseTo(0, 9);
    expect(t.gy).toBeCloseTo(2.5, 6);
    expect(density(t, 100, 98)).toBeCloseTo(7.5, 6);
    expect(density(t, 100, 60)).toBe(0);
  });

  it('a slope built of square cells has a normal that hardly wobbles', () => {
    const t = buildTerrain(mapById('proving'), 5, []);
    // The 35 degree ramp runs from x = 700 to 900.
    let lo = Infinity;
    let hi = -Infinity;
    for (let x = 730; x < 870; x += 1.37) {
      const y = surfaceBelow(t, x, 400);
      density(t, x, y);
      const tilt = -t.gx / t.gy;
      lo = Math.min(lo, tilt);
      hi = Math.max(hi, tilt);
    }
    // tan(35 degrees) is 0.70; the ground rises to the right, so the surface runs at -0.70.
    expect(lo).toBeGreaterThan(-0.81);
    expect(hi).toBeLessThan(-0.59);
  });

  it('never claims the ground is further away than it is, and rays find it', () => {
    const t = buildTerrain(mapById('terraces-test'), 5, []);
    const rng = makeRng(8);
    for (let i = 0; i < 3000; i++) {
      const x = rngRange(rng, -100, 4900);
      const y = rngRange(rng, -100, 1700);
      const gap = groundGap(t, x, y);
      if (gap <= 0) continue;
      // Step out in eight directions: no ground before the promised distance.
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] as const) {
        for (let d = 0; d < gap; d += 3) {
          if (materialAt(t, x + dx * d, y + dy * d) !== AIR) throw new Error(`ground ${d} from ${x},${y}, promised ${gap}`);
        }
      }
    }
    const hit = rayGround(t, 2400, 0, 2400, 1600);
    expect(hit).toBeGreaterThan(0.2);
    expect(solidAt(t, 2400, hit * 1600 + 2)).toBe(true);
    expect(solidAt(t, 2400, hit * 1600 - 3)).toBe(false);
    expect(rayGround(t, 100, 100, 4700, 100)).toBe(-1);
  });
});

describe('a slot shot flat into the ground', () => {
  const slab = (top: number[]): Terrain => buildTerrain({ id: 'x', name: '', w: 1200, h: 600, ruin: 'none', starts: [], pieces: [{ mat: ROCK, top, bottom: [0, 600, 1200, 600], rough: 0, skin: 0 }] }, 1, []);
  it('has no tunnel mouth under a thin crust: the roof sinks in, and the ground only sags', () => {
    const t = slab([0, 300, 1200, 300]);
    carveTerrain(t, { shape: 'slot', x: 400, y: 299, r: 4, x2: 813, y2: 372, n: 7 });
    let deepest = 0;
    let steep = 0;
    for (let x = 340; x < 800; x += 2) {
      const y = surfaceBelow(t, x, 200);
      deepest = Math.max(deepest, y - 300);
      steep = Math.max(steep, Math.abs(surfaceBelow(t, x + 8, 200) - y) / 8);
      // Nothing hollow right under the surface.
      expect(solidAt(t, x, y + 8), `x ${x}`).toBe(true);
    }
    expect(deepest).toBeGreaterThan(4);
    expect(deepest).toBeLessThan(16);
    expect(steep).toBeLessThan(1.3);
    // Further in, under enough ground, it is there.
    expect(solidAt(t, 700, 352)).toBe(false);
    expect(solidAt(t, 700, 320)).toBe(true);
  });
  it('still goes right through a ridge and leaves what stands above it', () => {
    const t = slab([0, 400, 500, 400, 510, 250, 640, 250, 650, 400, 1200, 400]);
    carveTerrain(t, { shape: 'slot', x: 490, y: 340, r: 4, x2: 900, y2: 340, n: 7 });
    // (The first few units of a steep face are thin ground, too.)
    for (let x = 520; x < 632; x += 6) expect(materialAt(t, x, 340), `x ${x}`).toBe(AIR);
    expect(surfaceBelow(t, 575, 200)).toBeCloseTo(250, -1);
  });
});

describe('holes one by one, and all at once from the list', () => {
  it('give the same ground on every map, cell by cell, material and density: many holes of every kind, on slopes, too', () => {
    for (const map of MAPS) {
      for (const seed of [101, 7]) {
        const kept = buildTerrain(map, seed, []);
        const rng = makeRng(seed * 13 + map.w);
        const carves: Carve[] = [];
        for (let i = 0; i < 90; i++) {
          const x = rngRange(rng, 20, map.w - 20);
          const y = surfaceBelow(kept, x, rngRange(rng, 0, map.h - 200));
          if (y < 0) continue;
          // Half of them slots, as flat as a railgun shoots and as steep as an overcharged Core.
          const kind = i % 2 === 0 ? 'slot' : (['blast', 'scoop', 'bore', 'blast'] as const)[(i >> 1) % 4]!;
          const r = kind === 'slot' ? [4, 7, 8][rngRange(rng, 0, 2)]! : kind === 'bore' ? 7 : [5, 11, 18, 44, 58][rngRange(rng, 0, 4)]!;
          const long = kind === 'slot' || kind === 'bore';
          const angle = rngRange(rng, -25, 205);
          const len = kind === 'slot' ? rngRange(rng, 60, 420) : 70;
          const c: Carve = { shape: kind, x, y: Math.round(y), r, x2: long ? Math.round(x + cosDeg(angle) * len) : x, y2: long ? Math.round(y + sinDeg(angle) * len) : Math.round(y), n: rngRange(rng, 0, 65535) };
          if (carveTerrain(kept, c)) carves.push(c);
        }
        expect(carves.length).toBeGreaterThan(40);
        const again = buildTerrain(map, seed, carves);
        for (const what of ['mat', 'den'] as const) {
          let n = 0;
          let at = -1;
          for (let i = 0; i < kept.mat.length; i++) if (kept[what][i] !== again[what][i]) { n++; if (at < 0) at = i; }
          expect(n, `${map.id} seed ${seed}: ${what} differs, first at ${(at % kept.w) * CELL}, ${Math.floor(at / kept.w) * CELL}`).toBe(0);
        }
      }
    }
  }, 120000);
});
