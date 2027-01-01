// The room: one plain-JSON object the host owns and sends, whole, to every client.
// Everything needed to carry on with a match is inside it, which is what makes a host hand-over
// possible. Host-private data (tokens, connections, timers, and above all the plans of a round that
// is still being planned) never goes in here.

import { GRAVITIES, PAYOUTS } from '../sim/constants';
import type { GravityId, LiveInput, MatchState, Plan } from '../sim/types';
import { MAX_SEATS } from '../sim/types';
import type { BotLevel } from './botLevels';
import type { SayId } from './phrases';
import { STAND_IN_BOT } from './botLevels';
import { MAPS } from './maps';
import { PLAYER_COLOR_IDS, type PlayerColor } from './playerColors';

/** A seat's colour (playerColors.ts holds the colours, their names and emblems). */
export type SeatColor = PlayerColor;
export const SEAT_COLORS: readonly SeatColor[] = PLAYER_COLOR_IDS;

export interface Seat {
  index: number;             // equals the rig's seat in the MatchState
  kind: 'human' | 'bot' | 'open';
  name: string;              // '' when open
  color: SeatColor;          // unique per seat
  botId: BotLevel | null;    // the level of a bot seat, or of the stand-in while autopilot is on (or the level the host chose for an away player's coming stand-in)
  connected: boolean;        // humans only
  /** Lobby: agrees to start. Planning: the plan is final. This is all others learn before the reveal. */
  ready: boolean;
  awaySince: number | null;  // host clock (ms) when a human dropped during a match
  autopilot: boolean;        // a bot is currently planning for this human's seat
  /** Its side when the room plays in teams (`RoomSettings.teams`); stays with the seat, like its colour. */
  team: Team;
  /** Public rooms only: who has this seat (publicRoom.ts seatMark). Whoever sits there gets it back by this, never by the name. */
  mark?: string;
}

export type Team = 0 | 1;
export const TEAM_NAMES: readonly [string, string] = ['Team A', 'Team B'];

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = MAX_SEATS;
export const DEFAULT_PLAYER_COUNT = 4;

/** The planning times the host can choose, in ms; 0 is no limit. */
export const PLAN_TIMES: readonly number[] = [45_000, 90_000, 180_000, 300_000, 0];
export const DEFAULT_PLAN_MS = 90_000;
/** Round 1 gets double the time (the first rig takes longest), but never more than this. */
export const FIRST_ROUND_MAX_MS = 300_000;

export interface RoomSettings {
  playerCount: number;
  map: string;                  // a MAPS id
  planMs: number;               // one of PLAN_TIMES
  awayPolicy: 'bot' | 'wait';   // what happens to a seat whose player dropped
  awayGraceMs: number;          // how long an away seat waits before a bot plans for it
  teams: boolean;               // two teams instead of everybody for themselves
  live: boolean;                // live rounds: planning is only building, and everybody drives and fires by hand
  gravity: GravityId;           // one of GRAVITIES
  payout: number;               // one of PAYOUTS: what a round pays is multiplied by it
}

export const isGravity = (x: unknown): x is GravityId => GRAVITIES.some(g => g.id === x);
export const isPayout = (x: unknown): x is number => typeof x === 'number' && PAYOUTS.includes(x);

/** The planning time of a round, in ms; 0 is no limit. */
export function planTimeOf(settings: Pick<RoomSettings, 'planMs'>, round: number): number {
  if (settings.planMs <= 0) return 0;
  return round <= 1 ? Math.max(settings.planMs, Math.min(FIRST_ROUND_MAX_MS, settings.planMs * 2)) : settings.planMs;
}

/** One line of the room's log. `seat` is null for lines about the whole table. */
export interface LogEntry {
  id: number;                // 1, 2, 3 ... within the room
  seat: number | null;
  text: string;
}

/** The battle being fought: present only in the phase `battle`. */
export interface BattleInfo {
  /** Names this battle; a host that takes over in the middle keeps it. */
  id: string;
  /** Every seat's plan, public from now on; null: the rig only stands there. */
  plans: (Plan | null)[];
  /** Host clock (ms) when it began. */
  at: number;
  /**
   * What players did live so far, in the order in which the host put it (ticks never go down). The host sends
   * each act by itself (protocol.ts `live`); only a welcome carries the whole list, for whoever starts late.
   */
  live: LiveInput[];
  /** The picture of every page runs this many ticks behind the host's clock, so that acts arrive before their tick. */
  lag: number;
  /** Seats whose browser has reported its result (or skipped). */
  done: number[];
}

export interface Room {
  v: 1;
  code: string;
  /** A public room (publicRoom.ts): decided when it is made, and the same for as long as it lives. */
  public?: true;
  /** With `public`: whom a host removed, so that they stay out after a hand-over too (publicRoom.ts seatMark). */
  barred?: string[];
  phase: 'lobby' | 'planning' | 'battle' | 'finished';
  hostSeat: number;
  /** The host generation: every take-over by another player adds one. */
  gen: number;
  seats: Seat[];                // length === settings.playerCount
  waiting: { id: string; name: string }[];   // connected people without a seat
  settings: RoomSettings;
  /** Planning: the state everyone plans on. Battle: the state before it. Finished: the end. */
  match: MatchState | null;
  battle: BattleInfo | null;
  /** Host clock (ms): planning ends, or the battle stops waiting for the last reports. Null: no limit runs. */
  deadline: number | null;
  /** A solo match stands still because its page was hidden while the planning time or a battle ran, until the player resumes it. */
  paused?: true;
  /** With `paused`: a mission whose battle has not begun to move, because its player has not done anything yet. */
  waits?: true;
  /** What knocked-out players bet on, each round once it is over (bets.ts). Absent: no bets yet. */
  bets?: Bet[];
  log: LogEntry[];              // capped at LOG_CAP
  chat: ChatEntry[];            // the last CHAT_CAP chat messages (chat.ts)
}

/** Knocked-out player `seat` thought, in `round`, that seat `on` would win the match. */
export interface Bet { round: number; seat: number; on: number }

/** One chat message, to everyone in the room. The host fills in everything but the text. */
export interface ChatEntry {
  id: number;           // 1, 2, 3 ... within the room; next id = last entry's id + 1 (1 when empty)
  seat: number | null;  // seat index of the sender when sent; null for a visitor without a seat
  name: string;         // sender's name when sent
  text: string;         // cleaned text (chat.ts cleanChatText), 1..CHAT_TEXT_MAX characters
  at: number;           // host clock, ms since epoch
  team?: Team;          // only this team got it (the host sends it to nobody else)
  say?: SayId;          // in a public room, always: which phrase or emoji it is (phrases.ts); `text` says the same
}

/** Chat messages kept in the room. */
export const CHAT_CAP = 100;
/** Longest chat message, in characters (code points, counted with Array.from). */
export const CHAT_TEXT_MAX = 200;
export const LOG_CAP = 60;
/** The longest log line kept; longer ones are clipped as they are added. */
export const LOG_TEXT_MAX = 200;
/** Longest player name (after trimming). */
export const NAME_MAX = 20;

/**
 * Why a bot plays a seat, for the host's choice of its level: 'bot' (a bot seat), 'stand-in' (a
 * player's seat on autopilot: away past the grace period, or removed by the host), 'away' (a player
 * who left during a match, for whom a bot will plan when the countdown ends). Null for a seat no bot
 * plays or will play.
 */
export type BotRole = 'bot' | 'stand-in' | 'away';

/** Whether a match is under way (between the lobby and the end). */
export function inMatch(room: Pick<Room, 'phase'> | null | undefined): boolean {
  return room?.phase === 'planning' || room?.phase === 'battle';
}

export function botRoleOf(room: Room, seat: Seat | undefined): BotRole | null {
  if (!seat) return null;
  if (seat.kind === 'bot') return 'bot';
  if (seat.kind !== 'human') return null;
  if (seat.autopilot) return 'stand-in';
  if (!seat.connected && inMatch(room) && room.settings.awayPolicy === 'bot') return 'away';
  return null;
}

/**
 * The level of the bot that plays (or, for an away player, will play) a seat: its own botId, else the
 * stand-in. When a player comes back their seat's level is cleared.
 */
export function seatBotLevel(seat: Seat): BotLevel {
  return seat.botId ?? STAND_IN_BOT;
}

export const AWAY_GRACE_RANGE = [0, 3_600_000] as const;

export function defaultSettings(): RoomSettings {
  return { playerCount: DEFAULT_PLAYER_COUNT, map: MAPS[0]!.id, planMs: DEFAULT_PLAN_MS, awayPolicy: 'bot', awayGraceMs: 90_000, teams: false, live: true, gravity: 'normal', payout: 1 };
}

export function openSeat(index: number, color: SeatColor, team: Team): Seat {
  return { index, kind: 'open', name: '', color, botId: null, connected: false, ready: false, awaySince: null, autopilot: false, team };
}

/** Where a seat plays when teams are dealt out afresh: one here, one there. */
export const dealtTeam = (index: number): Team => (index % 2 === 0 ? 0 : 1);

/** The members of a team, in the order of the seats. */
export function teamSeats(room: Pick<Room, 'seats'>, team: Team): Seat[] { return room.seats.filter(s => s.team === team); }

/** A fresh lobby: seat 0 belongs to the host (not yet connected), the rest are open. */
export function newLobbyRoom(code: string, hostName: string, settings: RoomSettings = defaultSettings()): Room {
  const seats: Seat[] = [];
  for (let i = 0; i < settings.playerCount; i++) seats.push(openSeat(i, SEAT_COLORS[i]!, dealtTeam(i)));
  seats[0] = { ...seats[0]!, kind: 'human', name: hostName };
  return {
    v: 1, code, phase: 'lobby', hostSeat: 0, gen: 0, seats, waiting: [], settings,
    match: null, battle: null, deadline: null, log: [], chat: [],
  };
}

/** A human seat that a person (not a bot) is currently responsible for. */
export function isHumanControlled(seat: Seat | undefined): boolean {
  return !!seat && seat.kind === 'human' && !seat.autopilot;
}

/** Whether this seat still has a rig in the match (a knocked-out player only watches). */
export function stillIn(room: Pick<Room, 'match'>, seat: number): boolean {
  return room.match?.rigs[seat]?.alive === true;
}

/**
 * The seats the reveal still waits for while planning: people with a rig in the match who have not said
 * they are ready. Bots, seats a bot plans for and knocked-out players never hold it up.
 */
export function planningWaitsFor(room: Room): number[] {
  if (room.phase !== 'planning') return [];
  return room.seats.filter(s => isHumanControlled(s) && stillIn(room, s.index) && !s.ready).map(s => s.index);
}

/** The seats whose result the end of the battle still waits for: every connected player. */
export function battleWaitsFor(room: Room): number[] {
  if (room.phase !== 'battle' || !room.battle) return [];
  const done = room.battle.done;
  return room.seats.filter(s => s.kind === 'human' && s.connected && !done.includes(s.index)).map(s => s.index);
}

/** The room without its pause. */
export function withoutPause(room: Room): Room {
  if (!room.paused) return room;
  const rest = { ...room };
  delete rest.paused;
  delete rest.waits;
  return rest;
}

/** The host is the only person at the table (the other seats are bots or open). */
export function onlyHostPlays(room: Room): boolean {
  const humans = room.seats.filter(s => s.kind === 'human');
  return humans.length === 1 && humans[0]!.index === room.hostSeat;
}

export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** A name without control characters or repeated spaces, trimmed. May be empty or too long. */
export function cleanName(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim() : '';
}

/** A usable name from trusted input (the host's own options): cleaned, clipped, never empty. */
export function clipName(raw: unknown, fallback = 'Host'): string {
  return cleanName(raw).slice(0, NAME_MAX).trim() || fallback;
}

export function appendLog(log: readonly LogEntry[], seat: number | null, text: string): LogEntry[] {
  const id = (log[log.length - 1]?.id ?? 0) + 1;
  const next = [...log, { id, seat, text: text.length > LOG_TEXT_MAX ? `${text.slice(0, LOG_TEXT_MAX - 1)}…` : text }];
  return next.length > LOG_CAP ? next.slice(next.length - LOG_CAP) : next;
}
