import { describe, expect, it } from 'vitest';
import {
  CORE_MEND_MAX, Draft, MATERIALS, REACH_DOWN, REFUND, applyBuild, beamLimit, beamPrice, canBeam, checkPlan, coreMendCost, createMatch, hashState, jointKey as k, jointX, jointY, partPrice, rigWorth, splitOps, splitPoints,
} from '../index';
import type { BuildOp, MatchState, MaterialId } from '../index';
import { built, fight, flatMatch } from './matchHelpers';

const code = (s: MatchState, ...ops: BuildOp[]): string => {
  const got = applyBuild(s, 0, ops);
  return got.ok ? 'ok' : got.code;
};
const steel = (ax: number, ay: number, bx: number, by: number): BuildOp => ({ t: 'beam', a: k(ax, ay), b: k(bx, by), mat: 'steel' });

describe('building', () => {
  it('bolts a beam onto the rig, takes the money, and leaves the state alone', () => {
    const s = flatMatch();
    const before = JSON.stringify(s);
    const rig = built(s, 0, [steel(0, -5, 0, -10)]);
    expect(rig.beams).toHaveLength(s.rigs[0]!.beams.length + 1);
    expect(rig.credits).toBe(600 - beamPrice('steel', k(0, -5), k(0, -10)));
    expect(JSON.stringify(s)).toBe(before);
  });

  it('refuses a beam that is too long, has no length, floats, is there already, or lies along another', () => {
    const s = flatMatch();
    expect(code(s, { t: 'beam', a: k(0, -5), b: k(0, -29), mat: 'timber' })).toBe('ok');
    expect(code(s, { t: 'beam', a: k(0, -5), b: k(0, -30), mat: 'timber' })).toBe('REACH');
    expect(code(s, steel(0, -5, 0, -5))).toBe('NO_LENGTH');
    expect(code(s, steel(12, -12, 14, -12))).toBe('LOOSE');
    expect(code(s, steel(0, 0, 0, -8))).toBe('CORE');
    expect(code(s, steel(0, -5, 0, -10), steel(0, -5, 0, -10))).toBe('SAME');
    expect(code(s, steel(0, -5, 0, -10), steel(0, -5, 0, -8))).toBe('ALONG');
    expect(code(s, steel(0, -5, 0, -10), steel(0, -10, 0, -15))).toBe('ok');
  });

  it('keeps the rig within the building area and the number of beams of the round', () => {
    const s = flatMatch([150, 550], 1, 100000);
    const tower: BuildOp[] = [];
    for (let y = -5; y > -40; y -= 5) tower.push(steel(0, y, 0, y - 5));
    expect(code(s, ...tower)).toBe('ok');
    expect(code(s, ...tower, steel(0, -40, 0, -41))).toBe('GRID');
    const fan: BuildOp[] = [];
    for (let x = -10; x <= 10; x++) for (let y = -14; y <= -9; y++) if (x !== 0) fan.push(steel(0, -5, x, y));
    const room = beamLimit(1) - s.rigs[0]!.beams.length;
    // (Only those that do not lie along another one.)
    const draft = new Draft(s.rigs[0]!, 1);
    const codes = fan.map((op) => draft.try(op)?.code ?? 'ok');
    expect(codes.filter((c) => c === 'ok')).toHaveLength(room);
    expect(codes).toContain('BEAMS');
    expect(beamLimit(30)).toBe(200);
  });

  it('replaces the material of a beam', () => {
    const s = flatMatch();
    const rig = built(s, 0, [{ t: 'beam', a: k(0, -5), b: k(0, -8), mat: 'timber' }, steel(0, -5, 0, -8)]);
    expect(rig.beams.filter((b) => b.a === k(0, -8) || b.b === k(0, -8))).toEqual([{ a: k(0, -8), b: k(0, -5), mat: 'steel', wear: 0 }]);
    expect(rig.credits).toBe(600 - beamPrice('steel', k(0, -5), k(0, -8)));
  });

  it('gives all the money back for what was bought in this plan, half for what is older, less for what is worn', () => {
    const s = flatMatch();
    const add: BuildOp[] = [steel(0, -5, 0, -10), { t: 'part', at: k(0, -10), kind: 'scatter', facing: 40 }];
    expect(built(s, 0, [...add, { t: 'cut', a: k(0, -5), b: k(0, -10) }])).toEqual(built(s, 0, []));
    s.rigs[0] = built(s, 0, add);
    const had = s.rigs[0].credits;
    expect(built(s, 0, [{ t: 'unpart', at: k(0, -10) }]).credits).toBe(had + partPrice('scatter') * REFUND);
    s.rigs[0].parts.find((p) => p.kind === 'scatter')!.wear = 0.5;
    expect(built(s, 0, [{ t: 'unpart', at: k(0, -10) }]).credits).toBe(had + (partPrice('scatter') * REFUND) / 2);
  });

  it('lets nothing hang loose: cutting a beam takes along what only it held', () => {
    const s = flatMatch();
    const rig = built(s, 0, [steel(0, -5, 0, -10), steel(0, -10, 3, -12), { t: 'part', at: k(3, -12), kind: 'scatter', facing: 40 }, { t: 'cut', a: k(0, -5), b: k(0, -10) }]);
    expect(rig.beams).toHaveLength(s.rigs[0]!.beams.length);
    expect(rig.parts).toHaveLength(s.rigs[0]!.parts.length);
    expect(rig.credits).toBe(600);
  });

  it('does not let the cradle be taken apart', () => {
    const s = flatMatch();
    expect(code(s, { t: 'cut', a: k(-2, -2), b: k(0, -2) })).toBe('CRADLE');
  });

  it('puts one part on a joint, from the round in which it is for sale, and turns it for nothing', () => {
    const s = flatMatch();
    expect(code(s, { t: 'part', at: k(0, -5), kind: 'scatter', facing: 0 })).toBe('TAKEN');
    expect(code(s, { t: 'part', at: k(9, 9), kind: 'scatter', facing: 0 })).toBe('NO_JOINT');
    expect(code(s, { t: 'part', at: k(2, -4), kind: 'mortar', facing: 0 })).toBe('ROUND');
    expect(code(flatMatch([150, 550], 2), { t: 'part', at: k(2, -4), kind: 'mortar', facing: 0 })).toBe('ok');
    const turned = built(s, 0, [{ t: 'part', at: k(0, -5), kind: 'cannon', facing: 200 }]);
    expect(turned.credits).toBe(600);
    expect(turned.parts.find((p) => p.at === k(0, -5))!.facing).toBe(200);
  });

  it('never spends more than there is, and does all or nothing', () => {
    const s = flatMatch([150, 550], 1, 100);
    expect(code(s, steel(0, -5, 0, -10), { t: 'part', at: k(0, -10), kind: 'cannon', facing: 40 })).toBe('MONEY');
    expect(s.rigs[0]!.credits).toBe(100);
  });

  it('mends in proportion to the wear, and the Core once per round by at most ten points', () => {
    const s = flatMatch();
    const beam = s.rigs[0]!.beams[0]!;
    expect(code(s, { t: 'mend', a: beam.a, b: beam.b })).toBe('WHOLE');
    beam.wear = 0.2;
    const little = 600 - built(s, 0, [{ t: 'mend', a: beam.a, b: beam.b }]).credits;
    beam.wear = 0.8;
    const much = 600 - built(s, 0, [{ t: 'mend', a: beam.a, b: beam.b }]).credits;
    expect(little).toBeGreaterThan(0);
    expect(much).toBeGreaterThan(little);
    expect(much).toBeLessThan(beamPrice(beam.mat, beam.a, beam.b));
    s.rigs[0]!.core = 0.5;
    const rig = built(s, 0, [{ t: 'mendCore' }]);
    expect(rig.core).toBe(0.5 + CORE_MEND_MAX / 100);
    expect(rig.credits).toBe(600 - coreMendCost(s.rigs[0]!));
    expect(code(s, { t: 'mendCore' }, { t: 'mendCore' })).toBe('ONCE');
  });

  it('tells beforehand where a beam can go and what it costs, and is right about every point', () => {
    const s = flatMatch();
    const rig = s.rigs[0]!;
    const from = k(0, -5);
    for (let x = -10; x <= 10; x++) {
      for (let y = -15; y <= 5; y++) {
        const got = applyBuild(s, 0, [{ t: 'beam', a: from, b: k(x, y), mat: 'timber' }]);
        const said = canBeam(rig, 1, from, k(x, y), 'timber');
        expect(said.ok, `${x}, ${y}`).toBe(got.ok);
        if (got.ok && said.ok) expect(said.cost).toBe(600 - got.value.credits);
      }
    }
  });

  it('starts everybody with the same rig, worth the same, and the same money but for the extra of a poor start', () => {
    const s = createMatch({ map: 'terraces', seed: 3, seats: 8 });
    expect(new Set(s.rigs.map(rigWorth)).size).toBe(1);
    for (const r of s.rigs) expect(r).toMatchObject({ alive: true, core: 1, sealed: true, credits: 600 + (r.extra ?? 0) });
  });
});

describe('long beams', () => {
  const across = (steps: number, mat: MaterialId): number => beamPrice(mat, k(0, -5), k(steps, -5));
  it('cost by the length up to the sound one, as they always did', () => {
    expect([across(4, 'timber'), across(8, 'timber'), across(12, 'steel'), across(4, 'stone'), across(25, 'cable'), across(4, 'plate'), across(4, 'reactive')]).toEqual([12, 24, 96, 16, 50, 44, 80]);
  });
  it('then grow dear exponentially, up to about six times as much per metre', () => {
    for (const row of MATERIALS) {
      if (row.id === 'cradle') continue;
      const { id } = row;
      const per = (len: number): number => across(len / 10, id) / len;
      let last = 0;
      for (let len = 10; len <= row.reach; len += 10) { expect(across(len / 10, id)).toBeGreaterThan(last); last = across(len / 10, id); }
      expect(per(row.reach) / per(row.sound), id).toBeGreaterThan(5.5);
      expect(per(row.reach) / per(row.sound), id).toBeLessThan(10);
    }
    // The same step more makes it dearer by the same factor.
    expect(per(180) / per(150)).toBeCloseTo(per(210) / per(180), 1);
    function per(len: number): number { return across(len / 10, 'steel') / len; }
  });
  it('may go under the Core as far as it can be lifted', () => {
    const s = flatMatch();
    expect(REACH_DOWN).toBe(26);
    expect(code(s, steel(2, 2, 2, 26))).toBe('ok');
    expect(code(s, steel(2, 2, 2, 27))).toBe('GRID');
  });
});

describe('a joint in the middle of a beam', () => {
  const long: BuildOp = { t: 'beam', a: k(0, -5), b: k(0, -21), mat: 'timber' };
  const split = (at: number): BuildOp => ({ t: 'split', a: k(0, -5), b: k(0, -21), at });

  it('makes two of it, of the same kind and wear, for nothing', () => {
    const s = flatMatch();
    s.rigs[0] = built(s, 0, [long]);
    s.rigs[0].beams.at(-1)!.wear = 0.3;
    const rig = built(s, 0, [split(k(0, -15))]);
    expect(rig.credits).toBe(s.rigs[0].credits);
    expect(rig.beams.slice(-2)).toEqual([{ a: k(0, -21), b: k(0, -15), mat: 'timber', wear: 0.3, line: [k(0, -21), k(0, -5)] }, { a: k(0, -15), b: k(0, -5), mat: 'timber', wear: 0.3, line: [k(0, -21), k(0, -5)] }]);
    expect(rig.beams).toHaveLength(s.rigs[0].beams.length + 1);
    // Something can be bolted on there now.
    expect(code(s, split(k(0, -15)), steel(0, -15, 4, -12), { t: 'part', at: k(0, -15), kind: 'scatter', facing: 40 })).toBe('ok');
    expect(code(s, steel(0, -15, 4, -12), split(k(0, -15)))).toBe('LOOSE');
  });

  it('shares what was paid in this round, so that all of it comes back', () => {
    const s = flatMatch();
    const price = beamPrice('timber', k(0, -5), k(0, -21));
    const rest = built(s, 0, [long, split(k(0, -15)), { t: 'cut', a: k(0, -15), b: k(0, -21) }]).credits;
    expect(600 - rest).toBe(price - Math.round((price * 6) / 16));
    expect(built(s, 0, [long, split(k(0, -15)), split2(), { t: 'cut', a: k(0, -5), b: k(0, -10) }])).toEqual(built(s, 0, []));
    function split2(): BuildOp { return { t: 'split', a: k(0, -15), b: k(0, -5), at: k(0, -10) }; }
  });

  it('gives nothing extra for older beams', () => {
    const s = flatMatch();
    s.rigs[0] = built(s, 0, [long]);
    const whole = built(s, 0, [{ t: 'cut', a: k(0, -5), b: k(0, -21) }]).credits;
    expect(built(s, 0, [split(k(0, -15)), { t: 'cut', a: k(0, -5), b: k(0, -15) }]).credits).toBeLessThan(whole);
  });

  it('is refused off the beam, at its ends, on the Core, in the cradle, and when there are too many beams', () => {
    const s = flatMatch();
    expect(code(s, long, split(k(1, -15)))).toBe('OFF');
    expect(code(s, long, split(k(0, -5)))).toBe('OFF');
    expect(code(s, long, split(k(0, -22)))).toBe('OFF');
    expect(code(s, split(k(0, -15)))).toBe('NO_BEAM');
    expect(code(s, { t: 'split', a: k(-2, -2), b: k(0, -2), at: k(-1, -2) })).toBe('NO_BEAM');
    expect(code(s, steel(4, -1, -4, 1), { t: 'split', a: k(4, -1), b: k(-4, 1), at: k(0, 0) })).toBe('CORE');
    const draft = new Draft(s.rigs[0]!, 1);
    draft.rig.credits = 1e6;
    draft.try(long);
    for (let x = -30; draft.rig.beams.length < beamLimit(1); x++) draft.try(steel(0, -21, x, -25));
    expect(draft.try(split(k(0, -15)))?.code).toBe('BEAMS');
  });

  it('may lie a little beside a beam that goes through no grid point, but not far', () => {
    const s = flatMatch();
    const slope = steel(0, -5, 8, -8);
    expect(splitPoints(k(0, -5), k(8, -8)).map((q) => [jointX(q), jointY(q)])).toEqual([[1, -5], [2, -6], [3, -6], [4, -6], [5, -7], [6, -7], [7, -8]]);
    const rig = built(s, 0, [slope, { t: 'split', a: k(0, -5), b: k(8, -8), at: k(3, -6) }]);
    expect(rig.beams.slice(-2).every((b) => b.a === k(3, -6) || b.b === k(3, -6))).toBe(true);
    expect(code(s, slope, { t: 'split', a: k(0, -5), b: k(8, -8), at: k(4, -8) })).toBe('OFF');
    // Every step along any beam has a point; and every point that is offered is one the rules take.
    for (let x = -20; x <= 20; x++) for (let y = -20; y <= 20; y++) if (x !== 0 || y !== 0) expect(splitPoints(k(0, 5), k(x, y + 5)).filter((q) => q !== k(0, 0)).length, `${x}, ${y}`).toBeGreaterThanOrEqual(Math.max(Math.abs(x), Math.abs(y)) - 2);
    for (const [x, y] of [[8, -8], [11, -7], [-9, -16], [3, -12], [7, -5], [12, -5]] as const) {
      for (const at of splitPoints(k(0, -5), k(x, y))) expect(code(flatMatch([150, 550], 1, 5000), steel(0, -5, x, y), { t: 'split', a: k(0, -5), b: k(x, y), at }), `${x}, ${y}: ${jointX(at)}, ${jointY(at)}`).toBe('ok');
    }
  });

  it('never bends a beam further, however many joints it gets, also in later rounds', () => {
    const off = (x: number, y: number, q: number): number => Math.abs(x * (jointY(q) + 5) - y * jointX(q)) / Math.sqrt(x * x + y * y);
    for (const [x, y] of [[29, -9], [28, -10], [23, -17], [-29, -11]] as const) {
      let s = flatMatch([150, 550], 1, 50000);
      s.round = 12;
      s.rigs[0] = built(s, 0, [steel(0, -5, x, y - 5)]);
      for (let more = true; more;) {
        more = false;
        for (const b of s.rigs[0].beams.filter((q) => q.line || (q.a === k(0, -5) && q.b === k(x, y - 5)) || (q.b === k(0, -5) && q.a === k(x, y - 5)))) {
          const at = splitPoints(b.a, b.b, b.line)[0];
          if (at === undefined) continue;
          expect(off(x, y, at), `${x},${y}`).toBeLessThanOrEqual(0.5 + 1e-9);
          s = JSON.parse(JSON.stringify(s)) as MatchState;
          s.rigs[0] = built(s, 0, [{ t: 'split', a: b.a, b: b.b, at }]);
          more = true;
          break;
        }
      }
      expect(s.rigs[0].beams.filter((q) => q.line).length).toBeGreaterThan(6);
      // Point for point the same places as on the whole beam, only that some are taken.
      expect(s.rigs[0].beams.filter((q) => q.line).flatMap((q) => [q.a, q.b]).filter((q) => q !== k(0, -5) && q !== k(x, y - 5)).every((q) => splitPoints(k(0, -5), k(x, y - 5)).includes(q))).toBe(true);
    }
  });

  it('keeps its line with a new material, and through a battle; browsers with another line have another state', () => {
    const s = flatMatch();
    const slope = steel(0, -5, 8, -8);
    s.rigs[0] = built(s, 0, [slope, { t: 'split', a: k(0, -5), b: k(8, -8), at: k(3, -6) }, { t: 'beam', a: k(0, -5), b: k(3, -6), mat: 'timber' }]);
    const line = [Math.min(k(0, -5), k(8, -8)), Math.max(k(0, -5), k(8, -8))];
    const lines = (m: MatchState): unknown[] => m.rigs[0]!.beams.filter((b) => b.line).map((b) => b.line);
    expect(lines(s)).toEqual([line, line]);
    expect(s.rigs[0].beams.some((b) => b.line && b.mat === 'timber')).toBe(true);
    const after = fight(s, [null, null]).after;
    expect(lines(after)).toEqual([line, line]);
    const other = JSON.parse(JSON.stringify(s)) as MatchState;
    other.rigs[0]!.beams.find((b) => b.line)!.line = [1, 2];
    expect(hashState(other)).not.toBe(hashState(s));
    expect(code(s, { t: 'split', a: k(3, -6), b: k(8, -8), at: k(5, -7) })).toBe('ok');
    expect(code(s, { t: 'split', a: k(3, -6), b: k(8, -8), at: k(5, -5) })).toBe('OFF');
  });

  it('is needed at both ends: a beam from one place on a beam to another on the same one is refused', () => {
    const s = flatMatch([150, 550], 1, 5000);
    const slope = steel(4, -1, 14, -4);
    expect(code(s, slope, steel(7, -2, 11, -3))).toBe('ALONG');
    expect(code(s, slope, { t: 'split', a: k(4, -1), b: k(14, -4), at: k(7, -2) }, steel(7, -2, 11, -3))).toBe('ALONG');
  });

  it('says in numbers what was missing', () => {
    const got = applyBuild(flatMatch([150, 550], 1, 100), 0, [steel(0, -5, 0, -20)]);
    expect(got).toMatchObject({ ok: false, code: 'MONEY', cost: beamPrice('steel', k(0, -5), k(0, -20)), left: 100 });
  });

  it('joins everything that crosses at that point', () => {
    const s = flatMatch([150, 550], 1, 5000);
    const rig = built(s, 0, [steel(4, -1, 4, -11), steel(2, -4, 6, -8)]);
    const ops = splitOps(rig, k(4, -6));
    expect(ops).toHaveLength(2);
    s.rigs[0] = rig;
    const joined = built(s, 0, ops);
    expect(joined.beams.filter((b) => b.a === k(4, -6) || b.b === k(4, -6))).toHaveLength(4);
    expect(splitOps(joined, k(4, -6))).toEqual([]);
    expect(splitOps(rig, k(0, 0))).toEqual([]);
  });

  it('comes from outside only in one form', () => {
    const s = flatMatch();
    const check = (op: unknown): string => { const r = checkPlan(s, 0, { build: [long, op], orders: [] }); return r.ok ? JSON.stringify(r.value.build[1]) : r.code; };
    expect(check({ ...split(k(0, -15)), wear: -5, mat: 'steel' })).toBe(JSON.stringify(split(k(0, -15))));
    for (const at of [undefined, null, '32000', NaN, 1.5, -1, 1e9]) expect(check({ ...split(0), at })).toBe('BAD_PLAN');
  });
});
