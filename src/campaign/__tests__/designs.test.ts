import { describe, expect, it } from 'vitest';
import { Draft, splitPoints, startingRig } from '../../sim/build';
import { ANCHOR, DIRT, MATERIALS, PARTS } from '../../sim/constants';
import { makeRng, rngFloat, rngRange } from '../../sim/fixed';
import type { Rng } from '../../sim/fixed';
import { jointKey as k, jointX, jointY } from '../../sim/types';
import type { BuildOp, MaterialId, PartId, Rig } from '../../sim/types';
import { createMission } from '../../sim/mission';
import { addMission } from '../../sim/missions/index';
import type { MissionDef } from '../../sim/missions/types';
import { piece, slab } from '../../sim/pieces';
import type { Design, DesignLimits, DesignPart } from '../designs';
import { DESIGNS_MAX, addDesign, cleanDesignName, designOf, designOps, mergeDesigns, readDesign, readDesigns, sameRig, withoutDesign } from '../designs';
import { bareRig, beam, built, split, stateWith } from './helpers';

const SHOP: DesignLimits = { mats: ['timber', 'steel'], parts: ['wheel', 'cannon'] };
const start = (credits: number): Rig => ({ ...startingRig(0, 0), credits });
const wheel = (x: number, y: number): BuildOp => ({ t: 'part', at: k(x, y), kind: 'wheel', facing: 0 });
const LEGS = [beam(-2, 2, -4, 5), beam(2, 2, 4, 5), beam(-2, 0, -4, 5), beam(2, 0, 4, 5), wheel(-4, 5), wheel(4, 5)];

/** Loads a design and checks that it really stands there afterwards. */
function load(rig: Rig, design: Design, limits?: DesignLimits): { ops: BuildOp[]; cost: number; rig: Rig } {
  const got = designOps(stateWith(rig), 0, design, limits);
  if (!got.ok) throw new Error(`${got.code}: ${got.message}`);
  const after = built(stateWith(rig), got.ops);
  expect(rig.credits - after.credits).toBe(got.cost);
  return { ops: got.ops, cost: got.cost, rig: after };
}

describe('a design', () => {
  it('has the rig without wear, and a clean name', () => {
    const rig = start(0);
    rig.beams[0]!.wear = 0.5;
    const d = designOf({ ...rig, gear: 'gyro', engine: 2 }, '  My \n  rig ');
    expect(d).toMatchObject({ name: 'My rig', engine: 2 });
    expect(JSON.stringify(d)).not.toMatch(/wear|gear|tread|credits/);
    expect(designOf(rig, '\u0000 ').name).toBe('Rig');
    expect(cleanDesignName('a'.repeat(50))).toHaveLength(20);
    expect(readDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it('is built from nothing for what it cost', () => {
    const rig = built(stateWith(bareRig(1000)), [...LEGS, { t: 'tune', what: 'engine' }, { t: 'gear', to: 'jets' }]);
    const got = load(bareRig(1000), designOf(rig, 'Car'));
    expect(sameRig(designOf(got.rig, 'x'), designOf(rig, 'y'))).toBe(true);
    expect(got.cost).toBe(1000 - rig.credits);
  });
  it('is built in an order that is allowed, whatever the order it was saved in', () => {
    const rig = built(stateWith(bareRig(1000)), [beam(0, -2, 0, -6), beam(0, -6, 0, -10), beam(0, -10, 0, -14), beam(0, -14, 3, -16)]);
    const d = designOf(rig, 'Mast');
    d.beams.reverse();
    expect(sameRig(designOf(load(bareRig(1000), d).rig, 'x'), d)).toBe(true);
  });
  it('costs nothing where it stands already, and only what is new otherwise', () => {
    expect(load(start(0), designOf(start(0), 'Same'))).toMatchObject({ ops: [], cost: 0 });
    const more = built(stateWith(start(500)), [beam(0, -5, 0, -9), { t: 'part', at: k(0, -9), kind: 'cannon', facing: 90 }]);
    const got = load(start(500), designOf(more, 'More'));
    expect(got.ops).toHaveLength(2);
    expect(got.cost).toBe(500 - more.credits);
  });
  it('keeps what stands there although it hangs on something that has to go', () => {
    // A wheel at the end of a strut; the design holds the same wheel and its axle by another strut.
    const first = built(stateWith(bareRig(500)), [beam(2, 2, 6, 6), beam(6, 6, 9, 6), wheel(9, 6)]);
    const d = designOf(built(stateWith(bareRig(500)), [beam(2, 0, 9, 6), beam(6, 6, 9, 6), wheel(9, 6)]), 'Other strut');
    const got = load({ ...first, credits: 500 }, d);
    expect(sameRig(designOf(got.rig, 'x'), d)).toBe(true);
    expect(got.ops).toEqual([beam(2, 0, 9, 6), { t: 'cut', a: k(2, 2), b: k(6, 6) }]);
  });
  it('leaves nothing of the first rig that is not in it', () => {
    const d = designOf(built(stateWith(bareRig(500)), LEGS), 'Legs');
    expect(sameRig(designOf(load(start(1000), d).rig, 'x'), d)).toBe(true);
  });
});

describe('a design with joints in the middle of beams', () => {
  const ops = [beam(2, -2, 10, -5, 'timber'), split(2, -2, 10, -5, 5, -3), split(5, -3, 10, -5, 7, -4), beam(5, -3, 5, -8), beam(2, -2, 5, -3, 'steel')];
  it('is built whole and split, for the same price, and can be split further', () => {
    const rig = built(stateWith(bareRig(800)), ops);
    expect(rig.beams.filter(b => b.line)).toHaveLength(3);
    const got = load(bareRig(800), designOf(rig, 'Bent'));
    expect(got.rig.credits).toBe(rig.credits);
    const lines = (r: Rig): string[] => r.beams.map(b => JSON.stringify([b.a, b.b, b.mat, b.line])).sort();
    expect(lines(got.rig)).toEqual(lines(rig));
  });
  it('splits what stands there', () => {
    const first = built(stateWith(bareRig(800)), [beam(2, -2, 10, -5, 'timber')]);
    const d = designOf(built(stateWith(first), [split(2, -2, 10, -5, 5, -3), beam(5, -3, 5, -8)]), 'x');
    const got = load(first, d);
    expect(got.ops).toEqual([expect.objectContaining({ t: 'split', at: k(5, -3) }), beam(5, -8, 5, -3)]);
  });
  it('works when only one half is left', () => {
    const rig = built(stateWith(bareRig(800)), [beam(2, -2, 10, -5), split(2, -2, 10, -5, 5, -3), { t: 'cut', a: k(5, -3), b: k(10, -5) }, beam(5, -3, 5, -8)]);
    const d = designOf(rig, 'Half');
    expect(sameRig(designOf(load(bareRig(800), d).rig, 'x'), d)).toBe(true);
  });
});

it('in a mission a design may put given parts elsewhere: they are free, and do not have to be for sale', () => {
  const def: MissionDef = {
    id: 's1m83', title: 'x', hint: '', map: { w: 1600, h: 800, pieces: [piece(DIRT, [0, 600, 1600, 600], [0, 800, 1600, 800], 0, 90), slab(ANCHOR, 0, 1600, 780, 20)] }, seed: 5, wind: 0, light: 1, start: { x: 300, y: 500 },
    rig: { beams: [[0, -2, 0, -6, 'steel']], parts: [[0, -6, 'cannon', 90]] }, money: 300, mats: ['steel'], parts: ['wheel'], secs: 10, foes: [], things: [],
    goal: { t: 'reach', zone: { x: 560, y: 400, w: 300, h: 200 } }, cogs: [{ t: 'money', most: 100 }, { t: 'time', secs: 9 }, { t: 'time', secs: 1 }],
  };
  addMission(def);
  const s = createMission(def.id), gun = (x: number): DesignPart => ({ at: k(x, -2), kind: 'cannon', facing: 90 });
  const one = designOps(s, 0, { name: 'x', beams: [], parts: [gun(2)] }, def);
  expect(one).toMatchObject({ ok: true, cost: 0 });
  expect(one.ok && built(s, one.ops).parts.map(p => [p.at, p.kind])).toEqual([[k(2, -2), 'cannon']]);
  expect(designOps(s, 0, { name: 'x', beams: [], parts: [gun(2), gun(-2)] }, def)).toMatchObject({ ok: false, code: 'SHOP', lacks: ['cannon'] });
});

describe('a design that cannot be loaded', () => {
  const d = designOf(built(stateWith(bareRig(1000)), LEGS), 'Legs');
  const cost = load(bareRig(1000), d).cost;
  it('is too dear, and says by how much', () => {
    expect(load(bareRig(cost), d).cost).toBe(cost);
    expect(designOps(stateWith(bareRig(cost - 1)), 0, d)).toMatchObject({ ok: false, code: 'MONEY', missing: 1 });
    expect(designOps(stateWith(bareRig(cost - 70)), 0, d)).toMatchObject({ code: 'MONEY', missing: 70, message: 'Too dear: 70 credits are missing.' });
  });
  it('needs what the shop does not have', () => {
    expect(designOps(stateWith(bareRig(1000)), 0, d, SHOP).ok).toBe(true);
    const fancy = designOf(built(stateWith(bareRig(2000)), [...LEGS, beam(-4, 5, 4, 5, 'cable'), { t: 'part', at: k(2, 2), kind: 'thruster', facing: 90 }, { t: 'gear', to: 'legs' }, { t: 'tune', what: 'tread' }]), 'Fancy');
    expect(designOps(stateWith(bareRig(2000)), 0, fancy, SHOP)).toEqual({ ok: false, code: 'SHOP', lacks: ['cable', 'thruster', 'legs', 'tread'], message: 'Not in this shop: cable, thruster, push-off legs, tread tuning.' });
    // Where there are devices the gyro is one of them, for nothing; where there are none, what the rig has stays.
    const legged: Rig = { ...bareRig(1000), gear: 'legs' };
    expect(load(legged, d, { ...SHOP, gears: ['jets'] }).rig.gear).toBeUndefined();
    expect(load(legged, d, SHOP).rig.gear).toBe('legs');
    // What the mission gives does not have to be for sale.
    const given = { ...built(stateWith(bareRig(500)), [beam(-2, 2, 2, 5, 'cable')]), credits: 500 };
    expect(designOps(stateWith(given), 0, designOf(given, 'Given'), SHOP)).toEqual({ ok: true, ops: [], cost: 0 });
  });
  it('has no place for a part that has to stay', () => {
    const first = { ...built(stateWith(bareRig(1000)), [beam(0, -2, 0, -6)]), credits: 1000 };
    first.parts = [{ at: k(0, -6), kind: 'tank', facing: 90, wear: 0 }];
    const keep: DesignLimits = { ...SHOP, keep: true };
    expect(designOps(stateWith(first), 0, d, keep)).toMatchObject({ ok: false, code: 'KEEP', message: 'The fuel tank has to stay, and this design has no place for it.' });
    // Where the design has that joint free, the part stays on it.
    const roomy = designOf(built(stateWith(bareRig(1000)), [...LEGS, beam(0, -2, 0, -6)]), 'Roomy');
    expect(load(first, roomy, keep).rig.parts.map(p => p.kind)).toEqual(['tank', 'wheel', 'wheel']);
    expect(load(first, roomy, SHOP).rig.parts.map(p => p.kind)).toEqual(['wheel', 'wheel']);
  });
  it('hangs in the air, or belongs to a rig that is out', () => {
    expect(designOps(stateWith(bareRig(900)), 0, { name: 'x', beams: [{ a: k(8, -8), b: k(9, -8), mat: 'steel' }], parts: [] })).toMatchObject({ ok: false, code: 'FORM' });
    expect(designOps(stateWith(bareRig(900)), 0, { name: 'x', beams: [], parts: [{ at: k(9, 9), kind: 'wheel', facing: 0 }] })).toMatchObject({ ok: false, code: 'FORM' });
    expect(designOps(stateWith({ ...bareRig(900), alive: false }), 0, d)).toMatchObject({ ok: false, code: 'OUT' });
    expect(designOps(stateWith(bareRig(900)), 3, d)).toMatchObject({ ok: false, code: 'NO_RIG' });
  });
});

const MATS = MATERIALS.map(m => m.id).filter((id): id is MaterialId => id !== 'cradle');
/** A rig made by many random changes, with joints in beams, halves cut off, and materials changed. */
function randomRig(rng: Rng, from: Rig): Rig {
  const pick = <T>(l: readonly T[]): T => l[rngRange(rng, 0, l.length - 1)]!;
  const draft = new Draft({ ...from, credits: 1e6 }, 1);
  for (let i = 0; i < 90; i++) {
    const { beams } = draft.rig;
    const at = beams.length > 0 && rngFloat(rng) < 0.85 ? pick([pick(beams).a, pick(beams).b]) : k(pick([-2, 0, 2]), pick([-2, 2]));
    const some = beams.length > 0 ? pick(beams) : null;
    const roll = rngFloat(rng);
    if (roll < 0.5) draft.try({ t: 'beam', a: at, b: k(jointX(at) + rngRange(rng, -9, 9), jointY(at) + rngRange(rng, -7, 5)), mat: pick(MATS) });
    else if (roll < 0.75 && some) { const l = splitPoints(some.a, some.b, some.line); if (l.length > 0) draft.try({ t: 'split', a: some.a, b: some.b, at: pick(l) }); }
    else if (roll < 0.82 && some) draft.try({ t: 'cut', a: some.a, b: some.b });
    else if (roll < 0.88 && some) draft.try({ t: 'beam', a: some.a, b: some.b, mat: pick(MATS) });
    else draft.try({ t: 'part', at, kind: pick(PARTS.filter(p => p.from === 1)).id as PartId, facing: rngRange(rng, 0, 359) });
  }
  return draft.rig;
}

it('any rig that can be built can be saved and loaded, onto any other', () => {
  const rng = makeRng(20261228);
  let halves = 0;
  let asBefore = 0;
  for (let i = 0; i < 150; i++) {
    const d = designOf(randomRig(rng, i % 3 === 0 ? start(0) : bareRig(0)), `Rig ${i}`);
    halves += d.beams.filter(b => b.line).length;
    expect(readDesign(JSON.parse(JSON.stringify(d)))).toEqual(d);
    for (const first of [bareRig(1e6), start(1e6), { ...randomRig(rng, bareRig(0)), credits: 1e6 }]) {
      const got = designOps(stateWith(first), 0, d);
      if (!got.ok) throw new Error(`rig ${i}: ${got.code}: ${got.message}`);
      const after = designOf(built(stateWith(first), got.ops), 'x');
      expect(sameRig(after, d), `rig ${i}`).toBe(true);
      if (JSON.stringify(after.beams.map(b => [b.a, b.b, b.line]).sort()) === JSON.stringify(d.beams.map(b => [b.a, b.b, b.line]).sort())) asBefore++;
    }
  }
  expect(halves).toBeGreaterThan(500);
  expect(asBefore).toBeGreaterThan(300);
});

describe('the list of designs', () => {
  const d = (name: string, x = 4): Design => designOf(built(stateWith(bareRig(500)), [beam(2, 2, x, 6)]), name);
  it('replaces one of the same name, and has room for 24', () => {
    let list: Design[] = [];
    for (let i = 0; i < DESIGNS_MAX; i++) { const got = addDesign(list, d(`D${i}`)); if (got.ok) list = got.designs; }
    expect(list).toHaveLength(24);
    expect(addDesign(list, d('One more'))).toMatchObject({ ok: false, code: 'FULL' });
    const got = addDesign(list, d('d3', 7));
    expect(got).toMatchObject({ ok: true, replaced: true });
    expect(got.ok && got.designs[3]).toEqual(d('d3', 7));
    expect(withoutDesign(list, 'D3')).toHaveLength(23);
  });
  it('gives a loaded one a number when its name is taken by another rig, and only once', () => {
    const own = [d('Tower', 4)];
    const one = mergeDesigns(own, [d('tower', 7), d('Crab', 5)]);
    expect(one.designs.map(x => x.name)).toEqual(['Tower', 'tower 2', 'Crab']);
    expect(one).toMatchObject({ added: 2, left: 0 });
    expect(mergeDesigns(one.designs, [d('tower', 7), d('Crab', 5), d('Tower', 4)])).toMatchObject({ added: 0, left: 0 });
    const long = 'A'.repeat(20);
    expect(mergeDesigns([d(long, 4)], [d(long, 7)]).designs[1]!.name).toBe(`${'A'.repeat(18)} 2`);
  });
  it('says how many found no room, and loses none of its own', () => {
    const own = Array.from({ length: 23 }, (_, i) => d(`D${i}`));
    const got = mergeDesigns(own, [d('X'), d('Y'), d('Z')]);
    expect(got).toMatchObject({ added: 1, left: 2 });
    expect(got.designs.slice(0, 23)).toEqual(own);
  });
  it('from outside is checked field by field', () => {
    const good = JSON.parse(JSON.stringify(d('Good'))) as Record<string, unknown>;
    const b = (good.beams as Record<string, unknown>[])[0]!;
    const bad: unknown[] = [
      null, [], 5, {}, { ...good, name: ' ' }, { ...good, name: 5 }, { ...good, beams: {} }, { ...good, parts: null }, { ...good, beams: [b, b] },
      { ...good, beams: [{ ...b, mat: 'cradle' }] }, { ...good, beams: [{ ...b, a: b.b, b: b.a }] }, { ...good, beams: [{ ...b, a: 1.5 }] }, { ...good, beams: [{ ...b, a: 0 }] },
      { ...good, beams: [{ ...b, line: [1] }] }, { ...good, beams: [{ ...b, line: 'x' }] }, { ...good, beams: Array(201).fill(b) },
      { ...good, parts: [{ at: b.a, kind: '__proto__', facing: 0 }] }, { ...good, parts: [{ at: b.a, kind: 'wheel', facing: null }] }, { ...good, gear: 'wings' },
    ];
    for (const x of bad) expect(readDesign(x), JSON.stringify(x)?.slice(0, 80)).toBeNull();
    expect(readDesign({ ...good, engine: 99, tread: 'x', extra: 1 })).toEqual(d('Good'));
    expect(readDesigns([good, ...bad, good]).designs).toEqual([d('Good')]);
    expect(readDesigns({ length: 5 })).toEqual({ designs: [], dropped: 0, unread: [] });
  });
});
