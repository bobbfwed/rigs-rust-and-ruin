// A room as sent by the host, made safe to show and to play on, or null when its shape is wrong. The
// host is another person's browser, so nothing in it is trusted: colours and names are cleaned, lists
// trimmed, and anything a page would trip over (a match without rigs, a battle without plans) refused.
// Whether a MatchState makes sense as a game is the rules' business; here only its shape is checked.

import { GEARS, TUNE_MOST } from '../sim/constants';
import type { LiveInput, MatchState, Plan } from '../sim/types';
import { betsOf } from './bets';
import { isBotLevel } from './botLevels';
import { normalizeChat } from './chat';
import { isRoomCode } from '../net/roomCode';
import { barredOf, cleanPublicName, isMark, knownLines } from './publicRoom';
import { isMapId } from './maps';
import type { BattleInfo, LogEntry, Room, RoomSettings, Seat, SeatColor } from './room';
import { LOG_CAP, LOG_TEXT_MAX, MAX_PLAYERS, MIN_PLAYERS, SEAT_COLORS, clipName, isGravity, isPayout } from './room';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
const isStr = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max;
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

const PHASES: readonly unknown[] = ['lobby', 'planning', 'battle', 'finished'];
/** More waiting visitors than any host lets in. */
const MAX_WAITING_SHOWN = 16;
/** Far more beams, parts, holes or plan steps than a real match has. */
const MAX_LIST = 20_000;
/** Ticks: longer than any host lets the pictures wait. */
const MAX_LAG = 120;

function numbers(x: Obj, keys: readonly string[]): boolean {
  return keys.every(k => isNum(x[k]));
}

/** (The line of a beam with joints is read as a pair wherever one can be joined.) */
const isBeam = (b: unknown): boolean => isObj(b) && (b.line === undefined || (Array.isArray(b.line) && b.line.length === 2 && b.line.every(k => isInt(k) && k >= 0 && k < 65536)));

/** What a rig is fitted with, if anything: a device that exists, and whole steps of what can be tuned. */
const isFitted = (r: Obj): boolean => (r.gear === undefined || GEARS.some(g => g.id === r.gear)) && [r.engine, r.tread].every(n => n === undefined || (isInt(n) && n >= 0 && n <= TUNE_MOST));

/**
 * Whether `x` has the shape of a MatchState with `seats` rigs. A mission of the campaign is played on one's own device only: `own` says that the
 * host session is on this very page. From anybody else a state with a mission is refused, and with it everything that only missions have: the
 * result of a try, ballast, and their maps.
 */
export function isMatchState(x: unknown, seats: number, own = false): x is MatchState {
  if (!isObj(x) || (!own && (x.mission !== undefined || x.last !== undefined || !isMapId(x.map))) || (x.mission !== undefined && !isStr(x.mission, 40)) || x.v !== 1 || !isStr(x.map, 40) || !numbers(x, ['seed', 'round', 'winner', 'wind']) || typeof x.over !== 'boolean') return false;
  if (!Array.isArray(x.rigs) || x.rigs.length !== seats || !Array.isArray(x.carves) || x.carves.length > MAX_LIST) return false;
  const rigsOk = x.rigs.every((r: unknown, i) => isObj(r) && r.seat === i && typeof r.alive === 'boolean' && (own || r.ballast === undefined)
    && numbers(r, ['x', 'y', 'core', 'credits', 'outRound', 'damageDealt'])
    && Array.isArray(r.beams) && r.beams.length <= MAX_LIST && r.beams.every(isBeam) && isFitted(r)
    && Array.isArray(r.parts) && r.parts.length <= MAX_LIST && r.parts.every(isObj));
  if (!rigsOk || !x.carves.every(c => isObj(c) && numbers(c, ['x', 'y', 'r', 'x2', 'y2', 'n']))) return false;
  if (x.teams !== undefined && !(Array.isArray(x.teams) && x.teams.length === seats && x.teams.every(t => t === 0 || t === 1))) return false;
  if ((x.winnerTeam !== undefined && !isInt(x.winnerTeam)) || (x.live !== undefined && x.live !== true)) return false;
  if ((x.gravity !== undefined && !isGravity(x.gravity)) || (x.payout !== undefined && !isPayout(x.payout))) return false;
  return isObj(x.ruin) && numbers(x.ruin, ['left', 'right', 'floor']) && isObj(x.ruin.next) && numbers(x.ruin.next, ['left', 'right', 'floor']);
}

/** Whether `x` has the shape of a plan (its content is judged by GameRules.checkPlan). */
export function isPlanShape(x: unknown): x is Plan {
  return isObj(x) && [x.build, x.orders].every(l => Array.isArray(l) && l.length <= MAX_LIST && l.every(e => isObj(e) && typeof e.t === 'string'));
}

/** The live acts so far; what they say is judged by the rules (battleRun.ts). */
function liveOf(x: unknown, seats: number): LiveInput[] {
  const out: LiveInput[] = [];
  let last = 0;
  for (const e of list(x).slice(0, MAX_LIST)) {
    if (!isObj(e) || !isInt(e.tick) || e.tick < last || !isInt(e.seat) || e.seat < 0 || e.seat >= seats || !isObj(e.act)) continue;
    out.push({ tick: e.tick, seat: e.seat, act: e.act as LiveInput['act'] });
    last = e.tick;
  }
  return out;
}

function battleOf(x: unknown, seats: number): BattleInfo | null {
  if (!isObj(x) || !isStr(x.id, 64) || x.id === '' || !isNum(x.at) || !Array.isArray(x.plans) || x.plans.length !== seats) return null;
  if (!x.plans.every(p => p === null || isPlanShape(p))) return null;
  const done = list(x.done).filter((s): s is number => isInt(s) && s >= 0 && s < seats);
  return { id: x.id, plans: x.plans as (Plan | null)[], at: x.at, live: liveOf(x.live, seats), lag: isInt(x.lag) ? Math.min(MAX_LAG, Math.max(0, x.lag)) : 0, done };
}

function seatsOf(raw: readonly unknown[], pub: boolean): Seat[] | null {
  const used = new Set<SeatColor>();
  const out: Seat[] = [];
  for (const [i, s] of raw.entries()) {
    if (!isObj(s) || s.index !== i || (s.kind !== 'human' && s.kind !== 'bot' && s.kind !== 'open')) return null;
    const wanted = s.color as SeatColor;
    const color = SEAT_COLORS.includes(wanted) && !used.has(wanted) ? wanted : [SEAT_COLORS[i]!, ...SEAT_COLORS].find(c => !used.has(c))!;
    used.add(color);
    out.push({
      index: i, kind: s.kind, color, name: s.kind === 'open' ? '' : clipName(pub ? cleanPublicName(s.name) : s.name, `Seat ${i + 1}`),
      botId: isBotLevel(s.botId) ? s.botId : null, connected: s.connected === true, ready: s.ready === true,
      awaySince: isNum(s.awaySince) ? s.awaySince : null, autopilot: s.autopilot === true, team: s.team === 1 ? 1 : 0,
      ...(pub && s.kind === 'human' && isMark(s.mark) ? { mark: s.mark } : {}),
    });
  }
  return out;
}

function settingsOf(x: unknown, seats: number, own: boolean): RoomSettings | null {
  if (!isObj(x) || x.playerCount !== seats || !isStr(x.map, 40) || !(own || isMapId(x.map)) || !isNum(x.planMs) || !isNum(x.awayGraceMs)) return null;
  if (x.awayPolicy !== 'bot' && x.awayPolicy !== 'wait') return null;
  return { playerCount: seats, map: x.map, planMs: x.planMs, awayPolicy: x.awayPolicy, awayGraceMs: x.awayGraceMs, teams: x.teams === true, live: x.live === true, gravity: isGravity(x.gravity) ? x.gravity : 'normal', payout: isPayout(x.payout) ? x.payout : 1 };
}

function logOf(x: unknown, seats: number): LogEntry[] {
  const out: LogEntry[] = [];
  let last = 0;
  for (const e of list(x).slice(-LOG_CAP)) {
    if (!isObj(e) || !isInt(e.id) || e.id <= last || !isStr(e.text, LOG_TEXT_MAX)) continue;
    const seat = isInt(e.seat) && e.seat >= 0 && e.seat < seats ? e.seat : null;
    out.push({ id: e.id, seat, text: e.text });
    last = e.id;
  }
  return out;
}

/** `own`: it comes from the host session of this very page, which may play a mission (with nobody else in it, if the mission has no foes).
 * `pub`: this page is in a public room. It knows that itself, because it came by another way: what the host says about it does not count.
 */
export function acceptRoom(x: unknown, own = false, pub = false): Room | null {
  if (!isObj(x) || x.v !== 1 || !isStr(x.code, 16) || !PHASES.includes(x.phase)) return null;
  if (pub && !isRoomCode(x.code)) return null;
  const least = own && isObj(x.match) && x.match.mission !== undefined ? 1 : MIN_PLAYERS;
  if (!Array.isArray(x.seats) || x.seats.length < least || x.seats.length > MAX_PLAYERS) return null;
  const n = x.seats.length;
  const seats = seatsOf(x.seats, pub);
  const settings = settingsOf(x.settings, n, own);
  if (!seats || !settings || !isInt(x.hostSeat) || seats[x.hostSeat]?.kind !== 'human') return null;
  const phase = x.phase as Room['phase'];
  let match: MatchState | null = null;
  let battle: BattleInfo | null = null;
  if (phase !== 'lobby') {
    if (!isMatchState(x.match, n, own) || seats.some(s => s.kind === 'open')) return null;
    match = x.match;
  }
  if (phase === 'battle') {
    battle = battleOf(x.battle, n);
    if (!battle) return null;
  }
  const waiting = list(x.waiting)
    .filter((w): w is Obj => isObj(w) && isStr(w.id, 64))
    .slice(0, MAX_WAITING_SHOWN)
    .map(w => ({ id: w.id as string, name: clipName(pub ? cleanPublicName(w.name) : w.name, 'Guest') }));
  const log = logOf(x.log, n);
  return {
    v: 1, code: x.code, ...(pub ? { public: true as const, barred: barredOf(x.barred) } : {}), phase, hostSeat: x.hostSeat, gen: isInt(x.gen) && x.gen >= 0 ? x.gen : 0, seats, waiting, settings,
    match, battle, deadline: isNum(x.deadline) ? x.deadline : null,
    ...(x.paused === true && (phase === 'planning' || phase === 'battle') ? { paused: true as const, ...(x.waits === true && phase === 'battle' ? { waits: true as const } : {}) } : {}),
    ...(phase !== 'lobby' && Array.isArray(x.bets) ? { bets: betsOf(x.bets, n) } : {}), log: pub ? knownLines(log, seats.map(s => s.name)) : log, chat: normalizeChat(x.chat, n, pub),
  };
}
