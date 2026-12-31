import { describe, expect, it } from 'vitest';
import { GIRDER, ROCK, shellIndex } from '../constants';
import { makeRng, rngRange } from '../fixed';
import { MAPS } from '../maps';
import { EV, F_WHEEL, addRig, autoBalance, createWorld, eject, explodeAt, hop, rigMass, setControls, step } from '../physics';
import type { World } from '../physics';
import { RigDraft, crawlerRig, starterRig } from '../presets';
import { buildTerrain, solidAt, surfaceBelow } from '../terrain';
import type { MapPiece } from '../terrain';
import type { PartId, Rig } from '../types';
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

describe('the rim of a gap', () => {
  const BANK = 600;
  /** Two banks of rock at 700 with a gap from x = 600 on. `plate`: the banks end in a plate 10 units thick, like what is left of a bridge. */
  const banks = (gap: number, plate: boolean): World => {
    const back = plate ? 60 : 0;
    const row = (mat: number, x0: number, x1: number, y1: number): MapPiece => ({ mat, top: [x0, 700, x1, 700], bottom: [x0, y1, x1, y1], rough: 0, skin: 0 });
    const pieces = [row(ROCK, 0, BANK - back, 1100), row(ROCK, BANK + gap + back, 1600, 1100)];
    if (plate) pieces.push(row(GIRDER, BANK - 100, BANK, 710), row(GIRDER, BANK + gap, BANK + gap + 100, 710));
    return createWorld({ terrain: buildTerrain({ id: 'x', name: '', w: 1600, h: 1100, ruin: 'none', starts: [], pieces }, 1, []), seed: 1 });
  };
  /** The plain cart of the first missions, or one with a gun on top, which is heavier. */
  const cart = (x: number, y: number, wheel: PartId, gun = false): Rig => {
    const d = new RigDraft(0, x, y);
    for (const s of [-1, 1]) d.beam(2 * s, 2, 4 * s, 3, 'steel').beam(2 * s, 0, 4 * s, 3, 'steel').part(4 * s, 3, wheel);
    if (gun) d.beam(-2, -2, 0, -4).beam(2, -2, 0, -4).part(0, -4, 'cannon', 0);
    return d.rig;
  };
  /** Where it comes down with its rear wheel over the gap, or on the rim behind it: 24 places. */
  const place = (k: number): number => BANK + 170 + Math.round(k * 4.3);

  it('does not hold a rig that comes down on it with its rear wheel over the gap', () => {
    const held: string[] = [];
    for (const plate of [false, true]) {
      for (const wheel of ['wheel', 'bigwheel', 'giantwheel', 'track'] as const) {
        for (const gun of [false, true]) {
          for (let k = 1; k <= 24; k++) {
            const w = banks(200, plate);
            const r = addRig(w, cart(place(k), 590, wheel, gun));
            for (let j = 0; j < w.nj; j++) w.jvx[j] = (k % 3) * 90;
            setControls(w, r, 1, false);
            // (With auto-upright, as in every battle.)
            w.rigAuto[r] = 1;
            const core = w.rigCore[r]!;
            let ticks = 0;
            // (Whoever comes down too short falls into the gap: that is no fault.)
            while (w.jx[core]! < 1000 && w.jy[core]! < 760 && w.rigAlive[r] !== 0 && ticks++ < 600) { autoBalance(w, r, true, false); step(w); }
            if (ticks >= 600) held.push(`${wheel}${gun ? ' with a gun' : ''} on ${plate ? 'a plate' : 'rock'} from ${place(k)}`);
            expect(allFinite(w)).toBe(true);
          }
        }
      }
    }
    expect(held).toEqual([]);
  }, 60000);

  it('is climbed by the pull of the struts, and of the underside of the cradle: only with the throttle, and never with the brakes on', () => {
    // A cart that hangs on the plate by a strut, and a heavier one that lies on the rim with its belly.
    for (const [what, plate, k, gun] of [['strut', true, 1, false], ['belly', false, 12, true]] as const) {
      const go = (drive: number, brace: boolean): { x: number; crept: number } => {
        const w = banks(200, plate);
        const r = addRig(w, cart(place(k), 590, 'wheel', gun));
        for (let j = 0; j < w.nj; j++) w.jvx[j] = (k % 3) * 90;
        setControls(w, r, drive, brace);
        const core = w.rigCore[r]!;
        run(w, 300);
        const x = w.jx[core]!;
        run(w, 300);
        return { x: w.jx[core]!, crept: Math.abs(w.jx[core]! - x) };
      };
      expect(go(1, false).x, what).toBeGreaterThan(1000);
      for (const [drive, brace] of [[0, false], [1, true]] as const) {
        const { x, crept } = go(drive, brace);
        expect(x, `${what}, ${brace ? 'braced' : 'no throttle'}`).toBeLessThan(BANK + 300);
        expect(crept, `${what}, ${brace ? 'braced' : 'no throttle'}`).toBeLessThan(0.5);
      }
    }
  });

  it('the pull of the struts moves a rig that lies on them with its wheels in the air: not without the throttle, and not with the brakes on', () => {
    const row = (x0: number, x1: number, y0: number): MapPiece => ({ mat: ROCK, top: [x0, y0, x1, y0], bottom: [x0, 1100, x1, 1100], rough: 0, skin: 0 });
    const go = (drive: number, brace: boolean): number => {
      // Two posts, right under the struts.
      const w = createWorld({ terrain: buildTerrain({ id: 'x', name: '', w: 1600, h: 1100, ruin: 'none', starts: [], pieces: [row(761, 770, 700), row(830, 839, 700), row(0, 1600, 900)] }, 1, []), seed: 1 });
      const d = new RigDraft(0, 800, 660);
      for (const s of [-1, 1]) d.beam(2 * s, 2, 6 * s, 2, 'steel').beam(2 * s, 0, 6 * s, 2, 'steel').part(6 * s, 2, 'wheel');
      const r = addRig(w, d.rig);
      setControls(w, r, 0, true);
      run(w, 120);
      const x = w.jx[w.rigCore[r]!]!;
      setControls(w, r, drive, brace);
      run(w, 60);
      return Math.abs(w.jx[w.rigCore[r]!]! - x);
    };
    expect(go(1, false)).toBeGreaterThan(5);
    expect(go(0, false)).toBeLessThan(0.1);
    expect(go(1, true)).toBeLessThan(0.1);
  });

  it('does not wedge tracks between the end of a bridge and a slab beyond it: what is pressed into the edge behind slips off', () => {
    const row = (mat: number, x0: number, x1: number, y0: number, y1: number): MapPiece => ({ mat, top: [x0, y0, x1, y0], bottom: [x0, y1, x1, y1], rough: 0, skin: 0 });
    const pieces = [row(ROCK, 0, 540, 700, 1400), row(GIRDER, 500, 600, 700, 712), row(ROCK, 688, 758, 730, 780), row(ROCK, 1100, 2000, 900, 1400)];
    const held: string[] = [];
    for (const [ex, ey] of [[5, 4], [6, 3]] as const) {
      for (let k = 0; k < 6; k++) {
        const w = createWorld({ terrain: buildTerrain({ id: 'x', name: '', w: 2000, h: 1400, ruin: 'none', starts: [], pieces }, 1, []), seed: 1 });
        const d = new RigDraft(0, 420 + k * 9, 674 - ey * 10);
        for (const s of [-1, 1]) d.beam(2 * s, 2, ex * s, ey, 'steel').beam(2 * s, 0, ex * s, ey, 'steel').beam(2 * s, -2, ex * s, ey, 'steel').part(ex * s, ey, 'track');
        const r = addRig(w, d.rig);
        setControls(w, r, 1, false);
        w.rigAuto[r] = 1;
        const core = w.rigCore[r]!;
        let ticks = 0;
        while (w.jx[core]! < 788 && w.jy[core]! < 1100 && w.rigAlive[r] !== 0 && ticks++ < 900) { autoBalance(w, r, true, false); step(w); }
        if (ticks >= 900) held.push(`tracks at ${ex}, ${ey} from ${420 + k * 9}`);
      }
    }
    expect(held).toEqual([]);
  });

  it('is no place to sink into: a wheel stays outside a thin plate', () => {
    const w = banks(200, true);
    const r = addRig(w, cart(BANK + 200 - 30 + 65, 590, 'wheel'));
    setControls(w, r, 1, false);
    let inside = 0;
    run(w, 240, () => {
      for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) if ((w.jFlags[j]! & F_WHEEL) !== 0 && solidAt(w.terrain!, w.jx[j]!, w.jy[j]!)) inside++;
    });
    expect(inside).toBe(0);
  });

  it('lets a rig stand that has stopped with a wheel over it, on a plate and on a slope as well: it does not creep or tremble', () => {
    const still = (w: World, r: number): number => {
      run(w, 240);
      const x0 = w.jx.slice(0, w.nj);
      const y0 = w.jy.slice(0, w.nj);
      let most = 0;
      run(w, 300, () => { for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) most = Math.max(most, Math.abs(w.jx[j]! - x0[j]!) + Math.abs(w.jy[j]! - y0[j]!)); });
      return most;
    };
    for (const wheel of ['wheel', 'bigwheel', 'giantwheel', 'track'] as const) {
      // (On an edge the giant wheel trembles by less than a unit, as it always has: its rim is asked at eight points, and they lie far apart.)
      const most = wheel === 'giantwheel' ? 1 : 0.5;
      for (const plate of [false, true]) {
        for (const over of [-52, -44, -38, -30, -24]) {
          const w = banks(200, plate);
          const r = addRig(w, cart(BANK + over, 640, wheel));
          expect(still(w, r), `${wheel}, ${over}, ${plate ? 'plate' : 'rock'}`).toBeLessThan(most);
        }
      }
      const w = createWorld({ map: 'proving', seed: 7 });
      const r = addRig(w, cart(800, 560, wheel));
      expect(still(w, r), `${wheel} on the ramp`).toBeLessThan(most);
    }
  });
});
