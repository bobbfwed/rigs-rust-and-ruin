// Building for a mission: its shop, its money, what was given, and the finder of mistakes in the data.
import { describe, expect, it } from 'vitest';
import { BEAMS_MAX, Draft, MISSIONS, applyBuild, beamLimit, buildRules, canBeam, checkPlan, createMatch, createMission, forSale, inStock, jointKey as k, mendOps, missionFaults, partPrice, rigOfSpec } from '../index';
import type { BuildOp, MissionDef, RigSpec } from '../index';
import { makeRng, rngRange } from '../fixed';
import { CART, FLOOR, POST, draft } from './missionHelpers';

const beam = (ax: number, ay: number, bx: number, by: number, mat: 'timber' | 'steel' | 'plate' = 'timber'): BuildOp => ({ t: 'beam', a: k(ax, ay), b: k(bx, by), mat });
const part = (x: number, y: number, kind: 'wheel' | 'howitzer' | 'cannon' | 'mortar'): BuildOp => ({ t: 'part', at: k(x, y), kind, facing: 90 });
const code = (def: MissionDef, ...ops: BuildOp[]): string => { const r = applyBuild(createMission(def.id), 0, ops); return r.ok ? 'ok' : r.code; };
const left = (def: MissionDef, ...ops: BuildOp[]): number => { const r = applyBuild(createMission(def.id), 0, ops); if (!r.ok) throw new Error(r.message); return r.value.credits; };

describe('a rig in short', () => {
  it('is doubled to the other side, but for what lies on the middle line or is its own mirror image', () => {
    const rig = rigOfSpec({ mirror: true, beams: [[2, 2, 4, 3, 'steel'], [0, -2, 0, -5, 'timber'], [-2, -4, 2, -4, 'timber']], parts: [[4, 3, 'wheel'], [0, -5, 'cannon', 30], [2, 0, 'thruster', 60]], gear: 'jets', engine: 2 }, 3);
    expect(rig.beams.map((b) => [b.a, b.b])).toEqual([[k(2, 2), k(4, 3)], [k(-2, 2), k(-4, 3)], [k(0, -5), k(0, -2)], [k(-2, -4), k(2, -4)]]);
    expect(rig.beams.every((b) => b.a < b.b)).toBe(true);
    expect(rig.parts.map((p) => [p.at, p.kind, p.facing])).toEqual([[k(4, 3), 'wheel', 90], [k(-4, 3), 'wheel', 90], [k(0, -5), 'cannon', 30], [k(2, 0), 'thruster', 60], [k(-2, 0), 'thruster', 120]]);
    expect(rig).toMatchObject({ seat: 3, gear: 'jets', engine: 2, core: 1 });
    expect(JSON.stringify(rig)).not.toContain('-0');
  });
});

describe('the shop of a mission', () => {
  const def = draft({ money: 300, mats: ['timber'], parts: ['wheel', 'howitzer'] });

  it('sells only what the mission has, whatever round a match would ask for, and says so', () => {
    expect(code(def, beam(2, 2, 4, 3))).toBe('ok');
    expect(code(def, beam(2, 2, 4, 3, 'steel'))).toBe('SHOP');
    expect(code(def, part(2, 2, 'wheel'))).toBe('ok');
    expect(code(def, part(2, 2, 'mortar'))).toBe('SHOP');
    expect(code(draft({ money: 500, parts: ['howitzer'] }), part(2, 2, 'howitzer'))).toBe('ok');
    expect(code(def, part(2, 2, 'howitzer'))).toBe('MONEY');
    expect(code(def, { t: 'tune', what: 'engine' })).toBe('SHOP');
    expect(code(def, { t: 'gear', to: 'jets' })).toBe('SHOP');
    const rules = buildRules(createMission(def.id));
    expect(forSale(rules, 'timber')).toBeNull();
    expect(forSale(rules, 'steel')).toMatchObject({ ok: false, code: 'SHOP', message: 'Not for sale in this mission: steel.' });
    expect(forSale(rules, 'jets')).toMatchObject({ message: 'Not for sale in this mission: side jets.' });
  });

  it('has the panels only where the mission has them; the gyro comes with every one', () => {
    const more = draft({ gears: ['jets'], tunes: true, rig: { ...CART, gear: 'legs' } });
    expect(code(more, { t: 'gear', to: 'jets' }, { t: 'gear', to: 'gyro' })).toBe('ok');
    expect(code(more, { t: 'gear', to: 'gyro' }, { t: 'gear', to: 'legs' })).toBe('SHOP');
    expect(code(more, { t: 'tune', what: 'tread' })).toBe('ok');
    // Giving back what was given brings nothing.
    expect(left(more, { t: 'gear', to: 'gyro' })).toBe(1000);
  });

  it('allows as many beams as the last rounds of a match, and the functions of the build screen take its rules', () => {
    const s = createMission(def.id);
    const rules = buildRules(s);
    expect(beamLimit(rules)).toBe(BEAMS_MAX);
    expect(canBeam(s.rigs[0]!, rules, k(2, 2), k(4, 3), 'timber')).toMatchObject({ ok: true });
    expect(canBeam(s.rigs[0]!, rules, k(2, 2), k(4, 3), 'steel')).toMatchObject({ ok: false, code: 'SHOP' });
    expect(mendOps(s.rigs[0]!)).toEqual([]);
    expect(new Draft(s.rigs[0]!, rules).try(part(2, 2, 'wheel'))).toBeNull();
    // A match goes by its round, as a bare number or as rules.
    const m = createMatch({ map: 'quarry', seed: 1, seats: 2 });
    expect(beamLimit(buildRules(m))).toBe(beamLimit(1));
    expect(forSale(buildRules(m), 'howitzer')).toMatchObject({ code: 'ROUND' });
    expect(forSale(8, 'howitzer')).toBeNull();
    expect(canBeam(m.rigs[0]!, 1, k(2, 2), k(4, 5), 'timber')).toMatchObject({ ok: true });
  });

  it('is only for the player', () => {
    const s = createMission(draft({ foes: [{ name: 'Post', rig: POST, x: 900, y: 500, mind: { t: 'idle' }, hits: 5 }] }).id);
    expect(applyBuild(s, 1, [{ t: 'part', at: k(0, -4), kind: 'cannon', facing: 10 }])).toMatchObject({ ok: false, code: 'SEAT' });
    expect(applyBuild(s, 1, [])).toMatchObject({ ok: true });
    expect(checkPlan(s, 1, { build: [], orders: [] })).toMatchObject({ ok: true });
  });
});

describe('what was given', () => {
  const rig: RigSpec = { mirror: true, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'steel']], parts: [[4, 3, 'wheel'], [0, -4, 'cannon', 45]] };
  const free = draft({ rig, money: 500 });
  const kept = draft({ rig, money: 500, keep: true });

  it('brings nothing when it is taken off or swapped, while what was bought comes back whole', () => {
    expect(left(free)).toBe(500);
    expect(left(free, { t: 'unpart', at: k(4, 3) })).toBe(500);
    expect(left(free, { t: 'cut', a: k(2, 2), b: k(4, 3) }, { t: 'cut', a: k(2, 0), b: k(4, 3) })).toBe(500);
    expect(left(free, beam(2, 2, 4, 3, 'timber'))).toBeLessThan(500);
    expect(left(free, beam(4, 3, 7, 3), { t: 'cut', a: k(4, 3), b: k(7, 3) })).toBe(500);
    // A joint in a given beam does not turn it into money either.
    expect(left(free, beam(-2, -2, -8, -2, 'steel'), { t: 'split', a: k(2, 2), b: k(4, 3), at: k(3, 2) }, { t: 'cut', a: k(2, 2), b: k(3, 2) }, { t: 'cut', a: k(-2, -2), b: k(-8, -2) })).toBe(500);
  });

  it('a part lies in stock when it is taken off: the next of its kind is free, one for one, and in whatever order', () => {
    const off = (x: number, y: number): BuildOp => ({ t: 'unpart', at: k(x, y) }), wheel = partPrice('wheel');
    expect(left(free, off(4, 3), part(4, 3, 'wheel'))).toBe(500);
    // Moved, and moved again; only the second one is paid for, and it brings its price when it goes.
    expect(left(free, off(0, -4), part(2, -2, 'cannon'), off(2, -2), part(-2, -2, 'cannon'))).toBe(500);
    expect(left(free, off(4, 3), part(2, 2, 'wheel'), part(-2, 2, 'wheel'))).toBe(500 - wheel);
    expect(left(free, off(4, 3), part(2, 2, 'wheel'), part(-2, 2, 'wheel'), off(2, 2))).toBe(500);
    // The new one first, and the old one off afterwards.
    expect(left(free, part(2, 2, 'wheel'))).toBe(500 - wheel);
    expect(left(free, part(2, 2, 'wheel'), off(4, 3))).toBe(500);
    // Never more than there was, and another kind is not free.
    expect(left(free, off(4, 3), off(-4, 3), off(0, -4))).toBe(500);
    expect(left(free, off(0, -4), part(0, -4, 'wheel'))).toBe(500 - wheel);
    // With the beam that held it, it goes into stock as well.
    expect(left(free, { t: 'cut', a: k(2, 2), b: k(4, 3) }, { t: 'cut', a: k(2, 0), b: k(4, 3) }, part(2, 2, 'wheel'))).toBe(500);
    // Where nothing of the kind is for sale, what was given can still be moved, but no more of it.
    const none = draft({ rig, money: 500, parts: [] });
    expect(left(none, off(0, -4), part(2, -2, 'cannon'))).toBe(500);
    expect(code(none, off(0, -4), part(2, -2, 'cannon'), part(-2, -2, 'cannon'))).toBe('SHOP');
  });
  it('the stock can be asked for, and a match knows none', () => {
    const s = createMission(free.id), after = applyBuild(s, 0, [{ t: 'unpart', at: k(4, 3) }, { t: 'unpart', at: k(-4, 3) }, part(2, 2, 'cannon')]);
    if (!after.ok) throw new Error(after.message);
    expect((['wheel', 'cannon', 'track'] as const).map(q => inStock(s, 0, after.value, q))).toEqual([2, 0, 0]);
    const m = createMatch({ map: 'terraces', seed: 1, seats: 2 }), at = m.rigs[0]!.parts.find(p => p.kind === 'wheel')!.at;
    const bare = applyBuild(m, 0, [{ t: 'unpart', at }]), again = applyBuild(m, 0, [{ t: 'unpart', at }, { t: 'part', at, kind: 'wheel', facing: 0 }]);
    if (!bare.ok || !again.ok) throw new Error('refused');
    expect(inStock(m, 0, bare.value, 'wheel')).toBe(0);
    expect(bare.value.credits - again.value.credits).toBe(partPrice('wheel'));
  });
  it('whatever is done to its parts, the money only depends on what is on the rig in the end', () => {
    const rng = makeRng(4), s = createMission(free.id), d = new Draft(s.rigs[0]!, buildRules(s)), kinds = ['wheel', 'cannon'] as const, places = [k(4, 3), k(-4, 3), k(0, -4), k(2, 2), k(-2, 2), k(2, -2)];
    for (let i = 0; i < 2000; i++) {
      const at = places[rngRange(rng, 0, 5)]!, kind = kinds[rngRange(rng, 0, 1)]!;
      d.try(rngRange(rng, 0, 1) ? { t: 'unpart', at } : { t: 'part', at, kind, facing: 0 });
      const extra = (q: 'wheel' | 'cannon', given: number): number => Math.max(0, d.rig.parts.filter(p => p.kind === q).length - given) * partPrice(q);
      expect(d.rig.credits, `step ${i}`).toBe(500 - extra('wheel', 2) - extra('cannon', 1));
    }
  });

  it('with keep, its parts stay on, and so does what alone holds them', () => {
    expect(code(kept, { t: 'unpart', at: k(4, 3) })).toBe('KEPT');
    expect(code(kept, { t: 'cut', a: k(2, 2), b: k(4, 3) })).toBe('ok');
    expect(code(kept, { t: 'cut', a: k(2, 2), b: k(4, 3) }, { t: 'cut', a: k(2, 0), b: k(4, 3) })).toBe('KEPT');
    // Held some other way it may go; turned round it may be as well.
    expect(code(kept, beam(4, 3, 4, 0), beam(2, -2, 4, 0), { t: 'cut', a: k(2, 2), b: k(4, 3) }, { t: 'cut', a: k(2, 0), b: k(4, 3) })).toBe('ok');
    expect(code(kept, { t: 'part', at: k(0, -4), kind: 'cannon', facing: 100 })).toBe('ok');
    // What the player has bolted on is the player's.
    expect(code(kept, part(2, -2, 'wheel'), { t: 'unpart', at: k(2, -2) })).toBe('ok');
    // A refused cut changes nothing.
    const d = new Draft(createMission(kept.id).rigs[0]!, buildRules(createMission(kept.id)));
    expect(d.try({ t: 'cut', a: k(2, 2), b: k(4, 3) })).toBeNull();
    const before = JSON.stringify(d.rig);
    expect(d.try({ t: 'cut', a: k(2, 0), b: k(4, 3) })).toMatchObject({ code: 'KEPT', message: 'That beam carries the wheel, which has to stay on in this mission.' });
    expect(JSON.stringify(d.rig)).toBe(before);
  });
});

describe('mistakes in a mission', () => {
  it('there are none in the missions of the game, and no two have the same id or title', () => {
    for (const m of MISSIONS) expect(missionFaults(m), m.id).toEqual([]);
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    expect(new Set(MISSIONS.map((m) => m.title)).size).toBe(MISSIONS.length);
  }, 60000);

  it('each is found and named', () => {
    const good = (): Partial<MissionDef> => ({ cogs: [{ t: 'time', secs: 12 }, { t: 'money', most: 100 }, { t: 'time', secs: 15 }] });
    expect(missionFaults(draft(good()))).toEqual([]);
    const foe = { name: 'Post', rig: POST, x: 900, y: 500, mind: { t: 'idle' }, hits: 5 } as const;
    const ward = { ...foe, rig: CART, friend: true, ward: true, mind: { t: 'traveller', x: 1800, wait: 0 } } as const;
    const escort = { t: 'escort', zone: { x: 1700, y: 400, w: 200, h: 200 } } as const;
    expect(missionFaults(draft({ ...good(), goal: escort, foes: [ward, { ...foe, x: 1200, aims: 'ward' }] }))).toEqual([]);
    const bad: [RegExp, Partial<MissionDef>][] = [
      [/title is empty/, { title: ' ' }],
      [/secs is 200/, { secs: 200 }],
      [/Two things are called a/, { things: [{ t: 'cog', id: 'a', x: 700, y: 500 }, { t: 'cog', id: 'a', x: 800, y: 500 }] }],
      [/The cog a is inside the ground, which begins at y = 600/, { things: [{ t: 'cog', id: 'a', x: 700, y: 640 }] }],
      [/end of the path of the lamp l is inside/, { things: [{ t: 'lamp', id: 'l', x: 700, y: 500, path: { x: 700, y: 700, secs: 2 } }] }],
      [/mine m is out of the map/, { things: [{ t: 'mine', id: 'm', x: 2700, y: 500 }] }],
      [/The first rig begins inside the ground/, { start: { x: 300, y: 700 } }],
      [/The first rig has no ground below/, { map: { ...draft().map, pieces: [] } }],
      [/zone reaches out/, { goal: { t: 'reach', zone: { x: 1900, y: 400, w: 200, h: 200 } } }],
      [/zone lies inside/, { goal: { t: 'reach', zone: { x: 1700, y: 700, w: 100, h: 100 } } }],
      [/won at once/, { goal: { t: 'reach', zone: { x: 200, y: 400, w: 200, h: 200 } } }],
      [/nothing to destroy/, { goal: { t: 'destroy' }, foes: [{ ...foe, extra: true }] }],
      [/goal names l, which is not there/, { goal: { t: 'destroy', lamps: ['l'] } }],
      [/has to last longer/, { goal: { t: 'survive', secs: 30 } }],
      [/does not come to rest/, { rig: { beams: [[2, -2, 4, -2, 'timber'], [4, -2, 4, -8, 'timber']], parts: [[4, -8, 'cannon']] } }],
      [/The first rig: the timber beam from \(6, 6\) to \(8, 6\): A beam has to start from the rig/, { rig: { beams: [[6, 6, 8, 6, 'timber']], parts: [] } }],
      [/the wheel at \(9, 9\): A part needs a joint/, { rig: { beams: [], parts: [[9, 9, 'wheel']] } }],
      [/a part on that joint already/, { rig: { beams: [], parts: [[2, 2, 'wheel'], [2, 2, 'wheel']] } }],
      [/engine is 4/, { rig: { beams: [], parts: [], engine: 4 } }],
      [/Challenge 1 \(fetch\) names l, which is a lamp and no cog/, { things: [{ t: 'lamp', id: 'l', x: 700, y: 500 }], cogs: [{ t: 'fetch', ids: ['l'] }, { t: 'money', most: 5 }, { t: 'time', secs: 9 }] }],
      [/Challenge 2 \(money\): 1200 is no challenge/, { cogs: [{ t: 'time', secs: 9 }, { t: 'money', most: 1200 }, { t: 'time', secs: 8 }] }],
      [/Challenge 1 \(time\): 25 seconds/, { cogs: [{ t: 'time', secs: 25 }, { t: 'money', most: 5 }, { t: 'time', secs: 9 }] }],
      [/keep is set/, { keep: true }],
      [/bring asks for 1 of fuel tank, and the first rig has 0/, { goal: { t: 'reach', zone: { x: 1700, y: 400, w: 200, h: 200 }, bring: { part: 'tank', n: 1 } } }],
      [/Post is to fly, and its thrusters do not lift it/, { foes: [{ ...foe, mind: { t: 'flier', stops: [[900, 300]], range: 500, slack: 3, every: 3 } }] }],
      [/Post is to drive and has no wheels/, { foes: [{ ...foe, mind: { t: 'traveller', x: 1200, wait: 0 } }] }],
      [/Post is to shoot and has no weapon/, { foes: [{ ...foe, rig: CART, mind: { t: 'turret', range: 500, slack: 3, every: 3 } }] }],
      [/Post is a ward and no friend/, { foes: [{ ...foe, ward: true }] }],
      [/Post does not fit at x = 900/, { foes: [{ ...foe, x: 895 }, { ...foe, x: 900 }, { ...foe, x: 905 }].map((f, i) => ({ ...f, name: i === 1 ? 'Post' : `P${i}`, x: 900 })) }],
      [/no ward to be escorted/, { goal: escort, foes: [{ ...foe, x: 1750, friend: true, ward: true }, { ...foe, x: 900 }] }],
      [/The way of Post does not end in the zone/, { goal: escort, foes: [{ ...ward, mind: { t: 'traveller', x: 1500, wait: 0 } }] }],
      [/The way of Other does not end in the zone/, { goal: escort, foes: [ward, { ...foe, name: 'Other', x: 1200, friend: true, ward: true }] }],
      [/All wards begin in the zone/, { goal: escort, foes: [{ ...ward, x: 1800 }] }],
      [/zone reaches out/, { goal: { t: 'escort', zone: { x: 1900, y: 400, w: 200, h: 200 } }, foes: [ward] }],
      [/aims at wards, and there are none/, { foes: [{ ...foe, aims: 'ward' }] }],
      [/aims means nothing for a friend/, { foes: [{ ...foe, friend: true, aims: 'player' }] }],
      [/ballast is -5/, { rig: { beams: [], parts: [], ballast: -5 } }],
      [/shoots has to be above 0/, { foes: [{ ...foe, rig: CART, mind: { t: 'chaser', range: 900, slack: 5, every: 3, shoots: 1200 } }] }],
      [/The ruin waits 50 seconds/, { secs: 60, map: { ...good().map!, ruin: { kind: 'flood', from: { left: 0, right: 2000, floor: 1000 }, to: { left: 0, right: 2000, floor: 900 }, wait: 50, secs: 20 } } }],
      [/refuel is 2.5/, { refuel: 2.5 }],
      [/refuel is 0/, { refuel: 0 }],
      [/8 foes and friends/, { foes: Array.from({ length: 8 }, (_, i) => ({ ...foe, x: 500 + 150 * i })) }],
      [/begins outside the safe area/, { map: { ...draft().map, ruin: { kind: 'storm', from: { left: 500, right: 2000, floor: 1000 }, to: { left: 500, right: 2000, floor: 1000 } } } }],
    ];
    for (const [what, wrong] of bad) expect(missionFaults(draft({ ...good(), ...wrong })).join('\n'), String(what)).toMatch(what);
    expect(FLOOR).toBe(600);
  }, 60000);
});
