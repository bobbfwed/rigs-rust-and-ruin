// The connection contract shared by every transport (in-memory, same-browser tabs, PeerJS).
// Sessions only ever see this interface, so they cannot tell which transport is in use.

/** A two-way message channel. Messages are plain JSON-serialisable values. */
export interface Conn {
  /** Send one message. Silently ignored after close. */
  send(msg: unknown): void;
  /**
   * Close the channel; the other side's onclose fires once. What this end sent before closing
   * still reaches the other side first (a host's `closed` notice is sent and then closed at once).
   */
  close(): void;
  /** Message handler. Messages that arrive before a handler is set are queued and delivered when it is set. */
  onmessage: ((msg: unknown) => void) | null;
  /** Called exactly once when the channel closes, from either side. */
  onclose: (() => void) | null;
  /** True until the channel has closed. */
  readonly open: boolean;
  /**
   * Optional: how long nothing has arrived on this link, counted only in time this page was running
   * (see heartbeat.ts). Links without a heartbeat (in-memory, the host's own) do not have it.
   */
  silentMs?(): number;
}

/** Why a join attempt failed, so the interface can say something useful. */
export type JoinErrorKind =
  | 'no-room'             // nobody is hosting that code
  | 'broker-unreachable'  // the matchmaking service could not be reached
  | 'no-route'            // the room exists but the two browsers could not connect (router / firewall)
  | 'code-taken'          // host only: that room code is already registered
  | 'no-relay'            // a public room, and the one relay it may use gives no address
  | 'timeout'
  | 'version'             // the host runs another version of the game (everyone should refresh)
  | 'other';

export class JoinError extends Error {
  constructor(public readonly kind: JoinErrorKind, message: string) {
    super(message);
    this.name = 'JoinError';
  }
}

/** A listening host. */
export interface HostHandle {
  /** Stop accepting connections and release the room code. Existing connections are closed. */
  close(): void;
  /**
   * Set by the user of the handle: called if this host finds, after its page slept, that the
   * matchmaking service gave its room code to another browser meanwhile (a player took over as host).
   */
  onLost?: (() => void) | null;
  /**
   * Set by the user of the handle: called when the matchmaking service accepted this host again
   * after it lost touch (its page slept), so the code is still its own.
   */
  onRegained?: (() => void) | null;
  /** Set by the user: a new player connection arrived through the service (it still routes our code to us). */
  onIncoming?: (() => void) | null;
  /** Set by the user: the connection to the service dropped and was not mended within a few seconds. */
  onRisk?: (() => void) | null;
  /**
   * A real round trip to the matchmaking service: does this page still hold the room code? 'held'
   * (yes, it was accepted again), 'taken' (another browser holds it now), 'unreachable' (no answer).
   * One check at a time; a second call while one runs gets the same answer.
   */
  confirm?(): Promise<HostConfirm>;
}

export type HostConfirm = 'held' | 'taken' | 'unreachable';

/** One way of connecting browsers. */
export interface Transport {
  /** Start hosting under a room code. Rejects with JoinError ('code-taken', 'broker-unreachable', ...). */
  host(code: string, onConnection: (conn: Conn) => void): Promise<HostHandle>;
  /** Connect to the host of a room code. Rejects with JoinError. */
  join(code: string): Promise<Conn>;
}
