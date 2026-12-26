// What the review of the first release found: the winch, rigs that find no place, hops that did nothing,
// pay after a fall, spent plate, and ground that breaks off quickly.
import { describe, expect, it } from 'vitest';
import {
  CRUMBLE_TICKS, FUEL_TANK, applyBuild, combatTicks, createMatch, finishCombat, fuelNow, giveLive, groundOf, jointKey, mapById, startCombat, stepCombat,
} from '../index';
import type { BuildOp, Combat, GearId, MatchState, Order } from '../index';
import { cosDeg, sinDeg } from '../fixed';
import { copyGround, fallAway } from '../ground';
import { explodeAt, grounded, rigTilt } from '../physics';
import { rigsMeet, shapeOf } from '../place';
import { layDown, towerRig } from '../presets';
import { ruinFor } from '../ruin';
import { buildTerrain, finishTerrain, solidAt } from '../terrain';
import { DIRT, shellIndex } from '../constants';
import { fight, flatMatch, orders, plan } from './matchHelpers';

const drive = (at: number, len: number, dir: -1 | 1): Order => ({ t: 'drive', at, len, dir });

describe('the winch', () => {
  it('leaves a rig alone that drove out and came back, wherever it ended', () => {
    for (const [out, back] of [[120, 60], [180, 180], [60, 120]] as const) {
      for (const dir of [1, -1] as const) {
        const { c, after } = fight(flatMatch([350, 1000], 3), [orders(drive(10, out, dir), drive(70 + out, back, -dir as 1 | -1)), null]);
        const core = c.world.rigCore[c.rigOf[0]!]!;
        expect(after.rigs[0]!.winched).toBeUndefined();
        // (Jacked upright it may be shifted a little.)
        expect(Math.abs(after.rigs[0]!.x - c.world.jx[core]!)).toBeLessThan(80);
      }
    }
  });

  it('pulls a rig that got nowhere from where it stands, the way it drove for longer', () => {
    const s = flatMatch([350, 1000], 3);
    // Something holds it: it is put back whenever it moves.
    const { c, after } = fight(s, [orders(drive(10, 200, -1), drive(230, 60, 1)), null], (b) => {
      const r = b.rigOf[0]!, w = b.world;
      const off = w.jx[w.rigCore[r]!]! - b.rigs[0]!.x;
      if (Math.abs(off) > 20) for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) { w.jx[j] = w.jx[j]! - off; w.jvx[j] = 0; }
    });
    const end = c.world.jx[c.world.rigCore[c.rigOf[0]!]!]!;
    expect(after.rigs[0]!.winched).toBe(true);
    expect(end - after.rigs[0]!.x).toBeGreaterThan(50);
  });
});

/** What sticks into the ground or into another rig at the start of a battle. */
function crowded(c: Combat, s: MatchState): string[] {
  const t = groundOf(s);
  const up = c.rigs.filter((r) => r !== null).map((r) => ({ x: r.x, y: r.y, shape: shapeOf(r) }));
  const bad: string[] = [];
  up.forEach((a, i) => {
    for (let k = 0; k < a.shape.pts.length; k += 3) if (solidAt(t, a.x + a.shape.pts[k]!, a.y + a.shape.pts[k + 1]!)) { bad.push(`${i} in the ground`); break; }
    // (The margin that `rigsMeet` keeps is not the same both ways round.)
    for (let k = 0; k < i; k++) if (rigsMeet(a, up[k]!) && rigsMeet(up[k]!, a)) bad.push(`${i} in ${k}`);
  });
  return bad;
}

describe('the start of a battle late in a match', () => {
  const wide: BuildOp[] = [[2, 0, 12, -1], [12, -1, 22, -1], [22, -1, 30, -1]].flatMap(([ax, ay, bx, by]) => [1, -1].map((s): BuildOp => ({ t: 'beam', a: jointKey(ax! * s, ay!), b: jointKey(bx! * s, by!), mat: 'steel' })));
  const tall: BuildOp[] = [[-5, -16], [-16, -27], [-27, -38]].map(([a, b]): BuildOp => ({ t: 'beam', a: jointKey(0, a!), b: jointKey(0, b!), mat: 'steel' }));

  it('finds everybody a place, however little of the map is left and whatever they built', () => {
    for (const map of ['terraces', 'shelf', 'longgorge']) {
      for (const round of [12, 15]) {
        const s = createMatch({ map, seed: 5, seats: 4, startCredits: 5000 });
        s.round = round;
        s.ruin = ruinFor(mapById(map), round);
        const mid = (s.ruin.left + s.ruin.right) / 2;
        s.rigs.forEach((r, i) => { r.x = Math.round(mid + (i - 1.5) * 110); r.y = 900; });
        const c0 = startCombat(s, [null, null, null, null]);
        c0.rigs.forEach((r, i) => { s.rigs[i]!.x = r!.x; s.rigs[i]!.y = r!.y; });
        for (const ops of [wide, tall]) expect(crowded(startCombat(s, s.rigs.map(() => plan(ops))), s), `${map} round ${round}`).toEqual([]);
      }
    }
  });

  it('a rig that fits nowhere goes into the battle as it was, with its money', () => {
    // At the side of the map and outside the safe area: something this wide has no room there, and nobody is
    // carried into the safe area.
    const s = flatMatch([100, 1500], 9, 5000);
    s.ruin = { ...s.ruin, kind: 'storm', left: 250, next: { ...s.ruin.next, left: 250 } };
    const before = s.rigs[0]!;
    expect(applyBuild(s, 0, wide).ok).toBe(true);
    const c = startCombat(s, [plan(wide, drive(20, 60, 1)), null]);
    expect(c.rigs[0]).toMatchObject({ credits: before.credits, beams: before.beams, parts: before.parts });
    expect(crowded(c, s)).toEqual([]);
    // Its orders are still carried out, and what does fit is built.
    expect(c.runs[0]!.orders).toHaveLength(1);
    expect(startCombat(s, [plan(tall), null]).rigs[0]!.beams).toHaveLength(before.beams.length + tall.length);
  });
});

describe('a hop', () => {
  it('works from the very first tick, and while a rig bumps along over rough ground', () => {
    const s = createMatch({ map: 'shelf', seed: 2, seats: 2 });
    const first = startCombat(s, [orders({ t: 'hop', at: 0, angle: 90, power: 80 }), null]);
    stepCombat(first);
    expect(fuelNow(first, 0)).toBe(FUEL_TANK - 80);
    // Moments at which the wheels are off the ground, but only just. (Tumbling down there: auto-upright would have it on its wheels.)
    const go = drive(5, 600, 1);
    const ride = startCombat(s, [{ ...orders(go), auto: false }, null]);
    const bumps: number[] = [];
    const flights: number[] = [];
    while (ride.tick < 600 && !ride.done) {
      stepCombat(ride);
      const since = ride.tick - ride.runs[0]!.footing;
      if (!grounded(ride.world, 0) && ride.tick > 60) (since <= 10 ? bumps : since > 20 ? flights : []).push(ride.tick);
    }
    expect(bumps.length).toBeGreaterThan(5);
    expect(flights.length).toBeGreaterThan(5);
    const left = (at: number): number => {
      const c = startCombat(s, [{ ...orders(go, { t: 'hop', at, angle: 90, power: 60 }), auto: false }, null]);
      while (c.tick <= at) stepCombat(c);
      return fuelNow(c, 0);
    };
    for (const at of [bumps[0]!, bumps[bumps.length >> 1]!]) expect(left(at)).toBe(FUEL_TANK - 60);
    // In real flight there is none.
    expect(left(flights[flights.length >> 1]!)).toBe(FUEL_TANK);
  });
});

describe('when the time is up', () => {
  /** A slope that ends in an abyss, and the end of a battle with a rig parked on it, its brakes on: how far it has moved once all is at rest. */
  const parked = (live: boolean, gear: GearId, tall: boolean, steep: number): { way: number; tilt: number; alive: boolean } => {
    const s = createMatch({ map: 'shelf', seed: 2, seats: 2, ...(live ? { live: true } : {}) });
    const time = combatTicks(s);
    // A tower, which only its gear holds up there, or the first rig without its wheels, which only its brakes hold.
    const tower = towerRig(0, 0, 0, true, 7);
    s.rigs[0] = { ...s.rigs[0]!, ...(tall ? { beams: tower.beams, parts: tower.parts } : { parts: s.rigs[0]!.parts.filter((p) => p.kind !== 'wheel') }), gear };
    const plans = live ? [null, null] : [orders({ t: 'brace', at: 0, len: time }, ...(tall ? [{ t: 'level', at: time - 80 } as Order] : [])), null];
    const c = startCombat(s, plans);
    // The ground of the match gives way to a bare slope: dirt that falls to the right, and nothing after it. (The other rig falls: it is out of the way.)
    const w = c.world;
    const low = 400 + (1000 * sinDeg(steep)) / cosDeg(steep);
    w.terrain = buildTerrain({ id: 'x', name: '', w: 3000, h: 2400, ruin: 'none', starts: [], pieces: [{ mat: DIRT, top: [0, 400, 1000, low], bottom: [0, 2300, 1000, 2300], rough: 0, skin: 0 }] }, 1, []);
    const r = c.rigOf[0]!;
    const dx = 860 - w.jx[w.rigCore[r]!]!;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) w.jx[j] = w.jx[j]! + dx;
    layDown(w, r, steep);
    c.tick = time - 90;
    if (live) { giveLive(c, { tick: c.tick, seat: 0, act: { t: 'brace', on: true } }); if (tall) giveLive(c, { tick: c.tick, seat: 0, act: { t: 'level', on: true } }); }
    while (c.tick < time) stepCombat(c);
    const core = w.rigCore[r]!;
    const [x, y] = [w.jx[core]!, w.jy[core]!];
    while (!c.done) stepCombat(c);
    return { way: Math.abs(w.jx[core]! - x) + Math.abs(w.jy[core]! - y), tilt: Math.abs(rigTilt(w, r)), alive: w.rigAlive[r] !== 0 };
  };

  it('a rig parked beside an abyss stays there until everything is at rest, in live and planned rounds', () => {
    for (const live of [true, false]) {
      const got = parked(live, 'legs', false, 42);
      expect(got.way, `live ${live}`).toBeLessThan(6);
      expect(got.alive).toBe(true);
    }
  });

  it('what held a tall rig up goes on holding it', () => {
    for (const live of [true, false]) for (const gear of ['gyro', 'jets'] as const) {
      const got = parked(live, gear, true, 30);
      expect(got.alive, gear).toBe(true);
      expect(got.tilt, gear).toBeLessThan(45);
      expect(got.way, gear).toBeLessThan(6);
    }
  });
});

describe('after a battle', () => {
  it('a rig hauled back up keeps its crates and its pay for damage', () => {
    const s = flatMatch();
    s.crates = [{ x: s.rigs[1]!.x, y: s.rigs[1]!.y, worth: 120 }];
    const { after } = fight(s, [null, null], (c) => {
      const r = c.rigOf[1]!;
      if (c.tick !== 20) return;
      c.world.rigDealt[r] = 60;
      for (let j = c.world.rigJ0[r]!; j < c.world.rigJ1[r]!; j++) c.world.jy[j] = c.world.killY + 50;
    });
    const rig = after.rigs[1]!;
    expect(rig.winched).toBe(true);
    expect(rig.earned!.crates).toBe(120);
    expect(rig.earned!.damage).toBeGreaterThan(0);
    const e = rig.earned!;
    expect(rig.credits).toBe(s.rigs[1]!.credits + e.base + e.damage + e.crates + e.balance);
  });

  it('reactive plate that swallowed its explosion stays spent, repair bay or not, until it is mended for money', () => {
    const s = flatMatch([150, 550], 6, 5000);
    // In place of the starting rig's own plate on that side.
    const at = { a: Math.min(jointKey(-4, -1), jointKey(-4, 3)), b: Math.max(jointKey(-4, -1), jointKey(-4, 3)) };
    const build: BuildOp[] = [{ t: 'beam', ...at, mat: 'reactive' }, { t: 'part', at: jointKey(-2, 0), kind: 'repair', facing: 0 }];
    const plate = (c: Combat): number => c.world.bMat.findIndex((m, i) => m === 5 && i < c.world.nb);
    const charged = (c: Combat): boolean => (c.world.bFlags[plate(c)]! & 2) === 0;
    const wearOf = (m: MatchState): number => m.rigs[0]!.beams.find((b) => b.mat === 'reactive')!.wear;
    const quiet = fight(s, [plan(build), null]);
    expect(charged(quiet.c)).toBe(true);
    expect(wearOf(quiet.after)).toBeLessThan(0.1);

    const { c, after } = fight(s, [plan(build), null], (b) => {
      if (b.tick === 30) explodeAt(b.world, b.rigs[0]!.x - 52, b.rigs[0]!.y + 10, shellIndex('cannon'), 1);
    });
    expect(charged(c)).toBe(false);
    expect(wearOf(after)).toBeGreaterThanOrEqual(0.5);
    const again = startCombat(after, [null, null]);
    expect(charged(again)).toBe(false);
    while (!again.done) stepCombat(again);
    const later = finishCombat(again);
    expect(wearOf(later)).toBeGreaterThanOrEqual(0.5);
    const mended = applyBuild(later, 0, [{ t: 'mend', ...at }]);
    if (!mended.ok) throw new Error(mended.message);
    expect(mended.value.credits).toBeLessThan(later.rigs[0]!.credits);
    expect(charged(startCombat(later, [plan([{ t: 'mend', ...at }]), null]))).toBe(true);
  });
});

describe('ground that breaks off', () => {
  it('leaves exactly the ground that a rebuild gives, taking only what is new each time', () => {
    const s = createMatch({ map: 'shelf', seed: 12, seats: 2 });
    const steps = copyGround(groundOf(s));
    const whole = copyGround(groundOf(s));
    const fall = (x: number, x2: number): Parameters<typeof fallAway>[1] => ({ shape: 'fall', x, y: 0, r: 0, x2, y2: 2600, n: 4660 });
    for (let x = 60; x <= 1500; x += 60) fallAway(steps, fall(Math.max(0, x - 120), x));
    for (let x = 11540; x >= 10100; x -= 60) fallAway(steps, fall(Math.min(11600, x + 120), x));
    fallAway(whole, fall(0, 1500));
    fallAway(whole, fall(11600, 10100));
    expect(Buffer.compare(steps.mat, whole.mat)).toBe(0);
    expect(Buffer.compare(steps.den, whole.den)).toBe(0);
    const den = steps.den.slice();
    finishTerrain(steps);
    expect(Buffer.compare(steps.den, den)).toBe(0);
  });

  it('never breaks both sides in one tick', () => {
    const s = createMatch({ map: 'shelf', seed: 12, seats: 2 });
    s.round = 6;
    s.ruin = ruinFor(mapById('shelf'), 6);
    s.rigs.forEach((r, i) => { r.x = 5500 + i * 500; });
    const c = startCombat(s, [orders({ t: 'brace', at: 0, len: 600 }), null]);
    const when = new Set<number>();
    while (c.tick < 400 && !c.done) {
      const n = c.world.newCarves.length;
      stepCombat(c);
      const made = c.world.newCarves.length - n;
      expect(made).toBeLessThanOrEqual(1);
      if (made > 0) when.add((c.tick - 1) % CRUMBLE_TICKS);
    }
    expect([...when].sort((a, b) => a - b)).toEqual([0, CRUMBLE_TICKS / 2]);
  });
});
