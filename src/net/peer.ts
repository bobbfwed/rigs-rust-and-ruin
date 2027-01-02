// The internet transport: browser to browser over WebRTC, introduced by the free public PeerJS
// broker. The host registers `rrr-v1-<CODE>`; joiners use a random id and open a
// reliable JSON data channel to it. Messages are split at 15 KiB (PeerJS refuses about 16,300
// bytes). Both ends send heartbeats, because a data channel whose other browser was killed can
// stay "open" for minutes (see heartbeat.ts).
//
// Public rooms (docs/public-rooms.md) have ids of their own, `rrr-o1-<CODE>`, so that a code typed into the field for rooms with a
// code never leads into one. Strangers meet there, and must not learn each other's internet address: everything goes over one relay
// (relay.ts, SPARE_RELAY), and the browser is told to use nothing else. The PeerJS library is loaded on first use, so pages that never go online skip it.

import type { DataConnection, Peer as PeerType, PeerOptions } from 'peerjs';
import type { Conn, HostConfirm, HostHandle, JoinErrorKind, Transport } from './conn';
import { JoinError } from './conn';
import { MAX_TO_HOST_BYTES, chunked } from './chunk';
import { heartbeat } from './heartbeat';
import { OWN_RELAY, SPARE } from './relay';
import type { RelayCheck } from './relayCheck';
import { ANSWER_MS, publicRelayCheck, relayCheck } from './relayCheck';

export const PEER_ID_PREFIX = 'rrr-v1-';
/** The same for public rooms. */
export const PUBLIC_ID_PREFIX = 'rrr-o1-';
/** Split anything bigger than this; PeerJS refuses JSON messages of 16,300 bytes or more. */
export const PEER_CHUNK_BYTES = 15 * 1024;
export const JOIN_TIMEOUT_MS = 20_000;
/** How long a host waits for the broker to accept its room code. */
export const HOST_TIMEOUT_MS = 15_000;
/** A check that this page still holds its room code (HostHandle.confirm) gives up after this long: 'unreachable'. */
export const CONFIRM_TIMEOUT_MS = 8_000;

export function hostPeerId(code: string, prefix = PEER_ID_PREFIX): string {
  return prefix + code.toUpperCase();
}

/** A random id for a joiner (the broker only needs it to be unique). */
export function joinerPeerId(prefix = PEER_ID_PREFIX): string {
  const a = new Uint8Array(8);
  globalThis.crypto.getRandomValues(a);
  return `${prefix}j-${Array.from(a, b => b.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The public helper servers. STUN servers tell a browser its public address, which is enough
 * for most home routers. TURN servers relay traffic when it is not (strict routers, two players
 * on one wifi, some mobile and office networks).
 */
export const PUBLIC_ICE_SERVERS: readonly RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
  // The relays the PeerJS project runs for its users: free, and not always up.
  { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
];

/** The address finders that go with our own relay: only two, because browsers slow down from five servers on. */
export const STUN_SERVERS: readonly RTCIceServer[] = [
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.l.google.com:19302' },
];

/**
 * Every ICE server the game uses. While our own relay answers (relayCheck.ts) it is the only relay in
 * the list: a far one beside it could win and slow the whole game. Otherwise the spare relay and the
 * public servers.
 */
export function iceServers(relayAnswers: boolean, own: RTCIceServer | null = OWN_RELAY, spare: RTCIceServer | null = SPARE): RTCIceServer[] {
  if (own && relayAnswers) return [own, ...STUN_SERVERS];
  return spare ? [spare, ...PUBLIC_ICE_SERVERS] : [...PUBLIC_ICE_SERVERS];
}

/**
 * What a browser is told for a public room: one relay, and no way but through it. No address finders either, because nobody may see
 * what they would find.
 */
export function publicConfig(relay: RTCIceServer | null = SPARE): RTCConfiguration {
  return { iceServers: relay ? [relay] : [], iceTransportPolicy: 'relay' };
}

/** The candidate as others may see it: some browsers write their own address behind that of the relay ("raddr"). Null: not one of a relay at all. */
export function hideAddress(candidate: string): string | null {
  if (!/ typ relay( |$)/.test(candidate)) return null;
  return candidate.replace(/ raddr \S+/, ' raddr 0.0.0.0').replace(/ rport \d+/, ' rport 0');
}

/** What PeerJS sends to the other browser through its service. */
interface Signal { type?: unknown; payload?: { candidate?: unknown } & Record<string, unknown> }

/** Every candidate that leaves this page through `peer` goes through hideAddress. */
export function hideAddresses(peer: { socket: { send(message: unknown): void } }): void {
  const { socket } = peer, send = socket.send.bind(socket);
  socket.send = (message: unknown): void => {
    const m = message as Signal, c = m.payload?.candidate as RTCIceCandidateInit | null | undefined;
    if (typeof c?.candidate !== 'string') { send(message); return; }
    const candidate = hideAddress(c.candidate);
    if (candidate === null) return;
    send({ ...m, payload: { ...m.payload, candidate: { candidate, sdpMid: c.sdpMid ?? null, sdpMLineIndex: c.sdpMLineIndex ?? null, ...(c.usernameFragment != null ? { usernameFragment: c.usernameFragment } : {}) } } });
  };
}

const BROKER_ERRORS = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'ssl-unavailable', 'disconnected']);

/** The JoinError for a PeerJS error type while registering a room code. */
export function hostErrorKind(type: string): JoinErrorKind {
  if (type === 'unavailable-id') return 'code-taken';
  if (BROKER_ERRORS.has(type)) return 'broker-unreachable';
  return 'other';
}

/** The JoinError for a PeerJS error type while joining. */
export function joinErrorKind(type: string): JoinErrorKind {
  if (type === 'peer-unavailable') return 'no-room';
  if (BROKER_ERRORS.has(type)) return 'broker-unreachable';
  if (type === 'webrtc' || type === 'negotiation-failed' || type === 'connection-closed') return 'no-route';
  return 'other';
}

/** The JoinError when a join timed out: before or after the broker put us through to the room. */
export function joinTimeoutKind(askedForRoom: boolean): JoinErrorKind {
  return askedForRoom ? 'no-route' : 'broker-unreachable';
}

export const JOIN_ERROR_TEXT: Record<JoinErrorKind, string> = {
  'no-room': 'No game with that room code is open.',
  'broker-unreachable': 'Could not reach the matchmaking service. Check the internet connection and try again.',
  'no-route': 'Found the room, but the two browsers could not reach each other. This usually means a router, '
    + 'firewall, or VPN is in the way, or both players are on the same wifi without a relay. Try another network '
    + '(a phone on mobile data, for example).',
  'code-taken': 'That room code is already in use.',
  'no-relay': 'The relay that public rooms go over does not answer right now. Try again later, or play in a room with a code.',
  timeout: 'The connection timed out.',
  version: 'The host runs another version of the game. Everyone refresh the page, then join again.',
  other: 'Could not connect.',
};

export interface PeerTransportOptions {
  /** PeerJS console logging (off by default). */
  debug?: boolean;
  joinTimeoutMs?: number;
  hostTimeoutMs?: number;
  iceServers?: RTCIceServer[];
  /** For public rooms: ids of their own, and nothing but the one relay. */
  publicRooms?: boolean;
  /** Whether our own relay answers, or the one of public rooms (made up in tests). */
  relay?: Pick<RelayCheck, 'ready' | 'answers' | 'linkFailed'>;
  /** Broker settings (host, port, path, secure) for a self-hosted PeerJS server. */
  broker?: Pick<PeerOptions, 'host' | 'port' | 'path' | 'secure' | 'key'>;
  /** PeerJS itself (made up in tests). */
  peerLib?: () => Promise<PeerCtor>;
}

type PeerCtor = typeof PeerType;
let peerLib: Promise<PeerCtor> | null = null;

function loadPeer(): Promise<PeerCtor> {
  peerLib ??= import('peerjs').then(m => m.Peer ?? m.default);
  return peerLib;
}

const errType = (e: unknown): string => String((e as { type?: unknown } | null)?.type ?? 'other');

/** After a flushing close, the channel is ended for certain this long later (the other side may be gone). */
export const FLUSH_CLOSE_MS = 3000;

/** What wrapData uses of a PeerJS DataConnection (a fake in tests). */
export type DataLink = Pick<DataConnection, 'send'> & {
  close(options?: { flush?: boolean }): void;
  on(event: 'data', fn: (m: unknown) => void): unknown;
  on(event: 'close' | 'error', fn: () => void): unknown;
};

/** A PeerJS data connection as a raw Conn (before splitting). `onClosed` runs once when it closes. */
export function wrapData(dc: DataLink, onClosed?: () => void): Conn {
  let handler: ((msg: unknown) => void) | null = null;
  let queue: unknown[] = [];
  let open = true;
  const conn: Conn = {
    onclose: null,
    get open(): boolean { return open; },
    get onmessage(): ((msg: unknown) => void) | null { return handler; },
    set onmessage(fn: ((msg: unknown) => void) | null) {
      handler = fn;
      while (handler && queue.length > 0) handler(queue.shift());
    },
    send(msg: unknown): void {
      if (!open) return;
      try { void dc.send(msg); } catch { shut(); }
    },
    close(): void {
      if (!open) return;
      // A plain PeerJS close ends the connection at once and drops whatever is still on its way
      // (such as the host's "you were removed" notice sent just before). With `flush`, PeerJS
      // sends a close marker behind everything already sent, and the other side closes when it
      // reads it. If the other side never does (it is gone), the channel is ended a little later.
      try { dc.close({ flush: true }); } catch { /* already closing */ }
      setTimeout(() => { try { dc.close(); } catch { /* already closed */ } }, FLUSH_CLOSE_MS);
      shut();
    },
  };
  const shut = (): void => {
    if (!open) return;
    open = false;
    queue = [];
    onClosed?.();
    conn.onclose?.();
  };
  dc.on('data', (m: unknown) => {
    if (!open) return;
    if (handler) handler(m); else queue.push(m);
  });
  dc.on('close', shut);
  dc.on('error', () => {
    // An error on an open data channel (too big, negotiation) leaves it unusable.
    try { dc.close(); } catch { /* ignore */ }
    shut();
  });
  return conn;
}

class PeerTransport implements Transport {
  private readonly relay: Pick<RelayCheck, 'ready' | 'answers' | 'linkFailed'>;

  private readonly prefix: string;

  constructor(private readonly opts: PeerTransportOptions) {
    this.relay = opts.relay ?? (opts.publicRooms ? publicRelayCheck : relayCheck);
    this.prefix = opts.publicRooms ? PUBLIC_ID_PREFIX : PEER_ID_PREFIX;
  }

  private peerOptions(): PeerOptions {
    // (The same for the host, a joiner, a reconnect and whoever takes the room over: all of them come through here.)
    if (this.opts.publicRooms) return { ...(this.opts.broker ?? {}), debug: this.opts.debug ? 2 : 0, config: publicConfig() };
    const now = (): RTCIceServer[] => this.opts.iceServers ?? iceServers(this.relay.answers());
    return {
      ...(this.opts.broker ?? {}),
      debug: this.opts.debug ? 2 : 0,
      // PeerJS reads this again for every player who joins. The list is made anew each time, because
      // a room can be open for days and the relay may stop answering meanwhile. (The setter is there
      // because PeerJS writes the list back in Safari.)
      config: { get iceServers(): RTCIceServer[] { return now(); }, set iceServers(_same: RTCIceServer[]) { /* stays ours */ } },
    };
  }

  /** The library, and whether our own relay answers, if that is known soon. */
  private async prepare(): Promise<PeerCtor> {
    const load = this.opts.peerLib ?? loadPeer;
    if (this.opts.publicRooms) {
      // There is no other way here, so it is worth waiting for the answer, and saying so if there is none.
      const [Peer] = await Promise.all([load(), this.relay.ready(ANSWER_MS)]);
      if (!this.relay.answers()) throw new JoinError('no-relay', JOIN_ERROR_TEXT['no-relay']);
      return Peer;
    }
    const [Peer] = await Promise.all([load(), this.opts.iceServers ? undefined : this.relay.ready()]);
    return Peer;
  }

  private newPeer(Peer: PeerCtor, id: string): PeerType {
    const peer = new Peer(id, this.peerOptions());
    if (this.opts.publicRooms) hideAddresses(peer);
    return peer;
  }

  async host(code: string, onConnection: (conn: Conn) => void): Promise<HostHandle> {
    const Peer = await this.prepare();
    return new Promise<HostHandle>((resolve, reject) => {
      const peer = this.newPeer(Peer, hostPeerId(code, this.prefix));
      let ready = false;
      let closed = false;
      const conns = new Set<Conn>();
      const fail = (kind: JoinErrorKind, detail: string): void => {
        if (ready || closed) return;
        closed = true;
        globalThis.clearTimeout(timer);
        peer.destroy();
        reject(new JoinError(kind, kind === 'other' ? `${JOIN_ERROR_TEXT.other} (${detail})` : JOIN_ERROR_TEXT[kind]));
      };
      const timer = globalThis.setTimeout(() => fail('broker-unreachable', 'timeout'), this.opts.hostTimeoutMs ?? HOST_TIMEOUT_MS);

      peer.on('open', () => {
        if (closed) return;
        globalThis.clearTimeout(timer);
        if (ready) return; // a reconnect to the broker: the keeper below handles it
        ready = true;
        keeper.start();
        resolve(handle);
      });
      // The keeper: checks of the room code, reconnecting after a drop, and the risk signal.
      const keeper = brokerKeeper(peer as unknown as BrokerPeer, {
        isClosed: () => closed,
        onRegained: () => handle.onRegained?.(),
        onLost: () => handle.onLost?.(),
        onRisk: () => handle.onRisk?.(),
      });
      const handle: HostHandle = {
        close: (): void => {
          if (closed) return;
          closed = true;
          keeper.stop();
          for (const c of [...conns]) c.close();
          peer.destroy();
        },
        onLost: null,
        onRegained: null,
        onIncoming: null,
        onRisk: null,
        confirm: () => keeper.confirm(),
      };
      // Each data channel is wrapped once, even if PeerJS were to report it open twice (two wrappers
      // on one channel would hand every message to the session twice: a second `hello`).
      const wrapped = new WeakSet<DataConnection>();
      peer.on('connection', (dc: DataConnection) => {
        dc.on('open', () => {
          if (closed) { dc.close(); return; }
          if (wrapped.has(dc)) return;
          wrapped.add(dc);
          let raw: Conn | null = null;
          raw = wrapData(dc, () => { if (raw) conns.delete(raw); });
          conns.add(raw);
          handle.onIncoming?.(); // the service put this player through to our id: we still hold it
          onConnection(chunked(heartbeat(raw), PEER_CHUNK_BYTES, MAX_TO_HOST_BYTES));
        });
      });
      peer.on('error', (e: unknown) => {
        if (ready) return; // the keeper handles errors once hosting
        fail(hostErrorKind(errType(e)), errType(e));
      });
    });
  }
  async join(code: string): Promise<Conn> {
    const Peer = await this.prepare();
    return new Promise<Conn>((resolve, reject) => {
      const peer = this.newPeer(Peer, joinerPeerId(this.prefix));
      let done = false;
      let asked = false; // true once the broker has been asked to put us through to the host
      let link: DataConnection | null = null;
      const fail = (kind: JoinErrorKind, detail: string): void => {
        if (done) return;
        done = true;
        // (A host that never answered, asleep perhaps, says nothing about the relay.)
        // (Nor does one failed link end public rooms on this page: there is no other relay to turn to.)
        if (!this.opts.publicRooms && kind === 'no-route' && link?.peerConnection?.remoteDescription) this.relay.linkFailed();
        globalThis.clearTimeout(timer);
        peer.destroy();
        reject(new JoinError(kind, kind === 'other' ? `${JOIN_ERROR_TEXT.other} (${detail})` : JOIN_ERROR_TEXT[kind]));
      };
      const timer = globalThis.setTimeout(() => fail(joinTimeoutKind(asked), 'timeout'), this.opts.joinTimeoutMs ?? JOIN_TIMEOUT_MS);

      peer.on('open', () => {
        if (done || asked) return;
        asked = true;
        const dc = peer.connect(hostPeerId(code, this.prefix), { reliable: true, serialization: 'json' });
        link = dc;
        dc.on('open', () => {
          if (done) { dc.close(); return; }
          done = true;
          globalThis.clearTimeout(timer);
          // Once connected the broker is no longer needed; closing the link ends the peer too.
          const raw = wrapData(dc, () => { globalThis.setTimeout(() => peer.destroy(), 0); });
          resolve(chunked(heartbeat(raw), PEER_CHUNK_BYTES));
        });
        dc.on('error', (e: unknown) => fail(joinErrorKind(errType(e)), errType(e)));
      });
      peer.on('error', (e: unknown) => {
        if (done) return; // after connecting, broker trouble does not matter
        fail(joinErrorKind(errType(e)), errType(e));
      });
    });
  }
}

/** The PeerJS transport. (With `publicRooms` the one for public rooms.) */
export function peerTransport(opts: PeerTransportOptions = {}): Transport {
  return new PeerTransport(opts);
}

/** What the keeper uses of a PeerJS Peer (a fake in tests). */
export interface BrokerPeer {
  readonly disconnected: boolean;
  readonly destroyed: boolean;
  disconnect(): void;
  reconnect(): void;
  on(event: string, fn: (...args: never[]) => void): unknown;
  off(event: string, fn: (...args: never[]) => void): unknown;
}

export interface BrokerTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const realTimers: BrokerTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: h => globalThis.clearTimeout(h as ReturnType<typeof globalThis.setTimeout>),
};

/** After the service connection drops and the reconnects have not got it back within this long: a risk signal. */
export const BROKER_RISK_MS = 3_000;

/**
 * Keeps a hosting peer registered with the matchmaking service and answers "does this page still
 * hold the room code?" with a real round trip (confirm).
 *
 * PeerJS (1.5.5) drops its socket on disconnect() and reconnect() opens a new one with the same id
 * and the same token (made once per Peer object). The public service (0.peerjs.com, tried on
 * 2026-12-20) answers OPEN to the same token, also while an older socket of that token is still
 * open (that one is told ID-TAKEOVER and closed); ID-TAKEN to another token; and frees the id at once
 * when a socket closes cleanly. Data connections already open are not touched.
 *
 * - confirm(): 'held' on the open event, 'taken' on the unavailable-id error, 'unreachable' after
 *   CONFIRM_TIMEOUT_MS. One at a time (a second call gets the same answer). It marks itself as
 *   running before it disconnects, so the 'disconnected' event it causes is not taken for a drop.
 * - A drop of the service connection: reconnect after 500 ms, then with a doubling pause up to 30 s,
 *   for as long as it lasts (also while a check runs: the retry waits its turn, it never stops); a
 *   check that ends with the peer still disconnected leaves the retries running. onRisk when the
 *   drop has not been mended within BROKER_RISK_MS. onRegained when a retry gets OPEN again.
 * - The unavailable-id error outside a check (a retry found the code taken): onLost.
 */
export function brokerKeeper(peer: BrokerPeer, opts: {
  isClosed(): boolean;
  onRegained(): void;
  onLost(): void;
  onRisk(): void;
  timers?: BrokerTimers;
  confirmTimeoutMs?: number;
}): { start(): void; stop(): void; confirm(): Promise<HostConfirm> } {
  const t = opts.timers ?? realTimers;
  const confirmTimeout = opts.confirmTimeoutMs ?? CONFIRM_TIMEOUT_MS;
  let started = false;
  let stopped = false;
  let confirming: Promise<HostConfirm> | null = null;
  let checkOpen: (() => void) | null = null;
  let checkTaken: (() => void) | null = null;
  let retryTimer: unknown = null;
  let riskTimer: unknown = null;
  let backoff = 1000;
  const gone = (): boolean => stopped || opts.isClosed() || peer.destroyed;

  const scheduleRetry = (ms: number): void => {
    if (retryTimer !== null || gone()) return;
    retryTimer = t.setTimeout(retry, ms);
  };
  function retry(): void {
    retryTimer = null;
    if (gone() || !peer.disconnected) return;
    if (confirming) { scheduleRetry(backoff); return; } // a check is reconnecting already; try again after it
    try { peer.reconnect(); } catch { /* try again below */ }
    backoff = Math.min(backoff * 2, 30_000);
    scheduleRetry(backoff);
  }
  let riskSaid = false; // onRisk once per drop: failed retries do not each start a check
  const clearRisk = (): void => { if (riskTimer !== null) { t.clearTimeout(riskTimer); riskTimer = null; } };

  peer.on('open', () => {
    if (!started || gone()) return;
    backoff = 1000;
    clearRisk();
    riskSaid = false;
    if (checkOpen) { checkOpen(); return; }
    opts.onRegained();
  });
  peer.on('disconnected', () => {
    if (!started || gone() || confirming) return; // (a check disconnects on purpose)
    scheduleRetry(500);
    if (riskTimer === null && !riskSaid) {
      riskTimer = t.setTimeout(() => { riskTimer = null; if (!gone() && peer.disconnected) { riskSaid = true; opts.onRisk(); } }, BROKER_RISK_MS);
    }
  });
  peer.on('error', ((e: unknown) => {
    if (!started || gone() || errType(e) !== 'unavailable-id') return;
    if (checkTaken) { checkTaken(); return; }
    opts.onLost();
  }) as (...args: never[]) => void);

  const confirm = (): Promise<HostConfirm> => {
    if (gone()) return Promise.resolve('taken');
    if (confirming) return confirming;
    let resolveIt: (a: HostConfirm) => void = () => undefined;
    confirming = new Promise<HostConfirm>(r => { resolveIt = r; });
    const running = confirming;
    let settled = false;
    const done = (answer: HostConfirm): void => {
      if (settled) return;
      settled = true;
      t.clearTimeout(wait);
      checkOpen = null;
      checkTaken = null;
      confirming = null;
      // Still not registered (no answer, or the code was taken): the retries go on by themselves. A new
      // socket still connecting when the time ran out is dropped first, so a retry is never left waiting
      // on it.
      if (answer === 'unreachable' && !gone() && !peer.disconnected) { try { peer.disconnect(); } catch { /* already closing */ } }
      if (answer !== 'held' && !gone() && peer.disconnected) scheduleRetry(backoff);
      resolveIt(answer);
    };
    checkOpen = (): void => done('held');
    checkTaken = (): void => done('taken');
    const wait = t.setTimeout(() => done('unreachable'), confirmTimeout);
    try {
      if (!peer.disconnected) peer.disconnect();
      peer.reconnect();
    } catch {
      done('unreachable');
    }
    return running;
  };

  return {
    start: (): void => { started = true; },
    stop: (): void => {
      stopped = true;
      if (retryTimer !== null) { t.clearTimeout(retryTimer); retryTimer = null; }
      clearRisk();
    },
    confirm,
  };
}