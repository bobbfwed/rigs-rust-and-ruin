// What the page says about the player's account. Words only, so that all of them can be tested; the panel is accountPanel.ts.

import type { ServicePhase } from '../app/account';
import type { AccountState } from '../account/sync';
import type { AccountErrorCode, Person, ProviderId } from '../account/types';
import { PROVIDERS } from '../account/types';
import { DESIGNS_MAX } from '../campaign';

export const PROVIDER_NAME: Readonly<Record<ProviderId, string>> = { google: 'Google', github: 'GitHub' };
export const otherWay = (p: ProviderId): ProviderId => PROVIDERS.find(q => q !== p)!;
export const nameOf = (p: Person | null): string => p?.name || p?.email || 'your account';

/** The time of day, with the date if it was another day. */
export function whenText(at: number, now: number): string {
  const d = new Date(at), time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date(now).toDateString() ? `at ${time}` : `on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} at ${time}`;
}

/** The account in a word or two, for the button that opens its panel. */
export function accountWord(s: AccountState, phase: ServicePhase): string {
  switch (s.status) {
    case 'out': return 'Sign in';
    case 'unknown': return phase === 'failed' ? 'Not synced yet' : 'Connecting';
    case 'syncing': return 'Syncing';
    case 'synced': return s.dirty ? 'Not synced yet' : 'Synced';
    case 'waiting': return 'Not synced yet';
    case 'expired': return 'Sign in again';
    case 'foreign': case 'erased': return 'Please decide';
  }
}

/** Beside the buttons for the file, below the campaign. Null: there are no accounts. */
export function fileText(s: AccountState | null): string {
  const alone = 'Keeps your cogs and designs, or takes them to another device.';
  if (!s) return alone;
  switch (s.status) {
    case 'out': return `${alone} Signed in, you find them on every device.`;
    case 'synced': return s.dirty ? 'Not everything is in your account yet. The file keeps your cogs and designs, too.' : 'Your cogs and designs are in your account. The file is one more copy.';
    case 'waiting': return 'Not everything is in your account yet. The file keeps your cogs and designs, too.';
    default: return alone;
  }
}

/**
 * Above the missions, for players whose progress is not in an account. It has to be plain that nobody must sign in, and just as plain what it
 * means not to. Null: nothing to say.
 */
export function signInNote(s: AccountState | null): { title: string; text: string } | null {
  const without = 'You do not have to: every mission can be played without it.';
  if (s?.status === 'out') return { title: 'Sign in with Google or GitHub to save your progress', text: `${without} But then your progress is only in this browser, and it is not guaranteed to be saved.` };
  if (s?.status === 'expired') return { title: 'Sign in again to save your progress', text: `${without} But until then, what is new is only in this browser, and it is not guaranteed to be saved.` };
  return null;
}

/** During which step it went wrong. */
export type Doing = 'signIn' | 'signOut' | 'replace' | 'adopt' | 'delete' | 'keep' | 'sync';

/** Why something did not work, and what to do now. Null: the player knows, since they closed the window. */
export function errorText(code: AccountErrorCode, doing: Doing, provider?: ProviderId): string | null {
  switch (code) {
    case 'CLOSED': return null;
    case 'BLOCKED': return 'The browser did not open the window for signing in. Allow pop-up windows for this page, then try again.';
    case 'OFFLINE': return doing === 'sync' ? 'The account does not answer, or there is no internet connection.' : 'No answer. Check your internet connection, then try again.';
    case 'OTHER_WAY': {
      const other = provider ? PROVIDER_NAME[otherWay(provider)] : 'the other one';
      return `You already have an account with this address through ${other}. Continue with ${other} now, and from then on both open the same account.`;
    }
    case 'EXPIRED': return doing === 'delete' ? 'Your sign-in has run out. Sign in again, then delete the account.' : 'Your sign-in has run out. Please sign in again.';
    case 'OTHER_PERSON': return 'That was a different account, so nothing was done. Choose the one you are signed in with here.';
    case 'FULL': return doing === 'sync' ? 'The accounts have reached their limit for now.' : 'The accounts have reached their limit for now. Try again in an hour.';
    case 'DENIED': return 'The account service refused this. Refresh the page, then try again.';
    case 'FAILED': return 'Something went wrong with the account. Refresh the page, then try again.';
  }
}

/** Where things stand for somebody who is signed in. */
export function stateText(s: AccountState, now: number): string {
  const last = s.syncedAt === null ? '' : ` Last synced ${whenText(s.syncedAt, now)}.`;
  if (s.status === 'syncing') return `Syncing.${last}`;
  if (s.status === 'waiting') {
    const next = s.error?.nextTry ?? null;
    const why = s.error ? ` ${errorText(s.error.code, 'sync') ?? ''}` : '';
    return `Not synced yet.${why}${next === null ? '' : ` The next try is ${whenText(next, now)}.`}${last}`;
  }
  if (s.dirty) return `Not everything here is in the account yet.${last} If it stays so, there is no room for it: save it to a file.`;
  return s.syncedAt === null ? 'Signed in.' : `Synced ${whenText(s.syncedAt, now)}. Your cogs, rigs, and name are in your account.`;
}

export function waitingText(n: number): string | null {
  if (n === 0) return null;
  return `${n === 1 ? 'One more design is' : `${n} more designs are`} in your account. A device shows ${DESIGNS_MAX}: delete one here, and the next appears.`;
}

/** Why signing out would lose something. */
export function unsyncedText(why: AccountErrorCode | null): string {
  const reason = why === null ? 'It was changed just now, or the account has no room for it.' : errorText(why, 'sync') ?? '';
  return `Something on this device is not in your account yet. ${reason} If you sign out now, it is lost.`;
}

/** What the player has on this device, as the object of "This takes ... off this device". */
export function hereText(cogs: number, designs: number): string {
  const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;
  return `${count(cogs, 'cog')}, ${count(designs, 'saved design')}, your last rigs, and your player name`;
}
