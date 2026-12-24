// Fitting the whole rig: another device to get level with, and what becomes of the orders of the old one.
import { describe, expect, it } from 'vitest';
import { createMatch, gearOf, tuned } from '../../../sim/index';
import type { Order } from '../../../sim/index';
import { GEAR_TEXT, fitGear } from '../fitPanel';
import { PlanModel } from '../planModel';
import { blocksOf, laneOf, lanesOf } from '../timelineMath';

const model = (credits = 2000): PlanModel => { const s = createMatch({ map: 'terraces', seed: 5, seats: 2 }); s.rigs[0]!.credits = credits; return new PlanModel(s, 0); };
const give = (m: PlanModel, ...orders: Order[]): void => { for (const o of orders) { const r = m.add(o); if (!r.ok) throw new Error(r.message); } };

describe('another device', () => {
  it('takes the orders that only the old one could do with it, in one step of undo', () => {
    const m = model();
    give(m, { t: 'drive', at: 0, len: 120, dir: 1 }, { t: 'tilt', at: 0, len: 120, to: 0 });
    const r = fitGear(m, 'legs');
    expect([r.ok, r.text]).toEqual([true, 'Push-off legs fitted. An order of the old device went with it']);
    expect([gearOf(m.rig).id, m.items.map(i => i.o.t)]).toEqual(['legs', ['drive']]);
    // The plan goes on working: nothing is left in it that the rules would leave out.
    give(m, { t: 'level', at: 300 });
    m.undo(); m.undo();
    expect([gearOf(m.rig).id, m.items.map(i => i.o.t)]).toEqual(['gyro', ['drive', 'tilt']]);
    m.redo();
    expect(gearOf(m.rig).id).toBe('legs');
  });
  it('keeps the marks for getting level if the new one can do them in time, else they go', () => {
    const m = model();
    expect(fitGear(m, 'jets').ok).toBe(true);
    give(m, { t: 'level', at: 0 }, { t: 'level', at: 150 });
    expect(fitGear(m, 'legs')).toMatchObject({ ok: true });
    expect(m.items).toHaveLength(0);
    give(m, { t: 'level', at: 0 }, { t: 'level', at: 600 });
    expect(fitGear(m, 'jets')).toEqual({ ok: true, text: '' });
    expect(m.items).toHaveLength(2);
  });
  it('costs money, and says so if there is too little', () => {
    const m = model(50), r = fitGear(m, 'jets');
    expect([r.ok, gearOf(m.rig).id, m.canUndo]).toEqual([false, 'gyro', false]);
    expect(r.text).toMatch(/\d/);
  });
});

it('engine and tread go up a step at a time, and undo takes each back', () => {
  const m = model();
  expect(m.change({ t: 'tune', what: 'engine' }, { t: 'tune', what: 'tread' }).ok).toBe(true);
  expect(m.change({ t: 'tune', what: 'engine' }).ok).toBe(true);
  expect([tuned(m.rig, 'engine'), tuned(m.rig, 'tread')]).toEqual([2, 1]);
  m.undo();
  expect([tuned(m.rig, 'engine'), tuned(m.rig, 'tread')]).toEqual([1, 1]);
});

it('the line of the timeline is named after what the device can do', () => {
  const m = model(), name = (): string => lanesOf(m.rig).find(l => l.id === 'lean')!.name;
  expect(name()).toBe('Balance');
  fitGear(m, 'legs');
  expect(name()).toBe('Level');
  const o: Order = { t: 'level', at: 60 };
  give(m, o);
  expect([laneOf(o), blocksOf(m.items, 'tilt', m.rig)]).toEqual(['lean', [{ from: 60, to: 360 }]]);
  expect(GEAR_TEXT.legs.bad).toContain('5 s');
});
