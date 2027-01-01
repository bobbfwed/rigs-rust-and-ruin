// Pure seating helpers: who gets which seat, name de-duplication, seat-count changes,
// and the host-succession rule every client applies identically.

import type { Room, Seat, SeatColor, Team } from './room';
import { NAME_MAX, SEAT_COLORS, openSeat, sameName } from './room';

/** `name`, or `name 2`, `name 3`, ... so it differs from every name in `taken`. */
export function dedupeName(name: string, taken: readonly string[]): string {
  if (!taken.some(t => sameName(t, name))) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = name.slice(0, NAME_MAX - suffix.length).trimEnd() + suffix;
    if (!taken.some(t => sameName(t, candidate))) return candidate;
  }
}

/**
 * Names already in use at the table: every player seat (present or away, so a newcomer never
 * shares a name with an away player), bots, and waiting visitors.
 */
export function namesInUse(room: Room, exceptSeat: number | null = null): string[] {
  const names: string[] = [];
  for (const s of room.seats) {
    if (s.index === exceptSeat) continue;
    if (s.kind === 'human' || s.kind === 'bot') names.push(s.name);
  }
  for (const w of room.waiting) names.push(w.name);
  return names;
}

export function firstOpenSeat(room: Room): number | null {
  return room.seats.find(s => s.kind === 'open')?.index ?? null;
}

/** An away human seat whose name matches (trimmed, case-insensitive). */
export function awaySeatByName(room: Room, name: string): number | null {
  return room.seats.find(s => s.kind === 'human' && !s.connected && sameName(s.name, name))?.index ?? null;
}

export function hasAwayHumanSeat(room: Room): boolean {
  return room.seats.some(s => s.kind === 'human' && !s.connected);
}

export function unusedColor(seats: readonly Seat[]): SeatColor {
  return SEAT_COLORS.find(c => !seats.some(s => s.color === c)) ?? SEAT_COLORS[0]!;
}

/** The team with fewer seats (the first one when they are equal). */
export function smallerTeam(seats: readonly Seat[]): Team {
  return seats.filter(s => s.team === 1).length < seats.filter(s => s.team === 0).length ? 1 : 0;
}

/** Every seat's ready flag cleared, except the host's own (and that of who made the change). */
export function unreadyOthers(seats: readonly Seat[], hostSeat: number, by: number | null = null): Seat[] {
  return seats.map(s => (s.index === hostSeat || s.index === by ? s : { ...s, ready: false }));
}

/** Seats for a new player count, or null if a human would lose their seat. */
export function resizeSeats(seats: readonly Seat[], count: number): Seat[] | null {
  if (seats.slice(count).some(s => s.kind === 'human')) return null;
  const next = seats.slice(0, count).map(s => ({ ...s }));
  while (next.length < count) next.push(openSeat(next.length, unusedColor(next), smallerTeam(next)));
  return next;
}

/**
 * The seat that becomes host when the host disappears: the first seat in index order that
 * is human, connected and not the old host. Every client holds the same room, so every
 * client picks the same seat without talking to the others.
 */
export function chooseSuccessor(room: Room): number | null {
  return room.seats.find(s => s.kind === 'human' && s.connected && s.index !== room.hostSeat)?.index ?? null;
}
