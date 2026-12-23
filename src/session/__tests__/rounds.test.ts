// A match through the session layer: everyone plans in secret, all plans go out at once, every browser
// runs the battle, and the next round starts. Eight players, three rounds.

import { describe, it, expect } from 'vitest';
import { FAKE_BATTLE_TICKS, fakeRules } from '../fakeRules';
import { runBattle } from '../rules';
import { TICK_RATE } from '../../sim/types';
import { planTimeOf, planningWaitsFor } from '../room';
import { allReady, join, newLobby, planOf, settle, table, tok, until } from './helpers';
import type { Joined } from './helpers';

const BATTLE_MS = (FAKE_BATTLE_TICKS * 1000) / TICK_RATE;

describe('a match of eight', () => {
  it('goes through three rounds, and every browser holds the same state', async () => {
    const t = await table(8);
    const all = [t.me, ...t.p.map(j => j.client)];
    for (let round = 1; round <= 3; round++) {
      expect(t.host.room).toMatchObject({ phase: 'planning', match: { round } });
      const before = t.host.room.match!;
      for (const c of all) expect(c.setDraft(planOf(100 * round + c.seat!))).toBe(true);
      await settle();
      for (const c of all.slice(0, 7)) expect(await c.setReady(true)).toEqual({ ok: true });
      expect(planningWaitsFor(t.host.room)).toEqual([7]);
      expect(await all[7]!.setReady(true)).toEqual({ ok: true });

      expect(t.host.room.phase).toBe('battle');
      const plans = all.map(c => planOf(100 * round + c.seat!));
      for (const c of all) expect(c.room!.battle!.plans).toEqual(plans);
      const began = t.sched.t;
      await until(t.host, t.sched, r => r.phase !== 'battle');
      expect(t.sched.t - began).toBeGreaterThanOrEqual(BATTLE_MS);
      expect(t.sched.t - began).toBeLessThan(BATTLE_MS + 1000); // all have reported: nothing more to wait for
      expect(t.host.room.match).toEqual(runBattle(fakeRules, before, plans).state);
      for (const c of all) expect(c.room).toEqual(t.host.room);
    }
    expect(t.host.records).toEqual([]);
    expect(t.host.room.log.map(e => e.text)).toEqual(['The match begins.']);
  });

  it('ends when one rig is left; knocked-out players watch and hold nobody up', async () => {
    const t = await table(3);
    const all = [t.me, ...t.p.map(j => j.client)];
    for (let i = 0; i < 40 && t.host.room.phase !== 'finished'; i++) {
      const alive = all.filter(c => c.mayPlan);
      const out = all.find(c => !c.mayPlan);
      if (out) expect(await out.setReady(true)).toMatchObject({ ok: false, error: { code: 'NOT_PLANNING' } });
      await allReady(alive);
      expect(t.host.room.phase).toBe('battle');
      await until(t.host, t.sched, r => r.phase !== 'battle');
    }
    const { match, phase, log } = t.host.room;
    expect(phase).toBe('finished');
    expect(match!.over).toBe(true);
    expect(log.at(-1)!.text).toMatch(/^(Ann|Bea|Cy) wins the match\.$|^The match ends in a draw\.$/);
    expect(t.sched.pending).toBe(0); // nothing is left running
  });

  it('one person and seven bots play through the same host session', async () => {
    const l = await newLobby({ settings: { playerCount: 8 } });
    for (let i = 1; i < 8; i++) expect(await l.me.setSeat(i, 'bot', 'hard')).toEqual({ ok: true });
    expect(await l.me.start()).toEqual({ ok: true });
    await l.me.setReady(true, planOf(1));
    const { battle, match } = l.host.room;
    expect(battle!.plans).toEqual([planOf(1), ...[1, 2, 3, 4, 5, 6, 7].map(i => fakeRules.botPlan(match!, i, 'hard'))]);
    await until(l.host, l.sched, r => r.phase === 'planning' && r.match!.round === 2);
  });
});

describe('the plans stay secret until all are in', () => {
  it('no message to anybody holds a trace of another player\'s plan before the reveal', async () => {
    const t = await table(4);
    const [bea, cy, dee] = t.p as [Joined, Joined, Joined];
    for (const j of t.p) j.heard.length = 0;
    const mark = 777_111;
    expect(bea.client.setDraft(planOf(mark))).toBe(true);
    await settle();
    await t.sched.advance(1500);
    bea.client.setDraft(planOf(mark + 1));
    await t.sched.advance(1500);
    // Changing a plan is not even noticeable: nobody else hears anything at all.
    expect(cy.heard).toEqual([]);
    expect(dee.heard).toEqual([]);
    await bea.client.setReady(true, planOf(mark + 2));
    await bea.client.setReady(false);
    await bea.client.setReady(true, planOf(mark + 3));
    // Someone who reconnects, someone who reloads, a stranger, and chat: every kind of answer the host gives.
    cy.clientEnd.close();
    await settle();
    const again = join(t.host, 'Cy', tok('cy'));
    const stranger = join(t.host, 'Zed', tok('zed'));
    await settle();
    again.client.sendChat('what is Bea up to?');
    await again.client.sync();
    await again.client.setReady(true, planOf(9));
    await settle();
    expect(t.host.room.phase).toBe('planning');
    expect(JSON.stringify(t.host.room)).not.toContain('7771');
    for (const j of [cy, dee, again, stranger]) {
      for (const text of j.heard) expect(text).not.toMatch(/77711|"plan"|"draft"|"orders"/);
    }
    // All that shows is "ready".
    expect(dee.client.room!.seats[1]!.ready).toBe(true);

    await dee.client.setReady(true, planOf(8));
    await t.me.setReady(true, planOf(7));
    await settle();
    expect(dee.client.room!.battle!.plans[1]).toEqual(planOf(mark + 3));
    // All plans came in one message.
    expect(dee.heard.filter(m => m.includes('"orders"')).length).toBeGreaterThan(0);
    expect(dee.heard.find(m => m.includes('"orders"'))).toContain(`"at":${mark + 3}`);
  });

  it('a returning player gets their own plan back, on the device that wrote it only', async () => {
    const t = await table(3, { awayPolicy: 'wait' });
    const bea = t.p[0]!;
    await bea.client.setReady(true, planOf(77));
    bea.clientEnd.close();
    await settle();
    const reloaded = join(t.host, 'Bea', tok('bea')); // a fresh page of the same device
    await settle();
    expect(reloaded.client.draft).toEqual(planOf(77));
    expect(reloaded.client.draftState).toBe('kept');
    expect(t.host.room.seats[1]).toMatchObject({ connected: true, ready: true });
    reloaded.clientEnd.close();
    await settle();
    const elsewhere = join(t.host, 'Bea', tok('bea-phone')); // someone else who says they are Bea
    await settle();
    expect(elsewhere.client.seat).toBe(1);
    expect(elsewhere.client.draft).toBeNull();
    expect(elsewhere.heard.join()).not.toContain('"at":77');
  });
});

describe('sending the plan', () => {
  it('goes to the host at most once per second, always ending with the last change', async () => {
    const t = await table(2);
    const bea = t.p[0]!;
    const sent: number[] = [];
    const send = bea.clientEnd.send.bind(bea.clientEnd);
    bea.clientEnd.send = (m): void => {
      const msg = m as { t: string; plan?: { orders: Array<{ at: number }> } };
      if (msg.t === 'draft') sent.push(msg.plan!.orders[0]!.at);
      send(m);
    };
    for (let i = 1; i <= 30; i++) { bea.client.setDraft(planOf(i)); await t.sched.advance(100); } // 3 seconds of changes
    await t.sched.advance(1000);
    expect(sent.length).toBeGreaterThanOrEqual(3);
    expect(sent.length).toBeLessThanOrEqual(5);
    expect(sent.at(-1)).toBe(30);
    expect(bea.client.draftState).toBe('kept');
  });

  it('a plan the rules refuse is answered with the reason, and the last good one stays', async () => {
    const t = await table(2);
    const bea = t.p[0]!.client;
    bea.setDraft(planOf(1));
    await settle();
    const tooLong = { build: [], orders: Array.from({ length: 500 }, (_, i) => planOf(i).orders[0]!) };
    expect(await bea.setReady(true, tooLong)).toMatchObject({ ok: false, error: { code: 'PLAN_TOO_LONG' } });
    expect(bea.draftState).toBe('refused');
    expect(bea.draftError!.code).toBe('PLAN_TOO_LONG');
    expect(t.host.room.seats[1]!.ready).toBe(false);
    await t.me.setReady(true, planOf(2));
    await t.sched.advance(planTimeOf(t.host.room.settings, 1)); // time is up
    expect(t.host.room.battle!.plans).toEqual([planOf(2), planOf(1)]);
  });

  it('ready can be taken back until the reveal, and a plan for another round is refused', async () => {
    const t = await table(2);
    const bea = t.p[0]!.client;
    await bea.setReady(true, planOf(1));
    await bea.setReady(false);
    await t.me.setReady(true, planOf(2));
    expect(t.host.room.phase).toBe('planning');
    await bea.setReady(true, planOf(3));
    expect(t.host.room.battle!.plans).toEqual([planOf(2), planOf(3)]);
    expect(await bea.setReady(false)).toMatchObject({ ok: false, error: { code: 'NOT_PLANNING' } });
    expect(bea.setDraft(planOf(4))).toBe(false);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(bea.draft).toBeNull(); // a new round starts with an empty plan
    const answers: unknown[] = [];
    t.p[0]!.clientEnd.onmessage = (m): void => { answers.push(m); };
    t.p[0]!.clientEnd.send({ t: 'draft', round: 1, plan: planOf(5), id: 'late' });
    await settle();
    expect(answers).toEqual([{ t: 'nope', id: 'late', error: expect.objectContaining({ code: 'STALE_ROUND' }) }]);
  });
});

describe('the planning time', () => {
  it('round 1 has double the time (at most five minutes), later rounds the chosen time', async () => {
    expect([45_000, 90_000, 180_000, 300_000, 0].map(planMs => [planTimeOf({ planMs }, 1), planTimeOf({ planMs }, 2)])).toEqual([
      [90_000, 45_000], [180_000, 90_000], [300_000, 180_000], [300_000, 300_000], [0, 0],
    ]);
    const t = await table(2, { planMs: 45_000 });
    expect(t.host.room.deadline).toBe(t.sched.t + 90_000);
    t.p[0]!.client.setDraft(planOf(5));
    await t.sched.advance(89_000);
    expect(t.host.room.phase).toBe('planning');
    await t.sched.advance(1_000);
    // Not ready in time: Bea's plan as it was goes in; Ann never made one, so her rig only stands there.
    expect(t.host.room.battle!.plans).toEqual([null, planOf(5)]);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.room.deadline! - t.sched.t).toBeGreaterThan(44_000);
    expect(t.host.room.deadline! - t.sched.t).toBeLessThanOrEqual(45_000);
  });

  it('without a limit nothing runs out', async () => {
    const t = await table(2, { planMs: 0 });
    expect(t.host.room.deadline).toBeNull();
    await t.sched.advance(60 * 60_000);
    expect(t.host.room.phase).toBe('planning');
  });
});

describe('the last moments of planning', () => {
  it('the plan as it was a moment before the end is the one that is played', async () => {
    const t = await table(2, { planMs: 90_000 });
    const bea = t.p[0]!.client, end = t.host.room.deadline!;
    await t.sched.advance(end - t.sched.now() - 8000);
    for (let n = 1; t.sched.now() < end - 60; n++) { bea.setDraft(planOf(n)); await t.sched.advance(50); }
    const last = bea.draft!.orders[0]!.at;
    expect(last).toBeGreaterThan(100);
    await until(t.host, t.sched, r => r.phase === 'battle');
    // Within two tenths of a second.
    expect(last - t.host.room.battle!.plans[1]!.orders[0]!.at).toBeLessThanOrEqual(4);
  });
});
