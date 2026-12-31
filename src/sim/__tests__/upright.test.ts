import { describe, expect, it } from 'vitest';
import { startingRig } from '../build';
import { autoOn, combatTicks, fuelNow, giveLive, startCombat, stepCombat } from '../combat';
import type { Combat } from '../combat';
import { AUTO_FUEL, DIRT, FUEL_TANK } from '../constants';
import { cosDeg, sinDeg } from '../fixed';
import { addRig, autoBalance, createWorld, jointOf, rigTilt, setControls, step } from '../physics';
import type { World } from '../physics';
import { checkPlan } from '../plan';
import { crawlerRig, layDown, refit, towerRig, trackRig } from '../presets';
import { buildTerrain } from '../terrain';
import { jointKey } from '../types';
import type { GearId, LiveAct, MatchState, Plan, Rig } from '../types';
import { flatMatch, orders } from './matchHelpers';

const GEARS: readonly GearId[] = ['gyro', 'jets', 'legs'];

function ground(top: number[], h = 1600): World {
  const W = top[top.length - 2]!;
  return createWorld({ terrain: buildTerrain({ id: 'x', name: '', w: W, h, ruin: 'none', starts: [], pieces: [{ mat: DIRT, top, bottom: [0, h, W, h], rough: 0, skin: 0 }] }, 1, []) });
}

/** A battle on flat ground with this rig in it, and the hands of its player. */
function fight(rig: Rig = startingRig(0, 40), gear: GearId = 'gyro', plan: Plan | null = null, live = true): { c: Combat; act: (a: LiveAct) => void; go: (n: number) => void } {
  const s: MatchState = flatMatch([300, 640]);
  if (live) s.live = true;
  Object.assign(s.rigs[0]!, { beams: rig.beams, parts: rig.parts, ...(gear === 'gyro' ? {} : { gear }) });
  const c = startCombat(s, [plan, null], { only: 0 });
  return { c, act: (a): void => giveLive(c, { tick: c.tick, seat: 0, act: a }), go: (n): void => { for (let i = 0; i < n && !c.done; i++) stepCombat(c); } };
}
const lean = (c: Combat): number => Math.abs(rigTilt(c.world, 0));

describe('balancing', () => {
  it('is on unless the plan says off, in planned and in live rounds, and goes on and off by hand in a live one', () => {
    for (const live of [false, true]) {
      const s = flatMatch();
      if (live) s.live = true;
      const kept = (auto: unknown): Plan => { const got = checkPlan(s, 0, { build: [], orders: [], auto }); if (!got.ok) throw new Error(got.code); return got.value; };
      expect(kept(false)).toEqual({ build: [], orders: [], auto: false });
      for (const other of [true, undefined, 0, 'off', null]) expect(kept(other)).toEqual({ build: [], orders: [] });
      const c = startCombat(s, [{ build: [], orders: [], auto: false }, null]);
      expect([autoOn(c, 0), autoOn(c, 1), autoOn(c, 7)]).toEqual([false, true, false]);
      expect([c.world.rigAuto[0], c.world.rigAuto[1]]).toEqual([0, 1]);
      giveLive(c, { tick: 0, seat: 0, act: { t: 'auto', on: true } });
      stepCombat(c);
      expect(autoOn(c, 0)).toBe(live);
    }
  });

  it('stands a rig that lies on its side or its roof up again, whatever it is fitted with, and lets go of it', () => {
    for (const rig of [startingRig(0, 40), crawlerRig(0, 0, 0), towerRig(0, 0, 0, true, 6)]) for (const gear of GEARS) for (const lies of [90, -90, 180]) {
      const { c, go } = fight(rig, gear);
      go(20);
      layDown(c.world, 0, lies);
      go(12);
      expect(c.world.rigAuto[0]).toBe(2);
      go(260);
      expect(lean(c), `${gear}, ${lies}`).toBeLessThan(12);
      expect(c.world.rigAuto[0], `${gear}, ${lies}`).toBe(1);
    }
  });

  it('also one whose cradle is so damaged that a joint of it swings loose', () => {
    for (const gear of GEARS) {
      const { c, go } = fight(crawlerRig(0, 0, 0), gear);
      const w = c.world;
      go(20);
      const loose = jointOf(w, 0, jointKey(-2, 0));
      // All of its beams but one.
      let left = 1;
      for (let b = w.rigB0[0]!; b < w.rigB1[0]!; b++) if ((w.bA[b] === loose || w.bB[b] === loose) && left-- <= 0) w.bBroken[b] = 1;
      w.topoDirty = true;
      layDown(w, 0, 100);
      go(300);
      const y = (gx: number, gy: number): number => w.jy[jointOf(w, 0, jointKey(gx, gy))]!;
      // (How it lies can only be guessed from the joints that are left.)
      expect(Math.abs(y(-5, 3) - y(5, 3)), gear).toBeLessThan(35);
      expect(y(5, 3), gear).toBeGreaterThan(y(0, -4) + 40);
    }
  });

  it('leaves a rig where it lies when it is switched off', () => {
    for (const gear of GEARS) {
      const { c, act, go } = fight(startingRig(0, 40), gear);
      act({ t: 'auto', on: false });
      go(20);
      layDown(c.world, 0, 90);
      go(200);
      expect(lean(c)).toBeGreaterThan(60);
      expect(c.world.rigAuto[0]).toBe(0);
      act({ t: 'auto', on: true });
      go(260);
      expect(lean(c)).toBeLessThan(12);
    }
  });

  it('brings whoever drives off a cliff down on the wheels', () => {
    let fell = 0;
    for (const gear of GEARS) for (const rig of [startingRig(0, 40), crawlerRig(0, 0, 0), towerRig(0, 0, 0, true, 6), trackRig(0, 0, 0)]) for (const deep of [120, 300, 600]) for (const auto of [true, false]) {
      const w = ground([0, 700, 1000, 700, 1004, 700 + deep, 2400, 700 + deep]);
      addRig(w, { ...refit(rig, { gear }), x: 860, y: 500 });
      layDown(w, 0, 0);
      w.rigAuto[0] = auto ? 1 : 0;
      let after = 0;
      for (let i = 0; i < 1200 && after < 300; i++) {
        if (w.jy[w.rigCore[0]!]! > 700) after++;
        setControls(w, 0, after < 60 ? 1 : 0, false);
        autoBalance(w, 0, true, true);
        step(w);
      }
      expect(after).toBe(300);
      if (auto) expect(Math.abs(rigTilt(w, 0)), `${gear}, ${deep} deep`).toBeLessThan(15);
      else if (Math.abs(rigTilt(w, 0)) > 45) fell++;
    }
    expect(fell).toBeGreaterThan(8);
  });

  it('is not set off by a steep climb or a rough ride', () => {
    for (const slope of [30, -30, 45]) {
      const rise = (sinDeg(slope) / cosDeg(slope)) * 1400;
      const w = ground([0, 1600, 600, 1600, 2000, 1600 - rise, 2600, 1600 - rise], 3200);
      addRig(w, { ...refit(trackRig(0, 0, 0), { tread: 3, engine: 3 }), x: 400, y: 1400 });
      layDown(w, 0, 0);
      w.rigAuto[0] = 1;
      for (let i = 0; i < 600; i++) {
        setControls(w, 0, 1, false);
        autoBalance(w, 0, true, true);
        step(w);
        expect(w.rigAuto[0], `${slope} degrees, tick ${i}`).toBe(1);
      }
      expect(w.jx[w.rigCore[0]!]!).toBeGreaterThan(900);
    }
  });

  it('gives way to the hand: a lean, level, and the spin of a hop', () => {
    const { c, act, go } = fight();
    go(20);
    act({ t: 'lean', to: 80 });
    for (let i = 0; i < 120; i++) { go(1); expect(c.world.rigAuto[0]).toBe(1); }
    expect(lean(c)).toBeGreaterThan(60);
    act({ t: 'lean', to: null });
    go(260);
    expect(lean(c)).toBeLessThan(12);
    act({ t: 'hop', angle: 90, power: 100, spin: 100 });
    let most = 0;
    for (let i = 0; i < 50; i++) { go(1); most = Math.max(most, lean(c)); if (i < 40) expect(c.world.rigAuto[0]).toBe(1); }
    expect(most).toBeGreaterThan(120);
    go(300);
    expect(lean(c)).toBeLessThan(12);
  });

  it('leaves the side jets enough fuel for a hop', () => {
    const { c, go } = fight(startingRig(0, 40), 'jets');
    for (let i = 0; i < 40; i++) {
      go(20);
      layDown(c.world, 0, i % 2 === 0 ? 170 : -170);
      c.runs[0]!.fuel = Math.min(c.runs[0]!.fuel, (AUTO_FUEL + 2) * 60);
      go(20);
      expect(fuelNow(c, 0)).toBeGreaterThan(AUTO_FUEL - 1);
    }
    expect(fuelNow(c, 0)).toBeLessThan(FUEL_TANK);
  });

  it('gives a rig that is held down a rest, and lets everything come to rest after the bell', () => {
    // A lopsided rig that falls over again and again on its own.
    const beside: Rig = { ...startingRig(0, 40), parts: [{ at: startingRig(0, 40).parts.find((p) => p.kind === 'cannon')!.at, kind: 'howitzer', facing: 0, wear: 0 }] };
    for (const rig of [beside, towerRig(0, 0, 0, true)]) {
      const { c, go } = fight(rig);
      const end = combatTicks(c.before);
      go(end - 30);
      layDown(c.world, 0, 90);
      go(20);
      expect(c.world.rigAuto[0]).toBe(2);
      go(600);
      expect(c.done).toBe(true);
      expect(c.tick).toBeLessThan(end + 230);
    }
  });

  it('leaves a rig alone that is wedged in askew, and helps again when it falls', () => {
    const { c, go } = fight();
    go(20);
    layDown(c.world, 0, 60);
    go(10);
    expect(c.world.rigAuto[0]).toBe(2);
    // Whatever pushes, something holds it at 22 degrees.
    let still = 0;
    const w = c.world;
    for (let i = 0; i < 500; i++) {
      layDown(w, 0, 22 + rigTilt(w, 0));
      // (It is set down just above the ground, and shall touch it.)
      for (let j = w.rigJ0[0]!; j < w.rigJ1[0]!; j++) w.jy[j] = w.jy[j]! + 1.5;
      go(1);
      if (w.rigAuto[0] === 1) still++;
    }
    expect(still).toBeGreaterThan(200);
    layDown(c.world, 0, 90 + rigTilt(c.world, 0));
    go(300);
    expect(lean(c)).toBeLessThan(12);
  });

  it('works in a planned battle, too, and the same every time', () => {
    const ran = (auto: boolean): { tilt: number; x: number } => {
      const { c, go } = fight(startingRig(0, 40), 'gyro', { ...orders({ t: 'drive', at: 300, len: 60, dir: 1 }), ...(auto ? {} : { auto: false as const }) }, false);
      go(20);
      layDown(c.world, 0, 100);
      go(250);
      return { tilt: lean(c), x: c.world.jx[c.world.rigCore[0]!]! };
    };
    expect(ran(true).tilt).toBeLessThan(12);
    expect(ran(false).tilt).toBeGreaterThan(60);
    expect(ran(true)).toEqual(ran(true));
  });

  /** A cart on two wheels, 80 apart, above a slope that falls to the right by so many degrees. */
  const over = (steep: number, high: number, auto = true): { w: World; r: number; tilt: () => number; go: (n: number) => void } => {
    const W = 2400, low = 700 + (W * sinDeg(steep)) / cosDeg(steep), w = ground([0, 700, W, low], 4000), rig = startingRig(0, 40);
    const x = 1000, y = 700 + (x * sinDeg(steep)) / cosDeg(steep);
    const r = addRig(w, { ...rig, x, y: y - 80 - high });
    w.rigAuto[r] = auto ? 1 : 0;
    return { w, r, tilt: (): number => -rigTilt(w, r), go: (n): void => { for (let i = 0; i < n; i++) { autoBalance(w, r, true, false); step(w); } } };
  };

  it('is upright high above a slope, and turned along it when it comes down', () => {
    for (const steep of [20, 30]) {
      const { w, r, tilt, go } = over(steep, 700);
      go(50);
      expect(Math.abs(tilt()), `${steep}: in the air`).toBeLessThan(6);
      let n = 0;
      while (w.bodyTouch[w.jBody[w.rigCore[r]!]!] === 0 && n++ < 400) go(1);
      expect(n).toBeLessThan(400);
      expect(Math.abs(tilt() - steep), `${steep}: touching down at ${tilt()}`).toBeLessThan(10);
    }
  });

  it('drives along a slope on both wheels, up and down', () => {
    for (const steep of [15, 30]) for (const dir of [1, -1]) {
      const { w, r, go } = over(steep, 0);
      go(60);
      setControls(w, r, dir, false);
      let up = 0;
      const wheels = Array.from({ length: w.rigJ1[r]! - w.rigJ0[r]! }, (_, i) => w.rigJ0[r]! + i).filter((j) => w.jPart[j]! >= 0 && w.jr[j]! > 8 && jointKey(0, 0) !== w.jKey[j]).sort((a, b) => w.jy[b]! - w.jy[a]!);
      const feet = [...wheels].sort((a, b) => w.jx[a]! - w.jx[b]!);
      const gap = (j: number): number => { const drop = sinDeg(steep) / cosDeg(steep); return (700 + w.jx[j]! * drop - w.jy[j]!) * cosDeg(steep) - w.jr[j]!; };
      for (let i = 0; i < 180; i++) { go(1); if (Math.max(gap(feet[0]!), gap(feet[feet.length - 1]!)) > 8) up++; }
      expect(up, `${steep} degrees, ${dir > 0 ? 'down' : 'up'}`).toBeLessThan(25);
    }
  });
});
