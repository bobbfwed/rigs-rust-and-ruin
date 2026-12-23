import { describe, expect, it } from 'vitest';
import {
  FUEL_TANK, FUEL_THRUSTER, GAME_MAPS, HOP_RELOAD, checkPlan, fuelCost, fuelLeft, fuelNow, fuelTank, jointKey as k, rehearse, standUp, startCombat, stepCombat,
} from '../index';
import type { Combat, MatchState, Order } from '../index';
import { ROCK } from '../constants';
import { cosDeg, sinDeg } from '../fixed';
import { addRig, createWorld, hop, leanTo, rigTilt, setControls, step } from '../physics';
import type { World } from '../physics';
import { bigRig, starterRig, towerRig } from '../presets';
import { blastedStart, roundsToLeave } from '../stuck';
import { buildTerrain } from '../terrain';
import type { MapPiece } from '../terrain';
import type { Rig } from '../types';
import { fight, flatMatch, orders } from './matchHelpers';

const up = (at: number, power: number, spin?: number): Order => ({ t: 'hop', at, angle: 90, power, ...(spin === undefined ? {} : { spin }) });
const code = (s: MatchState, ...list: Order[]): string => {
  const got = checkPlan(s, 0, orders(...list));
  return got.ok ? 'ok' : got.code;
};

/** A rig on a flat floor, turned round by this many degrees (counter-clockwise) and come to rest. */
function lying(rig: Rig, degrees: number): World {
  const w = createWorld({ floorY: 1000 });
  addRig(w, rig);
  let low = -Infinity;
  for (let j = 0; j < w.nj; j++) {
    const x = w.jx[j]!;
    const y = w.jy[j]! - 900;
    w.jx[j] = x * cosDeg(degrees) + y * sinDeg(degrees);
    w.jy[j] = 900 - x * sinDeg(degrees) + y * cosDeg(degrees);
    low = Math.max(low, w.jy[j]! + w.jr[j]!);
  }
  for (let j = 0; j < w.nj; j++) {
    w.jy[j] = w.jy[j]! + 1000 - low;
    w.jpx[j] = w.jsx[j] = w.jx[j]!;
    w.jpy[j] = w.jsy[j] = w.jy[j]!;
  }
  for (let i = 0; i < 60; i++) step(w);
  return w;
}
const RIGS: readonly [string, () => Rig][] = [
  ['the starter rig', (): Rig => starterRig(0, 0, 900)], ['a tower 200 units high', (): Rig => towerRig(0, 0, 900, true)], ['a big rig of 200 beams', (): Rig => bigRig(0, 0, 900)],
];
/** A rig standing on a hill that rises to the right from x = 1000 to 4000 (falls, below 0 degrees), turned to lie along it. */
function onHill(rig: Rig, degrees: number, x: number): World {
  const rise = sinDeg(Math.abs(degrees)) / cosDeg(degrees) * (degrees < 0 ? -1 : 1);
  const top = 600 + Math.max(0, 3000 * rise), end = top - 3000 * rise;
  const deep = Math.max(top, end) + 1000;
  const surface = (at: number): number => top - rise * Math.max(0, Math.min(3000, at - 1000));
  const w = createWorld({
    terrain: buildTerrain({ id: 'hill', name: '', w: 12000, h: Math.ceil(deep), ruin: 'none', starts: [], pieces: [{ mat: ROCK, top: [0, top, 1000, top, 4000, end, 12000, end], bottom: [0, deep, 12000, deep], rough: 0, skin: 0 }] }, 1, []),
  });
  addRig(w, { ...rig, x, y: 0 });
  const turn = x > 1000 ? degrees : 0;
  let low = -Infinity;
  for (let j = 0; j < w.nj; j++) {
    const dx = w.jx[j]! - x, y = w.jy[j]!;
    w.jx[j] = x + dx * cosDeg(turn) + y * sinDeg(turn);
    w.jy[j] = -dx * sinDeg(turn) + y * cosDeg(turn);
    low = Math.max(low, w.jy[j]! + w.jr[j]! / cosDeg(turn) - surface(w.jx[j]!));
  }
  for (let j = 0; j < w.nj; j++) {
    w.jy[j] = w.jy[j]! - low - 1;
    w.jpx[j] = w.jsx[j] = w.jx[j]!;
    w.jpy[j] = w.jsy[j] = w.jy[j]!;
  }
  setControls(w, 0, 0, true);
  for (let i = 0; i < 40; i++) step(w);
  return w;
}
const broken = (w: World): number => w.bBroken.slice(0, w.nb).reduce((n, b) => n + b, 0);
/** How far the lowest point of the rig is above the floor. */
function gap(w: World): number {
  let low = -Infinity;
  for (let j = w.rigJ0[0]!; j < w.rigJ1[0]!; j++) low = Math.max(low, w.jy[j]! + w.jr[j]!);
  return 1000 - low;
}

describe('jump fuel', () => {
  it('is one tank for a battle: a hop costs its power, a small one twenty, a thruster adds fifty', () => {
    const s = flatMatch();
    expect(fuelTank(s.rigs[0]!)).toBe(FUEL_TANK);
    expect(code(s, up(0, 100))).toBe('ok');
    // Two good hops, but not two full ones and not three.
    expect(code(s, up(0, 80), up(300, 80))).toBe('ok');
    expect(code(s, up(0, 80), up(300, 81))).toBe('FUEL');
    expect(code(s, up(0, 60), up(300, 60), up(600, 60))).toBe('FUEL');
    expect(code(s, ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => up(i * HOP_RELOAD, 5)))).toBe('ok');
    expect(code(s, ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => up(i * HOP_RELOAD, 5)))).toBe('FUEL');
    s.rigs[0]!.parts.push({ at: k(2, -4), kind: 'thruster', facing: 90, wear: 0 });
    expect(fuelTank(s.rigs[0]!)).toBe(FUEL_TANK + FUEL_THRUSTER);
    expect(code(s, up(0, 100), up(300, 100))).toBe('ok');
  });

  it('can be read at any moment of a plan', () => {
    const rig = flatMatch().rigs[0]!;
    const list: Order[] = [up(100, 60), { t: 'tilt', at: 300, len: 60, to: 21 }, up(600, 5)];
    expect([0, 100, 101, 300, 301, 700].map((t) => fuelLeft(rig, list, t))).toEqual([160, 160, 100, 100, 90, 70]);
    expect(fuelLeft(rig, list)).toBe(70);
  });

  it('keeping upright for a whole battle leaves enough for one good hop; leaning over costs more than holding', () => {
    const s = flatMatch();
    const hold: Order = { t: 'tilt', at: 0, len: 1200, to: 0 };
    expect(code(s, hold, up(300, 100))).toBe('ok');
    expect(code(s, hold, up(300, 80), up(600, 40))).toBe('FUEL');
    expect(fuelCost({ t: 'tilt', at: 0, len: 60, to: -80 })).toBeGreaterThan(3 * fuelCost({ t: 'tilt', at: 0, len: 60, to: 0 }));
    expect(fuelCost({ t: 'tilt', at: 0, len: 60, to: -80 })).toBe(fuelCost({ t: 'tilt', at: 0, len: 60, to: 80 }));
  });

  it('is used up in the battle too, and fresh in the next', () => {
    const s = flatMatch();
    const c = startCombat(s, [orders(up(30, 70)), null]);
    expect(fuelNow(c, 0)).toBe(FUEL_TANK);
    while (c.tick < 40) stepCombat(c);
    expect(fuelNow(c, 0)).toBe(FUEL_TANK - 70);
    expect(fuelTank(fight(s, [orders(up(30, 70)), null]).after.rigs[0]!)).toBe(FUEL_TANK);
  });

  it('is not spent on a hop in mid-air, unless a thruster pushes, once', () => {
    const drop = (thruster: boolean): number => {
      const s = flatMatch();
      if (thruster) s.rigs[0]!.parts.push({ at: k(2, -4), kind: 'thruster', facing: 90, wear: 0 });
      const c = startCombat(s, [orders(up(30, 40), up(30 + HOP_RELOAD, 40)), null]);
      // High up, where nothing holds it.
      const r = c.rigOf[0]!;
      for (let j = c.world.rigJ0[r]!; j < c.world.rigJ1[r]!; j++) { c.world.jy[j] = c.world.jy[j]! - 9000; c.world.jpy[j] = c.world.jy[j]!; }
      const full = fuelNow(c, 0);
      while (c.tick < 30 + HOP_RELOAD + 5) stepCombat(c);
      return full - fuelNow(c, 0);
    };
    expect(drop(false)).toBe(0);
    expect(drop(true)).toBe(40);
  });
});

describe('spin', () => {
  const turned = (rig: Rig, spin: number): number => {
    const w = lying(rig, 0);
    const core = w.rigCore[0]!;
    expect(hop(w, 0, 90, 100, spin)).toBe(true);
    let sum = 0;
    let last = rigTilt(w, 0);
    for (let i = 0; i < 200; i++) {
      step(w);
      const d = rigTilt(w, 0) - last;
      sum -= d > 180 ? d - 360 : d < -180 ? d + 360 : d;
      last = rigTilt(w, 0);
      if (i > 12 && w.bodyTouch[w.jBody[core]!] !== 0) break;
    }
    return sum;
  };
  it('turns a light rig about once in a full hop, a heavy one much less, clockwise above 0', () => {
    const light = turned(starterRig(0, 0, 900), 100);
    expect(light).toBeGreaterThan(270);
    expect(light).toBeLessThan(450);
    const back = turned(starterRig(0, 0, 900), -50);
    expect(back).toBeLessThan(-light * 0.4);
    expect(back).toBeGreaterThan(-light * 0.6);
    expect(turned(bigRig(0, 0, 900), 100)).toBeLessThan(light / 2);
    expect(Math.abs(turned(starterRig(0, 0, 900), 0))).toBeLessThan(10);
  });

  it('is kept by the check of a plan, within bounds, and shows in the rehearsal', () => {
    const s = flatMatch();
    const got = checkPlan(s, 0, orders(up(30, 90, 250)));
    expect(got.ok && got.value.orders[0]).toMatchObject({ spin: 100 });
    const still = checkPlan(s, 0, orders(up(30, 90, 0)));
    expect(still.ok && still.value.orders[0]).toEqual(up(30, 90));
    const run = rehearse(s, 0, orders(up(30, 90, 60)))!;
    expect(Math.max(...run.tilt.map(Math.abs))).toBeGreaterThan(60);
  });
});

describe('leaning', () => {
  for (const [name, make] of RIGS) {
    it(`takes ${name} from its wheels to eighty degrees and holds it there, without tearing it or lifting it off the ground`, () => {
      for (const dir of [1, -1]) {
        const w = lying(make(), 0);
        leanTo(w, 0, dir * 80);
        let ticks = 0;
        let most = 0;
        let last = rigTilt(w, 0);
        while (Math.abs(rigTilt(w, 0)) < 70 && ticks++ < 400) {
          step(w);
          expect(gap(w)).toBeLessThan(4);
          most = Math.max(most, Math.abs(rigTilt(w, 0) - last));
          last = rigTilt(w, 0);
        }
        expect(rigTilt(w, 0) * -dir).toBeGreaterThanOrEqual(70);
        // About ninety degrees in a second, a bit more where it falls by itself.
        expect(most).toBeLessThanOrEqual(5);
        for (let i = 0; i < 300; i++) {
          step(w);
          expect(rigTilt(w, 0) * -dir).toBeLessThanOrEqual(85);
          if (i > 60) expect(rigTilt(w, 0) * -dir).toBeGreaterThanOrEqual(75);
        }
        expect(broken(w)).toBe(0);
      }
    });

    it(`stands ${name} up from its side and from its roof within four seconds, unharmed`, () => {
      for (const side of [90, -90, 180]) {
        const w = lying(make(), side);
        const before = broken(w);
        expect(Math.abs(rigTilt(w, 0))).toBeGreaterThan(60);
        leanTo(w, 0, 0);
        let ticks = 0;
        while (Math.abs(rigTilt(w, 0)) > 4 && ticks++ < 400) step(w);
        expect(ticks).toBeLessThan(240);
        // No swing past upright.
        for (let i = 0; i < 60; i++) { step(w); expect(Math.abs(rigTilt(w, 0))).toBeLessThan(12); }
        leanTo(w, 0, null);
        for (let i = 0; i < 240; i++) step(w);
        expect(Math.abs(rigTilt(w, 0))).toBeLessThan(15);
        expect(broken(w)).toBe(before);
      }
    });
  }

  // Upright follows the ground: rigs climb with it, and do not roll over.
  const going = (w: World, ticks: number): { most: number; way: number } => {
    const x = w.jx[w.rigCore[0]!]!;
    let most = 0;
    for (let i = 0; i < ticks; i++) { step(w); most = Math.max(most, Math.abs(rigTilt(w, 0))); }
    return { most, way: w.jx[w.rigCore[0]!]! - x };
  };
  const drive = (w: World, hold: boolean): World => { setControls(w, 0, 1, false); if (hold) leanTo(w, 0, 0); return w; };

  it('climbs with the slope at least nine tenths as far as without the balance, and never lies down on it', () => {
    const climb = (make: () => Rig, degrees: number, hold: boolean): { most: number; way: number } => going(drive(onHill(make(), degrees, 1900), hold), 600);
    const [starter, tower, big] = RIGS.map(([, make]) => make) as [() => Rig, () => Rig, () => Rig];
    for (const [make, degrees] of [[starter, 20], [starter, 30], [big, 10], [big, 20]] as const) {
      const held = climb(make, degrees, true);
      expect(held.way).toBeGreaterThan(climb(make, degrees, false).way * 0.9);
      expect(held.way).toBeGreaterThan(900);
      expect(held.most).toBeLessThan(40);
    }
    // A tower falls over backwards at once without it.
    expect(climb(tower, 10, false).most).toBeGreaterThan(80);
    const held = climb(tower, 10, true);
    expect(held.most).toBeLessThan(20);
    expect(held.way).toBeGreaterThan(200);
  });

  for (const [name, make] of RIGS) {
    it(`keeps ${name} on its wheels down a slope of forty degrees, and when it stops hard`, () => {
      expect(going(drive(onHill(make(), -40, 800), true), 700).most).toBeLessThan(35);
      const w = drive(lying(make(), 0), true);
      going(w, 180);
      setControls(w, 0, 0, true);
      expect(going(w, 180).most).toBeLessThan(15);
      // It does not come to rest at the edge of the range, where it would fall as soon as it is let go.
      leanTo(w, 0, null);
      expect(going(w, 180).most).toBeLessThan(15);
    });
  }
  it('would roll over there without it', () => {
    expect(going(drive(onHill(starterRig(0, 0, 0), -40, 800), false), 700).most).toBeGreaterThan(120);
    const w = drive(lying(bigRig(0, 0, 900), 0), false);
    going(w, 180);
    setControls(w, 0, 0, true);
    expect(going(w, 180).most).toBeGreaterThan(60);
  });

  it('lands a hop on its wheels, whatever the spin', () => {
    const w = lying(starterRig(0, 0, 900), 0);
    hop(w, 0, 60, 100, 40);
    leanTo(w, 0, 0);
    for (let i = 0; i < 300; i++) { step(w); expect(Math.abs(rigTilt(w, 0))).toBeLessThan(15); }
    expect(broken(w)).toBe(0);
  });

  it('does not climb a wall', () => {
    const { x, w } = againstWall();
    const y = w.jy[w.rigCore[0]!]!;
    leanTo(w, 0, 90);
    setControls(w, 0, 1, false);
    let top = 0;
    for (let i = 0; i < 600; i++) { step(w); top = Math.max(top, y - w.jy[w.rigCore[0]!]!); }
    expect(top).toBeLessThan(70);
    expect(w.jx[w.rigCore[0]!]!).toBeGreaterThan(x);
  });

  it('works in the air and while driving, and may overlap with driving in a plan', () => {
    const w = createWorld({ floorY: 90000 });
    addRig(w, starterRig(0, 0, 0));
    leanTo(w, 0, 90);
    for (let i = 0; i < 60; i++) step(w);
    expect(rigTilt(w, 0)).toBeLessThan(-40);
    expect(rigTilt(w, 0)).toBeGreaterThan(-70);

    const s = flatMatch();
    expect(code(s, { t: 'drive', at: 0, len: 200, dir: 1 }, { t: 'tilt', at: 50, len: 60, to: -20 })).toBe('ok');
    expect(code(s, { t: 'tilt', at: 0, len: 60, to: 20 }, { t: 'tilt', at: 50, len: 60, to: 0 })).toBe('OVERLAP');
    const got = checkPlan(s, 0, orders({ t: 'tilt', at: 0, len: 60, to: 400 }));
    expect(got.ok && got.value.orders[0]).toMatchObject({ to: 90 });
    // Leaning back while driving: it still gets there.
    const run = rehearse(s, 0, orders({ t: 'drive', at: 0, len: 240, dir: 1 }, { t: 'tilt', at: 20, len: 60, to: -20 }))!;
    expect(Math.max(...run.tilt)).toBeGreaterThan(12);
    expect(Math.max(...run.tilt)).toBeLessThan(35);
    expect(run.x[run.ticks]! - run.x[0]!).toBeGreaterThan(100);
  });

  it('the plan is told how long it takes to stand the rig up', () => {
    const s = flatMatch();
    // Thrown over by a hop with spin.
    const fall = [up(30, 60, 60)];
    const run = rehearse(s, 0, orders(...fall, { t: 'brace', at: 0, len: 600 }))!;
    const at = 300;
    expect(Math.abs(run.tilt[at]!)).toBeGreaterThan(45);
    const stand = standUp(s, 0, orders(...fall), at)!;
    const after = rehearse(s, 0, orders(...fall, stand, { t: 'brace', at: 0, len: 600 }))!;
    expect(Math.abs(after.tilt[after.ticks]!)).toBeLessThan(15);
    expect(standUp(s, 0, orders(), 100)).toBeNull();
  });
});

const box = (outline: number[]): MapPiece => ({ mat: ROCK, top: [0, 0, 2000, 0], bottom: [0, 0, 2000, 0], rough: 0, skin: 0, round: 0, outline });

/** The starter rig on flat ground in front of a sheer wall 600 high. */
function againstWall(): { w: World; x: number } {
  const w = createWorld({
    terrain: buildTerrain({ id: 'wall', name: '', w: 2000, h: 1200, ruin: 'none', starts: [], pieces: [box([0, 900, 2000, 900, 2000, 1200, 0, 1200]), box([1200, 300, 2000, 300, 2000, 1200, 1200, 1200])] }, 1, []),
  });
  addRig(w, starterRig(0, 1100, 860));
  for (let i = 0; i < 30; i++) step(w);
  return { w, x: 1100 };
}

describe('getting out of a hole', () => {
  it('a rig without money, or only its cradle, is away from ground shot to pieces within four rounds', () => {
    // (`node tools/maps.mjs --routes` tries every start of every map.)
    for (const map of GAME_MAPS.filter((m) => m.id === 'terraces' || m.id === 'shelf')) {
      for (const start of map.id === 'terraces' ? [1] : [4]) {
        const s = blastedStart(map, start, 25, start === 4)!;
        const right = roundsToLeave(s, 1, 400, 4);
        expect(right > 0 || roundsToLeave(s, -1, 400, 4) > 0, `${map.id} start ${start + 1}`).toBe(true);
      }
    }
  }, 120000);

  it('whoever falls off the map in the first two rounds is hauled back up, for a quarter of the Core', () => {
    const fallOff = (c: Combat): void => {
      const r = c.rigOf[1]!;
      if (c.tick === 5) for (let j = c.world.rigJ0[r]!; j < c.world.rigJ1[r]!; j++) c.world.jy[j] = c.world.killY + 50;
    };
    const s = flatMatch();
    const { after } = fight(s, [null, null], fallOff);
    expect(after.over).toBe(false);
    expect(after.rigs[1]).toMatchObject({ alive: true, core: 0.75, winched: true, sealed: true });
    expect(after.rigs[1]!.beams).toHaveLength(s.rigs[1]!.beams.length);
    expect(fight(flatMatch([150, 550], 3), [null, null], fallOff).after).toMatchObject({ over: true, winner: 0 });
  });
});
