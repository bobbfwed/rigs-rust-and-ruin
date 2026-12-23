// The host is gone without a word, in each phase; the next player takes over from their own copy of the
// room. What must survive: seats, chat, the match, and above all every player's plan.

import { describe, it, expect } from 'vitest';
import { STAND_IN_BOT } from '../botLevels';
import { chooseSuccessor } from '../clientSession';
import { fakeRules } from '../fakeRules';
import { HANDOVER_PLAN_MIN_MS, HostSession, SessionError } from '../hostSession';
import { runBattle } from '../rules';
import { ManualScheduler, allReady, hostOn, join, planOf, settle, table, takeOver, tok, until } from './helpers';
import type { Joined } from './helpers';

describe('the host vanishes in the lobby', () => {
  it('everyone returns to their seat, Ready kept; start waits for the absent player, whose seat the new host may fill', async () => {
    const t = await table(3, {}, { start: false });
    const [bea, cy] = t.p as [Joined, Joined];
    for (const c of [t.me, bea.client, cy.client]) await c.setReady(true);
    bea.client.sendChat('hello');
    await settle();
    expect([t.me.room!, bea.client.room!, cy.client.room!].map(chooseSuccessor)).toEqual([1, 1, 1]);
    const nh = await takeOver(t.host, bea, [cy]);
    expect(nh.room).toMatchObject({ phase: 'lobby', hostSeat: 1, gen: 1 });
    expect(nh.room.chat.map(c => c.text)).toEqual(['hello']);
    expect([bea.client.seat, cy.client.seat]).toEqual([1, 2]);
    expect(nh.room.seats[0]).toMatchObject({ kind: 'human', name: 'Ann', connected: false });
    expect(await bea.client.start()).toMatchObject({ ok: false, error: { code: 'SEATS_ABSENT' } });
    expect(await cy.client.setSeat(0, 'bot')).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    expect(await bea.client.setSeat(0, 'bot')).toEqual({ ok: true });
    for (const c of [bea.client, cy.client]) await c.setReady(true);
    expect(await bea.client.start()).toEqual({ ok: true });
  });

  it('the old host comes back as a player', async () => {
    const t = await table(2, {}, { start: false });
    const nh = await takeOver(t.host, t.p[0]!, []);
    const ann = join(nh, 'Ann', tok('ann'));
    await settle();
    expect(ann.client.seat).toBe(0);
    expect(nh.room.hostSeat).toBe(1);
  });

  for (const order of [[1, 2], [2, 1]]) {
    it(`players named "Bea" and "Bea 2" both get their own seats back (${order.join(' first, then ')})`, async () => {
      const t = await table(2, { playerCount: 4 }, { start: false }).catch(() => null);
      expect(t).not.toBeNull();
      const a = join(t!.host, 'Bea', tok('bea-a'));
      await settle();
      const b = join(t!.host, 'bea', tok('bea-b'));
      await settle();
      expect(t!.host.room.seats.map(s => s.name)).toEqual(['Ann', 'Bea', 'Bea 2', 'bea 3']);
      const others = [a, b];
      await takeOver(t!.host, t!.p[0]!, order.map(i => others[i - 1]!));
      expect([a.client.seat, b.client.seat]).toEqual([2, 3]);
    });
  }
});

describe('the host vanishes while everyone plans', () => {
  it('every player\'s plan reaches the new host again, ready or not; the old host\'s seat gets the stand-in', async () => {
    const t = await table(4, { awayGraceMs: 20_000 });
    const [bea, cy, dee] = t.p as [Joined, Joined, Joined];
    t.me.setDraft(planOf(1));
    await bea.client.setReady(true, planOf(2));
    cy.client.setDraft(planOf(3));
    await settle();
    const { match } = t.host.room;
    const nh = await takeOver(t.host, bea, [cy, dee]);
    expect(nh.room).toMatchObject({ phase: 'planning', hostSeat: 1, match });
    expect(bea.client.draft).toEqual(planOf(2));
    expect(cy.client.draft).toEqual(planOf(3));
    expect(cy.client.draftState).toBe('kept');
    expect(nh.room.seats.map(s => s.ready)).toEqual([false, true, false, false]); // Bea's Ready came back with her plan
    await dee.client.setReady(true, planOf(4));
    await cy.client.setReady(true);
    expect(nh.room.phase).toBe('planning'); // Ann may still return
    await t.sched.advance(20_000);
    expect(nh.room.phase).toBe('battle');
    expect(nh.room.battle!.plans).toEqual([fakeRules.botPlan(match!, 0, STAND_IN_BOT), planOf(2), planOf(3), planOf(4)]);
    await until(nh, t.sched, r => r.phase === 'planning');
    expect(nh.records).toEqual([]);
  });

  it('a plan from the player whose link comes back late still counts', async () => {
    const t = await table(3, { awayPolicy: 'wait' });
    const [bea, cy] = t.p as [Joined, Joined];
    await cy.client.setReady(true, planOf(3));
    const nh = await takeOver(t.host, bea, []);
    await t.sched.advance(10_000);
    const { rejoin } = await import('./helpers');
    rejoin(nh, cy);
    await settle();
    expect(nh.room.seats[2]).toMatchObject({ connected: true, ready: true });
  });

  it('the time limit carries on, with at least half a minute for everyone to come back', async () => {
    for (const [spent, left] of [[60_000, 120_000], [175_000, HANDOVER_PLAN_MIN_MS]] as const) {
      const t = await table(2); // round 1: 180 s
      await t.sched.advance(spent);
      const nh = await takeOver(t.host, t.p[0]!, []);
      expect(nh.room.deadline! - t.sched.t).toBe(left);
    }
  });
});

describe('the host vanishes in a battle', () => {
  it('the battle runs on in every browser, and the new host compares the reports', async () => {
    const t = await table(4);
    const [bea, cy, dee] = t.p as [Joined, Joined, Joined];
    const before = t.host.room.match!;
    await allReady([t.me, ...t.p.map(j => j.client)]);
    const { plans, id } = t.host.room.battle!;
    await t.sched.advance(1200);
    const ticks = cy.runner.ticks;
    expect(ticks).toBeGreaterThan(50);
    const nh = await takeOver(t.host, bea, [cy, dee]);
    expect(nh.room).toMatchObject({ phase: 'battle', battle: { id, plans } });
    expect(cy.runner.ticks).toBeGreaterThanOrEqual(ticks); // not started again
    await until(nh, t.sched, r => r.phase === 'planning');
    expect(nh.room.match).toEqual(runBattle(fakeRules, before, plans).state);
    expect(nh.records).toEqual([]);
    for (const j of t.p) expect(j.client.room).toEqual(nh.room);
  });

  it('results already reported to the old host are reported again', async () => {
    const t = await table(3);
    const [bea, cy] = t.p as [Joined, Joined];
    t.runner.dispose(); // the old host never finishes
    await allReady([t.me, bea.client, cy.client]);
    await t.sched.advance(4000);
    expect(t.host.room.battle!.done).toEqual([1, 2]);
    const nh = await takeOver(t.host, bea, [cy]);
    expect(nh.room.phase).toBe('planning');
    expect(cy.client.room!.match!.round).toBe(2);
  });
});

describe('a host session from a copy of the room', () => {
  it('needs to know which seat is the host\'s', async () => {
    const t = await table(2);
    const room = t.host.room;
    t.host.dispose();
    let thrown: unknown = null;
    try { hostOn(new ManualScheduler(), { hostName: 'Zed', hostToken: tok('zed'), room }); } catch (e) { thrown = e; }
    expect(thrown).toBeInstanceOf(SessionError);
    expect((thrown as SessionError).code).toBe('SEAT_REQUIRED');
    const h = new HostSession({ code: 'NEWRM', hostName: 'x', hostToken: tok('zed'), rules: fakeRules, room, hostSeat: 1, scheduler: new ManualScheduler() });
    expect(h.room).toMatchObject({ code: 'NEWRM', hostSeat: 1 });
    h.dispose();
  });
});
