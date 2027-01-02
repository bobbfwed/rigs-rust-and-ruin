import { describe, expect, it } from 'vitest';
import { combatDone, finishCombat, startCombat, stepCombat } from '../../../sim/index';
import { heardText, incomeText, listOf, outText, summarize } from '../report';
import { testMatch } from './helpers';

describe('the summary of a battle', () => {
  it('says what everyone lost and earned, and who knocked whom out', () => {
    const before = testMatch(3);
    const built = before.rigs.map(r => ({ ...r, credits: 100 }));
    const after = structuredClone(before);
    after.rigs[0] = { ...after.rigs[0]!, core: 0.6, credits: 480, damageDealt: 130, earned: { base: 200, balance: 40, damage: 65, scrap: 0, crates: 75 }, beams: after.rigs[0]!.beams.slice(2) };
    after.rigs[1] = { ...after.rigs[1]!, alive: false, core: 0, outRound: 1, out: { how: 'shot', by: 0 } };
    const r = summarize(before, built, after);
    expect(r[0]).toMatchObject({ seat: 0, dealt: 130, beamsLost: 2, income: 380, out: null, coreAfter: 0.6 });
    expect(incomeText(r[0]!.earned!)).toBe('+200 for the round, +65 for damage done, +75 from crates, +40 because your rig is small.');
    const out = r.find(x => x.seat === 1)!.out!;
    expect(outText(out, s => ['Ann', 'Bea', 'Cy'][s]!)).toBe('Knocked out by Ann');
    expect(outText({ how: 'fall', by: -1 }, () => '')).toBe('Fell off the map');
  });
  it('says from where shots were heard', () => {
    expect(heardText([])).toBe('');
    expect(heardText([{ dir: 1, up: 0, far: 2 }])).toBe('You heard shots from the east, far away.');
    expect(heardText([{ dir: 1, up: 0, far: 1 }, { dir: 1, up: 0, far: 3 }])).toBe('You heard shots from the east, not far off and very far away.');
    expect(heardText([{ dir: -1, up: 1, far: 1 }, { dir: 1, up: 0, far: 3 }])).toBe('You heard shots from the west and high up, not far off; from the east, very far away.');
  });
  it('lists names in a few words', () => {
    expect([['A'], ['A', 'B'], ['A', 'B', 'C'], ['A', 'B', 'C', 'D', 'E']].map(listOf)).toEqual(['A', 'A and B', 'A, B, and C', 'A, B, and 3 more']);
  });
  it('tells a rig pulled out of a hole from one hauled back onto the map', () => {
    const before = testMatch(3);
    const built = before.rigs.map(r => ({ ...r }));
    const after = structuredClone(before);
    after.rigs[0] = { ...after.rigs[0]!, x: after.rigs[0]!.x + 150, winched: true };
    after.rigs[1] = { ...after.rigs[1]!, core: 0.8, winched: true };
    const r = summarize(before, built, after);
    expect([0, 1, 2].map(s => r.find(x => x.seat === s)!.winched)).toEqual(['stuck', 'fell', null]);
  });
  it('works on a real battle: money that came in is what the rules gave', () => {
    const before = testMatch(2);
    // (What is above the savings limit is gone after the round.)
    for (const r of before.rigs) r.credits = 100;
    const c = startCombat(before, [null, null]);
    while (!combatDone(c)) stepCombat(c);
    const after = finishCombat(c);
    const r = summarize(before, c.rigs, after);
    expect(r).toHaveLength(2);
    for (const x of r) expect(x.income).toBe(after.rigs[x.seat]!.credits - before.rigs[x.seat]!.credits);
  });
});
