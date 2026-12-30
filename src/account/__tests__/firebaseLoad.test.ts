// Whether there are accounts at all, and the download of the part for them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_CONFIG, DEMO_CONFIG, EMULATORS, accountPlace } from '../config';
import type { AccountService } from '../types';

beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('which project keeps the accounts', () => {
  it('is the one of the game, whatever the address says', () => {
    const own = ACCOUNT_CONFIG && { config: ACCOUNT_CONFIG, emulators: null };
    expect(accountPlace('')).toEqual(own);
    expect(accountPlace('?account=other')).toEqual(own);
  });

  it('is a made-up one on this computer with ?account=emulator, but only while developing', () => {
    expect(accountPlace('?account=emulator')).toEqual({ config: DEMO_CONFIG, emulators: EMULATORS });
    // Firebase's stand-ins never contact a real project whose name starts like this.
    expect(DEMO_CONFIG.projectId).toMatch(/^demo-/);
    vi.stubEnv('DEV', false);
    expect(accountPlace('?account=emulator')?.emulators ?? null).toBeNull();
  });
});

describe('the download', () => {
  const service = {} as AccountService;

  it('happens once, however often it is asked for', async () => {
    vi.stubGlobal('location', { search: '?account=emulator' });
    const { accountsPossible, loadAccounts } = await import('../load');
    expect(accountsPossible()).toBe(true);
    const createAccounts = vi.fn(() => ({ ...service, close: async () => undefined }) as never);
    const download = vi.fn(async () => ({ createAccounts }));
    const [a, b] = await Promise.all([loadAccounts(download), loadAccounts(download)]);
    expect(await loadAccounts(download)).toBe(a);
    expect(b).toBe(a);
    expect(download).toHaveBeenCalledTimes(1);
    expect(createAccounts).toHaveBeenCalledWith(DEMO_CONFIG, { emulators: EMULATORS });
  });

  it('says OFFLINE when it fails, and may be tried again', async () => {
    vi.stubGlobal('location', { search: '?account=emulator' });
    const { loadAccounts } = await import('../load');
    const createAccounts = vi.fn(() => ({ ...service }) as never);
    const download = vi.fn(async () => ({ createAccounts })).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(loadAccounts(download)).rejects.toMatchObject({ name: 'AccountError', code: 'OFFLINE' });
    await expect(loadAccounts(download)).resolves.toBeDefined();
  });
});
