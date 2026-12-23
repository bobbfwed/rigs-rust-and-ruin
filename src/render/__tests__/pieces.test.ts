// Everything in the renderer that can be checked by numbers alone.
import { describe, expect, it } from 'vitest';
import { HANDLE_FAR, HANDLE_NEAR, aimFromPoint, handleDistance } from '../build';
import { Camera } from '../camera';
import { SCALES, TILE_PX, edgeReach, levelFor, patchRect } from '../ground';
import { clearOf } from '../markers';
import { SEATS, TEAM, TEAM_LINE, loadColor } from '../palette';
import { Pool } from '../pool';
import { FrameGate, QUALITY, QualityPicker } from '../quality';
import { outlineBeams } from '../rigs';

function camera(w = 1600, h = 900): Camera {
  const c = new Camera();
  c.setView(w, h);
  c.setBounds(0, -560, 4800, 1600, 9);
  return c;
}

describe('the camera', () => {
  it('turns screen points into world points and back', () => {
    const c = camera();
    c.lookAt(2000, 700, 2);
    c.snap();
    expect(c.toScreenX(2000)).toBeCloseTo(800);
    expect(c.toScreenY(700)).toBeCloseTo(450);
    for (const [x, y] of [[13, 40], [1500, 880]] as const) {
      expect(c.toScreenX(c.toWorldX(x))).toBeCloseTo(x);
      expect(c.toScreenY(c.toWorldY(y))).toBeCloseTo(y);
    }
  });

  it('shows the whole width of the map at its smallest zoom, with the ground at the bottom', () => {
    const c = camera();
    c.lookAt(100, 100, 0.0001);
    c.snap();
    expect(c.k).toBeCloseTo(1600 / 4800);
    expect(c.toScreenX(0)).toBeCloseTo(0);
    expect(c.toScreenX(4800)).toBeCloseTo(1600);
    expect(c.toScreenY(1600)).toBeCloseTo(900);
  });

  it('never leaves the map', () => {
    const c = camera();
    c.lookAt(-9000, 9000, 2);
    c.snap();
    expect(c.toWorldX(0)).toBeCloseTo(0);
    expect(c.toWorldY(900)).toBeCloseTo(1600);
    c.panBy(-1e6, 1e6);
    expect(c.toWorldX(1600)).toBeCloseTo(4800);
    expect(c.toWorldY(0)).toBeCloseTo(-560);
  });

  it('keeps the point under the finger while zooming', () => {
    const c = camera();
    c.lookAt(2400, 600, 1);
    c.snap();
    const x = c.toWorldX(420);
    const y = c.toWorldY(300);
    c.zoomAt(1.7, 420, 300);
    c.snap();
    expect(c.k).toBeCloseTo(1.7);
    expect(c.toWorldX(420)).toBeCloseTo(x);
    expect(c.toWorldY(300)).toBeCloseTo(y);
  });

  it('fits a box clear of the panels', () => {
    const c = camera();
    c.padL = 200;
    c.padB = 160;
    c.fitBox(2000, 600, 2200, 700, 10);
    c.snap();
    expect(c.toScreenX(1990)).toBeGreaterThanOrEqual(199.9);
    expect(c.toScreenX(2210)).toBeLessThanOrEqual(1600.1);
    expect(c.toScreenY(710)).toBeLessThanOrEqual(740.1);
    expect((c.toScreenX(2000) + c.toScreenX(2200)) / 2).toBeCloseTo(900);
  });

  it('glides to where it should look and stops there', () => {
    const c = camera();
    c.lookAt(1000, 700, 1);
    c.snap();
    c.lookAt(2000, 700, 2);
    let last = c.x;
    for (let i = 0; i < 240; i++) {
      c.update(1 / 60);
      expect(c.x).toBeGreaterThanOrEqual(last);
      last = c.x;
    }
    expect(c.x).toBeCloseTo(2000, 0);
    expect(c.k).toBeCloseTo(2, 2);
  });

  it('shakes less from afar, not at all if told so, and comes to rest', () => {
    const near = camera();
    near.lookAt(2000, 700, 1);
    near.snap();
    near.jolt(10, 2000, 700);
    const far = camera();
    far.lookAt(2000, 700, 1);
    far.snap();
    far.jolt(10, 3400, 700);
    expect(near.shake).toBeGreaterThan(far.shake);
    for (let i = 0; i < 180; i++) near.update(1 / 60);
    expect(near.shake).toBeLessThan(0.1);
    const calm = camera();
    calm.shakeScale = 0;
    calm.jolt(10, 2000, 700);
    expect(calm.shake).toBe(0);
  });
});

describe('patches of the ground picture', () => {
  const out = new Int32Array(4);
  it('covers a hole and its widened edge, in whole pixels of the tile', () => {
    for (let level = 0; level < SCALES.length; level++) {
      const s = SCALES[level]!;
      const u = TILE_PX / s;
      const reach = edgeReach(level);
      expect(patchRect(level, 2, 1, 2 * u + 40, u + 40, 2 * u + 60, u + 64, reach, out)).toBe(true);
      expect(out[0]! / s).toBeLessThanOrEqual(Math.max(0, 40 - reach));
      expect(out[2]! / s).toBeGreaterThanOrEqual(Math.min(u, 60 + reach));
      expect(out[1]! / s).toBeLessThanOrEqual(Math.max(0, 40 - reach));
      expect(out[3]! / s).toBeGreaterThanOrEqual(Math.min(u, 64 + reach));
      expect(out[0]).toBeGreaterThanOrEqual(0);
      expect(out[3]).toBeLessThanOrEqual(TILE_PX);
    }
  });
  it('leaves tiles alone that the hole does not reach, but not those its edge reaches', () => {
    expect(patchRect(2, 0, 0, 400, 400, 420, 420, 10, out)).toBe(false);
    expect(patchRect(2, 0, 0, 260, 10, 280, 20, 10, out)).toBe(true);
    expect(out[2]).toBe(TILE_PX);
    expect(patchRect(2, 0, 0, 270, 10, 280, 20, 10, out)).toBe(false);
  });
  it('picks a scale that is not much coarser than the screen', () => {
    let last = 0;
    for (const k of [0.2, 0.4, 0.8, 1.5, 3, 6, 12]) {
      const l = levelFor(k);
      expect(l).toBeGreaterThanOrEqual(last);
      last = l;
    }
    expect(levelFor(0.3)).toBe(0);
    expect(last).toBe(SCALES.length - 1);
  });
});

describe('pools', () => {
  it('drops what is over and keeps the rest whole', () => {
    const p = new Pool(4, ['x', 'y']);
    for (let i = 0; i < 4; i++) {
      const n = p.add(i === 1 ? 0.5 : 2);
      p.col.x[n] = i;
      p.col.y[n] = i * 10;
    }
    p.advance(1);
    expect(p.n).toBe(3);
    const seen = [0, 1, 2].map((i) => p.col.x[i]!).sort();
    expect(seen).toEqual([0, 2, 3]);
    for (let i = 0; i < 3; i++) expect(p.col.y[i]).toBe(p.col.x[i]! * 10);
  });
  it('gives the row of the one nearest its end when full', () => {
    const p = new Pool(3, ['x']);
    p.add(5);
    p.add(1);
    p.add(5);
    expect(p.add(9)).toBe(1);
    expect(p.n).toBe(3);
  });
});

describe('quality by measured time', () => {
  const run = (q: QualityPicker, frames: number, gap: number, draw: number): void => {
    for (let i = 0; i < frames; i++) q.sample(gap, draw, 1000 / 60);
  };
  it('steps down when frames are late and up again when there is room', () => {
    const q = new QualityPicker(2);
    run(q, 100, 30, 15);
    expect(q.level).toBe(0);
    run(q, 400, 16.7, 2);
    expect(q.level).toBe(0);
    run(q, 6000, 16.7, 2);
    expect(q.level).toBeGreaterThan(0);
  });
  it('does not count pauses, or the first frames after loading', () => {
    const q = new QualityPicker(2);
    run(q, 100, 5000, 15);
    expect(q.level).toBe(2);
    q.rest(100);
    run(q, 100, 90, 60);
    expect(q.level).toBe(2);
  });
  it('keeps a level the player has chosen', () => {
    const q = new QualityPicker(1);
    q.fixed = 1;
    run(q, 500, 90, 60);
    expect(q.level).toBe(1);
    expect(QUALITY).toHaveLength(3);
  });
  it('lets through 30 of 60 frames a second when capped', () => {
    const g = new FrameGate();
    g.cap = 30;
    let n = 0;
    for (let i = 0; i < 120; i++) if (g.due(1000 + i * (1000 / 60) + (i % 3) * 0.4)) n++;
    expect(n).toBeGreaterThanOrEqual(58);
    expect(n).toBeLessThanOrEqual(62);
    g.cap = 0;
    expect(g.due(5000) && g.due(5001)).toBe(true);
  });
});

describe('the outline of a rig', () => {
  it('is made of the beams with nothing on one side', () => {
    // Three columns and three rows of joints, 20 apart, with all beams along the grid.
    const xs: number[] = [];
    const ys: number[] = [];
    for (let j = 0; j < 9; j++) { xs.push((j % 3) * 20); ys.push(Math.floor(j / 3) * 20); }
    const a: number[] = [];
    const b: number[] = [];
    for (let j = 0; j < 9; j++) {
      if (j % 3 < 2) { a.push(j); b.push(j + 1); }
      if (j < 6) { a.push(j); b.push(j + 3); }
    }
    const out = new Uint8Array(a.length);
    outlineBeams(xs, ys, 0, 9, a, b, 0, a.length, out);
    for (let i = 0; i < a.length; i++) {
      const inner = a[i] === 4 || b[i] === 4;
      expect(out[i], `beam ${a[i]}-${b[i]}`).toBe(inner ? 0 : 1);
    }
  });
});

describe('aiming', () => {
  it('reads back the angle and power that it shows', () => {
    for (const angle of [0, 45, 90, 180, 271, 359]) {
      for (const power of [1, 50, 72, 100]) {
        const d = handleDistance(power);
        const r = (angle * Math.PI) / 180;
        expect(aimFromPoint(Math.cos(r) * d, -Math.sin(r) * d)).toEqual({ angle, power });
      }
    }
    expect(aimFromPoint(HANDLE_FAR * 3, 0).power).toBe(100);
    expect(aimFromPoint(HANDLE_NEAR / 2, 0).power).toBe(1);
  });
});

describe('name signs', () => {
  it('are stacked where they would cover each other', () => {
    const placed = [100, 100, 60, 20, 130, 80, 60, 20];
    expect(clearOf(placed, 2, 110, 95, 60, 20, -1)).toBe(60);
    expect(clearOf(placed, 2, 110, 95, 60, 20, 1)).toBe(120);
    expect(clearOf(placed, 2, 300, 95, 60, 20, -1)).toBe(95);
  });
});

describe('colours', () => {
  it('has eight different player colours and a load scale that ends white', () => {
    expect(new Set(TEAM).size).toBe(SEATS);
    expect(new Set(TEAM_LINE).size).toBe(8);
    expect(loadColor(1.4)).toBe('#ffffff');
    expect(loadColor(-0.8)).toBe(loadColor(0.8));
  });
});
