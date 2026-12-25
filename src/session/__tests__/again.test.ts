// After a finished match: "Play again" takes everyone still there back to the lobby of the same room.
// And a solo match that stands still while its page is hidden.

import { describe, it, expect } from 'vitest';
import { acceptRoom } from '../acceptRoom';
import { LOBBY_HOLD_MS, HostSession } from '../hostSession';
import { allReady, join, must, planOf, rejoin, settle, table, takeOver, until } from './helpers';
import type { Table } from './helpers';

const everyone = (t: Table): Table['me'][] => [t.me, ...t.p.map(p => p.client)];

/** Play the match to its end; whoever is still in is ready each round. */
async function playOut(t: Table): Promise<void> {
  for (let i = 0; i < 60 && t.host.room.phase !== 'finished'; i++) {
    for (const c of everyone(t)) if (c.mayPlan && c.status === 'joined') must(await c.setReady(true, planOf(1)));
    await until(t.host, t.sched, r => r.phase !== 'planning');
    await until(t.host, t.sched, r => r.phase !== 'battle');
  }
  expect(t.host.room.phase).toBe('finished');
}

describe('play again', () => {
  it('keeps seats, colours, settings, bots and chat; nobody is ready; the next match starts afresh', async () => {
    const t = await table(3, { planMs: 45_000, playerCount: 3 }, { start: false });
    must(await t.p[1]!.client.setColor('violet'));
    must(await t.me.configure({ map: 'quarry', playerCount: 4 }));
    must(await t.me.setSeat(3, 'bot', 'hard'));
    must(await t.p[0]!.client.sendChat('good luck') === 'sent' ? { ok: true } : { ok: false, error: { code: 'x', message: 'chat' } });
    await allReady(everyone(t));
    must(await t.me.start());
    await playOut(t);
    const before = t.host.room;
    expect((await t.p[0]!.client.again())).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    must(await t.me.again());
    await settle();
    for (const c of everyone(t)) {
      const r = c.room!;
      expect(r).toMatchObject({ phase: 'lobby', code: before.code, hostSeat: 0, gen: 0, match: null, battle: null, deadline: null, settings: before.settings });
      expect(r.seats.map(s => [s.kind, s.name, s.color, s.botId])).toEqual(before.seats.map(s => [s.kind, s.name, s.color, s.botId]));
      expect(r.seats.some(s => s.ready)).toBe(false);
      expect(r.chat.map(e => e.text)).toEqual(['good luck']);
      expect(c.draft).toBeNull();
    }
    expect((await t.me.start())).toMatchObject({ ok: false, error: { code: 'NOT_READY' } });
    await allReady(everyone(t));
    must(await t.me.start());
    await settle();
    expect(t.host.room).toMatchObject({ phase: 'planning', match: { round: 1, map: 'quarry' } });
    expect(everyone(t).every(c => c.draft === null)).toBe(true); // no plan of the last match is left
    await playOut(t);
  });

  it('is refused before the match is over', async () => {
    const t = await table(2);
    expect(await t.me.again()).toMatchObject({ ok: false, error: { code: 'NOT_FINISHED' } });
    expect(t.host.room.phase).toBe('planning');
  });

  it('opens the seats of players who are gone, and holds one whose link closed a moment ago', async () => {
    const t = await table(4);
    await playOut(t);
    t.p[0]!.clientEnd.close();
    await settle();
    await t.sched.advance(LOBBY_HOLD_MS + 1000);
    must(await t.me.kick(2));
    t.p[2]!.clientEnd.close();
    await settle();
    must(await t.me.again());
    expect(t.host.room.seats.map(s => s.kind)).toEqual(['human', 'open', 'open', 'human']);
    expect(t.host.room.seats[3]).toMatchObject({ name: 'Dee', connected: false });
    const dee = rejoin(t.host, t.p[2]!);
    await settle();
    expect(dee.client.seat).toBe(3);
    // A newcomer takes one of the open seats.
    const eve = join(t.host, 'Eve');
    await settle();
    expect(eve.client.seat).toBe(1);
  });

  it('works for a player who took over after the end', async () => {
    const t = await table(3);
    await playOut(t);
    const next = await takeOver(t.host, t.p[0]!, [t.p[1]!]);
    must(await t.p[0]!.client.again());
    await settle();
    expect(next.room.phase).toBe('lobby');
    expect(next.room.hostSeat).toBe(1);
    expect(t.p[1]!.client.room!.phase).toBe('lobby');
  });
});

describe('a solo match that stands still', () => {
  const solo = async (planMs: number): Promise<Table> => {
    const t = await table(1, { playerCount: 3, planMs }, { start: false });
    must(await t.me.setSeat(1, 'bot'));
    must(await t.me.setSeat(2, 'bot'));
    must(await t.me.start());
    return t;
  };

  it('no time runs until it is resumed; then the planning time starts again in full, and the plan is still there', async () => {
    const t = await solo(45_000);
    t.me.setDraft(planOf(3));
    await t.sched.advance(80_000);
    expect(t.host.room.phase).toBe('planning');
    expect(t.host.setPaused(true)).toBe(true);
    expect(t.host.setPaused(true)).toBe(false);
    await settle();
    expect(t.me.room).toMatchObject({ paused: true, deadline: null });
    await t.sched.advance(60 * 60_000);
    expect(t.host.room).toMatchObject({ phase: 'planning', paused: true, match: { round: 1 } });
    expect(await t.me.setReady(true)).toMatchObject({ ok: false, error: { code: 'PAUSED' } });
    expect(t.host.setPaused(false)).toBe(true);
    await settle();
    expect(t.me.room!.paused).toBeUndefined();
    expect(t.me.msLeft(t.me.room!.deadline)).toBe(90_000); // round 1 has twice the time
    expect(t.me.draft).toEqual(planOf(3));
    must(await t.me.setReady(true));
    expect(t.host.room.phase).toBe('battle');
  });

  it('never while planning without a limit, and never with other people', async () => {
    const free = await solo(0);
    expect(free.host.setPaused(true)).toBe(false);
    const t = await table(2, { planMs: 45_000 });
    expect(t.host.setPaused(true)).toBe(false);
    t.p[0]!.clientEnd.close(); // away, but still a person of this match
    await settle();
    expect(t.host.setPaused(true)).toBe(false);
  });

  it('the pause does not go with a copy of the room to another host', async () => {
    const t = await solo(45_000);
    t.host.setPaused(true);
    expect(acceptRoom(JSON.parse(JSON.stringify(t.host.room)))!.paused).toBe(true);
    const copy = new HostSession({ code: 'OTHER', hostName: 'Ann', hostToken: 'x'.repeat(20), rules: t.host['rules'], scheduler: t.sched, room: t.host.room, hostSeat: 0 });
    expect(copy.room.paused).toBeUndefined();
    copy.dispose();
  });
});
