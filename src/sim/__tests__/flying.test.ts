// Rigs that fly: which ones do, thrusters by hand and by the plan, turning in the air, and what keeps them within bounds.
import { describe, expect, it } from 'vitest';
import {
  CALM_TICKS, FLY_LEAST, FUEL_PER_TANK, FUEL_TANK, GAME_MAPS, LIVE_TICKS, ORDERS_MAX, STOPS_MAX, THRUST_FUEL, THRUST_MASS, applyBuild, checkPlan, createMatch, finishCombat, flies, flightOf, fuelMost, fuelNow, giveLive, groundOf,
  hashState, jointKey as k, rehearse, startCombat, stepCombat,
} from '../index';
import type { Combat, GearId, LiveAct, MatchState, Order, PartId, Rig } from '../index';
import { startingRig } from '../build';
import { cosDeg, sinDeg } from '../fixed';
import { massOf } from '../fuel';
import { EV, addRig, burn, createWorld, hashWorld, leanTo, rigMass, rigTilt, step } from '../physics';
import { surfaceBelow } from '../terrain';
import { bigRig, bridgeRig, crawlerRig, randomRig, refit, towerRig } from '../presets';
import { eventsOf, flatMatch, orders } from './matchHelpers';
import { allFinite } from './helpers';

type Bolt = readonly [number, number, PartId];
const fit = (rig: Rig, ...parts: Bolt[]): Rig => ({ ...rig, parts: [...rig.parts, ...parts.map(([x, y, kind]) => ({ at: k(x, y), kind, facing: 200, wear: 0 }))] });
const WINGS: readonly Bolt[] = [[-4, -1, 'thruster'], [4, -1, 'thruster']];
const TANKS: readonly Bolt[] = [[-2, -4, 'tank'], [2, -4, 'tank']];

/** A live or planned match in which seat 0 has these parts as well and stands on open, level ground, far below the ceiling. */
function match(parts: readonly Bolt[], live = true, gear?: GearId): MatchState {
  const s = createMatch({ map: 'quarry', seed: 5, seats: 2, ...(live ? { live: true } : {}) });
  s.rigs[0]!.x = 9160;
  s.rigs[0]!.y = Math.round(surfaceBelow(groundOf(s), 9160, 200)) - 50;
  const rig = fit(s.rigs[0]!, ...parts);
  s.rigs[0] = gear ? { ...rig, gear } : rig;
  s.wind = 0;
  return s;
}
const core = (c: Combat, seat = 0): { x: number; y: number; vx: number; vy: number } => { const w = c.world, j = w.rigCore[c.rigOf[seat]!]!; return { x: w.jx[j]!, y: w.jy[j]!, vx: w.jvx[j]!, vy: w.jvy[j]! }; };
const lift = (c: Combat, up: number, seat = 0): void => { const w = c.world, r = c.rigOf[seat]!; for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) { w.jy[j] = w.jy[j]! - up; w.jpy[j] = w.jy[j]!; } };
const act = (c: Combat, a: LiveAct, seat = 0): void => giveLive(c, { tick: c.tick, seat, act: a });
const go = (c: Combat, ticks: number, each?: () => void): void => { for (let i = 0; i < ticks; i++) { stepCombat(c); each?.(); } };
const start = (s: MatchState): Combat => startCombat(s, s.rigs.map(() => null));

describe('which rigs fly', () => {
  it('those whose thrusters lift enough more than they weigh; the building screen reckons with the same mass as the battle', () => {
    for (const rig of [startingRig(0, 40), bigRig(0, 0, 0), refit(towerRig(0, 0, 0, true), { gear: 'legs' }), crawlerRig(0, 0, 0), bridgeRig(0, 0, 0), fit(startingRig(0, 40), ...WINGS, ...TANKS)]) {
      const w = createWorld({ floorY: 1e6 });
      addRig(w, rig);
      expect(massOf(rig)).toBeCloseTo(rigMass(w, 0), 6);
    }
    const plain = flightOf(startingRig(0, 40));
    expect(plain).toMatchObject({ lift: 0, flies: false, seconds: 0 });
    const two = flightOf(fit(startingRig(0, 40), ...WINGS));
    expect(two.flies).toBe(true);
    expect(two.lift).toBe(2 * THRUST_MASS);
    // Two thrusters and no tank: some seconds, no more. Every tank gives more than its weight takes.
    expect(two.seconds).toBeGreaterThan(5);
    expect(two.seconds).toBeLessThan(8);
    expect(flightOf(fit(startingRig(0, 40), ...WINGS, ...TANKS)).seconds).toBeGreaterThan(two.seconds * 2);
    expect(flightOf(fit(bigRig(0, 0, 0), [6, 2, 'thruster'], [-6, 2, 'thruster'])).flies).toBe(false);
  });

  it('is asked at every moment: a thruster shot off or switched off, and it hops again', () => {
    const c = start(match(WINGS));
    go(c, 60);
    expect(flies(c, 0)).toBe(true);
    expect(flies(c, 1)).toBe(false);
    const j = c.runs[0]!.thrusters[0]!;
    c.offUntil[j] = c.tick + 30;
    expect(flies(c, 0)).toBe(false);
    go(c, 31);
    expect(flies(c, 0)).toBe(true);
    c.world.jPart[j] = -1;
    expect(flies(c, 0)).toBe(false);
    act(c, { t: 'burn', on: true });
    go(c, 5);
    expect(c.world.rigBurn[0]).toBe(0);
    act(c, { t: 'hop', angle: 90, power: 50 });
    go(c, 2);
    expect(c.world.rigHop[0]).toBeGreaterThan(0);
  });
});

describe('thrusters', () => {
  it('burn for as long as they are held, from the ground and in the air, at no cooldown, and each has its price', () => {
    const c = start(match(WINGS));
    go(c, 60);
    const y = core(c).y;
    act(c, { t: 'burn', on: true });
    go(c, 60);
    expect(c.world.rigBurn[0]).toBe(1);
    expect(y - core(c).y).toBeGreaterThan(40);
    expect(fuelNow(c, 0)).toBeCloseTo(FUEL_TANK - 2 * THRUST_FUEL, 6);
    act(c, { t: 'burn', on: false });
    go(c, 1);
    expect(c.world.rigBurn[0]).toBe(0);
    // Again at once, in the air.
    act(c, { t: 'burn', on: true });
    go(c, 1);
    expect(c.world.rigBurn[0]).toBe(1);
    // No plain hop besides.
    act(c, { t: 'hop', angle: 90, power: 50 });
    go(c, 2);
    expect(c.world.rigHop[0]).toBe(0);
  });

  it('go out when it has run dry, and light again only once there is a little in the tank', () => {
    const c = start(match(WINGS));
    go(c, 60);
    act(c, { t: 'burn', on: true });
    let burnt = 0;
    while (fuelNow(c, 0) > 0 && burnt < 1000) { stepCombat(c); burnt++; }
    expect(burnt).toBe(Math.ceil((FUEL_TANK * 60) / (2 * THRUST_FUEL)));
    let out = 0;
    go(c, 60, () => { if (c.world.rigBurn[0] === 0) out++; });
    expect(out).toBe(60);
    let on = 0;
    let lit = 0;
    go(c, 600, () => { if (c.world.rigBurn[0] !== 0) { on++; } else if (on > 0) { lit++; on = 0; } });
    // In bursts that lift, not in single ticks.
    expect(lit).toBeGreaterThan(1);
    expect(lit).toBeLessThan(8);
  });

  it('push toward the top of the rig, whichever way they were put on: a rig that leans flies to that side', () => {
    const way = (to: number): number => {
      const c = start(match([...WINGS, ...TANKS]));
      lift(c, 300);
      act(c, { t: 'burn', on: true });
      act(c, { t: 'lean', to });
      go(c, 60);
      expect(Math.abs(-rigTilt(c.world, 0) - to)).toBeLessThan(4);
      return core(c).vx;
    };
    expect(way(30)).toBeGreaterThan(80);
    expect(way(-30)).toBeLessThan(-80);
    expect(Math.abs(way(0))).toBeLessThan(10);
  });

  it('a lopsided pair is held upright by a small gyro no longer once it pushes too hard, and a balanced one always', () => {
    const tilted = (parts: readonly [number, number][]): number => {
      const w = createWorld({ floorY: 1e6 });
      addRig(w, fit(refit(bigRig(0, 0, 0), {}), ...parts.map(([x, y]) => [x, y, 'thruster'] as Bolt)));
      burn(w, 0, true);
      leanTo(w, 0, 0);
      let most = 0;
      for (let i = 0; i < 120; i++) { step(w); most = Math.max(most, Math.abs(rigTilt(w, 0))); }
      return most;
    };
    expect(tilted([[6, 2], [-6, 2], [6, -2], [-6, -2]])).toBeLessThan(6);
    expect(tilted([[6, 2], [6, -2], [6, -4], [6, -6]])).toBeGreaterThan(40);
  });

  it('by the plan: a bar burns for its length; the rehearsal shows it, and nothing is refused for want of fuel', () => {
    const s = match([...WINGS, ...TANKS], false);
    const list: Order[] = [{ t: 'burn', at: 30, len: 90 }, { t: 'tilt', at: 60, len: 90, to: 15 }, { t: 'burn', at: 150, len: 900 }];
    const got = checkPlan(s, 0, orders(...list));
    expect(got.ok && got.value.orders).toEqual(list);
    expect(checkPlan(s, 0, orders({ t: 'burn', at: 0, len: 60 }, { t: 'burn', at: 59, len: 60 }))).toMatchObject({ ok: false, code: 'OVERLAP' });
    const run = rehearse(s, 0, orders(...list))!;
    expect(run.y[0]! - Math.min(...run.y)).toBeGreaterThan(150);
    expect(Math.min(...run.tilt)).toBeLessThan(-10);
  });

  it('seen from afar while they burn, like a hop', () => {
    const c = start(match(WINGS));
    go(c, 30);
    expect(c.glowUntil[0]).toBeLessThanOrEqual(c.tick);
    act(c, { t: 'burn', on: true });
    go(c, 3);
    expect(c.glowUntil[0]).toBeGreaterThan(c.tick);
  });
});

describe('fuel tanks', () => {
  it('add to what a rig can hold; a lost one takes its share of what is there', () => {
    const c = start(match([...WINGS, ...TANKS]));
    expect(fuelNow(c, 0)).toBe(FUEL_TANK + 2 * FUEL_PER_TANK);
    go(c, 30);
    act(c, { t: 'burn', on: true });
    go(c, 200);
    const had = fuelNow(c, 0);
    const cost = (2 * THRUST_FUEL) / 60;
    c.world.jPart[c.runs[0]!.drums[0]!] = -1;
    stepCombat(c);
    expect(fuelMost(c, 0)).toBe(FUEL_TANK + FUEL_PER_TANK);
    expect(fuelNow(c, 0)).toBeCloseTo(((had - cost) * (FUEL_TANK + FUEL_PER_TANK)) / (FUEL_TANK + 2 * FUEL_PER_TANK), 1);
  });
});

describe('turning in the air', () => {
  const lean = (rig: Rig, gear: GearId, to: number, ticks: number): number => {
    const w = createWorld({ floorY: 1e6 });
    addRig(w, refit(rig, { gear }));
    for (let i = 0; i < 40; i++) step(w);
    leanTo(w, 0, to);
    for (let i = 0; i < ticks; i++) step(w);
    return -rigTilt(w, 0);
  };
  it('every rig can, by the gyro of its cradle: small ones quickly, large ones slowly; side jets turn all of them fast', () => {
    const small = fit(startingRig(0, 40), ...WINGS);
    for (const gear of ['gyro', 'legs'] as const) {
      expect(lean(small, gear, 40, 40)).toBeGreaterThan(36);
      expect(lean(bigRig(0, 0, 0), gear, 40, 40)).toBeLessThan(20);
      expect(lean(bigRig(0, 0, 0), gear, 40, 160)).toBeGreaterThan(36);
    }
    expect(lean(small, 'jets', -40, 30)).toBeLessThan(-36);
    expect(lean(bigRig(0, 0, 0), 'jets', -40, 60)).toBeLessThan(-36);
    // It does not swing past.
    for (const gear of ['gyro', 'jets'] as const) for (let t = 40; t < 200; t += 20) expect(lean(bigRig(0, 0, 0), gear, 40, t)).toBeLessThanOrEqual(43);
  });

  it('whoever flies and lets go of everything comes upright; without thrusters and auto-upright a rig tumbles on', () => {
    const after = (wings: boolean): number => {
      const c = start(match(wings ? WINGS : []));
      act(c, { t: 'auto', on: false });
      go(c, 30);
      lift(c, 1600);
      act(c, { t: 'lean', to: 80 });
      go(c, 70);
      expect(-rigTilt(c.world, 0)).toBeGreaterThan(50);
      act(c, { t: 'lean', to: null });
      go(c, 60);
      return Math.abs(rigTilt(c.world, 0));
    };
    expect(after(true)).toBeLessThan(8);
    expect(after(false)).toBeGreaterThan(50);
  });

  it('whoever lets go in mid-swing does not swing on, also right after take-off', () => {
    for (const gear of ['gyro', 'jets', 'legs'] as const) {
      for (const ground of [false, true]) {
        for (const ticks of [4, 10, 16, 24]) {
          const c = start(match(WINGS, true, gear));
          go(c, 60);
          if (!ground) lift(c, 900);
          act(c, { t: 'burn', on: true });
          if (!ground) go(c, 30);
          act(c, { t: 'lean', to: 60 });
          go(c, ground ? 20 + ticks : ticks);
          const at = -rigTilt(c.world, 0);
          act(c, { t: 'lean', to: null });
          let most = at;
          go(c, 90, () => { most = Math.max(most, -rigTilt(c.world, 0)); });
          expect(most - at, `${gear}, let go after ${ticks}`).toBeLessThanOrEqual(5);
          expect(Math.abs(rigTilt(c.world, 0))).toBeLessThan(5);
        }
      }
    }
  });

  it('the drawing is told while gyro or jets turn it, not while legs are on it', () => {
    for (const gear of ['gyro', 'jets', 'legs'] as const) {
      const c = start(match(WINGS, true, gear));
      go(c, 30);
      lift(c, 500);
      go(c, 25);
      act(c, { t: 'lean', to: -60 });
      go(c, 6);
      expect([c.world.rigLevelT[0], c.world.rigLevelDir[0]], gear).toEqual(gear === 'legs' ? [0, 0] : [1, -1]);
    }
  });
});

describe('coming down', () => {
  it('thrust used in time breaks nothing; falling from high up without it does', () => {
    const land = (soft: boolean): { worn: number; fast: number } => {
      const c = start(match([...WINGS, ...TANKS]));
      go(c, 60);
      const y = core(c).y;
      const w = c.world;
      lift(c, soft ? 400 : 1500);
      let on = false;
      let fast = 0;
      for (let i = 0; i < 500 && (i < 30 || c.tick - c.runs[0]!.footing > 1); i++) {
        const s = core(c);
        const want = soft && s.vy > Math.max(60, (y - s.y) * 0.9);
        if (want !== on) { act(c, { t: 'burn', on: want }); on = want; }
        fast = s.vy;
        stepCombat(c);
      }
      go(c, 60);
      let worn = 0;
      for (let b = w.rigB0[0]!; b < w.rigB1[0]!; b++) worn += w.bWear[b]!;
      return { worn, fast };
    };
    const soft = land(true);
    expect(soft.fast).toBeLessThan(150);
    expect(soft.worn).toBe(0);
    expect(land(false).fast).toBeGreaterThan(600);
    expect(land(false).worn).toBeGreaterThan(0.5);
  });

  it('a landing at a lean and with some way on is caught, for a moment after the thrusters burned and no longer', () => {
    const tips = (burning: boolean, lean: number, side: number): boolean => {
      const c = start(match(WINGS));
      act(c, { t: 'auto', on: false });
      go(c, 60);
      const w = c.world;
      const [cx, cy] = [core(c).x, core(c).y];
      let low = -Infinity;
      for (let j = w.rigJ0[0]!; j < w.rigJ1[0]!; j++) {
        const x = w.jx[j]! - cx, y = w.jy[j]! - cy;
        w.jx[j] = cx + x * cosDeg(lean) + y * sinDeg(lean);
        w.jy[j] = cy - x * sinDeg(lean) + y * cosDeg(lean);
        low = Math.max(low, w.jy[j]! + w.jr[j]!);
      }
      const ground = surfaceBelow(w.terrain!, cx, cy);
      for (let j = w.rigJ0[0]!; j < w.rigJ1[0]!; j++) {
        w.jy[j] = w.jy[j]! + ground - low - 4;
        w.jpx[j] = w.jx[j]!; w.jpy[j] = w.jy[j]!; w.jvx[j] = -side; w.jvy[j] = 80;
      }
      if (burning) c.runs[0]!.lit = c.tick;
      go(c, 200);
      return Math.abs(rigTilt(w, 0)) > 50;
    };
    for (const lean of [15, 20, 25]) for (const side of [90, 150]) expect(tips(true, lean, side), `${lean} degrees, ${side} sideways`).toBe(false);
    expect(tips(false, 25, 150)).toBe(true);
  });

  it('whoever still flies when the time is up is down before the battle ends, softly and without fuel, from however high up', () => {
    for (const gear of ['gyro', 'jets'] as const) for (const [up, vx, vy] of [[60, 0, 0], [350, 200, 100], [750, -250, -300], [1500, 0, 600], [2000, 250, -300]] as const) {
      const c = start(match(WINGS, true, gear));
      go(c, 60);
      const w = c.world;
      // (As if it had been in the air all the while; its fuel is gone.)
      c.tick = LIVE_TICKS - 1;
      lift(c, up);
      for (let j = w.rigJ0[0]!; j < w.rigJ1[0]!; j++) { w.jvx[j] = vx; w.jvy[j] = vy; }
      c.runs[0]!.fuel = 0;
      const name = `${gear}, ${up} up`;
      let down = -1, last = 0;
      while (!c.done) {
        const before = core(c).vy;
        stepCombat(c);
        if (down < 0 && c.tick > LIVE_TICKS + 12 && c.runs[0]!.footing === c.tick) { down = c.tick - LIVE_TICKS; last = before; }
      }
      expect(down, name).toBeGreaterThan(0);
      expect(down, name).toBeLessThan(CALM_TICKS - 20);
      expect(last, name).toBeLessThan(140);
      const p = core(c), after = finishCombat(c);
      expect(after.rigs[0]!.beams.length, name).toBe(c.rigs[0]!.beams.length);
      // No jump of the picture into the next round.
      expect(Math.abs(after.rigs[0]!.y - p.y) + Math.abs(after.rigs[0]!.x - p.x), name).toBeLessThan(30);
    }
  });
});

describe('the end of the time', () => {
  /** Puts seat 0 in the air at a place, at rest, just before the time is up, and runs the battle to its end. */
  const end = (x: number, y: number): { c: Combat; landed: boolean } => {
    const c = start(match(WINGS));
    go(c, 60);
    const w = c.world;
    const dx = x - core(c).x, dy = y - core(c).y;
    for (let j = w.rigJ0[0]!; j < w.rigJ1[0]!; j++) {
      w.jx[j] = w.jx[j]! + dx; w.jy[j] = w.jy[j]! + dy;
      w.jpx[j] = w.jsx[j] = w.jx[j]!; w.jpy[j] = w.jsy[j] = w.jy[j]!; w.jvx[j] = 0; w.jvy[j] = 0;
    }
    c.tick = LIVE_TICKS - 1;
    // As still as somebody who hovers well.
    c.still = 60;
    while (!c.done) stepCombat(c);
    return { c, landed: c.tick - c.runs[0]!.footing < 5 };
  };
  it('does not cut off whoever hovers so still that nothing seems to move', () => {
    const { c, landed } = end(9160, 1200);
    expect(landed).toBe(true);
    expect(c.tick).toBeGreaterThan(LIVE_TICKS + 60);
    expect(c.tick).toBeLessThan(LIVE_TICKS + CALM_TICKS);
  });

  it('sets nobody down on the rim of an island, from which they would tip off', () => {
    for (const [x, y] of [[6563, 410], [8787, 1162], [5024, 749]] as const) {
      const { c, landed } = end(x, y);
      expect(landed, `from ${x}`).toBe(true);
      expect(Math.abs(rigTilt(c.world, 0)), `from ${x}`).toBeLessThan(45);
      expect(c.tick).toBeLessThan(LIVE_TICKS + CALM_TICKS);
    }
  });
});

describe('bounds', () => {
  it('nobody gets out through the top or the sides, however long they burn', () => {
    for (const map of GAME_MAPS) {
      for (const to of [0, -45, 45]) {
        const s = createMatch({ map: map.id, seed: 3, seats: 2, live: true });
        s.rigs[0] = fit(s.rigs[0]!, ...WINGS);
        const c = start(s);
        go(c, 20);
        const from = core(c).y;
        lift(c, from - 420);
        act(c, { t: 'burn', on: true });
        act(c, { t: 'lean', to });
        let on = true;
        for (let i = 0; i < 2100; i++) {
          c.runs[0]!.fuel = FUEL_TANK * 60;
          // (Leaning far over it would sink: upright now and then.)
          if (i % 40 === 0) act(c, { t: 'lean', to: core(c).y > 500 ? 0 : to });
          const keep = core(c).vy > -300;
          if (keep !== on) { act(c, { t: 'burn', on: keep }); on = keep; }
          stepCombat(c);
          if (c.world.rigAlive[0] === 0) break;
          const p = core(c);
          expect(p.y, `${map.id} ${to}`).toBeGreaterThan(-40);
          expect(p.x, `${map.id} ${to}`).toBeGreaterThan(0);
          expect(p.x, `${map.id} ${to}`).toBeLessThan(map.w);
        }
      }
    }
  }, 60000);

  it('the closing storm wears a rig in the air as well', () => {
    const s = match(WINGS);
    s.round = 6;
    s.ruin = { ...s.ruin, kind: 'storm', left: s.rigs[0]!.x + 2000, next: { ...s.ruin.next, left: s.rigs[0]!.x + 2000 } };
    const c = start(s);
    lift(c, 600);
    go(c, 60);
    expect(c.world.rigHp[0]).toBeLessThan(1);
    expect(eventsOf(c, EV.LANDING)).toEqual([]);
  });

  it('a flying rig neither rests on another one nor carries it off', () => {
    // It lands on the back of a bridge.
    const w = createWorld({ floorY: 62.5 });
    addRig(w, bridgeRig(0, 0, 0));
    addRig(w, { ...fit(startingRig(1, 40), ...WINGS), x: 30, y: -100 });
    for (let i = 0; i < 900; i++) step(w);
    expect(w.jy[w.rigCore[1]!]!).toBeGreaterThan(0);
    // It comes up from below under a rig that lies on it.
    const c = createWorld({ floorY: 400 });
    addRig(c, fit(bridgeRig(0, 0, 300), [-15, -2, 'thruster'], [15, -5, 'thruster'], [-11, -5, 'thruster'], [11, -5, 'thruster'], [-5, -5, 'thruster'], [5, -5, 'thruster'], [-9, -5, 'thruster'], [9, -5, 'thruster']));
    addRig(c, { ...startingRig(1, 40), x: 0, y: 205 });
    let top = Infinity;
    for (let i = 0; i < 900; i++) {
      burn(c, 0, true);
      leanTo(c, 0, 0);
      step(c);
      if (i > 300) top = Math.min(top, c.jy[c.rigCore[1]!]!);
    }
    expect(top).toBeGreaterThan(-400);
    expect(allFinite(c)).toBe(true);
  });
});

describe('a plan with stops', () => {
  const s = flatMatch();
  const read = (stops: unknown): unknown => { const got = checkPlan(s, 0, { build: [], orders: [], stops }); return got.ok ? got.value.stops : got.code; };
  it('keeps them for its player, as whole numbers and no more than a route has', () => {
    expect(read([{ x: 100.4, y: -0.2, wait: 60.6, more: 1 }])).toEqual([{ x: 100, y: 0, wait: 61 }]);
    expect(read([{ x: 1, y: 2, wait: 1e5 }])).toEqual([{ x: 1, y: 2, wait: 1200 }]);
    expect(read(Array(20).fill({ x: 1, y: 2, wait: 0 }))).toHaveLength(STOPS_MAX);
    expect(read([])).toBeUndefined();
    expect(read(undefined)).toBeUndefined();
    for (const bad of [3, null, {}, [null], [{ x: 1, y: 2 }], [{ x: NaN, y: 2, wait: 1 }], [{ x: '1', y: 2, wait: 1 }]]) expect(read(bad), JSON.stringify(bad)).toBe('BAD_PLAN');
    expect(ORDERS_MAX).toBeGreaterThan(100);
  });

  it('means nothing to the battle, and nothing in a live match', () => {
    const run = (stops: { x: number; y: number; wait: number }[]): string => {
      const c = startCombat(s, [{ build: [], orders: [{ t: 'drive', at: 10, len: 60, dir: 1 }], stops }, null]);
      while (!c.done) stepCombat(c);
      return hashWorld(c.world) + hashState(finishCombat(c));
    };
    expect(run([{ x: 300, y: 600, wait: 100 }])).toBe(run([]));
    const live = checkPlan({ ...s, live: true }, 0, { build: [], orders: [], stops: [{ x: 1, y: 2, wait: 0 }] });
    expect(live.ok && live.value).toEqual({ build: [], orders: [] });
  });
});

describe('flying is the same in every run', () => {
  it('and whatever is bolted on, nothing goes wrong', () => {
    const play = (seed: number): string => {
      const w = createWorld({ map: 'proving', seed: 7 });
      for (let r = 0; r < 3; r++) addRig(w, fit(randomRig(r, 300 + r * 350, 560, seed * 3 + r, 30), [-2, 0, 'thruster'], [2, 0, 'thruster'], [0, -2, 'tank']));
      for (let i = 0; i < 400; i++) {
        for (let r = 0; r < 3; r++) { burn(w, r, (i + r * 40) % 160 < 90); leanTo(w, r, i % 200 < 60 ? null : (i % 3) * 30 - 30); }
        step(w);
      }
      expect(allFinite(w)).toBe(true);
      return hashWorld(w);
    };
    for (const seed of [1, 2, 3]) expect(play(seed)).toBe(play(seed));
  });

  it('the part can be bought, sold and mended like any other', () => {
    const s = flatMatch();
    const got = applyBuild(s, 0, [{ t: 'part', at: k(2, -4), kind: 'tank', facing: 0 }, { t: 'part', at: k(-2, -4), kind: 'thruster', facing: 0 }]);
    expect(got.ok && got.value.credits).toBe(s.rigs[0]!.credits - 160);
    expect(FLY_LEAST).toBeGreaterThan(1);
  });
});
