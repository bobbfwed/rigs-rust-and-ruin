// What a player may see in a battle: never more than the own team does.
import { describe, expect, it } from 'vitest';
import { createMatch, startCombat, stepCombat } from '../../sim/index';
import { Eyes } from '../eyes';

describe('somebody who was knocked out while the team goes on', () => {
  it('sees what the team sees, and nothing more', () => {
    const s = createMatch({ map: 'terraces', seed: 7, seats: 6, teams: [0, 1, 0, 1, 0, 1] });
    s.round = 3;
    s.rigs[0]!.alive = false;
    const c = startCombat(s, s.rigs.map(() => null));
    for (let i = 0; i < 5; i++) stepCombat(c);
    const w = c.world, out = new Eyes(), mate = new Eyes();
    out.look(c, 0);
    mate.look(c, 2);
    const seen = (e: Eyes): string => { let t = ''; for (let x = 100; x < w.terrain!.w * 4; x += 100) for (const y of [300, 900, 1500]) t += e.spot(x, y) ? 1 : 0; return t; };
    expect(out.all).toBe(false);
    expect(seen(mate)).toContain('0');
    // (The mate may also see where the own shells are; there are none yet.)
    expect(seen(out)).toBe(seen(mate));
  });
});
