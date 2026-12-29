// A try that has no future lights up "Again": without a gun where one is needed, or lying, or held fast.
import { describe, expect, it } from 'vitest';
import { MISSIONS, addMission, createMission, startCombat, stepCombat } from '../../../sim/index';
import type { Combat, MissionDef } from '../../../sim/index';
import { F_DEBRIS, jointOf } from '../../../sim/physics';
import { hasTwin, isSecond, metalsOf } from '../../../render/metals';
import { targets } from '../../game/pilot';
import { Stranded, gunless } from '../stranded';

let n = 0;
const make = (o: Partial<MissionDef>): Combat => {
  const def = addMission({ ...MISSIONS.find(m => m.id === 's1m01')!, id: `s1m8${n++}`, rig: 'starter', foes: [{ name: 'Post', rig: { beams: [], parts: [] }, x: 1700, y: 400, mind: { t: 'idle' }, hits: 5 }], ...o });
  return startCombat(createMission(def.id), [null, null]);
};
const run = (c: Combat, s: Stranded, ticks: number, trying: boolean): boolean => { let on = false; for (let i = 0; i < ticks; i++) { stepCombat(c); on = s.look(c, trying); } return on; };
const gun = (c: Combat): number => jointOf(c.world, c.rigOf[0]!, c.rigs[0]!.parts.find(p => p.kind === 'cannon')!.at);

it('there is something to shoot where foes or lamps are, but friends are none', () => {
  const at = { x: 1700, y: 400 }, friend = { name: 'Pal', rig: { beams: [], parts: [] }, ...at, mind: { t: 'idle' }, hits: 5, friend: true } as const;
  expect([make({}), make({ foes: [] }), make({ foes: [], things: [{ t: 'lamp', id: 'l', ...at }] }), make({ foes: [friend], things: [] })].map(targets)).toEqual([true, false, true, false]);
});

describe('a try without a future', () => {
  it('the last gun is gone where something has to be destroyed, and only there', () => {
    for (const [goal, lost] of [[{ t: 'destroy' }, true], [{ t: 'survive', secs: 30 }, false]] as const) {
      const c = make({ goal }), s = new Stranded();
      expect([run(c, s, 20, false), gunless(c)]).toEqual([false, false]);
      const j = gun(c);
      c.world.jFlags[j] = c.world.jFlags[j]! | F_DEBRIS;
      // (The Core still has its one beam.)
      expect([s.look(c, false), gunless(c)]).toEqual([false, false]);
      c.runs[0]!.surged = true;
      expect([s.look(c, false), gunless(c)]).toEqual([lost, true]);
    }
  });
  it('a rig that never had a gun is not told so', () => {
    const c = make({ goal: { t: 'destroy' }, rig: 'bare' });
    expect([run(c, new Stranded(), 30, false), gunless(c)]).toEqual([false, false]);
  });
  it('standing still is a choice; standing still in vain is not', () => {
    expect(run(make({}), new Stranded(), 420, false)).toBe(false);
    // (Nothing drives it here: as if it were held.)
    expect(run(make({}), new Stranded(), 420, true)).toBe(true);
    expect(run(make({ goal: { t: 'survive', secs: 30 } }), new Stranded(), 420, true)).toBe(false);
  });
});

it('the things of a second challenge of the same kind are of another metal', () => {
  const thing = (id: string, t: 'cog' | 'lamp' = 'cog'): MissionDef['things'][number] => ({ t, id, x: 0, y: 0 });
  const def = { ...MISSIONS[0]!, things: [thing('a'), thing('l', 'lamp'), thing('b'), thing('c'), thing('x')], cogs: [{ t: 'fetch', ids: ['a', 'b'] }, { t: 'shoot', ids: ['l'] }, { t: 'fetch', ids: ['c', 'a'] }] } as MissionDef;
  expect([...metalsOf(def)]).toEqual([0, 0, 0, 1, 0]);
  expect([0, 1, 2].map(i => [hasTwin(def, i), isSecond(def, i)])).toEqual([[true, false], [false, false], [true, true]]);
});
