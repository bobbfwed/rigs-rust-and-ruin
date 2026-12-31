// When our own relay counts as answering, and the server list a PeerJS link gets from that.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iceServers, peerTransport } from '../peer';
import type { RelayCheckDeps } from '../relayCheck';
import { ANSWER_LASTS_MS, ANSWER_MS, DOUBT_MS, FRESH_MS, NO_ANSWER_LASTS_MS, RELAY_WAIT_MS, RelayCheck, publicRelayCheck } from '../relayCheck';

function setup(over: Partial<RelayCheckDeps> = {}): { relay: RelayCheck; ask: ReturnType<typeof vi.fn>; set(up: boolean): void } {
  let up = true;
  const ask = vi.fn(() => Promise.resolve(up));
  return { relay: new RelayCheck({ ask, now: (): number => Date.now(), offline: (): boolean => false, ...over }), ask, set: (now): void => { up = now; } };
}
const later = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('whether the relay of public rooms answers', () => {
  it('is asked again soon after a silence, so that a short one does not cost a player the room', async () => {
    let up = false, asked = 0;
    // A browser that finds an address on the relay only while it is up.
    vi.stubGlobal('RTCPeerConnection', class {
      iceGatheringState = 'new';
      onicecandidate: ((e: object) => void) | null = null;
      constructor() { asked++; if (up) setTimeout(() => this.onicecandidate?.({ candidate: { candidate: 'x typ relay' } }), 100); }
      createDataChannel(): void { /* nothing */ }
      createOffer(): Promise<object> { return Promise.resolve({}); }
      setLocalDescription(): Promise<void> { return Promise.resolve(); }
      close(): void { /* nothing */ }
    });
    try {
      // What a player does who has lost the link: a try, and 2 s after each failure the next one.
      const tries: boolean[] = [], t0 = Date.now();
      let back = -1;
      void (async (): Promise<void> => {
        while (back < 0) {
          await publicRelayCheck.ready(ANSWER_MS);
          tries.push(publicRelayCheck.answers());
          if (tries.at(-1)) back = Date.now() - t0; else await new Promise(r => { setTimeout(r, 2000); });
        }
      })();
      await later(ANSWER_MS);
      up = true;
      await later(60_000);
      expect(back).toBeGreaterThan(0);
      expect(back).toBeLessThan(ANSWER_MS + 6000);
      expect(tries.length).toBeLessThan(5);
      expect(asked).toBeLessThan(5);
    } finally { publicRelayCheck.forget(); vi.unstubAllGlobals(); }
  });
});

describe('whether our own relay answers', () => {
  it('counts only once it has answered, and is asked again in the background', async () => {
    const { relay, ask } = setup();
    expect(relay.answers()).toBe(false);
    await later(0);
    expect(relay.answers()).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
    await later(ANSWER_LASTS_MS);
    expect(relay.answers()).toBe(true); // the old answer, while it is asked
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('when it stops answering (used up, blocked) the spare ones take over, and it comes back by itself', async () => {
    const { relay, ask, set } = setup();
    await relay.ready();
    set(false);
    await later(FRESH_MS);
    await relay.ready(); // whoever joins wants to know it fresh
    expect(relay.answers()).toBe(false);
    // Known to be silent: nobody waits for it, and it is not asked all the time.
    await relay.ready();
    relay.look();
    expect(ask).toHaveBeenCalledTimes(2);
    set(true);
    await later(NO_ANSWER_LASTS_MS);
    relay.look();
    await later(0);
    expect(relay.answers()).toBe(true);
  });

  it('is waited for a second and a half at most, and only once', async () => {
    let answer: (yes: boolean) => void = () => undefined;
    const { relay } = setup({ ask: () => new Promise<boolean>(r => { answer = r; }) });
    let done = false;
    void relay.ready().then(() => { done = true; });
    await later(RELAY_WAIT_MS - 1);
    expect(done).toBe(false);
    await later(1);
    expect(done).toBe(true);
    expect(relay.answers()).toBe(false);
    done = false;
    void relay.ready().then(() => { done = true; });
    await later(0);
    expect(done).toBe(true);
    answer(true);
    await later(0);
    expect(relay.answers()).toBe(true);
  });

  it('gives addresses but carries nothing: after a failed link the next tries take the spare ones', async () => {
    const { relay, ask } = setup();
    await relay.ready();
    relay.linkFailed();
    await relay.ready();
    expect(relay.answers()).toBe(false);
    await later(DOUBT_MS - 1);
    expect(relay.answers()).toBe(false);
    expect(ask).toHaveBeenCalledTimes(1);
    await later(1);
    relay.look();
    await later(0);
    expect(relay.answers()).toBe(true);
  });

  it('on another network asks anew, and an answer from the network before does not count', async () => {
    const open: Array<(yes: boolean) => void> = [];
    const { relay } = setup({ ask: () => new Promise<boolean>(r => { open.push(r); }) });
    relay.look();
    relay.networkChanged();
    open[0]!(true);
    await later(0);
    expect(relay.answers()).toBe(false);
    open[1]!(true);
    await later(0);
    expect(relay.answers()).toBe(true);
  });

  it('asks nothing while offline or when none is set up; a check that fails counts as no answer', async () => {
    const offline = setup({ offline: () => true });
    await offline.relay.ready();
    expect(offline.relay.answers()).toBe(false);
    expect(offline.ask).not.toHaveBeenCalled();
    const none = setup({ ask: null });
    await none.relay.ready();
    expect(none.relay.answers()).toBe(false);
    const broken = setup({ ask: () => Promise.reject(new Error('refused')) });
    await broken.relay.ready();
    expect(broken.relay.answers()).toBe(false);
  });
});

const peers = vi.hoisted(() => [] as Array<{ config: RTCConfiguration }>);
const host = vi.hoisted(() => ({ answered: true }));
vi.mock('peerjs', () => ({
  Peer: class {
    disconnected = false;
    destroyed = false;
    constructor(_id: unknown, options: { config: RTCConfiguration }) { peers.push(options); }
    on(event: string, fn: () => void): void { if (event === 'open') setTimeout(fn, 0); }
    connect(): object { return { on: (): void => undefined, peerConnection: { remoteDescription: host.answered ? {} : null } }; }
    destroy(): void { this.destroyed = true; }
  },
}));

describe('the list a link gets', () => {
  beforeEach(() => { peers.length = 0; });

  it('is made anew for every player who joins a room that is open for long', async () => {
    let yes = true;
    const relay = { ready: vi.fn(() => Promise.resolve()), answers: (): boolean => yes, linkFailed: vi.fn() };
    const opening = peerTransport({ relay }).host('KQMTV', () => undefined);
    await vi.waitFor(() => expect(peers).toHaveLength(1));
    await later(10);
    const room = await opening;
    expect(relay.ready).toHaveBeenCalledTimes(1);
    const { config } = peers[0]!;
    expect(config.iceServers).toEqual(iceServers(true));
    yes = false;
    expect(config.iceServers).toEqual(iceServers(false));
    // PeerJS writes the list back in Safari; that must neither fail nor freeze it.
    config.iceServers = [];
    yes = true;
    expect(config.iceServers).toEqual(iceServers(true));
    room.close();
  });

  it.each([[true, false], [false, true]])('a join that found no way (the host answered: %s) leaves our relay in use: %s', async (answered, still) => {
    host.answered = answered; // a host that is asleep says nothing about the relay
    const { relay } = setup();
    const failed = expect(peerTransport({ relay, joinTimeoutMs: 1000 }).join('KQMTV')).rejects.toMatchObject({ kind: 'no-route' });
    await vi.waitFor(() => expect(peers).toHaveLength(1));
    expect(peers[0]!.config.iceServers).toEqual(iceServers(true));
    await later(1100);
    await failed;
    expect(peers[0]!.config.iceServers).toEqual(iceServers(still));
  });
});
