// The payout of a match: what a round pays is multiplied, everything else is not.
import { describe, expect, it } from 'vitest';
import { CARRY_ROUNDS, CRATE_WORTH, INCOME_START, INCOME_STEP, PAYOUTS, SALVAGE, createMatch, finishCombat, hashState, incomeForecast, jointKey as k, roundPay, startCombat, stepCombat } from '../index';
import type { BuildOp, MatchState } from '../index';
import { DAMAGE_PAY, DAMAGE_PAY_MAX, shellIndex } from '../constants';
import { rigWorth } from '../build';
import { launch } from '../physics';
import { built, fight, flatMatch, orders } from './matchHelpers';

const paid = (s: MatchState, payout: number): MatchState => (payout === 1 ? s : { ...s, payout });

/** A battle in which `n` shells come down on seat 1, sent by seat 0. */
function shelled(s: MatchState, n: number): MatchState {
  const c = startCombat(s, [null, orders({ t: 'brace', at: 0, len: 60 + n * 30 })]);
  while (!c.done) {
    if (c.tick >= 30 && c.tick % 30 === 0 && c.tick < 30 + n * 30) { const w = c.world, core = w.rigCore[c.rigOf[1]!]!; launch(w, shellIndex('mortar'), w.jx[core]!, w.jy[core]! - 160, 0, 500, c.rigOf[0]!, 0); }
    stepCombat(c);
  }
  return finishCombat(c);
}

describe('the payout', () => {
  it('multiplies the pay of every round, in whole credits', () => {
    expect(PAYOUTS).toEqual([0.5, 1, 1.5, 2, 3]);
    for (const payout of PAYOUTS) for (const round of [1, 2, 5, 9]) {
      const usual = INCOME_START + INCOME_STEP * (round - 1);
      expect(roundPay(paid(flatMatch([150, 550], round), payout))).toBe(usual * payout);
      expect(incomeForecast(paid(flatMatch([150, 550], round), payout), 0)).toMatchObject({ base: usual * payout, balance: 0, carry: CARRY_ROUNDS * usual * payout });
    }
  });

  it('multiplies what may be saved up, but not the money of the start', () => {
    for (const payout of PAYOUTS) {
      const s = paid(flatMatch([150, 550], 1, 5000), payout);
      expect(s.rigs[0]!.credits).toBe(5000);
      const r = fight(s, [null, null]).after.rigs[0]!;
      expect(r.credits).toBe((CARRY_ROUNDS + 1) * INCOME_START * payout);
    }
    const starts = PAYOUTS.map((payout) => createMatch({ map: 'quarry', seed: 4, seats: 6, payout }).rigs.map((r) => [r.credits, r.extra]));
    for (const s of starts) expect(s).toEqual(starts[1]);
  });

  it('multiplies the pay for damage and its limit, but not the scrap', () => {
    const plain = flatMatch([150, 550], 6);
    for (const n of [1, 6]) {
      const dealt = shelled(plain, n).rigs[0]!.damageDealt;
      expect(dealt).toBeGreaterThan(20);
      for (const payout of PAYOUTS) {
        const after = shelled(paid(plain, payout), n);
        const base = roundPay(paid(plain, payout));
        expect(after.rigs[0]!.damageDealt).toBe(dealt);
        // (`damageDealt` is a rounded sum; the pay comes from the exact one.)
        const want = Math.min(DAMAGE_PAY_MAX * base, DAMAGE_PAY * dealt * payout);
        expect(Math.abs(after.rigs[0]!.earned!.damage - want), `${payout}`).toBeLessThanOrEqual(1);
        const was = plain.rigs[1]!, is = after.rigs[1]!;
        if (is.alive) expect(Math.abs(is.earned!.scrap - (rigWorth(was) - rigWorth(is)) * SALVAGE)).toBeLessThanOrEqual(1);
        expect(is.earned?.scrap).toBe(shelled(plain, n).rigs[1]!.earned?.scrap);
      }
    }
  }, 30000);

  it('multiplies the worth of the crates, at the start and later, and it is what the finder gets', () => {
    for (const payout of PAYOUTS) {
      const s = createMatch({ map: 'quarry', seed: 6, seats: 4, payout });
      expect(s.crates!.length).toBeGreaterThan(0);
      for (const c of [...s.crates!, ...fight(s, []).after.crates!]) expect(c.worth).toBe(CRATE_WORTH * payout);
      const f = paid(flatMatch(), payout);
      f.crates = [{ x: 330, y: 670, worth: CRATE_WORTH * payout }];
      expect(fight(f, [orders({ t: 'drive', at: 10, len: 110, dir: 1 }), null]).after.rigs[0]!.earned!.crates).toBe(CRATE_WORTH * payout);
    }
  });

  it('multiplies the extra for a weak rig and the upkeep of a heavy one', () => {
    const plain = flatMatch([150, 550, 1000], 4, 3000);
    const steel = (ax: number, ay: number, bx: number, by: number): BuildOp => ({ t: 'beam', a: k(ax, ay), b: k(bx, by), mat: 'steel' });
    plain.rigs[0] = { ...built(plain, 0, [steel(0, -5, 0, -15), steel(0, -5, 6, -13), steel(0, -5, -6, -13), steel(2, -4, 8, -10), { t: 'part', at: k(0, -15), kind: 'railgun', facing: 0 }]), credits: 0 };
    const usual = incomeForecast(plain, 1).balance, upkeep = incomeForecast(plain, 0).balance;
    expect(usual).toBeGreaterThan(0);
    expect(upkeep).toBeLessThan(0);
    for (const payout of PAYOUTS) {
      const s = paid(plain, payout);
      expect(Math.abs(incomeForecast(s, 1).balance - usual * payout)).toBeLessThanOrEqual(2);
      expect(Math.abs(incomeForecast(s, 0).balance - upkeep * payout)).toBeLessThanOrEqual(2);
      const after = fight(s, []).after;
      for (const r of after.rigs) expect(r.earned).toMatchObject({ base: incomeForecast(s, r.seat).base, balance: incomeForecast(s, r.seat).balance });
    }
  });

  it('is in the hash of the state, and one that does not exist is refused', () => {
    expect(new Set(PAYOUTS.map((payout) => hashState(createMatch({ map: 'quarry', seed: 4, seats: 2, payout })))).size).toBe(PAYOUTS.length);
    for (const payout of [0, -1, 4, NaN, Infinity, '2', null]) expect(() => createMatch({ map: 'quarry', seed: 4, seats: 2, payout: payout as never }), String(payout)).toThrow();
  });
});
