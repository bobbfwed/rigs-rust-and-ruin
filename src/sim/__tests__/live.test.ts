// What players do while a battle runs: the Core by hand in every round, the whole rig in a live match.
import { describe, expect, it } from 'vitest';
import {
  CALM_TICKS, COMBAT_TICKS, CORE_JUMP_RELOAD, DOME_TICKS, FUEL_REGEN, FUEL_TANK, HOP_RELOAD, LEAP_WAIT, LIVE_TICKS, PARTS, checkPlan, combatTicks, coreState, createMatch, finishCombat, fuelNow, giveLive, guardLeft, hashState,
  jointKey as k, jumpReady, loaded, partIndex, readLive, startCombat, stepCombat,
} from '../index';
import type { Combat, LiveAct, LiveInput, MatchState, Plan } from '../index';
import { makeRng, rngRange } from '../fixed';
import { randomAct } from '../fuzz';
import { SHUTTER_LIVE, SHUTTER_LIVE_EARLY, SHUTTER_TWO, SHUTTER_TWO_EARLY, shellIndex } from '../constants';
import { EV, explodeAt, hashWorld } from '../physics';
import { eventsOf, flatMatch, plan } from './matchHelpers';

const CANNON = k(0, -5);
const liveMatch = (xs: readonly number[] = [150, 550], round = 1): MatchState => ({ ...flatMatch(xs, round), live: true });
/** Runs a battle; `acts` are given just in time. */
function run(s: MatchState, acts: readonly LiveInput[], plans: (Plan | null)[] = [], each?: (c: Combat) => void): Combat {
  const c = startCombat(s, s.rigs.map((_, i) => plans[i] ?? null));
  let n = 0;
  while (!c.done) {
    while (n < acts.length && acts[n]!.tick <= c.tick) giveLive(c, acts[n++]!);
    stepCombat(c);
    each?.(c);
  }
  return c;
}
const by = (seat: number, ...list: [number, LiveAct][]): LiveInput[] => list.map(([tick, act]) => ({ tick, seat, act }));
const coreX = (c: Combat, seat: number): number => c.world.jx[c.world.rigCore[c.rigOf[seat]!]!]!;

describe('live acts from outside', () => {
  it('are rebuilt from known fields, or refused', () => {
    expect(readLive({ t: 'steer', x: 250.4, more: 1 })).toEqual({ t: 'steer', x: 100 });
    expect(readLive({ t: 'steer', x: -0.2 })).toEqual({ t: 'steer', x: 0 });
    expect(Object.is((readLive({ t: 'steer', x: -0.2 }) as { x: number }).x, 0)).toBe(true);
    expect(readLive({ t: 'eject', angle: -90 })).toEqual({ t: 'eject', angle: 270 });
    expect(readLive({ t: 'jump', angle: 45.4, power: 900 })).toEqual({ t: 'jump', angle: 45, power: 100 });
    expect(readLive({ t: 'lean', to: null })).toEqual({ t: 'lean', to: null });
    expect(readLive({ t: 'lean', to: 400 })).toEqual({ t: 'lean', to: 90 });
    expect(readLive({ t: 'burn', on: true, more: 1 })).toEqual({ t: 'burn', on: true });
    expect(readLive({ t: 'hop', angle: 90, power: 50, spin: 0 })).toEqual({ t: 'hop', angle: 90, power: 50 });
    expect(readLive({ t: 'fire', part: CANNON, angle: 40, power: 0, fuse: 1e5 })).toEqual({ t: 'fire', part: CANNON, angle: 40, power: 1, fuse: 600 });
    for (const bad of [null, undefined, 7, 'eject', [], {}, { t: 'eject' }, { t: 'eject', angle: NaN }, { t: 'steer', x: '1' }, { t: 'steer', x: Infinity }, { t: 'jump', angle: 1 }, { t: 'drive', dir: 2 },
      { t: 'brace', on: 1 }, { t: 'burn' }, { t: 'burn', on: 1 }, { t: 'lean' }, { t: 'fire', part: -1, angle: 1, power: 1 }, { t: 'fire', part: CANNON, angle: 1, power: 1, fuse: 'x' }, { t: 'guard', part: CANNON }, { t: '__proto__' }]) expect(readLive(bad), JSON.stringify(bad)).toBeNull();
  });

  it('for nobody, or for no real tick, do nothing', () => {
    const c = startCombat(flatMatch(), [null, null]);
    for (const seat of [-1, 2, 1.5, NaN]) giveLive(c, { tick: 0, seat, act: { t: 'eject', angle: 90 } });
    giveLive(c, { tick: NaN, seat: 0, act: { t: 'eject', angle: 90 } });
    giveLive(c, { tick: 0, seat: 0, act: { t: 'nonsense' } as unknown as LiveAct });
    expect(c.live).toEqual([]);
  });

  it('count from the start of their tick, or of the next one if that has passed, in the order given', () => {
    const c = startCombat(flatMatch(), [null, null]);
    giveLive(c, { tick: 20, seat: 0, act: { t: 'eject', angle: 80 } });
    while (c.tick < 20) { stepCombat(c); expect(coreState(c, 0)).toBe('seated'); }
    stepCombat(c);
    expect(coreState(c, 0)).toBe('loose');
    giveLive(c, { tick: 3, seat: 0, act: { t: 'steer', x: -100 } });
    giveLive(c, { tick: 21, seat: 0, act: { t: 'steer', x: 100 } });
    stepCombat(c);
    expect(c.world.rigRoll[0]).toBe(1);
  });

  it('give the same battle however early they arrive', () => {
    for (const live of [false, true]) {
      const s: MatchState = { ...createMatch({ map: 'terraces', seed: 5, seats: 4 }), ...(live ? { live: true as const } : {}) };
      const rng = makeRng(live ? 8 : 7);
      const acts: LiveInput[] = [];
      for (let t = 5; t < 1100; t += rngRange(rng, 1, 14)) { const seat = rngRange(rng, 0, 3); acts.push({ tick: t, seat, act: randomAct(rng, s.rigs[seat]!) }); }
      const inTime = run(s, acts);
      const early = startCombat(JSON.parse(JSON.stringify(s)) as MatchState, [null, null, null, null]);
      for (const a of acts) giveLive(early, JSON.parse(JSON.stringify(a)) as LiveInput);
      while (!early.done) stepCombat(early);
      expect(hashWorld(early.world)).toBe(hashWorld(inTime.world));
      expect(hashState(finishCombat(early))).toBe(hashState(finishCombat(inTime)));
    }
  }, 30000);
});

describe('a Core out of its cradle', () => {
  it('is steered by its player: it rolls, brakes, and jumps from the ground only every so often', () => {
    let top = 0;
    const jumps: number[] = [];
    const c = run(flatMatch(), by(0, [10, { t: 'eject', angle: 90 }], [70, { t: 'steer', x: 100 }], [190, { t: 'steer', x: 0 }], [260, { t: 'jump', angle: 90, power: 100 }], [264, { t: 'jump', angle: 90, power: 100 }],
      [320, { t: 'jump', angle: 90, power: 100 }], [260 + CORE_JUMP_RELOAD, { t: 'jump', angle: 90, power: 100 }]), [], (b) => {
      if (b.tick === 180) expect(b.world.jvx[b.world.rigCore[0]!]!).toBeGreaterThan(100);
      if (b.tick === 255) expect(Math.abs(b.world.jvx[b.world.rigCore[0]!]!)).toBeLessThan(5);
      if (b.tick === 262) expect(jumpReady(b, 0)).toBeLessThan(0.1);
      if (b.tick === 349) expect(jumpReady(b, 0)).toBeGreaterThan(0.95);
      if (b.world.rigFuel[0]! < -jumps.length) jumps.push(b.tick);
      top = Math.max(top, 688 - b.world.jy[b.world.rigCore[0]!]!);
    });
    expect(jumps).toEqual([261, 261 + CORE_JUMP_RELOAD]);
    expect(top).toBeGreaterThan(50);
    expect(finishCombat(c).rigs[0]!.alive).toBe(true);
    expect(jumpReady(c, 1)).toBe(0);
  });

  it('is slower uphill, and does not get up a wall or through it', () => {
    // From the flat up the 35 degree ramp of the proving ground.
    const c = startCombat(flatMatch([400, 60]), [null, null]);
    for (const a of by(0, [5, { t: 'eject', angle: 90 }], [60, { t: 'steer', x: 100 }])) giveLive(c, a);
    let slowest = 200;
    while (!c.done && coreX(c, 0) < 880) { stepCombat(c); if (coreX(c, 0) > 740) slowest = Math.min(slowest, c.world.jvx[c.world.rigCore[0]!]!); }
    expect(coreX(c, 0)).toBeGreaterThan(870);
    expect(slowest).toBeLessThan(100);
    expect(slowest).toBeGreaterThan(10);
  });

  it('that nobody touches rolls into the coming safe area by itself; whose player has taken it over does as it is told', () => {
    const s = flatMatch([150, 1000], 5);
    s.ruin = { ...s.ruin, kind: 'storm', left: 0, next: { ...s.ruin.next, left: 420 } };
    const loose = (c: Combat): void => { if (c.tick === 5) for (let b = c.world.rigB0[0]! + 8; b < c.world.rigB0[0]! + 16; b++) { c.world.bBroken[b] = 1; c.world.topoDirty = true; } };
    const alone = run(s, [], [], loose);
    expect(coreState(alone, 0)).toBe('loose');
    expect(coreX(alone, 0)).toBeGreaterThan(500);
    const held = run(s, by(0, [30, { t: 'steer', x: 0 }]), [], loose);
    expect(Math.abs(coreX(held, 0) - 150)).toBeLessThan(120);
  });

  it('keeps away from a deep drop on its own', () => {
    const s = createMatch({ map: 'shelf', seed: 3, seats: 8 });
    const c = startCombat(s, s.rigs.map(() => null));
    for (let r = 0; r < c.world.nr; r++) for (let b = c.world.rigB0[r]! + 8; b < c.world.rigB0[r]! + 16; b++) c.world.bBroken[b] = 1;
    c.world.topoDirty = true;
    while (!c.done) stepCombat(c);
    expect([...c.world.rigAlive.subarray(0, 8)]).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  });

  it('keeps the battle going for a few seconds while its player only looks on', () => {
    const quiet = run(flatMatch(), []);
    const held = run(flatMatch(), by(0, [5, { t: 'eject', angle: 90 }], [200, { t: 'steer', x: 0 }]));
    expect(quiet.tick).toBeLessThan(120);
    expect(held.tick).toBeGreaterThan(250);
    expect(held.tick).toBeLessThan(COMBAT_TICKS);
  });

  it('comes out once, and only out of a rig that still has it', () => {
    const c = run(flatMatch(), by(0, [5, { t: 'eject', angle: 90 }], [50, { t: 'eject', angle: 90 }]));
    expect(eventsOf(c, EV.CORE_OUT).length).toBeLessThanOrEqual(1);
    // An old plan with an order to eject is still a plan; that order is left out.
    const old = checkPlan(flatMatch(), 0, { build: [], orders: [{ t: 'eject', at: 60, angle: 90 }, { t: 'drive', at: 0, len: 60, dir: 1 }] });
    expect(old.ok && old.value.orders).toEqual([{ t: 'drive', at: 0, len: 60, dir: 1 }]);
  });
});

describe('a live match', () => {
  it('plans only the building, and lasts longer', () => {
    const s = liveMatch();
    const got = checkPlan(s, 0, plan([{ t: 'part', at: k(-4, -1), kind: 'cannon', facing: 90 }], { t: 'drive', at: 0, len: 60, dir: 1 }));
    expect(got.ok && got.value).toMatchObject({ orders: [], build: [{ t: 'part' }] });
    expect([combatTicks(s), combatTicks(flatMatch())]).toEqual([LIVE_TICKS, COMBAT_TICKS]);
    const c = run(s, []);
    expect(c.tick).toBeGreaterThanOrEqual(LIVE_TICKS);
    expect(c.tick).toBeLessThanOrEqual(LIVE_TICKS + CALM_TICKS);
    expect(finishCombat(c).live).toBe(true);
    expect(hashState(s)).not.toBe(hashState({ ...s, live: undefined } as unknown as MatchState));
  });

  it('obeys: drive, brace, lean, hop, fire; a planned one does not', () => {
    const acts = by(0, [10, { t: 'drive', dir: 1 }], [100, { t: 'brace', on: true }], [160, { t: 'brace', on: false }], [220, { t: 'drive', dir: 0 }], [300, { t: 'hop', angle: 90, power: 60 }], [420, { t: 'lean', to: 40 }], [500, { t: 'fire', part: CANNON, angle: 60, power: 50 }]);
    const at: Record<number, number> = {};
    let shots = 0;
    let shells = 0;
    let most = 0;
    const each = (c: Combat): void => { at[c.tick] = coreX(c, 0); shots += c.world.shSerial - shells; shells = c.world.shSerial; if (c.tick > 420 && c.tick < 500) most = Math.max(most, c.world.rigTilting[0]!); };
    const c = run(liveMatch([150, 600]), acts, [], each);
    expect(at[100]! - at[10]!).toBeGreaterThan(80);
    expect(at[160]! - at[130]!).toBeLessThan(5);
    expect(at[220]! - at[160]!).toBeGreaterThan(30);
    expect(most).toBe(1);
    expect(shots).toBe(1);
    expect(c.runs[0]!.spent).toBe(60 * 60);
    shots = shells = 0;
    const planned = run(flatMatch([150, 600]), acts, [], each);
    expect(Math.abs(coreX(planned, 0) - 150)).toBeLessThan(5);
    expect(shots).toBe(0);
  });

  /** Lifts a rig off the ground, asks for a hop after a while, and says when it came (-1: never). */
  const hopFromAir = (lift: number, ask: number): number => {
    const c = startCombat(liveMatch([150, 600]), [null, null]);
    const w = c.world;
    while (c.tick < 30) stepCombat(c);
    for (let j = w.rigJ0[c.rigOf[0]!]!; j < w.rigJ1[c.rigOf[0]!]!; j++) w.jy[j] = w.jy[j]! - lift;
    let came = -1;
    while (c.tick < 200 && !c.done) {
      if (c.tick === ask) giveLive(c, { tick: ask, seat: 0, act: { t: 'hop', angle: 90, power: 50 } });
      stepCombat(c);
      if (came < 0 && fuelNow(c, 0) < FUEL_TANK) came = c.tick;
    }
    return came;
  };

  it('a hop asked for in the air comes at the next touch of the ground, if that is soon', () => {
    const came = hopFromAir(60, 45);
    expect(came).toBeGreaterThan(47);
    expect(came).toBeLessThanOrEqual(45 + LEAP_WAIT + 1);
    // From far up it would come long after the button: then it does not come at all.
    expect(hopFromAir(700, 45)).toBe(-1);
  });

  it('a hop asked for a moment too soon after the last one comes when it may, and only once', () => {
    const at: number[] = [];
    let fuel = FUEL_TANK;
    let spent = 0;
    const each = (c: Combat): void => { const f = fuelNow(c, 0); if (f < fuel) at.push(c.tick - 1); fuel = f; spent = c.runs[0]!.spent / 60; };
    const second = 20 + HOP_RELOAD;
    run(liveMatch([150, 600]), by(0, [20, { t: 'hop', angle: 90, power: 30 }], [second - LEAP_WAIT - 5, { t: 'hop', angle: 90, power: 30 }], [second - 20, { t: 'hop', angle: 90, power: 40 }]), [], each);
    expect(at).toEqual([20, second]);
    expect(spent).toBe(70);
  });

  it('a gun fires to both sides, as far on the other one as on its own; in a planned battle only to its own', () => {
    const shotAt = (live: boolean, angle: number): number => {
      const s = live ? liveMatch([150, 600]) : flatMatch([150, 600]);
      s.rigs[0]!.parts.find((p) => p.at === CANNON)!.facing = 30;
      const orders = live ? [] : [{ t: 'fire' as const, at: 20, part: CANNON, angle, power: 50 }];
      let way = NaN;
      run(s, live ? by(0, [20, { t: 'fire', part: CANNON, angle, power: 50 }]) : [], [plan([], ...orders)], (c) => { if (Number.isNaN(way) && c.world.shSerial > 0) way = Math.sign(c.world.shVX[0]!); });
      return way;
    };
    expect(shotAt(true, 40)).toBe(1);
    expect(shotAt(true, 150)).toBe(-1);
    expect(shotAt(false, 40)).toBe(1);
    expect(shotAt(false, 150)).not.toBe(-1);
  });

  it('no amount of pressing gives more shots, fuel, dome time or overcharges than the rules allow', () => {
    const s = liveMatch([150, 600], 6);
    s.rigs[0]!.credits = 5000;
    const DOME = k(2, -4);
    const build = plan([{ t: 'part', at: DOME, kind: 'dome', facing: 90 }]);
    const c = startCombat(s, [build, null]);
    let shells = 0, shots = 0, hops = 0, last = -1, domeOn = 0, surges = 0, spent = 0;
    while (c.tick < LIVE_TICKS - 5 && !c.done) {
      for (const act of [{ t: 'fire', part: CANNON, angle: 100, power: 20 }, { t: 'fire', part: CANNON, angle: 80, power: 30 }, { t: 'hop', angle: 90, power: 20 }, { t: 'guard', part: DOME, on: c.tick % 2 === 0 }, { t: 'guard', part: DOME, on: true }, { t: 'surge', angle: 90 }] as LiveAct[]) giveLive(c, { tick: c.tick, seat: 0, act });
      const ready = loaded(c, 0, CANNON);
      const fuel = fuelNow(c, 0);
      stepCombat(c);
      const fired = c.world.shSerial - shells - eventsOf(c, EV.SURGE).length;
      shells = c.world.shSerial;
      if (fired > 0) { expect(ready).toBe(1); if (last >= 0) expect(c.tick - last).toBeGreaterThanOrEqual(PARTS[partIndex('cannon')]!.reload); last = c.tick; shots += fired; }
      if (fuelNow(c, 0) < fuel) { hops++; spent += fuel - fuelNow(c, 0); }
      if (c.world.dOn[0] !== 0) domeOn++;
      surges += eventsOf(c, EV.SURGE).length;
    }
    expect(shots).toBeLessThanOrEqual(Math.ceil(LIVE_TICKS / PARTS[partIndex('cannon')]!.reload));
    expect(shots).toBeGreaterThan(5);
    // What comes back is less than small hops use, one right after the other.
    expect(spent).toBeLessThanOrEqual(FUEL_TANK + (FUEL_REGEN * LIVE_TICKS) / 60);
    expect(hops).toBeGreaterThan(FUEL_TANK / 20);
    expect(hops).toBeLessThanOrEqual(Math.ceil(LIVE_TICKS / HOP_RELOAD));
    expect(domeOn).toBeLessThanOrEqual(DOME_TICKS);
    expect(domeOn).toBeGreaterThan(DOME_TICKS * 0.8);
    expect(guardLeft(c, 0, DOME)).toBe(0);
    expect(surges).toBe(1);
    expect(loaded(c, 0, k(9, 9))).toBe(0);
  });
});

describe('what shells may take of a Core in one live battle', () => {
  it('is least with only two in the match, more with several, and nothing after that until the next battle', () => {
    for (const [xs, round, most] of [[[150, 550], 3, SHUTTER_TWO_EARLY], [[150, 550], 5, SHUTTER_TWO], [[150, 550, 900], 3, SHUTTER_LIVE_EARLY], [[150, 550, 900], 5, SHUTTER_LIVE]] as const) {
      const c = startCombat(liveMatch(xs, round), xs.map(() => null));
      const w = c.world;
      const r = c.rigOf[1]!;
      const core = w.rigCore[r]!;
      const from = w.rigHp[r]!;
      const shell = (): void => explodeAt(w, w.jx[core]! + 14, w.jy[core]!, shellIndex('cannon'), c.rigOf[0]!);
      while (c.tick < 600) {
        if (c.tick % 20 === 10) shell();
        stepCombat(c);
      }
      const lost = from - w.rigHp[r]!;
      expect(lost, `${xs.length} players, round ${round}`).toBeGreaterThanOrEqual(most);
      expect(lost).toBeLessThan(most + 0.25);
      const hp = w.rigHp[r]!;
      shell();
      expect(w.rigHp[r]).toBe(hp);
    }
  });
});
