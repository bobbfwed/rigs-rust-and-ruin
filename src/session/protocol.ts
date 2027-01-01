// Messages between a client session and the host session. Plain JSON over a Conn.
// The host sends the whole room after every change; clients send what their player wants.

import type { LiveAct, LiveInput, MatchState, Plan } from '../sim/types';
import type { BotLevel } from './botLevels';
import { isBotLevel } from './botLevels';
import { CHAT_RAW_MAX } from './chat';
import { isPlanShape } from './acceptRoom';
import type { Room, RoomSettings, SeatColor, Team } from './room';
import { SEAT_COLORS } from './room';
import type { SayId } from './phrases';
import { isSay } from './phrases';

/** Raised when a message changes its meaning. Two builds never play together anyway (versionText.ts). */
export const PROTOCOL = 2;

/** Error codes the host or the client session uses for refusals (GameRules.checkPlan adds its own). */
export type SessionErrorCode =
  | 'BAD_MESSAGE'     // not a message this protocol knows
  | 'HELLO_FIRST'     // a message arrived before `hello`
  | 'NOT_HOST'        // a host-only command from someone else
  | 'NOT_IN_LOBBY'    // a lobby command after the match started
  | 'NOT_PLANNING'    // a plan, or ready, outside the lobby and the planning phase
  | 'NOT_FINISHED'    // back to the lobby while the match is not over
  | 'PAUSED'          // ready while a solo match is paused
  | 'STALE_ROUND'     // a plan for a round that is over
  | 'BAD_BET'         // only knocked-out players bet, and only on a rig still in the match
  | 'NO_PLAN'         // ready without a plan
  | 'NO_SEAT'         // the sender has no seat (a waiting visitor)
  | 'BOT_PLAYS'       // a plan from a player whose seat the host gave to a bot for now
  | 'BAD_SETTINGS'
  | 'BAD_SEAT'        // that seat cannot be changed that way
  | 'SEAT_OCCUPIED'   // the change would remove or replace a seated person
  | 'COLOR_TAKEN'
  | 'NO_TEAMS'        // a team was chosen or written to, but everybody plays for themselves
  | 'TEAM_EMPTY'      // start refused: a team has nobody
  | 'SEATS_OPEN'      // start refused: a seat is still open
  | 'SEATS_ABSENT'    // start refused: a player's seat has nobody connected
  | 'NOT_READY'       // start refused: a connected player is not ready
  | 'NOT_WAITING'     // assign refused: no such waiting visitor
  | 'SEAT_REQUIRED'   // a host could not be matched to a seat
  | 'CHAT_TOO_FAST'   // more than CHAT_RATE_COUNT chat messages in CHAT_RATE_WINDOW_MS from one connection
  | 'CHAT_KIND'       // typed text in a public room, or a phrase from the table in one with a code
  | 'INTERNAL'        // the host hit an unexpected error; nothing changed
  | 'CLOSED';         // client side: not connected

export interface WireError { code: string; message: string }

// ── Client → host ─────────────────────────────────────────────────────────────
// Every command but `hello` and `bye` is answered. A command that changed the room comes back as the
// room, with the command's `id` as `re`; `ok` answers one that changed nothing others may see; `nope`
// carries the reason of a refusal.

export type ClientMsg =
  // `seat`: on a reconnect, the seat this client held (a hint; the host checks the name).
  // `app`: this page's app version. `page`: an id of this page, new on every page load.
  // `here`: the player chose "play here" on a page told it was replaced.
  | { t: 'hello'; v: number; name: string; token: string; seat?: number; app?: string; page?: string; here?: boolean }
  // The player's plan as it is now, for `round`. Secret: the host answers `ok` to the sender alone.
  | { t: 'draft'; round: number; plan: Plan; id?: string }
  // In the lobby: `ready` alone. While planning: ready with the final plan, or not ready again.
  | { t: 'ready'; ready: boolean; round?: number; plan?: Plan; id?: string }
  // This browser has run battle `battle` (`hash` of the result, and how many `ticks` it took), or
  // skipped it without a result (null): it then takes the host's.
  | { t: 'result'; battle: string; hash: string | null; ticks: number; id?: string }
  | { t: 'color'; color: SeatColor; id?: string }
  // Lobby: another name for the player's own seat.
  | { t: 'name'; name: string; id?: string }
  // Lobby: a seat's team. The host for every seat, a player for their own.
  | { t: 'team'; seat: number; team: Team; id?: string }
  // What the player does in the running battle, in this order. Never answered: what counts comes back as `live`.
  // `ask`: this page shows its own rig ahead of the battle (aheadRun.ts). `now`: the tick at which it is there; `at`: for each act the
  // tick at which it counted there, which the host grants if nobody can have run it yet; `from`: the number of the first act, the others follow.
  // Without acts it only asks how early the page is.
  | { t: 'live'; battle: string; acts: LiveAct[]; ask?: LiveAsk; id?: string }
  // The player does not want to watch, and does nothing more in this battle. Never answered.
  | { t: 'quiet'; battle: string; id?: string }
  | { t: 'sync'; id?: string }
  // A knocked-out player's bet on who wins the match. The host answers `ok` to the sender alone.
  | { t: 'bet'; on: number; id?: string }
  // Leaving on purpose: sent just before the link closes, so a lobby seat opens at once instead of
  // being held for the device's return (LOBBY_HOLD_MS). Never answered.
  | { t: 'bye'; id?: string }
  // `team`: only for the sender's own team.
  | { t: 'chat'; text: string; team?: true; id?: string }
  // In a public room instead of `chat`: a phrase or an emoji (phrases.ts).
  | { t: 'say'; say: SayId; team?: true; id?: string }
  // A player's own seat back from the bot (on: false), or the host's choice for any player's seat.
  | { t: 'autopilot'; seat: number; on: boolean; id?: string }
  // host only
  | { t: 'cfg'; settings: Partial<RoomSettings>; id?: string }
  | { t: 'setSeat'; index: number; kind: 'bot' | 'open'; botId?: BotLevel; id?: string }
  | { t: 'start'; id?: string }
  // After a finished match: everyone still there goes back to the lobby of this room.
  | { t: 'again'; id?: string }
  | { t: 'assign'; waitingId: string; seat: number; id?: string }
  | { t: 'botLevel'; seat: number; botId: BotLevel; id?: string }
  | { t: 'kick'; seat: number; id?: string };

export interface LiveAsk { now: number; from: number; at: number[] }
/** To a seat that asks for ticks: the number of its last act that the host has dealt with (it is in the list, or never will be), and how many ticks early its last message came (below 0: too late). */
export type LiveSeen = [seat: number, last: number, early: number];

// ── Host → client ─────────────────────────────────────────────────────────────

// 'host-device': the page is on the host's own device (another tab of it), which already plays.
// 'name-taken': the same person (by name) joined from another device and has the seat now.
export type ClosedWhy = 'full' | 'version' | 'kicked' | 'ended' | 'replaced' | 'invalid' | 'host-device' | 'name-taken';
export const CLOSED_WHY: readonly ClosedWhy[] = ['full', 'version', 'kicked', 'ended', 'replaced', 'invalid', 'host-device', 'name-taken'];

/** A player's own plan as the host holds it (sent back only to the device that wrote it). */
export interface OwnDraft { round: number; plan: Plan }

export type HostMsg =
  // `hostHidden`: the host's page is hidden now (see `hostAway`). `newSeat`: the page was seated as a
  // newcomer in a lobby seat that was open. `clockStopped`: the host's clock stands still
  // (wakeHold.ts), and so do the countdowns. `draft`: this player's own plan of the running round.
  | { t: 'welcome'; v: number; seat: number | null; room: Room; now: number; app?: string; hostHidden?: boolean; newSeat?: boolean; clockStopped?: true; draft?: OwnDraft }
  | { t: 'room'; room: Room; now: number; re?: string; clockStopped?: true }
  | { t: 'ok'; re: string }
  | { t: 'nope'; id: string | null; error: WireError }
  // `app`: with 'version', the host's app version.
  | { t: 'closed'; why: ClosedWhy; app?: string }
  // The host's page was hidden (true: a phone locked or switched apps) or shown again (false).
  // Players who lose the host after "hidden" wait longer before anyone takes over (onlineRoom.ts).
  // `leaving`: the page is being closed, or a phone puts it to sleep: it is probably gone, and the
  // others wait only a few seconds.
  | { t: 'hostAway'; hidden: boolean; leaving?: true }
  // Live acts of the running battle with the tick at which each counts, and the promise that every act up to and
  // including tick `upTo` has been sent by now: a page may run the battle that far (liveHost.ts).
  | { t: 'live'; battle: string; inputs: LiveInput[]; upTo: number; seen?: LiveSeen[] }
  // This browser's result of `battle` differed from the host's: the host's state after it.
  | { t: 'fix'; battle: string; state: MatchState };

// ── Parsing (messages arrive from other browsers, so check their shape) ────────

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
const optId = (x: unknown): boolean => x === undefined || typeof x === 'string';
/** More acts than any page sends at once. */
export const LIVE_BATCH_MAX = 32;
const isAct = (x: unknown): boolean => isObj(x) && typeof x.t === 'string';
const isAsk = (x: unknown, acts: number): boolean => isObj(x) && isInt(x.now) && isInt(x.from) && Array.isArray(x.at) && x.at.length === acts && x.at.every(isInt);
const isSeen = (x: unknown): boolean => Array.isArray(x) && x.every(s => Array.isArray(s) && s.length === 3 && s.every(isInt));
const shortStr = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64;

/** Returns the message if it has a known shape, else null. What a plan says is judged by the rules. */
/** So many characters of a name are looked at; it is cleaned and cut afterwards. */
const NAME_RAW_MAX = 100;
export function parseClientMsg(raw: unknown): ClientMsg | null {
  if (!isObj(raw) || typeof raw.t !== 'string' || !optId(raw.id)) return null;
  const ok = (good: boolean): ClientMsg | null => (good ? (raw as ClientMsg) : null);
  switch (raw.t) {
    case 'hello':
      return ok(isInt(raw.v) && typeof raw.name === 'string' && typeof raw.token === 'string'
        && (raw.seat === undefined || isInt(raw.seat))
        && (raw.app === undefined || (typeof raw.app === 'string' && raw.app.length <= 64))
        && (raw.page === undefined || (typeof raw.page === 'string' && raw.page.length <= 64))
        && (raw.here === undefined || typeof raw.here === 'boolean'));
    case 'draft':
      return ok(isInt(raw.round) && isPlanShape(raw.plan));
    case 'ready':
      return ok(typeof raw.ready === 'boolean' && (raw.round === undefined || isInt(raw.round)) && (raw.plan === undefined || isPlanShape(raw.plan)));
    case 'result':
      return ok(shortStr(raw.battle) && (raw.hash === null || shortStr(raw.hash)) && isInt(raw.ticks) && raw.ticks >= 0);
    case 'color':
      return ok(SEAT_COLORS.includes(raw.color as SeatColor));
    case 'name':
      return ok(typeof raw.name === 'string' && raw.name.length <= NAME_RAW_MAX);
    case 'team':
      return ok(isInt(raw.seat) && (raw.team === 0 || raw.team === 1));
    case 'live':
      return ok(shortStr(raw.battle) && Array.isArray(raw.acts) && raw.acts.length <= LIVE_BATCH_MAX && raw.acts.every(isAct) && (raw.ask === undefined || isAsk(raw.ask, raw.acts.length)));
    case 'quiet':
      return ok(shortStr(raw.battle));
    case 'sync': case 'start': case 'again': case 'bye':
      return raw as ClientMsg;
    case 'chat':
      return ok(typeof raw.text === 'string' && raw.text.length <= CHAT_RAW_MAX && (raw.team === undefined || raw.team === true));
    case 'say':
      return ok(isSay(raw.say) && (raw.team === undefined || raw.team === true));
    case 'cfg':
      return ok(isObj(raw.settings));
    case 'setSeat':
      return ok(isInt(raw.index) && (raw.kind === 'bot' || raw.kind === 'open') && (raw.botId === undefined || isBotLevel(raw.botId)));
    case 'assign':
      return ok(typeof raw.waitingId === 'string' && isInt(raw.seat));
    case 'autopilot':
      return ok(isInt(raw.seat) && typeof raw.on === 'boolean');
    case 'botLevel':
      return ok(isInt(raw.seat) && isBotLevel(raw.botId));
    case 'kick':
      return ok(isInt(raw.seat));
    case 'bet':
      return ok(isInt(raw.on));
    default:
      return null;
  }
}

export function parseHostMsg(raw: unknown): HostMsg | null {
  if (!isObj(raw) || typeof raw.t !== 'string') return null;
  const ok = (good: boolean): HostMsg | null => (good ? (raw as HostMsg) : null);
  switch (raw.t) {
    case 'welcome':
      return ok(isInt(raw.v) && (raw.seat === null || isInt(raw.seat)) && isObj(raw.room) && typeof raw.now === 'number');
    case 'room':
      return ok(isObj(raw.room) && typeof raw.now === 'number' && optId(raw.re));
    case 'ok':
      return ok(typeof raw.re === 'string');
    case 'nope':
      return ok((raw.id === null || typeof raw.id === 'string') && isObj(raw.error)
        && typeof raw.error.code === 'string' && typeof raw.error.message === 'string');
    case 'closed':
      return ok(CLOSED_WHY.includes(raw.why as ClosedWhy) && (raw.app === undefined || (typeof raw.app === 'string' && raw.app.length <= 64)));
    case 'hostAway':
      return ok(typeof raw.hidden === 'boolean' && (raw.leaving === undefined || raw.leaving === true));
    case 'live':
      return ok(shortStr(raw.battle) && isInt(raw.upTo) && Array.isArray(raw.inputs)
        && raw.inputs.every(i => isObj(i) && isInt(i.tick) && isInt(i.seat) && isAct(i.act)) && (raw.seen === undefined || isSeen(raw.seen)));
    case 'fix':
      return ok(shortStr(raw.battle) && isObj(raw.state));
    default:
      return null;
  }
}
