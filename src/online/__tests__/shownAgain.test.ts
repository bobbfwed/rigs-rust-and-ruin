// A page shown again after a while in the background: its network and its
// timers wake slowly. A host's first "no answer" to its first check of the room code shows no banner
// yet; a player next in line whose rejoin try failed only because the page was asleep
// tries once more, plainly, before it takes over (no false "taking over as host" message).

import { describe, it, expect } from 'vitest';
import { OnlineRoom } from '../onlineRoom';
import type { OnlineStatus } from '../onlineRoom';
import { JoinError } from '../../net/conn';
import type { Conn, Transport } from '../../net/conn';
import type { MemoryTransport } from '../../net/memory';
import { UNREACHABLE_RETRY_MS } from '../../session/wakeHold';
import { newWorld, pump, settled } from './helpers';
import type { World } from './helpers';

/**
 * A player's transport whose join tries can be made to hang while the page "sleeps" and fail late,
 * the moment it wakes (a join timer started in the background firing when the page is shown again).
 */
function sleepyJoins(t: MemoryTransport): { tr: Transport; log: string[]; pending: () => number; sleep(): void; wake(): void } {
  const log: string[] = [];
  let asleep = false;
  const pending: Array<() => void> = [];
  const tr: Transport = {
    host: (code, on) => { log.push('host'); return t.host(code, on); },
    join: (code): Promise<Conn> => {
      log.push('join');
      if (!asleep) return t.join(code);
      return new Promise<Conn>((_, reject) => { pending.push(() => reject(new JoinError('timeout', 'The try timed out while the page slept.'))); });
    },
  };
  return {
    tr, log, pending: () => pending.length,
    sleep: (): void => { asleep = true; },
    wake: (): void => { asleep = false; for (const f of pending.splice(0)) f(); },
  };
}

async function lobby(players: number): Promise<World & { sleepy: ReturnType<typeof sleepyJoins> }> {
  const w = newWorld();
  const sleepy = sleepyJoins(w.transports[1]!);
  const bea = sleepy.tr;
  const host = await settled(w, OnlineRoom.host(w.opts(0)));
  expect((await settled(w, host.client.configure({ playerCount: players }))).ok).toBe(true);
  const rooms = [host];
  for (let i = 1; i < players; i++) {
    rooms.push(await settled(w, OnlineRoom.join({ ...w.opts(i), ...(i === 1 ? { transport: bea } : {}), code: host.code })));
  }
  for (const r of rooms.slice(1)) expect((await settled(w, r.client.setReady(true))).ok).toBe(true);
  return { ...w, rooms, sleepy };
}

function statuses(r: OnlineRoom): OnlineStatus[] {
  const seen: OnlineStatus[] = [];
  r.subscribe(() => { if (seen[seen.length - 1] !== r.status) seen.push(r.status); });
  return seen;
}

describe('a host shown again after a while in the background', () => {
  it('its first "no answer" holds the match without the "not connected" banner; the second shows it', async () => {
    const w = newWorld();
    const ann = await settled(w, OnlineRoom.host(w.opts(0)));
    expect((await settled(w, ann.client.configure({ playerCount: 2 }))).ok).toBe(true);
    const bea = await settled(w, OnlineRoom.join({ ...w.opts(1), code: ann.code }));
    expect((await settled(w, bea.client.setReady(true))).ok).toBe(true);
    ann.setPageHidden(true);
    await pump(w.hub, w.clock, () => bea.client.hostHidden);
    w.hub.freeze(w.transports[0]!); // Ann's network is gone: the service cannot answer her
    const hiddenAt = w.clock.now();
    await pump(w.hub, w.clock, () => ann.hostSession!.isolated && w.clock.now() - hiddenAt > 60_000);
    let banner = false;
    ann.subscribe(() => { if (ann.waitingForConnection) banner = true; });
    const checks = ann.roomCodeChecks;
    ann.setPageHidden(false);
    await pump(w.hub, w.clock, () => ann.roomCodeChecks === checks + 1 && !ann.hostSession!.room.seats[1]!.connected);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(ann.hostSession!.waitingForLease).toBe(true); // the match is held as before
    expect(banner).toBe(false); // ...but no banner on the first "no answer"
    const t0 = w.clock.now();
    await pump(w.hub, w.clock, () => ann.waitingForConnection);
    expect(w.clock.now() - t0).toBeGreaterThanOrEqual(UNREACHABLE_RETRY_MS[0]!); // shown with the second "no answer"
    expect(ann.roomCodeChecks).toBe(checks + 2);
    w.hub.thaw(w.transports[0]!);
    for (const r of [ann, bea]) r.leave();
  });
});

describe('a player next in line, shown again after its rejoin tries failed in the background', () => {
  it('the host is still there: one plain rejoin, no "taking over" (seat and Ready kept)', async () => {
    const w = await lobby(3);
    const sleepy = w.sleepy;
    const [ann, bea, cy] = w.rooms as [OnlineRoom, OnlineRoom, OnlineRoom];
    const seen = statuses(bea);
    bea.setPageHidden(true);
    w.hub.freeze(w.transports[1]!); // Bea's page sleeps: her link drops, her tries fail at once
    await pump(w.hub, w.clock, () => sleepy.log.filter(e => e === 'join').length >= 3);
    sleepy.sleep(); // the next try hangs in the background...
    await pump(w.hub, w.clock, () => sleepy.pending() > 0);
    w.hub.thaw(w.transports[1]!);
    bea.setPageHidden(false); // ...and fails the moment the page is shown again
    sleepy.wake();
    await pump(w.hub, w.clock, () => bea.status === 'online' && bea.client.status === 'joined');
    expect(seen).not.toContain('taking-over');
    expect(sleepy.log).not.toContain('host');
    expect(ann.role).toBe('host');
    expect(ann.hostSession!.room.seats[1]).toMatchObject({ name: 'Bea', connected: true, ready: true });
    expect(w.rooms.filter(r => r.role === 'host')).toEqual([ann]);
    for (const r of [ann, bea, cy]) r.leave();
  });

  it('the host is really gone: never takes over while hidden; shown again, one plain try, then takes over', async () => {
    const w = await lobby(2);
    const sleepy = w.sleepy;
    const [ann, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    const seen = statuses(bea);
    bea.setPageHidden(true);
    ann.leave({ endRoom: false });
    w.hub.freeze(w.transports[0]!); // (Ann's device is gone for good)
    const t0 = w.clock.now();
    await pump(w.hub, w.clock, () => w.clock.now() - t0 > 10 * 60_000);
    expect(seen).not.toContain('taking-over'); // a hidden page never takes over
    expect(sleepy.log).not.toContain('host');
    sleepy.sleep();
    await pump(w.hub, w.clock, () => sleepy.pending() > 0);
    bea.setPageHidden(false);
    const mark = sleepy.log.length;
    sleepy.wake();
    await pump(w.hub, w.clock, () => bea.role === 'host' && bea.status === 'online');
    expect(sleepy.log.slice(mark)).toEqual(['join', 'host']); // exactly one plain try before the take-over
    bea.leave();
  });

  it('a player whose page was never hidden takes over as before, with no extra try', async () => {
    const w = await lobby(2);
    const sleepy = w.sleepy;
    const [ann, bea] = w.rooms as [OnlineRoom, OnlineRoom];
    const mark = sleepy.log.length;
    w.hub.freeze(w.transports[0]!); // the host vanishes
    await pump(w.hub, w.clock, () => bea.role === 'host' && bea.status === 'online');
    expect(sleepy.log.slice(mark)).toEqual(['join', 'host']);
    ann.leave();
    bea.leave();
  });
});
