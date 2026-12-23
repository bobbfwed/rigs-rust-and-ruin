// The online room lifecycle over the asynchronous, size-limited memory hub: whole matches, a dropped
// link, host hand-over (also of two players at once, and in a battle), giving up, deliberate closes.

import { describe, it, expect } from 'vitest';
import { STAND_IN_BOT } from '../../session/botLevels';
import { fakeRules } from '../../session/fakeRules';
import { runBattle } from '../../session/rules';
import { planOf } from '../../session/__tests__/helpers';
import { JoinError } from '../../net/conn';
import { OnlineRoom } from '../onlineRoom';
import type { OnlineStatus } from '../onlineRoom';
import { autoplay, newWorld, pass, playingTable, pump, roundOf, settled, tokenFor } from './helpers';

const hostOf = (rooms: OnlineRoom[]): OnlineRoom[] => rooms.filter(r => r.role === 'host' && r.status !== 'closed');
const finished = (rooms: OnlineRoom[]): boolean => rooms.every(r => r.client.room?.phase === 'finished');

function history(room: OnlineRoom): OnlineStatus[] {
  const seen: OnlineStatus[] = [room.status];
  room.subscribe(() => { if (seen[seen.length - 1] !== room.status) seen.push(room.status); });
  return seen;
}

describe('online room over the memory hub', () => {
  it('a host and seven clients play a whole match; every browser ends with the same state', async () => {
    const w = await playingTable(8);
    const [host] = w.rooms as [OnlineRoom];
    expect(host.role).toBe('host');
    expect(w.rooms.slice(1).map(r => r.client.seat)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const stops = w.rooms.map(r => autoplay(r, w.clock));
    await pump(w.hub, w.clock, () => finished(w.rooms));
    stops.forEach(s => s());
    const final = host.hostSession!.room;
    expect(final.match!.over).toBe(true);
    for (const r of w.rooms) expect(r.client.room).toEqual(final);
    expect(host.hostSession!.records).toEqual([]);
    expect(w.hub.oversize).toBe(0);
    expect(w.rooms.every(r => r.status === 'online')).toBe(true);
  }, 60_000);

  it('a client whose own link drops reconnects without anyone noticing a host change', async () => {
    const w = await playingTable(4, { awayPolicy: 'wait' });
    const [host, , cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom, OnlineRoom];
    const histories = w.rooms.map(history);
    const stops = w.rooms.map(r => autoplay(r, w.clock));
    await pump(w.hub, w.clock, () => roundOf(host) === 2);
    w.hub.sever(w.transports[2]!);
    await pump(w.hub, w.clock, () => cy.status === 'reconnecting');
    await pump(w.hub, w.clock, () => cy.status === 'online' && cy.client.status === 'joined' && host.hostSession!.room.seats[2]!.connected);
    expect(cy.client.seat).toBe(2);
    await pump(w.hub, w.clock, () => roundOf(host) === 4);
    stops.forEach(s => s());
    expect(hostOf(w.rooms)).toEqual([host]);
    expect(histories[2]).toEqual(['online', 'reconnecting', 'online']);
    for (const i of [0, 1, 3]) expect(histories[i]).toEqual(['online']);
    expect(host.hostSession!.room.log.some(e => /took over as host/.test(e.text))).toBe(false);
  }, 60_000);

  it('when the host vanishes, exactly one successor takes over under the same code and the match is played out', async () => {
    // The old code stays registered for 6 s after the host dies, as the PeerJS service does.
    const w = await playingTable(4, { awayPolicy: 'bot', awayGraceMs: 5000 }, { releaseDelayMs: 6000 });
    const [ann, bea, cy, dee] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom, OnlineRoom];
    const histories = w.rooms.map(history);
    // Everyone has a plan; Cy is ready. The host dies in the middle of planning.
    cy.client.setDraft(planOf(33));
    expect((await settled(w, cy.client.setReady(true))).ok).toBe(true);
    dee.client.setDraft(planOf(44));
    await pass(w, 1000);
    w.hub.kill(w.transports[0]!);
    ann.leave(); // the vanished browser's leftovers stop too
    await pump(w.hub, w.clock, () => bea.role === 'host' && [cy, dee].every(r => r.status === 'online' && r.client.status === 'joined'));
    expect(hostOf([bea, cy, dee])).toEqual([bea]);
    expect(bea.code).toBe(ann.code);
    expect(histories[1]).toEqual(['online', 'reconnecting', 'taking-over', 'online']);
    expect(histories[2]).toEqual(['online', 'reconnecting', 'online']);
    expect([bea, cy, dee].map(r => r.client.seat)).toEqual([1, 2, 3]);
    const { match } = bea.hostSession!.room;
    expect(cy.client.draft).toEqual(planOf(33));
    await settled(w, dee.client.setReady(true)); // with the plan made before the hand-over
    await settled(w, bea.client.setReady(true, planOf(22)));
    await pump(w.hub, w.clock, () => bea.client.room!.phase === 'battle');
    expect(bea.client.room!.battle!.plans).toEqual([fakeRules.botPlan(match!, 0, STAND_IN_BOT), planOf(22), planOf(33), planOf(44)]);

    const stops = [bea, cy, dee].map(r => autoplay(r, w.clock));
    await pump(w.hub, w.clock, () => finished([bea, cy, dee]));
    stops.forEach(s => s());
    const final = bea.hostSession!.room;
    expect(final.seats[0]).toMatchObject({ connected: false, autopilot: true });
    expect(cy.client.room).toEqual(final);
    expect(dee.client.room).toEqual(final);
    expect(bea.hostSession!.records).toEqual([]);
    expect(w.hub.oversize).toBe(0);
  }, 60_000);

  it('when the host vanishes in a battle, every browser finishes it and the new host moves on', async () => {
    const w = await playingTable(3);
    const [ann, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    for (const r of w.rooms) await settled(w, r.client.setReady(true, planOf(r.client.seat!)));
    await pump(w.hub, w.clock, () => w.rooms.every(r => r.runner.running));
    const { match, battle } = cy.client.room!;
    w.hub.kill(w.transports[0]!);
    ann.leave();
    await pump(w.hub, w.clock, () => bea.role === 'host' && bea.client.room!.phase === 'planning' && cy.client.room!.phase === 'planning' && cy.client.status === 'joined');
    expect(cy.client.room!.match).toEqual(runBattle(fakeRules, match!, battle!.plans).state);
    expect(bea.hostSession!.records).toEqual([]);
    for (const r of [bea, cy]) r.leave();
  });

  it('when the host and the first successor vanish together, the next in line takes over', async () => {
    const w = await playingTable(4, { awayPolicy: 'bot', awayGraceMs: 5000 });
    const [ann, bea, cy, dee] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom, OnlineRoom];
    w.hub.kill(w.transports[0]!);
    w.hub.kill(w.transports[1]!);
    ann.leave();
    await pump(w.hub, w.clock, () => cy.role === 'host' && dee.status === 'online' && dee.client.status === 'joined');
    expect(hostOf([cy, dee])).toEqual([cy]);
    expect(cy.code).toBe(ann.code);
    expect(dee.client.seat).toBe(3);
    // Bea's browser is offline: it tries to take over, cannot, and ends up lost.
    await pump(w.hub, w.clock, () => bea.status === 'lost');
    expect(bea.role).toBe('client');
    const stops = [cy, dee].map(r => autoplay(r, w.clock));
    await pump(w.hub, w.clock, () => roundOf(cy) === 3);
    stops.forEach(s => s());
    expect(cy.hostSession!.room.seats.slice(0, 2).every(s => s.autopilot)).toBe(true);
  }, 60_000);

  it('goes "lost" when nobody can host the code; the copy it kept can be hosted under a new one', async () => {
    // The dead host's code is never released, so nobody can register it again.
    const w = await playingTable(3, {}, { releaseDelayMs: Infinity }, { retries: 6 });
    const [ann, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    const histories = w.rooms.map(history);
    w.hub.kill(w.transports[0]!);
    ann.leave();
    await pump(w.hub, w.clock, () => bea.status === 'lost' && cy.status === 'lost');
    expect(histories[1]).toEqual(['online', 'reconnecting', 'taking-over', 'lost']);
    // Cy waited for Bea, then tried to take over itself after half its retries.
    expect(histories[2]).toEqual(['online', 'reconnecting', 'taking-over', 'lost']);
    expect(w.clock.pending).toBe(0); // no timers left behind

    const copy = cy.client.room!;
    const again = await settled(w, OnlineRoom.host({ ...w.opts(2), copy: { room: copy, seat: 2 } }));
    expect(again.code).not.toBe(ann.code);
    const back = await settled(w, OnlineRoom.join({ ...w.opts(1), token: tokenFor('Bea', 'two'), code: again.code }));
    expect(back.client.seat).toBe(1); // by name
    expect(again.client.room).toMatchObject({ phase: 'planning', hostSeat: 2, match: copy.match });
  }, 60_000);
});

describe('online room edges', () => {
  it('a join to an unknown code rejects with no-room; a full room rejects and leaves nothing behind', async () => {
    const w = newWorld();
    const missing = await settled(w, OnlineRoom.join({ ...w.opts(1), code: 'ZZZZZ' }).catch((e: unknown) => e));
    expect(missing).toBeInstanceOf(JoinError);
    expect((missing as JoinError).kind).toBe('no-room');
    expect(await OnlineRoom.join({ ...w.opts(1), code: 'nope' }).catch((e: unknown) => (e as JoinError).kind)).toBe('no-room');
    const host = await settled(w, OnlineRoom.host(w.opts(0)));
    await settled(w, host.client.configure({ playerCount: 2 }));
    await settled(w, OnlineRoom.join({ ...w.opts(1), code: host.code }));
    const full = await settled(w, OnlineRoom.join({ ...w.opts(2), code: host.code }).catch((e: unknown) => e));
    expect(full).toBeInstanceOf(JoinError);
    expect((full as JoinError).message).toMatch(/full/);
    await pump(w.hub, w.clock, () => w.hub.links().length === 1);
  });

  it('another build of the game is refused at the door, with both versions named', async () => {
    const w = newWorld();
    const host = await settled(w, OnlineRoom.host({ ...w.opts(0), appVersion: '0.0.1+aaaaaaa' }));
    const e = await settled(w, OnlineRoom.join({ ...w.opts(1), appVersion: '0.0.2+bbbbbbb', code: host.code }).catch((x: unknown) => x));
    expect(e).toMatchObject({ kind: 'version', message: 'The host is on 0.0.01 and you are on 0.0.02. Everyone refresh the page, then join again.' });
  });

  it('a fixed code that is taken is refused; without a code a fresh one is used', async () => {
    const w = newWorld();
    const a = await settled(w, OnlineRoom.host({ ...w.opts(0), code: 'kqmtv' }));
    expect(a.code).toBe('KQMTV');
    const err = await settled(w, OnlineRoom.host({ ...w.opts(1), code: 'KQMTV' }).catch((e: unknown) => e));
    expect((err as JoinError).kind).toBe('code-taken');
    const b = await settled(w, OnlineRoom.host(w.opts(1)));
    expect(b.code).toMatch(/^[A-HJ-NP-Z]{5}$/);
    expect(b.code).not.toBe('KQMTV');
  });

  it('a removed player\'s device stops: status closed, no reconnect attempts (joining again is up to them)', async () => {
    const w = await playingTable(3, { awayPolicy: 'wait' });
    const [ann, , cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    const h = history(cy);
    expect((await settled(w, ann.client.kick(2))).ok).toBe(true);
    await pump(w.hub, w.clock, () => cy.status === 'closed');
    expect(cy.closedWhy).toBe('kicked');
    expect(ann.hostSession!.room.seats[2]).toMatchObject({ connected: false, autopilot: true, botId: STAND_IN_BOT });
    await pass(w, 10 * 60_000);
    expect(h).toEqual(['online', 'closed']);
  });

  it('a host that leaves on purpose hands the match over, or ends it for everyone', async () => {
    const w = await playingTable(3, { awayPolicy: 'bot', awayGraceMs: 1000 });
    const [ann, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    ann.leave();
    expect(ann.status).toBe('closed');
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.status === 'online' && cy.client.status === 'joined');
    const stops = [bea, cy].map(r => autoplay(r, w.clock));
    await pump(w.hub, w.clock, () => roundOf(bea) === 3);
    stops.forEach(s => s());
    bea.leave({ endRoom: true });
    await pump(w.hub, w.clock, () => cy.status === 'closed');
    expect(cy.closedWhy).toBe('ended');
  }, 60_000);

  it('a host that leaves in the lobby hands it over, and the others keep their seats', async () => {
    const w = newWorld();
    const ann = await settled(w, OnlineRoom.host(w.opts(0)));
    await settled(w, ann.client.configure({ playerCount: 3 }));
    const bea = await settled(w, OnlineRoom.join({ ...w.opts(1), code: ann.code }));
    const cy = await settled(w, OnlineRoom.join({ ...w.opts(2), code: ann.code }));
    ann.leave();
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.status === 'online' && cy.client.status === 'joined');
    expect(cy.client.seat).toBe(2);
    expect(bea.hostSession!.room.seats.slice(1).map(s => [s.kind, s.name, s.connected])).toEqual([['human', 'Bea', true], ['human', 'Cy', true]]);
  });

  it('two pages of one device: the newer one plays, the older one is told and may take the seat back', async () => {
    const w = await playingTable(2);
    const [host, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    bea.client.setDraft(planOf(12));
    await pass(w, 100);
    const second = await settled(w, OnlineRoom.join({ ...w.opts(1), code: host.code }));
    await pump(w.hub, w.clock, () => bea.status === 'closed');
    expect(bea.closedWhy).toBe('replaced');
    expect(second.client.seat).toBe(1);
    expect(second.client.draft).toEqual(planOf(12)); // the same device: its plan is there
    await settled(w, bea.playHere());
    await pump(w.hub, w.clock, () => bea.client.status === 'joined' && second.status === 'closed');
    expect(second.closedWhy).toBe('replaced');
    expect(host.hostSession!.room.log.map(e => e.text)).toEqual(['The match begins.']);
  });
});
