// Fuel tanks that go up.
import { describe, expect, it } from 'vitest';
import { FUEL_TANK, TANKS_PER_TICK, TANK_BLAST, TANK_CORE_MOST, finishCombat, giveLive, jointKey as k, partIndex, startCombat, stepCombat } from '../index';
import type { PartId, Rig } from '../index';
import { startingRig } from '../build';
import { BY_TANK, EV, EV_STRIDE, addRig, createWorld, hashWorld, jointOf, launch } from '../physics';
import type { World } from '../physics';
import { bridgeRig, towerRig } from '../presets';
import { SHELLS, shellIndex } from '../constants';
import { onFloor, run } from './helpers';
import { flatMatch } from './matchHelpers';

const TANK = partIndex('tank');
const fit = (rig: Rig, kind: PartId, ...at: [number, number][]): Rig => ({ ...rig, parts: [...rig.parts.filter((p) => !at.some(([x, y]) => k(x, y) === p.at)), ...at.map(([x, y]) => ({ at: k(x, y), kind, facing: 0, wear: 0 }))] });
const AROUND: [number, number][] = [[-2, -2], [0, -2], [2, -2], [2, 0], [2, 2], [0, 2], [-2, 2], [-2, 0]];
/** A scratch is enough: something small hits the tank on this joint. */
function hit(w: World, r: number, at: [number, number], by: number): void {
  const j = jointOf(w, r, k(at[0], at[1]));
  w.jPartWear[j] = 0.999;
  launch(w, shellIndex('pellet'), w.jx[j]!, w.jy[j]! - 3, 0, 600, by, 0);
  for (let i = 0; i < w.ns; i++) w.shState[i] = 1;
}
const bangs = (w: World): number[][] => { const out: number[][] = []; for (let e = 0; e < w.nev; e++) if (w.events[e * EV_STRIDE] === EV.TANK) out.push(Array.from(w.events.subarray(e * EV_STRIDE, (e + 1) * EV_STRIDE))); return out; };

describe('a fuel tank that is destroyed', () => {
  it('goes up, the harder the fuller it is, and says so', () => {
    const wear = (full: number): { lost: number; event: number[]; hole: number } => {
      const w = onFloor(fit(towerRig(0, 0, 0, true), 'tank', [2, -10]));
      run(w, 30);
      w.rigFull[0] = full;
      hit(w, 0, [2, -10], -1);
      let event: number[] = [];
      run(w, 5, () => { event = bangs(w)[0] ?? event; });
      let lost = 0;
      for (let b = 0; b < w.nb; b++) lost += w.bWear[b]!;
      return { lost, event, hole: w.newCarves.length };
    };
    const [empty, half, full] = [wear(0), wear(0.5), wear(1)];
    expect(full.event.slice(3, 5)).toEqual([0, 1]);
    expect(half.event[4]).toBe(0.5);
    expect(full.event[5]).toBe(TANK_BLAST.full.r);
    expect(half.lost).toBeGreaterThan(empty.lost * 1.5);
    expect(full.lost).toBeGreaterThan(half.lost * 1.3);
  });

  it('never takes a healthy Core, also not eight full ones right around it, in planned and in live battles', () => {
    for (const live of [false, true]) {
      for (const first of [0, 3, 5]) {
        const s = { ...flatMatch([150, 550], 6), ...(live ? { live: true as const } : {}) };
        s.rigs[0] = fit(s.rigs[0]!, 'tank', ...AROUND);
        const c = startCombat(s, [null, null]);
        while (c.tick < 40) stepCombat(c);
        let gone = 0;
        // All of them battered: the first sets off the rest.
        for (const [x, y] of AROUND) c.world.jPartWear[jointOf(c.world, 0, k(x, y))] = 0.7;
        hit(c.world, 0, AROUND[first]!, 1);
        for (let i = 0; i < 200; i++) { stepCombat(c); gone += bangs(c.world).length; }
        expect(gone, `live ${live}`).toBe(8);
        expect(c.world.rigAlive[0]).toBe(1);
        expect(c.world.rigHp[0]).toBeGreaterThanOrEqual(1 - TANK_CORE_MOST - 0.03);
        while (!c.done) stepCombat(c);
        expect(finishCombat(c).rigs[0]!.alive).toBe(true);
      }
    }
  });

  it('sets off a row, a few in a tick, always in the same order', () => {
    const row: [number, number][] = [];
    for (let i = 0; i < 16; i++) row.push([-16 + i * 2, -2]);
    const play = (): { hash: string; most: number; all: number; ticks: number } => {
      const w = createWorld({ floorY: 62.5 });
      addRig(w, fit(bridgeRig(0, 0, 0), 'tank', ...row.filter(([x]) => x < -1 || x > 1)));
      run(w, 30);
      for (let j = 0; j < w.nj; j++) if (w.jPart[j] === TANK) w.jPartWear[j] = 0.6;
      hit(w, 0, [-16, -2], -1);
      let most = 0, all = 0, from = 0, to = 0;
      run(w, 120, (i) => { const n = bangs(w).length; most = Math.max(most, n); all += n; if (n > 0) { if (from === 0) from = i; to = i; } });
      return { hash: hashWorld(w), most, all, ticks: to - from };
    };
    const once = play();
    expect(once.all).toBeGreaterThan(5);
    expect(once.most).toBeLessThanOrEqual(TANKS_PER_TICK);
    expect(play()).toEqual(once);
  });

  it('the harm counts for whoever destroyed it, also harm to others; the row of tanks in the table is its own', () => {
    const w = createWorld({ floorY: 0 });
    addRig(w, { ...fit(startingRig(0, 40), 'tank', [4, -1]), x: 0, y: -40 });
    addRig(w, { ...startingRig(1, 40), x: 96, y: -40 });
    addRig(w, { ...startingRig(2, 40), x: 900, y: -40 });
    run(w, 20);
    hit(w, 0, [4, -1], 2);
    const before = w.rigDealt[2]!;
    run(w, 6);
    expect(w.dealtBy[BY_TANK]).toBeGreaterThan(5);
    expect(w.dealtBy.length).toBe(SHELLS.length + 2);
    expect(w.rigDealt[2]! - before).toBeGreaterThanOrEqual(w.dealtBy[BY_TANK]!);
    let other = 0;
    for (let b = w.rigB0[1]!; b < w.rigB1[1]!; b++) other += w.bWear[b]!;
    expect(other).toBeGreaterThan(0);
  });

  it('is as full as the rig at that moment, and its share of the fuel is gone', () => {
    const s = { ...flatMatch([150, 550], 6), live: true as const };
    s.rigs[0] = fit(fit(s.rigs[0]!, 'tank', [2, -4], [-2, -4]), 'thruster', [4, -1], [-4, -1]);
    const c = startCombat(s, [null, null]);
    giveLive(c, { tick: 20, seat: 0, act: { t: 'burn', on: true } });
    while (c.tick < 260) stepCombat(c);
    const share = c.runs[0]!.fuel / 60 / (FUEL_TANK + 240);
    expect(share).toBeLessThan(0.8);
    hit(c.world, 0, [2, -4], 1);
    let full = -1;
    for (let i = 0; i < 6 && full < 0; i++) { stepCombat(c); full = bangs(c.world)[0]?.[4] ?? -1; }
    expect(full).toBeGreaterThan(share - 0.02);
    expect(full).toBeLessThanOrEqual(share);
    expect(c.runs[0]!.tanks).toBe(1);
  });
});
