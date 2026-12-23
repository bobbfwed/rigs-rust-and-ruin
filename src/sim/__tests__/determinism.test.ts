import { describe, expect, it } from 'vitest';
import { EV, EV_STRIDE, F_DEAD, F_DEBRIS, hashWorld } from '../physics';
import { battle, runBattle, summary } from '../scenarios';

describe('the fixed battle: 8 rigs of about 200 beams, shells of every kind, blasts and debris', () => {
  it('gives the same hash twice, tick for tick, and really is a battle', () => {
    const a = battle();
    const b = battle();
    const seen = new Set<number>();
    let debris = 0;
    for (let i = 0; i < 1200; i++) {
      a.tick();
      b.tick();
      for (let e = 0; e < a.world.nev; e++) seen.add(a.world.events[e * EV_STRIDE]!);
      if (i % 20 === 0) {
        let n = 0;
        for (let j = 0; j < a.world.nj; j++) if ((a.world.jFlags[j]! & (F_DEAD | F_DEBRIS)) === F_DEBRIS) n++;
        debris = Math.max(debris, n);
      }
      if (i % 100 === 99) expect(hashWorld(a.world), `tick ${i + 1}`).toBe(hashWorld(b.world));
    }
    const result = summary(a.world);
    expect(result).toEqual(summary(b.world));
    expect(result.finite).toBe(true);
    expect(result.ticks).toBe(1200);
    for (const rig of a.rigs) expect(rig.beams.length).toBeGreaterThanOrEqual(195);
    expect(result.beams).toBeGreaterThanOrEqual(8 * 200);
    expect(result.broken).toBeGreaterThan(100);
    expect(debris).toBeGreaterThan(40);
    expect(result.carves).toBeGreaterThan(40);
    for (const kind of [EV.HIT, EV.EXPLOSION, EV.SNAP, EV.CARVE, EV.LANDING, EV.CORE_HIT, EV.CORE_OUT, EV.GROUND_FALL, EV.SPLIT, EV.EMP]) expect(seen.has(kind), `event ${kind}`).toBe(true);
  }, 120000);

  it('differs as soon as anything differs', () => {
    expect(runBattle(120).hash).not.toBe(runBattle(121).hash);
    const a = battle('gorge', 1);
    const b = battle('gorge', 2);
    for (let i = 0; i < 60; i++) {
      a.tick();
      b.tick();
    }
    expect(hashWorld(a.world)).not.toBe(hashWorld(b.world));
  });
});
