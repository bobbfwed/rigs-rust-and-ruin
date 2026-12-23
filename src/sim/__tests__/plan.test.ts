import { describe, expect, it } from 'vitest';
import { COMBAT_TICKS, checkPlan, jointKey as k } from '../index';
import type { MatchState, Order, Plan } from '../index';
import { flatMatch, orders, plan } from './matchHelpers';

const GUN = k(0, -5);
const code = (s: MatchState, p: unknown, seat = 0): string => {
  const got = checkPlan(s, seat, p);
  return got.ok ? 'ok' : got.code;
};
const value = (s: MatchState, p: unknown): Plan => {
  const got = checkPlan(s, 0, p);
  if (!got.ok) throw new Error(got.code);
  return got.value;
};
const fire = (at: number, more: Partial<Extract<Order, { t: 'fire' }>> = {}): Order => ({ t: 'fire', at, part: GUN, angle: 40, power: 80, ...more });

describe('the check of a plan', () => {
  it('refuses junk without throwing', () => {
    const s = flatMatch();
    const junk: unknown[] = [undefined, null, 5, 'x', [], {}, { build: [] }, { build: [], orders: 'no' }, { build: [null], orders: [] }, { build: [], orders: [{ t: 'fire', at: NaN }] },
      { build: [{ t: 'beam', a: 'a', b: 1, mat: 'steel' }], orders: [] }, { build: [{ t: 'toString' }], orders: [] }, { build: [], orders: [{ t: 'drive', at: 0, len: 10, dir: 0 }] }];
    for (const j of junk) expect(code(s, j), JSON.stringify(j)).toBe('BAD_PLAN');
    expect(code(s, orders(), 9)).toBe('OUT');
    expect(code(s, { build: [], orders: Array(5000).fill(fire(1)) })).toBe('PLAN_TOO_LONG');
  });

  it('keeps only the known fields, in whole ticks and in order of time', () => {
    const s = flatMatch();
    const got = value(s, { build: [], orders: [{ ...fire(600.4), evil: 1 }, { t: 'drive', at: 10.2, len: 99.7, dir: 1 }], pick: 3 });
    expect(got).toEqual({ build: [], orders: [{ t: 'drive', at: 10, len: 100, dir: 1 }, fire(600)] });
  });

  it('refuses a plan whose building is not allowed', () => {
    expect(code(flatMatch(), plan([{ t: 'cut', a: 1, b: 2 }]))).toBe('NO_BEAM');
  });

  it('keeps every order within the twenty seconds and its numbers within bounds', () => {
    const s = flatMatch();
    expect(code(s, orders(fire(COMBAT_TICKS)))).toBe('BAD_PLAN');
    expect(code(s, orders(fire(-1)))).toBe('BAD_PLAN');
    expect(value(s, orders({ t: 'drive', at: 1000, len: 900, dir: 1 })).orders[0]).toMatchObject({ len: 200 });
    expect(value(s, orders(fire(5, { power: 900, fuse: 1e5 }))).orders[0]).toMatchObject({ power: 100, fuse: 600 });
  });

  it('refuses bars that overlap, shots faster than the gun loads, and a second overcharge', () => {
    const s = flatMatch();
    expect(code(s, orders({ t: 'drive', at: 0, len: 100, dir: 1 }, { t: 'drive', at: 50, len: 100, dir: -1 }))).toBe('OVERLAP');
    expect(code(s, orders({ t: 'drive', at: 0, len: 100, dir: 1 }, { t: 'brace', at: 50, len: 100 }))).toBe('ok');
    expect(code(s, orders({ t: 'brace', at: 0, len: 100 }, { t: 'brace', at: 50, len: 100 }))).toBe('OVERLAP');
    expect(code(s, orders({ t: 'drive', at: 0, len: 200, dir: 1 }, { t: 'brace', at: 20, len: 40 }, { t: 'drive', at: 100, len: 60, dir: 1 }))).toBe('OVERLAP');
    expect(code(s, orders({ t: 'drive', at: 0, len: 100, dir: 1 }, { t: 'brace', at: 100, len: 100 }))).toBe('ok');
    expect(code(s, orders(fire(0), fire(100)))).toBe('RELOAD');
    expect(code(s, orders(fire(0), fire(240)))).toBe('ok');
    expect(code(s, orders({ t: 'hop', at: 0, angle: 90, power: 50 }, { t: 'hop', at: 60, angle: 90, power: 50 }))).toBe('RELOAD');
    expect(code(s, orders({ t: 'overcharge', at: 0, angle: 90 }, { t: 'overcharge', at: 900, angle: 90 }))).toBe('ONCE');
  });

  it('leaves out orders for a gun that is gone, and says so', () => {
    const got = checkPlan(flatMatch(), 0, plan([{ t: 'unpart', at: GUN }], fire(0), { t: 'brace', at: 0, len: 60 }));
    expect(got).toMatchObject({ ok: true, value: { orders: [{ t: 'brace', at: 0, len: 60 }] }, notes: ['Orders for a part that is gone were left out.'] });
  });

  it('turns a gun only as far as its arc allows, and says so', () => {
    const got = checkPlan(flatMatch(), 0, orders(fire(0, { angle: 180 })));
    // The first gun faces 40 degrees and turns 60 to each side.
    expect(got).toMatchObject({ ok: true, value: { orders: [{ angle: 100 }] } });
    expect(got.ok && got.notes).toHaveLength(1);
  });

  it('accepts the empty plan of a player who is out, and nothing else from them', () => {
    const s = flatMatch([150, 350, 550]);
    Object.assign(s.rigs[0]!, { alive: false, core: 0, beams: [], parts: [], outRound: 1 });
    expect(checkPlan(s, 0, { build: [], orders: [], pick: 2 })).toEqual({ ok: true, value: { build: [], orders: [] }, notes: [] });
    expect(code(s, orders(fire(0)))).toBe('OUT');
  });
});
