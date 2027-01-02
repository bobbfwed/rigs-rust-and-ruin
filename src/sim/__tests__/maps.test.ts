import { describe, expect, it } from 'vitest';
import { AIR, ANCHOR, DIRT, GIRDER, GLOW_SIGHT, ROCK, SHELLS, SIGHT } from '../constants';
import { makeRng, rngFloat, rngRange } from '../fixed';
import { GAME_MAPS, MAPS, mapById, startsFor } from '../maps';
import { addRig, createWorld, hop, setControls, step } from '../physics';
import { near } from '../sight';
import { starterRig } from '../presets';
import { buildTerrain, rayGround, solidAt, surfaceBelow } from '../terrain';
import type { MapDef, MapPiece, Terrain } from '../terrain';
import { CELL } from '../types';
import type { Carve } from '../types';

const SEEDS = [1, 7, 99];
const COUNTS = [2, 3, 4, 5, 6, 7, 8];
const grounds = new Map<string, Terrain>();
/** The untouched ground of a map; tests that change it build their own. */
function ground(map: MapDef, seed: number): Terrain {
  const key = `${map.id}/${seed}`;
  let t = grounds.get(key);
  if (!t) grounds.set(key, (t = buildTerrain(map, seed, [])));
  return t;
}

/** Holes of mixed weapons where shells from above land, between x0 and x1. */
function randomHoles(t: Terrain, n: number, seed: number, x0: number, x1: number): Carve[] {
  const rng = makeRng(seed);
  const kinds = ['cannon', 'cannon', 'cannon', 'mortar', 'mortar', 'drill', 'rail', 'bomblet', 'howitzer'];
  const out: Carve[] = [];
  for (let i = 0; out.length < n && i < n * 60; i++) {
    const x = rngRange(rng, x0, x1);
    const from = rngRange(rng, 0, t.h * CELL - 200);
    if (solidAt(t, x, from)) continue;
    const y = Math.round(surfaceBelow(t, x, from));
    if (y < 0) continue;
    const kind = kinds[rngRange(rng, 0, kinds.length - 1)]!;
    const row = SHELLS.find((s) => s.id === kind)!;
    const long = row.carve === 'bore' || row.carve === 'slot';
    const ux = row.carve === 'slot' ? (rngFloat(rng) < 0.5 ? -0.97 : 0.97) : (rngFloat(rng) - 0.5) * 1.4;
    const uy = Math.sqrt(1 - ux * ux);
    const x2 = long ? Math.round(x + ux * row.carveLen) : x;
    const y2 = long ? Math.round(y + uy * row.carveLen) : y;
    out.push({ shape: row.carve as Carve['shape'], x, y, r: row.carveR, x2, y2, n: i });
    if (row.chamberR > 0) out.push({ shape: 'blast', x: x2, y: y2, r: row.chamberR, x2, y2, n: i + 7 });
  }
  return out;
}

/** Units of width between x0 and x1 where a small rig can stand on nearly level ground above `floor`. */
function standable(t: Terrain, x0: number, x1: number, floor: number): number {
  let wide = 0;
  for (let x = Math.ceil(x0) + 10; x < x1 - 10; x += 20) {
    let y = 0;
    for (;;) {
      const top = surfaceBelow(t, x, y);
      if (top < 0 || top >= floor) break;
      // Free for 90 units upward, and not steeper than a wheel climbs.
      const free = top - y >= 90;
      const l = surfaceBelow(t, x - 20, top - 45);
      const r = surfaceBelow(t, x + 20, top - 45);
      if (free && l > 0 && r > 0 && Math.abs(l - r) < 32) {
        wide += 20;
        break;
      }
      y = top + 2;
      while (y < floor && solidAt(t, x, y)) y += 4;
    }
  }
  return wide;
}

/** How many storeys a small rig can stand on, one above the other, at x. */
function storeys(t: Terrain, x: number): number {
  let n = 0;
  let y = 0;
  for (;;) {
    const top = surfaceBelow(t, x, y);
    if (top < 0) return n;
    if (top - y >= 90) n++;
    y = top + 2;
    while (y < t.h * CELL && solidAt(t, x, y)) y += 4;
  }
}

describe('the maps of the game', () => {
  it('are the six of the plan, each with its own ruin (the long gorge has a late storm), new ones at the end', () => {
    expect(GAME_MAPS.map((m) => `${m.id} ${m.ruin}`)).toEqual(['terraces storm', 'shelf crumble', 'quarry flood', 'longgorge storm', 'yard crumble', 'hollow flood']);
    expect(new Set(MAPS.map((m) => m.id)).size).toBe(MAPS.length);
    for (const m of MAPS) expect(mapById(m.id)).toBe(m);
  });

  it('are several screens wide and stack at least four storeys in many places, with no long empty stretch', () => {
    for (const map of GAME_MAPS) {
      expect(map.w).toBeGreaterThanOrEqual(9000);
      expect(map.w).toBeLessThanOrEqual(12000);
      expect(map.h).toBeGreaterThanOrEqual(2400);
      expect(map.h).toBeLessThanOrEqual(3600);
      const t = ground(map, 7);
      let four = 0;
      let empty = 0;
      let columns = 0;
      for (let x = 50; x < map.w; x += 100) {
        const n = storeys(t, x);
        columns++;
        if (n >= 4) four++;
        empty = n === 0 ? empty + 1 : 0;
        expect(empty, `${map.id} is empty at ${x}`).toBeLessThan(5);
      }
      expect(four / columns, `${map.id}: share with four storeys`).toBeGreaterThan(0.25);
    }
  });

  it('have dirt, rock, girders and anchors', () => {
    for (const map of GAME_MAPS) {
      const t = ground(map, 7);
      const n = [0, 0, 0, 0, 0];
      for (let i = 0; i < t.mat.length; i++) n[t.mat[i]!]!++;
      for (const mat of [DIRT, ROCK, GIRDER, ANCHOR]) expect(n[mat], `${map.id} material ${mat}`).toBeGreaterThan(400);
    }
  });
});

describe('the starts', () => {
  it('are as many as there are players, far apart, and on different levels', () => {
    for (const map of GAME_MAPS) {
      const t = ground(map, 7);
      for (const teams of [false, true]) for (const n of COUNTS) {
        const s = startsFor(map, n, teams);
        expect(s.length, `${map.id} for ${n}`).toBe(n * 2);
        const least = n <= 3 ? 2000 : 1200;
        // Fewer players start closer to each other.
        expect(s[n * 2 - 2]! - s[0]!, `${map.id} for ${n}: from the first to the last`).toBeLessThan(n <= 3 ? 5600 : n <= 5 ? 8000 : 10500);
        let hi = Infinity;
        let lo = -Infinity;
        for (let i = 0; i < n; i++) {
          const yi = surfaceBelow(t, s[i * 2]!, s[i * 2 + 1]!);
          hi = Math.min(hi, yi);
          lo = Math.max(lo, yi);
          for (let j = 0; j < i; j++) {
            const dx = s[i * 2]! - s[j * 2]!;
            const dy = yi - surfaceBelow(t, s[j * 2]!, s[j * 2 + 1]!);
            expect(Math.sqrt(dx * dx + dy * dy), `${map.id} for ${n}: ${i} and ${j}`).toBeGreaterThan(least);
          }
        }
        if (n > 2) expect(lo - hi, `${map.id} for ${n}: levels`).toBeGreaterThan(200);
      }
    }
  });

  it('are hidden from each other by the ground wherever a shot could be seen', () => {
    for (const map of GAME_MAPS) {
      const t = ground(map, 7);
      for (const teams of [false, true]) for (const n of COUNTS) {
        const s = startsFor(map, n, teams);
        const eye = (i: number): number => surfaceBelow(t, s[i * 2]!, s[i * 2 + 1]!) - 60;
        // (Farther apart than a flash is seen, open air between them gives nobody away.)
        const far = (i: number, j: number): boolean => !near(s[i * 2]!, eye(i), s[j * 2]!, eye(j), SIGHT * GLOW_SIGHT);
        for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (!far(i, j)) expect(rayGround(t, s[i * 2]!, eye(i), s[j * 2]!, eye(j)), `${map.id} for ${n}: ${i} and ${j}`).toBeGreaterThan(0);
      }
    }
  });

  it('stand on level ground with room for a rig of 300 x 300, clear of the ruin until round 4', () => {
    for (const map of GAME_MAPS) {
      const early = map.ruinPlan![Math.min(3, map.ruinPlan!.length - 1)]!;
      for (const seed of SEEDS) {
        const t = ground(map, seed);
        for (let s = 0; s < 8; s++) {
          const name = `${map.id} start ${s + 1} seed ${seed}`;
          const x = map.starts[s * 2]!;
          const y0 = map.starts[s * 2 + 1]!;
          expect(solidAt(t, x, y0), `${name} is in the air`).toBe(false);
          const y = surfaceBelow(t, x, y0);
          expect(y - y0, `${name} is just above the ground`).toBeGreaterThan(20);
          expect(y - y0, `${name} is just above the ground`).toBeLessThan(180);
          for (let dx = -150; dx <= 150; dx += 10) {
            const at = surfaceBelow(t, x + dx, y - 100);
            const slack = Math.abs(dx) <= 50 ? 10 : 45;
            expect(Math.abs(at - y), `${name} is level at ${dx}`).toBeLessThan(slack);
            for (let up = 50; up <= 300; up += 10) if (solidAt(t, x + dx, y - up)) throw new Error(`${name}: ground in the way at ${dx}, ${up} up`);
          }
          expect(x - early.left, `${name} from the left edge`).toBeGreaterThan(200);
          expect(early.right - x, `${name} from the right edge`).toBeGreaterThan(200);
          expect(early.floor - y, `${name} above the water`).toBeGreaterThan(20);
        }
      }
    }
  });

  it('hold a starter rig, which can drive or hop away to both sides', () => {
    for (const map of GAME_MAPS) {
      for (const seed of SEEDS.slice(0, 2)) {
        const t = ground(map, seed);
        for (const dir of [-1, 1]) {
          const w = createWorld({ terrain: t });
          const x0: number[] = [];
          for (let s = 0; s < 8; s++) {
            const x = map.starts[s * 2]!;
            addRig(w, starterRig(s, x, Math.round(surfaceBelow(t, x, map.starts[s * 2 + 1]!)) - 41));
          }
          const y0 = Array.from({ length: 8 }, (_, s) => w.jy[w.rigCore[s]!]!);
          for (let i = 0; i < 120; i++) step(w);
          for (let s = 0; s < 8; s++) {
            const core = w.rigCore[s]!;
            x0.push(w.jx[core]!);
            expect(Math.abs(w.jx[core]! - map.starts[s * 2]!), `${map.id} start ${s + 1} seed ${seed} slides`).toBeLessThan(15);
            expect(Math.abs(w.jy[core]! - y0[s]!), `${map.id} start ${s + 1} seed ${seed} falls`).toBeLessThan(15);
          }
          for (let s = 0; s < 8; s++) setControls(w, s, dir, false);
          const far = new Array<number>(8).fill(0);
          for (let i = 0; i < 300; i++) {
            // A hop after two and after four seconds, for whatever is in the way.
            if (i === 120 || i === 240) for (let s = 0; s < 8; s++) hop(w, s, dir > 0 ? 60 : 120, 100);
            step(w);
            for (let s = 0; s < 8; s++) far[s] = Math.max(far[s]!, (w.jx[w.rigCore[s]!]! - x0[s]!) * dir);
          }
          far.forEach((d, s) => expect(d, `${map.id} start ${s + 1} seed ${seed} toward ${dir}`).toBeGreaterThan(100));
        }
      }
    }
  }, 60000);
});

describe('the safe areas', () => {
  it('leave the whole map for two rounds, then only shrink, to about half by round 6 or 7 and 900 to 1200 in the end', () => {
    for (const map of GAME_MAPS) {
      const plan = map.ruinPlan!;
      expect(plan[0]!.left).toBe(0);
      expect(plan[0]!.right).toBe(map.w);
      for (let r = 1; r < plan.length; r++) {
        expect(plan[r]!.left).toBeGreaterThanOrEqual(plan[r - 1]!.left);
        expect(plan[r]!.right).toBeLessThanOrEqual(plan[r - 1]!.right);
        expect(plan[r]!.floor).toBeLessThanOrEqual(plan[r - 1]!.floor);
        // Never faster than a starter rig can drive away from it in one battle.
        expect(plan[r]!.left - plan[r - 1]!.left).toBeLessThanOrEqual(1400);
        expect(plan[r - 1]!.right - plan[r]!.right).toBeLessThanOrEqual(1400);
      }
      if (map.ruin === 'none') continue;
      expect(plan[1]).toEqual(plan[0]);
      const last = plan[plan.length - 1]!;
      if (map.ruin === 'storm' || map.ruin === 'crumble') {
        const half = 5;
        expect((plan[half]!.right - plan[half]!.left) / map.w).toBeGreaterThan(0.45);
        expect((plan[half]!.right - plan[half]!.left) / map.w).toBeLessThan(0.6);
        // (The two storm maps end narrower: on several storeys a few rigs could sit it out for rounds.)
        expect(last.right - last.left).toBeGreaterThanOrEqual(map.ruin === 'storm' ? 600 : 900);
        expect(last.right - last.left).toBeLessThanOrEqual(1200);
      }
      if (map.ruin === 'flood') {
        // On the map that floods it is the dry ground that ends that wide.
        const t = ground(map, 7);
        const dry = standable(t, 0, map.w, last.floor);
        expect(dry).toBeGreaterThanOrEqual(900);
        expect(dry).toBeLessThanOrEqual(1200);
        const half = standable(t, 0, map.w, plan[7]!.floor) / standable(t, 0, map.w, map.h);
        expect(half).toBeGreaterThan(0.4);
        expect(half).toBeLessThan(0.6);
      }
    }
  });

  it('always hold ground to stand on, whatever the seed', () => {
    for (const map of GAME_MAPS) {
      for (const seed of SEEDS) {
        const t = ground(map, seed);
        map.ruinPlan!.forEach((a, r) => {
          expect(standable(t, a.left, a.right, a.floor), `${map.id} seed ${seed} round ${r + 1}`).toBeGreaterThan(550);
        });
      }
    }
  });

  it('keep ground to stand on in the middle after 100 holes that all fell there', () => {
    for (const map of GAME_MAPS) {
      const last = map.ruinPlan![map.ruinPlan!.length - 1]!;
      const open = map.ruin === 'none' || map.ruin === 'flood';
      const mid = { longgorge: 6000, hollow: 6660 }[map.id] ?? 4580;
      const x0 = open ? mid - 420 : last.left;
      const x1 = open ? mid + 420 : last.right;
      for (const seed of SEEDS) {
        const t = ground(map, seed);
        const after = buildTerrain(map, seed, randomHoles(t, 100, seed + 40, x0 - 150, x1 + 150));
        expect(standable(after, x0, x1, last.floor), `${map.id} seed ${seed}`).toBeGreaterThan(300);
      }
    }
  });
});

describe('closed shapes', () => {
  const def = (pieces: MapPiece[]): MapDef => ({ id: 'x', name: 'x', w: 400, h: 400, ruin: 'none', pieces, starts: [] });
  const square = (extra: Partial<MapPiece>): MapPiece => ({ mat: DIRT, top: [0, 0, 400, 0], bottom: [0, 0, 400, 0], rough: 0, skin: 0, outline: [100, 100, 300, 100, 300, 300, 100, 300], ...extra });
  const cells = (t: Terrain): number => t.mat.reduce((n, m) => n + (m === AIR ? 0 : 1), 0);

  it('fill exactly their inside, whichever way round they are drawn', () => {
    const a = buildTerrain(def([square({})]), 1, []);
    expect(cells(a)).toBe(100 * 100);
    expect(surfaceBelow(a, 200, 0)).toBeCloseTo(100, 1);
    const b = buildTerrain(def([square({ outline: [100, 300, 300, 300, 300, 100, 100, 100] })]), 1, []);
    expect(Buffer.from(a.mat).equals(Buffer.from(b.mat))).toBe(true);
  });

  it('can have round corners, openings, rock below the skin, and overhangs', () => {
    const t = buildTerrain(def([square({ round: 60, skin: 40, holes: [[150, 180, 250, 180, 250, 240, 150, 240]] })]), 1, []);
    expect(solidAt(t, 104, 104)).toBe(false);
    expect(solidAt(t, 200, 104)).toBe(true);
    expect(solidAt(t, 200, 210)).toBe(false);
    expect(t.mat[60 * t.w + 100]).toBe(DIRT);
    expect(t.mat[84 * t.w + 100]).toBe(ROCK);
    // A hook: solid above, open below, solid again.
    const hook = buildTerrain(def([square({ outline: [100, 100, 300, 100, 300, 150, 160, 150, 160, 250, 300, 250, 300, 300, 100, 300] })]), 1, []);
    expect(solidAt(hook, 250, 125)).toBe(true);
    expect(solidAt(hook, 250, 200)).toBe(false);
    expect(solidAt(hook, 250, 275)).toBe(true);
  });

  it('cut caves out of AIR but leave anchors, and paint nothing without a width', () => {
    const cave = square({ mat: AIR, outline: [140, 140, 260, 140, 260, 260, 140, 260] });
    const anchor: MapPiece = { mat: ANCHOR, top: [190, 190, 210, 190], bottom: [190, 210, 210, 210], rough: 0, skin: 0 };
    const t = buildTerrain(def([square({}), anchor, cave]), 1, []);
    expect(solidAt(t, 160, 160)).toBe(false);
    expect(t.mat[100 * t.w + 100]).toBe(ANCHOR);
    const none = [0, 0, 0, 0];
    expect(cells(buildTerrain(def([square({}), { ...cave, top: none, bottom: none }]), 1, []))).toBe(100 * 100);
  });
});
