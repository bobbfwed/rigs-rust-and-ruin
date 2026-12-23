// The ground of a match. On top of terrain.ts: ground that has broken off along a whole side (maps that
// crumble), and a small store of finished grounds, because a battle, its rehearsals and the aiming paths
// of one round all stand on the same one.

import { AIR, RUBBLE_MAX } from './constants';
import { hashInt, makeHasher, noise1 } from './fixed';
import { mapById } from './maps';
import { buildTerrain, carveTerrain, finishTerrain } from './terrain';
import type { Terrain } from './terrain';
import { CELL } from './types';
import type { Carve } from './types';

/**
 * Lets all ground between a side of the map and a ragged line near x2 fall away. Never takes anything
 * inside x2. Fills in the changed rectangle and the fallen ground the way carveTerrain does.
 */
export function fallAway(t: Terrain, c: Carve): boolean {
  const { w, h, mat, den } = t;
  const left = c.x2 >= c.x;
  t.fallCells = 0;
  t.fallCount = 0;
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let cy = 0; cy < h; cy++) {
    const y = cy * CELL;
    // The line of the break is the same shape every time, so each piece fits the one before.
    const wobble = 14 + 9 * noise1(y / 70, c.n) + 5 * noise1(y / 19, c.n + 1);
    const from = left ? 0 : Math.max(0, Math.ceil((c.x2 + wobble) / CELL));
    const to = left ? Math.min(w, Math.floor((c.x2 - wobble) / CELL)) : w;
    const row = cy * w;
    for (let cx = from; cx < to; cx++) {
      if (mat[row + cx] === AIR) continue;
      mat[row + cx] = AIR;
      if (cx < x0) x0 = cx;
      if (cx >= x1) x1 = cx + 1;
      if (cy < y0) y0 = cy;
      y1 = cy + 1;
      if (t.fallCells % 61 === 0) {
        const k = Math.floor(t.fallCells / 61) % RUBBLE_MAX;
        t.fallX[k] = (cx + 0.5) * CELL;
        t.fallY[k] = (cy + 0.5) * CELL;
        if (k >= t.fallCount) t.fallCount = k + 1;
      }
      t.fallCells++;
    }
  }
  if (t.fallCells === 0) return false;
  t.holes++;
  x0 = Math.max(0, x0 - 2);
  y0 = Math.max(0, y0 - 2);
  x1 = Math.min(w, x1 + 2);
  y1 = Math.min(h, y1 + 2);
  // The smoothed density again: solid cells among the 5 x 5 around each cell.
  for (let cy = y0; cy < y1; cy++) {
    for (let cx = x0; cx < x1; cx++) {
      let n = 0;
      if (den[cy * w + cx] !== 0) {
        for (let yy = Math.max(0, cy - 2); yy <= cy + 2 && yy < h; yy++) {
          for (let xx = Math.max(0, cx - 2); xx <= cx + 2 && xx < w; xx++) if (mat[yy * w + xx] !== AIR) n++;
        }
      }
      den[cy * w + cx] = n;
    }
  }
  t.rx0 = x0 * CELL;
  t.ry0 = y0 * CELL;
  t.rx1 = x1 * CELL;
  t.ry1 = y1 * CELL;
  return true;
}

/** The ground of a map with every hole made in order, broken-off sides included. */
export function buildGround(mapId: string, seed: number, carves: readonly Carve[]): Terrain {
  const first = carves.findIndex((c) => c.shape === 'fall');
  const t = buildTerrain(mapById(mapId), seed, first < 0 ? carves : carves.slice(0, first));
  if (first < 0) return t;
  for (let i = first; i < carves.length; i++) {
    const c = carves[i]!;
    if (c.shape === 'fall') fallAway(t, c);
    else carveTerrain(t, c);
  }
  finishTerrain(t);
  return t;
}

/** A copy whose holes do not show in the original. (Work arrays that are empty between calls are shared.) */
export function copyGround(t: Terrain): Terrain {
  return { ...t, mat: t.mat.slice(), den: t.den.slice(), far: t.far.slice(), fallX: new Float64Array(RUBBLE_MAX), fallY: new Float64Array(RUBBLE_MAX) };
}

interface Kept { key: string; ground: Terrain }
const kept: Kept[] = [];
const KEEP = 2;

function keyOf(map: string, seed: number, carves: readonly Carve[]): string {
  const h = makeHasher();
  for (const c of carves) {
    hashInt(h, c.shape.charCodeAt(0) * 256 + c.shape.charCodeAt(1));
    hashInt(h, c.x); hashInt(h, c.y); hashInt(h, c.x2); hashInt(h, c.y2);
    hashInt(h, Math.round(c.r * 16)); hashInt(h, c.n);
  }
  return `${map}/${seed}/${carves.length}/${h.a}/${h.b}`;
}

/** The ground of a state, built once and then remembered. Read only: take a copy to make holes in it. */
export function groundOf(state: { map: string; seed: number; carves: readonly Carve[] }): Terrain {
  const key = keyOf(state.map, state.seed, state.carves);
  const at = kept.findIndex((k) => k.key === key);
  if (at >= 0) {
    const hit = kept.splice(at, 1)[0]!;
    kept.push(hit);
    return hit.ground;
  }
  const ground = buildGround(state.map, state.seed, state.carves);
  kept.push({ key, ground });
  if (kept.length > KEEP) kept.shift();
  return ground;
}

/** Hands in the ground at the end of a battle, which is what the next state's list of holes would build. */
export function keepGround(state: { map: string; seed: number; carves: readonly Carve[] }, t: Terrain): void {
  finishTerrain(t);
  const key = keyOf(state.map, state.seed, state.carves);
  if (kept.some((k) => k.key === key)) return;
  kept.push({ key, ground: t });
  if (kept.length > KEEP) kept.shift();
}
