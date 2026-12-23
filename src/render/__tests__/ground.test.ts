// The outline of the ground, and where holes show the back wall. No canvas needed.
import { describe, expect, it } from 'vitest';
import { DIRT } from '../../sim/constants';
import { mapById } from '../../sim/maps';
import { buildTerrain, carveTerrain, density, emptyTerrain, finishTerrain } from '../../sim/terrain';
import type { Terrain } from '../../sim/terrain';
import type { Carve } from '../../sim/types';
import { makeContour, traceGround } from '../contour';
import { Shelter } from '../shelter';

function blast(x: number, y: number, r: number): Carve {
  return { shape: 'blast', x, y, r, x2: x, y2: y, n: 7 };
}

/** Flat ground from y = 200 down in a world of 800 x 600 units. */
function flat(): Terrain {
  const t = emptyTerrain(800, 600);
  t.mat.fill(DIRT, 100 * t.w);
  finishTerrain(t);
  return t;
}

describe('the outline', () => {
  it('runs in closed loops along the very surface that contact uses', () => {
    const t = buildTerrain(mapById('terraces'), 3, []);
    carveTerrain(t, blast(1700, 760, 40));
    const c = traceGround(t, 700, 300, 1000, 500, makeContour());
    expect(c.loops).toBeGreaterThan(0);
    let checked = 0;
    for (let i = 0; i < c.points; i++) {
      const x = c.xs[i]!;
      const y = c.ys[i]!;
      // Points along the border of the rectangle only close the shape.
      if (x < 1404 || x > 1996 || y < 604 || y > 996) continue;
      expect(Math.abs(density(t, x, y) - 12.5)).toBeLessThan(0.6);
      checked++;
    }
    expect(checked).toBeGreaterThan(200);
    for (let l = 0; l < c.loops; l++) {
      const a = c.start[l]!;
      const b = c.start[l + 1]! - 1;
      expect(b - a).toBeGreaterThanOrEqual(2);
      // The last point is one stretch away from the first: the loop closes.
      expect(Math.abs(c.xs[a]! - c.xs[b]!) + Math.abs(c.ys[a]! - c.ys[b]!)).toBeLessThan(5);
    }
  });

  it('has the ground on its left', () => {
    const t = flat();
    const c = traceGround(t, 50, 50, 150, 150, makeContour());
    let seen = 0;
    for (let i = 1; i < c.points; i++) {
      if (Math.abs(c.ys[i]! - 200) > 2) continue;
      // Ground below: the surface is walked from right to left.
      expect(c.xs[i]!).toBeLessThan(c.xs[i - 1]!);
      seen++;
    }
    expect(seen).toBeGreaterThan(50);
  });

  it('goes on beyond the edges of the map, but not above it', () => {
    const t = flat();
    const c = traceGround(t, -20, -20, 20, 320, makeContour());
    let left = Infinity;
    let top = Infinity;
    for (let i = 0; i < c.points; i++) {
      left = Math.min(left, c.xs[i]!);
      top = Math.min(top, c.ys[i]!);
    }
    expect(left).toBeLessThan(-38);
    expect(top).toBeGreaterThan(198);
  });
});

describe('the back wall', () => {
  const wall = (s: Shelter, x: number, y: number): boolean => s.wallAt(Math.floor(y / 2) * s.t.w + Math.floor(x / 2));
  const dig = (s: Shelter, c: Carve): number => {
    let gone = 0;
    expect(carveTerrain(s.t, c)).toBe(true);
    s.update(s.t.rx0 / 2, s.t.ry0 / 2, s.t.rx1 / 2, s.t.ry1 / 2, () => gone++);
    return gone;
  };

  it('shows in a chamber under the ground, not in an open crater', () => {
    const s = new Shelter(flat(), null, 1);
    expect(dig(s, blast(200, 205, 30))).toBeGreaterThan(200);
    expect(wall(s, 200, 215)).toBe(false);
    dig(s, { ...blast(500, 330, 25) });
    expect(wall(s, 500, 330)).toBe(true);
    // Sky above the ground is never a wall.
    expect(wall(s, 500, 150)).toBe(false);
  });

  it('gives way to the sky when the roof goes', () => {
    const s = new Shelter(flat(), null, 1);
    dig(s, blast(400, 240, 12));
    expect(wall(s, 400, 240)).toBe(true);
    dig(s, blast(400, 205, 34));
    expect(wall(s, 400, 240)).toBe(false);
    // The rectangle to draw again reaches down to the old chamber's floor.
    expect(s.y1 * 2).toBeGreaterThanOrEqual(250);
  });

  it('counts the caves of a map as dug out, and matches a fresh start after many holes', () => {
    const map = mapById('terraces');
    const t = buildTerrain(map, 5, []);
    const s = new Shelter(t, map, 5);
    // Some place inside a cave, wherever the map has its caves now: 60 units of it to either side.
    let x = 0, y = 0;
    for (let cy = 100; cy < map.h - 100 && x === 0; cy += 50) {
      for (let cx = 100; cx < map.w - 100 && x === 0; cx += 20) if (wall(s, cx, cy) && wall(s, cx - 60, cy) && wall(s, cx + 60, cy)) { x = cx; y = cy; }
    }
    expect(x).toBeGreaterThan(0);
    const holes = [blast(x, y - 120, 40), blast(x, y - 65, 40), blast(x + 300, y, 58), blast(x, y + 60, 44)];
    // A hole may find its ground already fallen; then nothing changes.
    for (const c of holes) if (carveTerrain(t, c)) s.update(t.rx0 / 2, t.ry0 / 2, t.rx1 / 2, t.ry1 / 2);
    const again = new Shelter(buildTerrain(map, 5, holes), map, 5);
    expect(Buffer.compare(Buffer.from(s.bits), Buffer.from(again.bits))).toBe(0);
  });

  it('fades smoothly and stays off the open sky', () => {
    const s = new Shelter(flat(), null, 1);
    dig(s, blast(400, 330, 25));
    const out = new Uint8ClampedArray(100 * 100 * 4);
    expect(s.alpha(150, 115, 100, 100, out)).toBe(true);
    expect(out[(50 * 100 + 50) * 4 + 3]).toBe(255);
    expect(s.alpha(150, 0, 100, 60, out)).toBe(false);
  });
});
