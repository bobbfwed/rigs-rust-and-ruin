// Liveness for links that do not notice a vanished peer by themselves. A WebRTC data channel
// whose other browser was killed (crash, closed laptop, lost wifi) can stay "open" for minutes:
// measured with PeerJS and Chromium, no close event arrived within 150 seconds. So each end sends
// a tiny beat while idle, and a link that has heard nothing for `deadAfterMs` is closed.
// Both ends must be wrapped. Beats are never handed to the session.
//
// Silence is counted only in time this page was actually running. A phone that locks stops the
// page's scripts; on waking, the real gap since anything arrived can be minutes, but the other side
// was not silent, this page was asleep. So each timer run adds at most one beat interval of silence,
// however long the real gap was, and a gap of SLEPT_MS or more between two runs means this page
// slept: it sends a beat at once so the other side hears it is back. (This does not wait for the
// page's `visibilitychange`, whose order against a queued close is not dependable.)

import type { Conn } from './conn';
import type { Scheduler } from '../session/scheduler';
import { realScheduler } from '../session/scheduler';

/** The `t` of a beat. Reserved: no session message may use it. */
export const BEAT = '~beat';

/** A gap this long between two of the page's own timer runs means the page slept (its scripts were stopped). */
export const SLEPT_MS = 5000;

export interface HeartbeatOptions {
  intervalMs?: number;  // default 2000
  deadAfterMs?: number; // default 10000
  scheduler?: Scheduler;
}

class HeartbeatConn implements Conn {
  onclose: (() => void) | null = null;
  private handler: ((msg: unknown) => void) | null = null;
  private queue: unknown[] = [];
  /** Running time since anything arrived (see the note at the top). */
  private silence = 0;
  /** When the silence was last brought up to date. */
  private counted: number;
  /** The last timer run came after a gap (this page slept or is throttled), and nothing arrived since. */
  private afterGap = false;
  private lastSent: number;
  private timer: unknown = null;
  private readonly interval: number;
  private readonly deadAfter: number;
  private readonly sched: Scheduler;

  constructor(private readonly raw: Conn, opts: HeartbeatOptions) {
    this.interval = opts.intervalMs ?? 2000;
    this.deadAfter = opts.deadAfterMs ?? 10_000;
    this.sched = opts.scheduler ?? realScheduler;
    this.counted = this.sched.now();
    this.lastSent = this.counted;
    raw.onmessage = (m): void => this.receive(m);
    raw.onclose = (): void => { this.stop(); this.onclose?.(); };
    if (raw.open) this.arm();
  }

  get open(): boolean { return this.raw.open; }
  get onmessage(): ((msg: unknown) => void) | null { return this.handler; }
  set onmessage(fn: ((msg: unknown) => void) | null) {
    this.handler = fn;
    while (this.handler && this.queue.length > 0) this.handler(this.queue.shift());
  }

  send(msg: unknown): void {
    if (!this.raw.open) return;
    this.lastSent = this.sched.now();
    this.raw.send(msg);
  }

  close(): void {
    this.stop();
    this.raw.close();
  }

  /** Running time since anything arrived on this link. */
  silentMs(): number {
    return this.silence + Math.min(Math.max(0, this.sched.now() - this.counted), this.interval);
  }

  private receive(m: unknown): void {
    this.silence = 0;
    this.afterGap = false;
    this.counted = this.sched.now();
    if (typeof m === 'object' && m !== null && (m as { t?: unknown }).t === BEAT) return;
    if (this.handler) this.handler(m); else this.queue.push(m);
  }

  private arm(): void {
    this.timer = this.sched.setTimeout(() => this.check(), this.interval);
  }

  private check(): void {
    this.timer = null;
    if (!this.raw.open) return;
    const now = this.sched.now();
    const gap = Math.max(0, now - this.counted);
    const slept = gap >= SLEPT_MS;
    this.silence += Math.min(gap, this.interval);
    this.counted = now;
    if (slept) {
      // Only the first run after a gap is spared (it sends a beat below). A page whose timers keep
      // running this far apart (a background tab the browser throttles) must still notice a link
      // that is gone: a second such run with nothing heard since closes it.
      if (this.afterGap) { this.raw.close(); return; }
      this.afterGap = true;
    } else {
      this.afterGap = false;
      if (this.silence >= this.deadAfter) { this.raw.close(); return; } // raw.onclose reports it
    }
    if (slept || now - this.lastSent >= this.interval) { this.lastSent = now; this.raw.send({ t: BEAT }); }
    this.arm();
  }

  private stop(): void {
    if (this.timer !== null) { this.sched.clearTimeout(this.timer); this.timer = null; }
  }
}

/** Wrap a raw link so a silent peer is noticed: the link closes after `deadAfterMs` of silence. */
export function heartbeat(raw: Conn, opts: HeartbeatOptions = {}): Conn {
  return new HeartbeatConn(raw, opts);
}
