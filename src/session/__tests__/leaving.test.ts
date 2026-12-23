// A player leaves or drops during a match: how long the others wait, and who plans meanwhile.

import { describe, it, expect } from 'vitest';
import { STAND_IN_BOT } from '../botLevels';
import { fakeRules } from '../fakeRules';
import { LOBBY_HOLD_MS } from '../hostSession';
import { join, planOf, rejoin, settle, table, tok } from './helpers';

describe('a player who drops while planning', () => {
  it('has a grace time; then a bot plans for the seat, until they are back', async () => {
    const t = await table(2, { awayGraceMs: 5000 });
    const at = t.sched.t;
    t.p[0]!.clientEnd.close();
    await settle();
    expect(t.host.room.seats[1]).toMatchObject({ connected: false, awaySince: at, autopilot: false });
    await t.me.setReady(true, planOf(1));
    await t.sched.advance(4999);
    expect(t.host.room).toMatchObject({ phase: 'planning' });
    const match = t.host.room.match!;
    await t.sched.advance(1);
    expect(t.host.room.phase).toBe('battle');
    expect(t.host.room.battle!.plans[1]).toEqual(fakeRules.botPlan(match, 1, STAND_IN_BOT));
    expect(t.host.room.seats[1]).toMatchObject({ autopilot: true, botId: STAND_IN_BOT, connected: false });
    rejoin(t.host, t.p[0]!);
    await settle();
    expect(t.host.room.seats[1]).toMatchObject({ autopilot: false, botId: null, connected: true, awaySince: null });
    expect(t.host.room.log.slice(-3).map(e => e.text)).toEqual(['Bea lost the connection.', 'A bot plays for Bea until they return.', 'Bea is back.']);
  });

  it('their own plan counts, not a bot\'s, when they had made one', async () => {
    const t = await table(2, { awayGraceMs: 5000 });
    t.p[0]!.client.setDraft(planOf(2));
    await settle();
    t.p[0]!.clientEnd.close();
    await t.me.setReady(true, planOf(1));
    await t.sched.advance(5000);
    expect(t.host.room.battle!.plans).toEqual([planOf(1), planOf(2)]);
  });

  it('ready players may drop: their plan is in, and nobody waits', async () => {
    const t = await table(2, { awayPolicy: 'wait' });
    await t.p[0]!.client.setReady(true, planOf(2));
    t.p[0]!.clientEnd.close();
    await settle();
    await t.me.setReady(true, planOf(1));
    expect(t.host.room.battle!.plans).toEqual([planOf(1), planOf(2)]);
  });

  it('under "wait" the match waits for them, also past the time limit; the time starts again when they are back', async () => {
    const t = await table(2, { awayPolicy: 'wait', planMs: 45_000 });
    t.p[0]!.clientEnd.close();
    await settle();
    await t.me.setReady(true, planOf(1));
    await t.sched.advance(10 * 60_000);
    expect(t.host.room).toMatchObject({ phase: 'planning', deadline: null });
    expect(t.host.room.seats[1]).toMatchObject({ connected: false, autopilot: false });
    rejoin(t.host, t.p[0]!);
    await settle();
    expect(t.host.room.deadline).toBe(t.sched.t + 90_000);
    await t.sched.advance(90_000);
    expect(t.host.room.battle!.plans).toEqual([planOf(1), null]);
  });

  it('gets the seat back by name from another device; a stranger does not get in', async () => {
    const t = await table(2);
    t.p[0]!.clientEnd.close();
    await settle();
    const phone = join(t.host, '  BEA ', tok('bea-phone'));
    await settle();
    expect(phone.client.seat).toBe(1);
    expect(t.host.room.seats[1]).toMatchObject({ connected: true, name: 'Bea' });
    const stranger = join(t.host, 'Zed');
    await settle();
    expect(stranger.client.closedWhy).toBe('full');
  });

  it('someone already waiting under a seat\'s name takes it when its old link drops', async () => {
    const t = await table(3);
    t.p[1]!.clientEnd.close(); // an away seat, so newcomers wait instead of being turned away
    await settle();
    const phone = join(t.host, 'Bea', tok('bea-phone'));
    await settle();
    expect(phone.client.seat).toBeNull();
    t.p[0]!.clientEnd.close();
    await settle();
    expect(phone.client.seat).toBe(1);
    expect(t.host.room.waiting).toEqual([]);
  });

  it('leaving on purpose reads differently from a dropped link', async () => {
    const t = await table(3);
    t.p[0]!.client.dispose();
    await settle();
    expect(t.host.room.log.at(-1)!.text).toBe('Bea left the table.');
  });
});

describe('a bot for a player who is there', () => {
  it('a player may take their own seat back from the bot, but not hand it over or touch other seats', async () => {
    const t = await table(3);
    const bea = t.p[0]!.client;
    bea.setDraft(planOf(2));
    await settle();
    expect(await t.me.setAutopilot(1, true)).toEqual({ ok: true });
    expect(await bea.setAutopilot(1, true)).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    expect(await bea.setAutopilot(2, false)).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    expect(await bea.setReady(true, planOf(2))).toMatchObject({ ok: false, error: { code: 'BOT_PLAYS' } });
    bea.setDraft(planOf(2));
    await t.sched.advance(1500);
    expect(await bea.setAutopilot(1, false)).toEqual({ ok: true });
    await settle();
    expect(t.host.room.seats[1]).toMatchObject({ autopilot: false, botId: null, ready: false });
    // Her plan went to the host again.
    await t.me.setReady(true, planOf(1));
    await t.p[1]!.client.setReady(true, planOf(3));
    await t.sched.advance(180_000);
    expect(t.host.room.battle!.plans).toEqual([planOf(1), planOf(2), planOf(3)]);
  });
});

describe('client dispose', () => {
  it('settles a waiting command as CLOSED; the lobby holds the seat, then opens it', async () => {
    const t = await table(2, {}, { start: false });
    const bea = t.p[0]!;
    bea.clientEnd.dropOutgoing = true; // nothing gets out any more, not even the goodbye
    const pending = bea.client.setReady(true);
    bea.client.dispose();
    expect(await pending).toEqual({ ok: false, error: { code: 'CLOSED', message: 'This session was closed.' } });
    expect(await bea.client.sync()).toMatchObject({ ok: false, error: { code: 'CLOSED' } });
    await settle();
    expect(t.host.room.seats[1]).toMatchObject({ kind: 'human', connected: false });
    await t.sched.advance(LOBBY_HOLD_MS);
    expect(t.host.room.seats[1]!.kind).toBe('open');
  });
});
