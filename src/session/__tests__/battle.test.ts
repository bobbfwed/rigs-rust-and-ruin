// The battle phase: every browser runs it and reports; the host compares, corrects, and moves on.

import { describe, it, expect, vi } from 'vitest';
import { fakeRules } from '../fakeRules';
import type { FakeBattle } from '../fakeRules';
import { BATTLE_GRACE_MS, RECORDS_MAX } from '../hostSession';
import { MAX_BATTLE_TICKS, runBattle } from '../rules';
import type { GameRules } from '../rules';
import { ManualScheduler, allReady, join, newLobby, planOf, rejoin, settle, table, tok, until } from './helpers';
import { BattleRunner } from '../battleRun';

/** A browser whose arithmetic is off by a little. */
const wrongRules: GameRules<FakeBattle> = {
  ...fakeRules,
  finishCombat(b) { const s = fakeRules.finishCombat(b); s.rigs[0]!.credits += 1; return s; },
};

describe('a browser that gets another result', () => {
  it('is given the host\'s state, and the difference is kept with everything needed to run it again', async () => {
    const t = await table(3);
    const odd = t.p[1]!;
    odd.runner.dispose();
    odd.runner = new BattleRunner(odd.client, wrongRules, { scheduler: t.sched, frameMs: 200 });
    const before = t.host.room.match!;
    await allReady([t.me, ...t.p.map(j => j.client)]);
    const { plans, id } = t.host.room.battle!;
    await until(t.host, t.sched, r => r.phase === 'planning');
    const right = runBattle(fakeRules, before, plans);
    expect(t.host.records).toEqual([{
      v: 1, app: 'dev', at: expect.any(Number), code: 'KQMTV', round: 1, seat: 2, name: 'Cy', before, plans, live: [], hostHash: right.hash,
      theirHash: runBattle(wrongRules, before, plans).hash,
    }]);
    expect(odd.client.fixed).toEqual({ battle: id, state: right.state });
    expect(odd.client.room!.match).toEqual(right.state);
    expect(t.p[0]!.client.fixed).toBeNull();
    // The record alone is enough to get the same result again.
    const rec = JSON.parse(JSON.stringify(t.host.records[0]!));
    expect(runBattle(fakeRules, rec.before, rec.plans).hash).toBe(rec.hostHash);
    // The next round goes on from the host's state.
    await allReady([t.me, ...t.p.map(j => j.client)]);
    await until(t.host, t.sched, r => r.match!.round === 3);
    expect(t.host.records.length).toBeLessThanOrEqual(RECORDS_MAX);
  });

  it('a browser whose rules fail skips the battle and takes the host\'s result', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken: GameRules<FakeBattle> = { ...fakeRules, stepCombat() { throw new Error('boom'); } };
    const t = await table(2, {}, { join: { rules: broken } });
    await allReady([t.me, t.p[0]!.client]);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.records).toEqual([]);
    expect(t.p[0]!.client.room).toEqual(t.host.room);
    quiet.mockRestore();
  });

  it('a host whose own rules fail does not end the evening: the round passes without a battle', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const broken: GameRules<FakeBattle> = { ...fakeRules, startCombat() { throw new Error('boom'); } };
    const t = await table(2, {}, { rules: broken });
    await allReady([t.me, t.p[0]!.client]);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.room.match!.round).toBe(2);
    quiet.mockRestore();
  });
});

describe('how long the battle phase waits', () => {
  it('for a silent browser until the battle\'s length plus ten seconds', async () => {
    const t = await table(3);
    t.p[0]!.runner.dispose(); // connected, but its page does nothing
    await allReady([t.me, ...t.p.map(j => j.client)]);
    const began = t.sched.t;
    await until(t.host, t.sched, r => r.battle?.done.length === 2);
    const { deadline } = t.host.room;
    expect(deadline! - began).toBeGreaterThanOrEqual(3000 + BATTLE_GRACE_MS);
    expect(deadline! - began).toBeLessThan(3400 + BATTLE_GRACE_MS);
    await t.sched.advance(deadline! - t.sched.t - 100);
    expect(t.host.room.phase).toBe('battle');
    await t.sched.advance(200);
    expect(t.host.room).toMatchObject({ phase: 'planning', match: { round: 2 } });
  });

  it('when nobody ever reports, the longest a battle can last', async () => {
    const t = await table(2);
    t.runner.dispose();
    t.p[0]!.runner.dispose();
    await allReady([t.me, t.p[0]!.client]);
    await t.sched.advance((MAX_BATTLE_TICKS / 60) * 1000 + BATTLE_GRACE_MS + 100);
    expect(t.host.room).toMatchObject({ phase: 'planning', match: { round: 2 } });
    expect(t.p[0]!.client.room!.match!.rigs.every(r => r.core < 1)).toBe(true); // the host ran it unseen
  });

  it('players who skip hold nobody up', async () => {
    const t = await table(2);
    await allReady([t.me, t.p[0]!.client]);
    await t.sched.advance(300);
    const at = t.sched.t;
    t.runner.skip();
    t.p[0]!.runner.skip();
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.sched.t - at).toBeLessThan(500);
    expect(t.host.records).toEqual([]);
  });

  it('a page in the background catches up when it gets time again', async () => {
    const t = await table(2);
    const bea = t.p[0]!;
    await allReady([t.me, bea.client]);
    const before = t.host.room.match!;
    // Its timers stand still for the whole battle, then run once.
    const at = t.sched.t;
    t.sched.t = at + 2900;
    expect(bea.runner.running).toBe(true);
    await t.sched.advance(400);
    expect(bea.runner.running).toBe(false);
    expect(bea.client.lastResult!.hash).toBe(runBattle(fakeRules, before, [planOf(1), planOf(2)]).hash);
    await until(t.host, t.sched, r => r.phase === 'planning', 1000);
  });
});

describe('joining and returning in the middle of a battle', () => {
  it('a page that reloads gets the state before it and the plans, and runs it from the start', async () => {
    const t = await table(3);
    const before = t.host.room.match!;
    await allReady([t.me, ...t.p.map(j => j.client)]);
    await t.sched.advance(1500);
    t.p[0]!.clientEnd.close();
    await settle();
    expect(t.host.room.seats[1]!.connected).toBe(false);
    const again = join(t.host, 'Bea', tok('bea'));
    await settle();
    expect(again.client.seat).toBe(1);
    expect(again.client.room).toMatchObject({ phase: 'battle', match: before, battle: { plans: [planOf(1), planOf(2), planOf(3)] } });
    await t.sched.advance(400);
    expect(again.runner.ticks).toBeGreaterThan(90); // level with the others at once
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.records).toEqual([]);
    expect(again.client.lastResult!.hash).toBe(t.me.lastResult!.hash);
  });

  it('a link that drops for a moment keeps the battle running, and the report arrives after it is back', async () => {
    const t = await table(2);
    const bea = t.p[0]!;
    await allReady([t.me, bea.client]);
    await t.sched.advance(1000);
    bea.clientEnd.close();
    await settle();
    rejoin(t.host, bea);
    await settle();
    expect(bea.runner.running).toBe(true);
    expect(bea.runner.ticks).toBeGreaterThan(30);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(bea.client.lastResult!.hash).toBe(t.me.lastResult!.hash);
  });

  it('a player who dropped holds nobody up; back while planning, they play on', async () => {
    const t = await table(3);
    const bea = t.p[0]!;
    await allReady([t.me, ...t.p.map(j => j.client)]);
    bea.clientEnd.close();
    await until(t.host, t.sched, r => r.phase === 'planning', 5000);
    rejoin(t.host, bea);
    await settle();
    expect(bea.client.room).toEqual(t.host.room);
    await allReady([t.me, ...t.p.map(j => j.client)]);
    expect(t.host.room.battle!.plans[1]).toEqual(planOf(2));
  });

  it('someone new, waiting for a seat, watches the battle; seated by the host, they take the rig over', async () => {
    const t = await table(3);
    await allReady([t.me, ...t.p.map(j => j.client)]);
    t.p[0]!.clientEnd.close();
    await settle();
    const zed = join(t.host, 'Zed');
    await settle();
    expect(zed.client.seat).toBeNull();
    expect(zed.runner.running).toBe(true);
    expect(await t.me.assign(t.host.room.waiting[0]!.id, 1)).toEqual({ ok: true });
    await settle();
    expect(zed.client.seat).toBe(1);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.room.seats[1]!.name).toBe('Zed');
    expect(zed.client.mayPlan).toBe(true);
  });
});

describe('watching faster', () => {
  /** A battle of three, one of them gone, and somebody new who watches until there is a seat. */
  const watched = async (rate: number): Promise<{ t: Awaited<ReturnType<typeof table>>; zed: ReturnType<typeof join> }> => {
    const t = await table(3);
    await allReady([t.me, ...t.p.map(j => j.client)]);
    t.p[0]!.clientEnd.close();
    await settle();
    const zed = join(t.host, 'Zed');
    await settle();
    expect(zed.client.seat).toBeNull();
    zed.runner.setRate(rate);
    expect(zed.runner.rate).toBe(rate);
    return { t, zed };
  };
  it('runs the battle at twice its speed once nobody acts live any more, and comes to the same end', async () => {
    const length = async (rate: number, over: boolean): Promise<{ ms: number; hash: string }> => {
      const { t, zed } = await watched(rate);
      if (over) {
        await t.me.setAutopilot(1, true);
        for (const c of [t.me, t.p[1]!.client]) c.giveUpActing(t.host.room.battle!.id);
        await settle();
      }
      const start = t.sched.now();
      await until(t.host, t.sched, () => !zed.runner.running);
      const ms = t.sched.now() - start;
      await until(t.host, t.sched, r => r.phase === 'planning');
      return { ms, hash: JSON.stringify(t.host.room.match) };
    };
    const plain = await length(1, true), fast = await length(2, true), bound = await length(2, false);
    expect(fast.ms).toBeLessThan(plain.ms * 0.7);
    // While somebody may still act, nobody can see further than that.
    expect(bound.ms).toBeGreaterThan(plain.ms * 0.9);
    expect(bound.hash).toBe(plain.hash);
    expect(fast.hash).toBe(plain.hash);
  });

  it('is over as soon as one has a rig in play', async () => {
    const { t, zed } = await watched(2);
    expect(await t.me.assign(t.host.room.waiting[0]!.id, 1)).toEqual({ ok: true });
    await settle();
    expect(zed.client.seat).toBe(1);
    expect(zed.runner.rate).toBe(1);
    zed.runner.setRate(2);
    expect(zed.runner.rate).toBe(1);
  });

  it('with a rig in play only by giving up acting, for this one battle, and to the same end', async () => {
    const run = async (rate: number): Promise<{ ms: number; hash: string; after: number }> => {
      const l = await newLobby({ settings: { playerCount: 3, planMs: 0, live: false } });
      for (const i of [1, 2]) expect((await l.me.setSeat(i, 'bot', 'easy')).ok).toBe(true);
      expect((await l.me.start()).ok).toBe(true);
      await allReady([l.me]);
      const start = l.sched.now();
      await l.sched.advance(600);
      if (rate > 1) { l.runner.hasten(rate); expect(l.runner.rate).toBe(rate); }
      await until(l.host, l.sched, r => r.phase === 'planning');
      const ms = l.sched.now() - start, hash = JSON.stringify(l.host.room.match);
      await allReady([l.me]);
      await l.sched.advance(100);
      return { ms, hash, after: l.runner.rate };
    };
    const plain = await run(1), fast = await run(4);
    expect(fast.ms).toBeLessThan(plain.ms * 0.8);
    expect([fast.hash, fast.after]).toEqual([plain.hash, 1]);
  });
});

describe('a new host in the middle of a battle', () => {
  // The battle's start is given by the clock of the host; another host has another clock.
  const play = (skew: number, late = 0): { before: number; after: number; ms: number } => {
    const sched = new ManualScheduler();
    const plans = [planOf(1), planOf(2)];
    const match = fakeRules.createMatch({ map: 'x', seed: 3, seats: 2 } as never);
    let off = 0, tell = (): void => undefined, ended = -1;
    const start = sched.now();
    const long: GameRules<FakeBattle> = { ...fakeRules, combatDone: (): boolean => false };
    const client = {
      room: { phase: 'battle', match, battle: { id: 'x', at: start - late, plans, live: [], lag: 0, done: [] } }, liveHeard: { count: 1, upTo: MAX_BATTLE_TICKS }, seat: 0, lastResult: null,
      hostNow: (): number => sched.now() + off, subscribe: (f: () => void): (() => void) => { tell = f; return (): void => undefined; }, reportResult: (): void => { ended = sched.now(); }, skipBattle: (): void => undefined,
    };
    const runner = new BattleRunner(client as never, long, { scheduler: sched, frameMs: 100, workClock: (): number => 0 });
    const run = (ms: number): void => { for (const end = sched.now() + ms; sched.now() < end;) { sched.t += 50; void sched.flushSync(); } };
    run(5000);
    const before = runner.ticks;
    off = skew;
    client.room = { ...client.room, battle: { ...client.room.battle, at: sched.now() + off } };
    tell();
    run(1000);
    const after = runner.ticks;
    run((MAX_BATTLE_TICKS / 60) * 1000);
    return { before, after, ms: ended - start };
  };
  it('goes on where it was, whichever way the clocks differ', () => {
    const same = play(0);
    expect(same.before).toBeGreaterThan(290);
    for (const skew of [0, -60_000, 60_000, -3_600_000]) {
      const r = play(skew);
      expect(r.after - r.before, String(skew)).toBeGreaterThan(50);
      expect(r.after - r.before, String(skew)).toBeLessThan(70);
      expect(Math.abs(r.ms - (MAX_BATTLE_TICKS / 60) * 1000), String(skew)).toBeLessThan(400);
    }
  });
});
