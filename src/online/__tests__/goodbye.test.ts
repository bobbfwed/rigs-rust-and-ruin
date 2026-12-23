// How long the others wait for a host whose page went away, by what it said last: nothing but "hidden"
// (a phone that locked) 60 seconds; a goodbye (the page closes, or a phone puts it to sleep) about 8.

import { describe, it, expect } from 'vitest';
import { HIDDEN_HOST_WAIT_MS, LEAVING_HOST_WAIT_MS } from '../onlineRoom';
import type { OnlineRoom } from '../onlineRoom';
import { pass, playingTable, pump, roundOf } from './helpers';

type Three = [OnlineRoom, OnlineRoom, OnlineRoom];
const table = async (): Promise<{ w: Awaited<ReturnType<typeof playingTable>>; rooms: Three }> => {
  const w = await playingTable(3, { awayGraceMs: 600_000 });
  return { w, rooms: w.rooms as Three };
};
/** How long this player's link has heard nothing (the in-memory link has no heartbeat to say so). */
const silence = (r: OnlineRoom, ms: number): void => { (r as unknown as { conn: { silentMs(): number } }).conn.silentMs = (): number => ms; };
const leaveAll = (rooms: Three): void => { for (const r of rooms) r.leave(); };

describe('a host page that says goodbye', () => {
  it('and closes: the next player hosts about 8 s later', async () => {
    const { w, rooms } = await table();
    const [host, bea, cy] = rooms;
    const at = w.clock.now();
    host.setPageLeaving(true);
    host.setPageHidden(true); // (browsers hide a closing page after its goodbye)
    await pump(w.hub, w.clock, () => bea.client.hostLeavingAt !== null && cy.client.hostLeavingAt !== null);
    w.hub.kill(w.transports[0]!);
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.status === 'online' && cy.client.status === 'joined');
    const took = w.clock.now() - at;
    expect(took).toBeGreaterThanOrEqual(LEAVING_HOST_WAIT_MS);
    expect(took).toBeLessThan(LEAVING_HOST_WAIT_MS + 7000);
    expect(bea.client.room!.hostSeat).toBe(1);
    expect(roundOf(bea)).toBe(1);
    leaveAll(rooms);
  });

  it('but its link stays open and silent: it is given up after 8 s', async () => {
    const { w, rooms } = await table();
    const [host, bea] = rooms;
    silence(bea, 9000);
    let lostAt = 0;
    bea.subscribe(() => { if (bea.status === 'reconnecting' && lostAt === 0) lostAt = w.clock.now(); });
    const at = w.clock.now();
    host.setPageLeaving(true);
    await pass(w, 20_000);
    expect(lostAt - at).toBeGreaterThanOrEqual(LEAVING_HOST_WAIT_MS);
    expect(lostAt - at).toBeLessThan(LEAVING_HOST_WAIT_MS + 500);
    // (This host in fact runs on, so Bea finds it again and nobody takes over.)
    await pump(w.hub, w.clock, () => bea.status === 'online' && bea.client.status === 'joined');
    expect(host.role).toBe('host');
    leaveAll(rooms);
  });

  it('but is heard running on: nobody leaves it', async () => {
    const { w, rooms } = await table();
    const [host, bea, cy] = rooms;
    for (const r of [bea, cy]) silence(r, 1500);
    let lost = 0;
    for (const r of [bea, cy]) r.subscribe(() => { if (r.status !== 'online') lost++; });
    host.setPageLeaving(true);
    await pass(w, 40_000);
    expect(lost).toBe(0);
    leaveAll(rooms);
  });

  it('and is back within that time: the same host carries on, whether or not its links dropped', async () => {
    for (const asleep of [true, false]) {
      const { w, rooms } = await table();
      const [host, bea, cy] = rooms;
      host.setPageLeaving(true);
      await pump(w.hub, w.clock, () => bea.client.hostLeavingAt !== null && cy.client.hostLeavingAt !== null);
      if (asleep) w.hub.freeze(w.transports[0]!);
      await pass(w, 5000);
      if (asleep) w.hub.thaw(w.transports[0]!);
      host.setPageHidden(false);
      await pass(w, 30_000);
      expect([host.role, bea.role, cy.role]).toEqual(['host', 'client', 'client']);
      expect(rooms.every(r => r.status === 'online')).toBe(true);
      expect(host.client.room!.gen).toBe(0);
      expect(bea.client.hostLeavingAt).toBeNull();
      leaveAll(rooms);
    }
  });

  it('and is back later: it joins the new host\'s room as a player, in its own seat', async () => {
    const { w, rooms } = await table();
    const [host, bea] = rooms;
    host.setPageLeaving(true);
    await pump(w.hub, w.clock, () => bea.client.hostLeavingAt !== null);
    w.hub.freeze(w.transports[0]!);
    await pump(w.hub, w.clock, () => bea.role === 'host');
    w.hub.thaw(w.transports[0]!);
    host.setPageHidden(false);
    await pump(w.hub, w.clock, () => host.role === 'client' && host.client.status === 'joined');
    expect(host.client.seat).toBe(0);
    expect(bea.client.room!.hostSeat).toBe(1);
    leaveAll(rooms);
  });
});

describe('a host page that is only hidden', () => {
  it('(a locked phone, no goodbye) is waited for 60 s', async () => {
    const { w, rooms } = await table();
    const [host, bea] = rooms;
    host.setPageHidden(true);
    await pump(w.hub, w.clock, () => bea.client.hostHidden);
    const at = w.clock.now();
    w.hub.kill(w.transports[0]!);
    await pump(w.hub, w.clock, () => bea.role === 'host');
    expect(w.clock.now() - at).toBeGreaterThanOrEqual(HIDDEN_HOST_WAIT_MS);
    leaveAll(rooms);
  });

  it('also when it came back from its goodbye before it was hidden again', async () => {
    const { w, rooms } = await table();
    const [host, bea] = rooms;
    host.setPageLeaving(true);
    host.setPageLeaving(false); // back, still in the background
    await pump(w.hub, w.clock, () => bea.client.hostHidden && bea.client.hostLeavingAt === null);
    const at = w.clock.now();
    w.hub.kill(w.transports[0]!);
    await pump(w.hub, w.clock, () => bea.role === 'host');
    expect(w.clock.now() - at).toBeGreaterThanOrEqual(HIDDEN_HOST_WAIT_MS);
    leaveAll(rooms);
  });
});
