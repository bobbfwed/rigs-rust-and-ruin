// What a page makes of what it finds in the list of public rooms (docs/public-rooms.md): anybody who is signed in can write something
// there, so nothing in it is trusted. (Apart from types.ts, so that the part with Firebase does not bring the maps along.)

import { isRoomCode } from '../net/roomCode';
import { isMapId } from '../session/maps';
import { cleanPublicName } from '../session/publicRoom';
import { MAX_PLAYERS, MIN_PLAYERS, isGravity, isPayout } from '../session/room';
import type { FoundRoom, RawRoom } from './types';

/** Null: not a room anybody could join. */
export function readRoom({ data, at }: RawRoom): FoundRoom | null {
  if (typeof data !== 'object' || data === null || !Number.isFinite(at)) return null;
  const { code, host, app, map, live, teams, gravity, payout, seats, taken } = data as Record<string, unknown>;
  if (typeof code !== 'string' || !isRoomCode(code) || typeof app !== 'string' || app.length > 64 || !isMapId(map)) return null;
  if (typeof live !== 'boolean' || typeof teams !== 'boolean' || !isGravity(gravity) || !isPayout(payout) || !Number.isInteger(seats) || !Number.isInteger(taken)) return null;
  const n = seats as number, full = taken as number;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS || full < 1 || full >= n) return null;
  return { code, host: cleanPublicName(host) || 'Somebody', app, map, live, teams, gravity, payout, seats: n, taken: full, at };
}
