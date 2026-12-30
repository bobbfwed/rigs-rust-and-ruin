// The way to the accounts for the rest of the game. Firebase is a third of the size of the whole game, so it is downloaded only for players
// who have an account or are about to sign in, and only once.

import { accountPlace } from './config';
import type { AccountService } from './types';
import { AccountError } from './types';

/** Whether this game has accounts at all. If not, nothing of them may be seen. */
export function accountsPossible(): boolean { return accountPlace() !== null; }

type Part = Pick<typeof import('./firebase'), 'createAccounts'>;
let loading: Promise<AccountService> | null = null;

/**
 * Has to be done before the player clicks on a provider: that click must open the window at once (`SignIn.signIn`).
 * Rejects with OFFLINE when the download fails; the next call tries again. `download` is replaced in tests.
 */
export function loadAccounts(download: () => Promise<Part> = () => import('./firebase')): Promise<AccountService> {
  loading ??= load(download).catch((e: unknown) => { loading = null; throw e; });
  return loading;
}

async function load(download: () => Promise<Part>): Promise<AccountService> {
  const place = accountPlace();
  if (!place) throw new AccountError('FAILED', 'this game has no accounts');
  let part: Part;
  try { part = await download(); } catch (e) { throw new AccountError('OFFLINE', e instanceof Error ? e.message : String(e)); }
  return part.createAccounts(place.config, { emulators: place.emulators });
}
