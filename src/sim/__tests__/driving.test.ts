import { describe, expect, it } from 'vitest';
import { shellIndex } from '../constants';
import { makeRng, rngRange } from '../fixed';
import { MAPS } from '../maps';
import { EV, addRig, createWorld, eject, explodeAt, hop, rigMass, setControls, step } from '../physics';
import { crawlerRig, starterRig } from '../presets';
import { buildTerrain, solidAt, surfaceBelow } from '../terrain';
import { allFinite, countEvents, run } from './helpers';

// The proving ground: flat at 700 up to x = 700, a 35 degree ramp up to 560 at x = 900, three
// steps of 4 units from x = 1200, then a gentle slope back down from x = 1500.

describe('driving', () => {
  it('a crawler climbs the 35 degree ramp, crosses the steps and comes down the other side', () => {
    const w = createWorld({ map: 'proving', seed: 7 });
    const r = addRig(w, crawlerRig(0, 500, 700 - 39));
    const core = w.rigCore[r]!;
    run(w, 60);
    setControls(w, r, 1, false);
    let onTopAt = -1;
    let snaps = 0;
    run(w, 1500, (t) => {
      if (onTopAt < 0 && w.jx[core]! > 960) onTopAt = t;
      snaps += countEvents(w, EV.SNAP);
    });
    // Up the ramp (244 units of slope) within eight seconds of setting off.
    expect(onTopAt).toBeGreaterThan(0);
    expect(onTopAt).toBeLessThan(480);
    expect(w.jx[core]!).toBeGreaterThan(1900);
    expect(snaps).toBe(0);
  });

  it('the small starter rig climbs it too, and its brakes hold it on the slope', () => {
    const w = createWorld({ map: 'proving', seed: 7 });
    const r = addRig(w, starterRig(0, 560, 700 - 39));
    const core = w.rigCore[r]!;
    run(w, 60);
    setControls(w, r, 1, false);
    let t = 0;
    while (w.jx[core]! < 800 && t++ < 600) step(w);
    expect(w.jx[core]!).toBeGreaterThanOrEqual(800);
    // Half way up: let go of the throttle.
    setControls(w, r, 0, false);
    run(w, 60);
    const x = w.jx[core]!;
    const y = w.jy[core]!;
    run(w, 300);
    expect(Math.abs(w.jx[core]! - x)).toBeLessThan(1);
    expect(Math.abs(w.jy[core]! - y)).toBeLessThan(1);
    expect(y).toBeLessThan(640);
    // And on again to the top.
    setControls(w, r, 1, false);
    t = 0;
    while (w.jx[core]! < 960 && t++ < 400) step(w);
    expect(w.jx[core]!).toBeGreaterThanOrEqual(960);
    expect(w.jy[core]!).toBeLessThan(545);
  });

  it('a crawler (and the starter rig) in a howitzer crater drives out of it, from anywhere in it, either way', () => {
    for (const make of [crawlerRig, starterRig]) {
      for (let start = 275; start <= 425; start += 15) {
        for (const dir of [-1, 1]) {
          const w = createWorld({ map: 'proving', seed: 7 });
          const t = w.terrain!;
          explodeAt(w, 350, 700, shellIndex('howitzer'), -1);
          // It really is a crater: the ground was at 700.
          expect(surfaceBelow(t, 350, 600)).toBeGreaterThan(745);
          // Set the rig down into it.
          let top = Infinity;
          for (let x = start - 60; x <= start + 60; x += 4) top = Math.min(top, surfaceBelow(t, x, 500));
          const r = addRig(w, make(0, start, Math.round(top) - 42));
          const core = w.rigCore[r]!;
          run(w, 180);
          expect(w.jy[core]!).toBeGreaterThan(680);
          setControls(w, r, dir, false);
          let ticks = 0;
          while (!(Math.abs(w.jx[core]! - 350) > 170 && w.jy[core]! < 668) && ticks++ < 360) step(w);
          // Out on level ground again, 170 units from the middle of the crater, within six seconds.
          expect(ticks, `${make.name} from ${start} going ${dir}`).toBeLessThan(360);
          expect(allFinite(w)).toBe(true);
        }
      }
    }
  });

  it('a crawler with a howitzer shell going off right under it is thrown about, and still gets out with a hop or two', () => {
    for (const start of [320, 335, 350, 365, 380, 395]) {
      const w = createWorld({ map: 'proving', seed: 7 });
      const r = addRig(w, crawlerRig(0, start, 700 - 39));
      const core = w.rigCore[r]!;
      run(w, 60);
      explodeAt(w, 350, 700, shellIndex('howitzer'), -1);
      run(w, 200);
      expect(w.rigAlive[r]).toBe(1);
      const dir = start < 350 ? -1 : 1;
      setControls(w, r, dir, false);
      let ticks = 0;
      let from = w.jx[core]!;
      while (Math.abs(w.jx[core]! - 350) < 170 && ticks++ < 900) {
        step(w);
        // What a player would plan: drive, and where that gets nowhere (the blast may have left it on its side), hop.
        if (ticks % 90 === 0) {
          if (Math.abs(w.jx[core]! - from) < 15) hop(w, r, dir > 0 ? 60 : 120, 100);
          from = w.jx[core]!;
        }
      }
      expect(ticks, `start ${start}`).toBeLessThan(900);
      expect(allFinite(w)).toBe(true);
    }
  });
});

describe('hopping', () => {
  it('lifts a starter rig about seventy units and sets it down unharmed', () => {
    const w = createWorld({ map: 'proving', seed: 7 });
    const r = addRig(w, starterRig(0, 300, 700 - 39));
    const core = w.rigCore[r]!;
    run(w, 90);
    const y = w.jy[core]!;
    expect(hop(w, r, 90, 100)).toBe(true);
    let top = 0;
    run(w, 240, () => { top = Math.max(top, y - w.jy[core]!); });
    expect(top).toBeGreaterThan(55);
    expect(top).toBeLessThan(95);
    expect(Math.abs(w.jy[core]! - y)).toBeLessThan(2);
    for (let b = 0; b < w.nb; b++) expect(w.bWear[b]).toBe(0);
    // A heavier rig hops lower with the same jets.
    const w2 = createWorld({ map: 'proving', seed: 7 });
    const heavy = addRig(w2, crawlerRig(0, 300, 700 - 39));
    run(w2, 90);
    const y2 = w2.jy[w2.rigCore[heavy]!]!;
    expect(rigMass(w2, heavy)).toBeLessThan(320);
    hop(w2, heavy, 60, 100);
    let top2 = 0;
    let far = 0;
    const x2 = w2.jx[w2.rigCore[heavy]!]!;
    run(w2, 240, () => {
      top2 = Math.max(top2, y2 - w2.jy[w2.rigCore[heavy]!]!);
      far = Math.max(far, w2.jx[w2.rigCore[heavy]!]! - x2);
    });
    expect(top2).toBeGreaterThan(35);
    expect(far).toBeGreaterThan(50);
  });

  it('gets a starter rig moving again from every sampled place on every map, blasted or not', () => {
    for (const map of MAPS) {
      const t = buildTerrain(map, 9, []);
      const rng = makeRng(77);
      let tried = 0;
      const stuck: string[] = [];
      for (let k = 0; k < 36; k++) {
        const x = rngRange(rng, 60, map.w - 60);
        let y = rngRange(rng, 0, map.h - 200);
        while (solidAt(t, x, y) && y > 0) y -= 20;
        const ground = surfaceBelow(t, x, y);
        if (ground < 0) continue;
        const w = createWorld({ terrain: t });
        const r = addRig(w, starterRig(0, x, Math.round(ground) - 45));
        run(w, 60);
        // Every second one gets a crater blown under it first, and has to get out of that.
        if (k % 2 === 1) explodeAt(w, x + rngRange(rng, -40, 40), ground + rngRange(rng, -30, 10), shellIndex(k % 4 === 1 ? 'mortar' : 'howitzer'), -1);
        run(w, 200);
        if (w.rigAlive[r] === 0) continue;
        tried++;
        const core = w.rigCore[r]!;
        const x0 = w.jx[core]!;
        const y0 = w.jy[core]!;
        expect(hop(w, r, 90, 100)).toBe(true);
        let far = 0;
        const go = (): void => { run(w, 60, () => { far = Math.max(far, Math.abs(w.jx[core]! - x0) + Math.abs(w.jy[core]! - y0)); }); };
        go();
        // Right under a ledge the way out is to one side.
        for (const angle of [40, 140]) if (far < 20) { hop(w, r, angle, 100); go(); }
        if (far < 20) stuck.push(`${map.id} at ${x}, ${Math.round(ground)}: moved ${far.toFixed(1)}`);
        expect(allFinite(w)).toBe(true);
      }
      // Some places lie over nothing, or the shell knocks the rig off the ground.
      expect(tried).toBeGreaterThan(24);
      expect(stuck).toEqual([]);
    }
  });
});

describe('a Core out of its cradle', () => {
  it('is a ball that flies clear of its rig, rolls downhill, jumps by itself and has a weak drive', () => {
    const start = (drive: number, x0: number): { x: number; alive: number; hops: boolean[]; top: number; rolled: number } => {
      const w = createWorld({ map: 'proving', seed: 7 });
      const ground = surfaceBelow(w.terrain!, x0, 400);
      const r = addRig(w, starterRig(0, x0, ground - 45));
      const core = w.rigCore[r]!;
      run(w, 60);
      expect(eject(w, r, 90)).toBe(true);
      expect(w.rigOut[r]).toBe(1);
      expect(countEvents(w, EV.CORE_OUT)).toBe(1);
      expect(eject(w, r, 90)).toBe(false);
      let top = Infinity;
      run(w, 60, () => { top = Math.min(top, w.jy[core]!); });
      run(w, 140);
      const rolled = w.jx[core]! - x0;
      if (drive === 0) return { x: 0, alive: w.rigAlive[r]!, hops: [], top: ground - top, rolled };
      const hops: boolean[] = [];
      for (let i = 0; i < 4; i++) {
        hops.push(hop(w, r, 90, 100));
        run(w, 20);
      }
      setControls(w, r, drive, false);
      run(w, 300);
      expect(allFinite(w)).toBe(true);
      return { x: w.jx[core]!, alive: w.rigAlive[r]!, hops, top: ground - top, rolled };
    };
    // On the flat: thrown up through the top of its own cradle, well clear of the wreck, and it stays about.
    const left = start(-1, 300);
    const right = start(1, 300);
    expect(left.top).toBeGreaterThan(110);
    expect(Math.abs(left.rolled)).toBeLessThan(40);
    // On the long gentle slope on the right (down toward larger x) it rolls away downhill.
    expect(start(0, 1600).rolled).toBeGreaterThan(60);
    // (How often it may is the business of the rules: live.test.ts.)
    expect(left.hops).toEqual([true, true, true, true]);
    expect(left.alive).toBe(1);
    expect(right.alive).toBe(1);
    // Its own drive is weak but it works: the one steering left ends up to the left of the other.
    expect(left.x).toBeLessThan(right.x - 8);
  });

  it('is lost when it falls out of the bottom of the world', () => {
    const w = createWorld({ map: 'proving', seed: 7 });
    // Right at the left edge of the map: drive off it.
    const r = addRig(w, starterRig(0, 60, 700 - 39));
    run(w, 30);
    setControls(w, r, -1, false);
    let lost = 0;
    run(w, 900, () => { lost += countEvents(w, EV.CORE_LOST); });
    expect(lost).toBe(1);
    expect(w.rigAlive[r]).toBe(0);
    expect(allFinite(w)).toBe(true);
  });
});
