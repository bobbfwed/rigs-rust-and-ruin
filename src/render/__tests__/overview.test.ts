// The look at the whole map when a mission is opened: it stands still until the ground for the way is made, and nothing is made on the way.
import { beforeAll, describe, expect, it } from 'vitest';
import { mapById } from '../../sim/maps';
import { buildTerrain } from '../../sim/terrain';
import { Camera } from '../camera';
import { Ground, SCALES, TILE_PX, levelFor } from '../ground';
import type { Look } from '../ground';
import { installFakeDom } from './fakeCanvas';

beforeAll(installFakeDom);

function camera(): Camera {
  const c = new Camera();
  c.setView(1258, 1117);
  c.setBounds(0, -400, 3000, 1000, 9);
  c.padL = 230; c.padT = 80; c.padB = 70; c.padR = 8;
  c.overview(300, 800);
  // As the screen does it: the rig becomes the target, and then the picture would jump there.
  c.lookAt(260, 560, 2.8);
  c.snap();
  return c;
}

describe('the camera', () => {
  it('shows all of the map clear of the panels, until it is led on', () => {
    const c = camera();
    for (let i = 0; i < 50; i++) { c.lead(0); c.update(1 / 60); }
    expect(c.toScreenX(0)).toBeCloseTo(230, 3);
    expect(c.toScreenX(3000)).toBeCloseTo(1250, 3);
    expect(c.toScreenY(300)).toBeGreaterThanOrEqual(80);
    expect(c.toScreenY(800)).toBeLessThanOrEqual(1117 - 70);
    // The panels have changed: so does the view.
    c.padL = 8; c.lead(0);
    expect(c.toScreenX(0)).toBeCloseTo(8, 3);
  });

  it('comes to the rig in one soft zoom about one point, and exactly', () => {
    const c = camera(), n = 100;
    c.lead(0);
    let k = c.k;
    // The point that stays where it is follows from the two ends of the way.
    const still = (c.x * c.k - c.tx * c.tk) / (c.k - c.tk), there = c.toScreenX(still);
    for (let i = 1; i <= n; i++) {
      c.lead(i / n); c.update(1 / 60);
      expect(c.k).toBeGreaterThanOrEqual(k);
      expect(c.k / k).toBeLessThan(1.06);
      expect(c.toScreenX(still)).toBeCloseTo(there, 3);
      k = c.k;
    }
    expect([c.x, c.y, c.k]).toEqual([c.tx, c.ty, c.tk]);
  });

  it('glides on by itself when nobody leads it any more, and a later jump is a jump', () => {
    const c = camera();
    c.lead(0); c.update(1 / 60);
    expect(c.held).toBe(true);
    c.update(1 / 60);
    expect(c.held).toBe(false);
    for (let i = 0; i < 300; i++) c.update(1 / 60);
    expect(c.k).toBeCloseTo(2.8, 3);
    const d = camera();
    d.snap();
    expect([d.held, d.k]).toEqual([false, 2.8]);
  });
});

it('the ground for the way is made while the picture stands; on the way not a piece, and no gap in the picture', () => {
  const map = mapById('terraces'), g = new Ground(buildTerrain(map, 3, []), map, 3, []), c = new Camera();
  g.keep = 44;
  g.makeCoarse();
  c.setView(1258, 1117);
  c.setBounds(0, -600, map.w, map.h, 9);
  c.overview(500, 900);
  c.lookAt(2300, 760, 2.8);
  c.snap();
  const box = (x: number, y: number, k: number): Look => ({ x0: x - 629 / k, x1: x + 629 / k, y0: y - 558 / k, y1: y + 558 / k, k });
  let pieces = 0;
  const inner = g as unknown as { piece(t: unknown): void; tiles: Map<number, { done: number }>; key(l: number, x: number, y: number): number; sky(l: number, x: number, y: number): boolean };
  const piece = inner.piece.bind(g);
  inner.piece = (t): void => { pieces++; piece(t); };
  const stops = (): void => { g.stops = 0; for (let l = levelFor(c.k) + 1; l < levelFor(c.tk) && g.stops < g.way.length; l++) { const s = g.way[g.stops++]!; s.k = (SCALES[l - 1]! / 0.8) * 1.001; c.passing(s.k, s); } };
  g.led = 1;
  for (let i = 0; i < 2000 && !g.ready; i++) { c.lead(0); stops(); g.prepare(box(c.x, c.y, c.k), box(c.tx, c.ty, c.tk), 1 / 60); }
  expect(g.ready).toBe(true);
  g.led = 2;
  pieces = 0;
  for (let i = 1; i <= 110; i++) {
    c.lead(i / 110);
    const v = box(c.x, c.y, c.k), l = g.prepare(v, box(c.tx, c.ty, c.tk), 1 / 60), u = TILE_PX / SCALES[l]!;
    if (l > 0) for (let y = Math.floor(v.y0 / u); y <= Math.floor(v.y1 / u); y++) for (let x = Math.floor(v.x0 / u); x <= Math.floor(v.x1 / u); x++) expect(inner.sky(l, x, y) || inner.tiles.get(inner.key(l, x, y))?.done === 4, `${i}: ${l} ${x} ${y}`).toBe(true);
    // Sharp enough all the way: at most a little coarser than the picture asks for.
    expect(SCALES[l]!).toBeGreaterThanOrEqual(c.k * 0.55);
  }
  expect(pieces).toBe(0);
  expect(g.shownLevel).toBe(3);
});
