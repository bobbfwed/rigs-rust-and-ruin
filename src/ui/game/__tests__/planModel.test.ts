import { describe, expect, it } from 'vitest';
import { MATERIALS, PARTS, checkPlan, createMatch, createMission, jointKey } from '../../../sim/index';
import type { BuildOp, MatchState, Order } from '../../../sim/index';
import { shorten } from '../../../campaign';
import { PlanModel, ownOrders, stillBuilds } from '../planModel';
import { testMatch } from './helpers';

const gun = (m: PlanModel): number => m.rig.parts.find(p => p.kind === 'cannon')!.at;
const fresh = (state: MatchState = testMatch()): PlanModel => new PlanModel(state, 0);
const spot = { a: jointKey(-2, -4), b: jointKey(-4, -7) };

describe('the plan while it is made', () => {
  it('takes the price from the rules, and gives it back on undo', () => {
    const m = fresh();
    const money = m.rig.credits;
    const q = m.quote({ t: 'beam', ...spot, mat: 'timber' });
    expect(q.ok && q.cost).toBeGreaterThan(0);
    expect(m.rig.credits).toBe(money);
    expect(m.change({ t: 'beam', ...spot, mat: 'timber' }).ok).toBe(true);
    expect(m.rig.credits).toBe(money - (q.ok ? q.cost : 0));
    expect(m.undo()).toBe(true);
    expect(m.rig.credits).toBe(money);
    expect(m.undo()).toBe(false);
    expect(m.redo()).toBe(true);
    expect(m.rig.beams.some(b => b.mat === 'timber' && (b.a === spot.a || b.b === spot.a) && (b.a === spot.b || b.b === spot.b))).toBe(true);
  });

  it('is left alone by a change the rules refuse', () => {
    const m = fresh();
    const before = JSON.stringify(m.plan());
    const r = m.change({ t: 'beam', a: jointKey(-2, -4), b: jointKey(-20, -30), mat: 'timber' });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message.length).toBeGreaterThan(5);
    expect(JSON.stringify(m.plan())).toBe(before);
    expect(m.canUndo).toBe(false);
  });

  it('forgets what was undone once something new is built', () => {
    const m = fresh();
    m.change({ t: 'beam', ...spot, mat: 'timber' });
    m.undo();
    m.change({ t: 'beam', ...spot, mat: 'steel' });
    expect(m.canRedo).toBe(false);
    expect(m.rig.beams.at(-1)!.mat).toBe('steel');
  });

  it('counts a whole drag as one step of undo', () => {
    const m = fresh();
    const id = m.add({ t: 'fire', at: 60, part: gun(m), angle: 60, power: 50 });
    expect(id.ok).toBe(true);
    const n = id.ok ? id.value : 0;
    for (let a = 61; a < 70; a++) m.replace(n, { t: 'fire', at: 60, part: gun(m), angle: a, power: 50 }, 'aim');
    m.seal();
    m.replace(n, { t: 'fire', at: 60, part: gun(m), angle: 80, power: 50 }, 'aim');
    expect((m.get(n)!.o as { angle: number }).angle).toBe(80);
    m.undo();
    expect((m.get(n)!.o as { angle: number }).angle).toBe(69);
    m.undo();
    expect((m.get(n)!.o as { angle: number }).angle).toBe(60);
    m.undo();
    expect(m.items.length).toBe(0);
  });

  it('drops the orders of a gun that is removed, and brings both back with one undo', () => {
    const m = fresh();
    const at = gun(m);
    m.add({ t: 'fire', at: 60, part: at, angle: 60, power: 50 });
    m.add({ t: 'brace', at: 0, len: 120 });
    const r = m.change({ t: 'unpart', at });
    expect(r.ok && r.dropped).toBe(1);
    expect(m.items.length).toBe(1);
    m.undo();
    expect(m.items.length).toBe(2);
    expect(gun(m)).toBe(at);
  });

  it('refuses a second shot while the gun reloads', () => {
    const m = fresh();
    m.add({ t: 'fire', at: 60, part: gun(m), angle: 60, power: 50 });
    const r = m.add({ t: 'fire', at: 90, part: gun(m), angle: 60, power: 50 });
    expect(r.ok).toBe(false);
    expect(m.items.length).toBe(1);
  });

  it('takes last round\'s orders as far as they still fit', () => {
    const m = fresh();
    const old: Order[] = [
      { t: 'drive', at: 0, len: 120, dir: 1 },
      { t: 'fire', at: 60, part: gun(m), angle: 70, power: 60 },
      { t: 'fire', at: 60, part: jointKey(20, 20), angle: 70, power: 60 },
    ];
    // (Where to drive was for another place: it is not offered, nor counted.)
    expect(ownOrders(old)).toHaveLength(2);
    expect(ownOrders([old[0]!])).toEqual([]);
    expect(m.takeOrders(old)).toBe(1);
    expect(m.items[0]!.o.t).toBe('fire');
    m.undo();
    expect(m.items.length).toBe(0);
  });

  it('comes back from a draft as it was: same plan, same money', () => {
    const m = fresh();
    m.change({ t: 'beam', ...spot, mat: 'timber' });
    m.change({ t: 'part', at: spot.b, kind: 'cannon', facing: 180 });
    m.add({ t: 'fire', at: 240, part: spot.b, angle: 150, power: 70 });
    m.add({ t: 'brace', at: 30, len: 90 });
    m.setStops([m.stop({ x: 900, y: 500, wait: 60 })]);
    expect(m.takeRoute([{ t: 'drive', at: 130, len: 90, dir: -1 }])).toBe(true);
    const wire = JSON.parse(JSON.stringify(m.plan()));
    const back = new PlanModel(m.state, 0, wire);
    expect(back.plan()).toEqual(m.plan());
    expect(back.rig).toEqual(m.rig);
    expect(back.plan().orders.map(o => o.at)).toEqual([30, 130, 240]);
    expect(back.stops.map(({ x, y, wait }) => ({ x, y, wait }))).toEqual([{ x: 900, y: 500, wait: 60 }]);
    expect(back.moves).toHaveLength(1);
    expect(back.items).toHaveLength(2);
  });

  it('turns a gun and aims it in one step of undo', () => {
    const m = fresh();
    const gun0 = m.rig.parts.find(p => p.kind === 'cannon')!;
    const id = m.add({ t: 'fire', at: 60, part: gun0.at, angle: gun0.facing, power: 50 });
    const n = id.ok ? id.value : 0;
    const far = (gun0.facing + 180) % 360;
    const r = m.set([...m.build, { t: 'part', at: gun0.at, kind: 'cannon', facing: far }], m.items.map(i => (i.id === n ? { id: n, o: { ...i.o, angle: far } as Order } : i)), 'aim');
    expect(r.ok).toBe(true);
    expect(m.rig.parts.find(p => p.at === gun0.at)!.facing).toBe(far);
    expect(m.plan().orders[0]).toMatchObject({ angle: far });
    m.undo();
    expect(m.rig.parts.find(p => p.at === gun0.at)!.facing).toBe(gun0.facing);
  });

  it('starts empty from a draft that makes no sense', () => {
    const junk = { build: [{ t: 'beam', a: 1, b: 99999, mat: 'cheese' }], orders: [] } as never;
    expect(new PlanModel(testMatch(), 0, junk).empty).toBe(true);
  });
});

describe('stops and the way to them', () => {
  const drive: Order = { t: 'drive', at: 12, len: 90, dir: 1 };
  const sent = (): PlanModel => { const m = fresh(); m.setStops([m.stop({ x: 900, y: 500, wait: 0 })]); m.takeRoute([drive]); return m; };

  it('undo covers setting, pulling and clearing; working out the way is no step', () => {
    const m = sent(), id = m.stops[0]!.id;
    for (let x = 910; x < 960; x += 10) m.setStops(m.stops.map(s => ({ ...s, x })), 'stop');
    m.seal();
    m.setStops([]);
    expect(m.plan().stops).toBeUndefined();
    expect(m.moves).toEqual([]);
    m.undo();
    expect(m.stops).toMatchObject([{ id, x: 950 }]);
    m.undo();
    expect(m.stops[0]!.x).toBe(900);
    m.undo();
    expect(m.stops).toEqual([]);
    expect(m.canUndo).toBe(false);
    m.redo();
    expect(m.stops[0]!.x).toBe(900);
  });

  it('never hands in a way that was worked out for another rig', () => {
    const m = sent();
    expect(m.plan().orders).toEqual([drive]);
    m.change({ t: 'beam', ...spot, mat: 'steel' });
    expect(m.wayless).toBe(true);
    expect(m.plan().orders).toEqual([]);
    expect(m.plan().stops).toHaveLength(1);
    m.takeRoute([{ ...drive, len: 120 }]);
    expect(m.plan().orders).toEqual([{ ...drive, len: 120 }]);
    // Turning a gun is no other rig: the way stays until there is a new one.
    m.change({ t: 'part', at: gun(m), kind: 'cannon', facing: 90 });
    expect(m.wayless).toBe(false);
  });

  it('says when the battle would go another way: not for a new flag alone, but for the way to it', () => {
    const m = sent(), a = m.fight, v = m.version;
    m.setStops([...m.stops, m.stop({ x: 1200, y: 500, wait: 0 })]);
    expect([m.fight, m.version]).toEqual([a, v + 1]);
    m.takeRoute([drive]);
    expect([m.fight, m.version]).toEqual([a, v + 1]);
    m.takeRoute([{ ...drive, len: 300 }]);
    expect(m.fight).toBe(a + 1);
    m.add({ t: 'brace', at: 0, len: 60 });
    expect(m.fight).toBe(a + 2);
  });

  it('keeps orders for moving from an older page until they are cleared or the rig is another one', () => {
    const old = { build: [], orders: [drive, { t: 'brace' as const, at: 0, len: 60 }] };
    const m = new PlanModel(testMatch(), 0, old);
    expect(m.items).toHaveLength(1);
    expect(m.moves).toEqual([drive]);
    m.setStops([]);
    expect(m.plan().orders).toHaveLength(1);
    m.undo();
    expect(m.moves).toEqual([drive]);
    m.change({ t: 'beam', ...spot, mat: 'steel' });
    expect(m.moves).toEqual([]);
  });
});

describe('a plan the rules always take', () => {
  it('whatever is done to it, a few thousand times', () => {
    let seed = 7;
    const rnd = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
    const pick = <T>(l: readonly T[]): T => l[rnd(l.length)]!;
    let done = 0, dropped = 0;
    for (let game = 0; game < 12; game++) {
      const s = createMatch({ map: 'terraces', seed: 5 + game, seats: 2, startCredits: 6000 });
      s.round = 8;
      let m = fresh(s);
      for (let step = 0; step < 300; step++) {
        const joints = [...new Set(m.rig.beams.flatMap(b => [b.a, b.b]))], part = m.rig.parts.length ? pick(m.rig.parts) : null, some = m.items.length ? pick(m.items) : null;
        const at = rnd(200) * 6, len = 6 + rnd(60) * 6, angle = rnd(360), power = 1 + rnd(100);
        const order = (): Order => pick<Order>([
          { t: 'brace', at, len }, { t: 'brace', at, len },
          { t: 'fire', at, part: part?.at ?? 0, angle, power }, { t: 'fire', at, part: part?.at ?? 0, angle, power }, { t: 'guard', at, len, part: part?.at ?? 0 }, { t: 'overcharge', at, angle },
        ]);
        const n = m.items.length;
        switch (rnd(17)) {
          case 0: case 1: case 2: { if (!joints.length) break; const r = m.change({ t: 'part', at: pick(joints), kind: pick(PARTS).id, facing: angle }); if (r.ok) dropped += r.dropped; break; }
          case 3: if (part) { const r = m.change({ t: 'unpart', at: part.at }); if (r.ok) dropped += r.dropped; } break;
          case 4: { if (!m.rig.beams.length) break; const b = pick(m.rig.beams), r = m.change({ t: 'cut', a: b.a, b: b.b }); if (r.ok) dropped += r.dropped; break; }
          case 5: { if (!joints.length) break; const a = pick(joints); m.change({ t: 'beam', a, b: a + (rnd(9) - 4) + (rnd(9) - 4) * 256, mat: pick(MATERIALS.filter(q => q.id !== 'cradle')).id as 'timber' }); break; }
          case 6: case 7: case 8: case 9: m.add(order()); break;
          case 10: if (some) m.replace(some.id, { ...some.o, at }); break;
          case 11: if (some) { m.remove(some.id); expect(m.items.length).toBeLessThan(n); expect(m.get(some.id)).toBeNull(); } break;
          case 12: if (rnd(3)) m.undo(); else m.redo(); break;
          case 13: m.setStops(rnd(4) ? [...m.stops, m.stop({ x: 500 + rnd(3000), y: rnd(900), wait: rnd(600) })].slice(-8) : m.stops.slice(1)); break;
          case 14: case 15: m.takeRoute([{ t: 'drive', at, len, dir: 1 }, ...(rnd(2) ? [{ t: 'hop' as const, at, angle, power }] : [])]); break;
          default: m = fresh2(s, m);
        }
        const r = checkPlan(s, 0, m.plan());
        if (!r.ok) throw new Error(`game ${game}, step ${step}: ${r.message}`);
        expect(r.value.orders.length).toBe(m.items.length + m.moves.length);
        expect(r.value.stops?.length ?? 0).toBe(m.stops.length);
        done++;
      }
    }
    expect(done).toBe(3600);
    expect(dropped).toBeGreaterThan(50);
  });
  /** The page is opened again: nothing may be lost. */
  const fresh2 = (s: MatchState, m: PlanModel): PlanModel => {
    const next = new PlanModel(s, 0, m.plan());
    expect(next.items.length).toBe(m.items.length);
    expect(next.build.length).toBe(m.build.length);
    expect(next.stops.length).toBe(m.stops.length);
    expect(next.moves.length).toBe(m.moves.length);
    return next;
  };
});

describe('the plan of a mission from one try to the next', () => {
  const state = createMission('s1m01');
  const wheel = (x: number): BuildOp => ({ t: 'part', at: jointKey(x, 2), kind: 'wheel', facing: 0 });
  it('undo works on what was built before the last try', () => {
    const first = new PlanModel(state, 0);
    first.change(wheel(2), wheel(-2));
    const next = new PlanModel({ ...state, round: 2 }, 0, { build: [...first.build], orders: [] });
    next.remember(first);
    expect(next.rig.parts).toHaveLength(2);
    // (Both wheels were one step of the hand.)
    next.undo();
    expect([next.rig.parts.length, next.canUndo]).toEqual([0, false]);
    next.redo();
    expect(next.rig.parts).toHaveLength(2);
  });
  it('after a reload step by step, and of a mission that has changed only what cannot be built any more is left out', () => {
    const build = [wheel(2), wheel(-2)], m = new PlanModel(state, 0, { build, orders: [] });
    m.remember(null);
    m.undo();
    expect([m.rig.parts.length, m.canUndo, m.canRedo]).toEqual([1, true, true]);
    expect(stillBuilds(state, 0, [wheel(2), { t: 'part', at: jointKey(-2, 2), kind: 'howitzer', facing: 0 }, wheel(-2)])).toEqual({ build: [wheel(2), wheel(-2)], lost: 1 });
    expect(stillBuilds(state, 0, build)).toEqual({ build, lost: 0 });
  });
  it('one can go on building however often one has changed one\'s mind, and undo still goes back', () => {
    const m = new PlanModel(state, 0), money = m.rig.credits;
    for (let i = 0; i < 400; i++) {
      expect(m.change(wheel(2)).ok, `time ${i}`).toBe(true);
      expect(m.change({ t: 'unpart', at: jointKey(2, 2) }).ok, `time ${i}`).toBe(true);
    }
    expect([m.build.length < 400, m.rig.credits, m.rig.parts.length]).toEqual([true, money, 0]);
    expect(m.undo() && m.rig.parts.length === 1).toBe(true);
    // The next try begins with fewer steps, and undo goes on from there.
    const short = shorten(state, 0, m.build), next = new PlanModel({ ...state, round: 2 }, 0, { build: [...short], orders: [] });
    expect(short).toEqual([wheel(2)]);
    next.remember(m);
    const left = [1, 2].map(() => { next.undo(); return next.rig.parts.length; });
    expect(left).toEqual([0, 1]);
  });
});
