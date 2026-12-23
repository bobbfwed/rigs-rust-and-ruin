// An in-memory "matchmaking service" for tests: transports made from one hub can host and
// join each other by room code, like browsers through the PeerJS broker. Delivery is
// asynchronous by default, every message is copied through JSON, and tests can drop a link,
// kill a whole browser, delay the release of a room code, and enforce a message size limit.

import type { Conn, HostConfirm, HostHandle, Transport } from './conn';
import { JoinError } from './conn';
import { MAX_TO_HOST_BYTES, chunked, utf8Length } from './chunk';
import type { Scheduler } from '../session/scheduler';
import { realScheduler } from '../session/scheduler';

export type Delivery =
  | 'microtask'          // queueMicrotask
  | 'macrotask'          // setImmediate where available, otherwise setTimeout(0) (the default)
  | { delayMs: number }; // the hub's scheduler, so a test clock controls it

export interface MemoryHubOptions {
  delivery?: Delivery;
  /** Timers for `delayMs` delivery and code release. Defaults to the real clock. */
  scheduler?: Scheduler;
  /** After a host stops (or its browser dies), its code stays taken this long. Infinity = forever. */
  releaseDelayMs?: number;
  /** A raw message bigger than this (UTF-8 JSON) breaks its connection, as PeerJS does. */
  maxMessageBytes?: number;
  /** Wrap every connection with `chunked(conn, chunkBytes)`, as the PeerJS transport does. */
  chunkBytes?: number;
}

/** One live link between a joiner and a host, for tests that want to drop it. */
export interface HubLink {
  readonly code: string;
  readonly host: MemoryTransport;
  readonly joiner: MemoryTransport;
  /** Drop the link abruptly: messages in flight are lost and both sides see it close. */
  sever(): void;
  /**
   * Lose every message sent one way from now on (`on` false: deliver again), while the link stays
   * open: a link that works in one direction only.
   */
  mute(direction: 'to-joiner' | 'to-host', on?: boolean): void;
}

export interface MemoryTransport extends Transport {
  readonly id: number;
  /** False once the hub has killed this transport. */
  readonly alive: boolean;
}

export interface MemoryHub {
  transport(): MemoryTransport;
  links(): HubLink[];
  /** Drop every link this transport joined (its host stays up and keeps its own players). */
  sever(t: MemoryTransport): void;
  /** The browser vanishes: every link it has is dropped and it can no longer host or join. */
  kill(t: MemoryTransport): void;
  /**
   * The browser's page is frozen (a phone that locked): every link it has is dropped, the service
   * forgets the codes it hosts (another browser may now register them), and it can neither host nor
   * join until `thaw`. Its sessions are not told anything beyond their links closing.
   */
  freeze(t: MemoryTransport): void;
  /**
   * The service silently forgets the codes this browser hosts and its links drop, while the browser
   * itself is told nothing and goes on believing it hosts (a phone in the background whose broker
   * socket died without a close). Another browser may now register the codes. Only a real check
   * (HostHandle.confirm) finds out.
   */
  drop(t: MemoryTransport): void;
  /** As `drop`, but its links stay up: only the service forgets its codes. */
  forget(t: MemoryTransport): void;
  /** Test hook: hosts' checks of their room code answer after this long (a slow service). */
  confirmDelayMs: number;
  /** How many checks of a room code were started. */
  readonly confirmCount: number;
  /**
   * The page wakes. Each code it hosted before `freeze` is registered to it again if still free;
   * a code another browser registered meanwhile is lost, and that host's handle hears it (onLost).
   */
  thaw(t: MemoryTransport): void;
  /** Whether a code is registered (including a code still held after its host stopped). */
  isTaken(code: string): boolean;
  /** Messages sent but not yet delivered. */
  readonly inFlight: number;
  /** Raw messages that broke the size limit. */
  readonly oversize: number;
}

interface Registration {
  owner: Transport_;
  handle: HostHandle;
  onConnection: ((conn: Conn) => void) | null; // null once stopped (the code may still be held)
  links: Set<Link>;
}

class End implements Conn {
  peer: End | null = null;
  onclose: (() => void) | null = null;
  private handler: ((msg: unknown) => void) | null = null;
  private queue: unknown[] = [];
  private isOpen = true;
  private closeFired = false;

  constructor(private readonly hub: Hub, private readonly link: Link) {}

  get open(): boolean { return this.isOpen; }
  get onmessage(): ((msg: unknown) => void) | null { return this.handler; }
  set onmessage(fn: ((msg: unknown) => void) | null) {
    this.handler = fn;
    while (this.handler && this.queue.length > 0) this.handler(this.queue.shift());
  }

  send(msg: unknown): void {
    if (!this.isOpen || !this.peer || this.link.mutes(this)) return;
    const text = JSON.stringify(msg);
    if (text === undefined) return;
    if (this.hub.maxBytes !== undefined && utf8Length(text) > this.hub.maxBytes) {
      this.hub.oversizeCount++;
      this.link.sever();
      return;
    }
    const peer = this.peer;
    this.hub.later(() => peer.deliver(JSON.parse(text) as unknown));
  }

  /** A deliberate close: what this end already sent still arrives before the other end closes. */
  close(): void {
    if (!this.isOpen) return;
    const peer = this.peer;
    this.shut();
    if (peer) this.hub.later(() => peer.shut());
    this.link.ended();
  }

  deliver(msg: unknown): void {
    if (!this.isOpen) return;
    if (this.handler) this.handler(msg);
    else this.queue.push(msg);
  }

  shut(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.queue = [];
    queueMicrotask(() => {
      if (this.closeFired) return;
      this.closeFired = true;
      this.onclose?.();
    });
  }
}

class Link implements HubLink {
  readonly hostEnd: End;
  readonly joinEnd: End;
  private toJoinerMuted = false;
  private toHostMuted = false;
  constructor(private readonly hub: Hub, readonly code: string, readonly host: Transport_, readonly joiner: Transport_) {
    this.hostEnd = new End(hub, this);
    this.joinEnd = new End(hub, this);
    this.hostEnd.peer = this.joinEnd;
    this.joinEnd.peer = this.hostEnd;
  }
  mute(direction: 'to-joiner' | 'to-host', on = true): void {
    if (direction === 'to-joiner') this.toJoinerMuted = on; else this.toHostMuted = on;
  }
  /** True when what `from` sends is lost (see mute). */
  mutes(from: End): boolean {
    return from === this.hostEnd ? this.toJoinerMuted : this.toHostMuted;
  }
  sever(): void {
    this.hostEnd.shut();
    this.joinEnd.shut();
    this.ended();
  }
  ended(): void {
    this.hub.allLinks.delete(this);
    this.hub.registry.get(this.code)?.links.delete(this);
  }
}

class Transport_ implements MemoryTransport {
  alive = true;
  /** Codes this transport hosted when it was frozen, with what it needs to host them again (see Hub.freeze). */
  readonly frozenCodes = new Map<string, Registration>();
  constructor(private readonly hub: Hub, readonly id: number) {}

  host(code: string, onConnection: (conn: Conn) => void): Promise<HostHandle> {
    return this.hub.settle(() => {
      if (!this.alive) throw new JoinError('broker-unreachable', 'This browser is offline.');
      if (this.hub.registry.has(code)) throw new JoinError('code-taken', `The room code ${code} is already in use.`);
      let stopped = false;
      const handle: HostHandle = {
        close: (): void => { stopped = true; this.frozenCodes.delete(code); this.hub.stopHosting(code, reg, true); },
        onLost: null,
        onRegained: null,
        onIncoming: null,
        onRisk: null,
        // As the PeerJS service: still registered to this host (held); registered to another (taken);
        // dropped and free (registered again: held); this browser offline (unreachable). The answer
        // comes after hub.confirmDelayMs (a slow service, for tests); one check at a time.
        confirm: (): Promise<HostConfirm> => {
          if (checking) return checking;
          this.hub.confirmCount++;
          const answer = (): Promise<HostConfirm> => this.hub.settle((): HostConfirm => {
            if (!this.alive) throw new JoinError('broker-unreachable', 'This browser is offline.');
            const cur = this.hub.registry.get(code);
            if (cur === reg) return 'held';
            if (cur || stopped) return 'taken';
            this.frozenCodes.delete(code);
            this.hub.registry.set(code, reg);
            return 'held';
          }).catch((): HostConfirm => 'unreachable');
          const delay = this.hub.confirmDelayMs;
          checking = (delay > 0 ? new Promise<void>(r => { this.hub.schedule(r, delay); }).then(answer) : answer())
            .then(a => { checking = null; return a; });
          return checking;
        },
      };
      let checking: Promise<HostConfirm> | null = null;
      const reg: Registration = { owner: this, handle, onConnection, links: new Set() };
      this.hub.registry.set(code, reg);
      return handle;
    });
  }

  join(code: string): Promise<Conn> {
    return this.hub.settle(() => {
      if (!this.alive) throw new JoinError('broker-unreachable', 'This browser is offline.');
      const reg = this.hub.registry.get(code);
      if (!reg || !reg.onConnection) throw new JoinError('no-room', `No game with the code ${code}.`);
      const link = new Link(this.hub, code, reg.owner, this);
      reg.links.add(link);
      this.hub.allLinks.add(link);
      const deliver = reg.onConnection;
      const hostSide = this.hub.wrap(link.hostEnd, MAX_TO_HOST_BYTES);
      this.hub.later(() => { if (link.hostEnd.open) { reg.handle.onIncoming?.(); deliver(hostSide); } });
      return this.hub.wrap(link.joinEnd);
    });
  }
}

class Hub implements MemoryHub {
  readonly transports = new Set<Transport_>();
  readonly registry = new Map<string, Registration>();
  readonly allLinks = new Set<Link>();
  readonly maxBytes: number | undefined;
  oversizeCount = 0;
  pending = 0;
  /** Test hook: hosts' checks of their room code (HostHandle.confirm) answer after this long. */
  confirmDelayMs = 0;
  /** How many checks of a room code were started (tests count them). */
  confirmCount = 0;
  schedule(fn: () => void, ms: number): void { this.sched.setTimeout(fn, ms); }
  private nextId = 1;
  private readonly delivery: Delivery;
  private readonly sched: Scheduler;
  private readonly releaseDelay: number;
  private readonly chunkBytes: number | undefined;

  constructor(opts: MemoryHubOptions) {
    this.delivery = opts.delivery ?? 'macrotask';
    this.sched = opts.scheduler ?? realScheduler;
    this.releaseDelay = opts.releaseDelayMs ?? 0;
    this.maxBytes = opts.maxMessageBytes;
    this.chunkBytes = opts.chunkBytes;
  }

  get inFlight(): number { return this.pending; }
  get oversize(): number { return this.oversizeCount; }

  transport(): MemoryTransport {
    const t = new Transport_(this, this.nextId++);
    this.transports.add(t);
    return t;
  }

  links(): HubLink[] { return [...this.allLinks]; }

  sever(t: MemoryTransport): void {
    for (const link of [...this.allLinks]) if (link.joiner === t) link.sever();
  }

  kill(t: MemoryTransport): void {
    const tr = t as Transport_;
    tr.alive = false;
    for (const link of [...this.allLinks]) if (link.joiner === tr || link.host === tr) link.sever();
    for (const [code, reg] of [...this.registry]) if (reg.owner === tr) this.stopHosting(code, reg, false);
  }

  drop(t: MemoryTransport): void {
    const tr = t as Transport_;
    for (const link of [...this.allLinks]) if (link.joiner === tr || link.host === tr) link.sever();
    this.forget(t);
  }

  forget(t: MemoryTransport): void {
    const tr = t as Transport_;
    for (const [code, reg] of [...this.registry]) if (reg.owner === tr) this.registry.delete(code);
  }

  freeze(t: MemoryTransport): void {
    const tr = t as Transport_;
    tr.alive = false;
    for (const link of [...this.allLinks]) if (link.joiner === tr || link.host === tr) link.sever();
    for (const [code, reg] of [...this.registry]) {
      if (reg.owner !== tr || !reg.onConnection) continue;
      reg.links.clear(); // (the same registration: its host's handle checks for it by identity)
      tr.frozenCodes.set(code, reg);
      this.registry.delete(code);
    }
  }

  thaw(t: MemoryTransport): void {
    const tr = t as Transport_;
    tr.alive = true;
    for (const [code, reg] of [...tr.frozenCodes]) {
      tr.frozenCodes.delete(code);
      if (!this.registry.has(code)) { this.registry.set(code, reg); this.later(() => reg.handle.onRegained?.()); continue; }
      this.later(() => reg.handle.onLost?.());
    }
  }

  isTaken(code: string): boolean { return this.registry.has(code); }

  /** Run `fn` asynchronously, as a network round trip would. */
  settle<T>(fn: () => T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.later(() => {
        try { resolve(fn()); } catch (e) { reject(e); }
      });
    });
  }

  later(fn: () => void): void {
    this.pending++;
    const run = (): void => { this.pending--; fn(); };
    const d = this.delivery;
    if (d === 'microtask') queueMicrotask(run);
    else if (d === 'macrotask') {
      const si = (globalThis as { setImmediate?: (f: () => void) => unknown }).setImmediate;
      if (si) si(run); else globalThis.setTimeout(run, 0);
    } else this.sched.setTimeout(run, d.delayMs);
  }

  wrap(end: End, maxMessage?: number): Conn {
    return this.chunkBytes === undefined ? end : chunked(end, this.chunkBytes, maxMessage);
  }

  stopHosting(code: string, reg: Registration, graceful: boolean): void {
    if (this.registry.get(code) !== reg || !reg.onConnection) return;
    reg.onConnection = null;
    for (const link of [...reg.links]) {
      if (graceful) link.hostEnd.close(); else link.sever();
    }
    const release = (): void => { if (this.registry.get(code) === reg) this.registry.delete(code); };
    if (this.releaseDelay <= 0) release();
    else if (Number.isFinite(this.releaseDelay)) this.sched.setTimeout(release, this.releaseDelay);
  }
}

export function createMemoryHub(opts: MemoryHubOptions = {}): MemoryHub {
  return new Hub(opts);
}
