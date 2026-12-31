// The words of the stand-in game screen: which phase it is and what the player can do in it.

import { pullOf } from '../sim/gravity';
import { wonBy } from '../sim/teams';
import type { MatchState } from '../sim/types';
import type { Room, Seat, Team } from '../session/room';
import { TEAM_NAMES, botRoleOf, planningWaitsFor, stillIn } from '../session/room';
import { listNames } from '../app/lobby';
import { mapName } from '../session/maps';

export function phaseTitle(room: Room): string {
  switch (room.phase) {
    case 'planning': return `Round ${room.match?.round ?? 1}: ${room.match?.live ? 'building' : 'planning'}`;
    case 'battle': return `Round ${room.match?.round ?? 1}: battle`;
    case 'finished': return 'Match over';
    case 'lobby': return 'Lobby';
  }
}

/** One line: what is happening and what it waits for. `watching`: this browser still shows the battle. */
export function phaseLine(room: Room, mySeat: number | null, watching: boolean): string {
  const name = (i: number): string => (i === mySeat ? 'you' : room.seats[i]?.name ?? '');
  if (room.phase === 'finished') {
    const team = winningTeam(room);
    if (team !== null) return mySeat !== null && room.match!.teams![mySeat] === team ? 'Your team wins the match.' : `${TEAM_NAMES[team]} wins the match.`;
    const w = room.match?.teams ? -1 : room.match?.winner ?? -1;
    return w < 0 ? 'The match ends in a draw.' : w === mySeat ? 'You win the match.' : `${name(w)} wins the match.`;
  }
  if (room.phase === 'battle') return watching ? 'The battle is running.' : 'The battle is over here. Waiting for the other players.';
  const waiting = planningWaitsFor(room);
  if (mySeat !== null && !stillIn(room, mySeat)) return `Your rig is out of the match. Waiting for ${listNames(waiting.map(name))}.`;
  if (mySeat !== null && waiting.includes(mySeat)) return room.match?.live ? 'Build your rig, then press Ready.' : 'Make your plan, then press Ready.';
  return waiting.length > 0 ? `Waiting for ${listNames(waiting.map(name))}.` : 'Everyone is ready.';
}

/** What a seat's row says about its player. */
export function seatLine(room: Room, s: Seat, mySeat: number | null): string {
  const out: string[] = [];
  if (s.index === mySeat) out.push('You');
  if (s.index === room.hostSeat) out.push('Host');
  const role = botRoleOf(room, s);
  if (role === 'bot') out.push('Bot');
  if (role === 'stand-in') out.push('A bot plays');
  if (s.kind === 'human' && !s.connected) out.push('Not connected');
  if (room.match && !stillIn(room, s.index)) out.push(`Out in round ${room.match.rigs[s.index]?.outRound ?? 0}`);
  else if (room.phase === 'planning' && s.kind === 'human' && !s.autopilot) out.push(s.ready ? 'Ready' : room.match?.live ? 'Building' : 'Planning');
  else if (room.phase === 'battle' && room.battle?.done.includes(s.index)) out.push('Done');
  return out.join(' · ');
}

/** The team that has won the match; null without teams, for a draw, or before the end. */
export function winningTeam(room: Room): Team | null {
  const m = room.match;
  return m?.over && m.teams && (m.winnerTeam === 0 || m.winnerTeam === 1) ? m.winnerTeam : null;
}

/** The seats in the order they finished: the winning team or player, then whoever lasted longest (a tie by the damage they did). */
export function standings(room: Room): Seat[] {
  const m = room.match;
  if (!m) return [];
  const rank = (s: Seat): number => (wonBy(m, s.index) ? 1e9 : 0) + (s.index === m.winner ? 1e8 : m.rigs[s.index]?.alive ? 1e6 : m.rigs[s.index]?.outRound ?? 0);
  return [...room.seats].sort((a, b) => (rank(a) === rank(b) ? (m.rigs[b.index]?.damageDealt ?? 0) - (m.rigs[a.index]?.damageDealt ?? 0) || a.index - b.index : rank(b) > rank(a) ? 1 : -1));
}

/** What the end of the match says under the winner: who may start another. */
export function afterMatchLine(room: Room, isHost: boolean, solo = false): string {
  if (solo) return 'Play again takes you back to the lobby, with the same bots and settings.';
  if (isHost) return 'Play again takes everyone who is still here back to the lobby.';
  return `Waiting for ${room.seats[room.hostSeat]?.name ?? 'the host'} to go back to the lobby for another match.`;
}

/**
 * What pulls in the coming battle, for the sign beside the wind: as a multiple of the normal gravity, and that of the round after if it
 * is another one. Null: the normal gravity, of which nobody has to be told.
 */
export function gravityWords(m: MatchState): { now: string; next: string | null; pulls: 'less' | 'more' | 'same'; label: string } | null {
  if (m.gravity === undefined || m.mission !== undefined) return null;
  const now = pullOf(m), then = pullOf(m, m.round + 1);
  const next = then === now || m.over ? null : `×${then}`;
  return { now: `×${now}`, next, pulls: now < 1 ? 'less' : now > 1 ? 'more' : 'same', label: `Gravity: ${now === 1 ? 'normal' : `${now} times the normal`}${next ? `. In the next round ${then === 1 ? 'normal' : `${then} times`}` : ''}` };
}

/** The state in numbers (the stand-in for the picture). */
export function stateLines(room: Room): string[] {
  const m = room.match;
  if (!m) return [];
  const wind = m.wind === 0 ? 'none' : `${Math.abs(m.wind)} to the ${m.wind > 0 ? 'right' : 'left'}`;
  return [`Map ${mapName(m.map)}, round ${m.round}, wind ${wind}, ${m.carves.length} holes`, `Safe ground from ${m.ruin.left} to ${m.ruin.right}`];
}
