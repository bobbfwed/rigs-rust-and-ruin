import { describe, expect, it } from 'vitest';
import { GAME_MAPS, applyBuild, checkPlan, createMatch, finishCombat, hashState, rehearse, seesNow, startCombat, stepCombat, whereabouts } from '../../sim/index';
import type { MatchState } from '../../sim/index';
import { botPlan, planSteps } from '../simple';
import type { SimpleLevel } from '../simple';

const LEVELS: readonly SimpleLevel[] = ['easy', 'medium', 'hard'];

function play(s: MatchState, rounds: number, each?: (s: MatchState) => void): MatchState {
  while (!s.over && s.round <= rounds) {
    each?.(s);
    const c = startCombat(s, s.rigs.map((r) => (r.alive ? botPlan(s, r.seat, LEVELS[r.seat % 3]!) : null)));
    while (!c.done) stepCombat(c);
    s = finishCombat(c);
  }
  return s;
}

describe('the simple bot', () => {
  it('always hands in a legal plan that does something, the same one for the same state', () => {
    for (const map of GAME_MAPS) {
      play(createMatch({ map: map.id, seed: 11, seats: 2 }), map.id === 'shelf' || map.id === 'quarry' ? 2 : 1, (s) => {
        for (const r of s.rigs) {
          if (!r.alive) continue;
          const plan = botPlan(s, r.seat, 'medium');
          const checked = checkPlan(s, r.seat, plan);
          expect(checked.ok && checked.value).toEqual(plan);
          expect(plan.orders.length).toBeGreaterThan(0);
          expect(botPlan(JSON.parse(JSON.stringify(s)) as MatchState, r.seat, 'medium')).toEqual(plan);
        }
      });
    }
  }, 120000);

  it('is empty for a rig that is out', () => {
    const s = createMatch({ map: 'terraces', seed: 1, seats: 2 });
    s.rigs[0]!.alive = false;
    expect(botPlan(s, 0, 'hard')).toEqual({ build: [], orders: [] });
  });

  it('does not use what it cannot see: an unseen rig may be anywhere and look like anything', () => {
    const s = createMatch({ map: 'longgorge', seed: 2, seats: 2 });
    s.crates = [];
    expect(seesNow(s, 0, 1)).toBe(false);
    expect(whereabouts(s, 0)).toEqual([]);
    const plan = botPlan(s, 0, 'hard');
    const other = JSON.parse(JSON.stringify(s)) as MatchState;
    // Shifted a little, so that it stays out of sight, and stripped bare.
    Object.assign(other.rigs[1]!, { x: other.rigs[1]!.x + (other.rigs[1]!.x > other.rigs[0]!.x ? 150 : -150), beams: [], parts: [], core: 0.1, credits: 9 });
    expect(seesNow(other, 0, 1)).toBe(false);
    expect(botPlan(other, 0, 'hard')).toEqual(plan);
  });

  it('moves out of the ruin, alive', () => {
    const s = createMatch({ map: 'longgorge', seed: 4, seats: 2 });
    const me = s.rigs[0]!;
    const right = me.x < 2500;
    s.ruin = { kind: 'storm', left: 0, right: 99999, floor: 99999, next: { left: right ? me.x + 200 : 0, right: right ? 99999 : me.x - 200, floor: 99999 } };
    const run = rehearse(s, 0, botPlan(s, 0, 'medium'))!;
    expect(run.alive).toBe(true);
    expect((run.x[run.ticks]! - me.x) * (right ? 1 : -1)).toBeGreaterThan(200);
  });

  it('builds a rig that grows from round to round', () => {
    let s = createMatch({ map: 'terraces', seed: 3, seats: 2 });
    const start = s.rigs[0]!.beams.length;
    for (let r = 1; r <= 4 && !s.over; r++) s = play(s, r);
    const alive = s.rigs.filter((r) => r.alive);
    const next = applyBuild({ ...s, over: false }, alive[0]!.seat, botPlan({ ...s, over: false }, alive[0]!.seat, 'medium').build);
    expect(next.ok && next.value.beams.length).toBeGreaterThan(start);
  });

  it('plays a whole match to its end, the same way twice', () => {
    const a = play(createMatch({ map: 'shelf', seed: 21, seats: 2 }), 99);
    expect(a.over).toBe(true);
    expect(a.rigs.filter((r) => r.alive).length).toBeLessThanOrEqual(1);
    expect(hashState(play(createMatch({ map: 'shelf', seed: 21, seats: 2 }), 99))).toBe(hashState(a));
  }, 120000);
});

describe('a plan made in steps', () => {
  it('is the same plan, also when two bots think by turns', () => {
    const s = play(createMatch({ map: 'shelf', seed: 9, seats: 4 }), 2);
    const seats = s.rigs.filter((r) => r.alive).map((r) => r.seat).slice(0, 2);
    const at = seats.map((seat) => planSteps(s, seat, 'medium'));
    const plans = seats.map((): unknown => null);
    let steps = 0;
    while (plans.some((p) => p === null)) {
      at.forEach((g, i) => {
        if (plans[i] !== null) return;
        const n = g.next();
        steps++;
        if (n.done) plans[i] = n.value;
      });
    }
    expect(steps).toBeGreaterThan(20);
    expect(plans).toEqual(seats.map((seat) => botPlan(s, seat, 'medium')));
  }, 60000);
});
