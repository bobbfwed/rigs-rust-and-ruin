// Two rigs that push against each other are drawn against each other, not inside each other, although the own one is ahead.
import { describe, expect, it } from 'vitest';
import { aheadOf, companyOf, createMatch, giveLive, startCombat, stepAhead, stepCombat, takeOver } from '../../../sim/index';
import { Shown } from '../shown';

describe('a rig that pushes another one', () => {
  for (const lead of [12, 40]) it(`is drawn ${lead} ticks ahead as close to it as it really gets`, () => {
    const s = createMatch({ map: 'terraces', seed: 5, seats: 2, live: true });
    s.rigs[1]!.x = s.rigs[0]!.x + 190; s.rigs[1]!.y = s.rigs[0]!.y;
    const real = startCombat(s, []), shown = new Shown(real, 0);
    let c = aheadOf(real, 0, companyOf(real, null, 0))!, seats = '';
    const go = (to: number): void => { while (c.tick < to) { if (c.tick === 30) giveLive(c, { tick: 30, seat: 0, act: { t: 'drive', dir: 1 } }); stepAhead(c); } };
    go(lead); shown.begin(c);
    const w = shown.view.world, gap = (o: typeof w): number => o.jx[o.rigCore[1]!]! - o.jx[o.rigCore[0]!]!;
    let really = Infinity, drawn = Infinity, met = false;
    for (let t = 0; t < 600; t++) {
      if (t === 30) giveLive(real, { tick: t, seat: 0, act: { t: 'drive', dir: 1 } });
      stepCombat(real); shown.take();
      if (t % 3 === 0) {
        const near = companyOf(real, c, 0);
        if (near.join() !== seats) { seats = near.join(); c = aheadOf(real, 0, near)!; } else takeOver(c, real);
        shown.back(); go(t + 1 + lead); shown.again(c);
      } else go(t + 1 + lead);
      shown.tick();
      met ||= seats === '0,1';
      really = Math.min(really, gap(real.world)); drawn = Math.min(drawn, gap(w));
    }
    expect(met).toBe(true);
    expect(drawn).toBeGreaterThan(really - 12);
  });
});
