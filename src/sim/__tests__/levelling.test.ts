import { describe, expect, it } from 'vitest';
import { startingRig } from '../build';
import { giveLive, levelReady, levelling, fuelNow, startCombat, stepCombat } from '../combat';
import type { Combat } from '../combat';
import { DIRT, FUEL_TANK, GEARS, GEAR_JETS, GEAR_LEGS, GYRO_TICKS, LEAP_WAIT, TICK_RATE, shellIndex } from '../index';
import { cosDeg, sinDeg } from '../fixed';
import { createMatch, finishCombat, hashState } from '../match';
import { addRig, createWorld, hashWorld, holdLevel, hop, launch, levelOnce, rigMass, rigTilt, setControls, step } from '../physics';
import type { World } from '../physics';
import { checkPlan } from '../plan';
import { bigRig, crawlerRig, layDown, refit, starterRig, stiltRig, towerRig, trackRig } from '../presets';
import { buildTerrain } from '../terrain';
import type { GearId, LiveAct, MatchState, Order, Rig } from '../types';
import { allFinite, run } from './helpers';

/** Dirt that goes up to the right by so many degrees; the middle of it is at x = 1000. */
function hill(slope: number): World {
  const W = 2000;
  const rise = (sinDeg(slope) / cosDeg(slope)) * W;
  const left = 900 + Math.max(0, rise);
  const h = 1300 + Math.abs(rise);
  return createWorld({ terrain: buildTerrain({ id: 'x', name: '', w: W, h, ruin: 'none', starts: [], pieces: [{ mat: DIRT, top: [0, left, W, left - rise], bottom: [0, h, W, h], rough: 0, skin: 0 }] }, 1, []) });
}

const RIGS: readonly (readonly [string, Rig])[] = [
  ['the rig of round 1', startingRig(0, 40)], ['a crawler', crawlerRig(0, 0, 0)], ['a tower', towerRig(0, 0, 0, true)],
  ['a rig on tracks', trackRig(0, 0, 0)], ['a big rig of 200 beams', bigRig(0, 0, 0)], ['a Core on long legs', stiltRig(0, 0, 0)],
];

/** The rig with this gear, turned clockwise by so many degrees on the slope and come to rest. */
function lying(rig: Rig, gear: GearId, degrees: number, slope = 0): World {
  const w = hill(slope);
  addRig(w, { ...refit(rig, { gear }), x: 1000, y: 400 });
  layDown(w, 0, degrees - slope);
  run(w, 90);
  return w;
}
const broken = (w: World): number => w.bBroken.slice(0, w.nb).reduce((n, b) => n + b, 0);
/** Degrees between the rig and the ground, -179 to 180. */
const off = (w: World, slope = 0): number => ((((slope - rigTilt(w, 0) + 180) % 360) + 360) % 360) - 180;
const y = (w: World): number => w.jy[w.rigCore[0]!]!;
const start = (w: World, gear: GearId): void => { if (gear !== 'legs') holdLevel(w, 0, true); else expect(levelOnce(w, 0)).toBe(true); };

describe('getting level with the ground', () => {
  for (const [gear, most] of [['gyro', 3], ['jets', 2.7], ['legs', 3.2]] as const) {
    for (const [name, rig] of RIGS) {
      it(`the ${gear} stand ${name} up from both sides and from its roof, and it stays whole and up`, () => {
        for (const lies of [90, -90, 180]) {
          const w = lying(rig, gear, lies);
          const whole = broken(w);
          start(w, gear);
          let up = -1;
          let fast = 0;
          for (let i = 0; i < 300; i++) {
            step(w);
            if (up < 0 && Math.abs(off(w)) < 10) up = i;
            fast = Math.max(fast, Math.abs(w.jvx[w.rigCore[0]!]!));
          }
          expect(up, `lying ${lies}`).toBeGreaterThanOrEqual(0);
          expect(up / 60).toBeLessThan(most);
          expect(Math.abs(off(w)), `lying ${lies}`).toBeLessThan(6);
          expect(broken(w), `lying ${lies}`).toBe(whole);
          // Not thrown sideways.
          expect(fast).toBeLessThan(520);
          expect(allFinite(w)).toBe(true);
        }
      });
    }
  }

  it('means along the slope, not upright, and at most 45 degrees', () => {
    for (const gear of ['gyro', 'jets', 'legs'] as const) {
      for (const slope of [20, -20]) {
        const w = lying(startingRig(0, 40), gear, 90, slope);
        start(w, gear);
        run(w, 240);
        expect(Math.abs(rigTilt(w, 0) - slope), `${gear} on ${slope}`).toBeLessThan(5);
      }
    }
    const steep = lying(crawlerRig(0, 0, 0), 'gyro', 0, 60);
    holdLevel(steep, 0, true);
    run(steep, 8);
    expect(steep.rigSlope[0]).toBe(-45);
  });

  it('the legs set a tall rig no steeper than it could stand, gyro and jets hold it along the slope', () => {
    const slopeOf = (gear: GearId, rig: Rig): number => {
      const w = lying(rig, gear, 0, 25);
      start(w, gear);
      run(w, 6);
      return w.rigSlope[0]!;
    };
    const tower = towerRig(0, 0, 0, true);
    for (const gear of ['gyro', 'jets'] as const) expect(slopeOf(gear, tower)).toBeLessThan(-15);
    expect(slopeOf('legs', tower)).toBeGreaterThan(-12);
    expect(slopeOf('legs', startingRig(0, 40))).toBeLessThan(-18);
  });

  it('jets hold a tall rig on a slope for as long as they are held, and it falls when they let go', () => {
    const w = hill(25);
    addRig(w, { ...refit(towerRig(0, 0, 0, true), { gear: 'jets' }), x: 1000, y: 400 });
    layDown(w, 0, -25);
    holdLevel(w, 0, true);
    for (let i = 0; i < 600; i++) { step(w); expect(Math.abs(off(w, 25))).toBeLessThan(12); }
    holdLevel(w, 0, false);
    run(w, 300);
    expect(Math.abs(off(w, 25))).toBeGreaterThan(45);
  });

  it('the jets are quick, the legs lift, the gyro does neither', () => {
    const timed = (gear: GearId): { up: number; high: number } => {
      const w = lying(startingRig(0, 40), gear, 90);
      const from = y(w);
      start(w, gear);
      let up = 999;
      let high = 0;
      for (let i = 0; i < 240; i++) { step(w); if (up === 999 && Math.abs(off(w)) < 10) up = i; high = Math.max(high, from - y(w)); }
      return { up, high };
    };
    const [gyro, jets, legs] = [timed('gyro'), timed('jets'), timed('legs')];
    expect(jets.up).toBeLessThan(60);
    expect(gyro.up).toBeGreaterThan(jets.up * 1.8);
    expect(legs.high).toBeGreaterThan(30);
    expect(legs.high).toBeLessThan(50);
    expect(jets.high).toBeLessThan(20);
  });

  it('works in the air, toward the ground it will come down on', () => {
    for (const gear of ['gyro', 'jets'] as const) {
      const w = hill(20);
      addRig(w, { ...refit(startingRig(0, 40), { gear }), x: 1000, y: 100 });
      // (The gyro needs its time: from further over it is not there yet when the ground comes.)
      layDown(w, 0, gear === 'jets' ? 70 : 30);
      for (let j = 0; j < w.nj; j++) { w.jy[j] = w.jy[j]! - 200; w.jpy[j] = w.jy[j]!; w.jsy[j] = w.jy[j]!; }
      start(w, gear);
      let air = 0;
      while (w.bodyTouch[w.jBody[w.rigCore[0]!]!] === 0 && air++ < 200) step(w);
      expect(air).toBeGreaterThan(40);
      expect(Math.abs(rigTilt(w, 0) - 20), gear).toBeLessThan(gear === 'jets' ? 6 : 14);
    }
  });

  it('the legs carry a heavy rig out of a crater that holds it, when it drives', () => {
    const leave = (gear: GearId): number => {
      const w = hill(0);
      launch(w, shellIndex('howitzer'), 1000, 840, 0, 520, -1, 0);
      run(w, 60);
      addRig(w, { ...refit(bigRig(0, 0, 0), { gear }), x: 980, y: 400 });
      layDown(w, 0, 0);
      run(w, 120);
      setControls(w, 0, 1, false);
      for (let i = 0; i < 900; i++) {
        if (i % 300 === 60 && !levelOnce(w, 0)) holdLevel(w, 0, true);
        step(w);
        if (w.jx[w.rigCore[0]!]! > 1200) return i;
      }
      return -1;
    };
    expect(leave('gyro')).toBe(-1);
    expect(leave('legs')).toBeGreaterThan(0);
  });

  it('the legs need ground to stand on: they are no bridge and no parachute', () => {
    // A gap 260 wide and very deep, driven at with the engine running.
    const W = 2000;
    const gap = (): World => createWorld({ terrain: buildTerrain({ id: 'x', name: '', w: W, h: 1400, ruin: 'none', starts: [], pieces: [{ mat: DIRT, top: [0, 600, 1000, 600], bottom: [0, 1400, 1000, 1400], rough: 0, skin: 0 }, { mat: DIRT, top: [1260, 600, W, 600], bottom: [1260, 1400, W, 1400], rough: 0, skin: 0 }] }, 1, []) });
    for (const at of [930, 960, 990]) {
      const w = gap();
      addRig(w, { ...refit(startingRig(0, 40), { gear: 'legs' }), x: 700, y: 400 });
      layDown(w, 0, 0);
      setControls(w, 0, 1, false);
      let gone = false;
      for (let i = 0; i < 400 && !gone; i++) {
        if (w.jx[w.rigCore[0]!]! > at) levelOnce(w, 0);
        step(w);
        gone = y(w) > 700;
      }
      expect(gone, `from ${at}`).toBe(true);
    }
    // High in the air nothing happens but a fall.
    const high = hill(0);
    addRig(high, { ...refit(startingRig(0, 40), { gear: 'legs' }), x: 1000, y: 300 });
    run(high, 20);
    levelOnce(high, 0);
    const before = high.jvy[high.rigCore[0]!]!;
    run(high, 20);
    expect(high.jvy[high.rigCore[0]!]!).toBeGreaterThan(before + 100);
    expect(high.rigLevelT[0]).toBe(0);
  });

  it('jets that hold the rig level add nothing to a hop', () => {
    const height = (jets: boolean): number => {
      const w = lying(startingRig(0, 40), 'jets', 0);
      const from = y(w);
      let top = 0;
      holdLevel(w, 0, jets);
      hop(w, 0, 90, 100);
      for (let i = 0; i < 200; i++) { step(w); top = Math.max(top, from - y(w)); }
      return top;
    };
    expect(height(true)).toBeLessThan(height(false) * 1.05);
  });

  it('shows how far it has got and which way it turns', () => {
    const w = lying(startingRig(0, 40), 'legs', 90);
    expect([w.rigGear[0], w.rigLevelT[0], w.rigLevelDir[0]]).toEqual([GEAR_LEGS, 0, 0]);
    levelOnce(w, 0);
    expect(levelOnce(w, 0)).toBe(false);
    let last = 0;
    let ticks = 0;
    while (ticks++ < 200) {
      step(w);
      if (w.rigLevelT[0] === 0) break;
      // It lies on its right side: back to the left.
      if (ticks === 5) expect(w.rigLevelDir[0]).toBe(-1);
      expect(w.rigLevelT[0]!).toBeGreaterThanOrEqual(last);
      expect(w.rigLevelT[0]!).toBeLessThanOrEqual(1);
      last = w.rigLevelT[0]!;
    }
    expect(ticks).toBeGreaterThan(50);
    expect(ticks).toBeLessThan(155);
    // The gear is part of the rig's weight.
    expect(rigMass(w, 0) - rigMass(lying(startingRig(0, 40), 'gyro', 0), 0)).toBeCloseTo(GEARS[GEAR_LEGS]!.mass, 6);
  });

  it('gives the same world every time', () => {
    const play = (): string => {
      const w = createWorld({ map: 'proving', seed: 7 });
      (['gyro', 'jets', 'legs'] as const).forEach((gear, i) => addRig(w, { ...refit(i === 1 ? crawlerRig(1, 0, 0) : starterRig(i, 0, 0), { gear, wheels: (['track', 'giantwheel', 'bigwheel'] as const)[i]!, engine: i, tread: 2 - i }), x: 300 + i * 330, y: [640, 640, 440][i]! }));
      run(w, 500, (i) => {
        for (let r = 0; r < 3; r++) setControls(w, r, i % 240 < 150 ? 1 : -1, false);
        if (i % 160 === 90) { holdLevel(w, 0, i % 320 < 160); holdLevel(w, 1, i % 320 < 160); levelOnce(w, 2); }
      });
      return hashWorld(w);
    };
    expect(play()).toBe(play());
  });
});

describe('the rules of getting level', () => {
  const match = (gear: GearId | undefined, live: boolean): MatchState => {
    const s = createMatch({ map: 'proving', seed: 5, seats: 2, ...(live ? { live: true } : {}) });
    if (gear) s.rigs[0]!.gear = gear;
    return s;
  };
  const fight = (gear: GearId | undefined): { c: Combat; act: (a: LiveAct) => void; go: (n: number) => void } => {
    const c = startCombat(match(gear, true), [null, null]);
    return { c, act: (a): void => giveLive(c, { tick: c.tick, seat: 0, act: a }), go: (n): void => { for (let i = 0; i < n; i++) stepCombat(c); } };
  };
  const orders = (...list: Order[]): { build: never[]; orders: Order[] } => ({ build: [], orders: list });

  it('the gyro holds it for as long as it is asked to and needs no fuel', () => {
    const { c, act, go } = fight(undefined);
    go(30);
    expect(levelReady(c, 0)).toBe(1);
    expect(levelling(c, 0)).toBe(false);
    act({ t: 'level', on: true });
    go(200);
    expect(levelling(c, 0)).toBe(true);
    expect(fuelNow(c, 0)).toBe(FUEL_TANK);
    act({ t: 'level', on: false });
    go(100);
    expect(levelling(c, 0)).toBe(false);
    // Nor any to begin with.
    c.runs[0]!.fuel = 0;
    c.runs[0]!.dry = true;
    act({ t: 'level', on: true });
    go(3);
    expect(levelling(c, 0)).toBe(true);
    expect(levelReady(c, 0)).toBe(1);
  });

  it('a lean goes first, and level goes on after it', () => {
    const { c, act, go } = fight(undefined);
    go(30);
    act({ t: 'level', on: true });
    act({ t: 'lean', to: 30 });
    go(60);
    expect(rigTilt(c.world, 0)).toBeLessThan(-20);
    act({ t: 'lean', to: null });
    go(90);
    expect(Math.abs(rigTilt(c.world, 0))).toBeLessThan(8);
    expect(levelling(c, 0)).toBe(true);
  });

  it('the jets burn a little fuel only while they really push, need no time in between, and let go without fuel', () => {
    const { c, act, go } = fight('jets');
    go(40);
    act({ t: 'level', on: true });
    go(200);
    // On flat ground there is nothing to do.
    expect(fuelNow(c, 0)).toBe(FUEL_TANK);
    expect(levelling(c, 0)).toBe(true);
    let worked = 0;
    act({ t: 'lean', to: 60 });
    for (let i = 0; i < 30; i++) { go(1); if (c.world.rigWork[0] !== 0) worked++; }
    expect(worked).toBeGreaterThan(20);
    const row = GEARS[GEAR_JETS]!;
    expect(FUEL_TANK - fuelNow(c, 0)).toBeCloseTo((row.fuel * worked) / TICK_RATE - (8 * (30 - worked)) / TICK_RATE, 0);
    c.runs[0]!.fuel = 0;
    c.runs[0]!.dry = true;
    go(2);
    expect(levelReady(c, 0)).toBe(0);
    expect(c.world.rigWork[0]).toBe(0);
    // It falls back on its wheels, and the jets light again only once there is a little in the tank.
    act({ t: 'lean', to: null });
    go(60);
    expect(levelReady(c, 0)).toBe(0);
    go(30);
    expect(levelReady(c, 0)).toBe(1);
  });

  it('the legs take no fuel, but need time from one go to the next', () => {
    {
      const row = GEARS[GEAR_LEGS]!;
      const { c, act, go } = fight('legs');
      go(40);
      expect(levelReady(c, 0)).toBe(1);
      act({ t: 'level', on: true });
      act({ t: 'level', on: false });
      go(10);
      expect(levelling(c, 0)).toBe(true);
      expect(fuelNow(c, 0)).toBe(FUEL_TANK);
      expect(levelReady(c, 0)).toBeCloseTo(9 / row.reload, 1);
      act({ t: 'level', on: true });
      go(row.reload - 60);
      expect(levelling(c, 0)).toBe(false);
      // Asked for a little too early, it starts as soon as it may.
      go(60 - 10 - 10);
      act({ t: 'level', on: true });
      go(LEAP_WAIT);
      expect(levelling(c, 0)).toBe(true);
    }
  });

  it('the legs need the ground, the jets do not', () => {
    for (const gear of ['jets', 'legs'] as const) {
      const { c, act, go } = fight(gear);
      go(60);
      act({ t: 'hop', angle: 90, power: 100 });
      go(20);
      act({ t: 'level', on: true });
      go(3);
      expect(levelling(c, 0)).toBe(gear === 'jets');
    }
  });

  it('on the ground gyro and jets lean, legs do not; a plan may ask all of them', () => {
    const leant = (gear: GearId): number => {
      const { c, act, go } = fight(gear);
      go(30);
      act({ t: 'lean', to: 60 });
      go(90);
      return -rigTilt(c.world, 0);
    };
    expect(leant('gyro')).toBeGreaterThan(50);
    expect(leant('jets')).toBeGreaterThan(50);
    expect(Math.abs(leant('legs'))).toBeLessThan(5);
    const tilt: Order = { t: 'tilt', at: 10, len: 60, to: 40 };
    for (const gear of [undefined, 'jets', 'legs'] as const) expect(checkPlan(match(gear, false), 0, orders(tilt))).toMatchObject({ ok: true, notes: [], value: { orders: [tilt] } });
  });

  it('in a plan: reload and one thing at a time', () => {
    const code = (gear: GearId | undefined, ...list: Order[]): string => { const got = checkPlan(match(gear, false), 0, orders(...list)); return got.ok ? 'ok' : got.code; };
    const at = (...l: number[]): Order[] => l.map((t) => ({ t: 'level', at: t }));
    expect(code('legs', ...at(0, 300, 600, 900))).toBe('ok');
    expect(code('legs', ...at(0, 299))).toBe('RELOAD');
    for (const gear of [undefined, 'jets'] as const) {
      expect(code(gear, ...at(0, GYRO_TICKS))).toBe('ok');
      expect(code(gear, ...at(0, GYRO_TICKS - 1))).toBe('OVERLAP');
      expect(code(gear, { t: 'level', at: 0 }, { t: 'tilt', at: 60, len: 60, to: 20 })).toBe('OVERLAP');
    }
  });

  it('in a planned battle the order does it once', () => {
    for (const gear of [undefined, 'jets', 'legs'] as const) {
      const c = startCombat(match(gear, false), [orders({ t: 'level', at: 40 }), null]);
      let ticks = 0;
      for (let i = 0; i < 260; i++) { stepCombat(c); if (levelling(c, 0)) ticks++; }
      expect(ticks, gear ?? 'gyro').toBeGreaterThan(35);
      expect(ticks).toBeLessThanOrEqual(GYRO_TICKS);
      expect(c.world.rigGear[0]).toBe(gear === undefined ? 0 : gear === 'jets' ? GEAR_JETS : GEAR_LEGS);
    }
  });

  it('gear and tuning stay with the Core when the rig is lost, and count in the hash of the state', () => {
    const s = match('legs', false);
    Object.assign(s.rigs[0]!, { engine: 2, tread: 1 });
    const c = startCombat(s, [null, null]);
    giveLive(c, { tick: 5, seat: 0, act: { t: 'eject', angle: 90 } });
    while (!c.done) stepCombat(c);
    const after = finishCombat(c);
    expect(after.rigs[0]).toMatchObject({ gear: 'legs', engine: 2, tread: 1, beams: [], parts: [] });
    const other = structuredClone(after);
    other.rigs[0]!.tread = 2;
    expect(hashState(other)).not.toBe(hashState(after));
    delete other.rigs[0]!.tread;
    delete after.rigs[0]!.tread;
    expect(hashState(other)).toBe(hashState(after));
  });
});
