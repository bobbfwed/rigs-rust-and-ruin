import { describe, expect, it } from 'vitest';
import { COMBAT_TICKS, fuelCost, fuelLeft, fuelTank } from '../../../sim/index';
import type { MatchState, Order } from '../../../sim/index';
import { PlanModel } from '../planModel';
import { MotionTrack, landingOf } from '../track';
import { testMatch } from './helpers';

describe('a jump in the plan', () => {
  it('lands at the first tick from which it stays down', () => {
    const air = [0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1, 0, 0, 0, 0];
    expect(landingOf(air, 1)).toBe(11);
    expect(landingOf(air.slice(0, 9), 1)).toBeNull(); // the run ends in the air
    expect(landingOf(new Array<number>(200).fill(0), 5)).toBeNull(); // never left the ground
  });

  it('comes from the rehearsal: it happens on the ground, lands later, and spin turns the rig', () => {
    const state = testMatch(2);
    const lands = (spin: number): { tick: number; tilt: number } => {
      const order: Order = { t: 'hop', at: 60, angle: 80, power: 100, ...(spin ? { spin } : {}) };
      const t = new MotionTrack();
      t.start(state, 0, { build: [], orders: [order] }, true);
      while (!t.work(50)) { /* to its end */ }
      const j = t.jump(60)!;
      expect(j.happens).toBe(true);
      expect(j.lands).toBeGreaterThan(70);
      return { tick: j.lands!, tilt: t.place(null, j.lands!)!.tilt };
    };
    const plain = lands(0), right = lands(8), left = lands(-8);
    expect(right.tilt).toBeLessThan(plain.tilt); // clockwise is below 0
    expect(left.tilt).toBeGreaterThan(plain.tilt);
  });

  it('says why there is no landing: too weak to lift the rig, or no ground to come down on', () => {
    const run = (state: MatchState, power: number): ReturnType<MotionTrack['jump']> => {
      const t = new MotionTrack();
      t.start(state, 0, { build: [], orders: [{ t: 'hop', at: 60, angle: 60, power }] }, true);
      while (!t.work(50)) { /* to its end */ }
      return t.jump(60);
    };
    const real = run(testMatch(2), 100)!;
    expect(real.why).toBeNull();
    // Made by hand: up, and never down again.
    const t = new MotionTrack();
    const air = [0, 0, ...new Array<number>(80).fill(1)];
    Object.assign(t, { now: { air, spent: air.map((_, i) => (i > 1 ? 100 : 0)), r: { ticks: air.length - 1 }, done: true } });
    expect(t.jump(1)).toEqual({ happens: true, lands: null, why: 'gone' });
    Object.assign(t, { now: { air: air.map(() => 0), spent: air.map((_, i) => (i > 1 ? 35 : 0)), r: { ticks: air.length - 1 }, done: true } });
    expect(t.jump(1)).toEqual({ happens: true, lands: null, why: 'weak' });
    // The battle came to rest soon after: the same.
    const flat = (n: number): object => ({ air: new Array<number>(n + 1).fill(0), spent: Array.from({ length: n + 1 }, (_, i) => (i > n - 20 ? 35 : 0)), r: { ticks: n }, done: true });
    Object.assign(t, { now: flat(90) });
    expect(t.jump(70)).toEqual({ happens: true, lands: null, why: 'weak' });
    // It ran out of time: nothing can be said.
    Object.assign(t, { now: flat(COMBAT_TICKS) });
    expect(t.jump(COMBAT_TICKS - 20)).toEqual({ happens: true, lands: null, why: null });
  });

  it('finds where a rig goes over, within the time asked for', () => {
    const t = new MotionTrack();
    Object.assign(t, { now: { r: { ticks: 5, tilt: [0, -30, -74, -76, -90, -90] }, done: true } });
    expect(t.falls(0, 5)).toBe(3);
    expect(t.falls(0, 2)).toBeNull();
  });

  it('spin and leaning survive the way to the host and back, and the fuel is the one of the rules', () => {
    const state = testMatch(2);
    const m = new PlanModel(state, 0);
    expect(m.add({ t: 'hop', at: 120, angle: 70, power: 60, spin: -35 }).ok).toBe(true);
    expect(m.add({ t: 'tilt', at: 400, len: 120, to: 30 }).ok).toBe(true);
    expect(fuelLeft(m.rig, m.plan().orders)).toBe(fuelTank(m.rig) - m.plan().orders.reduce((n, o) => n + fuelCost(o), 0));
    expect(m.add({ t: 'hop', at: 600, angle: 70, power: 100 })).toMatchObject({ ok: false, code: 'FUEL' });
    const back = new PlanModel(state, 0, JSON.parse(JSON.stringify(m.plan())) as ReturnType<PlanModel['plan']>);
    expect(back.plan()).toEqual(m.plan());
  });
});
