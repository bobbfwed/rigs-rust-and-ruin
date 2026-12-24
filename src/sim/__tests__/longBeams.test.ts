import { describe, expect, it } from 'vitest';
import { GRAVITY, MATERIALS, MAT_CABLE, MAT_STEEL, MAT_TIMBER, pullLeft, squeezeLeft } from '../constants';
import { Draft, splitOps } from '../build';
import { hashWorld, restLoads } from '../physics';
import type { World } from '../physics';
import { RigDraft } from '../presets';
import { battle } from '../scenarios';
import { jointKey as k } from '../types';
import type { MaterialId, Rig } from '../types';
import { allFinite, onFloor } from './helpers';

/** A cradle on two legs far down, crossed once: everything as long as it gets. */
function stilts(mat: MaterialId, foot: number): Rig {
  return new RigDraft(0, 0, 0).beam(-2, 2, -2, foot, mat).beam(2, 2, 2, foot, mat).beam(-2, 2, 2, foot, mat).beam(2, 2, -2, foot, mat).beam(-2, foot, 2, foot, 'steel').rig;
}
/** Big and sparse: a mast and wide arms of the longest beams there are, held by the longest cables. */
export function longRig(seat: number, x: number, y: number): Rig {
  const d = new RigDraft(seat, x, y);
  for (const s of [-1, 1]) {
    d.beam(2 * s, 2, 6 * s, 3, 'steel').beam(2 * s, 0, 6 * s, 3, 'steel').part(6 * s, 3, 'wheel');
    d.beam(2 * s, -2, 22 * s, -20, 'timber').beam(2 * s, 0, 22 * s, -20, 'steel').beam(0, -2, 22 * s, -20, 'steel');
    d.beam(0, -2, 6 * s, -36, 'steel').beam(22 * s, -20, 6 * s, -36, 'timber').beam(6 * s, -36, 28 * s, 2, 'cable');
    d.beam(22 * s, -20, 28 * s, 2, 'timber').beam(6 * s, 3, 28 * s, 2, 'steel').part(22 * s, -20, 'cannon', s > 0 ? 40 : 140);
    d.beam(28 * s, 2, 6 * s, -20, 'steel').beam(6 * s, -20, 2 * s, -2, 'steel').beam(6 * s, -20, 0, -2, 'steel');
  }
  d.beam(-6, -36, 6, -36, 'steel').beam(-6, -36, 28, 2, 'cable').beam(6, -36, -28, 2, 'cable').beam(-22, -20, 22, -20, 'cable');
  return d.rig;
}

describe('how strong a long beam is', () => {
  it('up to its sound length: exactly what the table says', () => {
    for (const row of MATERIALS) for (const len of [10, row.sound / 2, row.sound]) expect([squeezeLeft(row, len), pullLeft(row, len)]).toEqual([1, 1]);
  });
  it('squeezed it loses by the square of its length, pulled only a little; a cable loses nothing', () => {
    const timber = MATERIALS[MAT_TIMBER]!, cable = MATERIALS[MAT_CABLE]!;
    expect(squeezeLeft(timber, 160)).toBeCloseTo(0.25, 12);
    expect(squeezeLeft(timber, 240)).toBeCloseTo(1 / 9, 12);
    expect(pullLeft(timber, 240)).toBeCloseTo(0.75, 12);
    expect(pullLeft(cable, 600)).toBe(1);
  });
  it('the physics uses it, and leaves the damage it can take alone', () => {
    const w = onFloor(stilts('timber', 18)), b = w.rigB0[0]! + 16;
    const len = 160;
    expect(w.bSqueeze[b]).toBeCloseTo(420 * GRAVITY * (80 / len) * (80 / len), 6);
    expect(w.bPull[b]).toBeGreaterThan(420 * GRAVITY * 0.85);
  });
  it('braced in the middle it holds far more: the load colours show it', () => {
    const rig = stilts('timber', 18), before = restLoads(rig);
    expect(before.stable).toBe(true);
    const d = new Draft({ ...rig, credits: 1000 }, 1);
    // Both legs and the cross between them, joined half way down.
    for (const at of [k(-2, 10), k(2, 10), k(0, 10)]) { const ops = splitOps(d.rig, at); expect(ops.length).toBeGreaterThan(0); for (const op of ops) expect(d.try(op)).toBeNull(); }
    for (const s of [-1, 1]) expect(d.try({ t: 'beam', a: k(0, 10), b: k(2 * s, 10), mat: 'timber' })).toBeNull();
    const after = restLoads(d.rig);
    expect(after.stable).toBe(true);
    const worst = (l: Float32Array): number => Math.max(...[...l].map(Math.abs));
    expect(worst(after.load)).toBeLessThan(worst(before.load) * 0.45);
  });
});

describe('long beams in a battle', () => {
  it('eight rigs of them drive, shoot and break: nothing goes wrong, twice the same', () => {
    const play = (): World => {
      const b = battle('gorge', 5, longRig);
      for (let i = 0; i < 420; i++) {
        b.tick();
        if (i % 20 === 0) expect(allFinite(b.world), `tick ${i}`).toBe(true);
        expect(b.world.nPair).toBeLessThan(8192);
      }
      return b.world;
    };
    const w = play();
    expect(w.bLen.slice(0, w.nb).reduce((m, l) => Math.max(m, l), 0)).toBeGreaterThan(500);
    expect(MATERIALS[MAT_STEEL]!.reach).toBe(360);
    expect(hashWorld(play())).toBe(hashWorld(w));
  });
});
