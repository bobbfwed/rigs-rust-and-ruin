// The client session: one player's view of a hosted room. Sends what the player wants, keeps the
// latest room, keeps the player's own plan so it can be sent again after a reconnect or a host
// change, reports the results of battles, and notices when the host stops answering.

import type { Conn } from '../net/conn';
import type { LiveAct, MatchState, Plan } from '../sim/types';
import { acceptRoom, isMatchState, isPlanShape } from './acceptRoom';
import type { BotLevel } from './botLevels';
import { CHAT_CLIENT_WINDOW_MS, ChatRateLimit, cleanChatText } from './chat';
import type { SayId } from './phrases';
import { sayText } from './phrases';
import { plainVersion, refusalText } from './publicRoom';
import { OwnWaiting } from './shownRoom';
import type { HostOptions } from './hostSession';
import { HostSession } from './hostSession';
import { holdKey } from './liveHost';
import type { ClientMsg, ClosedWhy, HostMsg, OwnDraft, WireError } from './protocol';
import type { LiveAsk } from './protocol';
import { LIVE_BATCH_MAX, PROTOCOL, parseHostMsg } from './protocol';
import type { ChatEntry, Room, RoomSettings, SeatColor, Team } from './room';
import { inMatch, stillIn } from './room';
import type { GameRules } from './rules';
import type { Scheduler } from './scheduler';
import { randomId, realScheduler } from './scheduler';
import { chooseSuccessor } from './seating';
import { sameBuild } from './versionText';

export { chooseSuccessor };

export type ActResult = { ok: true } | { ok: false; error: WireError };

/**
 * What became of a chat message: 'sent' (it appears when the room comes back from the host),
 * 'empty' (nothing left after cleaning), 'too-fast' (over the rate limit; keep the text),
 * 'offline' (not connected to the host).
 */
export type ChatSend = 'sent' | 'empty' | 'too-fast' | 'offline';

/** A chat message the host refused (it was not kept): the refusal's code and the text that was sent. */
export interface ChatRefusal { code: string; text: string }

/** Live acts go to the host at most this often, in planned and in live rounds; several may go together. */
export const LIVE_SEND_MS = { planned: 80, live: 40 } as const;
/** A page that shows its rig ahead asks at least this often how early it is, also without acts. */
const ASK_EVERY_MS = 400;
/** An act of this player that the host has not dealt with yet. `at`: the tick at which it counted on this page; `n`: its number, 0 until it is sent. */
export interface WaitingAct { n: number; at: number; act: LiveAct }
/** More waiting acts than this are not kept (a stuck key, a broken page). */
const LIVE_WAITING_MAX = 64;

export interface ClientOptions {
  name: string;
  /** 16 to 64 characters; keep it in this browser's storage so a reload gets the seat back. */
  token: string;
  rules: GameRules;
  /** This device's clock; injectable for tests. */
  now?: () => number;
  scheduler?: Scheduler;
  appVersion?: string;
  /** The host session is on this very page and plays a mission: only then a room with a mission is taken. */
  mission?: boolean;
  /** This page came into a public room (publicRoom.ts): no words of the host or of anybody else are shown. */
  publicRoom?: boolean;
  /** `conn` leads to the host session on this very page. */
  local?: boolean;
}

/** A changed plan goes to the host at most this often. */
export const DRAFT_INTERVAL_MS = 1000;
/** In the last moments of planning it goes far more often: what has not arrived when the time is up is not played. */
export const LAST_MS = 3000;
export const DRAFT_LAST_INTERVAL_MS = 100;

// A request the host does not answer. The host answers every request (the room sent back to the
// sender carries its id, `ok` and a refusal echo it), so a request with no answer means the link no
// longer works, even when it still looks open (it may work one way only).
/** After this long without an answer the control says "Sending…" (`sending`). */
export const SENDING_MS = 1000;
/** After this long without an answer in the lobby the page joins again by itself, quietly (`onStale`). */
export const STALE_LOBBY_MS = 4000;
/** The same during a match (a busy host may take a moment longer). */
export const STALE_GAME_MS = 8000;
/** A page that goes stale again within this long after joining again waits twice as long (up to STALE_FACTOR_MAX times). */
export const STALE_CALM_MS = 60_000;
const STALE_FACTOR_MAX = 8;
/** How often the wait for answers is counted (only while a request waits). */
const ANSWER_TICK_MS = 500;
/** A gap this long between two counts means this page slept: only one tick of it counts (see heartbeat.ts). */
const ANSWER_SLEPT_MS = 5000;
/** Requests that set a value, sent again by themselves after a quiet rejoin when they never got an answer. */
const RESENDABLE: ReadonlySet<string> = new Set(['ready', 'color', 'name', 'team', 'autopilot', 'cfg', 'botLevel']);

type CommandMsg = Exclude<ClientMsg, { t: 'hello' | 'bye' | 'chat' | 'say' | 'live' | 'quiet' }>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const closedError = (message: string): ActResult => ({ ok: false, error: { code: 'CLOSED', message } });
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Where the player's own plan stands: not at the host yet, kept by the host, or refused (draftError says why). */
export type DraftState = 'none' | 'sending' | 'kept' | 'refused';

/** The end of a battle in this browser; `state` and `hash` are null when it could not run it. */
export interface BattleReport { battle: string; hash: string | null; ticks: number; state: MatchState | null }

/** `match`: the seed of the match it is for (a room can play several). */
interface OwnPlan extends OwnDraft { seat: number; ready: boolean; match: number }

export class ClientSession {
  status: 'connecting' | 'joined' | 'closed' = 'connecting';
  closedWhy: ClosedWhy | null = null;
  room: Room | null = null;
  seat: number | null = null;
  draftState: DraftState = 'none';
  draftError: WireError | null = null;
  /** The host's clock stands still (it could not show it still hosts: wakeHold.ts); countdowns stand still too. */
  clockStopped = false;
  /** With closedWhy 'version': the host's app version, or null when the host did not say it. */
  hostApp: string | null = null;
  /** The host said its page is hidden (a phone locked or switched apps), and has not said it is back. */
  hostHidden = false;
  /**
   * When (this device's clock) the host's page said goodbye: it is closing, or a phone puts it to sleep.
   * Null while it has not, or once it said it is back.
   */
  hostLeavingAt: number | null = null;
  /** This browser's last battle ended differently from the host's: the host's state after it. */
  fixed: { battle: string; state: MatchState } | null = null;
  /** This page's id, new on every page load: lets the host tell two pages of one device apart. */
  readonly page = randomId();

  /** The player's own plan of the running round (or of the one before, until the next is begun). */
  private mine: OwnPlan | null = null;
  /** How often a host has let this page in: a new number after every reconnect. */
  joins = 0;
  /** How many messages about live acts have come in the running battle, and up to which tick all acts are known (-1: nothing yet). */
  readonly liveHeard = { count: 0, upTo: -1 };
  /** Acts of this player not sent yet; what they hold now (to say again to a host that lost it); the battle both are for. */
  private acts: { act: LiveAct; wait: WaitingAct | null }[] = [];
  /**
   * While this page shows its own rig ahead of the battle (aheadRun.ts): the tick that an act made now counts at there, else null.
   * `waiting`: what the host has not dealt with yet, in order. `overruled`: how often it has decided otherwise than this page had shown.
   */
  tickNow: (() => number | null) | null = null;
  waiting: WaitingAct[] = [];
  overruled = 0;
  /** Told how many ticks early the last message of this page was at the host. */
  onEarly: ((ticks: number) => void) | null = null;
  /** How long a request and its answer take on this link, in ms; 0 until it is known. */
  roundTrip = 0;
  private readonly askedAt = new Map<string, number>();
  /** Numbers of this page's acts. They begin anywhere, so those of an earlier page of the same player are never taken for its own. */
  private nextAct = 1 + Math.floor(Math.random() * 1e9);
  private readonly firstAct = this.nextAct;
  private readonly holds = new Map<string, LiveAct>();
  private actsFor: string | null = null;
  private actTimer: unknown = null;
  private lastActAt = -Infinity;
  /** The battle in which this player gave up acting (they skipped it). */
  private gaveUp: string | null = null;
  private draftTimer: unknown = null;
  private lastDraftAt = -Infinity;
  private draftId = 0;
  /** What this browser last reported about a battle: said again when a new host asks from the start. */
  lastResult: BattleReport | null = null;

  /** Requests sent on this connection and not answered yet: id → running time waited (see SENDING_MS). */
  private readonly unanswered = new Map<string, number>();
  private answerTimer: unknown = null;
  private answerCounted = 0;
  /** The host of this connection has welcomed us: from now on a request without an answer counts. */
  private welcomed = false;
  private staleSaid = false;
  private staleFactor = 1;
  private lastQuietRejoin = -Infinity;
  private readonly staleListeners = new Set<() => void>();
  /** Commands not answered yet: their messages (some are sent again after a quiet rejoin) and who waits. */
  private readonly commands = new Map<string, { msg: ClientMsg; on: Conn; done: (r: ActResult) => void }>();
  /** What of this player's own commands the page shows before the host has answered (shownRoom.ts). */
  private readonly ahead = new OwnWaiting();
  /** After a quiet rejoin: the old connection, closed once the host has welcomed us on the new one. */
  private abandoned: Conn | null = null;
  /** The next hello says the player chose "play here" (a page that was told it was replaced). */
  private playHere = false;
  private rejoinedFresh = false;
  /** The host's time in its last room message (what a stopped countdown counts from). */
  private frozenNow = 0;
  private offset = 0;              // host clock minus this device's clock

  private conn: Conn;
  private name: string;
  private readonly token: string;
  private readonly rules: GameRules;
  private readonly clock: () => number;
  private readonly sched: Scheduler;
  private readonly app: string;
  private readonly own: boolean;
  private readonly pub: boolean;
  /** The host session is on this page: what it says is this page's own words. */
  private local: boolean;
  private readonly listeners = new Set<() => void>();
  private readonly hostLost = new Set<() => void>();
  private readonly resultListeners = new Set<(battle: string, state: MatchState, ticks: number) => void>();
  /** The same limit the host applies, so its CHAT_TOO_FAST is only a backstop. */
  private readonly chatLimit = new ChatRateLimit(CHAT_CLIENT_WINDOW_MS);
  /** Chat messages sent and not yet answered by the host: id → text. */
  private readonly chatSent = new Map<string, string>();
  /** Those whose link went before an answer came: the next welcome shows whether the host got them (chatAfterLink). */
  private readonly chatCut = new Map<string, { text: string; seat: number | null }>();
  private readonly chatRefusedListeners = new Set<(r: ChatRefusal) => void>();
  /**
   * Ids of the room's chat entries this device sent, learnt from the host's reply (the room that
   * answers a chat message ends with it). A visitor without a seat is known by nothing else. Another host
   * may give out the same ids again, so they count for one host only (Room.gen).
   */
  readonly ownChat = new Set<number>();

  constructor(conn: Conn, opts: ClientOptions) {
    this.name = opts.name;
    this.token = opts.token;
    this.rules = opts.rules;
    this.sched = opts.scheduler ?? realScheduler;
    this.clock = opts.now ?? ((): number => this.sched.now());
    this.app = opts.appVersion ?? 'dev';
    this.own = opts.mission === true;
    this.pub = opts.publicRoom === true;
    this.local = opts.local === true;
    this.conn = conn;
    this.attach(conn);
  }

  // --- Connection ----------------------------------------------------------------

  private attach(conn: Conn): void {
    conn.onmessage = (m): void => { if (this.conn === conn) this.onMessage(m); };
    conn.onclose = (): void => { if (this.conn === conn) this.onConnClose(); };
    // Returning with a seat: name the seat and use its (possibly de-duplicated) name, so the
    // host can match us even when our token is new to it (after a host change).
    const seatName = this.seat !== null ? this.room?.seats[this.seat]?.name : undefined;
    const who = { app: this.app, page: this.page, ...(this.playHere ? { here: true } : {}) };
    this.playHere = false;
    const hello: ClientMsg = this.seat !== null && seatName
      ? { t: 'hello', v: PROTOCOL, name: seatName, token: this.token, seat: this.seat, ...who }
      : { t: 'hello', v: PROTOCOL, name: this.name, token: this.token, ...who };
    conn.send(hello);
  }

  /**
   * After a reconnect or a host change: say hello again; the welcome then brings our plan or result
   * back to the host (resendOwn). `quiet`: this page joins again by itself because its link stopped
   * answering (onStale). The old link is not closed first (the host would tell everyone this player
   * left); the host replaces it when the new one arrives, and it is closed once the host has welcomed
   * us. Commands that never got an answer and only set a value (Ready, colour, ...) are sent again
   * then; the others fail. `playHere`: the player chose "play here" on a page told it was replaced.
   */
  reattach(conn: Conn, opts: { quiet?: boolean; playHere?: boolean; local?: boolean } = {}): void {
    if (this.status === 'closed' && this.closedWhy === null) return; // disposed
    this.local = opts.local === true;
    const old = this.conn;
    this.conn = conn;
    if (old !== conn && old.open) {
      if (opts.quiet) { this.abandoned?.close(); this.abandoned = old; } else old.close();
    }
    if (opts.quiet) {
      this.staleFactor = this.sched.now() - this.lastQuietRejoin < STALE_CALM_MS ? Math.min(STALE_FACTOR_MAX, this.staleFactor * 2) : 2;
      this.lastQuietRejoin = this.sched.now();
    } else {
      this.failAll('Lost the connection to the host.');
    }
    this.playHere = opts.playHere === true;
    this.status = 'connecting';
    this.closedWhy = null;
    this.hostApp = null;
    this.welcomed = false;
    this.staleSaid = false;
    this.unanswered.clear();
    this.askedAt.clear();
    this.stopAnswerClock();
    this.stopDraftTimer();
    this.forgetActs();
    this.cutChat(opts.quiet === true); // chat messages sent on the old connection will not be answered
    this.attach(conn);
    this.emit();
  }

  /**
   * The room to show: `room` with this player's own unanswered commands applied, or `room` itself while there are none. Only for the
   * screens; everything that is decided goes by `room`, the host's word. (A host's own page has its answer at once.)
   */
  get shownRoom(): Room | null {
    return this.room && !this.local ? this.ahead.over(this.room, { seat: this.seat, name: this.name }) : this.room;
  }

  /** Show a command that has just been sent before its answer comes. */
  private showEarly(id: string, msg: ClientMsg): void {
    const before = this.shownRoom;
    this.ahead.add(id, msg, this.hostNow());
    if (this.shownRoom !== before) this.emit();
  }

  // --- Answers (a link that no longer works, even if it looks open) ---------------------------

  /** True while a request has waited SENDING_MS or more for the host's answer. */
  get sending(): boolean {
    for (const waited of this.unanswered.values()) if (waited >= SENDING_MS) return true;
    return false;
  }

  /**
   * A request has had no answer for STALE_LOBBY_MS in the lobby (STALE_GAME_MS in a match; twice as
   * long each time it happens again soon after joining again): the link does not work. The online
   * room then joins again quietly (reattach with `quiet`). Said once per connection.
   */
  onStale(fn: () => void): () => void {
    this.staleListeners.add(fn);
    return () => { this.staleListeners.delete(fn); };
  }

  /**
   * Check that the link still works (after this page was hidden or slept): a request whose answer is
   * awaited like any other. Nothing is sent while another request is waiting or before the welcome.
   */
  probe(): void {
    if (this.status !== 'joined' || !this.conn.open || !this.welcomed || this.unanswered.size > 0) return;
    void this.command({ t: 'sync' });
  }

  /** Count a request sent on the current connection (only once its host has shown that it answers). */
  private awaitAnswer(id: string): void {
    if (!this.welcomed || this.status !== 'joined') return;
    if (this.unanswered.size === 0) this.answerCounted = this.sched.now();
    this.unanswered.set(id, 0);
    this.askedAt.set(id, this.sched.now());
    if (this.answerTimer === null) this.answerTimer = this.sched.setTimeout(() => this.countWait(), ANSWER_TICK_MS);
  }

  private answered(id: string | null): void {
    if (id === null || !this.unanswered.delete(id)) return;
    const asked = this.askedAt.get(id), took = this.sched.now() - (asked ?? 0);
    this.askedAt.delete(id);
    // (Half the old, half the new; an answer that took seconds says nothing about the link.)
    if (asked !== undefined && took < 2000) this.roundTrip = this.roundTrip === 0 ? took : (this.roundTrip + took) / 2;
    if (this.unanswered.size === 0) this.stopAnswerClock();
  }

  private stopAnswerClock(): void {
    if (this.answerTimer !== null) { this.sched.clearTimeout(this.answerTimer); this.answerTimer = null; }
  }

  /** One count of the wait: only time this page was running counts (a page that slept counts one tick). */
  private countWait(): void {
    this.answerTimer = null;
    if (this.unanswered.size === 0 || this.status === 'closed') return;
    const now = this.sched.now();
    const gap = Math.max(0, now - this.answerCounted);
    const add = gap >= ANSWER_SLEPT_MS ? ANSWER_TICK_MS : gap;
    this.answerCounted = now;
    const wasSending = this.sending;
    for (const [id, waited] of this.unanswered) this.unanswered.set(id, waited + add);
    const factor = now - this.lastQuietRejoin < STALE_CALM_MS ? this.staleFactor : 1;
    const limit = (inMatch(this.room) ? STALE_GAME_MS : STALE_LOBBY_MS) * factor;
    if (Math.max(...this.unanswered.values()) >= limit && !this.staleSaid) {
      this.staleSaid = true;
      for (const fn of [...this.staleListeners]) run('stale listener', fn);
    }
    if (this.unanswered.size > 0 && this.answerTimer === null) this.answerTimer = this.sched.setTimeout(() => this.countWait(), ANSWER_TICK_MS);
    if (this.sending !== wasSending) this.emit();
  }

  /** Back in the lobby as a newcomer after the lobby's hold ran out, once (see the welcome's `newSeat`). */
  takeRejoinedFresh(): boolean {
    const r = this.rejoinedFresh;
    this.rejoinedFresh = false;
    return r;
  }

  /** The connection closed without the host saying why (the host is gone). */
  onHostLost(fn: () => void): () => void {
    this.hostLost.add(fn);
    return () => { this.hostLost.delete(fn); };
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  /** Tell the host this player leaves on purpose (the link closes next), so a lobby seat opens at once. */
  bye(): void {
    if (this.conn.open && this.status !== 'closed') this.conn.send({ t: 'bye' } satisfies ClientMsg);
  }

  /** Leave for good: close the connection; waiting commands settle as CLOSED. */
  dispose(): void {
    if (this.status === 'closed' && this.closedWhy === null) return;
    this.sched.clearTimeout(this.actTimer);
    this.bye();
    this.stopAnswerClock();
    this.stopDraftTimer();
    this.abandoned?.close();
    this.abandoned = null;
    this.status = 'closed';
    this.closedWhy = null;
    this.failAll('This session was closed.');
    this.cutChat(false);
    if (this.conn.open) this.conn.close();
    this.emit();
    this.listeners.clear();
    this.hostLost.clear();
    this.resultListeners.clear();
  }

  // --- Time ------------------------------------------------------------------------

  /** The host's clock now (its time stands still while it says so). */
  hostNow(): number {
    return this.clockStopped ? this.frozenNow : this.clock() + this.offset;
  }

  /** Milliseconds until a host-clock deadline, corrected for the clock difference. */
  msLeft(deadline: number | null): number | null {
    return deadline === null ? null : Math.max(0, deadline - this.hostNow());
  }

  // --- The player's own plan ----------------------------------------------------------

  /** Whether this player may plan now: a rig in the match, in the planning phase. */
  get mayPlan(): boolean {
    const r = this.room;
    return !!r && r.phase === 'planning' && this.seat !== null && stillIn(r, this.seat);
  }

  /** This player's plan of the running round, or null while there is none. */
  get draft(): Plan | null {
    return this.currentPlan()?.plan ?? null;
  }

  private currentPlan(): OwnPlan | null {
    const m = this.mine;
    const now = this.room?.match;
    return m && now?.round === m.round && now.seed === m.match && this.seat === m.seat ? m : null;
  }

  /** The plan changed: keep it here and send it to the host, at most once per DRAFT_INTERVAL_MS, more often at the end of the time. */
  setDraft(plan: Plan): boolean {
    if (!this.mayPlan) return false;
    this.mine = { match: this.room!.match!.seed, round: this.room!.match!.round, seat: this.seat!, plan: copy(plan), ready: this.currentPlan()?.ready ?? false };
    this.draftState = 'sending';
    this.draftError = null;
    this.planDraft();
    this.emit();
    return true;
  }

  private planDraft(): void {
    if (this.draftTimer !== null) return; // the latest goes when the timer fires
    const left = this.msLeft(this.room?.deadline ?? null);
    const wait = this.lastDraftAt + (left !== null && left <= LAST_MS ? DRAFT_LAST_INTERVAL_MS : DRAFT_INTERVAL_MS) - this.sched.now();
    if (wait <= 0) { this.sendDraft(); return; }
    this.draftTimer = this.sched.setTimeout(() => { this.draftTimer = null; this.sendDraft(); }, wait);
  }

  private stopDraftTimer(): void {
    if (this.draftTimer !== null) { this.sched.clearTimeout(this.draftTimer); this.draftTimer = null; }
  }

  private sendDraft(): void {
    const m = this.currentPlan();
    // Not connected: the welcome sends it (resendOwn).
    if (!m || !this.mayPlan || this.status !== 'joined' || !this.conn.open) return;
    this.lastDraftAt = this.sched.now();
    this.track(this.command({ t: 'draft', round: m.round, plan: m.plan }));
  }

  /** Follow the answer to the last sent plan. */
  private track(sent: Promise<ActResult>): Promise<ActResult> {
    const id = ++this.draftId;
    this.draftState = 'sending';
    void sent.then(r => {
      if (id !== this.draftId || (!r.ok && r.error.code === 'CLOSED')) return;
      // (A newer change waiting for its turn is still to be sent.)
      if (this.draftTimer !== null && r.ok) return;
      this.draftState = r.ok ? 'kept' : 'refused';
      this.draftError = r.ok ? null : r.error;
      this.emit();
    });
    return sent;
  }

  /**
   * Ready, or not ready again. In the lobby: to start. While planning: the plan goes with it (`plan`, or
   * the last one given to setDraft, or an empty one), and it can be taken back until the reveal.
   */
  setReady(ready: boolean, plan?: Plan): Promise<ActResult> {
    const r = this.room;
    if (r?.phase !== 'planning' || !r.match) return this.command({ t: 'ready', ready });
    const round = r.match.round;
    if (!ready) {
      const m = this.currentPlan();
      if (m) m.ready = false;
      return this.command({ t: 'ready', ready: false, round });
    }
    if (!this.mayPlan) return this.command({ t: 'ready', ready: true, round }); // the host says why not
    const mine: OwnPlan = { match: r.match.seed, round, seat: this.seat!, plan: copy(plan ?? this.draft ?? { build: [], orders: [] }), ready: true };
    this.mine = mine;
    this.stopDraftTimer();
    this.lastDraftAt = this.sched.now();
    const sent = this.track(this.command({ t: 'ready', ready: true, round, plan: mine.plan }));
    void sent.then(res => { if (!res.ok && res.error.code !== 'CLOSED') mine.ready = false; });
    return sent;
  }

  /**
   * After a welcome: a host that took over has nobody's plan and no reports, so ours go again. The same
   * host hears the same thing twice, which changes nothing.
   */
  private resendOwn(): void {
    const r = this.room;
    if (!r || this.seat === null) return;
    const m = this.currentPlan();
    if (m && this.mayPlan) {
      this.stopDraftTimer();
      this.lastDraftAt = this.sched.now();
      this.track(this.command(m.ready ? { t: 'ready', ready: true, round: m.round, plan: m.plan } : { t: 'draft', round: m.round, plan: m.plan }));
    }
    if (!r.battle) return;
    if (this.lastResult?.battle === r.battle.id) this.sayResult();
    if (this.gaveUp === r.battle.id) this.conn.send({ t: 'quiet', battle: r.battle.id } satisfies ClientMsg);
    // The host let go of our controls when the link was lost.
    else if (this.actsFor === r.battle.id) for (const act of [...this.holds.values()]) this.act(act);
  }

  // --- Acting live -------------------------------------------------------------------------

  /**
   * Do something in the running battle. It counts when the host has put it in order and it comes back; whatever
   * is not possible now does nothing.
   */
  act(act: LiveAct): void {
    const r = this.room, b = r?.battle;
    if (!b || this.seat === null || !stillIn(r, this.seat) || this.gaveUp === b.id || this.lastResult?.battle === b.id) return;
    if (this.actsFor !== b.id) { this.actsFor = b.id; this.acts = []; this.waiting = []; this.holds.clear(); }
    const key = holdKey(act), at = this.tickNow?.() ?? null;
    if (key !== null) {
      this.holds.set(key, act);
      // Only the newest counts. (One that this page has shown already goes out as well: a short tap is a short tap for everybody.)
      const old = this.acts.filter(a => holdKey(a.act) === key && (a.wait === null || a.wait.at === at));
      if (old.length > 0) { this.acts = this.acts.filter(a => !old.includes(a)); this.waiting = this.waiting.filter(w => !old.some(a => a.wait === w)); }
    }
    if (this.acts.length < LIVE_WAITING_MAX) {
      const wait = at === null ? null : { n: 0, at, act };
      this.acts.push({ act, wait });
      // (A host that says nothing any more: what is oldest will not count.)
      if (wait && this.waiting.push(wait) > 2 * LIVE_WAITING_MAX) { this.waiting.shift(); this.overruled++; }
    }
    this.sendActs();
  }

  /** Nothing that waits will be dealt with any more: the link or the host is another one. */
  private forgetActs(): void {
    if (this.waiting.length > 0) this.overruled++;
    this.waiting = [];
    this.acts = [];
  }

  /** From time to time, while nothing is done: whether this page is early enough. */
  askEarly(): void {
    const b = this.room?.battle, now = this.tickNow?.() ?? null;
    if (!b || now === null || this.status !== 'joined' || !this.conn.open || this.acts.length > 0 || this.sched.now() - this.lastActAt < ASK_EVERY_MS) return;
    this.lastActAt = this.sched.now();
    this.conn.send({ t: 'live', battle: b.id, acts: [], ask: { now, from: this.nextAct, at: [] } } satisfies ClientMsg);
  }

  /** The host's word about our acts: up to number `last` they are in the list (`inputs`) with these ticks, or nowhere. */
  private dealtWith(last: number, inputs: readonly { tick: number; seat: number }[]): void {
    if (last < this.firstAct || last >= this.nextAct) return;
    const done = this.waiting.filter(w => w.n > 0 && w.n <= last);
    if (done.length === 0) return;
    this.waiting = this.waiting.filter(w => !done.includes(w));
    const ticks = inputs.filter(i => i.seat === this.seat);
    if (ticks.length !== done.length || done.some((w, i) => w.at !== ticks[i]!.tick)) this.overruled++;
  }

  /** The player does nothing more in this battle, so nobody has to wait for them. */
  giveUpActing(battle: string): void {
    if (this.gaveUp === battle || this.seat === null) return;
    this.gaveUp = battle;
    if (this.status === 'joined' && this.conn.open) this.conn.send({ t: 'quiet', battle } satisfies ClientMsg);
  }

  private sendActs(): void {
    const r = this.room;
    if (this.actTimer !== null || this.acts.length === 0 || !r?.match) return;
    const wait = this.lastActAt + LIVE_SEND_MS[r.match.live ? 'live' : 'planned'] - this.sched.now();
    if (wait > 0) { this.actTimer = this.sched.setTimeout(() => { this.actTimer = null; this.sendActs(); }, wait); return; }
    const acts = this.acts.splice(0, LIVE_BATCH_MAX);
    // Not connected: what happens once is lost, what is held is said again after the welcome.
    if (this.status !== 'joined' || !this.conn.open || r.battle?.id !== this.actsFor) { this.forgetActs(); return; }
    this.lastActAt = this.sched.now();
    // (All of a battle are made ahead, or none. Before the first of a planned battle there may be one that was not.)
    let ask: LiveAsk | undefined;
    if (acts.every(a => a.wait !== null)) {
      ask = { now: this.tickNow?.() ?? acts.at(-1)!.wait!.at, from: this.nextAct, at: acts.map(a => a.wait!.at) };
      for (const a of acts) a.wait!.n = this.nextAct++;
    } else this.waiting = this.waiting.filter(w => !acts.some(a => a.wait === w));
    this.conn.send({ t: 'live', battle: r.battle!.id, acts: acts.map(a => a.act), ...(ask ? { ask } : {}) } satisfies ClientMsg);
    this.sendActs();
  }

  // --- Battles --------------------------------------------------------------------------

  /** This browser has run `battle` to its end: the host hears the hash of `state`. */
  reportResult(battle: string, state: MatchState, ticks: number): void {
    this.lastResult = { battle, hash: this.rules.hashState(state), ticks, state };
    // (First the host session on this page, if there is one: it compares the others with this result.)
    for (const fn of [...this.resultListeners]) run('result listener', () => fn(battle, state, ticks));
    this.sayResult();
  }

  /** This browser cannot run `battle` to its end: it takes the host's result. */
  skipBattle(battle: string): void {
    this.lastResult = { battle, hash: null, ticks: 0, state: null };
    this.sayResult();
  }

  private sayResult(): void {
    const last = this.lastResult;
    if (!last || this.status !== 'joined' || this.seat === null) return;
    void this.command({ t: 'result', battle: last.battle, hash: last.hash, ticks: last.ticks });
  }

  /** Hear this browser's own battle results as they are reported. */
  onResult(fn: (battle: string, state: MatchState, ticks: number) => void): () => void {
    this.resultListeners.add(fn);
    return () => { this.resultListeners.delete(fn); };
  }

  // --- Chat (chat.ts) ---------------------------------------------------------------

  /**
   * Send a chat message to everyone in the room. Cleaned as the host cleans it. Until the room comes back from
   * the host it stands in `shownRoom` only, as one on the way. `toTeam`: only to our own team. See ChatSend.
   */
  sendChat(raw: string, toTeam = false): ChatSend {
    const text = cleanChatText(raw);
    return this.post(text, { t: 'chat', text }, toTeam);
  }

  /** The same with a phrase or an emoji, which is all a public room takes (phrases.ts). */
  say(say: SayId, toTeam = false): ChatSend { return this.post(sayText(say), { t: 'say', say }, toTeam); }

  private post(text: string, msg: { t: 'chat'; text: string } | { t: 'say'; say: SayId }, toTeam: boolean): ChatSend {
    if (!text || this.pub !== (msg.t === 'say')) return 'empty';
    if (this.status !== 'joined' || !this.conn.open) return 'offline';
    if (!this.chatLimit.take(this.clock())) return 'too-fast';
    const id = randomId();
    this.chatSent.set(id, text);
    const full = { ...msg, ...(toTeam ? { team: true as const } : {}), id } satisfies ClientMsg;
    this.conn.send(full);
    this.awaitAnswer(id);
    this.showEarly(id, full);
    return 'sent';
  }

  /** The link is gone, and with it the answers to these. `show`: they stay on show until the welcome (the page joins again by itself). */
  private cutChat(show: boolean): void {
    for (const [id, text] of this.chatSent) this.chatCut.set(id, { text, seat: this.seat });
    this.chatSent.clear();
    if (!show) for (const id of this.chatCut.keys()) this.ahead.drop(id); // (also of a link before this one)
  }

  /** After a welcome (`had`: the chat before it), or when there will be none: the texts the host never got go back to the player. */
  private chatAfterLink(had: readonly ChatEntry[], now: readonly ChatEntry[]): void {
    const news = now.filter(e => !had.some(o => o.id === e.id && o.at === e.at));
    const back: string[] = [];
    for (const [id, { text, seat }] of this.chatCut) {
      this.ahead.drop(id);
      const i = news.findIndex(e => e.text === text && e.seat === seat);
      if (i >= 0) this.ownChat.add(news.splice(i, 1)[0]!.id); else back.push(text);
    }
    this.chatCut.clear();
    if (back.length > 0) this.chatRefused('CLOSED', back.join(' '));
  }

  private chatRefused(code: string, text: string): void {
    for (const fn of [...this.chatRefusedListeners]) run('chat listener', () => fn({ code, text }));
  }

  /** Chat messages of ours the host refused (too fast, or no longer in the room), or that were lost with the link (CLOSED): they were not kept. */
  onChatRefused(fn: (r: ChatRefusal) => void): () => void {
    this.chatRefusedListeners.add(fn);
    return () => { this.chatRefusedListeners.delete(fn); };
  }

  // --- Commands --------------------------------------------------------------------

  setColor(color: SeatColor): Promise<ActResult> { return this.command({ t: 'color', color }); }
  /** Lobby: another name for the own seat. The host may add a number, if somebody has it already. */
  setName(name: string): Promise<ActResult> { this.name = name; return this.command({ t: 'name', name }); }
  /** Lobby, with teams: the host moves any seat, a player their own. */
  setTeam(seat: number, team: Team): Promise<ActResult> { return this.command({ t: 'team', seat, team }); }
  sync(): Promise<ActResult> { return this.command({ t: 'sync' }); }
  configure(settings: Partial<RoomSettings>): Promise<ActResult> { return this.command({ t: 'cfg', settings }); }
  setSeat(index: number, kind: 'bot' | 'open', botId?: BotLevel): Promise<ActResult> {
    return this.command(botId === undefined ? { t: 'setSeat', index, kind } : { t: 'setSeat', index, kind, botId });
  }
  start(): Promise<ActResult> { return this.command({ t: 'start' }); }
  /** Host only, after a finished match: back to the lobby of this room. */
  again(): Promise<ActResult> { return this.command({ t: 'again' }); }
  assign(waitingId: string, seat: number): Promise<ActResult> { return this.command({ t: 'assign', waitingId, seat }); }
  /** The host may set any player's seat; a player may only take their own seat back from the bot. */
  setAutopilot(seat: number, on: boolean): Promise<ActResult> { return this.command({ t: 'autopilot', seat, on }); }
  kick(seat: number): Promise<ActResult> { return this.command({ t: 'kick', seat }); }
  /** A knocked-out player's bet on who wins the match. */
  bet(on: number): Promise<ActResult> { return this.command({ t: 'bet', on }); }
  /** Host only: the level of the bot playing, or about to play, a seat. */
  setBotLevel(seat: number, botId: BotLevel): Promise<ActResult> { return this.command({ t: 'botLevel', seat, botId }); }

  private command(msg: DistributiveOmit<CommandMsg, 'id'>): Promise<ActResult> {
    if (this.status === 'closed' || !this.conn.open) return Promise.resolve(closedError('Not connected to the host.'));
    const id = randomId();
    const full = { ...msg, id } as ClientMsg;
    const answer = new Promise<ActResult>(done => {
      this.commands.set(id, { msg: full, on: this.conn, done });
      this.conn.send(full);
      this.awaitAnswer(id);
    });
    this.showEarly(id, full);
    return answer;
  }

  // --- Inbound ---------------------------------------------------------------------

  private onMessage(raw: unknown): void {
    if (this.status === 'closed') return;
    const msg: HostMsg | null = parseHostMsg(raw);
    if (!msg) return;
    switch (msg.t) {
      case 'welcome':
        if (!this.onWelcome(msg)) return;
        break;
      case 'room': {
        this.answered(msg.re ?? null);
        const room = acceptRoom(msg.room, this.own, this.pub);
        if (!room) return;
        // (The acts of the battle come by themselves; the room is sent without them.)
        if (room.battle && room.battle.id === this.room?.battle?.id) room.battle.live = this.room.battle.live;
        this.clockStopped = msg.clockStopped === true;
        const before = this.seat === null ? undefined : this.room?.seats[this.seat];
        this.setRoom(room, msg.now, msg.re ?? null);
        if (this.seat !== null && room.seats[this.seat]?.autopilot) this.forgetActs();
        // The host gave our seat to a bot and back: our plan went when the bot came, and so did Ready.
        if (before?.autopilot && this.seat !== null && !room.seats[this.seat]?.autopilot) {
          if (this.mine) this.mine.ready = false;
          this.resendOwn();
        }
        break;
      }
      case 'ok':
        this.answered(msg.re);
        this.finishCommand(msg.re, { ok: true });
        break;
      case 'nope':
        this.answered(msg.id);
        if (msg.id === null) break;
        if (this.chatSent.has(msg.id)) {
          const text = this.chatSent.get(msg.id)!;
          this.chatSent.delete(msg.id);
          this.ahead.drop(msg.id);
          this.chatRefused(msg.error.code, text);
        } else this.finishCommand(msg.id, { ok: false, error: { code: msg.error.code, message: this.pub && !this.local ? refusalText(msg.error.code) : msg.error.message } });
        break;
      case 'closed':
        // A deliberate end (full, kicked, replaced, ...): not a lost host.
        this.close(msg.why, msg.why === 'version' ? msg.app ?? null : null);
        break;
      case 'hostAway':
        this.hostHidden = msg.hidden;
        this.hostLeavingAt = msg.leaving ? this.hostLeavingAt ?? this.sched.now() : null;
        break;
      case 'live': {
        // Not worth a redraw: the runner of the battle looks for itself.
        const b = this.room?.battle;
        if (!b || b.id !== msg.battle) return;
        const seats = this.room!.seats.length;
        for (const [seat, last, early] of msg.seen ?? []) if (seat === this.seat) { this.dealtWith(last, msg.inputs); this.onEarly?.(early); }
        if (this.local) return; // (the host session is on this page: its own list is the one that counts)
        for (const i of msg.inputs) if (i.seat >= 0 && i.seat < seats && i.tick >= (b.live.at(-1)?.tick ?? 0)) b.live.push(i);
        this.liveHeard.count++;
        this.liveHeard.upTo = Math.max(this.liveHeard.upTo, msg.upTo);
        return;
      }
      case 'fix':
        if (!this.room || !isMatchState(msg.state, this.room.seats.length, this.own)) return;
        this.fixed = { battle: msg.battle, state: msg.state };
        break;
    }
    this.emit();
  }

  /** The host let us in. False when what it sent cannot be used. */
  private onWelcome(msg: Extract<HostMsg, { t: 'welcome' }>): boolean {
    // A host of another build (it should have refused us): do not play with it.
    if (typeof msg.app === 'string' && !sameBuild(msg.app, this.app)) {
      this.close('version', msg.app);
      if (this.conn.open) this.conn.close();
      return true;
    }
    const room = acceptRoom(msg.room, this.own, this.pub);
    if (!room || (msg.seat !== null && (msg.seat < 0 || msg.seat >= room.seats.length))) return false;
    // Back in the lobby as a newcomer (its own seat was not kept for it): the page says so once.
    if (msg.newSeat === true && this.seat !== null && room.phase === 'lobby') this.rejoinedFresh = true;
    this.seat = msg.seat;
    this.status = 'joined';
    this.joins++;
    this.welcomed = true;
    this.hostHidden = msg.hostHidden === true;
    this.hostLeavingAt = null;
    // After joining again quietly: the old link goes now (the host has already replaced it), and
    // what never got an answer is sent again when it only sets a value; anything else fails.
    if (this.abandoned) { const old = this.abandoned; this.abandoned = null; if (old.open) old.close(); }
    for (const [id, sent] of [...this.commands]) {
      if (sent.on === this.conn) continue; // sent on this link: its answer comes
      if (RESENDABLE.has(sent.msg.t)) {
        sent.on = this.conn;
        this.conn.send(sent.msg);
        this.awaitAnswer(id);
      } else this.finishCommand(id, closedError('Not connected to the host.'));
    }
    this.clockStopped = msg.clockStopped === true;
    const had = this.room?.chat ?? [];
    this.setRoom(room, msg.now, null);
    this.chatAfterLink(had, room.chat);
    // A page that was reloaded gets its player's plan back from the host.
    const d = msg.draft;
    if (d && !this.currentPlan() && this.seat !== null && d.round === room.match?.round && isPlanShape(d.plan)) {
      this.mine = { match: room.match.seed, round: d.round, plan: d.plan, seat: this.seat, ready: room.seats[this.seat]!.ready };
      this.draftState = 'kept';
      this.draftError = null;
    } else this.resendOwn();
    return true;
  }

  private setRoom(room: Room, hostNow: number, re: string | null): void {
    if (this.room && room.gen !== this.room.gen) this.ownChat.clear();
    if (room.battle?.id !== this.room?.battle?.id) { this.liveHeard.count = 0; this.liveHeard.upTo = -1; this.waiting = []; this.acts = []; }
    this.room = room;
    this.offset = hostNow - this.clock();
    this.frozenNow = hostNow;
    if (this.mine && !this.currentPlan()) {
      this.mine = null;
      this.draftState = 'none';
      this.draftError = null;
      this.stopDraftTimer();
    }
    if (re === null) return;
    this.finishCommand(re, { ok: true });
    if (this.chatSent.delete(re)) {
      this.ahead.drop(re);
      const own = room.chat[room.chat.length - 1];
      if (own) this.ownChat.add(own.id);
    }
  }

  /** The host turned us away or ended the room. */
  private close(why: ClosedWhy, hostApp: string | null): void {
    this.status = 'closed';
    this.closedWhy = why;
    this.hostApp = this.pub ? plainVersion(hostApp) : hostApp;
    this.stopAnswerClock();
    this.stopDraftTimer();
    this.unanswered.clear();
    this.failAll(`The room closed (${why}).`);
    this.cutChat(false);
    this.chatAfterLink([], []);
  }

  private onConnClose(): void {
    if (this.status === 'closed') return;
    this.status = 'connecting';
    // Nothing sent on the closed link will be answered; the reconnect has its own way back.
    this.unanswered.clear();
    this.stopAnswerClock();
    this.stopDraftTimer();
    this.welcomed = false;
    this.forgetActs();
    this.failAll('Lost the connection to the host.');
    this.cutChat(false);
    for (const fn of [...this.hostLost]) fn();
    this.emit();
  }

  private finishCommand(id: string, r: ActResult): void {
    const c = this.commands.get(id);
    if (!c) return;
    this.commands.delete(id);
    this.ahead.drop(id);
    c.done(r);
  }

  private failAll(message: string): void {
    for (const id of [...this.commands.keys()]) this.finishCommand(id, closedError(message));
  }

  private emit(): void {
    for (const fn of [...this.listeners]) fn();
  }
}

/** Call a listener; one that throws must not stop the session. */
function run(what: string, fn: () => void): void {
  try { fn(); } catch (e) {
    // eslint-disable-next-line no-console
    console.error(`ClientSession: a ${what} failed`, e);
  }
}

/** Turn this client's copy of the room into the new host (when the old host is gone). */
export function promoteToHost(
  room: Room,
  mySeat: number,
  opts: Omit<HostOptions, 'code' | 'room' | 'hostSeat' | 'hostName'> & { hostName?: string },
): HostSession {
  return new HostSession({ ...opts, code: room.code, hostName: opts.hostName ?? room.seats[mySeat]?.name ?? 'Host', room, hostSeat: mySeat });
}
