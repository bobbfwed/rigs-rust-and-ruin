import { describe, expect, it } from 'vitest';
import { makeRng, rngRange } from '../fixed';
import { EV, EV_STRIDE, F_DEAD, F_DEBRIS, addRig, createWorld, hashWorld, step } from '../physics';
import { RigDraft } from '../presets';
import { battle, flight, runBattle, summary } from '../scenarios';
import type { Rig } from '../types';
import { allFinite } from './helpers';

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

  it('the flight gives the same hash twice, and has everything in it that flying brings', () => {
    const a = flight();
    const b = flight();
    let tanks = 0, burning = 0, jets = 0, landings = 0, dry = 0, high = 0;
    for (let i = 0; i < 1200; i++) {
      a.tick();
      b.tick();
      const w = a.world;
      for (let e = 0; e < w.nev; e++) { if (w.events[e * EV_STRIDE] === EV.TANK) tanks++; if (w.events[e * EV_STRIDE] === EV.LANDING) landings++; }
      for (let r = 0; r < w.nr; r++) {
        if (w.rigBurn[r] !== 0) burning++;
        if (w.rigWork[r] !== 0) jets++;
        if (w.rigAir[r]! > 60) high++;
        if (w.rigDry[r] !== 0 && w.rigAir[r]! > 20) dry++;
      }
      if (i % 60 === 59) expect(hashWorld(a.world), `tick ${i + 1}`).toBe(hashWorld(b.world));
    }
    expect(summary(a.world)).toEqual(summary(b.world));
    expect(summary(a.world).finite).toBe(true);
    expect(tanks).toBeGreaterThan(3);
    expect(landings).toBeGreaterThan(2);
    expect(burning).toBeGreaterThan(600);
    for (const n of [jets, dry, high]) expect(n).toBeGreaterThan(100);
  }, 60000);

  it('tanks that have yet to go up, and who touches whom, count in the hash', () => {
    const w = createWorld({ floorY: 0 });
    addRig(w, new RigDraft(0, 0, -30).part(2, 2, 'tank').rig);
    const was = hashWorld(w);
    w.tkBy[0] = 1;
    expect(hashWorld(w)).toBe(was);
    w.nTk = 3;
    w.tkDone = 1;
    const three = hashWorld(w);
    w.tkBy[2] = 2;
    const other = hashWorld(w);
    expect(other).not.toBe(three);
    w.tkFull[1] = 0.5;
    expect(hashWorld(w)).not.toBe(other);
    const met = hashWorld(w);
    w.rigMet[0] = 0;
    expect(hashWorld(w)).not.toBe(met);
  });

  it('eight rigs of long beams in one tangle fill the list of contacts: the same comes out every time, and nothing breaks down', () => {
    const wild = (seat: number, x: number, y: number): Rig => {
      const rng = makeRng(seat * 91 + 5);
      const d = new RigDraft(seat, x, y);
      const pts: [number, number][] = [[-2, -2], [2, -2], [2, 2], [-2, 2], [0, -2]];
      for (let k = 0; d.rig.beams.length < 200 && k < 20000; k++) {
        const a = pts[rngRange(rng, 0, pts.length - 1)]!;
        const b: [number, number] = rngRange(rng, 0, 2) > 0 && pts.length > 8 ? pts[rngRange(rng, 0, pts.length - 1)]! : [rngRange(rng, -30, 30), rngRange(rng, -40, 12)];
        const l2 = (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]);
        if (l2 < 196 || l2 > 1296 || (b[0] === 0 && b[1] === 0)) continue;
        d.beam(a[0], a[1], b[0], b[1], 'steel');
        if (!pts.some((p) => p[0] === b[0] && p[1] === b[1])) pts.push(b);
      }
      return d.rig;
    };
    const play = (): { hash: string; pairs: number } => {
      const w = createWorld({ map: 'gorge', seed: 3 });
      for (let s = 0; s < 8; s++) addRig(w, wild(s, 2300 + (s % 4) * 60, 1200 - (s >> 2) * 70));
      let pairs = 0;
      for (let i = 0; i < 60; i++) { step(w); pairs = Math.max(pairs, w.nPair); }
      expect(allFinite(w)).toBe(true);
      return { hash: hashWorld(w), pairs };
    };
    const once = play();
    expect(once.pairs).toBe(8192);
    expect(play()).toEqual(once);
  }, 60000);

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
