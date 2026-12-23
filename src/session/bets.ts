// Bets of knocked-out players: each round, who will win the match. For bragging only; the match never
// hears of them. The host keeps a pick to itself until its round is over, and then puts it in the room,
// so nobody still playing learns a thing, and another player who takes over as host has the rest.

import { wonBy } from '../sim/teams';
import type { Bet, Room } from './room';

/** A pick made this early in a battle still counts for it; later ones count from the next round on. */
export const BET_OPEN_MS = 10_000;
const MAX_BETS = 2_000;

export class BetBook {
  private picks: Bet[] = [];

  /** Take a pick. Returns why not, in words, or null. */
  place(room: Room, seat: number | null, on: number, now: number): string | null {
    const m = room.match;
    if (!m || (room.phase !== 'planning' && room.phase !== 'battle')) return 'There is no match to bet on.';
    if (seat === null || room.seats[seat]?.kind !== 'human' || m.rigs[seat]?.alive !== false) return 'Only knocked-out players bet.';
    if (!m.rigs[on]?.alive) return 'That rig is no longer in the match.';
    const late = room.phase === 'battle' && room.battle !== null && now - room.battle.at > BET_OPEN_MS;
    const round = m.round + (late ? 1 : 0);
    this.picks = this.picks.filter(b => b.seat !== seat || b.round !== round);
    this.picks.push({ round, seat, on });
    return null;
  }

  /** The round of `room.match` is over: the bets of the room with those of this round added. */
  settle(room: Room): Bet[] {
    const old = room.bets ?? [], m = room.match;
    if (!m) return old;
    const out = [...old];
    for (const s of room.seats) {
      if (s.kind !== 'human' || m.rigs[s.index]?.alive !== false) continue;
      // The latest pick made for this round or before; it stands until changed, or until that rig is out.
      const mine = [...old, ...this.picks].filter(b => b.seat === s.index && b.round <= m.round).sort((a, b) => a.round - b.round).at(-1);
      if (mine && m.rigs[mine.on]?.alive) out.push({ round: m.round, seat: s.index, on: mine.on });
    }
    this.picks = this.picks.filter(b => b.round > m.round);
    return out;
  }

  clear(): void { this.picks = []; }
}

/** After the match: how often each player who bet had the winner, or somebody of the winning team. Best first. */
export function betScores(room: Pick<Room, 'bets' | 'match'>): { seat: number; right: number; of: number }[] {
  const by = new Map<number, { seat: number; right: number; of: number }>();
  for (const b of room.bets ?? []) {
    const e = by.get(b.seat) ?? { seat: b.seat, right: 0, of: 0 };
    e.of++;
    if (room.match && wonBy(room.match, b.on)) e.right++;
    by.set(b.seat, e);
  }
  return [...by.values()].sort((a, b) => b.right - a.right || a.of - b.of || a.seat - b.seat);
}

/** Bets as another browser sent them, made safe. */
export function betsOf(x: readonly unknown[], seats: number): Bet[] {
  const seat = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < seats;
  const out: Bet[] = [];
  for (const e of x.slice(0, MAX_BETS)) {
    if (typeof e !== 'object' || e === null) continue;
    const b = e as Record<string, unknown>;
    if (seat(b.seat) && seat(b.on) && Number.isInteger(b.round)) out.push({ round: b.round as number, seat: b.seat, on: b.on });
  }
  return out;
}
