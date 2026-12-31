// The transport of public rooms: strangers meet there, so everything goes over one relay and nothing tells one of them the address of
// another. PeerJS is made up here; the real links are tried by tools/public-links.mjs.
import { describe, expect, it } from 'vitest';
import { JoinError } from '../conn';
import type { PeerTransportOptions } from '../peer';
import { hideAddress, hideAddresses, hostPeerId, peerTransport, publicConfig } from '../peer';
import { RELAY, SPARE_RELAY, relayIceServer } from '../relay';
import { codeFromLocation, openCodeFromLocation, openLink } from '../roomCode';

interface MadePeer { id: string; options: { config: RTCConfiguration }; asked: string[]; sent: unknown[] }

/** PeerJS as far as the transport uses it: every peer is open at once, and so is every link. */
function fakeLib(): { made: MadePeer[]; lib: NonNullable<PeerTransportOptions['peerLib']> } {
  const made: MadePeer[] = [];
  const later = (fn: () => void): void => { setTimeout(fn, 0); };
  class FakePeer {
    disconnected = false; destroyed = false;
    asked: string[] = []; sent: unknown[] = [];
    socket = { send: (m: unknown): void => { this.sent.push(m); } };
    constructor(readonly id: string, readonly options: MadePeer['options']) { made.push(this); }
    on(event: string, fn: () => void): void { if (event === 'open') later(fn); }
    off(): void { /* nothing to take off */ }
    connect(id: string): object {
      this.asked.push(id);
      return { on: (event: string, fn: () => void): void => { if (event === 'open') later(fn); }, send: (): void => undefined, close: (): void => undefined };
    }
    destroy(): void { this.destroyed = true; }
    disconnect(): void { this.disconnected = true; }
    reconnect(): void { this.disconnected = false; }
  }
  return { made, lib: async () => FakePeer as never };
}

/** A relay check that gives this answer. */
const relay = (yes: boolean): NonNullable<PeerTransportOptions['relay']> => ({ ready: async () => undefined, answers: (): boolean => yes, linkFailed: (): void => { throw new Error('there is no other relay to turn to'); } });

describe('the transport of public rooms', () => {
  it('gives PeerJS the one relay and the policy "relay", for the host, a joiner, a reconnect and whoever takes over', async () => {
    const { made, lib } = fakeLib();
    const t = peerTransport({ publicRooms: true, relay: relay(true), peerLib: lib });
    const handle = await t.host('KQMTV', () => undefined);
    const first = await t.join('KQMTV');
    first.close();
    const again = await t.join('KQMTV'); // (OnlineRoom reconnects with the same transport ...)
    handle.close();
    const next = await t.host('KQMTV', () => undefined); // (... and takes a room over with it.)
    expect(made.map(p => p.id.slice(0, 7))).toEqual(['rrr-o1-', 'rrr-o1-', 'rrr-o1-', 'rrr-o1-']);
    for (const p of made) {
      expect(p.options.config).toEqual({ iceServers: [relayIceServer(SPARE_RELAY)], iceTransportPolicy: 'relay' });
      expect(JSON.stringify(p.options)).not.toContain(RELAY.username);
      expect(JSON.stringify(p.options)).not.toMatch(/stun:|metered|peerjs\.com/);
    }
    expect(made[1]!.asked).toEqual(['rrr-o1-KQMTV']);
    again.close();
    next.close();
  });

  it('neither hosts nor joins while the relay does not answer, and never goes another way', async () => {
    const { made, lib } = fakeLib();
    const t = peerTransport({ publicRooms: true, relay: relay(false), peerLib: lib });
    for (const go of [t.host('KQMTV', () => undefined), t.join('KQMTV')]) {
      const e: unknown = await go.catch((x: unknown) => x);
      expect(e).toBeInstanceOf(JoinError);
      expect(e).toMatchObject({ kind: 'no-relay' });
    }
    expect(made).toEqual([]);
    expect(publicConfig(null)).toEqual({ iceServers: [], iceTransportPolicy: 'relay' }); // (no relay at all: no way at all)
  });

  it('leaves the other transport as it was: its own ids, any way that works', async () => {
    const { made, lib } = fakeLib();
    const t = peerTransport({ relay: relay(true), peerLib: lib });
    (await t.host('KQMTV', () => undefined)).close();
    expect(made[0]!.id).toBe('rrr-v1-KQMTV');
    expect(made[0]!.options.config.iceTransportPolicy).toBeUndefined();
    expect(made[0]!.options.config.iceServers).toContainEqual(relayIceServer(RELAY));
    expect(hostPeerId('KQMTV')).not.toBe(hostPeerId('KQMTV', 'rrr-o1-'));
  });
});

describe('what the other browser is told', () => {
  const RELAYED = 'candidate:1 1 udp 41885439 203.0.113.7 50321 typ relay raddr 198.51.100.23 rport 61234 generation 0';

  it('hides the address behind a relayed one, and never passes on another kind', () => {
    expect(hideAddress(RELAYED)).toBe('candidate:1 1 udp 41885439 203.0.113.7 50321 typ relay raddr 0.0.0.0 rport 0 generation 0');
    expect(hideAddress('candidate:1 1 udp 41885439 203.0.113.7 50321 typ relay')).toContain('typ relay');
    for (const c of ['candidate:1 1 udp 2 192.168.0.4 5000 typ host', 'candidate:1 1 udp 2 198.51.100.23 5000 typ srflx raddr 192.168.0.4 rport 5000']) expect(hideAddress(c)).toBeNull();
  });

  it('does so for everything PeerJS sends, and leaves the rest alone', () => {
    const sent: unknown[] = [], peer = { socket: { send: (m: unknown): void => { sent.push(m); } } };
    hideAddresses(peer);
    const signal = (candidate: string): object => ({ type: 'CANDIDATE', dst: 'rrr-o1-KQMTV', payload: { type: 'data', connectionId: 'dc_1', candidate: { candidate, sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'ab' } } });
    peer.socket.send(signal(RELAYED));
    peer.socket.send(signal('candidate:1 1 udp 2 192.168.0.4 5000 typ host'));
    const offer = { type: 'OFFER', dst: 'rrr-o1-KQMTV', payload: { sdp: { type: 'offer', sdp: 'v=0' } } };
    peer.socket.send(offer);
    expect(sent).toEqual([signal(RELAYED.replace('198.51.100.23', '0.0.0.0').replace('rport 61234', 'rport 0')), offer]);
  });
});

describe('invite links', () => {
  it('say which kind of room they lead to', () => {
    expect(openLink('https://example.test/rigs/?join=ABCDE#x', 'KQMTV')).toBe('https://example.test/rigs/?open=KQMTV');
    expect(openCodeFromLocation('?open=kqmtv')).toBe('KQMTV');
    expect(openCodeFromLocation('?join=KQMTV')).toBeNull();
    expect(codeFromLocation('?open=KQMTV')).toBeNull();
  });
});
