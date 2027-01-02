// What the lobby says about a room: whether the host could start now and, if not, what is still needed,
// in plain words. Mirrors the host session's own start checks. Also the settings in words.

import { mapName } from '../session/maps';
import type { Room, RoomSettings, Seat, SeatColor } from '../session/room';
import { gravityRow } from '../sim/gravity';
import type { GravityId } from '../sim/types';
import { SEAT_COLORS, TEAM_NAMES, inMatch, onlyHostPlays, teamSeats } from '../session/room';

export interface LobbyInfo {
  isHost: boolean;
  /** True when the host's Start would be accepted now. */
  canStart: boolean;
  /** The one line under the seats: what is still needed, or that everyone is ready. */
  needs: string;
  readyCount: number;
}

export function listNames(names: readonly string[], word: 'and' | 'or' = 'and'): string {
  if (names.length <= 2) return names.join(` ${word} `);
  return `${names.slice(0, -1).join(', ')}, ${word} ${names[names.length - 1]}`;
}

export function lobbyInfo(room: Room, mySeat: number | null): LobbyInfo {
  const isHost = mySeat !== null && mySeat === room.hostSeat;
  const humans = room.seats.filter(s => s.kind === 'human');
  const readyCount = room.seats.filter(s => s.kind === 'bot' || (s.kind === 'human' && s.ready)).length;
  const open = room.seats.filter(s => s.kind === 'open').length;
  const away = humans.filter(s => !s.connected).map(s => s.name);
  // A host playing alone with bots can always start: there is nobody else to agree.
  const notReady = onlyHostPlays(room) ? [] : humans.filter(s => s.connected && !s.ready);
  const parts: string[] = [];
  if (open > 0) parts.push(open === 1 ? '1 seat open: add a bot or wait for a player' : `${open} seats open: add bots or wait for players`);
  if (away.length > 0) parts.push(`${listNames(away)} ${away.length === 1 ? 'is' : 'are'} not connected`);
  if (notReady.length > 0) parts.push(`waiting for ${listNames(notReady.map(s => (s.index === mySeat ? 'you' : s.name)))} to be ready`);
  for (const t of room.settings.teams ? [0, 1] as const : []) if (teamSeats(room, t).length === 0) parts.push(`${TEAM_NAMES[t]} is empty: somebody has to change sides`);
  const needs = parts.length > 0 ? `${capitalise(parts.join('; '))}.`
    : isHost ? 'Everyone is ready. Start when you like.' : 'Everyone is ready. Waiting for the host to start.';
  return { isHost, readyCount, canStart: isHost && parts.length === 0, needs };
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** The host's button that removes a player from a match: a bot plays the seat until they rejoin. */
export const REMOVE_PLAYER_LABEL = 'Remove player';

/** The question asked before a player is removed from a match. */
export function removePlayerQuestion(name: string, isPublic = false): string {
  return `Remove ${name}? A bot will play their seat. ${isPublic ? 'They cannot come back into this room.' : 'They can rejoin later with the room code.'}`;
}

/**
 * Whether this device (the host's) may remove the player in `seat` from the match in progress. Never
 * the host's own seat, a bot or an open seat; and not an away seat a bot already plays, where there is
 * nothing left to skip. The lobby has its own "Remove" (the seat opens there).
 */
export function canRemovePlayer(room: Room, mySeat: number | null, seat: number): boolean {
  if (mySeat === null || mySeat !== room.hostSeat || !inMatch(room)) return false;
  const s = room.seats[seat];
  if (!s || s.kind !== 'human' || s.index === room.hostSeat) return false;
  return s.connected || !s.autopilot;
}

/** Colours this seat may switch to: free, or held only by an open or bot seat (they swap). */
export function colorChoices(room: Room, seat: number): { color: SeatColor; free: boolean; mine: boolean }[] {
  return SEAT_COLORS.map(color => {
    const holder: Seat | undefined = room.seats.find(s => s.color === color);
    const mine = holder?.index === seat;
    return { color, mine, free: mine || !holder || holder.kind !== 'human' };
  });
}

/** Steps of the grace time, in ms. */
export const GRACE_STEPS: readonly number[] = [0, 15_000, 30_000, 60_000, 90_000, 120_000, 180_000, 300_000, 600_000];

/** The next value up or down a list of steps from `current` (which need not be on the list). */
export function stepValue(steps: readonly number[], current: number, dir: 1 | -1): number {
  if (dir > 0) return steps.find(v => v > current) ?? steps[steps.length - 1]!;
  return [...steps].reverse().find(v => v < current) ?? steps[0]!;
}

/** "45 s", "3 min", "1 min 30 s". */
export function durationWords(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** A planning time as the host's buttons show it. */
export const planTimeWords = (ms: number): string => (ms <= 0 ? 'No limit' : ms === 90_000 ? '90 s' : durationWords(ms));
/** When the stand-in bot comes: "At once" (0) or "After 90 s". */
export const graceWords = (ms: number): string => (ms <= 0 ? 'At once' : `After ${durationWords(ms)}`);

/** What happens when a player drops (the host's buttons). */
export const AWAY_POLICY_LABEL: Record<RoomSettings['awayPolicy'], string> = { bot: 'A bot takes over', wait: 'Wait for the player' };

/** The kind of battle and the sides, as the host's buttons show them and what they mean. */
export const BATTLE_LABEL = { live: 'Live battle', planned: 'Planned battle' } as const;
export const BATTLE_NOTE = { live: 'Drive, aim, and fire yourself', planned: 'Plan 20 seconds, then watch' } as const;
/** In live rounds there is nothing to plan between the battles: that time is for building. */
export const timeLabel = (st: Pick<RoomSettings, 'live'>): string => (st.live ? 'Building time' : 'Planning time');
export const SIDES_LABEL = { alone: 'Everyone for themselves', teams: 'Two teams' } as const;

/** The gravities to choose from are rows of `GRAVITIES`; what one does, in a sentence. */
export const gravityNote = (id: GravityId): string => gravityRow(id).note;
/** What a round pays, as the host's buttons show it and what it does to a match. */
export const payoutLabel = (n: number): string => `×${n}`;
export function payoutNote(n: number): string {
  if (n === 1) return 'The usual money after every round';
  return n < 1 ? 'Less money after every round: rigs stay small' : `${n === 2 ? 'Twice' : n === 3 ? 'Three times' : `${n} times`} the money after every round: big rigs sooner`;
}

/** One line of the settings as a player who cannot change them sees it. */
export interface SettingLine { readonly name: string; readonly value: string }

/** The room's settings as "name: value" lines, for everyone in the lobby but the host. */
export function lobbySettingLines(st: RoomSettings): SettingLine[] {
  return [
    { name: BATTLE_LABEL[st.live ? 'live' : 'planned'], value: BATTLE_NOTE[st.live ? 'live' : 'planned'] },
    { name: 'Players', value: String(st.playerCount) },
    { name: 'Sides', value: st.teams ? SIDES_LABEL.teams : SIDES_LABEL.alone },
    { name: 'Map', value: mapName(st.map) },
    { name: 'Gravity', value: st.gravity === 'normal' ? gravityRow(st.gravity).name : `${gravityRow(st.gravity).name}. ${gravityNote(st.gravity)}` },
    { name: 'Pay per round', value: st.payout === 1 ? 'Normal' : `${payoutLabel(st.payout)}. ${payoutNote(st.payout)}` },
    { name: timeLabel(st), value: st.planMs > 0 ? `${planTimeWords(st.planMs)} (round 1 longer)` : planTimeWords(0) },
    { name: 'If a player drops', value: st.awayPolicy === 'bot' ? `${AWAY_POLICY_LABEL.bot} ${graceWords(st.awayGraceMs).toLowerCase()}` : AWAY_POLICY_LABEL.wait },
  ];
}

/** A clock face: "1:05", "0:09". */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
