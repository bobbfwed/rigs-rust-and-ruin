// The same-browser transport, end to end over Node's own BroadcastChannel.
import { describe, it, expect, afterEach } from 'vitest';
import type { Conn, HostHandle } from '../conn';
import { JoinError } from '../conn';
import type { HostLocks } from '../local';
import { HOST_LOCK_PREFIX, localTransport } from '../local';
import { makeRoomCode } from '../roomCode';
import { MemoryLocks } from './locksStub';

const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
async function until(cond: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('timed out');
    await wait(5);
  }
}

const cleanup: Array<() => void> = [];
afterEach(() => { for (const f of cleanup.splice(0)) f(); });

const fast = { probeMs: 50, joinTimeoutMs: 400, heartbeatMs: 50, deadAfterMs: 300 };

async function hostRoom(code: string): Promise<{ handle: HostHandle; conns: Conn[] }> {
  const conns: Conn[] = [];
  const handle = await localTransport(fast).host(code, c => conns.push(c));
  cleanup.push(() => handle.close());
  return { handle, conns };
}

describe('same-browser transport (BroadcastChannel)', () => {
  it('hosts, joins, and carries messages both ways, including ones split into parts', async () => {
    const code = makeRoomCode();
    const { conns } = await hostRoom(code);
    const j = await localTransport(fast).join(code);
    cleanup.push(() => j.close());
    await until(() => conns.length === 1);
    const host = conns[0]!;
    const atHost: unknown[] = [];
    const atJoiner: unknown[] = [];
    host.onmessage = (m): void => { atHost.push(m); };
    j.onmessage = (m): void => { atJoiner.push(m); };
    const big = { room: 'ä'.repeat(40_000) };
    j.send({ t: 'hello' });
    host.send(big);
    host.send({ t: 'after' });
    await until(() => atHost.length === 1 && atJoiner.length === 2);
    expect(atHost).toEqual([{ t: 'hello' }]);
    expect(atJoiner).toEqual([big, { t: 'after' }]);
  });

  it('says no-room after the join timeout when nobody hosts the code', async () => {
    const started = Date.now();
    const err = await localTransport(fast).join(makeRoomCode()).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JoinError);
    expect((err as JoinError).kind).toBe('no-room');
    expect(Date.now() - started).toBeGreaterThanOrEqual(350);
  });

  it('uses a 3 second join timeout by default', async () => {
    const started = Date.now();
    const err = await localTransport().join(makeRoomCode()).catch((e: unknown) => e);
    expect((err as JoinError).kind).toBe('no-room');
    expect(Date.now() - started).toBeGreaterThanOrEqual(2900);
  }, 10_000);

  it('refuses a second host of the same code with code-taken', async () => {
    const code = makeRoomCode();
    await hostRoom(code);
    const err = await localTransport(fast).host(code, () => undefined).catch((e: unknown) => e);
    expect((err as JoinError).kind).toBe('code-taken');
  });

  it('closes every connection when the host closes, and either side closing reaches the other', async () => {
    const code = makeRoomCode();
    const { handle, conns } = await hostRoom(code);
    const j1 = await localTransport(fast).join(code);
    const j2 = await localTransport(fast).join(code);
    await until(() => conns.length === 2);
    let hostSaw = 0;
    conns[0]!.onclose = (): void => { hostSaw++; };
    conns[1]!.onclose = (): void => { hostSaw++; };
    let joinersSaw = 0;
    j1.onclose = (): void => { joinersSaw++; };
    j2.onclose = (): void => { joinersSaw++; };
    j1.close();
    await until(() => hostSaw === 1);
    handle.close();
    await until(() => joinersSaw === 2);
    expect(j2.open).toBe(false);
    // The code is free again.
    await hostRoom(code);
  });

  it('ends every link before telling the host of any, so nobody hears that the others left', async () => {
    const code = makeRoomCode();
    const { handle, conns } = await hostRoom(code);
    const guests = [await localTransport(fast).join(code), await localTransport(fast).join(code)];
    await until(() => conns.length === 2);
    const heard: unknown[] = [];
    let ended = 0;
    for (const g of guests) { g.onmessage = (m): void => { heard.push(m); }; g.onclose = (): void => { ended++; }; }
    for (const c of conns) c.onclose = (): void => { for (const other of conns) other.send('somebody left'); };
    handle.close();
    await until(() => ended === 2);
    expect(heard).toEqual([]);
  });

  it('notices a host that vanished without a word (heartbeat)', async () => {
    const code = makeRoomCode();
    const ch = new BroadcastChannel(`rrr-${code}`);
    cleanup.push(() => ch.close());
    // A fake host that accepts and then goes silent.
    ch.onmessage = (ev: MessageEvent): void => {
      const w = ev.data as { k: string; from: string };
      if (w.k === 'join') ch.postMessage({ k: 'accept', to: w.from, from: 'tab-ghost' });
    };
    const j = await localTransport(fast).join(code);
    let closed = false;
    j.onclose = (): void => { closed = true; };
    await until(() => closed, 2000);
  });

  it('gives a silent link 20 seconds by default (a closed tab still says bye at once)', async () => {
    const code = makeRoomCode();
    const ch = new BroadcastChannel(`rrr-${code}`);
    cleanup.push(() => ch.close());
    ch.onmessage = (ev: MessageEvent): void => {
      const w = ev.data as { k: string; from: string };
      if (w.k === 'join') ch.postMessage({ k: 'accept', to: w.from, from: 'tab-ghost' });
    };
    const j = await localTransport({ heartbeatMs: 50, joinTimeoutMs: 400 }).join(code);
    cleanup.push(() => j.close());
    let closed = false;
    j.onclose = (): void => { closed = true; };
    await wait(6000); // past the old 5 s limit
    expect(closed).toBe(false);
  }, 10_000);
});

describe('one hosting tab per code (Web Locks)', () => {
  const NAME = (code: string): string => `${HOST_LOCK_PREFIX}${code}`;

  it('holds the code\'s lock while hosting and releases it on close, so the code can be hosted again (a reload)', async () => {
    const locks = new MemoryLocks();
    const code = makeRoomCode();
    const handle = await localTransport({ ...fast, locks }).host(code, () => undefined);
    expect(locks.held.has(NAME(code))).toBe(true);
    handle.close();
    await until(() => !locks.held.has(NAME(code)));
    const again = await localTransport({ ...fast, locks }).host(code, () => undefined);
    expect(locks.held.has(NAME(code))).toBe(true);
    again.close();
    await until(() => locks.held.size === 0);
  });

  it('refuses a code whose lock another tab holds with code-taken, even when that tab cannot answer', async () => {
    const locks = new MemoryLocks();
    const code = makeRoomCode();
    const releaseOther = locks.holdElsewhere(NAME(code)); // a host tab that is busy: it answers nothing
    await until(() => locks.held.has(NAME(code)));
    const err = await localTransport({ ...fast, locks }).host(code, () => undefined).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JoinError);
    expect((err as JoinError).kind).toBe('code-taken');
    // Another code in the same browser is not affected.
    const other = makeRoomCode();
    const handle = await localTransport({ ...fast, locks }).host(other, () => undefined);
    handle.close();
    // Once the other tab lets go (it closed, reloaded or crashed), the code can be hosted.
    releaseOther();
    await until(() => !locks.held.has(NAME(code)));
    const now = await localTransport({ ...fast, locks }).host(code, () => undefined);
    now.close();
  });

  it('lets go of the lock when the channel says another tab hosts the code (a tab without the lock)', async () => {
    const locks = new MemoryLocks();
    const code = makeRoomCode();
    await hostRoom(code); // hosted under another lock manager (Node's own): to `locks`, a tab without the lock
    const err = await localTransport({ ...fast, locks: null }).host(code, () => undefined).catch((e: unknown) => e);
    expect((err as JoinError).kind).toBe('code-taken'); // no Web Locks: the question to the channel
    const withLock = await localTransport({ ...fast, locks }).host(code, () => undefined).catch((e: unknown) => e);
    expect((withLock as JoinError).kind).toBe('code-taken');
    await until(() => locks.held.size === 0); // not left held by the refused host
  });

  it('hosts without the lock when the API fails', async () => {
    const broken: HostLocks = { request: () => Promise.reject(new Error('SecurityError')) };
    const code = makeRoomCode();
    const handle = await localTransport({ ...fast, locks: broken }).host(code, () => undefined);
    handle.close();
  });
});
