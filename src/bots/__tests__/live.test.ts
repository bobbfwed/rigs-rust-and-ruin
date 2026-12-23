// The computer player of a live round: it plays by the rules, uses only what it sees, and gets something done.
import { describe, expect, it } from 'vitest';
import { GAME_MAPS, combatTicks, createMatch, finishCombat, giveLive, hashState, readLive, seesNow, startCombat, stepCombat } from '../../sim/index';
import type { Combat, LiveAct, MatchState } from '../../sim/index';
import { LiveBot } from '../live';
import { botPlan } from '../plan';
import type { BotLevel } from '../plan';

/** Plays a round with a bot of a level in every seat. */
function round(s: MatchState, level: BotLevel, each?: (c: Combat, seat: number, acts: LiveAct[]) => void): { c: Combat; after: MatchState } {
  const c = startCombat(s, s.rigs.map((r) => (r.alive ? botPlan(s, r.seat, level) : null)));
  const bots = s.rigs.map((r) => new LiveBot(r.seat, level));
  while (!c.done) {
    for (const b of bots) {
      const acts = b.think(c);
      each?.(c, b.seat, acts);
      for (const act of acts) giveLive(c, { tick: c.tick, seat: b.seat, act });
    }
    stepCombat(c);
  }
  return { c, after: finishCombat(c) };
}

describe('a live bot', () => {
  it('sends only proper acts, not too many, moves, shoots at whom it sees, and does the same again', () => {
    let fired = 0;
    let blind = 0;
    let moved = 0;
    for (const map of GAME_MAPS.slice(0, 2)) {
      const s = createMatch({ map: map.id, seed: 4, seats: 4, live: true });
      let acts = 0;
      const { c, after } = round(s, 'medium', (b, seat, list) => {
        acts += list.length;
        for (const a of list) {
          expect(readLive(a)).toEqual(a);
          if (a.t !== 'fire') continue;
          fired++;
          if (!s.rigs.some((r) => r.seat !== seat && b.lostAt[r.seat]! < 0 && seesNow(b, seat, r.seat))) blind++;
        }
      });
      expect(acts / 4 / (combatTicks(s) / 60)).toBeLessThan(3);
      moved += c.runs.filter((r) => r.furthest > 300).length;
      expect(hashState(round(JSON.parse(JSON.stringify(s)) as MatchState, 'medium').after)).toBe(hashState(after));
    }
    expect(moved).toBeGreaterThan(4);
    expect(fired).toBeGreaterThan(10);
    // Now and then it fires into the dark, to be found.
    expect(blind).toBeLessThan(fired / 2);
  }, 60000);

  it('only builds in its plan', () => {
    const s = createMatch({ map: 'quarry', seed: 4, seats: 2, live: true });
    const plan = botPlan(s, 0, 'hard');
    expect(plan.orders).toEqual([]);
    expect(plan.build.length).toBeGreaterThan(0);
  });

  it('sits still in a planned round', () => {
    const s = createMatch({ map: 'quarry', seed: 4, seats: 2 });
    const c = startCombat(s, [null, null]);
    expect(new LiveBot(0, 'hard').think(c)).toEqual([]);
  });

  it('does not shoot at its team, nor through it', () => {
    const s = createMatch({ map: 'terraces', seed: 6, seats: 4, live: true, teams: [0, 0, 1, 1] });
    let hits = 0;
    const { c } = round(s, 'hard', (b, seat) => {
      if (seat !== 0) return; // once per tick
      const w = b.world;
      for (let e = 0; e < w.nev; e++) if (w.events[e * 8] === 6 && w.events[e * 8 + 6]! >= 0 && w.events[e * 8 + 6] !== w.events[e * 8 + 3] && w.rigTeam[w.events[e * 8 + 6]!] === w.rigTeam[w.events[e * 8 + 3]!]) hits++;
    });
    expect(c.done).toBe(true);
    expect(hits).toBeLessThan(3);
  }, 60000);
});
