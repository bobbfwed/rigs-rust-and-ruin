// The words about public rooms, kept apart from the page so they are tested in Vitest.

import type { AccountErrorCode } from '../account/types';
import type { Found, ListingState } from '../app/publicList';

export const ABOUT_TEXT = 'Anybody can join a public room. It runs over a relay, so nobody learns where another player connects from; your own rig answers at once, but you see the others a little later than in a room with a code. '
  + 'Instead of typing you pick phrases and emoji. The others see your name.';
export const SIGN_IN_TEXT = 'To open a public room yourself, sign in first. Joining one needs no account.';

/** Why the list is not there. Everything else goes on working, and that is said as well. */
export function listTrouble(e: AccountErrorCode): string {
  return e === 'FULL' ? 'The list of public rooms has been used so much today that it is closed until tomorrow.'
    : e === 'OFFLINE' ? 'The list of public rooms cannot be reached.'
      : 'The list of public rooms is not available at the moment.';
}
const REST_WORKS = 'Rooms with a code work as always.';

/** The line above the list; empty when the rooms speak for themselves. */
export function lookText(f: Found): string {
  if (f.error) return `${listTrouble(f.error)} ${REST_WORKS}`;
  if (!f.known) return 'Looking for rooms…';
  const others = f.others === 0 ? '' : f.others === 1 ? 'One room runs another version of the game.' : `${f.others} rooms run another version of the game.`;
  const say = [f.rooms.length ? '' : f.others ? 'No room runs your version of the game.' : 'No public room has a free seat at the moment.',
    others && `${others} Refresh the page to see whether yours is old.`, f.resting ? 'The list has stopped looking by itself. Press Refresh to look again.' : ''];
  return say.filter(Boolean).join(' ');
}

/** In the lobby of a public room. `state`: how its place in the list stands, for the host; null for everybody else. */
export function publicNoteText(isHost: boolean, state: ListingState, error: AccountErrorCode | null): string {
  if (!isHost) return 'This is a public room. Pick phrases and emoji in the chat; nobody can type here.';
  switch (state) {
    case 'listed': return 'Your room is in the list of public rooms until every seat is taken or you start.';
    case 'sending': return 'Putting your room in the list of public rooms…';
    case 'idle': return 'Nothing has changed here for an hour, so your room was taken out of the list of public rooms. Players can still join by its invite link.';
    case 'full': return 'No seat is open, so your room is not in the list of public rooms.';
    case 'signed-out': return 'You are the host now, but you are not signed in, so this room is not in the list of public rooms. Players can still join by its invite link.';
    case 'failed': return `Your room is not in the list. ${listTrouble(error ?? 'FAILED')} Players can still join by its invite link.`;
    case null: return 'This room is not in the list of public rooms. Players can still join by its invite link.';
  }
}
