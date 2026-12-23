// The bots' plans are made in the background, a little at a time, and stay secret until the reveal.
import { describe, expect, it } from 'vitest';
import type { Plan } from '../../sim/types';
import type { BotLevel } from '../botLevels';
import { fakeRules } from '../fakeRules';
import type { GameRules } from '../rules';
import type { ManualScheduler } from './helpers';
import { join, newLobby, planOf, settle, table, tok, until } from './helpers';

/** Rules whose bots need `steps` steps of `ms` each for a plan. Notes who planned, and the longest time in one go. */
function thinkers(steps: number, ms: number): { rules: GameRules; workClock: () => number; made: string[]; at: (s: ManualScheduler) => void; longest: () => number } {
  let work = 0;
  let sched: ManualScheduler | null = null;
  let turn = -1;
  let began = 0;
  let longest = 0;
  const made: string[] = [];
  const rules = {
    ...fakeRules,
    *planSteps(state: Parameters<GameRules['botPlan']>[0], seat: number, level: BotLevel): Generator<void, Plan> {
      for (let i = 0; i < steps; i++) {
        // (Everything between two moves of the test's clock is one task of the page.)
        if (sched && sched.t !== turn) { turn = sched.t; began = work; }
        work += ms;
        longest = Math.max(longest, work - began);
        yield;
      }
      made.push(`${state.round}:${seat}:${level}`);
      return fakeRules.botPlan(state, seat, level);
    },
  } as unknown as GameRules;
  return { rules, workClock: () => work, made, at: (s): void => { sched = s; }, longest: () => longest };
}

async function withBots(bots: number, t: ReturnType<typeof thinkers>, planMs = 0): ReturnType<typeof newLobby> {
  const l = await newLobby({ rules: t.rules, workClock: t.workClock, settings: { playerCount: bots + 1, planMs } });
  t.at(l.sched);
  for (let i = 1; i <= bots; i++) await l.me.setSeat(i, 'bot', 'hard');
  expect(await l.me.start()).toEqual({ ok: true });
  return l;
}

describe('the bots of a room', () => {
  it('plan while the player does, one after the other, and the battle begins at once', async () => {
    const t = thinkers(50, 4);
    const l = await withBots(7, t);
    await l.sched.advance(10_000);
    expect(t.made).toEqual([1, 2, 3, 4, 5, 6, 7].map(i => `1:${i}:hard`));
    expect(t.longest()).toBeLessThanOrEqual(12);
    expect(l.sched.pending).toBe(0);
    expect(JSON.stringify(l.host.room)).not.toContain('"orders"');
    await l.me.setReady(true, planOf(1));
    expect(l.host.room.phase).toBe('battle');
    expect(l.host.room.battle!.plans).toEqual([planOf(1), ...[1, 2, 3, 4, 5, 6, 7].map(i => fakeRules.botPlan(l.host.room.match!, i, 'hard'))]);
    expect(t.made).toHaveLength(7);
  });

  it('are waited for if the player is quicker, without a long stop, and plan the same', async () => {
    const t = thinkers(50, 10);
    const l = await withBots(7, t);
    await l.me.setReady(true, planOf(1));
    expect(l.host.room.phase).toBe('planning');
    expect(JSON.stringify(l.host.room)).not.toContain('"orders"');
    await until(l.host, l.sched, r => r.phase === 'battle');
    expect(t.longest()).toBeLessThanOrEqual(80);
    expect(l.host.room.battle!.plans.slice(1)).toEqual([1, 2, 3, 4, 5, 6, 7].map(i => fakeRules.botPlan(l.host.room.match!, i, 'hard')));
    // The next round goes the same way.
    await until(l.host, l.sched, r => r.phase === 'planning' && r.match!.round === 2);
    await l.me.setReady(true, planOf(2));
    await until(l.host, l.sched, r => r.phase === 'battle');
    expect(t.made).toHaveLength(14);
  });

  it('are waited for when the time is up, too', async () => {
    const t = thinkers(4000, 60); // more than they get done in the 90 seconds of round 1
    const l = await withBots(3, t, 45_000);
    l.me.setDraft(planOf(5));
    await settle();
    const began = l.sched.t;
    await l.sched.advance(90_500);
    expect(l.host.room.phase).toBe('planning');
    await until(l.host, l.sched, r => r.phase === 'battle');
    expect(l.sched.t - began).toBeGreaterThan(90_500);
    expect(t.longest()).toBeLessThanOrEqual(120);
    expect(l.host.room.battle!.plans[0]).toEqual(planOf(5));
    expect(l.host.room.battle!.plans[3]).toEqual(fakeRules.botPlan(l.host.room.match!, 3, 'hard'));
  });

  it('stand in for a player who is away, but not for one who is there or has sent a plan', async () => {
    const t = thinkers(20, 4);
    const l = await table(4, { planMs: 0 }, { rules: t.rules, workClock: t.workClock });
    const [bea, cy, dee] = l.p;
    cy!.client.setDraft(planOf(33));
    await settle();
    await l.sched.advance(5000);
    expect(t.made).toEqual([]);
    bea!.clientEnd.close();
    cy!.clientEnd.close();
    await settle();
    await l.sched.advance(5000);
    expect(t.made).toHaveLength(1);
    expect(t.made[0]).toMatch(/^1:1:/);
    // Nobody hears of the plan made for Bea, not even Bea.
    const again = join(l.host, 'Bea', tok('bea'));
    await settle();
    for (const j of [dee!, again]) expect(j.heard.join()).not.toMatch(/"orders"/);
    expect(again.client.draft).toBeNull();
    again.clientEnd.close();
    await settle();
    await dee!.client.setReady(true, planOf(4));
    await l.me.setReady(true, planOf(1));
    await until(l.host, l.sched, r => r.phase === 'battle', 200_000);
    const { battle, match } = l.host.room;
    expect(battle!.plans[1]).toEqual(fakeRules.botPlan(match!, 1, 'medium'));
    expect(battle!.plans[2]).toEqual(planOf(33));
  });

  it('stop when the room closes', async () => {
    const t = thinkers(1000, 4);
    const l = await withBots(7, t);
    await l.sched.advance(100);
    l.host.dispose();
    const made = t.made.length;
    await l.sched.advance(60_000);
    expect(t.made).toHaveLength(made);
  });
});
