// The host session: owns the room, decides who may do what, keeps every player's plan to itself until
// all are in, sends the whole room to everyone after a change, and compares the browsers' results of
// each battle. What a plan or a battle means is the rules' business (rules.ts).

import type { Conn } from '../net/conn';
import type { LiveInput, MatchState, Plan } from '../sim/types';
import { TICK_RATE } from '../sim/types';
import { wonBy } from '../sim/teams';
import { DEFAULT_BOT_LEVEL, articled, botLabel, botName } from './botLevels';
import { BetBook } from './bets';
import { BotPlanner } from './botPlanner';
import type { BotSeat } from './botPlanner';
import { ChatRateLimit, TeamMail, appendChat, cleanChatName, cleanChatText, nextChatId, normalizeChat } from './chat';
import type { LiveDesk } from './battleRun';
import { LiveHost } from './liveHost';
import { isMapId } from './maps';
import { memoryPair } from './memoryConn';
import type { ClientMsg, ClosedWhy, HostMsg, OwnDraft, WireError } from './protocol';
import { PROTOCOL, parseClientMsg } from './protocol';
import type { BattleInfo, ChatEntry, Room, RoomSettings, Seat } from './room';
import {
  AWAY_GRACE_RANGE, MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, PLAN_TIMES, SEAT_COLORS, TEAM_NAMES, appendLog, battleWaitsFor, botRoleOf, cleanName, clipName, dealtTeam, defaultSettings, inMatch,
  isHumanControlled, newLobbyRoom, onlyHostPlays, openSeat, planTimeOf, planningWaitsFor, sameName, seatBotLevel, stillIn, teamSeats, withoutPause, isGravity, isPayout,
} from './room';
import type { BattleResult, GameRules } from './rules';
import { MAX_BATTLE_TICKS, runBattle } from './rules';
import type { Scheduler } from './scheduler';
import { cryptoUint32, randomId, realScheduler } from './scheduler';
import { isSay, sayText } from './phrases';
import type { SayId } from './phrases';
import { BARRED_MAX, cleanPublicName, plainVersion, seatMark } from './publicRoom';
import { dedupeName, firstOpenSeat, hasAwayHumanSeat, namesInUse, resizeSeats, unreadyOthers } from './seating';
import { sameBuild } from './versionText';
import { HostClock } from './wakeHold';
import type { Presence } from './wakeHold';

export interface HostOptions {
  code: string;
  hostName: string;
  hostToken: string;
  rules: GameRules;
  /** A take-over: this browser's copy of the room, which it now hosts. Without it, a new lobby. */
  room?: Room;
  /** Take-over: the new host's seat (otherwise found by `hostName`). */
  hostSeat?: number;
  /** Take-over while planning: what was left of the time limit on this browser's clock (ms). */
  planLeftMs?: number | null;
  /** Take-over in a battle: how long it has run (ms), by the old host's clock. Unknown: nobody acts live in it any more. */
  battleMs?: number | null;
  /** With `room`: a solo match kept on this device goes on (app/soloSave.ts). Nobody took anything over, so nothing is said. */
  kept?: boolean;
  /** A room for this mission of the campaign, for the host alone. There is no message that asks for one: it cannot come about in an online room. */
  mission?: string;
  /** A new room is a public one (publicRoom.ts). A room taken over stays what it was. */
  publicRoom?: boolean;
  scheduler?: Scheduler;
  /** Measures how long the bots think in one go; injectable for tests. */
  workClock?: () => number;
  /** uint32 seed source for a new match; injected so tests are deterministic. */
  randomSeed?: () => number;
  appVersion?: string;
}

/** Thrown when a HostSession cannot be built from its options. */
export class SessionError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'SessionError';
  }
}

/** One browser's battle that ended differently from the host's: everything needed to run it again. */
export interface DivergenceRecord {
  v: 1;
  app: string;
  /** Time of day (ms since epoch). */
  at: number;
  code: string;
  round: number;
  seat: number;
  name: string;
  before: MatchState;
  plans: (Plan | null)[];
  live: LiveInput[];
  hostHash: string;
  theirHash: string;
}

interface ConnInfo {
  token: string | null;     // null until `hello`
  seat: number | null;
  waitingId: string | null;
  name: string;             // the name given in `hello` (a waiting visitor's shown name may be de-duplicated)
  page: string | null;      // the page id given in `hello`, or null
  bye: boolean;             // said `bye`: leaving on purpose (a lobby seat opens at once)
  newSeat?: boolean;        // the next welcome seats a newcomer in a lobby seat that was open
}

interface Reply { conn: Conn; id: string | null }

/** A plan of the running round, and the device that wrote it. */
interface Draft extends OwnDraft { token: string }

/** A deliberate close waits this long so the `closed` message goes out first. */
const CLOSE_DELAY_MS = 50;
/** Most people waiting for a seat at once; more are told the room is full. */
export const MAX_WAITING = 8;
/**
 * In the lobby, a player's seat whose link closed is held this long for the same device (shown to
 * the others as not connected, name and Ready kept), so a phone switching to another app for a
 * moment keeps its seat. When it runs out the seat opens. In a match the away rules apply instead.
 */
export const LOBBY_HOLD_MS = 30_000;
/**
 * A player back from another browser (unknown device) may take, by name, a seat that still looks
 * connected once the host has heard nothing on its link for this long (see Conn.silentMs).
 */
export const NAME_TAKEOVER_SILENT_MS = 5000;
/** The next planning phase waits this long beyond the battle's length for the last reports. */
export const BATTLE_GRACE_MS = 10_000;
/** After a hand-over while planning, everyone has at least this long to come back and finish. */
export const HANDOVER_PLAN_MIN_MS = 30_000;
/** At the reveal the bots may think this long in one go; if that is not enough, it waits for them (botPlanner.ts). */
const REVEAL_WORK_MS = 30;
/** In a public room the host hears of a player with another version at most this often: anybody can knock there, as often as they like. */
export const VERSION_NOTICE_MS = 60_000;
/** Differences kept for the host to save. */
export const RECORDS_MAX = 5;
const TOKEN_MIN = 16;
const TOKEN_MAX = 64;

const err = (code: string, message: string): WireError => ({ code, message });
const ticksToMs = (ticks: number): number => Math.ceil((ticks * 1000) / TICK_RATE);

export class HostSession implements LiveDesk {
  room: Room;
  /** Battles that ended differently in another browser, newest last. */
  readonly records: DivergenceRecord[] = [];

  private readonly rules: GameRules;
  private readonly hostToken: string;
  /** This host's clock and timers, held for a moment after the page slept (wakeHold.ts). */
  private readonly wake: HostClock;
  /** The real clock (chat shows the time of day; the host clock stands still while held). */
  private readonly realClock: Scheduler;
  private readonly randomSeed: () => number;
  private readonly app: string;

  private readonly conns = new Map<Conn, ConnInfo>();
  private readonly seatConn = new Map<number, Conn>();
  private readonly tokens = new Map<string, number>();
  private readonly closing = new Set<Conn>();
  private readonly welcomes = new Set<Conn>();
  private readonly listeners = new Set<() => void>();

  /**
   * The plans of the running round, by seat. Kept out of the room, which everyone receives: before the
   * reveal nothing but Seat.ready may tell anyone about them.
   */
  private readonly drafts = new Map<number, Draft>();
  private readonly bets = new BetBook();
  /** The bots' plans for the running round: just as secret. */
  private readonly bots: BotPlanner;
  /** What is done by hand during a battle (liveHost.ts). */
  private readonly live: LiveHost;
  /** The planning time is over, and the reveal waits only for the bots. */
  private timeUp = false;
  /** The planning limit: its timer, the round it runs for, and whether it ran out with an awaited player away. */
  private planTimer: unknown = null;
  private planRound: number | null = null;
  private planWaitsForAway = false;
  private planLeftMs: number | null;

  /** This battle: the host's own result, the others' (hash, or null for skipped), its limit. */
  private own: BattleResult | null = null;
  private readonly reports = new Map<number, { hash: string | null; compared: boolean }>();
  /** The limit rests on the host's own result, not on what others said. */
  private lengthSure = false;
  private battleTimer: unknown = null;
  private battleTimerFor: string | null = null;
  /** While a solo battle stands still: how long it had run (ms) by the host's clock. */
  private stoodAt = 0;

  private readonly awayTimers = new Map<number, unknown>();
  /** In the lobby, the timer of each seat held for a player whose link closed (LOBBY_HOLD_MS). */
  private readonly holdTimers = new Map<number, unknown>();
  /** The host player's own links (connectLocal); any other link with the host's device token is refused. */
  private readonly localConns = new Set<Conn>();
  /**
   * Pages whose seat another page took over (the same device in another tab, or the same person from
   * another browser). Such a page is told it was replaced and never gets the seat back by itself,
   * only when its player chooses "play here" (hello `here`). Kept out of the room, like tokens.
   */
  private readonly displacedPages = new Map<string, ClosedWhy>();
  /**
   * Pages of players the host removed: such a page that reconnects by itself (it never heard it was
   * removed) is told again and gets no seat. The player may still join again from a fresh page:
   * removing is not a ban.
   */
  private readonly removedPages = new Set<string>();
  /** The page that last held each seat (kept after its link closes, so removing an away player sticks). */
  private readonly seatPages = new Map<number, string>();
  /** Seats whose player the host removed, until that player comes back (they count for no check: wakeHold.ts). */
  private readonly removedSeats = new Set<number>();
  /**
   * A seat the same person took over by name from another device (NAME_TAKEOVER_SILENT_MS): the
   * device token that held it before. Only that device's "play here" takes it back by its token.
   */
  private readonly nameTakenFrom = new Map<number, string>();
  private versionSaid = -Infinity;
  private readonly versionListeners = new Set<(r: { name: string; app: string | null }) => void>();
  /** Whether the host's page is hidden, as last told to the players (setHidden). */
  private hidden = false;
  /** With hidden: the page said goodbye (it is closing, or a phone puts it to sleep). */
  private leaving = false;
  /** See `isolated`. */
  private presence: Presence = { isolated: false, others: false, someoneAway: false };
  private readonly presenceListeners = new Set<(p: Presence) => void>();
  private leaseEvents: { seatLinkClosed(): void; needLease(forMove: boolean): void; activity(): void } | null = null;
  /** The match could move on but waits for the lease, which has been asked for (mayMoveOn). */
  private leaseAsked = false;
  /** Each connection's chat rate limit (chat.ts); kept out of the room, like tokens. */
  private readonly chatLimits = new Map<Conn, ChatRateLimit>();

  private readonly mail = new TeamMail();
  private waitingSeq = 0;
  private disposed = false;
  /** Broadcasts sent so far (guard() never rolls back past one). */
  private broadcasts = 0;

  constructor(opts: HostOptions) {
    this.rules = opts.rules;
    this.hostToken = opts.hostToken;
    this.realClock = opts.scheduler ?? realScheduler;
    this.bots = new BotPlanner(this.rules, this.realClock, opts.workClock ?? ((): number => performance.now()), complain, () => this.botsReady());
    this.wake = new HostClock(this.realClock);
    this.live = new LiveHost({
      rules: this.rules, now: (): number => this.wake.now(), timers: this.realClock, complain,
      // (This host's own page reads the acts straight from the room, see liveOf, and only needs to hear what became of its own.)
      // What became of somebody's acts is for that page alone.
      send: (msg): void => {
        const { seen, ...bare } = msg.t === 'live' ? msg : { ...msg, seen: undefined };
        for (const [conn, info] of this.conns) {
          if (info.token === null) continue;
          const own = seen?.filter(s => s[0] === info.seat) ?? [];
          if (own.length > 0) this.send(conn, { ...bare, seen: own } as HostMsg); else if (!this.localConns.has(conn)) this.send(conn, bare as HostMsg);
        }
      },
    });
    this.wake.onNeedLease = (): void => this.leaseEvents?.needLease(false);
    this.wake.onActivity = (): void => this.leaseEvents?.activity();
    this.wake.onRelease = (): void => { if (!this.disposed) this.guard(() => this.afterChange()); };
    // The clock stopped or runs again: everyone is told (their countdowns stand still meanwhile), and
    // when it runs again (after a stop of 5 s or more) the deadline the room shows has at least
    // AFTER_HOLD_MIN_MS left, raised at most once (wakeHold.ts).
    this.wake.onStop = (stopped, floorUntil, raised): void => {
      if (this.disposed) return;
      this.guard(() => {
        if (!stopped && floorUntil !== null) this.floorDeadline(floorUntil, raised);
        this.afterChange();
      });
    };
    this.randomSeed = opts.randomSeed ?? cryptoUint32;
    this.app = opts.appVersion ?? 'dev';
    this.planLeftMs = opts.planLeftMs ?? null;
    const hostName = clipName(opts.hostName);

    if (opts.mission !== undefined) {
      this.room = this.missionRoom(opts.mission, opts.code, hostName);
      this.tokens.set(opts.hostToken, 0);
      return;
    }
    if (!opts.room) {
      this.room = opts.publicRoom ? { ...newLobbyRoom(opts.code, cleanPublicName(hostName) || 'Host'), public: true, barred: [] } : newLobbyRoom(opts.code, hostName);
      this.tokens.set(opts.hostToken, 0);
      this.setMark(0, opts.hostToken);
      return;
    }

    // Taking over from a host that is gone. The plans of a round being planned went with it: every
    // client sends its own again (so nobody counts as ready until then), and the old host's seat falls
    // under the away rules. In a battle everyone has all plans already; the reports start afresh.
    const base = opts.room;
    const hostSeat = opts.hostSeat ?? base.seats.find(s => s.kind === 'human' && sameName(s.name, hostName))?.index;
    if (hostSeat === undefined || base.seats[hostSeat]?.kind !== 'human') {
      throw new SessionError('SEAT_REQUIRED', 'That is not a player seat of this room.');
    }
    const now = this.wake.now();
    const away = inMatch(base) ? now : null;
    const seats = base.seats.map((s): Seat => {
      const ready = base.phase === 'planning' ? false : s.ready;
      if (s.kind !== 'human') return s;
      if (s.index === hostSeat) return { ...s, ready, connected: true, awaySince: null, autopilot: false, botId: null };
      return { ...s, ready, connected: false, awaySince: s.connected ? away : (s.awaySince ?? away) };
    });
    this.room = {
      ...withoutPause(base), code: opts.code, seats, hostSeat, waiting: [], deadline: null, chat: normalizeChat(base.chat, base.seats.length, base.public),
      // The battle goes on at the tick it has reached, with the acts this browser knows.
      battle: base.battle ? { ...base.battle, at: now - Math.max(0, opts.battleMs ?? 0), live: [...base.battle.live], done: [] } : null,
      // Every take-over starts a new host generation, so rooms of the old host and of the new one can
      // be told apart.
      gen: base.gen + 1,
    };
    this.tokens.set(opts.hostToken, hostSeat);
    this.setMark(hostSeat, opts.hostToken);
    // (The host before may have barred whoever would follow: then nobody could host the room.)
    const own = this.room.public ? seatMark(opts.hostToken) : null;
    if (own !== null && this.room.barred?.includes(own)) this.room = { ...this.room, barred: this.room.barred.filter(m => m !== own) };
    if (!opts.kept) this.note(hostSeat, `${this.seatName(hostSeat)} took over as host.`);
    for (const s of this.room.seats) if (s.kind === 'human' && !s.connected) this.armAway(s.index);
    this.mail.taken(this.room, hostSeat);
    this.live.follow(this.room, opts.battleMs == null ? 'unknown' : 'known');
    this.afterChange();
  }

  // --- Public surface ------------------------------------------------------------

  /** A client connected. */
  accept(conn: Conn): void {
    if (this.disposed) { conn.close(); return; }
    this.conns.set(conn, { token: null, seat: null, waitingId: null, name: '', page: null, bye: false });
    conn.onmessage = (m): void => this.onMessage(conn, m);
    conn.onclose = (): void => this.guard(() => this.onClose(conn));
  }

  /** The client end of an in-process pair, for the host player's own ClientSession. */
  connectLocal(): Conn {
    const [hostEnd, clientEnd] = memoryPair();
    this.localConns.add(hostEnd);
    this.accept(hostEnd);
    return clientEnd;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  /**
   * Someone was turned away because their page runs another build of the game (`app` null: it did not
   * say which). The host's interface says who must refresh.
   */
  onVersionRefused(fn: (r: { name: string; app: string | null }) => void): () => void {
    this.versionListeners.add(fn);
    return () => { this.versionListeners.delete(fn); };
  }

  /**
   * The matchmaking service has accepted this host again after its page slept: timers held since it
   * woke (wakeHold.ts) run now instead of after WAKE_HOLD_MAX_MS.
   */
  regained(): void {
    if (!this.disposed) this.wake.release();
  }

  /** True while this host holds its timers (after waking, or isolated without a lease: wakeHold.ts). */
  get wakingUp(): boolean {
    return this.wake.held;
  }

  /**
   * From now on this host moves the match on while isolated only with a lease (wakeHold.ts): the online
   * room calls this for every host it runs. A session alone (tests) does without.
   */
  enableLease(): void {
    this.wake.enableLease();
    this.updatePresence(true);
  }

  /** The lease now runs until `until` on the real clock (-Infinity: none); see wakeHold.ts HostGuard. */
  setLease(until: number): void {
    if (this.disposed) return;
    this.wake.setLease(until);
    if (this.leaseAsked && !this.wake.leaseMissing && !this.wake.stopped) this.guard(() => this.afterChange());
  }

  /** Evidence of trouble from the guard (wakeHold.ts): while isolated, the host clock stops. */
  setClockStopped(stopped: boolean): void {
    if (!this.disposed) this.wake.setStopped(stopped);
  }

  /** True while the host clock stands still (the room is sent with `clockStopped`). */
  get clockStopped(): boolean {
    return this.wake.stopped;
  }

  /**
   * Isolated: a person other than the host has a seat (present, held, away or played by a bot for
   * them), and no seated player's link is alive. A room whose other seats are all plain bots never is.
   */
  get isolated(): boolean {
    return this.presence.isolated;
  }

  /** True while the match may not move on: isolated without a lease. */
  get waitingForLease(): boolean {
    return this.wake.leaseMissing;
  }

  /** Hear the presence picture (isolated, others, someone away) whenever it changes. */
  onPresence(fn: (p: Presence) => void): () => void {
    this.presenceListeners.add(fn);
    return () => { this.presenceListeners.delete(fn); };
  }

  /**
   * Hear what the guard (wakeHold.ts) needs: a seated person's link closed, a timer or the next step of
   * the match needs the lease (forMove: a step), the host is playing (activity).
   */
  onLeaseEvents(fns: { seatLinkClosed(): void; needLease(forMove: boolean): void; activity(): void }): () => void {
    this.leaseEvents = fns;
    return () => { if (this.leaseEvents === fns) this.leaseEvents = null; };
  }

  /**
   * The host's page was hidden (a phone locked or switched apps) or shown again: the players are
   * told, so that if they lose the host they wait longer for it before anyone takes over. `leaving`:
   * the page says goodbye; it is probably gone, and they wait only a few seconds.
   */
  setHidden(hidden: boolean, leaving = false): void {
    if (this.disposed || (hidden === this.hidden && leaving === this.leaving)) return;
    this.hidden = hidden;
    this.leaving = leaving;
    this.live.setHidden(hidden);
    for (const [conn, info] of this.conns) {
      if (info.token !== null && !this.localConns.has(conn)) this.send(conn, { t: 'hostAway', hidden, ...(leaving ? { leaving: true as const } : {}) });
    }
  }

  /**
   * Pause or resume a solo match. A call of the host's own page, never a message: only a match whose one
   * person is the host may stand still, and only while its planning time or a battle runs (nothing else is
   * lost by waiting). Resumed, the planning time starts again in full; a battle goes on from the tick it had
   * reached, which is done by moving its start. True when it changed something.
   */
  setPaused(on: boolean): boolean {
    const r = this.room;
    if (this.disposed || on === (r.paused === true)) return false;
    const b = r.battle;
    if (on && (!onlyHostPlays(r) || !(b || (r.phase === 'planning' && r.deadline !== null)))) return false;
    this.guard(() => {
      if (b) { this.standBattle(b, on); this.afterChange(); return; }
      this.clearPlanTimer();
      this.room = on ? { ...r, paused: true, deadline: null } : withoutPause(r);
      this.afterChange();
    });
    return true;
  }

  // Missions of the campaign: calls of the host's own page, never messages.

  /** The room of a mission: the player in seat 0, everybody else played by the mind the mission gives them, and no limit to the building. */
  private missionRoom(id: string, code: string, player: string, tries = 1): Room {
    const { createMission, missionNames } = this.rules;
    if (!createMission) throw new SessionError('NO_MISSION', 'These rules have no missions.');
    const match = { ...createMission(id), round: tries }, names = missionNames?.(match) ?? [], n = match.rigs.length;
    const settings: RoomSettings = { ...defaultSettings(), playerCount: n, map: match.map, planMs: 0, teams: true, live: true };
    const seats = match.rigs.map((_, i): Seat => {
      const seat = openSeat(i, SEAT_COLORS[i]!, match.teams?.[i] === 1 ? 1 : 0);
      return i === 0 ? { ...seat, kind: 'human', name: player, connected: true } : { ...seat, kind: 'bot', botId: DEFAULT_BOT_LEVEL, name: clipName(names[i], `Rig ${i + 1}`) };
    });
    return { ...newLobbyRoom(code, player, settings), phase: 'planning', seats, match };
  }

  /** From one mission to the next in the same room. */
  playMission(id: string): boolean {
    const r = this.room;
    if (this.disposed || r.match?.mission === undefined) return false;
    const next = this.missionRoom(id, r.code, r.seats[0]!.name, r.match.round + 1);
    this.guard(() => {
      this.dropBattle();
      this.clearPlanTimer();
      this.drafts.clear();
      this.room = { ...next, gen: r.gen, log: r.log };
      this.afterChange();
    });
    return true;
  }

  /** The running try at a mission is given up: back to building at once, in the same world. */
  retryMission(): boolean {
    const { match, battle } = this.room;
    if (this.disposed || match?.mission === undefined || !battle) return false;
    const next: MatchState = { ...match, round: match.round + 1 };
    delete next.last;
    this.guard(() => {
      this.dropBattle();
      this.room = withoutPause(this.room);
      this.beginPlanning(next);
      this.afterChange();
    });
    return true;
  }

  /** Nothing of the running battle counts any more. */
  private dropBattle(): void {
    this.wake.clearTimeout(this.battleTimer);
    this.battleTimer = null;
    this.battleTimerFor = null;
    this.own = null;
    this.reports.clear();
  }

  /** A solo battle stands still, or goes on where it was (setPaused). */
  private standBattle(b: BattleInfo, on: boolean): void {
    const r = this.room, now = this.wake.now();
    if (on) {
      // (No limit may run out meanwhile. A page that was behind, and is stopped now, does not have to catch up later.)
      this.wake.clearTimeout(this.battleTimer);
      this.battleTimer = null;
      this.stoodAt = Math.min(now - b.at, ticksToMs(this.live.reached + b.lag + 1));
      this.room = { ...r, paused: true, deadline: null };
      return;
    }
    this.room = { ...withoutPause(r), battle: { ...b, at: now - this.stoodAt } };
    this.armBattleTimer(b.id, ticksToMs(MAX_BATTLE_TICKS) + BATTLE_GRACE_MS - this.stoodAt);
    if (this.own) this.setBattleLength(this.own.ticks);
  }

  /**
   * The battle as the host's own page ran it: the result every other browser's is compared with. A
   * host whose page has not finished runs the battle itself, unseen, when it is needed (ownResult).
   */
  battleRan(battle: string, state: MatchState, ticks: number): void {
    if (this.disposed || this.room.battle?.id !== battle || this.own) return;
    this.guard(() => {
      const copy = JSON.parse(JSON.stringify(state)) as MatchState;
      this.own = { state: copy, hash: this.rules.hashState(copy), ticks };
      this.setBattleLength(ticks);
      this.compareReports();
      this.afterChange();
    });
  }

  // The battle on the host's own page (battleRun.ts LiveDesk).

  liveOf(battle: string): readonly LiveInput[] | null {
    const b = this.room.battle;
    if (this.disposed || b?.id !== battle) return null;
    this.live.ready();
    return b.live;
  }
  get liveFree(): boolean { return this.live.free; }
  ranTo(battle: unknown, ticks: number): void { this.live.ranTo(battle, ticks); }
  flushLive(): void { this.live.flush(); }

  /** Stop everything. With `notify`, clients are told the room ended; otherwise they just lose the host. */
  dispose(opts: { notify?: boolean } = {}): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const h of [this.planTimer, this.battleTimer, ...this.awayTimers.values(), ...this.holdTimers.values()]) this.wake.clearTimeout(h);
    this.awayTimers.clear();
    this.holdTimers.clear();
    this.drafts.clear();
    this.bots.stop();
    this.live.stop();
    this.versionListeners.clear();
    this.presenceListeners.clear();
    this.leaseEvents = null;
    this.wake.dispose(); // timers held after a sleep never run (wakeHold.ts)
    for (const conn of [...this.conns.keys()]) {
      if (opts.notify) this.send(conn, { t: 'closed', why: 'ended' });
      conn.close();
    }
    for (const conn of this.closing) conn.close();
    this.closing.clear();
    this.conns.clear();
    this.listeners.clear();
  }

  // --- Safety net --------------------------------------------------------------------

  /** Run `fn`; an unexpected exception restores the room, is logged, and is answered with INTERNAL. */
  private guard(fn: () => void, reply?: Reply): void {
    const snapshot = this.room;
    const broadcasts = this.broadcasts;
    try {
      fn();
    } catch (e) {
      // What was already sent to everyone stands; otherwise the host goes back to where it was.
      if (this.broadcasts === broadcasts) this.room = snapshot;
      this.welcomes.clear();
      complain('unexpected error', e);
      if (reply) this.nope(reply.conn, reply.id, err('INTERNAL', 'The host hit an unexpected error; nothing changed.'));
    }
  }

  private timer(fn: () => void, ms: number): unknown {
    return this.wake.setTimeout(() => { if (!this.disposed) this.guard(fn); }, ms);
  }

  /** A timer that is a deadline (wakeHold.ts HostClock.markDeadline): the floor after a stop may raise it once. */
  private deadline(fn: () => void, ms: number): unknown {
    const h = this.timer(fn, ms);
    this.wake.markDeadline(h);
    return h;
  }

  /** After a stop of the clock: a deadline the floor raised comes due at `until` (host clock); the room shows it so. */
  private floorDeadline(until: number, raised: ReadonlySet<unknown>): void {
    const running = this.room.phase === 'battle' ? this.battleTimer : this.planTimer;
    if (this.room.deadline !== null && running !== null && raised.has(running)) this.room = { ...this.room, deadline: until };
  }

  /** Recompute the presence picture (on every link opened, hello, close and room change). */
  private updatePresence(force = false): void {
    const r = this.room;
    // A seat whose player the host removed counts for neither (its player may come back with "Join
    // again", but its page never takes over as host, so no second match can start from it).
    const person = (s: Seat): boolean => s.kind === 'human' && s.index !== r.hostSeat && !this.removedSeats.has(s.index);
    const others = r.seats.some(person);
    // Only seated links count: a connection that never said hello proves nothing about the others.
    const live = [...this.seatConn.entries()].some(([seat, c]) => seat !== r.hostSeat && !this.localConns.has(c) && c.open);
    const someoneAway = r.seats.some(s => person(s) && !s.connected);
    const next: Presence = { isolated: others && !live, others, someoneAway };
    const prev = this.presence;
    if (!force && prev.isolated === next.isolated && prev.others === next.others && prev.someoneAway === next.someoneAway) return;
    this.presence = next;
    this.wake.setIsolated(next.isolated);
    for (const fn of [...this.presenceListeners]) {
      try { fn(next); } catch (e) { complain('a presence listener failed', e); }
    }
  }

  // --- Inbound -------------------------------------------------------------------

  private onMessage(conn: Conn, raw: unknown): void {
    if (this.disposed || !this.conns.has(conn)) return;
    const rawId = (raw as { id?: unknown } | null)?.id;
    const id = typeof rawId === 'string' ? rawId.slice(0, 64) : null;
    this.guard(() => this.handle(conn, raw, id), { conn, id });
  }

  private handle(conn: Conn, raw: unknown, rawId: string | null): void {
    const info = this.conns.get(conn);
    if (!info) return;
    const msg = parseClientMsg(raw);
    if (!msg) { this.nope(conn, rawId, err('BAD_MESSAGE', 'That message was not understood.')); return; }
    if (msg.t === 'hello') { this.onHello(conn, info, msg); return; }
    if (msg.t === 'bye') { info.bye = true; return; } // the link closes next; never answered
    const id = msg.id ?? null;
    if (info.token === null) { this.nope(conn, id, err('HELLO_FIRST', 'Say hello first.')); return; }

    if (msg.t === 'live' || msg.t === 'quiet') {
      const seat = info.seat;
      if (seat === null || this.seatConn.get(seat) !== conn) return;
      if (msg.t === 'live') this.live.person(seat, msg.battle, msg.acts, msg.ask); else this.live.giveUp(seat, msg.battle);
      return;
    }
    if (msg.t === 'chat' || msg.t === 'say') { this.onChat(conn, info, msg.t === 'say' ? msg.say : msg.text, msg.team === true, id, msg.t === 'say'); return; }
    if (msg.t === 'sync') { this.sendRoom(conn, id); return; }
    if (msg.t === 'draft') {
      const refusal = this.takeDraft(conn, info, msg.round, msg.plan);
      if (refusal) this.nope(conn, id, refusal);
      else if (id !== null) this.send(conn, { t: 'ok', re: id }); // to the sender alone: nobody else learns the plan changed
      return;
    }
    if (msg.t === 'result') { this.onResult(conn, info, msg, id); return; }
    const refusal = this.command(conn, info, msg);
    if (refusal) this.nope(conn, id, refusal);
  }

  private onHello(conn: Conn, info: ConnInfo, msg: Extract<ClientMsg, { t: 'hello' }>): void {
    const pub = this.room.public === true, name = pub ? cleanPublicName(msg.name) || 'Player' : cleanName(msg.name);
    const lengthOk = msg.token.length >= TOKEN_MIN && msg.token.length <= TOKEN_MAX;
    // Removed from a public room: for good, also from a new page, and nothing this page says is looked at any more.
    if (pub && lengthOk && info.token === null && this.room.barred?.includes(seatMark(msg.token))) { this.closeWith(conn, 'kicked'); return; }
    // Another protocol or another build: the page does not play (each browser runs the battles itself,
    // so only equal builds agree). It is told the host's version; the host hears who must refresh.
    if (msg.v !== PROTOCOL || msg.app === undefined || !sameBuild(msg.app, this.app)) {
      this.closeWith(conn, 'version');
      const now = this.realClock.now();
      if (pub && now - this.versionSaid < VERSION_NOTICE_MS) return;
      this.versionSaid = now;
      // (A stranger's page may say anything about its version.)
      const app = pub ? plainVersion(msg.app ?? null) : msg.app ?? null;
      for (const fn of [...this.versionListeners]) {
        try { fn({ name: name || 'Someone', app }); } catch { /* the interface's problem */ }
      }
      return;
    }
    if (!lengthOk || name.length < 1 || name.length > NAME_MAX) {
      this.closeWith(conn, 'invalid');
      return;
    }
    if (info.token !== null) { this.welcomes.add(conn); this.afterChange(); return; } // repeated hello: re-welcome
    // Another tab of the host's own device (the host opened the invite link): the host already
    // plays on this device, so no second player is seated and the host's own page stays connected.
    // (A host player whose own link dropped comes back as before.)
    if (msg.token === this.hostToken && this.seatConn.has(this.room.hostSeat) && this.seatConn.get(this.room.hostSeat) !== conn) {
      this.closeWith(conn, 'host-device');
      return;
    }
    // A page whose seat another page took over does not take it back by itself (two pages of one
    // device would otherwise replace each other for ever); only when its player chose "play here".
    if (msg.page !== undefined && this.removedPages.has(msg.page)) { this.closeWith(conn, 'kicked'); return; }
    const displaced = msg.page !== undefined ? this.displacedPages.get(msg.page) : undefined;
    if (msg.page !== undefined && displaced !== undefined) {
      if (msg.here !== true) { this.closeWith(conn, displaced); return; }
      this.displacedPages.delete(msg.page);
    }

    const r = this.room;
    info.token = msg.token;
    info.name = name;
    info.page = msg.page ?? null;
    const seat = this.findSeat(msg.token, msg.seat, name, msg.here === true);
    if (seat === null) {
      // A few people may wait for a seat; more are turned away (the room is full).
      if (hasAwayHumanSeat(r) && r.waiting.length < MAX_WAITING) {
        const id = `w${++this.waitingSeq}`;
        info.waitingId = id;
        this.room = { ...r, waiting: [...r.waiting, { id, name: dedupeName(name, namesInUse(r)) }] };
        this.welcomes.add(conn);
        this.afterChange();
        return;
      }
      this.closeWith(conn, 'full');
      return;
    }
    // A lobby seat that was open: the page is seated as a newcomer (its own seat was not kept for
    // it, for example after the lobby's hold ran out); its welcome says so.
    info.newSeat = r.phase === 'lobby' && r.seats[seat]?.kind === 'open';
    this.attach(conn, info, seat, name);
    this.afterChange();
  }

  /**
   * The seat for a hello, in this order: (1) a known token; (2) the hinted seat, if it is an
   * away player seat with that name; (3) any away player seat with that name; (4) a seat with that
   * name whose link has been silent for NAME_TAKEOVER_SILENT_MS; (5) in the lobby, the first open
   * seat. The host's own seat is never taken by name. A player the host removed is not barred: they
   * come back like anyone returning (by token or by name).
   * In a public room anybody can call themselves anything: a seat is given back by its mark alone, and removed players are barred.
   */
  private findSeat(token: string, hint: number | undefined, name: string, playHere = false): number | null {
    const r = this.room;
    if (r.public) {
      const mark = seatMark(token), own = r.seats.find(s => s.kind === 'human' && s.mark === mark);
      return own ? own.index : r.phase === 'lobby' ? firstOpenSeat(r) : null;
    }
    const known = this.tokens.get(token);
    if (known !== undefined) {
      const s = r.seats[known];
      const holder = this.seatConn.get(known);
      const heldByOther = holder !== undefined && this.conns.get(holder)?.token !== token;
      if (s && !heldByOther && (s.kind === 'human' || (r.phase === 'lobby' && s.kind === 'open'))) return known;
      // "Play here" on a page whose seat the same person took over from another browser: this
      // device held the seat, and the seat still has the name it played under.
      if (s && heldByOther && playHere && s.kind === 'human' && sameName(s.name, name) && this.nameTakenFrom.get(known) === token) return known;
      if (token !== this.hostToken) this.tokens.delete(token);
    }
    const awayMatch = (i: number): boolean => {
      const s = r.seats[i];
      return !!s && s.kind === 'human' && !s.connected && i !== r.hostSeat && sameName(s.name, name);
    };
    if (hint !== undefined && awayMatch(hint)) return hint;
    const byName = r.seats.find(s => awayMatch(s.index));
    if (byName) return byName.index;
    // The same person back from another browser (another device token) while their old link still
    // looks open: a seat with their name whose link has been silent for a while. A link that still
    // beats is never taken, so two people of the same name keep their own seats.
    const silent = r.seats.find(s => {
      if (s.kind !== 'human' || !s.connected || s.index === r.hostSeat || !sameName(s.name, name)) return false;
      const holder = this.seatConn.get(s.index);
      return !!holder && !this.localConns.has(holder) && (holder.silentMs?.() ?? 0) >= NAME_TAKEOVER_SILENT_MS;
    });
    if (silent) return silent.index;
    return r.phase === 'lobby' ? firstOpenSeat(r) : null;
  }

  private onClose(conn: Conn): void {
    this.chatLimits.delete(conn);
    const info = this.conns.get(conn);
    this.conns.delete(conn);
    this.welcomes.delete(conn);
    if (!info || this.disposed) return;
    if (info.waitingId !== null) {
      const id = info.waitingId;
      this.room = { ...this.room, waiting: this.room.waiting.filter(w => w.id !== id) };
      this.afterChange();
      return;
    }
    if (info.seat === null || this.seatConn.get(info.seat) !== conn) return;
    this.seatConn.delete(info.seat);
    // (The guard checks the room code a little later: a player's link closing may mean ours is gone.)
    if (info.seat !== this.room.hostSeat) this.leaseEvents?.seatLinkClosed();
    this.markLeft(info.seat, info.bye);
    this.afterChange();
  }

  // --- Chat (chat.ts): to everyone or to one team, in every phase --------------------------

  /**
   * A chat message from `conn`. The sender is whoever holds the connection: a seated person (their
   * seat and its name) or a waiting visitor (no seat, their shown name); nothing in the message
   * says who it is from. Empty after cleaning: ignored without an answer. More than the rate limit
   * allows: refused (CHAT_TOO_FAST) and not kept. `toTeam`: kept here like the others, but sent only to
   * the sender's team (roomFor). `said`: `raw` is the id of a phrase or an emoji. That is all a public room takes, and no other room does.
   */
  private onChat(conn: Conn, info: ConnInfo, raw: string, toTeam: boolean, id: string | null, said = false): void {
    if (said !== (this.room.public === true)) { this.nope(conn, id, err('CHAT_KIND', said ? 'This room has a chat for typing.' : 'In a public room there are only phrases and emoji.')); return; }
    const say: SayId | undefined = said && isSay(raw) ? raw : undefined;
    const text = say === undefined ? cleanChatText(raw) : sayText(say);
    if (!text) return;
    const r = this.room;
    let sender: { seat: number | null; name: string } | null = null;
    if (info.seat !== null && this.seatConn.get(info.seat) === conn) {
      const s = r.seats[info.seat];
      if (s?.kind === 'human') sender = { seat: s.index, name: s.name || `Seat ${s.index + 1}` };
    } else if (info.waitingId !== null) {
      const w = r.waiting.find(x => x.id === info.waitingId);
      if (w) sender = { seat: null, name: w.name };
    }
    if (!sender) { this.nope(conn, id, err('NO_SEAT', 'You are not in this room.')); return; }
    if (toTeam && (!r.settings.teams || sender.seat === null)) { this.nope(conn, id, err('NO_TEAMS', 'There are no teams.')); return; }
    let limit = this.chatLimits.get(conn);
    if (!limit) { limit = new ChatRateLimit(); this.chatLimits.set(conn, limit); }
    const now = this.realClock.now(); // the time of day (the host clock stands still while held)
    if (!limit.take(now)) { this.nope(conn, id, err('CHAT_TOO_FAST', 'You are sending messages too quickly.')); return; }
    const name = cleanChatName(sender.name) || (sender.seat === null ? 'Guest' : `Seat ${sender.seat + 1}`);
    const entry: ChatEntry = { id: nextChatId(r.chat), seat: sender.seat, name, text, at: Math.round(now), ...(toTeam ? { team: r.seats[sender.seat!]!.team } : {}), ...(say === undefined ? {} : { say }) };
    this.room = { ...r, chat: appendChat(r.chat, entry) };
    this.mail.sent(this.room, entry);
    this.afterChange({ conn, id });
  }

  // --- Planning: the secret plans ------------------------------------------------------------

  /** Judge and keep a plan for the running round. Returns the reason when it is refused (the last good one stays). */
  private takeDraft(conn: Conn, info: ConnInfo, round: number | undefined, plan: Plan): WireError | null {
    const r = this.room;
    const seat = info.seat;
    if (seat === null || info.token === null || this.seatConn.get(seat) !== conn) return err('NO_SEAT', 'You do not have a seat.');
    if (r.phase !== 'planning' || !r.match) return err('NOT_PLANNING', 'Plans can only change while planning.');
    if (round !== r.match.round) return err('STALE_ROUND', 'That plan was for another round.');
    if (r.seats[seat]?.autopilot) return err('BOT_PLAYS', 'A bot plays your seat. Take it back first.');
    const checked = this.rules.checkPlan(r.match, seat, plan);
    if (!checked.ok) return err(checked.code, checked.message);
    this.drafts.set(seat, { round, plan: checked.value, token: info.token });
    if (this.localConns.has(conn)) this.leaseEvents?.activity();
    return null;
  }

  private onReady(conn: Conn, info: ConnInfo, msg: Extract<ClientMsg, { t: 'ready' }>): WireError | null {
    const r = this.room;
    const seat = info.seat === null ? undefined : r.seats[info.seat];
    if (!seat || seat.kind !== 'human') return err('NO_SEAT', 'You do not have a seat.');
    if (r.phase === 'planning' && r.match) {
      if (msg.round !== r.match.round) return err('STALE_ROUND', 'That was for another round.');
      if (!stillIn(r, seat.index)) return err('NOT_PLANNING', 'Your rig is out of the match.');
      if (r.paused) return err('PAUSED', 'The match is paused. Press Resume to play on.');
      if (msg.ready) {
        if (msg.plan) {
          const refusal = this.takeDraft(conn, info, msg.round, msg.plan);
          if (refusal) return refusal;
        } else if (!this.drafts.has(seat.index)) return err('NO_PLAN', 'There is no plan yet.');
      }
      if (this.localConns.has(conn)) this.leaseAsked = false; // the host's player acts: ask again at once if need be
    } else if (r.phase !== 'lobby') return err('NOT_PLANNING', 'It is too late to change that.');
    this.patchSeat(seat.index, { ready: msg.ready });
    return null;
  }

  /** The plan a seat goes into the battle with; null: the rig only stands there. */
  private planFor(seat: Seat, match: MatchState): Plan | null {
    if (!match.rigs[seat.index]?.alive) return null;
    // The last plan the player sent, ready or not, present or away: it is their own.
    const draft = this.drafts.get(seat.index);
    if (draft && draft.round === match.round) return draft.plan;
    return botRoleOf(this.room, seat) === null ? null : this.bots.planOf(seat.index);
  }

  /** The seats a bot has to plan for as things stand: bots, and players who are away and have sent no plan. */
  private botSeats(match: MatchState): BotSeat[] {
    return this.room.seats
      .filter(s => match.rigs[s.index]?.alive && botRoleOf(this.room, s) !== null && this.drafts.get(s.index)?.round !== match.round)
      .map(s => ({ seat: s.index, level: seatBotLevel(s) }));
  }

  /** The last bot has finished, and the reveal was waiting for it. */
  private botsReady(): void {
    if (this.disposed || this.room.phase !== 'planning') return;
    // Time that was up is a host timer again, which waits for a lease if need be (wakeHold.ts).
    if (this.timeUp) this.planTimer = this.timer(() => { this.planTimer = null; this.onPlanTimeout(); }, 0);
    else this.guard(() => this.afterChange());
  }

  /** All plans become public, in one message, and the battle begins. */
  private reveal(): void {
    const match = this.room.match!;
    this.bots.finish(match, this.botSeats(match), Infinity);
    const plans = this.room.seats.map(s => this.planFor(s, match));
    this.clearPlanTimer();
    this.drafts.clear();
    this.own = null;
    this.lengthSure = false;
    this.reports.clear();
    this.room = { ...this.room, phase: 'battle', deadline: null, battle: { id: randomId(), plans, at: this.wake.now(), live: [], lag: LiveHost.lagFor(this.room), done: [] } };
    // (A mission stands still until its player does something: `setPaused(false)` is the first move.)
    if (match.mission !== undefined) { this.standBattle(this.room.battle!, true); this.room = { ...this.room, waits: true }; }
  }

  private beginPlanning(match: MatchState): void {
    this.drafts.clear();
    this.clearPlanTimer();
    this.room = {
      ...this.room, phase: 'planning', match, battle: null, deadline: null, seats: this.room.seats.map(s => (s.ready ? { ...s, ready: false } : s)),
    };
  }

  /**
   * After a finished match: the lobby of the same room again. Everyone still there keeps seat, colour
   * and name, as do the bots; nobody is ready. A player whose link closed moments ago has their seat
   * held as in any lobby; the seat of anyone gone longer, or removed, opens.
   */
  private backToLobby(): void {
    const now = this.wake.now();
    for (const seat of [...this.awayTimers.keys()]) this.clearAway(seat);
    this.clearPlanTimer();
    this.drafts.clear();
    this.reports.clear();
    this.own = null;
    const held: number[] = [];
    const seats = this.room.seats.map((s): Seat => {
      if (s.kind !== 'human') return { ...s, ready: false };
      const back: Seat = { ...s, ready: false, autopilot: false, botId: null, awaySince: null };
      if (s.connected || s.index === this.room.hostSeat) return back;
      if (!s.autopilot && !this.removedSeats.has(s.index) && s.awaySince !== null && now - s.awaySince < LOBBY_HOLD_MS) {
        held.push(s.index);
        return back;
      }
      this.forgetSeatTokens(s.index);
      this.removedSeats.delete(s.index);
      return openSeat(s.index, s.color, s.team);
    });
    const room = { ...this.room };
    delete room.bets;
    this.bets.clear();
    this.room = { ...room, phase: 'lobby', match: null, battle: null, deadline: null, seats };
    for (const seat of held) this.armHold(seat);
    this.note(null, 'Back in the lobby for another match.');
    this.seatWaiting();
  }

  /**
   * Time is up. Under "wait", the reveal still waits for players who are away without having said they
   * are ready; when the last of them is back the time starts again (updateTimers).
   */
  private onPlanTimeout(): void {
    const r = this.room;
    if (r.phase !== 'planning') return;
    if (this.awaitedAway()) {
      this.planWaitsForAway = true;
      this.room = { ...r, deadline: null };
      this.afterChange();
      return;
    }
    if (this.bots.finish(r.match!, this.botSeats(r.match!), REVEAL_WORK_MS)) this.reveal();
    else this.timeUp = true;
    this.afterChange();
  }

  /** Under "wait": whether a player the reveal waits for is away. */
  private awaitedAway(): boolean {
    const r = this.room;
    return r.settings.awayPolicy === 'wait' && planningWaitsFor(r).some(i => !r.seats[i]!.connected);
  }

  // --- The battle: reports, comparison, the next round ---------------------------------------

  /** A browser has run this battle (or skipped it). A report for another battle changes nothing. */
  private onResult(conn: Conn, info: ConnInfo, msg: Extract<ClientMsg, { t: 'result' }>, id: string | null): void {
    const b = this.room.battle;
    const seat = info.seat;
    if (seat === null || this.seatConn.get(seat) !== conn || !b || b.id !== msg.battle) { this.sendRoom(conn, id); return; }
    this.reports.set(seat, { hash: msg.hash, compared: false });
    this.room = { ...this.room, battle: { ...b, done: [...b.done.filter(s => s !== seat), seat].sort((x, y) => x - y) } };
    // A page that could not run the battle says nothing about its length, and the others' word counts for at
    // least the full time: nobody can cut the battle short for everybody else.
    if (this.own) this.setBattleLength(this.own.ticks);
    else if (msg.hash !== null) this.setBattleLength(Math.min(MAX_BATTLE_TICKS, Math.max(msg.ticks, this.rules.combatTicks(this.room.match!))));
    this.compareReports();
    this.afterChange({ conn, id });
  }

  /**
   * The first report starts the limit: the last ones have until the battle's end plus BATTLE_GRACE_MS. How long the
   * battle is, only the host's own result tells for sure.
   */
  private setBattleLength(ticks: number): void {
    const b = this.room.battle;
    if (!b || (this.room.deadline !== null && (this.lengthSure || !this.own))) return;
    this.lengthSure = this.own !== null;
    const now = this.wake.now();
    const until = Math.max(now, b.at + ticksToMs(ticks)) + BATTLE_GRACE_MS;
    this.armBattleTimer(b.id, until - now);
    this.room = { ...this.room, deadline: until };
  }

  private armBattleTimer(battle: string, ms: number): void {
    this.wake.clearTimeout(this.battleTimer);
    this.battleTimerFor = battle;
    this.battleTimer = this.deadline(() => {
      this.battleTimer = null;
      if (this.room.battle?.id !== battle) return;
      this.endBattle();
      this.afterChange();
    }, ms);
  }

  /** Compare the reports with the host's own result, once there is one. A browser that differs gets the host's state. */
  private compareReports(): void {
    const own = this.own;
    const { battle, match } = this.room;
    if (!own || !battle || !match) return;
    for (const [seat, rep] of this.reports) {
      if (rep.compared) continue;
      rep.compared = true;
      if (rep.hash === null || rep.hash === own.hash) continue;
      this.records.push({
        v: 1, app: this.app, at: Math.round(this.realClock.now()), code: this.room.code, round: match.round, seat, name: this.seatName(seat),
        before: match, plans: battle.plans, live: [...battle.live], hostHash: own.hash, theirHash: rep.hash,
      });
      if (this.records.length > RECORDS_MAX) this.records.splice(0, this.records.length - RECORDS_MAX);
      const conn = this.seatConn.get(seat);
      if (conn) this.send(conn, { t: 'fix', battle: battle.id, state: own.state });
    }
  }

  /** The host's result: what its page reported, or the battle run here and now. */
  private ownResult(match: MatchState, plans: readonly (Plan | null)[], live: readonly LiveInput[]): MatchState {
    if (this.own) return this.own.state;
    try {
      this.own = runBattle(this.rules, match, plans, live);
      return this.own.state;
    } catch (e) {
      // A battle the rules cannot run must not end the evening: the round passes without one.
      complain('the battle failed', e);
      return { ...match, round: match.round + 1 };
    }
  }

  private endBattle(): void {
    const { battle, match } = this.room;
    if (!battle || !match) return;
    const after = this.ownResult(match, battle.plans, battle.live);
    this.compareReports();
    this.dropBattle();
    const bets = this.bets.settle(this.room);
    if (bets.length) this.room = { ...this.room, bets };
    if (!after.over) { this.beginPlanning(after); return; }
    this.room = { ...this.room, phase: 'finished', match: after, battle: null, deadline: null, seats: this.room.seats.map(s => ({ ...s, ready: false })) };
    const winners = this.room.seats.filter(s => wonBy(after, s.index));
    this.note(null, winners.length === 0 ? 'The match ends in a draw.'
      : after.teams ? `${TEAM_NAMES[winners[0]!.team]} wins the match: ${winners.map(s => s.name).join(', ')}.` : `${winners[0]!.name} wins the match.`);
  }

  /**
   * Move the match on when nothing is left to wait for: all plans in, or all reports in. An isolated
   * host does so only with a lease (wakeHold.ts); it asks for one and is called again when it has it.
   */
  private advance(): void {
    // (At most: a battle ends, the next round is planned by bots alone, its battle begins.)
    for (let i = 0; i < 2; i++) {
      const r = this.room;
      if (r.paused || !r.seats.some(s => s.kind === 'human' && s.connected)) return;
      const due = r.phase === 'planning' ? planningWaitsFor(r).length === 0 : r.phase === 'battle' && battleWaitsFor(r).length === 0;
      if (!due) return;
      // Bots that still think are let finish first; then this is called again.
      if (r.phase === 'planning' && !this.bots.finish(r.match!, this.botSeats(r.match!), REVEAL_WORK_MS)) return;
      if (!this.mayMoveOn()) return;
      if (r.phase === 'planning') this.reveal(); else this.endBattle();
    }
  }

  private mayMoveOn(): boolean {
    if (!this.wake.leaseMissing && !this.wake.stopped) { this.leaseAsked = false; return true; }
    if (!this.leaseAsked) {
      this.leaseAsked = true;
      this.leaseEvents?.needLease(true);
    }
    return false;
  }

  // --- Commands --------------------------------------------------------------------

  /** Handle a command. Returns a refusal, or null after applying it. */
  private command(conn: Conn, info: ConnInfo, msg: Exclude<ClientMsg, { t: 'hello' | 'bye' | 'sync' | 'chat' | 'draft' | 'result' | 'live' | 'quiet' }>): WireError | null {
    const r = this.room;
    const done = (): null => {
      this.afterChange({ conn, id: msg.id ?? null });
      return null;
    };
    const mySeat = info.seat === null ? undefined : r.seats[info.seat];

    switch (msg.t) {
      case 'ready':
        return this.onReady(conn, info, msg) ?? done();

      case 'color': {
        if (r.phase !== 'lobby') return err('NOT_IN_LOBBY', 'The match has already started.');
        if (!mySeat || mySeat.kind !== 'human') return err('NO_SEAT', 'You do not have a seat.');
        // A colour held by another player is taken; one held by an open or bot seat is swapped.
        const holder = r.seats.find(s => s.index !== mySeat.index && s.color === msg.color);
        if (holder?.kind === 'human') return err('COLOR_TAKEN', 'Another player already uses that colour.');
        if (holder) this.patchSeat(holder.index, { color: mySeat.color });
        this.patchSeat(mySeat.index, { color: msg.color });
        return done();
      }

      case 'name': {
        if (r.phase !== 'lobby') return err('NOT_IN_LOBBY', 'The match has already started.');
        if (!mySeat || mySeat.kind !== 'human') return err('NO_SEAT', 'You do not have a seat.');
        const name = (r.public ? cleanPublicName : cleanName)(msg.name).slice(0, NAME_MAX).trim();
        if (!name) return err('BAD_NAME', 'That name cannot be used.');
        info.name = name;
        // (Never the name of anybody else at the table, also not of one who is away: seats are given back by name.)
        this.patchSeat(mySeat.index, { name: dedupeName(name, namesInUse(r, mySeat.index)) });
        return done();
      }

      case 'team': {
        if (r.phase !== 'lobby') return err('NOT_IN_LOBBY', 'The match has already started.');
        if (!r.settings.teams) return err('NO_TEAMS', 'There are no teams.');
        if (!r.seats[msg.seat]) return err('BAD_SEAT', 'There is no such seat.');
        if (!this.isHost(info) && mySeat?.index !== msg.seat) return err('NOT_HOST', 'Only the host can move other players.');
        if (r.seats[msg.seat]!.team === msg.team) return done();
        // Another match than the one the others agreed to; whoever made the change stays ready.
        this.room = { ...r, seats: unreadyOthers(r.seats, r.hostSeat, info.seat) };
        this.patchSeat(msg.seat, { team: msg.team });
        return done();
      }

      case 'autopilot':
        // A player may take their own seat back from the bot; everything else is the host's call.
        if (!this.isHost(info) && mySeat && mySeat.index === msg.seat && !msg.on && mySeat.kind === 'human') {
          this.clearAway(mySeat.index);
          this.patchSeat(mySeat.index, { autopilot: false, botId: null });
          if (r.phase !== 'lobby') this.note(mySeat.index, `${mySeat.name} plays their own seat again.`);
          return done();
        }
        break;
    }

    if (msg.t === 'bet') {
      const no = this.bets.place(r, info.seat, msg.on, this.wake.now());
      if (no) return err('BAD_BET', no);
      if (msg.id !== undefined) this.send(conn, { t: 'ok', re: msg.id });
      return null;
    }
    if (!this.isHost(info)) return err('NOT_HOST', 'Only the host can do that.');

    switch (msg.t) {
      case 'cfg': {
        if (r.phase !== 'lobby') return err('NOT_IN_LOBBY', 'Settings can only change in the lobby.');
        const next = mergeSettings(r.settings, msg.settings);
        if (!next) return err('BAD_SETTINGS', 'Those settings are not valid.');
        let seats: Seat[] | null = r.seats;
        if (next.playerCount !== r.settings.playerCount) {
          seats = resizeSeats(r.seats, next.playerCount);
          if (!seats) return err('SEAT_OCCUPIED', 'A player is sitting in a seat that would be removed.');
        }
        // Ready means "I agree to play this match". A change to the match itself (the number of
        // players, the map, teams, the kind of rounds, gravity, pay) asks the other players again; the time limits and the away rule do not.
        // The host, who made the change, stays ready.
        if (next.teams && !r.settings.teams) seats = seats.map(s => ({ ...s, team: dealtTeam(s.index) }));
        const changesMatch = (['playerCount', 'map', 'teams', 'live', 'gravity', 'payout'] as const).some(k => next[k] !== r.settings[k]);
        this.room = { ...r, settings: next, seats: changesMatch ? unreadyOthers(seats, r.hostSeat) : seats };
        this.seatWaiting();
        return done();
      }

      case 'setSeat': {
        const seat = r.seats[msg.index];
        if (!seat) return err('BAD_SEAT', 'There is no such seat.');
        if (seat.kind === 'human' && seat.connected) return err('SEAT_OCCUPIED', 'That player is still connected.');
        const level = msg.botId ?? DEFAULT_BOT_LEVEL;
        if (r.phase === 'lobby') {
          this.clearHold(seat.index);
          this.forgetSeatTokens(seat.index);
          const next: Seat = msg.kind === 'open'
            ? openSeat(seat.index, seat.color, seat.team)
            : { ...openSeat(seat.index, seat.color, seat.team), kind: 'bot', botId: level, name: botName(namesInUse(r, seat.index), cryptoUint32()) };
          this.room = { ...r, seats: unreadyOthers(r.seats, r.hostSeat).map(s => (s.index === seat.index ? next : s)) };
          this.seatWaiting();
          return done();
        }
        if (msg.kind === 'open') return err('BAD_SEAT', 'A seat cannot be emptied once the match has started.');
        this.forgetSeatTokens(seat.index);
        this.clearAway(seat.index);
        this.drafts.delete(seat.index);
        this.patchSeat(seat.index, { kind: 'bot', botId: level, autopilot: false, awaySince: null, connected: false, ready: false });
        this.note(seat.index, `${articled(botLabel(level))} now plays ${seat.name}'s seat.`);
        return done();
      }

      case 'start': {
        if (r.phase !== 'lobby') return err('NOT_IN_LOBBY', 'The match has already started.');
        if (r.seats.some(s => s.kind === 'open')) return err('SEATS_OPEN', 'Every seat needs a player or a bot.');
        if (r.seats.some(s => s.kind === 'human' && !s.connected)) {
          return err('SEATS_ABSENT', 'A player is not connected. Wait for them, or open their seat or give it to a bot.');
        }
        // Bots are always ready, and a host playing alone with bots can always start.
        if (!onlyHostPlays(r) && r.seats.some(s => s.kind === 'human' && !s.ready)) return err('NOT_READY', 'Every player must be ready.');
        if (r.settings.teams && ([0, 1] as const).some(t => teamSeats(r, t).length === 0)) return err('TEAM_EMPTY', 'Both teams need at least one player.');
        this.beginPlanning(this.rules.createMatch({
          map: r.settings.map, seed: this.randomSeed() >>> 0, seats: r.settings.playerCount,
          ...(r.settings.teams ? { teams: r.seats.map(s => s.team) } : {}), ...(r.settings.live ? { live: true as const } : {}),
          gravity: r.settings.gravity, payout: r.settings.payout,
        }));
        this.note(null, 'The match begins.');
        return done();
      }

      case 'again': {
        if (r.phase !== 'finished') return err('NOT_FINISHED', 'The match is not over yet.');
        this.backToLobby();
        return done();
      }

      case 'assign': {
        const visitor = r.waiting.find(w => w.id === msg.waitingId);
        const target = [...this.conns].find(([, i]) => i.waitingId === msg.waitingId);
        if (!visitor || !target) return err('NOT_WAITING', 'That person is no longer waiting.');
        const seat = r.seats[msg.seat];
        if (!seat) return err('BAD_SEAT', 'There is no such seat.');
        if (seat.kind === 'human' && seat.connected) return err('SEAT_OCCUPIED', 'That player is still connected.');
        this.seatVisitor(target[0], target[1], seat.index);
        return done();
      }

      case 'autopilot': {
        const seat = r.seats[msg.seat];
        if (!seat || seat.kind !== 'human') return err('BAD_SEAT', 'Only a player seat can be given to a stand-in bot.');
        this.clearAway(seat.index);
        if (msg.on) this.drafts.delete(seat.index);
        this.patchSeat(seat.index, { autopilot: msg.on, botId: msg.on ? seatBotLevel(seat) : null, ...(r.phase !== 'lobby' && msg.on ? { ready: false } : {}) });
        if (r.phase !== 'lobby') {
          this.note(seat.index, msg.on ? `A bot now plays for ${seat.name}.` : `${seat.name} plays their own seat again.`);
        }
        return done();
      }

      case 'botLevel': {
        const seat = r.seats[msg.seat];
        const role = botRoleOf(r, seat);
        if (!seat || !role) return err('BAD_SEAT', 'No bot plays that seat.');
        if (seatBotLevel(seat) === msg.botId) return done(); // already that level
        const a = articled(botLabel(msg.botId));
        if (role !== 'bot') {
          // A player's seat keeps the player's name; the level lasts until they come back.
          this.patchSeat(seat.index, { botId: msg.botId });
          this.note(seat.index, role === 'away' ? `${a} will play for ${seat.name} if they do not return in time.` : `${a} now plays for ${seat.name}.`);
          return done();
        }
        // As any change of seats in the lobby: the other players are asked to be ready again.
        if (r.phase === 'lobby') this.room = { ...r, seats: unreadyOthers(r.seats, r.hostSeat) };
        this.patchSeat(seat.index, { botId: msg.botId });
        if (r.phase !== 'lobby') this.note(seat.index, `${seat.name} is now ${a.charAt(0).toLowerCase()}${a.slice(1)}.`);
        return done();
      }

      case 'kick': {
        // Removing a player is not a ban: they may join again like anyone returning. (In a public room it is one.)
        const seat = r.seats[msg.seat];
        if (!seat || seat.kind !== 'human' || seat.index === r.hostSeat) return err('BAD_SEAT', 'That seat cannot be removed.');
        // The page that last held the seat may not take it back by itself, also when its link is
        // already down (an away player, a held lobby seat): its own reconnect is told it was removed.
        this.removedSeats.add(seat.index);
        const lastPage = this.seatPages.get(seat.index);
        if (lastPage) this.removedPages.add(lastPage);
        this.seatPages.delete(seat.index);
        this.nameTakenFrom.delete(seat.index);
        const target = this.seatConn.get(seat.index);
        if (r.public) this.bar(seat.index);
        if (target) {
          const page = this.conns.get(target)?.page;
          if (page) this.removedPages.add(page);
          this.seatConn.delete(seat.index);
          this.closeWith(target, 'kicked');
        }
        if (!inMatch(r)) {
          // The seat opens for someone else; the device that held it may join again as a newcomer.
          this.clearHold(seat.index);
          this.forgetSeatTokens(seat.index);
          if (r.phase === 'lobby') {
            this.patchSeat(seat.index, openSeat(seat.index, seat.color, seat.team));
            this.seatWaiting();
          } else this.patchSeat(seat.index, { connected: false });
        } else {
          // During a match the seat looks like one whose player left and whose grace period already
          // ran out, whatever the away rule: a bot plays it at once, until the player returns. The
          // device token still points here, so the same device (or the same name) gets it back.
          this.clearAway(seat.index);
          this.drafts.delete(seat.index);
          this.patchSeat(seat.index, {
            connected: false, ready: false, awaySince: seat.awaySince ?? this.wake.now(), autopilot: true, botId: seatBotLevel(seat),
          });
          this.note(seat.index, `${seat.name} was removed by the host; a bot plays their seat.`);
        }
        return done();
      }
    }
    return null;
  }

  // --- Seats and connections -------------------------------------------------------

  private isHost(info: ConnInfo): boolean {
    return info.token === this.hostToken && info.seat !== null && info.seat === this.room.hostSeat;
  }

  /** Put a connection in a seat (reattaching a returning player, or seating a newcomer). */
  private attach(conn: Conn, info: ConnInfo, seat: number, name: string, rename = false): void {
    const old = this.seatConn.get(seat);
    if (old && old !== conn) {
      // The same seat connected again: from another page (another tab of the device, the same person
      // in another browser), which takes it over; or from the same page joining again by itself after
      // its link went quiet (clientSession.ts), which nobody needs to hear about.
      // Another device (another token) taking the seat is the same person by name: the page that
      // loses it is told someone joined under its name from another device, not "another tab".
      const oldInfo = this.conns.get(old);
      const why: ClosedWhy = oldInfo?.token != null && info.token !== null && oldInfo.token !== info.token ? 'name-taken' : 'replaced';
      if (why === 'name-taken' && oldInfo?.token != null) {
        // The device that held the seat may take it back with "play here", by its token at once; the
        // device that took it may not take it back again that way once it has lost it.
        if (this.nameTakenFrom.get(seat) === info.token) this.nameTakenFrom.delete(seat);
        else this.nameTakenFrom.set(seat, oldInfo.token);
      }
      const oldPage = oldInfo?.page ?? null;
      if (oldPage !== null && oldPage === info.page) {
        // A second link from the same page (it joined again quietly, or one join opened two links):
        // the new one simply takes over. The old one is forgotten without a word: a "replaced"
        // notice would reach the very page that has just been let in.
        this.forgetConn(old);
      } else {
        if (oldPage !== null) this.displacedPages.set(oldPage, why);
        this.closeWith(old, why);
      }
    }
    this.seatConn.set(seat, conn);
    this.removedSeats.delete(seat); // (a removed player who joined again counts again)
    info.seat = seat;
    if (info.page !== null) this.seatPages.set(seat, info.page);
    if (info.token !== null) { this.tokens.set(info.token, seat); this.setMark(seat, info.token); }
    this.clearAway(seat);
    this.clearHold(seat);
    this.welcomes.add(conn);

    const r = this.room;
    const s = r.seats[seat]!;
    if (r.phase === 'lobby' || rename) {
      const keep = s.kind === 'human' && sameName(s.name, name);
      // The same player back in their own seat (still connected elsewhere, or held while their link
      // was closed) keeps their Ready; a newcomer starts not ready.
      this.patchSeat(seat, {
        kind: 'human', name: keep ? s.name : dedupeName(name, namesInUse(r, seat)),
        connected: true, ready: keep && !rename ? s.ready : false, awaySince: null, autopilot: false, botId: null,
      });
    } else {
      // (Ready stays: the plan that came with it is still here.)
      this.patchSeat(seat, { connected: true, awaySince: null, autopilot: false, botId: null });
      if (!s.connected) this.note(seat, `${s.name} is back.`);
    }
  }

  /**
   * Seat a waiting visitor: the host's `assign` (a new person takes the seat, under their own
   * name), or an automatic match by name (the same person returning; the seat keeps its name).
   */
  private seatVisitor(conn: Conn, info: ConnInfo, seat: number, samePerson = false): void {
    const visitor = this.room.waiting.find(w => w.id === info.waitingId);
    if (!visitor) return;
    info.waitingId = null;
    this.room = { ...this.room, waiting: this.room.waiting.filter(w => w.id !== visitor.id) };
    this.forgetSeatTokens(seat, samePerson);
    if (samePerson) {
      this.attach(conn, info, seat, info.name);
      return;
    }
    this.drafts.delete(seat); // the plan of whoever sat here is not theirs
    this.attach(conn, info, seat, visitor.name, true);
    if (this.room.phase !== 'lobby') this.note(seat, `${this.seatName(seat)} takes over seat ${seat + 1}.`);
  }

  /** A waiting visitor's connection, chosen by the name they gave in `hello`. */
  private waitingConn(pred: (helloName: string) => boolean): [Conn, ConnInfo] | null {
    for (const w of this.room.waiting) {
      const entry = [...this.conns].find(([, i]) => i.waitingId === w.id);
      if (entry && pred(entry[1].name)) return entry;
    }
    return null;
  }

  /** In the lobby, waiting visitors fill seats that open up. */
  private seatWaiting(): void {
    if (this.room.phase !== 'lobby') return;
    for (;;) {
      const open = firstOpenSeat(this.room);
      const visitor = open === null ? null : this.waitingConn(() => true);
      if (open === null || !visitor) return;
      this.seatVisitor(visitor[0], visitor[1], open);
    }
  }

  /** A seated player's connection went away (`onPurpose`: they said `bye` first). */
  private markLeft(seat: number, onPurpose = false): void {
    const r = this.room;
    const s = r.seats[seat];
    if (!s) return;
    if (r.phase === 'lobby') {
      if (seat === r.hostSeat) {
        // The host's seat is kept for the host to come back to.
        this.patchSeat(seat, { connected: false, ready: false });
        return;
      }
      // Held for the same device for LOBBY_HOLD_MS (a phone that switched apps for a moment): shown
      // as not connected, keeping its name and Ready. When the hold runs out the seat opens.
      if (s.kind === 'human' && !onPurpose) {
        this.patchSeat(seat, { connected: false });
        this.armHold(seat);
        return;
      }
      this.openHeldSeat(seat);
      return;
    }
    if (s.kind !== 'human') return;
    this.patchSeat(seat, { connected: false, awaySince: s.awaySince ?? this.wake.now() });
    this.note(seat, onPurpose ? `${s.name} left the table.` : `${s.name} lost the connection.`);
    // Someone already waiting under this seat's name (a second device) takes it at once. (Not in a public room: there a name proves nothing.)
    const visitor = seat === r.hostSeat || r.public ? null : this.waitingConn(n => sameName(n, s.name));
    if (visitor) { this.seatVisitor(visitor[0], visitor[1], seat, true); return; }
    this.armAway(seat);
  }

  /** In the lobby, hold a seat whose link closed; open it when LOBBY_HOLD_MS ends with nobody back. */
  private armHold(seat: number): void {
    this.clearHold(seat);
    this.holdTimers.set(seat, this.deadline(() => {
      this.holdTimers.delete(seat);
      const s = this.room.seats[seat];
      if (this.room.phase !== 'lobby' || !s || s.kind !== 'human' || s.connected || seat === this.room.hostSeat) return;
      this.openHeldSeat(seat);
      this.afterChange();
    }, LOBBY_HOLD_MS));
  }

  private clearHold(seat: number): void {
    const h = this.holdTimers.get(seat);
    if (h !== undefined) { this.wake.clearTimeout(h); this.holdTimers.delete(seat); }
  }

  /** Open a lobby seat for someone else (its device may come back as a newcomer); waiting visitors fill it. */
  private openHeldSeat(seat: number): void {
    const s = this.room.seats[seat];
    if (!s) return;
    this.forgetSeatTokens(seat);
    this.patchSeat(seat, openSeat(seat, s.color, s.team));
    this.seatWaiting();
  }

  /** A public room: the device that has this seat stays out for good, also when it is away or never came to this host. */
  private bar(seat: number): void {
    const mark = this.room.seats[seat]?.mark;
    if (mark === undefined) return;
    this.room = { ...this.room, barred: [...new Set([...(this.room.barred ?? []), mark])].slice(-BARRED_MAX) };
    this.setMark(seat, null); // (and the seat is nobody's until the host gives it to somebody)
    // The same device may be here a second time, waiting in another tab for a seat.
    for (const [conn, info] of [...this.conns]) {
      if (info.token === null || conn === this.seatConn.get(seat) || this.localConns.has(conn) || seatMark(info.token) !== mark) continue;
      const id = info.waitingId;
      if (id !== null) this.room = { ...this.room, waiting: this.room.waiting.filter(w => w.id !== id) };
      this.closeWith(conn, 'kicked');
    }
  }

  /** A public room: this device has the seat now, and no other one; null: nobody has. */
  private setMark(seat: number, token: string | null): void {
    if (!this.room.public) return;
    const mark = token === null ? null : seatMark(token);
    this.room = {
      ...this.room, seats: this.room.seats.map((s): Seat => {
        if (s.index !== seat && (mark === null || s.mark !== mark)) return s;
        const rest: Seat = { ...s };
        delete rest.mark;
        return s.index === seat && mark !== null ? { ...rest, mark } : rest;
      }),
    };
  }

  /** Forget every token pointing at a seat (except the host's own). */
  private forgetSeatTokens(seat: number, samePerson = false): void {
    if (!samePerson) this.mail.forgetSeat(seat);
    if (seat !== this.room.hostSeat) this.setMark(seat, null);
    for (const [token, s] of [...this.tokens]) if (s === seat && token !== this.hostToken) this.tokens.delete(token);
  }

  /** Under the 'bot' away policy, a bot takes an away seat once the grace period ends. */
  private armAway(seat: number): void {
    const r = this.room;
    if (!inMatch(r) || r.settings.awayPolicy !== 'bot') return;
    const s = r.seats[seat];
    if (!s || !isHumanControlled(s) || s.connected || this.awayTimers.has(seat)) return;
    const takeOver = (): void => {
      const cur = this.room.seats[seat];
      if (!inMatch(this.room) || !cur || !isHumanControlled(cur) || cur.connected) return;
      this.patchSeat(seat, { autopilot: true, botId: seatBotLevel(cur) });
      this.note(seat, `A bot plays for ${cur.name} until they return.`);
    };
    if (r.settings.awayGraceMs <= 0) { takeOver(); return; }
    this.awayTimers.set(seat, this.deadline(() => {
      this.awayTimers.delete(seat);
      takeOver();
      this.afterChange();
    }, r.settings.awayGraceMs));
  }

  private clearAway(seat: number): void {
    const h = this.awayTimers.get(seat);
    if (h !== undefined) { this.wake.clearTimeout(h); this.awayTimers.delete(seat); }
  }

  private patchSeat(index: number, patch: Partial<Seat>): void {
    this.room = { ...this.room, seats: this.room.seats.map(s => (s.index === index ? { ...s, ...patch, index } : s)) };
  }

  private seatName(seat: number): string {
    return this.room.seats[seat]?.name || `Seat ${seat + 1}`;
  }

  private note(seat: number | null, text: string): void {
    this.room = { ...this.room, log: appendLog(this.room.log, seat, text) };
  }

  // --- After every change: the next step, timers, broadcast ---------------------------

  private afterChange(re?: Reply): void {
    if (this.disposed) return;
    this.updatePresence();
    this.advance();
    this.updateTimers();
    this.broadcast(re);
    this.live.follow(this.room);
    const { phase, match } = this.room;
    if (phase === 'planning' && match) this.bots.follow(match, this.botSeats(match), this.timeUp || planningWaitsFor(this.room).length === 0);
    else this.bots.stop();
    for (const fn of [...this.listeners]) {
      // A listener (the interface) that throws must not undo a change everyone already received.
      try { fn(); } catch (e) { complain('a listener failed', e); }
    }
  }

  private clearPlanTimer(): void {
    this.wake.clearTimeout(this.planTimer);
    this.planTimer = null;
    this.planRound = null;
    this.planWaitsForAway = false;
    this.timeUp = false;
  }

  private updateTimers(): void {
    const r = this.room;
    if (r.paused) return;
    if (r.phase === 'planning' && r.match) {
      const again = this.planWaitsForAway && !this.awaitedAway(); // the last missing player is back
      if (this.planRound === r.match.round && !again) return;
      const full = planTimeOf(r.settings, r.match.round);
      const left = this.planLeftMs;
      this.clearPlanTimer();
      this.planLeftMs = null;
      this.planRound = r.match.round;
      if (full <= 0) return;
      // After a hand-over the time carries on, with enough left for everyone to come back.
      const ms = left === null ? full : Math.min(full, Math.max(left, HANDOVER_PLAN_MIN_MS));
      this.planTimer = this.deadline(() => { this.planTimer = null; this.onPlanTimeout(); }, ms);
      this.room = { ...r, deadline: this.wake.now() + ms };
      return;
    }
    // A battle nobody ever reports ends too: the longest battle there can be, and the grace.
    if (r.phase === 'battle' && r.battle && this.battleTimerFor !== r.battle.id) {
      this.armBattleTimer(r.battle.id, ticksToMs(MAX_BATTLE_TICKS) + BATTLE_GRACE_MS);
    }
  }

  private broadcast(re?: Reply): void {
    const now = this.wake.now();
    // While the host clock stands still the players' countdowns stand still too (wakeHold.ts).
    const stopped = this.wake.stopped ? { clockStopped: true as const } : {};
    // A welcome holds all live acts so far; none of them may follow it once more.
    if (this.welcomes.size > 0) this.live.flush();
    for (const [conn, info] of this.conns) {
      if (info.token === null) continue;
      if (this.welcomes.has(conn)) {
        this.send(conn, {
          t: 'welcome', v: PROTOCOL, seat: info.seat, room: this.roomFor(info, true), now, app: this.app,
          // A player who joins (or joins again) while the host's page is hidden learns it here.
          ...(this.hidden ? { hostHidden: true } : {}), ...(info.newSeat ? { newSeat: true } : {}), ...stopped, ...this.ownDraftOf(info),
        });
        info.newSeat = false;
        const promise = this.localConns.has(conn) ? null : this.live.promise();
        if (promise) this.send(conn, promise);
      } else {
        const id = re && re.conn === conn ? re.id : null;
        this.send(conn, { t: 'room', room: this.roomFor(info), now, ...(id !== null ? { re: id } : {}), ...stopped });
      }
    }
    this.welcomes.clear();
    this.broadcasts++;
  }

  /**
   * The room as one page gets it: without the messages of the other team, and without the live acts of the
   * battle, which it has already (`whole`: a page that has just come gets them).
   */
  private roomFor(info: ConnInfo | undefined, whole = false): Room {
    const r = this.room;
    const secret = r.chat.some(e => e.team !== undefined);
    const bare = !whole && r.battle !== null && r.battle.live.length > 0;
    if (!secret && !bare) return r;
    return { ...r, ...(secret ? { chat: this.mail.read(r.chat, info?.seat ?? null) } : {}), ...(bare ? { battle: { ...r.battle!, live: [] } } : {}) };
  }

  /** A returning page gets its own plan back, if this very device wrote it. */
  private ownDraftOf(info: ConnInfo): { draft?: OwnDraft } {
    const d = info.seat === null || this.room.phase !== 'planning' ? undefined : this.drafts.get(info.seat);
    return d && d.token === info.token ? { draft: { round: d.round, plan: d.plan } } : {};
  }

  private sendRoom(conn: Conn, re: string | null): void {
    this.send(conn, {
      t: 'room', room: this.roomFor(this.conns.get(conn)), now: this.wake.now(), ...(re !== null ? { re } : {}), ...(this.wake.stopped ? { clockStopped: true as const } : {}),
    });
  }

  private send(conn: Conn, msg: HostMsg): void {
    conn.send(msg);
  }

  private nope(conn: Conn, id: string | null, error: WireError): void {
    this.send(conn, { t: 'nope', id, error });
  }

  /** Stop listening to a connection without closing it or telling it anything (its page uses another link). */
  private forgetConn(conn: Conn): void {
    this.chatLimits.delete(conn);
    this.conns.delete(conn);
    this.welcomes.delete(conn);
  }

  /** Tell a connection why it is being closed, then close it shortly after so the message gets out. */
  private closeWith(conn: Conn, why: ClosedWhy): void {
    this.forgetConn(conn);
    // A page of another version is told the host's (it names both versions to its player).
    this.send(conn, why === 'version' ? { t: 'closed', why, app: this.app } : { t: 'closed', why });
    this.closing.add(conn);
    this.wake.setTimeout(() => { this.closing.delete(conn); conn.close(); }, CLOSE_DELAY_MS);
  }
}

function complain(what: string, e?: unknown): void {
  // eslint-disable-next-line no-console
  console.error(`HostSession: ${what}`, ...(e === undefined ? [] : [e]));
}

/** Apply a partial settings change, the grace time clamped to its range; null if a value is not usable. */
function mergeSettings(cur: RoomSettings, patch: Partial<RoomSettings>): RoomSettings | null {
  const next: RoomSettings = { ...cur };
  const { playerCount, map, planMs, awayPolicy, awayGraceMs, gravity, payout } = patch;
  for (const k of ['teams', 'live'] as const) {
    const v: unknown = patch[k];
    if (v === undefined) continue;
    if (typeof v !== 'boolean') return null;
    next[k] = v;
  }
  if (playerCount !== undefined) {
    if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) return null;
    next.playerCount = playerCount;
  }
  if (map !== undefined) {
    if (!isMapId(map)) return null;
    next.map = map;
  }
  if (gravity !== undefined) {
    if (!isGravity(gravity)) return null;
    next.gravity = gravity;
  }
  if (payout !== undefined) {
    if (!isPayout(payout)) return null;
    next.payout = payout;
  }
  if (planMs !== undefined) {
    if (!PLAN_TIMES.includes(planMs)) return null;
    next.planMs = planMs;
  }
  if (awayPolicy !== undefined) {
    if (awayPolicy !== 'bot' && awayPolicy !== 'wait') return null;
    next.awayPolicy = awayPolicy;
  }
  if (awayGraceMs !== undefined) {
    if (typeof awayGraceMs !== 'number' || !Number.isFinite(awayGraceMs)) return null;
    next.awayGraceMs = Math.min(AWAY_GRACE_RANGE[1], Math.max(AWAY_GRACE_RANGE[0], awayGraceMs));
  }
  return next;
}

