// What src/account/firebase.ts makes of the answers of Firebase. Here Firebase is made up; tools/account-rules.mjs checks it against the
// real stand-ins of the service.
import type { User, UserCredential } from 'firebase/auth';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_CONFIG } from '../config';
import { PROOF_MS, UNREADABLE, createAccounts, readDoc, toAccountError } from '../firebase';
import type { FirebaseAccounts, Windows } from '../firebase';
import type { CloudDocs, Person, ProviderId } from '../types';
import { AccountError, DOC_MAX } from '../types';

const fake = vi.hoisted(() => ({
  auth: { currentUser: null as unknown, authStateReady: async (): Promise<void> => undefined },
  told: (): void => undefined,
  popup: vi.fn(), link: vi.fn(), signOut: vi.fn(), remove: vi.fn(), transaction: vi.fn(),
}));
const nothing = vi.hoisted(() => (): void => undefined);
vi.mock('firebase/app', (): object => ({ initializeApp: (): object => ({}), deleteApp: nothing, setLogLevel: nothing }));
vi.mock('firebase/auth', (): object => {
  class Provider {
    scopes: string[] = [];
    constructor(readonly providerId: string) {}
    addScope(s: string): void { this.scopes.push(s); }
    setCustomParameters(): void { /* not looked at */ }
    static credentialFromError(e: { credential?: unknown }): unknown { return e.credential ?? null; }
  }
  return {
    GoogleAuthProvider: class extends Provider { constructor() { super('google.com'); } },
    GithubAuthProvider: class extends Provider { constructor() { super('github.com'); } },
    browserLocalPersistence: {}, indexedDBLocalPersistence: {}, browserPopupRedirectResolver: {},
    connectAuthEmulator: nothing, initializeAuth: (): object => fake.auth,
    onIdTokenChanged: (_: unknown, tell: () => void): void => { fake.told = tell; queueMicrotask(tell); },
    signInWithPopup: fake.popup, reauthenticateWithPopup: fake.popup, linkWithCredential: fake.link, signOut: fake.signOut, deleteUser: fake.remove,
  };
});
vi.mock('firebase/firestore/lite', (): object => ({
  connectFirestoreEmulator: nothing, getFirestore: (): object => ({}), doc: (_: unknown, ...path: string[]): string => path.join('/'),
  runTransaction: fake.transaction, writeBatch: (): object => ({ delete: nothing, commit: nothing }),
}));

const err = (code: string, more: object = {}): Error => Object.assign(new Error(code), { code, ...more });
const user = (uid: string, email: string, ...ids: string[]): User =>
  ({ uid, email, displayName: uid, providerData: ids.map((providerId) => ({ providerId, email, displayName: null })) }) as unknown as User;

const signIn = vi.fn<Windows['signIn']>();
const confirm = vi.fn<Windows['confirm']>();
let accounts: FirebaseAccounts;
/** The provider's window is closed with this person signed in, or with an error. */
const answers = (u: User): void => { signIn.mockImplementationOnce(async () => { fake.auth.currentUser = u; return { user: u } as UserCredential; }); };
const refuses = (email: string | undefined, credential: unknown = 'proof'): void => {
  signIn.mockImplementationOnce(async () => { throw err('auth/account-exists-with-different-credential', { credential, customData: { email } }); });
};
const code = async (p: Promise<unknown>): Promise<string> => p.then(() => 'ok', (e: unknown) => (e instanceof AccountError ? e.code : `not an AccountError: ${String(e)}`));

beforeEach(() => {
  vi.resetAllMocks();
  fake.auth.currentUser = null;
  fake.signOut.mockImplementation(async () => { fake.auth.currentUser = null; });
  accounts = createAccounts(DEMO_CONFIG, { windows: { signIn, confirm }, limitMs: 60 });
});

describe('errors of Firebase', () => {
  it.each([
    ['auth/popup-closed-by-user', 'CLOSED'], ['auth/cancelled-popup-request', 'CLOSED'], ['auth/popup-blocked', 'BLOCKED'],
    ['auth/network-request-failed', 'OFFLINE'], ['unavailable', 'OFFLINE'], ['firestore/unavailable', 'OFFLINE'], ['unknown', 'OFFLINE'],
    ['auth/account-exists-with-different-credential', 'OTHER_WAY'],
    ['auth/user-token-expired', 'EXPIRED'], ['auth/user-disabled', 'EXPIRED'], ['auth/requires-recent-login', 'EXPIRED'], ['unauthenticated', 'EXPIRED'],
    ['auth/user-mismatch', 'OTHER_PERSON'], ['resource-exhausted', 'FULL'], ['auth/too-many-requests', 'FULL'],
    ['permission-denied', 'DENIED'], ['auth/unauthorized-domain', 'DENIED'], ['auth/operation-not-allowed', 'DENIED'],
    ['auth/requests-from-referer-https://example.com-are-blocked.', 'DENIED'],
    ['auth/internal-error', 'FAILED'], ['toString', 'FAILED'],
  ])('%s is %s', (from, to) => { expect(toAccountError(err(from)).code).toBe(to); });

  it('leaves its own errors as they are, and takes anything', () => {
    const own = new AccountError('FULL');
    expect(toAccountError(own)).toBe(own);
    for (const odd of [null, undefined, 'x', 3, {}]) expect(toAccountError(odd).code).toBe('FAILED');
  });
});

describe('signing in', () => {
  it.each<[string, (id: ProviderId) => Promise<unknown>]>([['signIn', (id): Promise<unknown> => accounts.signIn.signIn(id)], ['confirm', (id): Promise<unknown> => accounts.signIn.confirm(id)]])(
    '%s opens the window within the click itself', async (_, start) => {
      fake.auth.currentUser = user('wren', 'w@x.org', 'google.com');
      accounts = createAccounts(DEMO_CONFIG);
      fake.popup.mockResolvedValue({ user: fake.auth.currentUser });
      const done = start('google');
      // Nothing has been awaited yet.
      expect(fake.popup).toHaveBeenCalledTimes(1);
      await done;
    });

  it('tells every change once, and nothing after the end', async () => {
    const seen: (Person | null)[] = [], early: (Person | null)[] = [];
    accounts.signIn.watch((p) => seen.push(p));
    accounts.signIn.watch((p) => early.push(p))();
    await Promise.resolve();
    answers(user('wren', 'w@x.org', 'google.com'));
    const person = await accounts.signIn.signIn('google');
    expect(person).toEqual({ uid: 'wren', name: 'wren', email: 'w@x.org', providers: ['google'] });
    fake.told();
    fake.told();
    expect(seen).toEqual([null, person]);
    expect(early).toEqual([]);
    const late: (Person | null)[] = [];
    accounts.signIn.watch((p) => late.push(p));
    await Promise.resolve();
    expect(late).toEqual([person]);
  });

  it('joins the refused provider to the account at the next sign-in with the other one', async () => {
    refuses('W@x.org');
    expect(await code(accounts.signIn.signIn('github'))).toBe('OTHER_WAY');
    // Closing the window in between does not make it forget.
    signIn.mockRejectedValueOnce(err('auth/popup-closed-by-user'));
    expect(await code(accounts.signIn.signIn('google'))).toBe('CLOSED');
    const wren = user('wren', 'w@x.org', 'google.com');
    fake.link.mockImplementation(async () => { fake.auth.currentUser = user('wren', 'w@x.org', 'google.com', 'github.com'); });
    answers(wren);
    await accounts.signIn.signIn('google');
    expect(fake.link).toHaveBeenCalledWith(wren, 'proof');
    answers(wren);
    await accounts.signIn.signIn('google');
    expect(fake.link).toHaveBeenCalledTimes(1);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['the next one has another address', async (): Promise<void> => { answers(user('fern', 'f@x.org', 'google.com')); }],
    ['somebody signed out in between', async (): Promise<void> => { await accounts.signIn.signOut(); answers(user('wren', 'w@x.org', 'google.com')); }],
  ])('does not join it when %s', async (_, between) => {
    refuses('w@x.org');
    await code(accounts.signIn.signIn('github'));
    await between();
    expect(await code(accounts.signIn.signIn('google'))).toBe('ok');
    expect(fake.link).not.toHaveBeenCalled();
  });

  it('joins it only within a few minutes', async () => {
    const now = vi.spyOn(Date, 'now');
    for (const [wait, joined] of [[PROOF_MS - 1, 1], [PROOF_MS, 1]] as const) {
      now.mockReturnValue(1_000_000);
      refuses('w@x.org');
      await code(accounts.signIn.signIn('github'));
      now.mockReturnValue(1_000_000 + wait);
      answers(user('wren', 'w@x.org', 'google.com'));
      await accounts.signIn.signIn('google');
      expect(fake.link).toHaveBeenCalledTimes(joined);
    }
    now.mockRestore();
  });

  it('does not join it when the address is not known', async () => {
    refuses(undefined);
    await code(accounts.signIn.signIn('github'));
    answers(user('wren', 'w@x.org', 'google.com'));
    await accounts.signIn.signIn('google');
    expect(fake.link).not.toHaveBeenCalled();
  });

  it.each<[string, () => Promise<unknown>]>([
    ['fails', async (): Promise<never> => { throw err('auth/credential-already-in-use'); }],
    ['never ends', (): Promise<never> => new Promise(() => undefined)],
  ])('signs in all the same when joining %s', async (_, link) => {
    refuses('w@x.org');
    await code(accounts.signIn.signIn('github'));
    fake.link.mockImplementation(link);
    answers(user('wren', 'w@x.org', 'google.com'));
    expect((await accounts.signIn.signIn('google')).uid).toBe('wren');
  });

  it('has nobody to confirm or delete when nobody is signed in', async () => {
    expect(await code(accounts.signIn.confirm('google'))).toBe('EXPIRED');
    expect(await code(accounts.signIn.deletePerson())).toBe('EXPIRED');
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe('the saves', () => {
  /** One go of a transaction over these documents; what was written is in `written`. */
  let written: Record<string, unknown>;
  const go = (docs: Record<string, object>): ((_: unknown, work: (t: unknown) => Promise<void>) => Promise<void>) => async (_: unknown, work: (t: unknown) => Promise<void>): Promise<void> => {
    const set: Record<string, unknown> = {};
    await work({ get: async (path: string): Promise<object> => ({ data: () => docs[path.split('/').pop()!] }), set: (path: string, d: unknown) => { set[path] = d; } });
    written = set;
  };
  const good = { v: 1, data: '{}' };
  const update = (change: (found: CloudDocs) => CloudDocs): Promise<string> => code(accounts.saves.update('wren', change));

  beforeEach(() => {
    written = {};
    fake.auth.currentUser = user('wren', 'w@x.org', 'google.com');
    fake.transaction.mockImplementation(go({ progress: good }));
  });

  it('gives what is there and writes what comes back', async () => {
    let found: CloudDocs = {};
    expect(await update((f) => { found = f; return { profile: good }; })).toBe('ok');
    expect(found).toEqual({ progress: good });
    expect(written).toEqual({ 'players/wren/saves/profile': good });
  });

  it('takes a document of another shape as one from a later version, never as missing', () => {
    expect(readDoc(undefined)).toBeUndefined();
    expect(readDoc({ v: 3, data: 'x' })).toEqual({ v: 3, data: 'x' });
    for (const odd of [{}, { v: 1 }, { v: 0, data: '' }, { v: 1.5, data: '' }, { v: '1', data: '' }, { v: 1, data: {} }, { v: 1, data: '', more: 1 }]) expect(readDoc(odd)).toEqual(UNREADABLE);
  });

  it('refuses to write over such a document, or one that is too large', async () => {
    fake.transaction.mockImplementation(go({ designs: { v: 1, packed: true } }));
    expect(await update(() => ({ designs: good }))).toBe('FAILED');
    expect(await update(() => ({ progress: good }))).toBe('ok');
    written = {};
    expect(await update(() => ({ progress: good, builds: { v: 1, data: 'x'.repeat(DOC_MAX + 1) } }))).toBe('FAILED');
    expect(written).toEqual({});
  });

  it('starts again when another device was faster, but not for ever', async () => {
    fake.transaction.mockRejectedValueOnce(err('aborted'));
    accounts = createAccounts(DEMO_CONFIG, { windows: { signIn, confirm }, limitMs: 10_000 });
    expect(await update(() => ({ progress: good }))).toBe('ok');
    expect(fake.transaction).toHaveBeenCalledTimes(2);
    fake.transaction.mockReset().mockRejectedValue(err('failed-precondition'));
    expect(await update(() => ({ progress: good }))).toBe('FAILED');
    expect(fake.transaction).toHaveBeenCalledTimes(5);
  });

  it('says at once that the free limit is used up', async () => {
    fake.transaction.mockRejectedValue(err('resource-exhausted'));
    expect(await update(() => ({ progress: good }))).toBe('FULL');
    expect(fake.transaction).toHaveBeenCalledTimes(1);
  });

  it('ends without an answer, and an answer that comes too late changes nothing', async () => {
    let answer = (): void => undefined;
    const change = vi.fn((): CloudDocs => ({ progress: good }));
    fake.transaction.mockImplementation(async (_: unknown, work: (t: unknown) => Promise<void>) => {
      await work({ get: (): Promise<object> => new Promise((r) => { const before = answer; answer = (): void => { before(); r({ data: () => undefined }); }; }), set: () => undefined });
    });
    expect(await update(change)).toBe('OFFLINE');
    answer();
    await new Promise((r) => setTimeout(r, 5));
    expect(change).not.toHaveBeenCalled();
  });

  it("does not ask for somebody else's", async () => {
    expect(await code(accounts.saves.update('hobb', () => ({})))).toBe('EXPIRED');
    expect(await code(accounts.saves.erase('hobb'))).toBe('EXPIRED');
    expect(fake.transaction).not.toHaveBeenCalled();
  });

  it('passes on an error of the change itself', async () => {
    expect(await update(() => { throw new AccountError('DENIED'); })).toBe('DENIED');
  });
});

