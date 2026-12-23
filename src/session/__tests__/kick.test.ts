// The host removes a player ("kick"): during a match a bot plays the seat at once (skipping the
// away countdown) until the player comes back; in the lobby the seat opens. It is never a ban.

import { describe, it, expect } from 'vitest';
import type { RoomSettings } from '../room';
import { planningWaitsFor } from '../room';
import { STAND_IN_BOT } from '../botLevels';
import { fakeRules } from '../fakeRules';
import { join, newLobby, planOf, rejoin, settle } from './helpers';
import type { Joined, Lobby } from './helpers';

const BEA = 'tok-bea-0123456789';
const removedNote = 'Bea was removed by the host; a bot plays their seat.';

/** Ann hosts, Bea joins, seat 2 is a bot; the match is started. */
async function table(settings: Partial<RoomSettings> = {}): Promise<Lobby & { bea: Joined }> {
  const lobby = await newLobby({ settings: { playerCount: 3, awayPolicy: 'bot', awayGraceMs: 60_000, ...settings } });
  const bea = join(lobby.host, 'Bea', BEA);
  await settle();
  expect(await lobby.me.setSeat(2, 'bot', 'medium')).toEqual({ ok: true });
  await lobby.me.setReady(true);
  await bea.client.setReady(true);
  expect(await lobby.me.start()).toEqual({ ok: true });
  return { ...lobby, bea };
}

describe('removing a player during a match', () => {
  it('during the away countdown: a bot takes the seat at once, and the old timer never fires', async () => {
    const l = await table();
    const { host, me, sched, bea } = l;
    bea.clientEnd.close();
    await settle();
    const away = host.room.seats[1]!;
    expect(away).toMatchObject({ connected: false, autopilot: false });
    expect(away.awaySince).not.toBeNull();

    expect(await me.kick(1)).toEqual({ ok: true });
    expect(host.room.seats[1]).toMatchObject({ connected: false, awaySince: away.awaySince, autopilot: true, botId: STAND_IN_BOT });
    expect(host.room.log.some(e => e.text === removedNote)).toBe(true);

    // The countdown that was running is gone: nothing more happens to the seat when it would end.
    await sched.advance(60_000);
    expect(host.room.log.some(e => e.text.startsWith('A bot plays for Bea'))).toBe(false);
    expect(host.room.seats[1]).toMatchObject({ autopilot: true, botId: STAND_IN_BOT });

    // Bea's device was only disconnected (it never heard it was removed): its page's own reconnect is
    // told it was removed, so the removal sticks; joining again from a fresh page gets the seat back.
    rejoin(host, bea);
    await settle();
    await sched.advance(50);
    expect(bea.client.closedWhy).toBe('kicked');
    expect(host.room.seats[1]).toMatchObject({ connected: false, autopilot: true });
    const back = join(host, 'Bea', BEA);
    await settle();
    expect(back.client.seat).toBe(1);
    expect(host.room.seats[1]).toMatchObject({ connected: true, awaySince: null, autopilot: false, botId: null });
    expect(host.room.log.at(-1)!.text).toBe('Bea is back.');
    host.dispose();
  });

  it('a connected player is disconnected with "kicked", and the round goes on without them straight away', async () => {
    const l = await table();
    const { host, me, sched, bea } = l;
    expect((await me.setReady(true, planOf(1))).ok).toBe(true);
    expect(bea.client.setDraft(planOf(2))).toBe(true);
    await settle();
    expect(host.room.phase).toBe('planning'); // it waits for Bea

    expect(await me.kick(1)).toEqual({ ok: true });
    await sched.advance(50);
    expect(bea.client.status).toBe('closed');
    expect(bea.client.closedWhy).toBe('kicked');
    expect(bea.clientEnd.open).toBe(false);
    expect(host.room.seats[1]).toMatchObject({ connected: false, autopilot: true, botId: STAND_IN_BOT });
    expect(host.room.seats[1]!.awaySince).not.toBeNull();
    // Nobody is left to wait for: the battle begins, with the bot's plan for the seat, not Bea's.
    expect(host.room.phase).toBe('battle');
    expect(host.room.battle!.plans[0]).toEqual(planOf(1));
    expect(host.room.battle!.plans[1]).toEqual(fakeRules.botPlan(host.room.match!, 1, STAND_IN_BOT));
    host.dispose();
  });

  it('the removed player joins again from the same device and gets the seat back', async () => {
    const { host, me, sched, bea } = await table();
    expect(await me.kick(1)).toEqual({ ok: true });
    await sched.advance(50);
    expect(bea.client.closedWhy).toBe('kicked');

    const again = join(host, 'Bea', BEA);
    await settle();
    expect(again.client.closedWhy).toBeNull();
    expect(again.client.seat).toBe(1);
    expect(host.room.seats[1]).toMatchObject({ name: 'Bea', connected: true, awaySince: null, autopilot: false, botId: null });
    expect(host.room.log.at(-1)!.text).toBe('Bea is back.');
    host.dispose();
  });

  it('the removed player can also come back by name from another device', async () => {
    const { host, me, sched } = await table();
    expect(await me.kick(1)).toEqual({ ok: true });
    await sched.advance(50);

    const phone = join(host, 'bea', 'tok-bea-phone-0123456789');
    await settle();
    expect(phone.client.seat).toBe(1);
    expect(host.room.seats[1]).toMatchObject({ name: 'Bea', connected: true, autopilot: false, botId: null });
    host.dispose();
  });

  it('works under the "wait" away rule too', async () => {
    const { host, me, sched, bea } = await table({ awayPolicy: 'wait' });
    bea.clientEnd.close();
    await settle();
    await sched.advance(120_000);
    expect(host.room.seats[1]).toMatchObject({ connected: false, autopilot: false }); // the match waits for Bea

    expect(await me.kick(1)).toEqual({ ok: true });
    expect(host.room.seats[1]).toMatchObject({ connected: false, autopilot: true, botId: STAND_IN_BOT });
    expect(planningWaitsFor(host.room)).toEqual([0]); // only Ann is left
    host.dispose();
  });

  it('is refused from anyone but the host, and for the host\'s own seat or a bot seat', async () => {
    const { host, me, bea } = await table();
    expect(await bea.client.kick(0)).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    expect(await bea.client.kick(1)).toMatchObject({ ok: false, error: { code: 'NOT_HOST' } });
    expect(await me.kick(0)).toMatchObject({ ok: false, error: { code: 'BAD_SEAT' } });
    expect(await me.kick(2)).toMatchObject({ ok: false, error: { code: 'BAD_SEAT' } });
    expect(await me.kick(9)).toMatchObject({ ok: false, error: { code: 'BAD_SEAT' } });
    expect(host.room.seats.map(s => s.autopilot)).toEqual([false, false, false]);
    expect(host.room.seats[1]!.connected).toBe(true);
    host.dispose();
  });
});

describe('removing a player in the lobby', () => {
  it('opens the seat, and the same device may join again', async () => {
    const { host, me, sched } = await newLobby({ settings: { playerCount: 2 } });
    const bea = join(host, 'Bea', BEA);
    await settle();
    expect(bea.client.seat).toBe(1);

    expect(await me.kick(1)).toEqual({ ok: true });
    await sched.advance(50);
    expect(bea.client.closedWhy).toBe('kicked');
    expect(host.room.seats[1]).toMatchObject({ kind: 'open' });

    const again = join(host, 'Bea', BEA);
    await settle();
    expect(again.client.closedWhy).toBeNull();
    expect(again.client.seat).toBe(1);
    expect(host.room.seats[1]).toMatchObject({ kind: 'human', name: 'Bea', connected: true, ready: false });
    host.dispose();
  });
});
