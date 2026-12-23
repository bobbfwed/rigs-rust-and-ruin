import { describe, expect, it } from 'vitest';
import { GRAVITY, MAT_CABLE } from '../constants';
import { makeRng, rngRange } from '../fixed';
import { F_DEAD, addRig, createWorld } from '../physics';
import type { World } from '../physics';
import { bigRig, randomRig, towerRig } from '../presets';
import { allFinite, run } from './helpers';
import { soak } from './soak';

describe('soak, second half', () => {
  it('another 500 random rigs, with other seeds', () => {
    const got = soak(77002, 63);
    expect(got.rigs).toBe(504);
    expect(got.broken).toBeGreaterThan(2000);
  }, 120000);
});

/** Energy of motion and of height, plus what is stored in stretched beams. */
function energy(w: World, floorY: number): number {
  let e = 0;
  for (let j = 0; j < w.nj; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0) continue;
    const m = w.jm[j]!;
    e += 0.5 * m * (w.jvx[j]! * w.jvx[j]! + w.jvy[j]! * w.jvy[j]!) + m * GRAVITY * (floorY - w.jy[j]!);
  }
  const h = 1 / 60 / 16;
  for (let b = 0; b < w.nb; b++) {
    if (w.bBroken[b] !== 0) continue;
    const dx = w.jx[w.bA[b]!]! - w.jx[w.bB[b]!]!;
    const dy = w.jy[w.bA[b]!]! - w.jy[w.bB[b]!]!;
    const longer = Math.sqrt(dx * dx + dy * dy) - w.bLen[b]!;
    // A slack cable stores nothing.
    if (longer < 0 && w.bMat[b] === MAT_CABLE) continue;
    const stretch = Math.min(Math.abs(longer), w.bGive[b]!);
    e += (0.5 * stretch * stretch) / (w.bAlpha[b]! * h * h);
  }
  return e;
}

describe('energy', () => {
  it('nothing gains any: a rig dropped on a floor never has more than it started with', () => {
    const rng = makeRng(5);
    const makers = [
      (): ReturnType<typeof bigRig> => bigRig(0, 0, 0),
      (): ReturnType<typeof bigRig> => towerRig(0, 0, 0, true),
      (): ReturnType<typeof bigRig> => towerRig(0, 0, 0, false),
    ];
    for (let n = 0; n < 24; n++) {
      const w = createWorld({ floorY: 400 });
      const rig = n < makers.length ? makers[n]!() : randomRig(0, 0, 0, 500 + n, rngRange(rng, 10, 70));
      // No engines in this one: wheels, guns and jets only as dead weight.
      addRig(w, rig);
      const start = energy(w, 400);
      let most = start;
      let after = start;
      let flying = 0;
      run(w, 420, (tick) => {
        after = energy(w, 400);
        most = Math.max(most, after);
        // In free fall, before anything touches, it is kept to one part in a thousand.
        if (tick === 30) flying = after;
      });
      expect(allFinite(w)).toBe(true);
      // (It may bounce: what a hard landing squeezes into the beams comes back out. But never above the start.)
      expect(most, `rig ${n}`).toBeLessThanOrEqual(start * (1 + 1e-9));
      expect(flying / start, `rig ${n}`).toBeGreaterThan(0.999);
      expect(after).toBeLessThan(start * 0.8);
    }
  });
});
