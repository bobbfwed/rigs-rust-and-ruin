// The online room: hosting, joining, reconnecting and host hand-over, on top of the session
// layer and any Transport. It only decides who hosts and who connects to whom.
//
// When a client loses its host it first tries the same code once (perhaps only its own link
// dropped). If nobody answers, every client applies the same rule to its copy of the room: the
// first connected human seat that is not the old host takes over and registers the same code
// again; the others wait a little and then rejoin it. If the successor never appears, the
// waiting clients pass over it, one seat at a time, so the next in line takes over. The
// transport lets only one browser register a code, so two hosts can never both be reachable:
// a would-be host that finds the code taken checks whether someone is hosting it and joins. (The
// internet transport has the broker for that; the same-browser one a Web Locks lock per code, held
// by the hosting tab even while it is busy. In a browser without Web Locks it only asks the channel,
// and a host tab stalled for several seconds cannot answer: there the room can still split in two.)

import type { Conn, HostHandle, JoinErrorKind, Transport } from '../net/conn';
import { JoinError } from '../net/conn';
import { makeRoomCode, normalizeCode } from '../net/roomCode';
import type { Room } from '../session/room';
import { BattleRunner } from '../session/battleRun';
import type { GameRules } from '../session/rules';
import type { Scheduler } from '../session/scheduler';
import { realScheduler } from '../session/scheduler';
import type { HostOptions } from '../session/hostSession';
import { HostSession } from '../session/hostSession';
import { ClientSession, chooseSuccessor, promoteToHost } from '../session/clientSession';
import { versionMismatchText } from '../session/versionText';
import { roomToken } from '../session/publicRoom';
import { HostGuard } from '../session/wakeHold';

export interface OnlineOptions {
  transport: Transport;
  name: string;
  token: string;
  rules: GameRules;
  scheduler?: Scheduler;
  appVersion?: string;
  retryMs?: number;       // default 2000
  retries?: number;       // default 30
  rejoinDelayMs?: number; // default 1500
  /** How long a joiner waits for the host's welcome after connecting. Default 15000. */
  welcomeTimeoutMs?: number;
  /** uint32 seed source for a new match (tests). */
  randomSeed?: () => number;
  /** Measures the page's working time in the battle and of the bots (tests). */
  workClock?: () => number;
  /** A public room (session/publicRoom.ts). `transport` then has to be the one for public rooms, and serves every way back into the room too. */
  publicRoom?: boolean;
}

export type OnlineStatus =
  | 'online'        // connected (or hosting)
  | 'reconnecting'  // lost the host; trying to get back in
  | 'taking-over'   // this browser is becoming the new host
  | 'lost'          // nobody could host; this browser still holds the last room
  | 'closed';       // the host ended it on purpose (see closedWhy), or this browser left

/** How many times a new host tries fresh codes when it picked the code itself. */
const FRESH_CODE_TRIES = 6;
/**
 * A player who loses a host that last said its page is hidden (a phone that locked or switched
 * apps) keeps trying to reach it this long before anyone takes over: the host is probably coming back.
 */
export const HIDDEN_HOST_WAIT_MS = 60_000;
/**
 * A host whose page said goodbye (it is closing) is probably gone: the others wait only this long,
 * counted from the goodbye. Phones say the same for a page they put to sleep, so not zero.
 */
export const LEAVING_HOST_WAIT_MS = 8_000;
/** After a goodbye, a link that has heard anything this recently still works: the page lives on after all. */
const LEAVING_ALIVE_MS = 5_000;
const LEAVING_LOOK_AGAIN_MS = 2_000;
/** A hidden page waiting to rejoin tries again after this pause, doubling up to HIDDEN_RETRY_MAX_MS. */
export const HIDDEN_RETRY_FIRST_MS = 2_000;
export const HIDDEN_RETRY_MAX_MS = 30_000;

interface Settings {
  transport: Transport;
  name: string;
  token: string;
  rules: GameRules;
  sched: Scheduler;
  appVersion: string | undefined;
  retryMs: number;
  retries: number;
  rejoinDelayMs: number;
  welcomeTimeoutMs: number;
  randomSeed: (() => number) | undefined;
  workClock: (() => number) | undefined;
  publicRoom: boolean;
}

function settingsFrom(o: OnlineOptions): Settings {
  return {
    transport: o.transport,
    name: o.name,
    token: o.token,
    rules: o.rules,
    sched: o.scheduler ?? realScheduler,
    appVersion: o.appVersion,
    retryMs: o.retryMs ?? 2000,
    retries: Math.max(1, o.retries ?? 30),
    rejoinDelayMs: o.rejoinDelayMs ?? 1500,
    welcomeTimeoutMs: o.welcomeTimeoutMs ?? 15_000,
    randomSeed: o.randomSeed,
    workClock: o.workClock,
    publicRoom: o.publicRoom === true,
  };
}

/** From here on the settings are for this room. In a public one the token of the device stays on this page: strangers get one that is good for this room only. */
function forRoom(s: Settings, code: string): Settings { return s.publicRoom ? { ...s, token: roomToken(s.token, code) } : s; }

function clientSession(conn: Conn, s: Settings, local: boolean, mission = false): ClientSession {
  return new ClientSession(conn, {
    mission, local, publicRoom: s.publicRoom,
    name: s.name, token: s.token, rules: s.rules, now: (): number => s.sched.now(), scheduler: s.sched,
    ...(s.appVersion !== undefined ? { appVersion: s.appVersion } : {}),
  });
}

/** Accepts connections as soon as the code is registered, before the session exists. */
class Doorway {
  session: HostSession | null = null;
  private waiting: Conn[] = [];
  readonly onConnection = (conn: Conn): void => {
    if (this.session) this.session.accept(conn);
    else this.waiting.push(conn);
  };
  open(session: HostSession): void {
    this.session = session;
    const queued = this.waiting;
    this.waiting = [];
    for (const c of queued) if (c.open) session.accept(c);
  }
  turnAway(): void {
    for (const c of this.waiting) c.close();
    this.waiting = [];
  }
}

export class OnlineRoom {
  /** The same object for the whole life of the room, across reconnects and hand-overs. */
  readonly client: ClientSession;
  /** Runs the battles in this browser and reports their results. */
  readonly runner: BattleRunner;
  readonly code: string;
  role: 'host' | 'client';
  status: OnlineStatus = 'online';
  /** Why the room closed, when status is 'closed' because of the host (from the session layer). */
  closedWhy: string | null = null;
  /** The host session this browser runs, while role is 'host'. */
  hostSession: HostSession | null;
  /** The last transport failure seen while reconnecting or taking over (for the interface). */
  lastError: JoinErrorKind | null = null;
  /**
   * While status is 'reconnecting': true when this page is joining again by itself because its link
   * stopped answering (nobody else is told; the interface says "Not connected").
   */
  quiet = false;

  private readonly s: Settings;
  private handle: HostHandle | null;
  private conn: Conn | null;
  private left = false;
  private joining = false;
  private epoch = 0;
  private readonly timers = new Set<unknown>();
  private readonly listeners = new Set<() => void>();
  private readonly versionListeners = new Set<(r: { name: string; app: string | null }) => void>();
  private offVersion: (() => void) | null = null;
  private offGuard: (() => void) | null = null;
  /** Ends the current pause of a hidden page's retries (it was shown again). */
  private endHiddenWait: (() => void) | null = null;
  private guard: HostGuard | null = null;
  /** This page is hidden (another app or tab, the screen off): it never starts a take-over then. */
  private hidden = false;
  /** This page said goodbye (pagehide) and has not been shown since. */
  private leaving = false;
  /** Runs from the host's goodbye until its link is given up (watchGoodbye). */
  private goodbyeTimer: unknown = null;
  /** Times this page was hidden or shown (a rejoin try that saw one proves nothing about the host). */
  private visibilityChanges = 0;
  private readonly offClient: () => void;
  private readonly offLost: () => void;
  private readonly offStale: () => void;
  private readonly offResult: () => void;

  private constructor(s: Settings, code: string, client: ClientSession, parts: { host?: HostSession; handle?: HostHandle; conn?: Conn }) {
    this.s = s;
    this.code = code;
    this.client = client;
    this.hostSession = null;
    this.handle = null;
    this.conn = parts.conn ?? null;
    this.role = parts.host ? 'host' : 'client';
    if (parts.host && parts.handle) this.becomeHost(parts.host, parts.handle);
    this.offLost = client.onHostLost(() => this.onHostLost());
    this.offClient = client.subscribe(() => this.onClientChange());
    this.offStale = client.onStale(() => this.onStale());
    // While this browser hosts, its own result is the one every other browser's is compared with.
    this.offResult = client.onResult((battle, state, ticks) => this.hostSession?.battleRan(battle, state, ticks));
    this.runner = new BattleRunner(client, s.rules, { scheduler: s.sched, desk: (): HostSession | null => this.hostSession, ...(s.workClock ? { workClock: s.workClock } : {}) });
  }

  /** Run `session` under `handle`: hear version refusals, and hear if the code is lost while the page slept. */
  private becomeHost(session: HostSession, handle: HostHandle): void {
    this.hostSession = session;
    this.handle = handle;
    this.role = 'host';
    this.offVersion?.();
    this.offVersion = session.onVersionRefused(r => { for (const fn of [...this.versionListeners]) fn(r); });
    handle.onLost = (): void => this.onCodeLost(handle);
    // The guard (wakeHold.ts): when to ask the matchmaking service whether this page still holds the
    // room code, and the lease an isolated host needs to move the match on.
    this.dropLease();
    const guard = new HostGuard(this.s.sched, () => (handle.confirm ? handle.confirm() : Promise.resolve('held')), {
      lease: (until): void => { if (this.hostSession === session) session.setLease(until); },
      stop: (stopped): void => { if (this.hostSession === session) session.setClockStopped(stopped); },
      taken: (): void => this.onCodeLost(handle),
      // (No player's move ever waits at the host: only the match's next step does, and it stays due.)
      refuse: (): void => { /* nothing to refuse */ },
      changed: (): void => this.emit(),
    }, browserOffline);
    this.guard = guard;
    // Registered again after a drop (or after the page slept): proof, and the wake hold ends.
    handle.onRegained = (): void => { if (this.handle === handle) { session.regained(); guard.regained(); } };
    handle.onIncoming = (): void => { if (this.handle === handle) guard.incoming(); };
    handle.onRisk = (): void => { if (this.handle === handle) guard.risk(); };
    const offPresence = session.onPresence(p => { if (this.guard === guard) guard.update(p); });
    const offEvents = session.onLeaseEvents({
      seatLinkClosed: () => guard.seatLinkClosed(),
      needLease: forMove => guard.needLease(forMove),
      activity: () => guard.activity(),
    });
    this.offGuard = (): void => { offPresence(); offEvents(); };
    session.setHidden(this.hidden, this.leaving);
    guard.visibility(!this.hidden);
    session.enableLease(); // (sends the presence picture to the guard)
    // Its own registration of the room code just now is proof (no check at once, which would free
    // the code it has just taken for a moment).
    guard.registered();
  }

  /** Stop the guard of the host session this page ran (it left, or lost the code). */
  private dropLease(): void {
    this.offGuard?.();
    this.offGuard = null;
    this.guard?.dispose();
    this.guard = null;
  }

  /**
   * True while this page hosts, no seated player's link is alive, it has no lease, and the
   * matchmaking service did not answer (or the next step was held back): the match waits until the connection
   * is back (the banner says so).
   */
  get waitingForConnection(): boolean {
    return this.role === 'host' && !!this.guard?.waiting;
  }

  /** Checks of the room code made by this page's current host session (tests count them). */
  get roomCodeChecks(): number {
    return this.guard?.checks ?? 0;
  }

  /**
   * The browser came back online or its network changed (main.ts): a risk signal. A host checks
   * the room code at once (when visible); its lease ends meanwhile.
   */
  networkChanged(): void {
    if (this.role === 'host') this.guard?.risk();
  }
  // ── Creating a room ───────────────────────────────────────────────────────────

  /**
   * Host a room: a new one, or (`copy`) this browser's copy of a room whose host is gone and
   * that nobody took over. Without `code`, a fresh code is picked, and picked again if it is taken.
   * `mission`: one of the campaign, for this page alone (the controller only does that on the in-memory link).
   */
  static async host(opts: OnlineOptions & { code?: string; mission?: string; copy?: { room: Room; seat: number; kept?: boolean } }): Promise<OnlineRoom> {
    let s = settingsFrom(opts);
    const fixed = opts.code !== undefined;
    let code = fixed ? normalizeCode(opts.code!) : makeRoomCode();
    if (code === null) throw new JoinError('other', 'A room code is five letters (no I or O).');
    const door = new Doorway();
    let handle: HostHandle | null = null;
    for (let attempt = 1; !handle; attempt++) {
      try {
        handle = await s.transport.host(code, door.onConnection);
      } catch (e) {
        if (!fixed && e instanceof JoinError && e.kind === 'code-taken' && attempt < FRESH_CODE_TRIES) {
          code = makeRoomCode();
          continue;
        }
        throw e;
      }
    }
    s = forRoom(s, code);
    let session: HostSession;
    try {
      const hostOpts: HostOptions = {
        code, hostName: s.name, hostToken: s.token, rules: s.rules, scheduler: s.sched,
        ...(s.appVersion !== undefined ? { appVersion: s.appVersion } : {}),
        ...(s.randomSeed ? { randomSeed: s.randomSeed } : {}),
        ...(s.workClock ? { workClock: s.workClock } : {}),
        ...(opts.copy ? { room: opts.copy.room, hostSeat: opts.copy.seat, ...(opts.copy.kept ? { kept: true } : {}) } : {}),
        ...(opts.mission !== undefined ? { mission: opts.mission } : {}),
        publicRoom: s.publicRoom,
      };
      session = new HostSession(hostOpts);
    } catch (e) {
      door.turnAway();
      handle.close();
      throw e;
    }
    door.open(session);
    const client = clientSession(session.connectLocal(), s, true, opts.mission !== undefined);
    const room = new OnlineRoom(s, code, client, { host: session, handle });
    await room.untilWelcomed(false);
    return room;
  }

  /** Join a room by code. Rejects with JoinError (transport failures, or the host turning us away). */
  static async join(opts: OnlineOptions & { code: string }): Promise<OnlineRoom> {
    const code = normalizeCode(opts.code);
    if (code === null) throw new JoinError('no-room', 'A room code is five letters (no I or O).');
    const s = forRoom(settingsFrom(opts), code);
    const conn = await s.transport.join(code);
    const client = clientSession(conn, s, false);
    const room = new OnlineRoom(s, code, client, { conn });
    try {
      await room.untilWelcomed(true);
    } catch (e) {
      room.leave();
      throw e;
    }
    return room;
  }

  /** Resolve once the host has welcomed this client; reject if it refuses or never answers. */
  private untilWelcomed(timed: boolean): Promise<void> {
    if (this.client.status === 'joined') return Promise.resolve();
    this.joining = true;
    return new Promise<void>((resolve, reject) => {
      let timer: unknown = null;
      const finish = (err: JoinError | null): void => {
        off();
        offLost();
        if (timer !== null) { this.s.sched.clearTimeout(timer); this.timers.delete(timer); }
        this.joining = false;
        if (err) reject(err); else resolve();
      };
      const off = this.client.subscribe(() => {
        if (this.client.status === 'joined') finish(null);
        else if (this.client.status === 'closed') finish(refusal(this.client.closedWhy, this.client.hostApp, this.s.appVersion ?? 'dev', this.s.publicRoom));
      });
      const offLost = this.client.onHostLost(() => finish(new JoinError('other', 'The host closed the connection before letting us in.')));
      if (timed) timer = this.after(this.s.welcomeTimeoutMs, () => finish(new JoinError('timeout', 'Connected, but the host never let us in.')));
    });
  }

  // ── Public surface ────────────────────────────────────────────────────────────

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  /** While this browser hosts: someone was turned away because their page runs another version. */
  onVersionRefused(fn: (r: { name: string; app: string | null }) => void): () => void {
    this.versionListeners.add(fn);
    return () => { this.versionListeners.delete(fn); };
  }

  /**
   * This page was hidden (true: the phone locked, another app or tab) or shown again. A host tells
   * the players, so that if they lose it they wait longer before anyone takes over. A player's page
   * that is shown again checks that its link still answers.
   */
  setPageHidden(hidden: boolean): void {
    if (this.left) return;
    if (hidden !== this.hidden) this.visibilityChanges++;
    this.hidden = hidden;
    // (A page that closes is hidden after its goodbye: that takes nothing back.)
    if (!hidden) this.leaving = false;
    if (!hidden) this.endHiddenWait?.();
    if (this.role === 'host') {
      this.hostSession?.setHidden(hidden, this.leaving);
      // Shown again: the guard may check the room code (wakeHold.ts HostGuard).
      this.guard?.visibility(!hidden);
    } else if (!hidden && this.status === 'online') this.client.probe();
  }

  /**
   * This page is being closed, or a phone puts it to sleep (the browser says the same for both). A host
   * says goodbye, so the others take over within seconds. `leaving` false: it came back but is still
   * hidden; shown again (setPageHidden) ends it too.
   */
  setPageLeaving(leaving: boolean): void {
    if (this.left || leaving === this.leaving) return;
    this.leaving = leaving;
    if (leaving && !this.hidden) this.setPageHidden(true);
    else this.hostSession?.setHidden(this.hidden, leaving);
  }

  /**
   * On a page told it was replaced by another tab or device ("You joined from another tab or
   * device"): play here instead. This page takes its seat back; the other page is told why.
   */
  async playHere(): Promise<void> {
    const why = this.closedWhy;
    if (this.left || this.role !== 'client' || this.status !== 'closed' || (why !== 'replaced' && why !== 'name-taken')) return;
    const epoch = ++this.epoch;
    this.closedWhy = null;
    this.setStatus('reconnecting');
    const conn = await this.tryJoin();
    if (this.stale(epoch)) { conn?.close(); return; }
    if (!conn) { this.closedWhy = why; this.setStatus('closed'); return; }
    this.conn = conn;
    this.lastError = null;
    this.client.reattach(conn, { playHere: true });
    this.setStatus('online');
  }

  /**
   * Leave on purpose. A host that leaves hands the room over to the next player unless
   * `endRoom` is set, which ends it for everyone.
   */
  leave(opts: { endRoom?: boolean } = {}): void {
    if (this.left) return;
    this.client.bye(); // leaving on purpose: a lobby seat opens at once
    this.left = true;
    this.epoch++;
    for (const t of this.timers) this.s.sched.clearTimeout(t);
    this.timers.clear();
    this.offLost();
    this.offStale();
    this.offResult();
    this.runner.dispose();
    this.offVersion?.();
    this.offVersion = null;
    this.dropLease();
    if (this.handle) this.handle.onLost = null;
    if (this.hostSession) this.hostSession.dispose(opts.endRoom ? { notify: true } : {});
    this.handle?.close();
    this.conn?.close();
    this.hostSession = null;
    this.handle = null;
    this.conn = null;
    this.client.dispose();
    this.offClient();
    this.status = 'closed';
    this.emit();
    this.listeners.clear();
  }

  // ── Losing the host ───────────────────────────────────────────────────────────

  private onClientChange(): void {
    if (this.left) return;
    if (this.client.status === 'closed' && this.status !== 'closed' && !this.joining) {
      // The host ended the room, turned us away, or our seat was taken over elsewhere.
      this.closedWhy = this.client.closedWhy ?? null;
      this.epoch++;
      this.status = 'closed';
    }
    this.watchGoodbye();
    this.emit();
  }

  /**
   * The host's page said goodbye. A closed page's link can look open for long after (heartbeat.ts), so
   * it is given up LEAVING_HOST_WAIT_MS after the goodbye, unless the host said it is back meanwhile or
   * its page is heard running on.
   */
  private watchGoodbye(): void {
    const at = this.role === 'client' && this.status === 'online' ? this.client.hostLeavingAt : null;
    if (at === null) {
      if (this.goodbyeTimer !== null) { this.s.sched.clearTimeout(this.goodbyeTimer); this.timers.delete(this.goodbyeTimer); }
      this.goodbyeTimer = null;
      return;
    }
    if (this.goodbyeTimer !== null) return;
    const look = (): void => {
      this.goodbyeTimer = null;
      const said = this.client.hostLeavingAt;
      if (this.left || this.role !== 'client' || this.status !== 'online' || said === null) return;
      if (said > at) { this.watchGoodbye(); return; } // another goodbye since
      if ((this.conn?.silentMs?.() ?? Infinity) < LEAVING_ALIVE_MS) { this.goodbyeTimer = this.after(LEAVING_LOOK_AGAIN_MS, look); return; }
      this.dropLink();
    };
    this.goodbyeTimer = this.after(Math.max(0, at + LEAVING_HOST_WAIT_MS - this.s.sched.now()), look);
  }

  /** Give up a link that nobody answers on; the ordinary reconnect (and, if need be, the hand-over) follows. */
  private dropLink(): void {
    const old = this.conn;
    this.conn = null;
    if (old?.open) old.close(); else void this.recover(++this.epoch);
  }

  private onHostLost(): void {
    if (this.left || this.joining || this.role !== 'client' || this.status === 'closed') return;
    const epoch = ++this.epoch;
    this.quiet = false;
    void this.recover(epoch);
  }

  /**
   * A request got no answer for too long (ClientSession.onStale): the link does not work, though it
   * may look open. Join again quietly: the old link is not closed first (the host would tell everyone
   * this player left); the host replaces it when the new one arrives, as the same device and seat.
   * If the host cannot be reached at all, this becomes an ordinary reconnect (recover).
   */
  private onStale(): void {
    if (this.left || this.joining || this.role !== 'client' || this.status !== 'online') return;
    const epoch = ++this.epoch;
    void this.quietRejoin(epoch);
  }

  private async quietRejoin(epoch: number): Promise<void> {
    this.quiet = true;
    this.setStatus('reconnecting');
    const conn = await this.tryJoin();
    if (this.stale(epoch)) { conn?.close(); return; }
    this.quiet = false;
    if (!conn) {
      // Nobody answers on that code: the host is gone, not only this link.
      this.dropLink();
      return;
    }
    this.conn = conn;
    this.lastError = null;
    this.client.reattach(conn, { quiet: true });
    this.setStatus('online');
  }

  /**
   * This browser hosted, its page slept, and the matchmaking service gave the room code to another
   * browser meanwhile (a player took over as host). Two matches must not go on: this copy stops, and
   * this browser joins the other one as a returning player (its device gets its seat back).
   */
  private onCodeLost(handle: HostHandle): void {
    if (this.left || this.role !== 'host' || handle !== this.handle) return;
    const epoch = ++this.epoch;
    const session = this.hostSession;
    this.offVersion?.();
    this.offVersion = null;
    this.dropLease();
    handle.onLost = null;
    handle.onRegained = null;
    this.hostSession = null;
    this.handle = null;
    this.role = 'client';
    session?.dispose();
    try { handle.close(); } catch { /* the code is someone else's now */ }
    void this.recover(epoch);
  }

  private stale(epoch: number): boolean {
    return this.left || epoch !== this.epoch;
  }

  private async recover(epoch: number): Promise<void> {
    this.setStatus('reconnecting');
    const lostAt = this.s.sched.now();
    // Perhaps only this browser's link dropped: try the host straight away.
    const first = await this.tryJoinWatched();
    if (this.stale(epoch)) { first.conn?.close(); return; }
    if (first.conn) { this.reattach(first.conn); return; }
    let fair = first.fair;

    // The host last said its page is hidden (its phone locked or switched apps): it is probably
    // coming back. Keep trying to reach it for HIDDEN_HOST_WAIT_MS before anyone takes over. If it
    // said goodbye it is probably gone: LEAVING_HOST_WAIT_MS from then.
    if (this.client.hostHidden) {
      const bye = this.client.hostLeavingAt;
      const until = bye === null ? lostAt + HIDDEN_HOST_WAIT_MS : bye + LEAVING_HOST_WAIT_MS;
      for (let left = until - this.s.sched.now(); left > 0; left = until - this.s.sched.now()) {
        await this.wait(Math.min(left, this.s.retryMs));
        if (this.stale(epoch)) return;
        const r = await this.tryJoinWatched();
        if (this.stale(epoch)) { r.conn?.close(); return; }
        if (r.conn) { this.reattach(r.conn); return; }
        fair = r.fair;
      }
    }

    const room = this.client.room;
    const me = this.client.seat;
    const passedOver = new Set<number>();
    // A hidden page (a phone in the background) never starts a take-over: it keeps trying to rejoin
    // and takes over, if it is still next in line, only once it is shown. The others pass over it
    // as they pass over any successor that does not appear.
    const mine = (): boolean => !!room && me !== null && this.successor(room, me, passedOver) === me;
    if (mine() && !this.hidden) {
      const go = await this.beforeTakeOver(epoch, fair);
      if (go === 'done') return;
      if (go === 'take') { await this.takeOver(epoch); return; }
    }

    await this.wait(this.s.rejoinDelayMs);
    if (this.stale(epoch)) return;
    const half = Math.max(1, Math.floor(this.s.retries / 2));
    let hiddenPause = HIDDEN_RETRY_FIRST_MS;
    for (let n = 1; ; n++) {
      const r = await this.tryJoinWatched();
      if (this.stale(epoch)) { r.conn?.close(); return; }
      if (r.conn) { this.reattach(r.conn); return; }
      // Every `half` failures, pass over the seat that should have taken over by now.
      if (room && me !== null && n % half === 0) {
        const expected = this.successor(room, me, passedOver);
        if (expected !== null && expected !== me) passedOver.add(expected);
      }
      if (mine() && !this.hidden) {
        const go = await this.beforeTakeOver(epoch, r.fair);
        if (go === 'done') return;
        if (go === 'take') { await this.takeOver(epoch); return; }
      }
      // (A hidden page keeps trying for as long as it is hidden, but backs off: 2 s, doubling up to
      // 30 s between tries, each try a new peer and connection; back to normal once it is shown.)
      if (n >= this.s.retries && !this.hidden) { this.setStatus('lost'); return; }
      if (this.hidden) {
        await this.hiddenWait(hiddenPause);
        hiddenPause = Math.min(hiddenPause * 2, HIDDEN_RETRY_MAX_MS);
      } else {
        hiddenPause = HIDDEN_RETRY_FIRST_MS;
        await this.wait(this.s.retryMs);
      }
      if (this.stale(epoch)) return;
    }
  }

  /**
   * The seat that should host now, by the session layer's rule, from this client's copy of the
   * room: this client counts as connected (it knows it is alive) and passed-over seats do not.
   */
  private successor(room: Room, me: number, passedOver: ReadonlySet<number>): number | null {
    const seats = room.seats.map(seat => ({
      ...seat,
      connected: (seat.connected || seat.index === me) && !passedOver.has(seat.index),
    }));
    return chooseSuccessor({ ...room, seats });
  }

  private async takeOver(epoch: number): Promise<void> {
    this.setStatus('taking-over');
    const door = new Doorway();
    let handle: HostHandle | null = null;
    for (let n = 1; ; n++) {
      let kind: JoinErrorKind | null = null;
      try {
        handle = await this.s.transport.host(this.code, door.onConnection);
      } catch (e) {
        kind = e instanceof JoinError ? e.kind : 'other';
        this.lastError = kind;
      }
      if (this.stale(epoch)) { door.turnAway(); handle?.close(); return; }
      if (handle) break;
      if (kind === 'code-taken') {
        // Usually the old host's registration not yet released; but someone else may be hosting.
        const conn = await this.tryJoin();
        if (this.stale(epoch)) { conn?.close(); return; }
        if (conn) { this.reattach(conn); return; }
      }
      if (n >= this.s.retries) { this.setStatus('lost'); return; }
      await this.wait(this.s.retryMs);
      if (this.stale(epoch)) return;
    }

    const room = this.client.room;
    const me = this.client.seat;
    let session: HostSession;
    try {
      if (!room || me === null) throw new Error('no room to take over');
      session = promoteToHost(room, me, {
        hostToken: this.s.token, rules: this.s.rules, scheduler: this.s.sched,
        planLeftMs: room.phase === 'planning' ? this.client.msLeft(room.deadline) : null,
        battleMs: room.battle ? this.client.hostNow() - room.battle.at : null,
        ...(this.s.appVersion !== undefined ? { appVersion: this.s.appVersion } : {}),
        ...(this.s.randomSeed ? { randomSeed: this.s.randomSeed } : {}),
        ...(this.s.workClock ? { workClock: this.s.workClock } : {}),
      });
    } catch {
      door.turnAway();
      handle.close();
      this.setStatus('lost');
      return;
    }
    door.open(session);
    this.becomeHost(session, handle);
    // A battle this browser has already run to its end: its result now counts as the host's.
    const ran = this.client.lastResult;
    if (ran?.state) session.battleRan(ran.battle, ran.state, ran.ticks);
    const old = this.conn;
    this.conn = null;
    old?.close();
    this.client.reattach(session.connectLocal(), { local: true });
    this.setStatus('online');
  }

  /**
   * A rejoin try that also says whether its failure means anything: `fair` when the page was shown
   * for the whole try. A try that began or ran while the page was hidden may have failed only because
   * the page's timers were frozen and its network asleep (a real phone: a join timer started in the
   * background fired the moment the page was shown again).
   */
  private async tryJoinWatched(): Promise<{ conn: Conn | null; fair: boolean }> {
    const before = this.visibilityChanges;
    const shown = !this.hidden;
    const conn = await this.tryJoin();
    return { conn, fair: shown && !this.hidden && this.visibilityChanges === before };
  }

  /**
   * This page is next in line and its last rejoin try failed. If that try was not fair (the page was
   * hidden during it), make one plain try first, with the page shown, and take over only if it finds
   * no room. At most this one try is added before a take-over. 'hidden': the page was hidden again
   * meanwhile (a hidden page never takes over); 'done': rejoined, or this recovery is over.
   */
  private async beforeTakeOver(epoch: number, fair: boolean): Promise<'take' | 'done' | 'hidden'> {
    if (fair) return 'take';
    const again = await this.tryJoinWatched();
    if (this.stale(epoch)) { again.conn?.close(); return 'done'; }
    if (again.conn) { this.reattach(again.conn); return 'done'; }
    return this.hidden ? 'hidden' : 'take';
  }

  private async tryJoin(): Promise<Conn | null> {
    try {
      return await this.s.transport.join(this.code);
    } catch (e) {
      this.lastError = e instanceof JoinError ? e.kind : 'other';
      return null;
    }
  }

  private reattach(conn: Conn): void {
    this.conn = conn;
    this.lastError = null;
    this.quiet = false;
    this.client.reattach(conn);
    this.setStatus('online');
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  private after(ms: number, fn: () => void): unknown {
    const h = this.s.sched.setTimeout(() => { this.timers.delete(h); fn(); }, ms);
    this.timers.add(h);
    return h;
  }

  private wait(ms: number): Promise<void> {
    return new Promise<void>(resolve => { this.after(ms, resolve); });
  }

  /** A pause while the page is hidden, cut short the moment it is shown again. */
  private hiddenWait(ms: number): Promise<void> {
    return new Promise<void>(resolve => {
      const h = this.after(ms, () => { this.endHiddenWait = null; resolve(); });
      this.endHiddenWait = (): void => {
        this.endHiddenWait = null;
        this.s.sched.clearTimeout(h);
        this.timers.delete(h);
        resolve();
      };
    });
  }

  private setStatus(status: OnlineStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.emit();
  }

  private emit(): void {
    for (const fn of [...this.listeners]) fn();
  }
}

function refusal(why: string | null, hostApp: string | null, mine: string, pub: boolean): JoinError {
  if (why === 'version') return new JoinError('version', versionMismatchText(hostApp, mine));
  const text: Record<string, string> = {
    full: 'The room is full.',
    kicked: pub ? REMOVED_PUBLIC_TEXT : 'The host removed you from this match. You can join again with the room code.',
    ended: 'The host ended the room.',
    replaced: REPLACED_TEXT,
    invalid: 'The host did not accept this player name or device.',
    'host-device': HOST_DEVICE_TEXT,
    'name-taken': nameTakenText(null),
  };
  return new JoinError('other', (why && text[why]) || 'The host turned the connection away.');
}

/** The browser itself says it has no network (navigator.onLine === false); false where there is no browser. */
function browserOffline(): boolean {
  const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
  return nav?.onLine === false;
}

/** Said to somebody the host of a public room removed. */
export const REMOVED_PUBLIC_TEXT = 'The host removed you from this public room. You cannot come back into it, but you can join others.';

/** Said to a page whose seat another tab or device took over (it offers to play here instead). */
export const REPLACED_TEXT = 'You joined from another tab or device.';

/** Said to a page whose seat the same person (by name) took from another device. */
export function nameTakenText(name: string | null): string {
  return `Someone joined as ${name || 'you'} from another device and has your seat.`;
}

/** Said to a page that opened the invite link on the host's own device (another tab of it). */
export const HOST_DEVICE_TEXT = 'This device is already hosting this room in another tab or window. Go back to that one to play.';
