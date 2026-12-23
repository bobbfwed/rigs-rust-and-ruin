// A host may move the match on only while it can show it is still the room's host (wakeHold.ts): a
// player's link is alive, or the matchmaking service said lately that it still holds the room code.
// The case to prevent: the host's page in the background kept running slowly, its
// links closed, the service dropped its registration without telling it, a player took over after
// the 60-second wait, and the old host went on alone: two matches.

import { describe, it, expect } from 'vitest';
import { OnlineRoom } from '../onlineRoom';
import type { RoomSettings } from '../../session/room';
import { AFTER_HOLD_MIN_MS } from '../../session/wakeHold';
import { ManualScheduler, planOf } from '../../session/__tests__/helpers';
import { autoplay, newWorld, pass, playingTable, pump, roundOf, settled } from './helpers';
import type { World } from './helpers';

async function lobbyTable(players: number, settings: Partial<RoomSettings> = {}): Promise<World> {
  const w = newWorld();
  const host = await settled(w, OnlineRoom.host(w.opts(0)));
  expect((await settled(w, host.client.configure({ playerCount: players, ...settings }))).ok).toBe(true);
  const rooms = [host];
  for (let i = 1; i < players; i++) rooms.push(await settled(w, OnlineRoom.join({ ...w.opts(i), code: host.code })));
  for (const r of rooms.slice(1)) expect((await settled(w, r.client.setReady(true))).ok).toBe(true);
  return { ...w, rooms };
}

describe('a host that may have been replaced', () => {
  it('in the lobby: hidden, links gone, registration dropped; nothing of its copy moves; shown again it joins the other game', async () => {
    const w = await lobbyTable(3);
    const [ann, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    ann.setPageHidden(true);
    await pump(w.hub, w.clock, () => bea.client.hostHidden && cy.client.hostHidden);
    const old = ann.hostSession!;
    w.hub.drop(w.transports[0]!); // the service forgets Ann's code; Ann's page is told nothing
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.client.status === 'joined' && cy.status === 'online');
    // More than the lobby's 30-second hold has passed: Ann's copy opened no seat, reset no Ready.
    expect(old.isolated).toBe(true);
    expect(old.waitingForLease).toBe(true);
    expect(old.room.seats.map(s => [s.kind, s.ready])).toEqual([['human', false], ['human', true], ['human', true]]);
    expect(ann.role).toBe('host'); // it still believes it hosts: nothing told it otherwise
    ann.setPageHidden(false); // shown again: it asks the service at once
    await pump(w.hub, w.clock, () => ann.role === 'client' && ann.client.status === 'joined' && ann.status === 'online');
    expect(ann.hostSession).toBeNull();
    const room = bea.hostSession!.room;
    expect(room.hostSeat).toBe(1);
    expect(room.seats[0]).toMatchObject({ kind: 'human', name: 'Ann', connected: true });
    expect(w.rooms.filter(r => r.role === 'host')).toEqual([bea]); // exactly one game
    for (const r of w.rooms) r.leave();
  });

  it('in a match: its time limits and away rules wait; nothing it did alone reaches the match that replaced it', async () => {
    const w = await playingTable(3, { planMs: 45_000, awayGraceMs: 20_000 });
    const [ann, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    ann.setPageHidden(true);
    await pump(w.hub, w.clock, () => bea.client.hostHidden && cy.client.hostHidden);
    const old = ann.hostSession!;
    let moved = false;
    old.subscribe(() => { if (old.room.phase !== 'planning' || old.room.seats.some(s => s.autopilot)) moved = true; });
    w.hub.drop(w.transports[0]!);
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.client.status === 'joined' && cy.status === 'online');
    expect(moved).toBe(false);
    ann.setPageHidden(false);
    await pump(w.hub, w.clock, () => ann.role === 'client' && ann.client.status === 'joined');
    expect(moved).toBe(false);
    const room = bea.hostSession!.room;
    expect(room.gen).toBe(1);
    expect(room.seats[0]).toMatchObject({ name: 'Ann', connected: true });
    expect(ann.client.room).toEqual(room);
    for (const r of w.rooms) r.leave();
  });

  it('visible but its network gone: "not connected" while the service does not answer; then it learns the code was taken', async () => {
    const w = await playingTable(3, { planMs: 45_000 });
    const [ann, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    const old = ann.hostSession!;
    let waited = false;
    ann.subscribe(() => { if (ann.waitingForConnection) waited = true; });
    w.hub.freeze(w.transports[0]!); // links gone and the service out of reach
    await pump(w.hub, w.clock, () => waited && bea.role === 'host');
    expect(old.room.phase).toBe('planning');
    expect(old.waitingForLease).toBe(true);
    w.hub.thaw(w.transports[0]!);
    await pump(w.hub, w.clock, () => ann.role === 'client' && ann.client.status === 'joined');
    expect(old.room.phase).toBe('planning');
    expect(w.rooms.filter(r => r.role === 'host')).toEqual([bea]);
    for (const r of w.rooms) r.leave();
  });

  it('when its only other player really left: the service says "held", the away rules run, the match goes on', async () => {
    const w = await playingTable(2, { awayGraceMs: 20_000 });
    const [ann, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    const host = ann.hostSession!;
    const stop = autoplay(ann, w.clock);
    bea.leave();
    await pump(w.hub, w.clock, () => roundOf(ann) === 3);
    stop();
    expect(host.isolated).toBe(true);
    expect(host.room.seats[1]).toMatchObject({ connected: false, autopilot: true });
    expect(ann.role).toBe('host');
    expect(ann.roomCodeChecks).toBeGreaterThanOrEqual(1);
    ann.leave();
  });

  it('a room whose other seats are all plain bots is never held, even hidden', async () => {
    const w = newWorld();
    const ann = await settled(w, OnlineRoom.host(w.opts(0)));
    expect((await settled(w, ann.client.configure({ playerCount: 2 }))).ok).toBe(true);
    expect((await settled(w, ann.client.setSeat(1, 'bot'))).ok).toBe(true);
    expect((await settled(w, ann.client.start())).ok).toBe(true);
    ann.setPageHidden(true);
    const stop = autoplay(ann, w.clock);
    await pump(w.hub, w.clock, () => roundOf(ann) === 3);
    stop();
    expect(ann.hostSession!.isolated).toBe(false);
    ann.leave();
  });
});

/** Bea leaves a match of two for good: Ann is isolated (a person's seat, no seated link alive). */
async function aloneWithAbsentFriend(settings: Partial<RoomSettings> = {}): Promise<{ w: World; ann: OnlineRoom }> {
  const w = await playingTable(2, { awayGraceMs: 0, planMs: 0, ...settings });
  const [ann, bea] = w.rooms as [OnlineRoom, OnlineRoom];
  bea.leave();
  const waits = settings.awayPolicy === 'wait' || (settings.awayGraceMs ?? 0) > 0;
  await pump(w.hub, w.clock, () => ann.hostSession!.isolated && (waits || ann.hostSession!.room.seats[1]!.autopilot));
  return { w, ann };
}

describe('how often the host checks', () => {
  it('a 3-player partial split (the service forgets Ann while Cy\'s link lives, Bea\'s link dies) ends in exactly one match', async () => {
    const w = await playingTable(3);
    const [ann, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    w.hub.forget(w.transports[0]!);
    for (const l of w.hub.links()) if (l.joiner === w.transports[1]) l.sever();
    await pump(w.hub, w.clock, () => bea.role === 'host' && ann.role === 'client' && ann.client.status === 'joined'
      && cy.client.status === 'joined' && cy.status === 'online');
    expect(w.rooms.filter(r => r.role === 'host')).toEqual([bea]);
    for (const r of w.rooms) r.leave();
  });

  it('isolated and idle for an hour: no check after the first', async () => {
    const { w, ann } = await aloneWithAbsentFriend({ awayPolicy: 'wait', awayGraceMs: 600_000 });
    await pump(w.hub, w.clock, () => ann.roomCodeChecks >= 1); // the check after Bea's link closed
    const before = ann.roomCodeChecks;
    expect(before).toBe(1);
    const t0 = w.clock.now();
    w.clock.setTimeout(() => undefined, 3_600_000); // (the hour passes; nothing else need be due)
    await pump(w.hub, w.clock, () => w.clock.now() - t0 >= 3_600_000, 2 * 3_600_000);
    expect(ann.roomCodeChecks).toBe(before);
    ann.leave();
  });

  it('an hour of play with an absent friend (a bot in their seat) needs at most about 70 checks', async () => {
    const { w, ann } = await aloneWithAbsentFriend();
    const stop = autoplay(ann, w.clock, 60_000);
    const t0 = w.clock.now();
    await pump(w.hub, w.clock, () => w.clock.now() - t0 >= 3_600_000 || ann.client.room!.phase === 'finished', 2 * 3_600_000);
    stop();
    expect(roundOf(ann)).toBeGreaterThan(3);
    expect(ann.roomCodeChecks).toBeLessThanOrEqual(70);
    ann.leave();
  });

  it('just back from hidden with nobody connected: the reveal waits for the answer, then comes by itself', async () => {
    const { w, ann } = await aloneWithAbsentFriend();
    w.hub.confirmDelayMs = 7000;
    ann.setPageHidden(true);
    await pass(w, 1000);
    ann.setPageHidden(false);
    const t0 = w.clock.now();
    expect((await settled(w, ann.client.setReady(true, planOf(1)))).ok).toBe(true);
    expect(ann.hostSession!.room).toMatchObject({ phase: 'planning' });
    expect(ann.hostSession!.room.seats[0]!.ready).toBe(true);
    await pump(w.hub, w.clock, () => ann.hostSession!.room.phase === 'battle');
    expect(w.clock.now() - t0).toBeGreaterThanOrEqual(6000); // it waited for the check
    expect(ann.hostSession!.room.battle!.plans[0]).toEqual(planOf(1));
    ann.leave();
  });

  it('a risk signal ends the lease at once', async () => {
    const { w, ann } = await aloneWithAbsentFriend();
    w.hub.confirmDelayMs = 7000;
    ann.networkChanged();
    expect(ann.hostSession!.waitingForLease).toBe(true);
    await pump(w.hub, w.clock, () => !ann.hostSession!.waitingForLease);
    ann.leave();
  });

  it('a new player connection renews the lease without a check', async () => {
    const { w, ann } = await aloneWithAbsentFriend({ awayPolicy: 'wait', awayGraceMs: 600_000 });
    await pump(w.hub, w.clock, () => ann.roomCodeChecks >= 1);
    const checks = ann.roomCodeChecks;
    const t0 = w.clock.now();
    w.clock.setTimeout(() => undefined, 120_001);
    await pump(w.hub, w.clock, () => w.clock.now() - t0 > 120_000); // the lease has run out by now
    const back = await settled(w, OnlineRoom.join({ ...w.opts(1), code: ann.code }));
    await pump(w.hub, w.clock, () => back.client.status === 'joined');
    expect(ann.roomCodeChecks).toBe(checks);
    back.leave();
    ann.leave();
  });

});

/** Step the world in 5-second beats until `cond`, calling `each` at every beat. */
async function beats(w: World, cond: () => boolean, each: () => void, limitMs = 30 * 60_000): Promise<void> {
  const t0 = w.clock.now();
  while (!cond()) {
    if (w.clock.now() - t0 > limitMs) throw new Error('beats: time limit');
    const target = w.clock.now() + 5_000;
    w.clock.setTimeout(() => undefined, 5_000);
    await pump(w.hub, w.clock, () => w.clock.now() >= target);
    each();
  }
}

describe('the host clock', () => {
  it('an idle, visible, connected host: a 90 s limit ends in about 90 s, its countdown never rises', async () => {
    const { w, ann } = await aloneWithAbsentFriend({ planMs: 45_000 }); // round 1: double
    const start = w.clock.now();
    const shown: number[] = [];
    await beats(w, () => ann.hostSession!.room.phase !== 'planning' || roundOf(ann) > 1, () => {
      const r = ann.client.room!;
      if (r.phase === 'planning' && r.match!.round === 1) shown.push(ann.client.msLeft(r.deadline)!);
    });
    expect(w.clock.now() - start).toBeLessThanOrEqual(90_000 + 15_000); // one check at most, and the 5 s beat
    for (let i = 1; i < shown.length; i++) expect(shown[i]!).toBeLessThanOrEqual(shown[i - 1]!);
    ann.leave();
  });

  it('while the service does not answer the clock stands still; after it, a limit that came due has 15 s again', async () => {
    const { w, ann } = await aloneWithAbsentFriend({ planMs: 45_000 });
    w.hub.freeze(w.transports[0]!); // the host's network is gone
    await pump(w.hub, w.clock, () => ann.hostSession!.clockStopped && ann.client.clockStopped);
    const frozen = ann.client.msLeft(ann.client.room!.deadline)!;
    const t0 = w.clock.now();
    await beats(w, () => w.clock.now() - t0 >= 5 * 60_000, () => {
      expect(ann.client.msLeft(ann.client.room!.deadline)).toBe(frozen); // the countdown stands still
    });
    expect(ann.hostSession!.room.phase).toBe('planning');
    expect(ann.waitingForConnection).toBe(true);
    w.hub.thaw(w.transports[0]!);
    await pump(w.hub, w.clock, () => !ann.hostSession!.clockStopped && !ann.client.clockStopped);
    expect(ann.hostSession!.room.phase).toBe('planning'); // not ended at once
    expect(ann.client.msLeft(ann.client.room!.deadline)!).toBeGreaterThanOrEqual(AFTER_HOLD_MIN_MS - 1_000);
    ann.leave();
  });

  it('a host that slept past the limit still has 15 s when it wakes', async () => {
    const w = newWorld();
    const hostClock = new ManualScheduler();
    hostClock.t = w.clock.t;
    const ann = await settled(w, OnlineRoom.host({ ...w.opts(0), scheduler: hostClock }));
    expect((await settled(w, ann.client.configure({ playerCount: 2, planMs: 45_000 }))).ok).toBe(true);
    const bea = await settled(w, OnlineRoom.join({ ...w.opts(1), code: ann.code }));
    for (const r of [ann, bea]) expect((await settled(w, r.client.setReady(true))).ok).toBe(true);
    expect((await settled(w, ann.client.start())).ok).toBe(true);
    hostClock.t += 200_000; // the phone slept through the whole planning time
    await hostClock.flushDue(); // it wakes: the limit is long overdue: the wake hold
    expect(ann.hostSession!.room.phase).toBe('planning');
    await hostClock.advance(5_000); // the wake hold ends
    await pump(w.hub, w.clock, () => true);
    expect(ann.hostSession!.room.phase).toBe('planning'); // not ended at once
    expect(ann.client.msLeft(ann.hostSession!.room.deadline)!).toBeGreaterThanOrEqual(AFTER_HOLD_MIN_MS - 1_000);
    for (const r of [ann, bea]) r.leave();
  });

  it('a player who rejoins after the host was held 5 minutes sees the same countdown as the host', async () => {
    const w = await playingTable(2, { planMs: 180_000, awayGraceMs: 600_000 }, {}, { retries: 1000 }); // (Bea keeps trying)
    const [ann, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    w.hub.freeze(w.transports[1]!); // Bea's phone loses its network: her link dies, she cannot rejoin
    await pump(w.hub, w.clock, () => ann.hostSession!.isolated);
    ann.setPageHidden(true); // the host hides: the clock stops (isolated and hidden)
    await pump(w.hub, w.clock, () => ann.hostSession!.clockStopped);
    const t0 = w.clock.now();
    await beats(w, () => w.clock.now() - t0 >= 5 * 60_000, () => undefined);
    ann.setPageHidden(false);
    w.hub.thaw(w.transports[1]!);
    await pump(w.hub, w.clock, () => bea.client.status === 'joined' && bea.status === 'online' && !ann.hostSession!.clockStopped);
    const a = ann.client.msLeft(ann.client.room!.deadline)!;
    const b = bea.client.msLeft(bea.client.room!.deadline)!;
    expect(Math.abs(a - b)).toBeLessThan(1_500);
    expect(a).toBeGreaterThan(0);
    for (const r of w.rooms) r.leave();
  });

  it('a take-over after a hold: the new host\'s limit is sensible', async () => {
    const w = await playingTable(2, { planMs: 45_000 });
    const [ann, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    ann.setPageHidden(true);
    await pump(w.hub, w.clock, () => bea.client.hostHidden);
    w.hub.drop(w.transports[0]!);
    await pump(w.hub, w.clock, () => bea.role === 'host' && bea.status === 'online');
    await pump(w.hub, w.clock, () => true);
    const left = bea.client.msLeft(bea.hostSession!.room.deadline)!;
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThanOrEqual(90_000);
    for (const r of w.rooms) r.leave();
  });

  it('a burst of 50 network changes in 10 s starts one check', async () => {
    const { w, ann } = await aloneWithAbsentFriend({ awayPolicy: 'wait', awayGraceMs: 600_000 });
    await pump(w.hub, w.clock, () => ann.roomCodeChecks >= 1);
    const before = ann.roomCodeChecks;
    for (let i = 0; i < 50; i++) {
      ann.networkChanged();
      const target = w.clock.now() + 200;
      w.clock.setTimeout(() => undefined, 200);
      await pump(w.hub, w.clock, () => w.clock.now() >= target);
    }
    expect(ann.roomCodeChecks).toBe(before + 1);
    ann.leave();
  });
});

describe('a hidden next-in-line page', () => {
  it('does not take over while hidden; it keeps trying, and takes over once shown', async () => {
    const w = await playingTable(2);
    const [ann, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    bea.setPageHidden(true);
    w.hub.kill(w.transports[0]!);
    const start = w.clock.now();
    await pump(w.hub, w.clock, () => w.clock.now() - start > 5 * 60_000);
    expect(bea.role).toBe('client');
    expect(bea.status).toBe('reconnecting');
    bea.setPageHidden(false);
    await pump(w.hub, w.clock, () => bea.role === 'host' && bea.status === 'online');
    ann.leave();
    bea.leave();
  });
});
