import { describe, expect, it } from 'vitest';
import { Draft, buildRules, splitPoints } from '../../sim/build';
import { ANCHOR, DIRT } from '../../sim/constants';
import { makeRng, rngFloat, rngRange } from '../../sim/fixed';
import type { Rng } from '../../sim/fixed';
import { createMission } from '../../sim/mission';
import { addMission } from '../../sim/missions/index';
import type { MissionDef, RigSpec } from '../../sim/missions/types';
import { piece, slab } from '../../sim/pieces';
import { jointKey as k, jointX, jointY } from '../../sim/types';
import type { BuildOp, MatchState } from '../../sim/types';
import { shorten } from '../shorten';
import { beam, built, split } from './helpers';

/** What the mission gives: a mast with a gun on it, on both sides of which more can be built. */
const GIVEN: RigSpec = { beams: [[0, -2, 0, -6, 'steel'], [2, -2, 0, -6, 'steel'], [2, 2, 5, 5, 'timber']], parts: [[0, -6, 'cannon', 90], [5, 5, 'wheel', 0]] };
const mission = (id: string, more: Partial<MissionDef> = {}): MatchState => {
  addMission({
    id, title: id, hint: '', map: { w: 1600, h: 800, pieces: [piece(DIRT, [0, 600, 1600, 600], [0, 800, 1600, 800], 0, 90), slab(ANCHOR, 0, 1600, 780, 20)] },
    seed: 5, wind: 0, light: 1, start: { x: 300, y: 500 }, rig: GIVEN, money: 3000, mats: ['timber', 'steel', 'cable'], parts: ['wheel', 'cannon', 'bigwheel'], gears: ['jets'], tunes: true, secs: 10, foes: [], things: [],
    goal: { t: 'reach', zone: { x: 560, y: 400, w: 300, h: 200 } }, cogs: [{ t: 'money', most: 100 }, { t: 'time', secs: 9 }, { t: 'time', secs: 1 }], ...more,
  });
  return createMission(id);
};
const state = mission('s1m81');
const part = (x: number, y: number, kind: 'wheel' | 'cannon', facing = 0): BuildOp => ({ t: 'part', at: k(x, y), kind, facing });
const unpart = (x: number, y: number): BuildOp => ({ t: 'unpart', at: k(x, y) });
const cut = (ax: number, ay: number, bx: number, by: number): BuildOp => ({ t: 'cut', a: k(ax, ay), b: k(bx, by) });
/** The same rig, beam for beam and credit for credit, in so many steps. */
function short(ops: BuildOp[], s = state): readonly BuildOp[] {
  const out = shorten(s, 0, ops);
  expect(built(s, out)).toEqual(built(s, ops));
  return out;
}

describe('the steps of a build', () => {
  it('lose what was bought and taken off again, with everything that hung on it', () => {
    expect(short([part(-2, 2, 'wheel'), unpart(-2, 2), beam(-2, 2, -5, 5), part(-5, 5, 'wheel'), cut(-2, 2, -5, 5), beam(-2, -2, -5, -5)])).toEqual([beam(-2, -2, -5, -5)]);
  });
  it('lose all turns but the last, and all of them if it points as at first', () => {
    const at = (facing: number): BuildOp => part(0, -6, 'cannon', facing);
    expect(short([at(10), at(20), at(30)])).toEqual([at(30)]);
    expect(short([at(10), at(20), at(90)])).toEqual([]);
    expect(short([part(-2, 2, 'cannon', 5), part(-2, 2, 'cannon', 50), part(-2, 2, 'cannon', 5)])).toEqual([part(-2, 2, 'cannon', 5)]);
  });
  it('a given part that was moved to and fro costs nothing before and after', () => {
    const move = [unpart(0, -6), part(2, -2, 'cannon', 90), unpart(2, -2), part(0, -6, 'cannon', 90)];
    expect(built(state, move).credits).toBe(3000);
    expect(short([...move, ...move, ...move])).toEqual([unpart(0, -6), part(0, -6, 'cannon', 90)]);
    // Bought first, and the given one taken off later.
    expect(built(state, short([part(2, -2, 'cannon', 90), unpart(0, -6), unpart(2, -2), part(2, 2, 'cannon', 90)])).credits).toBe(3000);
  });
  it('a given beam that was taken off and bought again stays paid for', () => {
    const beamAgain = [cut(2, 2, 5, 5), beam(2, 2, 5, 5, 'timber')];
    expect(short([...beamAgain, part(5, 5, 'wheel'), ...beamAgain, part(5, 5, 'wheel')])).toEqual([...beamAgain, part(5, 5, 'wheel')]);
    // The device is paid for every time.
    expect(short([{ t: 'gear', to: 'jets' }, { t: 'gear', to: 'gyro' }, { t: 'gear', to: 'jets' }])).toHaveLength(3);
  });
  it('that are all needed, or not allowed, stay as they are', () => {
    const ops = [beam(-2, -2, -8, -6), split(-2, -2, -8, -6, -5, -4), beam(-5, -4, -5, -9)];
    expect(shorten(state, 0, ops)).toBe(ops);
    const bad = [unpart(9, 9)];
    expect(shorten(state, 0, bad)).toBe(bad);
  });
  it('work where parts have to stay', () => {
    const keep = mission('s1m82', { keep: true });
    expect(short([part(5, 5, 'wheel', 40), part(5, 5, 'wheel', 80), beam(2, 0, 5, 5), cut(2, 2, 5, 5), beam(2, 2, 5, 5), cut(2, 0, 5, 5)], keep).length).toBeLessThanOrEqual(5);
  });
});

/** Somebody who builds, takes off and builds again for a long time. */
function busy(rng: Rng, s: MatchState, steps: number): BuildOp[] {
  const draft = new Draft(s.rigs[0]!, buildRules(s)), ops: BuildOp[] = [];
  const pick = <T>(l: readonly T[]): T => l[rngRange(rng, 0, l.length - 1)]!;
  const go = (op: BuildOp): void => { if (ops.length < steps && !draft.try(op)) ops.push(op); };
  while (ops.length < steps) {
    const { beams, parts } = draft.rig, from = beams.length && rngFloat(rng) < 0.8 ? pick([pick(beams).a, pick(beams).b]) : k(pick([-2, 2]), pick([-2, 0, 2]));
    const roll = rngFloat(rng), some = beams.length ? pick(beams) : null;
    if (roll < 0.46) go({ t: 'beam', a: from, b: k(jointX(from) + rngRange(rng, -6, 6), jointY(from) + rngRange(rng, -6, 4)), mat: pick(['timber', 'steel', 'cable'] as const) });
    else if (roll < 0.55 && some) go({ t: 'cut', a: some.a, b: some.b });
    else if (roll < 0.62 && some) { const l = splitPoints(some.a, some.b, some.line); if (l.length) go({ t: 'split', a: some.a, b: some.b, at: pick(l) }); } else if (roll < 0.68 && some) go({ t: 'beam', a: some.a, b: some.b, mat: pick(['timber', 'steel', 'cable'] as const) });
    else if (roll < 0.8 && parts.length) go({ t: 'unpart', at: pick(parts).at });
    else go({ t: 'part', at: from, kind: pick(['wheel', 'cannon', 'bigwheel'] as const), facing: rngRange(rng, 0, 7) * 45 });
  }
  return ops;
}

it('a very long history gets hardly longer than the rig has beams, and stays the same rig for the same money', () => {
  const rng = makeRng(77);
  for (let i = 0; i < 2; i++) {
    const ops = short(busy(rng, state, 500)), rig = built(state, ops);
    expect(rig.beams.length).toBeGreaterThan(100);
    expect(ops.length, `history ${i}`).toBeLessThan(1.5 * (rig.beams.length + rig.parts.length));
  }
});
