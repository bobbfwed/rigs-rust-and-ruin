import { describe, it, expect } from 'vitest';
import type { BotLevel } from '../botLevels';
import { PROTOCOL } from '../protocol';
import type { HostMsg } from '../protocol';
import { fakeRules } from '../fakeRules';
import { LOBBY_HOLD_MS } from '../hostSession';
import { SEAT_COLORS } from '../room';
import { hostOn, join, link, newLobby, planOf, settle, table, tok, ManualScheduler, NAMES } from './helpers';

describe('lobby', () => {
  it('seats joiners in the first open seat and de-duplicates names', async () => {
    const { host, me } = await newLobby();
    expect(me.status).toBe('joined');
    expect(me.seat).toBe(0);
    expect(host.room.seats[0]).toMatchObject({ kind: 'human', name: 'Ann', connected: true });
    const bea = join(host, 'Bea').client;
    const bea2 = join(host, ' bea ', tok('bea2')).client;
    await settle();
    expect(bea.seat).toBe(1);
    expect(bea2.seat).toBe(2);
    expect(host.room.seats[1]!.name).toBe('Bea');
    expect(host.room.seats[2]!.name).toBe('bea 2');
    expect(bea.room).toEqual(host.room);
    expect(me.room).toEqual(host.room);
  });

  it('eight players sit at the table, each with a colour of their own; a ninth is turned away', async () => {
    const { host, p } = await table(8, {}, { start: false });
    expect(host.room.seats.map(s => s.name)).toEqual([...NAMES]);
    expect(new Set(host.room.seats.map(s => s.color)).size).toBe(8);
    expect(p.map(j => j.client.seat)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const ninth = join(host, 'Ida');
    await settle();
    expect(ninth.client.closedWhy).toBe('full');
  });

  it('lets players pick a colour no other player uses', async () => {
    const { host } = await newLobby();
    const bea = join(host, 'Bea').client;
    await settle();
    const [first, second, third, fourth] = SEAT_COLORS;
    expect(host.room.seats[1]!.color).toBe(second);
    expect(await bea.setColor(first!)).toEqual({ ok: false, error: expect.objectContaining({ code: 'COLOR_TAKEN' }) });
    expect((await bea.setColor(fourth!)).ok).toBe(true); // held by an open seat: swapped
    expect(host.room.seats.map(s => s.color)).toEqual([first, fourth, third, second]);
  });

  it('a player can take another name: only in the lobby, only for the own seat, and never one that is taken', async () => {
    const { host, me } = await newLobby();
    const bea = join(host, 'Bea').client, cy = join(host, 'Cy', tok('cy'));
    await settle();
    await bea.setReady(true);
    expect((await bea.setName('  Wren ')).ok).toBe(true);
    expect(me.room!.seats[1]).toMatchObject({ name: 'Wren', ready: true });
    expect((await bea.setName('ann')).ok).toBe(true);
    expect(host.room.seats[1]!.name).toBe('ann 2');
    // Seats are given back by name, so the name of somebody who is away is taken, too.
    cy.clientEnd.close();
    await settle();
    expect(host.room.seats[2]).toMatchObject({ name: 'Cy', connected: false });
    expect((await bea.setName('Cy')).ok).toBe(true);
    expect(host.room.seats[1]!.name).toBe('Cy 2');
    expect((await bea.setName('x'.repeat(60))).ok).toBe(true);
    expect(host.room.seats[1]!.name).toHaveLength(20);
    expect(await bea.setName(' \u0007 ')).toMatchObject({ ok: false, error: { code: 'BAD_NAME' } });
    const playing = await table(2);
    expect(await playing.p[0]!.client.setName('Late')).toMatchObject({ ok: false, error: { code: 'NOT_IN_LOBBY' } });
  });

  it('a change to the match asks the others again to be ready; time limits and the away rule do not', async () => {
    const { host, me } = await newLobby();
    const bea = join(host, 'Bea').client;
    await settle();
    expect((await bea.setReady(true)).ok).toBe(true);
    expect((await me.setReady(true)).ok).toBe(true);
    expect((await me.configure({ planMs: 45_000, awayGraceMs: 0, awayPolicy: 'wait' })).ok).toBe(true);
    expect(host.room.settings).toMatchObject({ planMs: 45_000, awayGraceMs: 0, awayPolicy: 'wait' });
    expect(host.room.seats.slice(0, 2).every(s => s.ready)).toBe(true);

    for (const change of [{ playerCount: 3 }, { map: 'quarry' }]) {
      expect((await me.configure(change)).ok).toBe(true);
      expect(host.room.seats[0]!.ready).toBe(true); // the host, who changed it, stays ready
      expect(host.room.seats[1]!.ready).toBe(false);
      expect((await bea.setReady(true)).ok).toBe(true);
    }
    expect((await me.setSeat(2, 'bot')).ok).toBe(true);
    expect(host.room.seats[1]!.ready).toBe(false);
  });

  it('a host alone with bots can start, ready or not; a bot seat has its level', async () => {
    const { host, me } = await newLobby({ settings: { playerCount: 3 } });
    expect((await me.setSeat(1, 'bot', 'easy')).ok).toBe(true);
    expect((await me.setSeat(2, 'bot', 'hard')).ok).toBe(true);
    expect(host.room.seats.map(s => s.botId)).toEqual([null, 'easy', 'hard']);
    expect((await me.setBotLevel(1, 'medium')).ok).toBe(true);
    expect(host.room.seats[1]).toMatchObject({ kind: 'bot', botId: 'medium' });
    expect((await me.start()).ok).toBe(true);
    expect(host.room.phase).toBe('planning');
    host.dispose();
  });

  it('starts only when no seat is open and every person is ready', async () => {
    const { host, me } = await newLobby({ settings: { playerCount: 3 } });
    const bea = join(host, 'Bea').client;
    await settle();
    expect(await me.start()).toMatchObject({ ok: false, error: { code: 'SEATS_OPEN' } });
    expect((await me.setSeat(2, 'bot')).ok).toBe(true);
    expect(await me.start()).toMatchObject({ ok: false, error: { code: 'NOT_READY' } });
    await me.setReady(true);
    expect(await me.start()).toMatchObject({ ok: false, error: { code: 'NOT_READY' } });
    await bea.setReady(true);
    expect(await me.start()).toEqual({ ok: true });
    expect(host.room).toMatchObject({ phase: 'planning', match: { seed: 4242, round: 1 } });
    expect(host.room.match!.rigs).toHaveLength(3);
    expect(host.room.seats.every(s => !s.ready)).toBe(true); // ready now means "my plan is final"
    expect(bea.room).toEqual(host.room);
  });

  it('refuses host-only commands from anyone else', async () => {
    const { host } = await newLobby();
    const bea = join(host, 'Bea').client;
    await settle();
    for (const res of [
      await bea.configure({ playerCount: 2 }), await bea.setSeat(3, 'bot'), await bea.start(), await bea.kick(0),
      await bea.setAutopilot(1, true), await bea.setBotLevel(1, 'hard'),
    ]) expect(res).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    expect(host.room.settings.playerCount).toBe(4);
    expect(host.room.seats[3]!.kind).toBe('open');
  });

  it('turns away a client with another protocol; the close follows shortly, so the reason gets out first', async () => {
    const { host, sched } = await newLobby();
    const { clientEnd } = link(host);
    const got: HostMsg[] = [];
    clientEnd.onmessage = (m): void => { got.push(m as HostMsg); };
    clientEnd.send({ t: 'hello', v: PROTOCOL + 1, name: 'Old', token: tok('old'), app: 'dev' });
    await settle();
    expect(got).toEqual([{ t: 'closed', why: 'version', app: 'dev' }]);
    expect(clientEnd.open).toBe(true);
    await sched.advance(50);
    expect(clientEnd.open).toBe(false);
  });

  it('turns away a hello with an unusable token or name', async () => {
    const { host } = await newLobby();
    for (const [name, token] of [
      ['Bea', 'short'], ['Bea', 'x'.repeat(65)], ['   ', tok('blank')], ['\u0007\u0001', tok('ctrl')], ['A'.repeat(21), tok('long')],
    ]) {
      const j = join(host, name!, token!);
      await settle();
      expect(j.client.closedWhy).toBe('invalid');
    }
    const ok = join(host, ' Bea\u0007  Bee ', tok('bea'));
    await settle();
    expect(host.room.seats[ok.client.seat!]!.name).toBe('Bea Bee');
  });

  it('changes the player count from 2 to 8, but never removes a seated player', async () => {
    const { host, me, sched } = await newLobby();
    join(host, 'Bea');
    const cy = join(host, 'Cy');
    await settle();
    expect(await me.configure({ playerCount: 2 })).toMatchObject({ ok: false, error: { code: 'SEAT_OCCUPIED' } });
    cy.clientEnd.close();
    await settle();
    await sched.advance(LOBBY_HOLD_MS);
    expect(host.room.seats[2]).toMatchObject({ kind: 'open', name: '', connected: false });
    expect((await me.configure({ playerCount: 2 })).ok).toBe(true);
    expect((await me.configure({ playerCount: 8 })).ok).toBe(true);
    expect(host.room.seats.map(s => s.kind)).toEqual(['human', 'human', 'open', 'open', 'open', 'open', 'open', 'open']);
    expect(new Set(host.room.seats.map(s => s.color)).size).toBe(8);
    for (const playerCount of [1, 9, 2.5]) {
      expect(await me.configure({ playerCount })).toMatchObject({ ok: false, error: { code: 'BAD_SETTINGS' } });
    }
  });

  it('refuses settings it does not know, and limits the grace time', async () => {
    const { host, me } = await newLobby();
    expect(await me.configure({ awayGraceMs: 1e12 })).toEqual({ ok: true });
    expect(host.room.settings.awayGraceMs).toBe(3_600_000);
    for (const bad of [{ planMs: 1234 }, { map: 'moon' }, { awayGraceMs: '10' as unknown as number }, { awayPolicy: 'never' as 'bot' }, { gravity: 'moon' as 'low' }, { gravity: null as never }, { payout: 4 }, { payout: '2' as unknown as number }, { payout: null as never }, { payout: NaN }]) {
      expect(await me.configure(bad)).toMatchObject({ ok: false, error: { code: 'BAD_SETTINGS' } });
    }
    expect(await me.setSeat(1, 'bot', 'genius' as BotLevel)).toMatchObject({ ok: false, error: { code: 'BAD_MESSAGE' } });
    expect(host.room.settings).toMatchObject({ gravity: 'normal', payout: 1 });
  });

  it('takes a gravity and a payout, asks the others again, and gives both to the rules of the match', async () => {
    const asked: Parameters<typeof fakeRules.createMatch>[0][] = [];
    const rules = { ...fakeRules, createMatch: (setup: Parameters<typeof fakeRules.createMatch>[0]) => { asked.push(setup); return fakeRules.createMatch(setup); } };
    const t = await table(2, {}, { rules, start: false });
    const bea = t.p[0]!.client;
    const isReady = (): boolean => t.host.room.seats[1]!.ready;
    for (const change of [{ gravity: 'low' as const }, { payout: 2 }]) {
      await bea.setReady(true);
      expect(isReady()).toBe(true);
      expect((await t.me.configure(change)).ok).toBe(true);
      expect(isReady(), JSON.stringify(change)).toBe(false);
    }
    expect(await bea.configure({ gravity: 'heavy' })).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    for (const c of [t.me, bea]) await c.setReady(true);
    await settle();
    expect(bea.room!.settings).toMatchObject({ gravity: 'low', payout: 2 });
    expect((await t.me.start()).ok).toBe(true);
    expect(asked.at(-1)).toMatchObject({ gravity: 'low', payout: 2 });
  });

  it('the host can leave the lobby and come back, still the host', async () => {
    const { host, me } = hostOn(new ManualScheduler());
    await settle();
    me.dispose();
    await settle();
    expect(host.room.seats[0]).toMatchObject({ kind: 'human', name: 'Ann', connected: false });
    const bea = join(host, 'Bea');
    const otherAnn = join(host, 'Ann', tok('other-ann'));
    await settle();
    expect(bea.client.seat).toBe(1);          // the host's seat is not handed out
    expect(otherAnn.client.seat).toBe(2);     // nor claimed by name
    expect(host.room.seats[2]!.name).toBe('Ann 2');
    const back = join(host, 'Ann');
    await settle();
    expect(back.client.seat).toBe(0);
    expect((await back.client.configure({ planMs: 0 })).ok).toBe(true);
    expect(await bea.client.configure({ planMs: 0 })).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
  });

  it('there is no plan to make before the match starts', async () => {
    const { me } = await newLobby();
    expect(me.mayPlan).toBe(false);
    expect(me.setDraft(planOf(1))).toBe(false);
  });
});
