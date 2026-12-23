// A locked host phone must not split the match. The host's
// page freezes: its links drop and the matchmaking service forgets its room code.
//  - A host whose page was hidden first told the others so; they keep trying to reach it for
//    HIDDEN_HOST_WAIT_MS before anyone takes over.
//  - A host that wakes to find its code taken by a player who took over stops its own copy and
//    joins that game as a returning player: one match, and its device gets its seat back.

import { describe, it, expect } from 'vitest';
import { HIDDEN_HOST_WAIT_MS, OnlineRoom } from '../onlineRoom';
import { ManualScheduler } from '../../session/__tests__/helpers';
import { newWorld, playingTable, pump, settled } from './helpers';

describe('the host\'s phone locks', () => {
  it('after "my page is hidden", the others wait for the host before anyone takes over; it comes back: the same game, the same host', async () => {
    const w = await playingTable(3, { awayGraceMs: 600_000 });
    const [host, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    host.setPageHidden(true);
    await pump(w.hub, w.clock, () => bea.client.hostHidden && cy.client.hostHidden);
    const lockedAt = w.clock.now();
    w.hub.freeze(w.transports[0]!);
    await pump(w.hub, w.clock, () => w.clock.now() - lockedAt >= HIDDEN_HOST_WAIT_MS - 5000);
    expect(bea.role).toBe('client');
    expect(cy.role).toBe('client');
    expect(w.hub.isTaken(host.code)).toBe(false);
    w.hub.thaw(w.transports[0]!);
    host.setPageHidden(false);
    await pump(w.hub, w.clock, () => bea.status === 'online' && cy.status === 'online' && bea.client.status === 'joined' && cy.client.status === 'joined');
    expect(host.role).toBe('host');
    expect([bea.role, cy.role]).toEqual(['client', 'client']);
    for (const r of w.rooms) r.leave();
  });

  it('a host that wakes to find a player took over joins that game as a returning player: one game', async () => {
    const w = await playingTable(3, { awayGraceMs: 600_000 });
    const [host, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    w.hub.freeze(w.transports[0]!); // no "hidden" notice: the phone simply died
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.client.status === 'joined' && cy.status === 'online');
    w.hub.thaw(w.transports[0]!);
    await pump(w.hub, w.clock, () => host.role === 'client' && host.client.status === 'joined');
    expect(host.hostSession).toBeNull();
    expect(host.status).toBe('online');
    expect(host.client.seat).toBe(0);
    const room = bea.hostSession!.room;
    expect(room.hostSeat).toBe(1);
    expect(room.seats[0]).toMatchObject({ kind: 'human', name: 'Ann', connected: true, autopilot: false });
    for (const r of w.rooms) r.leave();
  });

  it('a woken host moves nothing on in its old copy before it learns its code was taken (its overdue time limit is held)', async () => {
    const w = newWorld();
    const hostClock = new ManualScheduler(); // the host's page has its own clock: it stops while the phone sleeps
    hostClock.t = w.clock.t;
    const host = await settled(w, OnlineRoom.host({ ...w.opts(0), scheduler: hostClock }));
    expect((await settled(w, host.client.configure({ playerCount: 3, planMs: 45_000, awayGraceMs: 600_000 }))).ok).toBe(true);
    const rooms = [host];
    for (let i = 1; i < 3; i++) rooms.push(await settled(w, OnlineRoom.join({ ...w.opts(i), code: host.code })));
    for (const r of rooms) expect((await settled(w, r.client.setReady(true))).ok).toBe(true);
    expect((await settled(w, host.client.start())).ok).toBe(true);
    await pump(w.hub, w.clock, () => rooms.every(r => r.client.room?.phase === 'planning'));
    const [, bea, cy] = rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    const session = host.hostSession!;
    const { phase } = session.room;
    let movedAfter = false;
    session.subscribe(() => {
      if (session.room.phase !== phase || session.room.seats.some(s => s.autopilot)) movedAfter = true;
    });
    w.hub.freeze(w.transports[0]!);
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.client.status === 'joined' && cy.status === 'online');
    // The phone wakes two minutes later: the planning time armed before is long overdue.
    w.hub.thaw(w.transports[0]!);
    hostClock.t += 120_000;
    await hostClock.flushDue(); // only what is due now: the overdue time limit (not the hold's own bound)
    expect(movedAfter).toBe(false);
    await pump(w.hub, w.clock, () => host.role === 'client' && host.client.status === 'joined');
    expect(movedAfter).toBe(false);
    expect(host.hostSession).toBeNull();
    for (const r of rooms) r.leave();
  });
});
