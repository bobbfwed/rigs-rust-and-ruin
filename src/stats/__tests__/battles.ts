// Whole matches of bots for the tests, with a look at every tick.

import { LiveBot } from '../../bots/live';
import { botPlan } from '../../bots/plan';
import { createMatch, finishCombat, giveLive, startCombat, stepCombat } from '../../sim/index';
import type { Combat, MatchSetup, MatchState } from '../../sim/index';

export interface Watcher { begin(c: Combat): void; tick(c: Combat): void; end(c: Combat, after: MatchState): void }

export function playMatch(setup: MatchSetup, rounds: number, look?: Watcher): MatchState {
  let s = createMatch(setup);
  for (let n = 0; n < rounds && !s.over; n++) {
    const c = startCombat(s, s.rigs.map(r => (r.alive ? botPlan(s, r.seat, 'hard') : null)));
    const bots = s.live ? s.rigs.flatMap(r => (r.alive ? [new LiveBot(r.seat, 'hard')] : [])) : [];
    look?.begin(c);
    while (!c.done) {
      for (const b of bots) for (const act of b.think(c)) giveLive(c, { tick: c.tick, seat: b.seat, act });
      stepCombat(c);
      look?.tick(c);
    }
    s = finishCombat(c);
    look?.end(c, s);
  }
  return s;
}
