import { describe, expect, it } from 'vitest';
import {
  CORE_MEND_MAX, Draft, REFUND, applyBuild, beamLimit, beamPrice, beamTargets, canBeam, coreMendCost, createMatch, jointKey as k, partPrice, rigWorth,
} from '../index';
import type { BuildOp, MatchState } from '../index';
import { built, flatMatch } from './matchHelpers';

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
    expect(code(s, { t: 'beam', a: k(0, -5), b: k(0, -14), mat: 'timber' })).toBe('REACH');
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

  it('tells the build screen where a beam can go, and is right about every point', () => {
    const s = flatMatch();
    const rig = s.rigs[0]!;
    const from = k(0, -5);
    const free = new Map(beamTargets(rig, 1, from, 'timber').map((t) => [t.key, t.cost]));
    expect(free.size).toBeGreaterThan(80);
    for (let x = -10; x <= 10; x++) {
      for (let y = -15; y <= 5; y++) {
        const got = applyBuild(s, 0, [{ t: 'beam', a: from, b: k(x, y), mat: 'timber' }]);
        expect(free.has(k(x, y)), `${x}, ${y}`).toBe(got.ok);
        if (got.ok) expect(free.get(k(x, y))).toBe(600 - got.value.credits);
        expect(canBeam(rig, 1, from, k(x, y), 'timber').ok).toBe(got.ok);
      }
    }
  });

  it('starts everybody with the same rig, worth the same, and the same money but for the extra of a poor start', () => {
    const s = createMatch({ map: 'terraces', seed: 3, seats: 8 });
    expect(new Set(s.rigs.map(rigWorth)).size).toBe(1);
    for (const r of s.rigs) expect(r).toMatchObject({ alive: true, core: 1, sealed: true, credits: 600 + (r.extra ?? 0) });
  });
});
