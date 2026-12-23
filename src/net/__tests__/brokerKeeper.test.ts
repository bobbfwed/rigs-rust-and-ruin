// The PeerJS host's keeper (peer.ts brokerKeeper) with a fake peer: checks of the room code (held,
// taken, unreachable, two calls merged), the 'disconnected' event a check causes itself, a socket that
// fails during a check, and the reconnects that must never stop while the service connection is down.

import { describe, it, expect } from 'vitest';
import type { BrokerPeer } from '../peer';
import { BROKER_RISK_MS, CONFIRM_TIMEOUT_MS, brokerKeeper } from '../peer';
import { ManualScheduler } from '../../session/__tests__/helpers';

class FakePeer implements BrokerPeer {
  disconnected = false;
  destroyed = false;
  reconnects = 0;
  /** What the service answers to a reconnect: 'open', 'taken', or nothing (a failing socket). */
  answer: 'open' | 'taken' | 'none' = 'open';
  private readonly handlers = new Map<string, Array<(...a: never[]) => void>>();
  on(e: string, fn: (...a: never[]) => void): unknown { this.handlers.set(e, [...(this.handlers.get(e) ?? []), fn]); return this; }
  off(e: string, fn: (...a: never[]) => void): unknown { this.handlers.set(e, (this.handlers.get(e) ?? []).filter(f => f !== fn)); return this; }
  emit(e: string, ...a: unknown[]): void { for (const f of [...(this.handlers.get(e) ?? [])]) (f as (...x: unknown[]) => void)(...a); }
  disconnect(): void {
    if (this.disconnected) return;
    this.disconnected = true;
    this.emit('disconnected'); // as PeerJS: synchronously, from inside disconnect()
  }
  reconnect(): void {
    if (!this.disconnected) throw new Error('not disconnected');
    this.reconnects++;
    this.disconnected = false;
    if (this.answer === 'open') queueMicrotask(() => this.emit('open'));
    else if (this.answer === 'taken') queueMicrotask(() => { this.emit('error', { type: 'unavailable-id' }); this.disconnected = true; this.emit('disconnected'); });
    else queueMicrotask(() => { this.disconnected = true; this.emit('disconnected'); }); // the new socket fails
  }
}

function keeper(): { peer: FakePeer; clock: ManualScheduler; k: ReturnType<typeof brokerKeeper>; seen: string[] } {
  const peer = new FakePeer();
  const clock = new ManualScheduler();
  const seen: string[] = [];
  const k = brokerKeeper(peer, {
    isClosed: () => false, timers: clock,
    onRegained: () => seen.push('regained'), onLost: () => seen.push('lost'), onRisk: () => seen.push('risk'),
  });
  k.start();
  return { peer, clock, k, seen };
}

const flush = async (): Promise<void> => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

describe('the PeerJS host keeper', () => {
  it("confirm: 'held' on open, without taking its own disconnect for a drop", async () => {
    const { peer, clock, k, seen } = keeper();
    const a = k.confirm();
    const b = k.confirm(); // merged
    expect(b).toBe(a);
    await flush();
    expect(await a).toBe('held');
    expect(peer.reconnects).toBe(1);
    await clock.advance(60_000);
    expect(peer.reconnects).toBe(1); // no retry was started by the check's own 'disconnected'
    expect(seen).toEqual([]);
  });

  it("confirm: 'taken' on unavailable-id; the retries go on (they will find the code taken: lost)", async () => {
    const { peer, clock, k } = keeper();
    peer.answer = 'taken';
    const a = k.confirm();
    await flush();
    expect(await a).toBe('taken');
    await clock.advance(1_000);
    expect(peer.reconnects).toBeGreaterThan(1);
  });

  it("confirm: 'unreachable' after the timeout when the socket fails; the peer is left reconnecting, never stuck", async () => {
    const { peer, clock, k, seen } = keeper();
    peer.answer = 'none';
    const a = k.confirm();
    await flush();
    await clock.advance(CONFIRM_TIMEOUT_MS);
    expect(await a).toBe('unreachable');
    const before = peer.reconnects;
    await clock.advance(5_000);
    expect(peer.reconnects).toBeGreaterThan(before); // the retry loop is running
    peer.answer = 'open';
    await clock.advance(60_000);
    await flush();
    expect(peer.disconnected).toBe(false);
    expect(seen).toContain('regained');
  });

  it('a drop of the service connection during a check: the retry waits its turn instead of stopping', async () => {
    const { peer, clock, k, seen } = keeper();
    peer.answer = 'none';
    peer.disconnect(); // a real drop: a retry is scheduled
    const a = k.confirm(); // a check starts before the retry fires
    await clock.advance(1_000); // the retry fires during the check: it reschedules itself
    await clock.advance(CONFIRM_TIMEOUT_MS);
    expect(await a).toBe('unreachable');
    peer.answer = 'open';
    await clock.advance(60_000);
    await flush();
    expect(peer.disconnected).toBe(false);
    expect(seen).toContain('risk'); // not mended within BROKER_RISK_MS
    expect(seen).toContain('regained');
  });

  it('while the service stays down, the failed retries make one risk signal, not one each', async () => {
    const { peer, clock, seen } = keeper();
    peer.answer = 'none';
    peer.disconnect();
    for (let i = 0; i < 24; i++) { await clock.advance(5_000); await flush(); }
    expect(peer.reconnects).toBeGreaterThan(4);
    expect(seen.filter(s => s === 'risk')).toHaveLength(1);
    peer.answer = 'open';
    await clock.advance(60_000);
    await flush();
    expect(seen).toContain('regained');
  });

  it('a drop mended at once is no risk; a drop that lasts is one', async () => {
    const { peer, clock, seen } = keeper();
    peer.disconnect();
    await clock.advance(600); // the first retry gets "open"
    await flush();
    await clock.advance(BROKER_RISK_MS);
    expect(seen).toEqual(['regained']);
    peer.answer = 'none';
    peer.disconnect();
    await clock.advance(BROKER_RISK_MS);
    expect(seen).toEqual(['regained', 'risk']);
  });
});
