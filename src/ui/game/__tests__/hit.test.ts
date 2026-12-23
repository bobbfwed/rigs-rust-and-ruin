import { describe, expect, it } from 'vitest';
import { jointKey, jointX, jointY } from '../../../sim/types';
import type { Rig } from '../../../sim/types';
import { hitTest, jointsOf, pickPoint, pointsAround } from '../hit';

const rig = { x: 1000, y: 500, beams: [{ a: jointKey(-2, -2), b: jointKey(-8, -6), mat: 'steel', wear: 0 }], parts: [{ at: jointKey(-8, -6), kind: 'cannon', facing: 0, wear: 0 }] } as unknown as Rig;
const cam = (k: number): { k: number; toScreenX(x: number): number; toScreenY(y: number): number } => ({ k, toScreenX: x => (x - 800) * k, toScreenY: y => (y - 300) * k });
const at = (c: ReturnType<typeof cam>, gx: number, gy: number): [number, number] => [c.toScreenX(1000 + gx * 10), c.toScreenY(500 + gy * 10)];

describe('what is under the finger', () => {
  const c = cam(4);
  it('finds joints, beams, the Core and nothing', () => {
    expect(hitTest(rig, c, ...at(c, -2, -2), true, true)).toEqual({ t: 'joint', k: jointKey(-2, -2) });
    expect(hitTest(rig, c, ...at(c, -5, -4), false, true)).toMatchObject({ t: 'beam', a: rig.beams[0]!.a, b: rig.beams[0]!.b });
    expect(hitTest(rig, c, ...at(c, 0, 0), false, true)).toEqual({ t: 'core' });
    expect(hitTest(rig, c, ...at(c, 10, 10), false, true)).toEqual({ t: 'empty' });
  });
  it('gives a finger more room than the mouse', () => {
    const [x, y] = at(c, -8, -6);
    expect(hitTest(rig, c, x - 34, y, false, true).t).toBe('empty');
    expect(hitTest(rig, c, x - 34, y, true, true)).toEqual({ t: 'part', k: jointKey(-8, -6) });
    expect(hitTest(rig, c, x - 12, y, true, true)).toEqual({ t: 'joint', k: jointKey(-8, -6) });
  });
  it('gives the middle of a short beam to the beam, and still knows the joint beside it', () => {
    const near = cam(0.6);
    const [x, y] = at(near, -5, -4);
    const h = hitTest(rig, near, x, y, true, true);
    expect(h.t).toBe('beam');
    expect(h.t === 'beam' && h.near).not.toBeNull();
  });
  it('finds a gun by its barrel, also where beams lie behind it, but not where another joint is', () => {
    const gun = rig.parts.find(p => p.kind === 'cannon') ?? { ...rig.parts[0]!, kind: 'cannon' as const, facing: 40 };
    const r = { ...rig, parts: [{ ...gun, kind: 'cannon' as const, facing: 90 }] };
    const [x, y] = at(c, jointX(gun.at), jointY(gun.at));
    expect(hitTest(r, c, x, y - 24 * c.k, false, true)).toEqual({ t: 'part', k: gun.at });
    expect(hitTest(r, c, x + 3 * c.k, y - 14 * c.k, true, true)).toEqual({ t: 'part', k: gun.at });
    expect(hitTest(r, c, x, y, false, true)).toEqual({ t: 'joint', k: gun.at });
    expect(hitTest(r, c, x, y - 60 * c.k, false, true).t).not.toBe('part');
  });
  it('sees only parts and the whole rig from afar', () => {
    const far = cam(0.5);
    expect(hitTest(rig, far, ...at(far, -8, -6), true, false)).toEqual({ t: 'joint', k: jointKey(-8, -6) });
    expect(hitTest(rig, far, ...at(far, -2, -2), true, false).t).not.toBe('beam');
  });
});

describe('points a beam can reach', () => {
  it('stay within the radius, outside the ground, and never on the Core', () => {
    const from = jointKey(-2, -2);
    const pts = pointsAround(rig, from, 40, (_, y) => y < 500);
    expect(pts.every(p => Math.hypot(jointX(p.k) + 2, jointY(p.k) + 2) <= 4.001)).toBe(true);
    expect(pts.some(p => p.k === jointKey(0, 0))).toBe(false);
    expect(pts.every(p => p.joint || jointY(p.k) < 0)).toBe(true);
    expect(jointsOf(rig)).toContain(jointKey(-8, -6));
  });
  it('snap to a joint a little sooner than to a free point', () => {
    const c = cam(4);
    const pts = [{ k: jointKey(-3, -4), joint: false }, { k: jointKey(-2, -4), joint: true }];
    const [x, y] = at(c, -2.6, -4);
    expect(pickPoint(rig, c, pts, x, y, 60)).toBe(jointKey(-2, -4));
    expect(pickPoint(rig, c, pts, x + 300, y, 60)).toBeNull();
  });
});
