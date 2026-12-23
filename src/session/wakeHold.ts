// When a host may advance the game, and how it finds out. A host may move the game on only while it
// can show it is still the room's host: a seated player's link is alive, or it has fresh proof that
// it still holds the room code (a lease). A real phone showed why: its page in the background kept
// running slowly, its registration with the matchmaking service had been dropped, nothing said so,
// a player took over, and the old host went on alone (two games).
//
// Two parts, both pure and on an injected clock:
//  - HostClock: the host session's clock and timers. The clock stops (timers held, deadlines keep
//    their time) only on evidence of trouble: a check answered 'unreachable', the page hidden while
//    isolated, or the wake hold after a sleep; after a stop of 5 s or more each deadline due sooner gets
//    AFTER_HOLD_MIN_MS, once per deadline. A lease that merely ran out only makes a due timer wait for
//    a check (a few seconds).
//  - HostGuard: when to ask the service (`confirm`), what counts as proof, and how long a lease lasts.
//    Checks are driven by events, never by a steady beat: a seated player's link closing (C1), the
//    page shown again after a while (C2), a network risk (C3), a slow search for a later take-over
//    while someone is away (C4), and, while isolated, only when a host timer or the host's player
//    needs the lease.

import type { Scheduler } from './scheduler';

/** A timer this much later than due means the page's scripts were stopped (it slept). */
export const SLEPT_LATE_MS = 10_000;
/** After any stop of the host clock, every pending deadline has at least this long left. */
export const AFTER_HOLD_MIN_MS = 15_000;
/** The floor applies only after a stop that lasted this long or more. */
export const FLOOR_MIN_STOP_MS = 5_000;
/** At most one check of the room code is started by risk signals in this long. */
export const RISK_CHECK_MIN_MS = 30_000;
/** Timers held after a sleep run after this long at most when the host is not isolated. */
export const WAKE_HOLD_MAX_MS = 5_000;
/** A first proof gives a lease this long; proofs in a row without a risk double it up to HOST_LEASE_MAX_MS. */
export const HOST_LEASE_MS = 30_000;
export const HOST_LEASE_MAX_MS = 60_000;
/** A host that becomes isolated after its page was visible for HOST_GRACE_VISIBLE_MS gets a lease this long. */
export const HOST_GRACE_MS = 10_000;
export const HOST_GRACE_VISIBLE_MS = 15_000;
/** C1: a check this long after a seated player's link closed (kept away from that player's own rejoin). */
export const LINK_CLOSED_CHECK_MS = 5_000;
/** C2: a page hidden at least this long checks when shown again. */
export const HIDDEN_CHECK_MS = 5_000;
/** C4: checks while someone is away and the host is not isolated: these delays, the last repeating. */
export const AWAY_CHECKS_MS: readonly number[] = [30_000, 60_000, 120_000];
/** After 'unreachable', while isolated and visible: ask again after these delays, the last repeating. */
export const UNREACHABLE_RETRY_MS: readonly number[] = [10_000, 20_000, 30_000];
/** While playing, a lease with this little left is renewed early. */
export const RENEW_BEFORE_MS = 10_000;
/** "While playing": a host timer ran or the host's player moved within this long. */
export const RECENT_ACTIVITY_MS = 30_000;

/** What the matchmaking service answered (net/conn.ts HostConfirm). */
export type ConfirmAnswer = 'held' | 'taken' | 'unreachable';

interface Timer { h: unknown; due: number; fn: () => void }

/**
 * The host session's clock and timers.
 *
 * Two kinds of waiting:
 *  - The clock stops (timers held, the clock stands still, every deadline keeps its time) only on
 *    real evidence of trouble: a check answered 'unreachable' (until the next proof), the page hidden
 *    while isolated, or the wake hold after a sleep (started once per timer, by a timer that fires
 *    SLEPT_LATE_MS late). The floor: when a stop of FLOOR_MIN_STOP_MS or more ends, a deadline that
 *    would come due within AFTER_HOLD_MIN_MS is moved to that, at most once per deadline (markDeadline:
 *    the limits that end a player's chance to act and the seat holds; never other timers). The time a
 *    page was frozen is not known, so it is not given back as such; the floor keeps a turn from timing
 *    out the moment the host is back, and raising each deadline only once keeps a hidden, throttled
 *    page (or a host hiding and showing its page) from putting a limit off for ever.
 *  - A lease that merely ran out, with the page visible: a timer that comes due waits for a check
 *    (onNeedLease) and fires when 'held' arrives, a few seconds late at most; the clock keeps running.
 */
export class HostClock implements Scheduler {
  private wakeHolding = false;
  private bound: unknown = null;
  private leaseRule = false;
  private isolated = false;
  private stopFlag = false;
  private leaseUntil = -Infinity;
  /** Total time the clock stood still so far, and when the current stop began (base clock), or null. */
  private stoppedTotal = 0;
  private stoppedSince: number | null = null;
  private queue: Timer[] = [];
  private readonly live = new Set<Timer>();
  /** Timers that are deadlines (a limit that ends a player's chance to act, a seat's hold): the floor may raise them. */
  private readonly deadlines = new WeakSet<Timer>();
  /** Deadlines the floor has raised once (never again), and timers whose lateness has started a wake hold once. */
  private readonly floored = new WeakSet<Timer>();
  private readonly woke = new WeakSet<Timer>();
  /** How late the timer that started the current wake hold was (part of that stop's length). */
  private wakeLate = 0;
  /** A timer came due while the host is isolated without a lease (the guard should check). */
  onNeedLease: (() => void) | null = null;
  /** A timer ran (the host is playing). */
  onActivity: (() => void) | null = null;
  /**
   * The clock stopped (true) or runs again (false). `raised`: the deadlines the floor raised just now
   * (their new time is `floorUntil` on this clock); empty when none was.
   */
  onStop: ((stopped: boolean, floorUntil: number | null, raised: ReadonlySet<unknown>) => void) | null = null;
  /** Held timers were let go (a lease arrived, or the clock runs again). */
  onRelease: (() => void) | null = null;

  constructor(private readonly base: Scheduler) {}

  now(): number {
    const b = this.base.now();
    return b - this.stoppedTotal - (this.stoppedSince !== null ? b - this.stoppedSince : 0);
  }

  setTimeout(fn: () => void, ms: number): unknown {
    const t: Timer = { h: null, due: this.now() + Math.max(0, ms), fn };
    this.live.add(t);
    this.arm(t, Math.max(0, ms));
    return t;
  }

  clearTimeout(handle: unknown): void {
    const t = handle as Timer | null;
    if (!t || typeof t !== 'object') return;
    if (t.h !== null) this.base.clearTimeout(t.h);
    t.h = null;
    this.live.delete(t);
    if (this.queue.length > 0) this.queue = this.queue.filter(q => q !== t);
  }

  /**
   * This timer is a deadline that ends a player's chance to act or a seat's hold (the planning
   * and battle limits, a lobby seat hold, the away grace). Only such timers are raised by the
   * floor after a stop, and each at most once. Other timers (a close delay) are never moved by it.
   */
  markDeadline(handle: unknown): void { if (handle && typeof handle === 'object') this.deadlines.add(handle as Timer); }

  /** True while timers wait (the clock stopped, or a check is needed first). */
  get held(): boolean { return this.stoppedSince !== null || this.waitingForCheck; }

  /** True while the clock stands still (evidence of trouble, or the wake hold). */
  get stopped(): boolean { return this.stoppedSince !== null; }

  /** True while the host is isolated without a lease (its game may not move on without a check). */
  get leaseMissing(): boolean {
    return this.leaseRule && this.isolated && this.base.now() >= this.leaseUntil;
  }

  private get waitingForCheck(): boolean { return this.leaseMissing; }

  enableLease(): void { this.leaseRule = true; this.refresh(); }
  setIsolated(on: boolean): void { this.isolated = on; this.refresh(); }

  /** The lease runs until `until` on the base clock (-Infinity: none). */
  setLease(until: number): void { this.leaseUntil = until; this.refresh(); }

  /** Evidence of trouble from the guard ('unreachable', or hidden): the clock stops while isolated. */
  setStopped(on: boolean): void { this.stopFlag = on; this.refresh(); }

  /** The service accepted the host again after a sleep: the wake hold ends. */
  release(): void {
    if (this.bound !== null) { this.base.clearTimeout(this.bound); this.bound = null; }
    this.wakeHolding = false;
    this.refresh();
  }

  dispose(): void {
    if (this.bound !== null) { this.base.clearTimeout(this.bound); this.bound = null; }
    for (const t of this.live) if (t.h !== null) this.base.clearTimeout(t.h);
    this.live.clear();
    this.queue = [];
    this.wakeHolding = false;
    this.onNeedLease = null;
    this.onActivity = null;
    this.onStop = null;
    this.onRelease = null;
  }

  private arm(t: Timer, delay: number): void {
    const expected = this.base.now() + delay;
    t.h = this.base.setTimeout(() => {
      t.h = null;
      // Late enough to mean the page slept: a wake hold, once per timer (a page that is only hidden
      // and throttled fires the same deadline late again after the hold: that one simply fires).
      const late = this.base.now() - expected;
      if (!this.wakeHolding && late >= SLEPT_LATE_MS && !this.woke.has(t)) {
        this.woke.add(t);
        this.wakeLate = late;
        this.startWakeHold();
      }
      this.refresh();
      if (this.stoppedSince !== null || this.waitingForCheck) {
        this.queue.push(t);
        if (this.leaseMissing) this.onNeedLease?.();
        return;
      }
      const left = t.due - this.now();
      if (left > 0) { this.arm(t, left); return; } // its deadline moved (a stop, or the floor)
      this.live.delete(t);
      this.onActivity?.();
      t.fn();
    }, delay);
  }

  private startWakeHold(): void {
    this.wakeHolding = true;
    this.bound = this.base.setTimeout(() => { this.bound = null; this.release(); }, WAKE_HOLD_MAX_MS);
  }

  /** Stop or restart the clock, and let held timers go, to match the state. */
  private refresh(): void {
    const stop = this.wakeHolding || (this.leaseRule && this.isolated && this.stopFlag);
    if (stop && this.stoppedSince === null) {
      this.stoppedSince = this.base.now();
      this.onStop?.(true, null, new Set());
      return;
    }
    let floorUntil: number | null = null;
    if (!stop && this.stoppedSince !== null) {
      const length = this.base.now() - this.stoppedSince + this.wakeLate; // (a wake hold counts the time slept)
      this.stoppedTotal += this.base.now() - this.stoppedSince;
      this.stoppedSince = null;
      this.wakeLate = 0;
      // The floor, after a stop of FLOOR_MIN_STOP_MS or more: no deadline comes due sooner than
      // AFTER_HOLD_MIN_MS from now; each deadline is raised at most once, however many stops follow.
      const raised = new Set<unknown>();
      if (length >= FLOOR_MIN_STOP_MS) {
        floorUntil = this.now() + AFTER_HOLD_MIN_MS;
        for (const t of this.live) {
          if (t.due >= floorUntil || !this.deadlines.has(t) || this.floored.has(t)) continue;
          t.due = floorUntil;
          this.floored.add(t);
          raised.add(t);
        }
      }
      this.onStop?.(false, floorUntil, raised);
    }
    if (stop || this.waitingForCheck || this.queue.length === 0) return;
    const queue = this.queue;
    this.queue = [];
    // Timers already due run now, in order; the others come due when their time comes.
    for (const t of queue) {
      if (this.stoppedSince !== null || this.waitingForCheck) { this.queue.push(t); continue; } // (held again)
      const left = t.due - this.now();
      if (left > 0) { this.arm(t, left); continue; }
      this.live.delete(t);
      this.onActivity?.();
      t.fn();
    }
    this.onRelease?.();
  }
}

/** The host's presence picture, from the host session. */
export interface Presence {
  /** No seated player's link is alive, and a person other than the host has a seat. */
  isolated: boolean;
  /** A person other than the host has a seat. */
  others: boolean;
  /** A person's seat has nobody connected. */
  someoneAway: boolean;
}

/**
 * When the host asks the matchmaking service whether it still holds the room code, what counts as
 * proof, and how long a lease lasts (see the constants). Never more than one check at a time, never
 * while the page is hidden.
 */
export class HostGuard {
  private presence: Presence = { isolated: false, others: false, someoneAway: false };
  private visible = true;
  private visibleSince: number;
  private hiddenSince: number | null = null;
  private leaseUntil = -Infinity;
  private proofsInRow = 0;
  private asking = false;
  private lastCheck = -Infinity;
  private lastActivity = -Infinity;
  private awayStep = 0;
  private unreachableStep = 0;
  private refusedUntilLease = false;
  private readonly timers = new Map<string, unknown>();
  private lastRiskCheck = -Infinity;
  private unreachableEvidence = false;
  private stopSaid = false;
  private disposed = false;
  /** The page was hidden HIDDEN_CHECK_MS or more and has not checked since it was shown: the next check is a "shown again" check. */
  private shownAgainPending = false;
  /** The check now running was started after the page was shown again. */
  private askShownAgain = false;
  /**
   * The first 'unreachable' answer of a "shown again" check: a phone's network may still be waking,
   * so the banner waits for a second 'unreachable' (or the browser saying it is offline). Timers and
   * moves are held as for any 'unreachable'; only `waiting` (the banner) ignores it.
   */
  private quietUnreachable = false;
  /** The last answer (null: none since the host stopped being isolated). */
  last: ConfirmAnswer | null = null;
  /** Checks made so far (tests count them). */
  checks = 0;

  constructor(
    private readonly sched: Scheduler,
    private readonly confirm: () => Promise<ConfirmAnswer>,
    private readonly on: {
      /** The lease runs until this time on the sched clock (-Infinity: none). */
      lease(until: number): void;
      /** Evidence of trouble ('unreachable' until the next proof, or the page hidden): the clock stops while isolated. */
      stop(stopped: boolean): void;
      taken(): void;
      /** Moves of the host's player waiting for the lease are refused (no check can tell now). */
      refuse(): void;
      changed(): void;
    },
    /** True when the browser itself says it has no network (navigator.onLine === false). */
    private readonly offline: () => boolean = () => false,
  ) {
    this.visibleSince = sched.now();
  }

  /**
   * True while the game waits for the connection (the banner says so): isolated, no lease, and the
   * service did not answer (or a move was refused). Not on the first 'unreachable' of a check made
   * after the page was shown again, unless the browser says it is offline.
   */
  get waiting(): boolean {
    if (this.quietUnreachable && !this.offline()) return false;
    return this.presence.isolated && !this.hasLease() && (this.last === 'unreachable' || this.refusedUntilLease);
  }

  hasLease(): boolean { return this.sched.now() < this.leaseUntil; }

  update(p: Presence): void {
    if (this.disposed) return;
    const wasIsolated = this.presence.isolated;
    this.presence = p;
    if (p.isolated && !wasIsolated) {
      // The grace: a host whose page has been visible for a while is taken to hold the code for a
      // moment; the check after the link closed (C1) answers within it.
      const now = this.sched.now();
      if (this.visible && now - this.visibleSince >= HOST_GRACE_VISIBLE_MS && this.leaseUntil < now + HOST_GRACE_MS) {
        this.setLease(now + HOST_GRACE_MS);
      }
    }
    if (!p.isolated && wasIsolated) {
      this.clear('unreachable');
      this.unreachableStep = 0;
      this.refusedUntilLease = false;
      this.quietUnreachable = false;
      if (this.last !== null) this.last = null;
    }
    this.planAway();
    this.on.changed();
  }

  visibility(visible: boolean): void {
    if (this.disposed || visible === this.visible) return;
    const now = this.sched.now();
    this.visible = visible;
    if (!visible) {
      this.hiddenSince = now;
      this.quietUnreachable = false;
      // A hidden host holds no lease, its clock stops while isolated, and its waiting moves are refused.
      this.proofsInRow = 0;
      if (this.leaseUntil > -Infinity) this.setLease(-Infinity);
      this.on.refuse();
      this.updateStop();
      this.on.changed();
      return;
    }
    const hiddenFor = this.hiddenSince === null ? 0 : now - this.hiddenSince;
    this.hiddenSince = null;
    this.visibleSince = now;
    // The next check (whatever starts it) is the first after a while hidden: its first 'unreachable'
    // does not show the banner yet (a phone's network wakes slowly; a real phone's first check after
    // 90 s in the background got no answer, the next try got one 2.5 s later).
    if (hiddenFor >= HIDDEN_CHECK_MS) this.shownAgainPending = true;
    this.updateStop();
    if (hiddenFor >= HIDDEN_CHECK_MS && this.presence.others) this.ask(); // C2
    else if (this.presence.isolated && !this.hasLease()) this.ask();
  }

  /** C1: a seated person's link closed. */
  seatLinkClosed(): void {
    if (this.disposed) return;
    this.later('linkClosed', LINK_CLOSED_CHECK_MS, () => this.ask());
  }

  /** A new player connection arrived through the service: proof. It also makes a pending C1 check needless. */
  incoming(): void {
    if (this.disposed) return;
    this.clear('linkClosed');
    this.proof();
  }

  /** This page has just registered the room code (it hosts a new room, or took over): proof. */
  registered(): void {
    if (!this.disposed) this.proof();
  }

  /** The service accepted the host again after a drop (the reconnects got "open"): proof. */
  regained(): void {
    if (!this.disposed) this.proof();
  }

  /** C3: a network risk (the browser went online again, the network changed, the service connection dropped). */
  risk(): void {
    if (this.disposed) return;
    this.proofsInRow = 0;
    if (this.leaseUntil > -Infinity) this.setLease(-Infinity);
    // At most one check from risk signals per RISK_CHECK_MIN_MS; none while an 'unreachable' retry is planned.
    const now = this.sched.now();
    if (this.visible && !this.asking && !this.timers.has('unreachable') && now - this.lastRiskCheck >= RISK_CHECK_MIN_MS) {
      this.lastRiskCheck = now;
      this.ask();
    }
    this.on.changed();
  }

  /** A host timer ran or the host's player moved. */
  activity(): void {
    this.lastActivity = this.sched.now();
  }

  /**
   * A host timer, or a move of the host's player, needs the lease. A move waits for the answer;
   * when no check can tell now (the page is hidden), waiting moves are refused at once.
   */
  needLease(forMove: boolean): void {
    if (this.disposed) return;
    if (!this.visible) { if (forMove) { this.refusedUntilLease = true; this.on.refuse(); this.on.changed(); } return; }
    if (this.asking) return;
    // Timers coming due after an 'unreachable' wait for the next planned try; a move asks now.
    if (!forMove && this.timers.has('unreachable')) return;
    this.ask();
  }

  dispose(): void {
    this.disposed = true;
    for (const h of this.timers.values()) this.sched.clearTimeout(h);
    this.timers.clear();
  }

  // ── Inside ────────────────────────────────────────────────────────────────

  private ask(): void {
    if (this.disposed || this.asking || !this.visible) return;
    this.asking = true;
    this.clear('linkClosed');
    this.clear('unreachable');
    this.checks++;
    this.askShownAgain = this.shownAgainPending;
    this.shownAgainPending = false;
    let answer: Promise<ConfirmAnswer>;
    try { answer = this.confirm(); } catch { answer = Promise.resolve('unreachable'); }
    void answer.catch((): ConfirmAnswer => 'unreachable').then(a => this.answered(a));
  }

  private answered(a: ConfirmAnswer): void {
    this.asking = false;
    if (this.disposed) return;
    this.lastCheck = this.sched.now();
    const shownAgain = this.askShownAgain;
    this.askShownAgain = false;
    // Only the first 'unreachable' of a check made after the page was shown again is kept quiet;
    // any later answer ends that.
    this.quietUnreachable = a === 'unreachable' && shownAgain && this.visible && !this.offline();
    if (a === 'taken') { this.last = a; this.on.changed(); this.on.taken(); return; }
    if (a === 'held') {
      this.last = a;
      this.unreachableStep = 0;
      this.unreachableEvidence = false;
      this.proof();
    } else {
      this.last = this.presence.isolated ? a : null;
      this.proofsInRow = 0;
      if (this.leaseUntil > -Infinity) this.setLease(-Infinity);
      if (this.presence.isolated) this.refusedUntilLease = true;
      this.unreachableEvidence = true; // evidence of trouble: the clock stops while isolated, until the next proof
      this.updateStop();
      this.on.refuse();
      if (this.presence.isolated && this.visible) {
        const ms = UNREACHABLE_RETRY_MS[Math.min(this.unreachableStep, UNREACHABLE_RETRY_MS.length - 1)]!;
        this.unreachableStep++;
        this.later('unreachable', ms, () => this.ask());
      }
    }
    this.planAway();
    this.on.changed();
  }

  /** Proof that this page holds the code: a lease of 30 s, doubling with each proof in a row up to 60 s. */
  private proof(): void {
    if (!this.visible) return; // a hidden host holds no lease (a player's link coming back ends the isolation anyway)
    this.proofsInRow++;
    const len = Math.min(HOST_LEASE_MAX_MS, HOST_LEASE_MS * 2 ** (this.proofsInRow - 1));
    this.refusedUntilLease = false;
    this.quietUnreachable = false;
    this.unreachableEvidence = false;
    this.updateStop();
    this.setLease(this.sched.now() + len);
    this.on.changed();
  }

  /** The clock stops (while isolated: HostClock) on evidence of trouble: 'unreachable' until the next proof, or hidden. */
  private updateStop(): void {
    const stop = this.unreachableEvidence || !this.visible;
    if (stop === this.stopSaid) return;
    this.stopSaid = stop;
    this.on.stop(stop);
  }

  private setLease(until: number): void {
    this.leaseUntil = until;
    this.on.lease(until);
    this.clear('renew');
    this.clear('expiry');
    const left = until - this.sched.now();
    if (!Number.isFinite(left) || left <= 0) return;
    // While playing, renew before it runs out, so it never lapses under a player's hand.
    this.later('renew', Math.max(0, left - RENEW_BEFORE_MS), () => {
      if (this.presence.isolated && this.sched.now() - this.lastActivity <= RECENT_ACTIVITY_MS) this.ask();
    });
    this.later('expiry', left, () => this.on.changed());
  }

  /** C4: while someone is away and the host is not isolated, look for a later take-over now and then. */
  private planAway(): void {
    const wanted = this.presence.someoneAway && !this.presence.isolated;
    if (!wanted) { this.clear('away'); this.awayStep = 0; return; }
    if (this.timers.has('away')) return;
    const ms = AWAY_CHECKS_MS[Math.min(this.awayStep, AWAY_CHECKS_MS.length - 1)]!;
    const from = this.asking || !Number.isFinite(this.lastCheck) ? this.sched.now() : this.lastCheck;
    const wait = Math.max(0, from + ms - this.sched.now());
    this.later('away', wait, () => {
      this.awayStep++;
      this.ask();
      this.planAway();
    });
  }

  private later(key: string, ms: number, fn: () => void): void {
    this.clear(key);
    this.timers.set(key, this.sched.setTimeout(() => { this.timers.delete(key); if (!this.disposed) fn(); }, ms));
  }

  private clear(key: string): void {
    const h = this.timers.get(key);
    if (h !== undefined) { this.sched.clearTimeout(h); this.timers.delete(key); }
  }
}
