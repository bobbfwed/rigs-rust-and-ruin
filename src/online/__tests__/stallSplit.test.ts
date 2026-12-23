// A host tab that stalls (busy main thread, throttled background tab) right after Start, with the
// same-browser transport. Its guest must not take it for gone and become a second host of the same
// code while the old host carries on. The hosting tab
// holds a Web Locks lock per code (net/local.ts), so the guest's take-over finds the code taken
// and it reconnects to the old host when that wakes.
//
// The stall is simulated on the host tab's BroadcastChannel: while stalled, nothing it posts goes
// out and nothing sent to it is handled; on waking, both happen at once (as when a blocked page's
// queued work runs). Real timers, with the transport's timings divided by ten (as in local.test.ts).

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HostLocks } from '../../net/local';
import { HOST_LOCK_PREFIX, localTransport } from '../../net/local';
import { MemoryLocks } from '../../net/__tests__/locksStub';
import { fakeRules } from '../../session/fakeRules';
import type { OnlineOptions, OnlineStatus } from '../onlineRoom';
import { OnlineRoom } from '../onlineRoom';

const RealChannel = globalThis.BroadcastChannel;

/** A BroadcastChannel whose tab can be stalled and woken. */
class StallableChannel extends RealChannel {
  static made: StallableChannel[] = [];
  stalled = false;
  private fn: ((ev: MessageEvent) => void) | null = null;
  private held: unknown[] = [];
  private inbox: MessageEvent[] = [];

  constructor(name: string) {
    super(name);
    StallableChannel.made.push(this);
    super.onmessage = (ev: MessageEvent): void => {
      if (this.stalled) this.inbox.push(ev); else this.fn?.(ev);
    };
  }

  override get onmessage(): ((ev: MessageEvent) => void) | null { return this.fn; }
  override set onmessage(fn: ((ev: MessageEvent) => void) | null) { this.fn = fn; }

  override postMessage(m: unknown): void {
    if (this.stalled) this.held.push(m); else super.postMessage(m);
  }

  wake(): void {
    this.stalled = false;
    for (const m of this.held.splice(0)) super.postMessage(m);
    for (const ev of this.inbox.splice(0)) this.fn?.(ev);
  }
}

const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out');
    await wait(5);
  }
}

// The defaults (150 ms probe, 3 s join timeout, 1 s heartbeat, 20 s silence; 2 s retries, 1.5 s
// rejoin delay) divided by `scale` (ten unless a test says otherwise).
const opts = (name: string, locks: HostLocks | null, scale = 10): OnlineOptions => ({
  transport: localTransport({ probeMs: 150 / scale, joinTimeoutMs: 3000 / scale, heartbeatMs: 1000 / scale, deadAfterMs: 20_000 / scale, locks }),
  name, token: `tok-${name.toLowerCase()}-0123456789`, rules: fakeRules,
  retryMs: 2000 / scale, retries: 30, rejoinDelayMs: 1500 / scale, welcomeTimeoutMs: 2000, randomSeed: () => 7,
});

const rooms: OnlineRoom[] = [];
afterEach(() => {
  for (const r of rooms.splice(0)) r.leave();
  vi.unstubAllGlobals();
  StallableChannel.made = [];
});

/** Ann hosts a room for two, Bea joins, Ann starts; both browsers share `locks`. */
async function started(locks: HostLocks | null, scale = 10): Promise<{ ann: OnlineRoom; bea: OnlineRoom; annChannel: StallableChannel }> {
  vi.stubGlobal('BroadcastChannel', StallableChannel);
  const ann = await OnlineRoom.host(opts('Ann', locks, scale));
  rooms.push(ann);
  const annChannel = StallableChannel.made[0]!; // the host tab's channel
  expect((await ann.client.configure({ playerCount: 2 })).ok).toBe(true);
  const bea = await OnlineRoom.join({ ...opts('Bea', locks, scale), code: ann.code });
  rooms.push(bea);
  expect((await ann.client.setReady(true)).ok).toBe(true);
  expect((await bea.client.setReady(true)).ok).toBe(true);
  expect((await ann.client.start()).ok).toBe(true);
  await until(() => bea.client.room?.phase === 'planning');
  return { ann, bea, annChannel };
}

const tookOver = (r: OnlineRoom): boolean => (r.client.room?.log ?? []).some(e => e.text.endsWith('took over as host.'));

describe('a host tab that stalls right after Start (same-browser transport)', () => {
  it('a short stall (10 s at the real timings) goes unnoticed', async () => {
    // Timings divided by five here, for more room against a slow test machine.
    const { ann, bea, annChannel } = await started(new MemoryLocks(), 5);
    const seen = new Set<OnlineStatus>();
    annChannel.stalled = true;
    const from = Date.now();
    while (Date.now() - from < 2000) { seen.add(bea.status); await wait(20); }
    annChannel.wake();
    await wait(500);
    expect([...seen]).toEqual(['online']);
    expect(ann.hostSession!.room.seats[1]!.connected).toBe(true);
  }, 15_000);

  it('a long stall (30 s): the guest cannot take the code, and reconnects to the same host when it wakes', async () => {
    const locks = new MemoryLocks();
    const { ann, bea, annChannel } = await started(locks);
    const seen = new Set<OnlineStatus>();
    annChannel.stalled = true;
    for (let t = 0; t < 3000; t += 20) { seen.add(bea.status); await wait(20); }
    annChannel.wake();
    await until(() => bea.status === 'online' && bea.client.status === 'joined' && ann.hostSession!.room.seats[1]!.connected);

    // Bea noticed the silence and tried to take over, but the code stayed Ann's.
    expect(seen.has('taking-over')).toBe(true);
    expect(bea.role).toBe('client');
    expect(ann.role).toBe('host');
    expect(locks.held.has(`${HOST_LOCK_PREFIX}${ann.code}`)).toBe(true);
    // One room: Bea is Ann's guest again, and nobody took over.
    await until(() => bea.client.room!.log.length === ann.hostSession!.room.log.length);
    expect(bea.client.room!.hostSeat).toBe(0);
    expect(tookOver(ann)).toBe(false);
    expect(tookOver(bea)).toBe(false);
    const texts = ann.hostSession!.room.log.map(e => e.text);
    expect(texts).toContain('Bea lost the connection.');
    expect(texts).toContain('Bea is back.');
  }, 20_000);

  it('a host that really closes: the guest takes over at once and holds the code', async () => {
    const locks = new MemoryLocks();
    const { ann, bea } = await started(locks);
    const code = ann.code;
    ann.leave(); // closes the tab's room: its links say bye, its lock is released
    await until(() => bea.role === 'host' && bea.status === 'online', 3000);
    expect(locks.held.has(`${HOST_LOCK_PREFIX}${code}`)).toBe(true);
    expect(bea.client.room!.hostSeat).toBe(1);
    expect(tookOver(bea)).toBe(true);
    // Bea leaving lets go of it too.
    bea.leave();
    await until(() => locks.held.size === 0);
  }, 15_000);

  it('without Web Locks (an older browser), the long stall can still split the room in two', async () => {
    const { ann, bea, annChannel } = await started(null);
    annChannel.stalled = true;
    await until(() => bea.role === 'host' && bea.status === 'online', 8000);
    annChannel.wake();
    await wait(1500);
    // Bea took over; Ann never learnt of it and saw Bea's link die.
    expect(bea.role).toBe('host');
    expect(ann.role).toBe('host');
    expect(bea.client.room!.hostSeat).toBe(1);
    expect(tookOver(bea)).toBe(true);
    expect(ann.hostSession!.room.seats[1]!.connected).toBe(false);
    expect(ann.hostSession!.room.log.map(e => e.text)).toContain('Bea lost the connection.');
  }, 15_000);
});
