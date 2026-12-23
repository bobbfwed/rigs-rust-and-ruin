// Never leave a player tapping a dead button. A link that
// works in one direction only (the host's answers are lost) is noticed by the request that gets
// no answer: "Sending…" after 1 second, then after 4 seconds in the lobby (8 in a match) the page
// joins again by itself, quietly: same seat, nobody else is told anything, and a request that only
// sets a value is sent again when it never got an answer.

import { describe, it, expect } from 'vitest';
import { OnlineRoom } from '../onlineRoom';
import { planOf } from '../../session/__tests__/helpers';
import type { MemoryHub } from '../../net/memory';
import { STALE_GAME_MS, STALE_LOBBY_MS, SENDING_MS } from '../../session/clientSession';
import { newWorld, playingTable, pump, settled } from './helpers';
import type { World } from './helpers';

/** The hub link from `joinerIndex`'s transport to the host. */
function linkOf(w: Pick<World, 'hub' | 'transports'>, joinerIndex: number): ReturnType<MemoryHub['links']>[number] {
  const link = w.hub.links().find(l => l.joiner === w.transports[joinerIndex]);
  if (!link) throw new Error('no link');
  return link;
}

async function lobbyOfThree(): Promise<{ w: ReturnType<typeof newWorld>; rooms: OnlineRoom[] }> {
  const w = newWorld();
  const host = await settled(w, OnlineRoom.host(w.opts(0)));
  expect((await settled(w, host.client.configure({ playerCount: 3 }))).ok).toBe(true);
  const rooms = [host];
  for (let i = 1; i < 3; i++) rooms.push(await settled(w, OnlineRoom.join({ ...w.opts(i), code: host.code })));
  return { w, rooms };
}

describe('a request that gets no answer', () => {
  it('in the lobby: Ready shows "Sending…" after 1 s, the page rejoins quietly after 4 s, and Ready gets through', async () => {
    const { w, rooms } = await lobbyOfThree();
    const [host, bea] = rooms as [OnlineRoom, OnlineRoom];
    const seatWatch: string[] = [];
    host.hostSession!.subscribe(() => {
      const s = host.hostSession!.room.seats[1]!;
      seatWatch.push(`${s.kind}:${s.connected}`);
    });
    linkOf(w, 1).mute('to-joiner'); // Bea's requests reach the host; nothing comes back
    const start = w.clock.now();
    let answer: { ok: boolean } | null = null;
    void bea.client.setReady(true).then(r => { answer = r; });
    await pump(w.hub, w.clock, () => bea.client.sending);
    expect(w.clock.now() - start).toBe(SENDING_MS);
    expect(bea.status).toBe('online');
    const statuses: string[] = [];
    bea.subscribe(() => statuses.push(bea.status));
    await pump(w.hub, w.clock, () => answer !== null);
    expect(answer).toEqual({ ok: true });
    expect(w.clock.now() - start).toBeGreaterThanOrEqual(STALE_LOBBY_MS);
    expect(statuses).toContain('reconnecting');
    expect(bea.status).toBe('online');
    expect(bea.client.sending).toBe(false);
    expect(bea.client.seat).toBe(1);
    expect(host.hostSession!.room.seats[1]).toMatchObject({ kind: 'human', name: 'Bea', connected: true, ready: true });
    // Nobody saw Bea leave: her seat never opened and never showed as not connected.
    expect(seatWatch.every(x => x === 'human:true')).toBe(true);
    expect(w.hub.links().filter(l => l.joiner === w.transports[1])).toHaveLength(1);
    for (const r of rooms) r.leave();
  });

  it('in a match: the page rejoins after 8 s, and its plan arrives, whichever way the link failed', async () => {
    for (const way of ['to-host', 'to-joiner'] as const) {
      const w = await playingTable(2);
      const [host, bea] = w.rooms as [OnlineRoom, OnlineRoom];
      linkOf(w, 1).mute(way);
      const start = w.clock.now();
      expect((await settled(w, bea.client.setReady(true, planOf(7)))).ok).toBe(true);
      expect(w.clock.now() - start).toBeGreaterThanOrEqual(STALE_GAME_MS);
      const { room } = host.hostSession!;
      expect(room.seats[1]).toMatchObject({ connected: true, ready: true });
      expect(room.log.map(e => e.text)).toEqual(['The match begins.']); // nobody was told anything
      await settled(w, host.client.setReady(true, planOf(1)));
      expect(host.hostSession!.room.battle!.plans).toEqual([planOf(1), planOf(7)]);
      for (const r of w.rooms) r.leave();
    }
  });

  it('a draft lost on the way is sent again after the quiet rejoin', async () => {
    const w = await playingTable(2);
    const [, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    linkOf(w, 1).mute('to-host');
    bea.client.setDraft(planOf(5));
    expect(bea.client.draftState).toBe('sending');
    await pump(w.hub, w.clock, () => bea.client.draftState === 'kept');
    expect(bea.status).toBe('online');
    for (const r of w.rooms) r.leave();
  });

  it('a page that goes stale again soon after rejoining waits twice as long', async () => {
    const { w, rooms } = await lobbyOfThree();
    const bea = rooms[1]!;
    linkOf(w, 1).mute('to-joiner');
    await settled(w, bea.client.setReady(true));
    linkOf(w, 1).mute('to-joiner'); // the new link goes bad too
    const start = w.clock.now();
    await settled(w, bea.client.setReady(false));
    expect(w.clock.now() - start).toBeGreaterThanOrEqual(2 * STALE_LOBBY_MS);
    for (const r of rooms) r.leave();
  });
});

