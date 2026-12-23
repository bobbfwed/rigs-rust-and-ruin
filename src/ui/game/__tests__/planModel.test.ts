import { describe, expect, it } from 'vitest';
import { MATERIALS, PARTS, checkPlan, createMatch, fuelLeft, jointKey } from '../../../sim/index';
import type { BuildOp, MatchState, Order } from '../../../sim/index';
import { fuelLost } from '../timelineMath';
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

describe('a plan the rules always take', () => {
  const rich = (): MatchState => { const s = createMatch({ map: 'terraces', seed: 5, seats: 2, startCredits: 5000 }); return s; };
  const jet = (x: number): BuildOp => ({ t: 'part', at: jointKey(x, -2), kind: 'thruster', facing: 90 });

  it('gives up the latest hops when a thruster is sold, says which, and can still be changed', () => {
    const s = rich(), m = fresh(s);
    expect(m.change(jet(-2), jet(2)).ok).toBe(true);
    for (let i = 0; i < 4; i++) expect(m.add({ t: 'hop', at: i * 200, angle: 90, power: 65 }).ok).toBe(true);
    const r = m.change({ t: 'unpart', at: jointKey(-2, -2) }, { t: 'unpart', at: jointKey(2, -2) });
    expect(r).toMatchObject({ ok: true });
    expect(r.ok && r.fuel.map(o => o.at)).toEqual([600, 400]);
    expect(fuelLost(r.ok ? r.fuel : [])).toBe('Too little jump fuel now: the hop at 6.7 s and the hop at 10.0 s are gone');
    expect(m.items.map(i => i.o.at)).toEqual([0, 200]);
    expect(checkPlan(s, 0, m.plan()).ok).toBe(true);
    m.remove(m.items[0]!.id);
    expect(m.items.length).toBe(1);
    // One step back brings all of it back, and a page opened again has the same plan.
    m.undo(); m.undo();
    expect(m.items.length).toBe(4);
    expect(new PlanModel(s, 0, m.plan()).items.length).toBe(4);
  });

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
          { t: 'drive', at, len, dir: rnd(2) ? 1 : -1 }, { t: 'brace', at, len }, { t: 'hop', at, angle, power }, { t: 'hop', at, angle, power }, { t: 'tilt', at, len, to: rnd(181) - 90 },
          { t: 'fire', at, part: part?.at ?? 0, angle, power }, { t: 'fire', at, part: part?.at ?? 0, angle, power }, { t: 'guard', at, len, part: part?.at ?? 0 }, { t: 'overcharge', at, angle },
        ]);
        const n = m.items.length;
        switch (rnd(14)) {
          case 0: case 1: case 2: { if (!joints.length) break; const r = m.change({ t: 'part', at: pick(joints), kind: pick(PARTS).id, facing: angle }); if (r.ok) dropped += r.dropped; break; }
          case 3: if (part) { const r = m.change({ t: 'unpart', at: part.at }); if (r.ok) dropped += r.dropped; } break;
          case 4: { if (!m.rig.beams.length) break; const b = pick(m.rig.beams), r = m.change({ t: 'cut', a: b.a, b: b.b }); if (r.ok) dropped += r.dropped; break; }
          case 5: { if (!joints.length) break; const a = pick(joints); m.change({ t: 'beam', a, b: a + (rnd(9) - 4) + (rnd(9) - 4) * 256, mat: pick(MATERIALS.filter(q => q.id !== 'cradle')).id as 'timber' }); break; }
          case 6: case 7: case 8: case 9: m.add(order()); break;
          case 10: if (some) m.replace(some.id, { ...some.o, at }); break;
          case 11: if (some) { m.remove(some.id); expect(m.items.length).toBeLessThan(n); expect(m.get(some.id)).toBeNull(); } break;
          case 12: if (rnd(3)) m.undo(); else m.redo(); break;
          default: m = fresh2(s, m);
        }
        const r = checkPlan(s, 0, m.plan());
        if (!r.ok) throw new Error(`game ${game}, step ${step}: ${r.message}`);
        expect(r.value.orders.length).toBe(m.items.length);
        expect(fuelLeft(m.rig, r.value.orders)).toBeGreaterThanOrEqual(0);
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
    return next;
  };
});
