// The same-browser transport: tabs of one browser talk over a BroadcastChannel named
// `rrr-<CODE>`. For testing multiplayer on one computer without the internet.
// There is no broker, so a host holds a Web Locks lock named after the code for as long as it
// hosts (the browser lets one tab hold it, and releases it when that tab closes, reloads or
// crashes, never because the tab is merely busy), and also asks "is anyone hosting?" before taking
// a code. Without the lock, a host tab that stalled for a few seconds could not answer that
// question, and a guest that took it for gone became a second host of the same code (the room
// split in two). Where the browser has no Web Locks, the question alone remains (and so does that
// risk). Both sides send a heartbeat so a vanished tab is noticed; a closed tab says `bye` at once.

import type { Conn, HostHandle, Transport } from './conn';
import { JoinError } from './conn';
import { MAX_TO_HOST_BYTES, chunked } from './chunk';
import { SLEPT_MS } from './heartbeat';

export const LOCAL_CHANNEL_PREFIX = 'rrr-';

export interface LocalTransportOptions {
  /** A join with no answer within this time fails with 'no-room'. */
  joinTimeoutMs?: number;   // default 3000
  /** How long a new host listens for an existing host of the same code. */
  probeMs?: number;         // default 150
  heartbeatMs?: number;     // default 1000
  /**
   * A link silent for this long is treated as closed (the other tab went away without a word: a
   * crash). Long, so a tab that is only busy (loading the table, throttled in the background) is
   * not given up on; a tab that closes or reloads says `bye` and is noticed at once.
   */
  deadAfterMs?: number;     // default 20000
  /** Split messages above this size, as the internet transport does. 0 = never. */
  chunkBytes?: number;      // default 15 KiB
  /**
   * The Web Locks API that keeps a room code to one hosting tab. Default: the browser's
   * (`navigator.locks`); null: none (only the "is anyone hosting?" question). Injected in tests.
   */
  locks?: HostLocks | null;
}

/** The part of the Web Locks API (LockManager) the same-browser host uses. */
export interface HostLocks {
  request(name: string, options: { ifAvailable: true }, callback: (lock: unknown) => Promise<void> | void): Promise<unknown>;
}

/** The name of the lock a tab holds while it hosts a code. */
export const HOST_LOCK_PREFIX = 'rrr-host-';

function browserLocks(): HostLocks | null {
  const locks = (globalThis as { navigator?: { locks?: unknown } }).navigator?.locks;
  return locks && typeof (locks as HostLocks).request === 'function' ? locks as HostLocks : null;
}

/**
 * Take the lock of `name` if no other tab holds it. Resolves with the function that releases it,
 * 'held' when another tab holds it, or 'unusable' when the API failed (then hosting goes on
 * without it, as where there is none).
 */
function takeLock(locks: HostLocks, name: string): Promise<(() => void) | 'held' | 'unusable'> {
  return new Promise(resolve => {
    let settled = false;
    const settle = (v: (() => void) | 'held' | 'unusable'): void => { if (!settled) { settled = true; resolve(v); } };
    try {
      locks.request(name, { ifAvailable: true }, lock => {
        if (!lock) { settle('held'); return undefined; }
        // Held until the returned promise ends: when the host closes (or the tab goes away).
        return new Promise<void>(release => {
          if (settled) { release(); return; } // too late: nobody would ever release it
          settle(release);
        });
      }).catch(() => settle('unusable'));
    } catch {
      settle('unusable');
    }
  });
}

type Wire =
  | { k: 'who'; from: string }
  | { k: 'here'; to: string }
  | { k: 'join'; from: string }
  | { k: 'accept'; to: string; from: string }
  | { k: 'msg'; from: string; to: string; d: unknown }
  | { k: 'bye'; from: string; to: string }
  | { k: 'ping'; from: string; to: string | null };

function randomTabId(): string {
  const a = new Uint8Array(8);
  globalThis.crypto.getRandomValues(a);
  return `tab-${Array.from(a, b => b.toString(16).padStart(2, '0')).join('')}`;
}

function wire(data: unknown): Wire | null {
  return typeof data === 'object' && data !== null && typeof (data as { k?: unknown }).k === 'string' ? data as Wire : null;
}

/** One end of a tab-to-tab link. */
class TabConn implements Conn {
  onclose: (() => void) | null = null;
  /** Running time since anything arrived, counted as heartbeat.ts counts it (a page that slept does not count its sleep). */
  private silence = 0;
  private counted: number;
  private afterGap = false;
  private handler: ((msg: unknown) => void) | null = null;
  private queue: unknown[] = [];
  private isOpen = true;

  constructor(
    private readonly post: (w: Wire) => void,
    private readonly me: string,
    readonly other: string,
    private readonly onShut: () => void,
  ) {
    this.counted = Date.now();
  }

  /** Something arrived from the other tab. */
  heard(): void { this.silence = 0; this.afterGap = false; this.counted = Date.now(); }

  /**
   * One beat of this tab's timer: true when the link has been silent for `deadAfter` of running time,
   * or when this run and the one before both came after a gap (a throttled background tab) with
   * nothing heard in between (as heartbeat.ts).
   */
  beat(interval: number, deadAfter: number): boolean {
    const now = Date.now();
    const gap = Math.max(0, now - this.counted);
    this.silence += Math.min(gap, interval);
    this.counted = now;
    if (gap >= SLEPT_MS) {
      if (this.afterGap) return true;
      this.afterGap = true;
      return false;
    }
    this.afterGap = false;
    return this.silence > deadAfter;
  }

  silentMs(): number { return this.silence; }

  get open(): boolean { return this.isOpen; }
  get onmessage(): ((msg: unknown) => void) | null { return this.handler; }
  set onmessage(fn: ((msg: unknown) => void) | null) {
    this.handler = fn;
    while (this.handler && this.queue.length > 0) this.handler(this.queue.shift());
  }

  send(msg: unknown): void {
    if (!this.isOpen) return;
    // Copy through JSON like the other transports, so no transport accepts what another refuses.
    const text = JSON.stringify(msg);
    if (text === undefined) return;
    this.post({ k: 'msg', from: this.me, to: this.other, d: JSON.parse(text) as unknown });
  }

  close(): void { this.endQuietly()?.(); }

  /** Say bye and close, but leave telling the owner to the returned function (null: closed already). */
  endQuietly(): (() => void) | null {
    if (!this.isOpen) return null;
    this.post({ k: 'bye', from: this.me, to: this.other });
    this.isOpen = false;
    this.queue = [];
    return () => { this.onShut(); this.onclose?.(); };
  }

  receive(d: unknown): void {
    if (!this.isOpen) return;
    if (this.handler) this.handler(d); else this.queue.push(d);
  }

  shut(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.queue = [];
    this.onShut();
    this.onclose?.();
  }
}

function onPageHide(fn: () => void): () => void {
  const g = globalThis as { addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void };
  if (typeof g.addEventListener !== 'function') return () => undefined;
  g.addEventListener('pagehide', fn);
  return () => g.removeEventListener?.('pagehide', fn);
}

class LocalTransport implements Transport {
  private readonly joinTimeout: number;
  private readonly probe: number;
  private readonly beat: number;
  private readonly deadAfter: number;
  private readonly chunkBytes: number;
  private readonly locks: HostLocks | null;

  constructor(opts: LocalTransportOptions) {
    this.joinTimeout = opts.joinTimeoutMs ?? 3000;
    this.probe = opts.probeMs ?? 150;
    this.beat = opts.heartbeatMs ?? 1000;
    this.deadAfter = opts.deadAfterMs ?? 20_000;
    this.chunkBytes = opts.chunkBytes ?? 15 * 1024;
    this.locks = opts.locks === undefined ? browserLocks() : opts.locks;
  }

  private wrap(c: Conn, maxMessage?: number): Conn {
    return this.chunkBytes > 0 ? chunked(c, this.chunkBytes, maxMessage) : c;
  }

  async host(code: string, onConnection: (conn: Conn) => void): Promise<HostHandle> {
    // One hosting tab per code: the lock first (a tab that holds it may be busy, not gone), then
    // the question to the channel (a tab of a build without the lock, or a browser without Web Locks).
    let release: (() => void) | null = null;
    if (this.locks) {
      const got = await takeLock(this.locks, HOST_LOCK_PREFIX + code);
      if (got === 'held') throw new JoinError('code-taken', `The room code ${code} is already open in this browser.`);
      if (got !== 'unusable') release = got;
    }
    try {
      return await this.hostWithLock(code, onConnection, () => { const r = release; release = null; r?.(); });
    } catch (e) {
      release?.();
      throw e;
    }
  }

  /** Host `code` (the lock, if any, is held; `unlock` releases it, once, when hosting ends). */
  private hostWithLock(code: string, onConnection: (conn: Conn) => void, unlock: () => void): Promise<HostHandle> {
    return new Promise<HostHandle>((resolve, reject) => {
      const ch = new BroadcastChannel(LOCAL_CHANNEL_PREFIX + code);
      const me = randomTabId();
      const conns = new Map<string, TabConn>();
      const post = (w: Wire): void => { try { ch.postMessage(w); } catch { /* channel closed */ } };
      let state: 'probing' | 'hosting' | 'closed' = 'probing';
      let beatTimer: ReturnType<typeof setInterval> | null = null;
      let offHide = (): void => undefined;

      const close = (): void => {
        if (state === 'closed') return;
        state = 'closed';
        if (beatTimer !== null) clearInterval(beatTimer);
        offHide();
        // All links end before the host session hears of any: otherwise it would tell the players still
        // linked that the others left, and each of them would think it is the next host.
        const tell = [...conns.values()].map(c => c.endQuietly());
        for (const fn of tell) fn?.();
        ch.close();
        unlock(); // the code is free for the next host (a guest taking over, this tab after a reload)
      };

      ch.onmessage = (ev: MessageEvent): void => {
        const w = wire(ev.data);
        if (!w || state === 'closed') return;
        if (state === 'probing') {
          if (w.k === 'here' && w.to === me) {
            close();
            reject(new JoinError('code-taken', `The room code ${code} is already open in this browser.`));
          }
          return;
        }
        switch (w.k) {
          case 'who': post({ k: 'here', to: w.from }); break;
          case 'join': {
            if (conns.has(w.from)) { post({ k: 'accept', to: w.from, from: me }); break; }
            const c = new TabConn(post, me, w.from, () => conns.delete(w.from));
            conns.set(w.from, c);
            post({ k: 'accept', to: w.from, from: me });
            onConnection(this.wrap(c, MAX_TO_HOST_BYTES));
            break;
          }
          case 'msg': if (w.to === me) { const c = conns.get(w.from); if (c) { c.heard(); c.receive(w.d); } } break;
          case 'ping': if (w.to === me) { const c = conns.get(w.from); if (c) c.heard(); } break;
          case 'bye': if (w.to === me) conns.get(w.from)?.shut(); break;
          default: break;
        }
      };

      post({ k: 'who', from: me });
      setTimeout(() => {
        if (state !== 'probing') return;
        state = 'hosting';
        beatTimer = setInterval(() => {
          post({ k: 'ping', from: me, to: null });
          for (const c of [...conns.values()]) if (c.beat(this.beat, this.deadAfter)) c.shut();
        }, this.beat);
        offHide = onPageHide(close);
        // The code stays this tab's for as long as it hosts: the Web Locks lock is held until close
        // (a busy or hidden tab keeps it), and nothing else can take it meanwhile. Without Web Locks
        // the channel cannot tell either; the tab is taken to hold it.
        resolve({ close, confirm: () => Promise.resolve(state === 'closed' ? 'taken' : 'held') });
      }, this.probe);
    });
  }

  join(code: string): Promise<Conn> {
    return new Promise<Conn>((resolve, reject) => {
      const ch = new BroadcastChannel(LOCAL_CHANNEL_PREFIX + code);
      const me = randomTabId();
      const post = (w: Wire): void => { try { ch.postMessage(w); } catch { /* channel closed */ } };
      let conn: TabConn | null = null;
      let beatTimer: ReturnType<typeof setInterval> | null = null;
      let offHide = (): void => undefined;
      const cleanup = (): void => {
        if (beatTimer !== null) clearInterval(beatTimer);
        offHide();
        ch.close();
      };
      const timer = setTimeout(() => {
        if (conn) return;
        cleanup();
        reject(new JoinError('no-room', `No game with the code ${code} is open in this browser.`));
      }, this.joinTimeout);

      ch.onmessage = (ev: MessageEvent): void => {
        const w = wire(ev.data);
        if (!w) return;
        if (!conn) {
          if (w.k !== 'accept' || w.to !== me) return;
          clearTimeout(timer);
          const c = new TabConn(post, me, w.from, cleanup);
          conn = c;
          beatTimer = setInterval(() => {
            post({ k: 'ping', from: me, to: c.other });
            if (c.beat(this.beat, this.deadAfter)) c.shut();
          }, this.beat);
          offHide = onPageHide(() => c.close());
          resolve(this.wrap(c));
          return;
        }
        if (w.k === 'ping' && w.from === conn.other) conn.heard();
        else if (w.k === 'msg' && w.to === me && w.from === conn.other) { conn.heard(); conn.receive(w.d); }
        else if (w.k === 'bye' && w.to === me && w.from === conn.other) conn.shut();
      };
      post({ k: 'join', from: me });
    });
  }
}

/** Tabs of one browser, over BroadcastChannel. */
export function localTransport(opts: LocalTransportOptions = {}): Transport {
  return new LocalTransport(opts);
}
