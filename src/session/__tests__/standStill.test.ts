// A solo battle that stands still because its page was hidden: nothing runs, nobody thinks, and afterwards it is the
// very battle it would have been without the pause.

import { describe, expect, it } from 'vitest';
import type { MatchState } from '../../sim/types';
import { MAX_BATTLE_TICKS, runBattle } from '../rules';
import type { GameRules } from '../rules';
import { fakeRules } from '../fakeRules';
import { gameRules } from '../gameRules';
import type { FakeBattle } from '../fakeRules';
import type { LiveAct } from '../../sim/types';
import type { Table } from './helpers';
import { must, settle, table, until } from './helpers';

const HOUR = 60 * 60_000;

/** Ann alone against bots, in the first battle. */
async function battle(live: boolean, rules: GameRules = fakeRules as never, seats = 3): Promise<Table> {
  const t = await table(1, { playerCount: seats, planMs: 0, live }, { start: false, rules });
  for (let i = 1; i < seats; i++) must(await t.me.setSeat(i, 'bot', 'medium'));
  must(await t.me.start());
  void t.me.setReady(true, { build: [], orders: [] });
  for (let i = 0; i < 400 && t.host.room.phase !== 'battle'; i++) { await t.sched.advance(50); await new Promise(r => setTimeout(r, 0)); }
  expect(t.host.room.phase).toBe('battle');
  return t;
}
/** To this time of the battle (ms). */
const to = (t: Table, ms: number): Promise<void> => t.sched.advance(t.host.room.battle!.at + ms - t.sched.t);

describe('a solo battle that stands still', () => {
  for (const live of [true, false]) {
    it(`stops at once and goes on from the same tick (${live ? 'live' : 'planned'})`, async () => {
      const t = await battle(live);
      await to(t, 1_230);
      const at = t.runner.ticks, behind = t.runner.behind;
      expect(at).toBeGreaterThan(50);
      expect(t.host.setPaused(true)).toBe(true);
      await settle();
      expect(t.me.room).toMatchObject({ phase: 'battle', paused: true });
      const idle = t.sched.pending;
      await t.sched.advance(HOUR);
      t.runner.pump();
      expect(t.runner.ticks).toBe(at);
      expect(t.runner.behind).toBe(Math.min(1, behind));
      expect(t.sched.pending).toBeLessThanOrEqual(idle); // nothing ticks along in the background
      expect(t.host.setPaused(false)).toBe(true);
      await settle();
      t.runner.pump();
      expect(t.runner.ticks - at).toBeLessThanOrEqual(1); // no catching up
      await t.sched.advance(1000);
      expect(Math.abs(t.runner.ticks - at - 60)).toBeLessThanOrEqual(13); // (these pages step every 200 ms)
      await until(t.host, t.sched, r => r.phase === 'planning' && r.match!.round === 2);
    });
  }

  it('leaves auto-upright as the player has set it: that is a switch, no finger holds it', async () => {
    const t = await battle(true);
    await to(t, 1000);
    t.me.act({ t: 'auto', on: false });
    t.me.act({ t: 'level', on: true });
    await t.sched.advance(400);
    t.host.setPaused(true);
    await settle();
    t.host.setPaused(false);
    await settle();
    expect(t.host.room.battle!.live.map(i => i.act)).toEqual([{ t: 'auto', on: false }, { t: 'level', on: true }, { t: 'level', on: false }]);
  });

  it('a page that was far behind when it was hidden does not catch up afterwards', async () => {
    const t = await battle(true);
    await to(t, 1000);
    const at = t.runner.ticks;
    t.sched.t += 4000; // the page did not run
    t.host.setPaused(true);
    await settle();
    await t.sched.advance(HOUR);
    t.host.setPaused(false);
    await settle();
    t.runner.pump();
    expect(t.runner.ticks - at).toBeLessThanOrEqual(2);
    expect(t.runner.behind).toBeLessThan(2);
  });

  it('lets go of what the player held, takes nothing while it stands, and stamps the next act right after', async () => {
    const t = await battle(true);
    await to(t, 1000);
    t.me.act({ t: 'steer', x: 80 });
    await t.sched.advance(400);
    const at = t.runner.ticks;
    t.host.setPaused(true);
    await settle();
    t.me.act({ t: 'jump', angle: 90 } as LiveAct);
    await t.sched.advance(HOUR);
    const list = t.host.room.battle!.live;
    expect(list.map(i => i.act)).toEqual([{ t: 'steer', x: 80 }, { t: 'steer', x: 0 }]);
    t.host.setPaused(false);
    await settle();
    t.me.act({ t: 'steer', x: -50 });
    await settle();
    expect(list.at(-1)!.act).toEqual({ t: 'steer', x: -50 });
    expect(list.at(-1)!.tick - at).toBeLessThanOrEqual(16);
    await t.sched.advance(1000);
    expect((t.runner.battle as FakeBattle).did).toEqual(list);
  });

  it('a pause does not use up the longest time a battle may take', async () => {
    const t = await battle(true);
    await to(t, 500);
    for (let i = 0; i < 5; i++) {
      t.host.setPaused(true);
      await settle();
      await t.sched.advance(HOUR);
      t.host.setPaused(false);
      await settle();
      await t.sched.advance(200);
      expect(t.host.room.phase).toBe('battle');
    }
    expect(t.runner.ticks).toBeLessThan(MAX_BATTLE_TICKS / 10);
  });

  it('with the real rules and bots: the same acts at the same ticks, and the same end', async () => {
    const play = async (pauses: readonly number[]): Promise<{ acts: unknown; hash: string; again: string }> => {
      const t = await battle(true, gameRules as never, 4);
      const { battle: b, match } = t.host.room;
      for (let ms = 200; t.host.room.phase === 'battle' && ms < 130_000; ms += 200) {
        await to(t, ms);
        if (t.host.room.phase !== 'battle') break;
        if (ms % 3000 === 0) { t.me.act({ t: 'drive', dir: ms % 6000 === 0 ? 1 : 0 }); await settle(); }
        if (!pauses.includes(ms)) continue;
        t.host.setPaused(true);
        await settle();
        await t.sched.advance(7 * 60_000 + 123);
        t.host.setPaused(false);
        await settle();
      }
      await settle();
      const again = runBattle(gameRules as never, match as MatchState, b!.plans, b!.live);
      return { acts: b!.live, hash: t.me.lastResult!.hash!, again: again.hash };
    };
    // (Each pause at a moment at which the player holds nothing: what is held would be let go.)
    const without = await play([]), paused = await play([3200, 9400, 16_000]);
    expect(without.hash).toBe(without.again);
    expect(paused.hash).toBe(paused.again);
    expect(paused.acts).toEqual(without.acts);
    expect(paused.hash).toBe(without.hash);
  }, 60_000);
});
