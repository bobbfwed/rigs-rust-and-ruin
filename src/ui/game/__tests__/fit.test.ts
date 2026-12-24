// Fitting the whole rig: another device to get level with, the steps of engine and tread, and what is said about them.
import { describe, expect, it } from 'vitest';
import { GEARS, createMatch, gearOf, tuned } from '../../../sim/index';
import { GEAR_TEXT } from '../fitPanel';
import { PlanModel } from '../planModel';

const model = (credits = 2000): PlanModel => { const s = createMatch({ map: 'terraces', seed: 5, seats: 2 }); s.rigs[0]!.credits = credits; return new PlanModel(s, 0); };

describe('another device', () => {
  it('is one step of undo, and leaves shots and Brace alone', () => {
    const m = model();
    expect(m.add({ t: 'brace', at: 0, len: 120 }).ok).toBe(true);
    expect(m.change({ t: 'gear', to: 'legs' }).ok).toBe(true);
    expect([gearOf(m.rig).id, m.items.map(i => i.o.t)]).toEqual(['legs', ['brace']]);
    m.undo();
    expect([gearOf(m.rig).id, m.items.length]).toEqual(['gyro', 1]);
    m.redo();
    expect(gearOf(m.rig).id).toBe('legs');
  });
  it('costs money, and says so if there is too little', () => {
    const m = model(50), r = m.change({ t: 'gear', to: 'jets' });
    expect([r.ok, gearOf(m.rig).id, m.canUndo]).toEqual([false, 'gyro', false]);
    expect(r.ok ? '' : r.message).toMatch(/\d/);
  });
  it('is described in the numbers of the rules', () => {
    const jets = GEARS.find(g => g.id === 'jets')!, legs = GEARS.find(g => g.id === 'legs')!;
    expect(GEAR_TEXT.jets.bad).toContain(`${jets.fuel} fuel a second`);
    expect(GEAR_TEXT.legs.bad).toContain(`${legs.reload / 60} s`);
    expect(GEAR_TEXT.legs.bad).toContain('steep slope');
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
