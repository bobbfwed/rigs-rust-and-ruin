import { describe, expect, it } from 'vitest';
import { COMBAT_TICKS, GAME_MAPS, ORDERS_MAX, ROCK, checkPlan, createMatch, groundOf, jointKey, rehearse, runSteps } from '../../sim/index';
import type { MatchState, Order, Stop } from '../../sim/index';
import { startingRig } from '../../sim/build';
import { hashWorld } from '../../sim/physics';
import { RigDraft, towerRig } from '../../sim/presets';
import { shapeOf } from '../../sim/place';
import { aloneAndAll } from '../../sim/__tests__/matchHelpers';
import { buildTerrain } from '../../sim/terrain';
import { airSteps, clearAt } from '../air';
import { meansAir, reachSteps, routeSteps } from '../index';
import type { Route } from '../index';
import { climbSteps } from '../legs';
import { Spent, Trial, isMove } from '../trial';
import { floorsOf } from '../ways';

const route = (s: MatchState, seat: number, stops: Stop[], orders: Order[] = []): Route => runSteps(routeSteps(s, seat, { build: [], orders }, stops));
const places = (s: MatchState, seat: number): [number, number][] => {
  const p = runSteps(reachSteps(s, seat, []));
  return Array.from({ length: p.length / 2 }, (_, i) => [p[2 * i]!, p[2 * i + 1]!]);
};

/** The first rig with two thrusters on braced arms and four tanks. */
function winged(s: MatchState, seat: number): MatchState {
  const d = new RigDraft(0, 0, 0);
  for (const side of [-1, 1]) {
    d.beam(4 * side, 3, 8 * side, 1, 'steel').beam(4 * side, -1, 8 * side, 1, 'steel');
    d.part(8 * side, 1, 'thruster').part(4 * side, -1, 'tank').part(2 * side, -4, 'tank');
  }
  const first = startingRig(0, 40);
  const rigs = s.rigs.map((r) => (r.seat === seat ? { ...r, beams: [...first.beams, ...d.rig.beams], parts: [...first.parts, ...d.rig.parts] } : r));
  return { ...s, rigs };
}

/** Runs a route as the battle does, from its orders alone, and compares every tick. */
function inBattle(s: MatchState, seat: number, r: Route, orders: Order[] = []): { x: number; y: number; tilt: number } {
  const plan = checkPlan(s, seat, { build: [], orders: [...orders, ...r.orders] });
  if (!plan.ok) throw new Error(plan.message);
  expect(plan.notes).toEqual([]);
  expect(r.orders.every(isMove)).toBe(true);
  expect(r.orders.length).toBeLessThanOrEqual(100);
  for (const o of r.orders) for (const v of Object.values(o)) if (typeof v === 'number') expect(Number.isInteger(v)).toBe(true);
  const real = rehearse(s, seat, plan.value)!;
  const n = Math.min(real.ticks + 1, r.path.length / 2);
  expect(n).toBeGreaterThan(20);
  for (let i = 0; i < n; i++) if (real.x[i] !== r.path[2 * i] || real.y[i] !== r.path[2 * i + 1]) throw new Error(`another way from tick ${i} on`);
  expect(real.alive && !real.coreOut).toBe(true);
  return { x: real.x[real.ticks]!, y: real.y[real.ticks]!, tilt: real.tilt[real.ticks]! };
}

describe('a trial', () => {
  it('taken back goes on exactly as if nothing had happened, holes in the ground included', () => {
    const s = createMatch({ map: 'terraces', seed: 4, seats: 2 });
    const shot: Order = { t: 'fire', at: 40, part: jointKey(0, -5), angle: s.rigs[0]!.parts.find((p) => p.kind === 'cannon')!.facing, power: 20 };
    const drive = (t: Trial, dir: 1 | -1, n: number): void => { for (let k = 0; k < n; k++) { t.give({ t: 'drive', at: t.tick, len: 6, dir }); t.step(6); } };
    const straight = new Trial(s, 0, [], [shot]);
    drive(straight, 1, 40);
    const t = new Trial(s, 0, [], [shot]);
    drive(t, 1, 5);
    const early = t.mark();
    drive(t, -1, 30);
    expect(t.c.world.newCarves.length).toBeGreaterThan(0);
    const late = t.mark();
    t.back(early);
    drive(t, 1, 35);
    expect(t.moves).toEqual(straight.moves);
    expect(t.x).toEqual(straight.x);
    expect(hashWorld(t.c.world)).toBe(hashWorld(straight.c.world));
    const after = (): string => { t.back(late); drive(t, -1, 10); return hashWorld(t.c.world); };
    const once = after();
    expect(after()).toBe(once);
  });
});

describe('the net under all loops', () => {
  it('a trial of a battle that is over makes whoever steps it pause, counts that as work, and stops at its cap', () => {
    const s = createMatch({ map: 'terraces', seed: 4, seats: 2 });
    const t = new Trial(s, 0, [], []);
    t.c.done = true;
    const before = t.work;
    expect(t.step()).toBe(true);
    expect(t.work).toBeGreaterThan(before);
    t.cap = t.work + 50 * t.size;
    expect(() => { for (;;) t.step(); }).toThrow(Spent);
  });

  it('the steepest climb of a rig is tried out anew when it has worn', () => {
    const rig = startingRig(0, 40);
    const shape = shapeOf(rig);
    const whole = runSteps(climbSteps(rig, shape));
    expect(runSteps(climbSteps(JSON.parse(JSON.stringify(rig)) as typeof rig, shape))).toBe(whole);
    const worn = { ...rig, beams: rig.beams.map((b) => ({ ...b, wear: 0.9 })) };
    expect(runSteps(climbSteps(worn, shape))).not.toBe(whole);
  });
});

describe('a route on wheels', () => {
  it('brings the first rig to near places on every map, and the battle repeats it exactly', () => {
    for (const map of GAME_MAPS) {
      const s = createMatch({ map: map.id, seed: 5, seats: 4 });
      const from = s.rigs[1]!;
      const near = places(s, 1).filter(([x]) => Math.abs(x - from.x) > 150 && Math.abs(x - from.x) < 500);
      expect(near.length).toBeGreaterThan(3);
      const [x, y] = near[near.length >> 1]!;
      const r = route(s, 1, [{ x, y, wait: 0 }]);
      expect(r.why, `${map.id} to ${x},${y}`).toBeNull();
      expect(r.arrive[0]).toBeGreaterThan(20);
      const end = inBattle(s, 1, r);
      expect(Math.abs(end.x - x)).toBeLessThanOrEqual(25);
      expect(Math.abs(end.tilt)).toBeLessThan(45);
    }
  }, 60000);

  it('gives the same orders for the same input', () => {
    const s = createMatch({ map: 'quarry', seed: 2, seats: 4 });
    const [x, y] = places(s, 0).at(-1)!;
    const stop = [{ x, y, wait: 0 }];
    expect(route(s, 0, stop)).toEqual(route(JSON.parse(JSON.stringify(s)) as MatchState, 0, stop));
  }, 60000);

  it('goes to several stops in turn and waits at each', () => {
    const s = createMatch({ map: 'longgorge', seed: 5, seats: 4 });
    const { x, y } = s.rigs[1]!;
    const r = route(s, 1, [{ x: x + 90, y: y + 40, wait: 100 }, { x: x - 60, y: y + 40, wait: 30 }, { x, y: y + 40, wait: 0 }]);
    expect(r.why).toBeNull();
    const [a, b, c] = r.arrive as [number, number, number];
    expect(b).toBeGreaterThan(a + 100);
    expect(c).toBeGreaterThan(b + 30);
    for (let t = a; t <= a + 100; t++) expect(Math.abs(r.path[2 * t]! - x - 90)).toBeLessThanOrEqual(25);
    expect(r.legs.length).toBeGreaterThan(1);
    for (let i = 1; i < r.legs.length; i++) expect(r.legs[i]!.from).toBeGreaterThanOrEqual(r.legs[i - 1]!.to);
    inBattle(s, 1, r);
  }, 60000);

  it('reckons with the shots of the player, which push the rig about and dig holes', () => {
    const s = createMatch({ map: 'shelf', seed: 5, seats: 4 });
    const { x, y, parts } = s.rigs[1]!;
    const gun = parts.find((p) => p.kind === 'cannon')!;
    const orders: Order[] = [{ t: 'fire', at: 30, part: gun.at, angle: gun.facing, power: 90 }, { t: 'brace', at: 300, len: 60 }, { t: 'fire', at: 330, part: gun.at, angle: gun.facing, power: 90 }];
    const r = route(s, 1, [{ x: x + 160, y: y + 40, wait: 0 }], orders);
    expect(r.why).toBeNull();
    inBattle(s, 1, r, orders);
  }, 60000);

  it('goes on after shots that were fired while it waited, and does not mind those after the last stop', () => {
    const s = createMatch({ map: 'longgorge', seed: 5, seats: 4 });
    const { x, y, parts } = s.rigs[1]!;
    const gun = parts.find((p) => p.kind === 'cannon')!;
    const orders: Order[] = [150, 500, 800, 1190].map((at) => ({ t: 'fire', at, part: gun.at, angle: gun.facing, power: 100 }));
    const r = route(s, 1, [{ x: x + 120, y: y + 40, wait: 250 }, { x: x - 40, y: y + 40, wait: 0 }], orders);
    expect(r.why).toBeNull();
    inBattle(s, 1, r, orders);
  }, 60000);

  it('always comes to an end, also for a tall rig without a gyro and without a way', () => {
    const s = createMatch({ map: 'quarry', seed: 2, seats: 4 });
    const t = towerRig(0, 0, 0, true, 8);
    const first = startingRig(0, 40);
    for (const gear of ['gyro', 'legs'] as const) {
      const rigs = s.rigs.map((r) => (r.seat === 2 ? { ...r, gear, beams: [...t.beams, ...first.beams.slice(0, 2), ...first.beams.slice(9, 11)], parts: [...t.parts, ...first.parts.filter((p) => p.kind === 'wheel')] } : r));
      for (const x of [5030, 5610, 7000]) {
        const steps = routeSteps({ ...s, rigs }, 2, { build: [], orders: [] }, [{ x, y: 1185, wait: 0 }]);
        let n = 0;
        while (!steps.next().done && n < 20000) n++;
        expect(n).toBeLessThan(20000);
      }
    }
  }, 60000);

  it('stays where it is when it cannot get to a stop, unless it gets close to it; only for want of time it goes as far as it gets', () => {
    let stays = 0;
    for (const [map, seed] of [['terraces', 5], ['shelf', 5]] as const) {
      const s = createMatch({ map, seed, seats: 4 });
      const from = s.rigs[1]!;
      const f = floorsOf(groundOf(s));
      // Ledges far above it and to the side: no way for a rig on wheels.
      const above = [...f.x.keys()].filter((n) => f.y[n]! < from.y - 300 && Math.abs(f.x[n]! - from.x) < 900 && f.brink[n]! > 60);
      expect(above.length).toBeGreaterThan(0);
      for (const n of [above[0]!, above[above.length >> 1]!, above.at(-1)!]) {
        const r = route(s, 1, [{ x: f.x[n]!, y: f.y[n]!, wait: 0 }]);
        // (To some there is a long way round.)
        if (r.why === 'time') continue;
        stays++;
        expect([r.why, r.nearer]).toEqual(['way', false]);
        const end = inBattle(s, 1, r);
        expect(Math.abs(end.x - from.x) + Math.abs(end.y - from.y)).toBeLessThan(40);
        expect(Math.abs(end.tilt)).toBeLessThan(25);
        // After a stop that it does reach, it stays there.
        const two = route(s, 1, [{ x: from.x + 90, y: from.y + 40, wait: 0 }, { x: f.x[n]!, y: f.y[n]!, wait: 0 }]);
        expect(two.arrive[0]).not.toBeNull();
        expect([two.why, two.nearer]).toEqual(['way', false]);
        expect(Math.abs(inBattle(s, 1, two).x - from.x - 90)).toBeLessThanOrEqual(40);
      }
    }
    expect(stays).toBeGreaterThan(2);
    // A long way along the ground.
    const s = createMatch({ map: 'longgorge', seed: 2, seats: 4 });
    const from = s.rigs[2]!;
    const r = route(s, 2, [{ x: from.x - 4500, y: from.y + 40, wait: 0 }, { x: from.x, y: from.y, wait: 0 }]);
    expect([r.why, r.nearer]).toEqual(['time', true]);
    expect(inBattle(s, 2, r).x).toBeLessThan(from.x - 1000);
  }, 60000);

  it('says so when there is no room left in the plan for its orders', () => {
    const s = createMatch({ map: 'longgorge', seed: 5, seats: 4 });
    const { x, y } = s.rigs[1]!;
    const orders: Order[] = Array.from({ length: ORDERS_MAX - 2 }, (_, i) => ({ t: 'brace', at: 1200 - 6 * (ORDERS_MAX - 2 - i) < 0 ? 0 : 1200 - 6 * (ORDERS_MAX - 2 - i), len: 6 }));
    const r = route(s, 1, [{ x: x + 90, y: y + 40, wait: 0 }], orders);
    expect(r.why).not.toBeNull();
    expect(r.arrive).toEqual([null]);
    expect(checkPlan(s, 1, { build: [], orders: [...orders, ...r.orders] }).ok).toBe(true);
  }, 60000);

  it('says why it does not get there, and leaves the rig standing', () => {
    const s = createMatch({ map: 'terraces', seed: 5, seats: 4 });
    const { x, y } = s.rigs[1]!;
    // The other end of the map, and a place high up in the air.
    for (const [stop, whys] of [[{ x: x < 6000 ? 11000 : 1000, y: 2000, wait: 0 }, ['time', 'way']], [{ x: x + 40, y: 60, wait: 0 }, [null, 'way']]] as const) {
      const r = route(s, 1, [stop, { x, y, wait: 0 }]);
      expect(whys).toContain(r.why);
      if (r.why !== null) expect(r.arrive).toEqual([null, null]);
      expect(Math.abs(inBattle(s, 1, r).tilt)).toBeLessThan(45);
    }
    expect(route(s, 1, [])).toMatchObject({ orders: [], arrive: [], why: null });
  }, 60000);
});

describe('a route through the air', () => {
  it('takes a rig that flies over a gap, and down again', () => {
    const s = winged(createMatch({ map: 'terraces', seed: 5, seats: 4 }), 1);
    const from = s.rigs[1]!;
    const wheels = new Set(places(createMatch({ map: 'terraces', seed: 5, seats: 4 }), 1).map(([x, y]) => `${x},${y}`));
    const far = places(s, 1).filter(([x, y]) => !wheels.has(`${x},${y}`) && Math.abs(x - from.x) > 500 && Math.abs(x - from.x) < 1200);
    expect(far.length).toBeGreaterThan(10);
    const [x, y] = far[far.length >> 1]!;
    const r = route(s, 1, [{ x, y, wait: 0 }]);
    expect(r.why).toBeNull();
    expect(r.orders.some((o) => o.t === 'burn')).toBe(true);
    expect(r.legs.some((l) => l.how === 'fly')).toBe(true);
    const end = inBattle(s, 1, r);
    expect(Math.abs(end.x - x)).toBeLessThanOrEqual(25);
    expect(Math.abs(end.tilt)).toBeLessThan(30);
  }, 60000);

  it('lands where a click is close above a floor on which it can stand, and hangs in the air elsewhere', () => {
    const line = (x0: number, x1: number, y: number): number[] => [x0, y, x1, y];
    const t = buildTerrain({
      id: 'ledge', name: '', w: 2000, h: 1200, ruin: 'none', starts: [],
      pieces: [{ mat: ROCK, top: line(400, 1000, 500), bottom: line(400, 1000, 560), rough: 0, skin: 0 }, { mat: ROCK, top: line(0, 2000, 1000), bottom: line(0, 2000, 1200), rough: 0, skin: 0 }],
    }, 1, []);
    const shape = shapeOf(winged(createMatch({ map: 'terraces', seed: 5, seats: 4 }), 1).rigs[1]!);
    expect(meansAir(t, shape, 700, 500)).toBe(false);
    expect(meansAir(t, shape, 700, 385)).toBe(false);
    expect(meansAir(t, shape, 700, 370)).toBe(true);
    // Over the end of the ledge it cannot stand; beside it the ground is far below.
    expect(meansAir(t, shape, 985, 430)).toBe(true);
    expect(meansAir(t, shape, 1040, 440)).toBe(true);
    expect(meansAir(t, shape, 1040, 930)).toBe(false);
  });

  it('hangs close beside the end of a ledge, comes from another place in the air, and finds a good place to land', () => {
    const s = winged(createMatch({ map: 'terraces', seed: 5, seats: 4 }), 2);
    const f = floorsOf(groundOf(s));
    const from = s.rigs[2]!;
    const shape = shapeOf(from);
    let tried = 0;
    for (let n = 0; n < f.x.length && tried < 4; n++) {
      if (f.brink[n]! > 20 || Math.abs(f.x[n]! - from.x) > 800 || Math.abs(f.y[n]! - from.y) > 500) continue;
      for (const side of [-60, 60]) {
        const x = f.x[n]! + side, y = f.y[n]! - 60;
        if (!meansAir(groundOf(s), shape, x, y) || clearAt(runSteps(airSteps(groundOf(s))), x, y) < 60) continue;
        tried++;
        const r = route(s, 2, [{ x: Math.round((x + from.x) / 2), y: Math.round(Math.min(y, from.y) - 150), wait: 0 }, { x, y: Math.round(y), wait: 0 }]);
        expect(r.why, `${x},${y}`).toBeNull();
        expect(Math.abs(inBattle(s, 2, r).tilt)).toBeLessThan(30);
      }
    }
    expect(tried).toBeGreaterThan(1);
  }, 60000);

  it('hangs for as long as it is told, however long that is, also right over where it stands', () => {
    const s = winged(createMatch({ map: 'longgorge', seed: 5, seats: 4 }), 1);
    const { x, y } = s.rigs[1]!;
    for (const stops of [[{ x, y: y - 130, wait: 600 }], [{ x, y: y - 120, wait: 0 }, { x: x + 30, y: y - 140, wait: 600 }], [{ x, y: y - 130, wait: 1200 }]]) {
      const r = route(s, 1, stops);
      expect(r.why).toBeNull();
      const at = r.arrive[stops.length - 1]!;
      const to = stops[stops.length - 1]!;
      for (let t = at; t <= Math.min(at + to.wait, 1000); t += 20) expect(Math.abs(r.path[2 * t + 1]! - to.y)).toBeLessThan(45);
      inBattle(s, 1, r);
    }
  }, 60000);

  it('stays on the ground when the fuel does not last, and does not turn up in the valley instead', () => {
    let short = 0;
    for (const [map, seed] of [['terraces', 5], ['shelf', 5], ['quarry', 5]] as const) {
      const d = new RigDraft(0, 0, 0);
      for (const side of [-1, 1]) d.beam(4 * side, 3, 8 * side, 1, 'steel').beam(4 * side, -1, 8 * side, 1, 'steel').part(8 * side, 1, 'thruster');
      const first = startingRig(0, 40);
      const s0 = createMatch({ map, seed, seats: 4 });
      const s = { ...s0, rigs: s0.rigs.map((r) => (r.seat === 1 ? { ...r, beams: [...first.beams, ...d.rig.beams], parts: [...first.parts, ...d.rig.parts] } : r)) };
      const from = s.rigs[1]!;
      const f = floorsOf(groundOf(s));
      const above = [...f.x.keys()].filter((n) => f.y[n]! < from.y - 380 && Math.abs(f.x[n]! - from.x) < 1000 && f.brink[n]! > 100 && f.room[n]! > 300);
      for (const n of [above[0], above[above.length >> 1], above.at(-1)]) {
        if (n === undefined) continue;
        const r = route(s, 1, [{ x: f.x[n]!, y: f.y[n]!, wait: 0 }]);
        if (r.why === null || r.why === 'time') continue;
        short++;
        const end = inBattle(s, 1, r);
        if (r.nearer) expect(Math.abs(end.x - f.x[n]!)).toBeLessThanOrEqual(175);
        else expect(Math.abs(end.x - from.x) + Math.abs(end.y - from.y)).toBeLessThan(40);
      }
    }
    expect(short).toBeGreaterThan(2);
  }, 60000);

  it('comes to an end when the rig is lost while it waits for fuel', () => {
    const d = new RigDraft(0, 0, 0);
    for (const side of [-1, 1]) d.beam(4 * side, 3, 8 * side, 1, 'steel').beam(4 * side, -1, 8 * side, 1, 'steel').part(8 * side, 1, 'thruster').part(2 * side, -4, 'tank');
    const first = startingRig(0, 40);
    const s = createMatch({ map: 'terraces', seed: 2, seats: 4 });
    const rigs = s.rigs.map((r) => (r.seat === 1 ? { ...r, core: 0.03, beams: [...first.beams, ...d.rig.beams], parts: [...first.parts, ...d.rig.parts] } : r));
    const gun = first.parts.find((p) => p.kind === 'cannon')!.at;
    const stop = { x: 2190, y: 724, wait: 0 };
    const at = route({ ...s, rigs }, 1, [stop]).arrive[0]!;
    // It shoots at the ground under its own feet.
    const orders: Order[] = [];
    for (let k = at + 5; k < 1150; k += 300) orders.push({ t: 'fire', at: k, part: gun, angle: 270, power: 1 });
    const steps = routeSteps({ ...s, rigs }, 1, { build: [], orders }, [stop, { x: 2650, y: 1250, wait: 0 }]);
    let n = 0;
    while (!steps.next().done && n < 20000) n++;
    expect(n).toBeLessThan(20000);
  }, 60000);

  it('never hands in orders that the check of a plan refuses, also when a rig begins to fly on the way', () => {
    // Just too heavy to fly, until the worn beam of stone that it carries breaks off at its own shot.
    const d = new RigDraft(0, 0, 0);
    for (const side of [-1, 1]) d.beam(4 * side, 3, 8 * side, 1, 'steel').beam(4 * side, -1, 8 * side, 1, 'steel').part(8 * side, 1, 'thruster').part(2 * side, -4, 'tank');
    const stone = ([[30857, 32644, 0.832], [31863, 32636, 0.642], [31629, 32132, 0.725]] as const).map(([a, b, wear]) => ({ a, b, wear, mat: 'stone' as const }));
    const first = startingRig(1, 40);
    const s = createMatch({ map: 'terraces', seed: 342, seats: 4 });
    const rigs = s.rigs.map((r) => (r.seat === 1 ? { ...r, beams: [...first.beams, ...d.rig.beams, ...stone], parts: [...first.parts, ...d.rig.parts] } : r));
    const { x, y } = rigs[1]!;
    const gun = first.parts.find((p) => p.kind === 'cannon')!;
    let flew = 0;
    for (const from of [20, 60, 100, 140]) {
      const orders: Order[] = [];
      for (let at = from; at < 1100; at += 250) orders.push({ t: 'fire', at, part: gun.at, angle: gun.facing, power: 100 });
      const r = route({ ...s, rigs }, 1, [{ x: x + 62, y: y + 40, wait: 5 }, { x: x - 85, y: y + 40, wait: 55 }, { x: x - 65, y: y + 40, wait: 39 }], orders);
      expect(checkPlan({ ...s, rigs }, 1, { build: [], orders: [...orders, ...r.orders] }).ok).toBe(true);
      if (r.orders.some((o) => o.t === 'level') && r.orders.some((o) => o.t === 'tilt')) flew++;
    }
    expect(flew).toBeGreaterThan(0);
  }, 60000);

  it('hangs over a place in the air for as long as it is told, and then sets down', () => {
    const s = winged(createMatch({ map: 'longgorge', seed: 5, seats: 4 }), 1);
    const { x, y } = s.rigs[1]!;
    const stop = { x: x + 120, y: y - 160, wait: 120 };
    const r = route(s, 1, [stop]);
    expect(r.why).toBeNull();
    const at = r.arrive[0]!;
    expect(at + 120).toBeLessThan(COMBAT_TICKS);
    for (let t = at; t <= at + 120; t += 10) {
      expect(Math.abs(r.path[2 * t]! - stop.x)).toBeLessThan(45);
      expect(Math.abs(r.path[2 * t + 1]! - stop.y)).toBeLessThan(45);
    }
    expect(inBattle(s, 1, r).y).toBeGreaterThan(stop.y + 60);
  }, 60000);
});

describe('a route in the battle of all rigs', () => {
  it('is driven as it was tried out alone, for every seat', () => {
    let far = 0;
    for (const map of ['terraces', 'quarry']) for (const seat of [1, 2, 3]) {
      const s = createMatch({ map, seed: 1, seats: 4 });
      const from = s.rigs[seat]!;
      const there = places(s, seat).filter(([x]) => Math.abs(x - from.x) > 200 && Math.abs(x - from.x) < 900);
      for (const k of [0.2, 0.8]) {
        const [x, y] = there[Math.floor(there.length * k)]!;
        const r = route(s, seat, [{ x, y, wait: 0 }]);
        if (r.why !== null) continue;
        const got = aloneAndAll(s, seat, { build: [], orders: r.orders });
        expect(got.differs, `${map}, seat ${seat}, to ${x},${y}`).toBe(-1);
        if (!got.met) { far++; expect(Math.abs(got.x - x)).toBeLessThan(60); }
      }
    }
    expect(far).toBeGreaterThan(6);
  });
});
