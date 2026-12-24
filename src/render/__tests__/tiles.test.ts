// Sharp and blurred ground never stand side by side, and no frame is held up by making tiles.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mapById } from '../../sim/maps';
import { buildTerrain } from '../../sim/terrain';
import { Ground, SCALES, TILE_PX, levelFor } from '../ground';
import type { Look } from '../ground';
import { installFakeDom } from './fakeCanvas';

beforeAll(installFakeDom);
// Every look at the clock takes a millisecond: so a frame has time for the same number of pieces on every computer.
let now = 0;
beforeEach(() => { now = 0; vi.spyOn(performance, 'now').mockImplementation(() => ++now); });
afterEach(() => { vi.restoreAllMocks(); });

const map = mapById('terraces');
/** The view of a phone, 1266 x 585 pixels, around a point. */
const at = (x: number, y: number, k: number): Look => ({ x0: x - 633 / k, x1: x + 633 / k, y0: y - 292 / k, y1: y + 292 / k, k });
function ground(): Ground {
  const g = new Ground(buildTerrain(map, 3, []), map, 3, []);
  g.keep = 26;
  g.makeCoarse();
  return g;
}
interface Inside { tiles: Map<number, { done: number }>; key(l: number, x: number, y: number): number; sky(l: number, x: number, y: number): boolean }
/** Tiles with ground that the level in the picture lacks in a view. */
function lacks(g: Ground, v: Look): number {
  const q = g as unknown as Inside, l = g.shownLevel, u = TILE_PX / SCALES[l]!;
  let n = 0;
  if (l > 0) for (let y = Math.floor(v.y0 / u); y <= Math.floor(v.y1 / u); y++) for (let x = Math.floor(v.x0 / u); x <= Math.floor(v.x1 / u); x++) if (!q.sky(l, x, y) && q.tiles.get(q.key(l, x, y))?.done !== 4) n++;
  return n;
}
const run = (g: Ground, v: Look, frames: number, soon: Look | null = null): void => { for (let i = 0; i < frames; i++) { now += 12; g.prepare(v, v, 1 / 60, soon); } };

describe('one size of pixel for the whole picture', () => {
  it('waits with the coarse set until all sharp tiles are there, then changes at once', () => {
    const g = ground(), v = at(2300, 760, 1.6);
    let frames = 0;
    while (g.shownLevel === 0 && frames < 300) { run(g, v, 1); frames++; if (g.shownLevel > 0) expect(lacks(g, v)).toBe(0); }
    expect(g.shownLevel).toBe(levelFor(1.6));
    expect(frames).toBeGreaterThan(2);
  });

  it('a glide to another zoom shows no gaps on the way', () => {
    const g = ground();
    run(g, at(2300, 760, 1.6), 200);
    for (const to of [0.9, 2.6, 1.2]) {
      let k = g.shownLevel === 3 ? 2.6 : 1.6;
      for (let i = 0; i < 160; i++) {
        k *= Math.exp(Math.log(to / k) * 0.07);
        const v = at(2300, 760, k);
        now += 12;
        g.prepare(v, at(2300, 760, to), 1 / 60);
        expect(lacks(g, v), `${to}, ${k}`).toBe(0);
      }
      expect(Math.abs(g.shownLevel - levelFor(to))).toBeLessThanOrEqual(1);
      expect(g.shownLevel).toBeGreaterThan(0);
    }
  });

  it('a jump to a view that was announced is sharp in its first picture', () => {
    const g = ground(), build = at(2300, 760, 3), battle = at(2350, 720, 1.2);
    run(g, build, 300, battle);
    expect(g.shownLevel).toBe(3);
    g.prepare(battle, battle, 1 / 60);
    expect(g.shownLevel).toBeGreaterThan(0);
    expect(lacks(g, battle)).toBe(0);
  });

  it('a look from further away is ready when the picture has stood still', () => {
    const g = ground(), v = at(2300, 760, 2.25);
    run(g, v, 300);
    const wide = at(2300, 760, 1.4);
    g.prepare(wide, v, 1 / 60);
    expect(g.shownLevel).toBe(2);
    expect(lacks(g, wide)).toBe(0);
  });
});

it('never rests at a size of pixel that is too coarse, wherever the zoom came from', () => {
  for (const from of [0.7, 3]) {
    const g = ground();
    run(g, at(2300, 760, from), 200);
    for (const k of [1.3, 2.6]) { run(g, at(2300, 760, k), 200); expect(g.shownLevel, `${from}, ${k}`).toBeGreaterThanOrEqual(levelFor(k)); }
  }
});

it('a frame makes only as many pieces as there is time for, and at least one', () => {
  const g = ground(), inner = g as unknown as { piece(t: unknown): void };
  const piece = inner.piece.bind(g);
  let n = 0;
  inner.piece = (t): void => { n++; now += 9; piece(t); };
  const v = at(2300, 760, 1.6);
  for (let i = 0; i < 12; i++) { n = 0; now += 16; g.prepare(v, v, 1 / 60); expect(n).toBe(1); }
});
