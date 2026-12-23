import { describe, expect, it } from 'vitest';
import { jointKey } from '../../../sim/index';
import type { MatchState, Order } from '../../../sim/index';
import { PlanModel } from '../planModel';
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
    m.add({ t: 'drive', at: 0, len: 120, dir: 1 });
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
    expect(m.takeOrders(old)).toBe(2);
    m.undo();
    expect(m.items.length).toBe(0);
  });

  it('comes back from a draft as it was: same plan, same money', () => {
    const m = fresh();
    m.change({ t: 'beam', ...spot, mat: 'timber' });
    m.change({ t: 'part', at: spot.b, kind: 'cannon', facing: 180 });
    m.add({ t: 'fire', at: 240, part: spot.b, angle: 150, power: 70 });
    m.add({ t: 'drive', at: 30, len: 90, dir: -1 });
    const wire = JSON.parse(JSON.stringify(m.plan()));
    const back = new PlanModel(m.state, 0, wire);
    expect(back.plan()).toEqual(m.plan());
    expect(back.rig).toEqual(m.rig);
    expect(back.plan().orders.map(o => o.at)).toEqual([30, 240]);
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
