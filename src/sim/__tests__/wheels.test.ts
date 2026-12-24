import { describe, expect, it } from 'vitest';
import { applyBuild, partPrice, rigWorth, startingRig, tuneCost } from '../build';
import { DIRT, PARTS, PART_THRUSTER, PART_TRACK, PART_WHEEL, ROCK, TUNE_MOST, TUNE_PRICES, isWheel, partIndex, shellIndex } from '../constants';
import { cosDeg, makeRng, rngRange, sinDeg } from '../fixed';
import { createMatch } from '../match';
import { F_TRACK, addRig, createWorld, launch, leanTo, rigTilt, setControls, step } from '../physics';
import type { World } from '../physics';
import { shapeOf } from '../place';
import { RigDraft, bigRig, crawlerRig, layDown, refit, starterRig, stiltRig, towerRig, trackRig } from '../presets';
import { buildTerrain, surfaceBelow } from '../terrain';
import { jointKey } from '../types';
import type { PartId, Rig } from '../types';
import { allFinite, run } from './helpers';

const W = 1700;
function ground(slope: number, mat: number): World {
  const rise = (sinDeg(slope) / cosDeg(slope)) * W;
  const left = 700 + Math.max(0, rise);
  const h = 1100 + Math.abs(rise);
  return createWorld({ terrain: buildTerrain({ id: 'x', name: '', w: W, h, ruin: 'none', starts: [], pieces: [{ mat, top: [0, left, W, left - rise], bottom: [0, h, W, h], rough: 0, skin: 0 }] }, 1, []) });
}
/** A shell from above onto the ground at x. */
function hit(w: World, kind: string, x: number, angle: number): void {
  const y = surfaceBelow(w.terrain!, x, 5);
  const dx = cosDeg(angle);
  const dy = sinDeg(angle);
  launch(w, shellIndex(kind), x - dx * 50, y - 6 - dy * 50, dx * 520, dy * 520, -1, 0);
}
/** Puts a rig on the slope. (Straight up, a round wheel is nearer to a slope than its radius: it is lifted clear.) */
function put(w: World, rig: Rig, x: number, slope: number): void {
  addRig(w, { ...rig, x, y: 300 });
  layDown(w, 0, -slope);
  let r = 0;
  for (let j = 0; j < w.nj; j++) r = Math.max(r, w.jr[j]!);
  const up = r * (1 / cosDeg(slope) - 1);
  for (let j = 0; j < w.nj; j++) { w.jy[j] = w.jy[j]! - up; w.jpy[j] = w.jy[j]!; w.jsy[j] = w.jy[j]!; }
}
/** Ticks from x = 700 to x = 1000 with holes at 850, or -1. */
function cross(rig: Rig, slope: number, mat: number, holes: (w: World) => void, balance = false): number {
  const w = ground(slope, mat);
  holes(w);
  run(w, 80);
  put(w, rig, 520, slope);
  if (balance) leanTo(w, 0, 0);
  run(w, 40);
  setControls(w, 0, 1, false);
  let from = -1;
  for (let i = 0; i < 1500; i++) {
    step(w);
    const x = w.jx[w.rigCore[0]!]!;
    if (from < 0 && x > 700) from = i;
    if (x > 1000) return i - from;
  }
  return -1;
}
/** The steepest slope, in steps of 4 degrees, up which a rig gets 200 units from standing. */
function steepest(rig: Rig): number {
  let best = 0;
  for (let slope = 32; slope <= 76; slope += 4) {
    const w = ground(slope, DIRT);
    put(w, rig, 400, slope);
    leanTo(w, 0, -slope);
    setControls(w, 0, 1, false);
    run(w, 420);
    if ((w.jx[w.rigCore[0]!]! - 400) / cosDeg(slope) < 200) break;
    best = slope;
  }
  return best;
}
function speed(rig: Rig): number {
  const w = ground(0, DIRT);
  put(w, rig, 200, 0);
  setControls(w, 0, 1, false);
  run(w, 200);
  const x = w.jx[w.rigCore[0]!]!;
  run(w, 60);
  return w.jx[w.rigCore[0]!]! - x;
}
const broken = (w: World): number => w.bBroken.slice(0, w.nb).reduce((n, b) => n + b, 0);
const first = startingRig(0, 40);

describe('small holes', () => {
  it('do not stop the rig of round 1, without any upgrade: across nearly always, nearly always for less than a second', () => {
    let tries = 0;
    let across = 0;
    let quick = 0;
    for (const mat of [DIRT, ROCK]) {
      for (const slope of [0, 20, -20]) {
        const free = cross(first, slope, mat, () => { /* no hole */ });
        expect(free).toBeGreaterThan(0);
        for (const kind of ['cannon', 'pellet', 'bomblet', 'rail']) {
          for (let seed = 1; seed <= 5; seed++) {
            const rng = makeRng(seed * 101 + slope + mat);
            const ticks = cross(first, slope, mat, (w) => {
              const n = kind === 'cannon' || kind === 'rail' ? 1 : 6;
              // A railgun shoots flat: what it leaves is a long slot close under the surface.
              const angle = kind === 'rail' ? (seed % 2 === 0 ? rngRange(rng, 6, 20) : 180 - rngRange(rng, 6, 20)) : rngRange(rng, 45, 135);
              for (let k = 0; k < n; k++) hit(w, kind, 850 + (k - (n - 1) / 2) * (kind === 'pellet' ? 7 : 20), angle);
            });
            tries++;
            if (ticks >= 0) across++;
            if (ticks >= 0 && ticks - free < 60) quick++;
          }
        }
      }
    }
    expect(across / tries).toBeGreaterThanOrEqual(0.95);
    expect(quick / tries).toBeGreaterThanOrEqual(0.85);
  });

  it('on a hillside have no sheer wall on their upper side', () => {
    for (const kind of ['cannon', 'mortar', 'howitzer']) {
      for (const slope of [25, -25]) {
        const w = ground(slope, DIRT);
        hit(w, kind, 850, 90);
        run(w, 40);
        expect(w.newCarves).toHaveLength(1);
        let steep = 0;
        // Over twelve units, so that single cells do not count. (It was up to 1.9 for the cannon, 2.9 and 5.4 for the others.)
        for (let x = 650; x < 1050; x += 2) steep = Math.max(steep, Math.abs(surfaceBelow(w.terrain!, x + 12, 5) - surfaceBelow(w.terrain!, x, 5)) / 12);
        expect(steep, `${kind} on ${slope}`).toBeLessThan(kind === 'howitzer' ? 3.2 : 1.7);
      }
    }
  });
});

describe('sizes of wheels, and tracks', () => {
  it('stand in the table where drawing and the physics look for them', () => {
    expect([PART_WHEEL, PART_THRUSTER, PART_TRACK]).toEqual((['wheel', 'thruster', 'track'] as const).map(partIndex));
    expect(PARTS.filter((p) => isWheel(p.id)).map((p) => p.id)).toEqual(['wheel', 'bigwheel', 'giantwheel', 'track']);
    // What is bigger costs more, weighs more and is easier to hit.
    const [a, b, c] = (['wheel', 'bigwheel', 'giantwheel'] as const).map((k) => PARTS[partIndex(k)]!) as [typeof PARTS[0], typeof PARTS[0], typeof PARTS[0]];
    for (const [p, q] of [[a, b], [b, c]] as const) for (const key of ['r', 'mass', 'price'] as const) expect(q[key]).toBeGreaterThan(p[key]);
  });

  it('climb in clear steps, and tracks are slow', () => {
    const by = (wheels: PartId): number => steepest(refit(first, { wheels }));
    const [wheel, big, giant, track] = [by('wheel'), by('bigwheel'), by('giantwheel'), by('track')];
    expect(big).toBeGreaterThanOrEqual(wheel + 8);
    expect(giant).toBeGreaterThanOrEqual(big + 4);
    expect(track).toBeGreaterThanOrEqual(big + 4);
    expect(speed(refit(first, { wheels: 'track' }))).toBeLessThan(speed(first) * 0.75);
  });

  it('bigger ones get out of what holds a small one', () => {
    const of = (wheels: PartId): number => {
      let n = 0;
      for (let seed = 0; seed < 8; seed++) if (cross(refit(first, { wheels }), 0, seed % 2 ? DIRT : ROCK, (w) => hit(w, 'howitzer', 850, 50 + seed * 11), true) >= 0) n++;
      return n;
    };
    const small = of('wheel');
    for (const kind of ['bigwheel', 'giantwheel', 'track'] as const) expect(of(kind), kind).toBeGreaterThan(small);
  });

  it('a wheel pressed deep into the ground still feels it', () => {
    // (The edge of the ground is only a few units thick: a big wheel under a heavy rig once sank to its axle.)
    for (const wheels of ['bigwheel', 'giantwheel'] as const) {
      const w = ground(0, DIRT);
      put(w, refit(bigRig(0, 0, 0), { wheels }), 600, 0);
      setControls(w, 0, 1, false);
      run(w, 240, () => {
        for (let j = 0; j < w.nj; j++) if (w.jPart[j] === partIndex(wheels)) expect(700 - w.jy[j]!).toBeGreaterThan(w.jr[j]! - 6);
      });
    }
  });

  it('a rig stands on the ground with any of them, and stays whole', () => {
    for (const wheels of ['bigwheel', 'giantwheel', 'track'] as const) {
      for (const make of [starterRig, crawlerRig, stiltRig]) {
        const rig = refit(make(0, 0, 0), { wheels });
        expect(shapeOf(rig).bottom).toBe(shapeOf(make(0, 0, 0)).bottom - 8 + PARTS[partIndex(wheels)]!.r);
        const w = ground(0, ROCK);
        put(w, rig, 800, 0);
        run(w, 200);
        expect(Math.abs(rigTilt(w, 0))).toBeLessThan(4);
        expect(broken(w)).toBe(0);
      }
    }
  });

  it('two tracks whose joints share a beam are one belt, which drives along the whole beam', () => {
    /** Two tracks far apart, on a spike of rock between them. */
    const spike = (joined: boolean): { way: number; w: World } => {
      const w = createWorld({ terrain: buildTerrain({ id: 'x', name: '', w: W, h: 1000, ruin: 'none', starts: [], pieces: [{ mat: ROCK, top: [0, 700, 500, 700, 515, 676, 530, 700, W, 700], bottom: [0, 1000, W, 1000], rough: 0, skin: 0 }] }, 1, []) });
      const d = new RigDraft(0, 0, 0);
      for (const s of [-1, 1]) {
        d.beam(2 * s, 2, 6 * s, 3, 'steel').beam(2 * s, 0, 6 * s, 3, 'steel');
        d.part(6 * s, 3, 'track');
      }
      if (joined) d.beam(-6, 3, 6, 3, 'steel');
      put(w, d.rig, 400, 0);
      leanTo(w, 0, 0);
      setControls(w, 0, 1, false);
      run(w, 420);
      return { way: w.jx[w.rigCore[0]!]! - 400, w };
    };
    const belt = spike(true);
    expect(belt.way).toBeGreaterThan(400);
    expect(allFinite(belt.w)).toBe(true);
    expect(belt.way).toBeGreaterThan(spike(false).way);
    // One of the two shot off: no belt any more, a plain beam.
    const w = belt.w;
    const j = w.rigKeys[0]!.get(jointKey(6, 3))!;
    w.jFlags[j] = w.jFlags[j]! & ~F_TRACK;
    run(w, 30);
    expect(allFinite(w)).toBe(true);
  });

  it('the long rig on one belt climbs the 35 degree hill and crosses the steps without harm', () => {
    const w = createWorld({ map: 'proving', seed: 7 });
    addRig(w, trackRig(0, 560, 640));
    run(w, 60);
    setControls(w, 0, 1, false);
    let ticks = 0;
    while (w.jx[w.rigCore[0]!]! < 1500 && ticks++ < 1200) step(w);
    expect(ticks).toBeLessThan(1200);
    expect(broken(w)).toBe(0);
  });
});

describe('setting off', () => {
  it('is the same wherever on the map a rig stands, also in the very first tick of a battle', () => {
    const tilts = (make: () => Rig, x: number): number[] => {
      const w = createWorld({ floorY: 1000 });
      const rig = make();
      addRig(w, { ...rig, x, y: 1000 - shapeOf(rig).bottom - 0.5 });
      setControls(w, 0, 1, false);
      w.rigThrottle[0] = 1;
      const out: number[] = [];
      run(w, 90, () => { out.push(rigTilt(w, 0)); });
      return out;
    };
    for (const make of [(): Rig => first, (): Rig => crawlerRig(0, 0, 0), (): Rig => bigRig(0, 0, 0), (): Rig => towerRig(0, 0, 0, true), (): Rig => trackRig(0, 0, 0)]) {
      const [here, there] = [tilts(make, 0), tilts(make, 6000)];
      here.forEach((t, i) => expect(Math.abs(t - there[i]!), `tick ${i}`).toBeLessThanOrEqual(1));
    }
  });
});

describe('engine and tread', () => {
  it('an engine step is about 15% more speed, and pulls up steeper slopes; a tread step grips where a track slips', () => {
    const base = speed(first);
    for (let engine = 1; engine <= TUNE_MOST; engine++) expect(speed({ ...first, engine }) / base).toBeCloseTo(1 + 0.15 * engine, 1);
    expect(steepest({ ...first, engine: 3 })).toBeGreaterThan(steepest(first));
    // Also on the smallest wheels, without any more speed.
    expect(steepest({ ...first, tread: 3 })).toBeGreaterThanOrEqual(steepest(first) + 4);
    expect(speed({ ...first, tread: 3 })).toBeCloseTo(base, 0);
    const tracks = refit(first, { wheels: 'track' });
    expect(steepest({ ...tracks, tread: 3 })).toBeGreaterThanOrEqual(steepest(tracks) + 4);
  });

  it('are bought a step at a time, each dearer, and count in the worth of the rig', () => {
    const s = createMatch({ map: 'proving', seed: 3, seats: 2, startCredits: 2000 });
    const tune = (n: number): ReturnType<typeof applyBuild> => applyBuild(s, 0, Array.from({ length: n }, () => ({ t: 'tune' as const, what: 'engine' as const })));
    const got = tune(3);
    expect(got.ok && [got.value.engine, got.value.credits, tuneCost(got.value, 'engine')]).toEqual([3, 2000 - TUNE_PRICES.reduce((a, b) => a + b, 0), 0]);
    expect(got.ok && rigWorth(got.value) - rigWorth(s.rigs[0]!)).toBe(620);
    expect(tune(4)).toMatchObject({ ok: false, code: 'BEST' });
    const gear = applyBuild(s, 0, [{ t: 'gear', to: 'legs' }, { t: 'gear', to: 'jets' }, { t: 'gear', to: 'gyro' }]);
    expect(gear.ok && [gear.value.gear, gear.value.credits]).toEqual([undefined, 2000 - 160 - 120]);
    expect(applyBuild(s, 0, [{ t: 'gear', to: 'gyro' }])).toMatchObject({ ok: false, code: 'SAME' });
    expect(partPrice('track')).toBe(PARTS[PART_TRACK]!.price);
  });
});

describe('laying a rig down', () => {
  it('puts any rig on its side on the ground, in one piece, also before the first tick', () => {
    for (const rig of [starterRig(0, 0, 0), crawlerRig(0, 0, 0), towerRig(0, 0, 0, true)]) {
      const w = createWorld({ floorY: 0 });
      addRig(w, rig);
      layDown(w, 0, 90);
      expect(rigTilt(w, 0)).toBe(-90);
      let low = -Infinity;
      for (let j = 0; j < w.nj; j++) low = Math.max(low, w.jy[j]! + w.jr[j]!);
      expect(low).toBeCloseTo(-0.5, 6);
      run(w, 120);
      expect(broken(w)).toBe(0);
    }
  });
});
