// The accounts as Firebase keeps them: who is signed in, and four documents for each player (docs/accounts.md, firestore.rules). And the list
// of public rooms, one document for each host (docs/public-rooms.md).
// The only file that knows Firebase. It is a download of its own (load.ts), and its name matters: src/app/precache.ts leaves files that
// start with "firebase-" out of what is stored for offline play.

import { deleteApp, initializeApp, setLogLevel } from 'firebase/app';
import type { Auth, AuthProvider, OAuthCredential, User, UserCredential } from 'firebase/auth';
import {
  GithubAuthProvider, GoogleAuthProvider, browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, deleteUser,
  indexedDBLocalPersistence, initializeAuth, linkWithCredential, onIdTokenChanged, reauthenticateWithPopup, signInWithPopup, signOut,
} from 'firebase/auth';
import type { DocumentReference } from 'firebase/firestore/lite';
import {
  Timestamp, collection, connectFirestoreEmulator, deleteDoc, doc, documentId, getDoc, getDocs, getFirestore, limit, orderBy, query, runTransaction, serverTimestamp,
  setDoc, startAfter, updateDoc, where, writeBatch,
} from 'firebase/firestore/lite';
import type { Shelf } from '../stats/slots';
import type { Slot } from '../profiles/keys';
import { SLOTS } from '../profiles/keys';
import type { AccountConfig, Emulators } from './config';
import type { AccountErrorCode, AccountService, CloudDoc, CloudDocs, CloudSaves, DocKind, Person, ProviderId, RoomList, SignIn } from './types';
import { AccountError, DOC_KINDS, DOC_MAX, FIND_MOST } from './types';

/** After this long without an answer a request counts as OFFLINE. */
const LIMIT_MS = 20_000;
/**
 * So long the proof of a refused provider is kept. Not longer: on a computer that several people use, the next one to sign in could
 * be somebody else, whose account would then be joined with that provider for good.
 */
export const PROOF_MS = 5 * 60_000;
/** So often a change is tried when other devices write at the same time. */
const TRIES = 5;

/** The provider's window. Replaced where there is none (tools/account-rules.mjs, tests). */
export interface Windows {
  signIn(auth: Auth, provider: AuthProvider): Promise<UserCredential>;
  confirm(user: User, provider: AuthProvider): Promise<UserCredential>;
}
const WINDOWS: Windows = {
  signIn: (auth, provider) => signInWithPopup(auth, provider),
  confirm: (user, provider) => reauthenticateWithPopup(user, provider),
};

export interface AccountOptions { emulators?: Emulators | null; windows?: Windows; limitMs?: number; name?: string }
/** `close` is for tests and tools: the game keeps its accounts as long as the page is open. */
export type FirebaseAccounts = AccountService & {
  close(): Promise<void>;
  /** How much was played on the last days, newest first, as it is stored: only for the maker of the game (numbers.html, docs/statistics.md). */
  days(most: number): Promise<{ day: string; sums: Record<string, unknown> }[]>;
  /** What devices have put into numbered places of days (src/stats/slots.ts), a page at a time in the order of their ids: from the day `from`, before the day `to`, behind the document `after`. */
  shelf(name: Shelf, from: string, to: string, after?: string): Promise<{ id: string; data: Record<string, unknown> }[]>;
  reportDone(id: string, done: boolean): Promise<void>;
  /** Deletes these, and says how many of them are gone. */
  clear(name: Shelf, ids: readonly string[]): Promise<number>;
};
/** So many come in one page (the most that firestore.rules allow). */
export const SHELF_PAGE: Readonly<Record<Shelf, number>> = { visits: 300, reports: 50 };

// ---------------------------------------------------------------- errors

const CODES: Readonly<Record<string, AccountErrorCode>> = {
  'auth/popup-closed-by-user': 'CLOSED',
  'auth/cancelled-popup-request': 'CLOSED',
  'auth/user-cancelled': 'CLOSED',
  'auth/popup-blocked': 'BLOCKED',
  'auth/network-request-failed': 'OFFLINE',
  'auth/timeout': 'OFFLINE',
  'auth/account-exists-with-different-credential': 'OTHER_WAY',
  'auth/user-token-expired': 'EXPIRED',
  'auth/invalid-user-token': 'EXPIRED',
  'auth/user-disabled': 'EXPIRED',
  'auth/user-not-found': 'EXPIRED',
  'auth/user-signed-out': 'EXPIRED',
  'auth/requires-recent-login': 'EXPIRED',
  'auth/user-mismatch': 'OTHER_PERSON',
  'auth/too-many-requests': 'FULL',
  'auth/quota-exceeded': 'FULL',
  'auth/unauthorized-domain': 'DENIED',
  'auth/operation-not-allowed': 'DENIED',
  'auth/admin-restricted-operation': 'DENIED',
  'unavailable': 'OFFLINE',
  'deadline-exceeded': 'OFFLINE',
  // The database says so when the request got no answer at all.
  'unknown': 'OFFLINE',
  'unauthenticated': 'EXPIRED',
  'resource-exhausted': 'FULL',
  'permission-denied': 'DENIED',
};

function codeOf(e: unknown): string {
  const code = typeof e === 'object' && e !== null ? (e as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code.replace(/^firestore\//, '') : '';
}

/** What the page can tell the player, for anything the SDK may throw. */
export function toAccountError(e: unknown): AccountError {
  if (e instanceof AccountError) return e;
  const code = codeOf(e);
  const detail = code || (e instanceof Error ? e.message : String(e));
  const known = Object.hasOwn(CODES, code) ? CODES[code] : undefined;
  if (known) return new AccountError(known, detail);
  // The key of the project may be limited to the game's own address; the code then has the refused address in it.
  if (/^auth\/requests-from-.*blocked/.test(code)) return new AccountError('DENIED', detail);
  // Without a network the sign-in fails in several ways that do not say so.
  return new AccountError(globalThis.navigator?.onLine === false ? 'OFFLINE' : 'FAILED', detail);
}

/** Ends after `ms` with OFFLINE whatever happens. `late()` tells the work that nobody waits for it any more, so that it starts nothing new. */
function within<T>(ms: number, work: (late: () => boolean) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let over = false;
    const timer = setTimeout(() => { over = true; reject(new AccountError('OFFLINE', 'no answer in time')); }, ms);
    work(() => over).then(resolve, (e: unknown) => reject(toAccountError(e))).finally(() => clearTimeout(timer));
  });
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- persons

const IDS: Readonly<Record<string, ProviderId>> = { 'google.com': 'google', 'github.com': 'github' };

function providerFor(id: ProviderId): AuthProvider {
  if (id === 'google') {
    // Name and address only, which is what it asks for by itself. Always lets the player choose: many have more than one account.
    const google = new GoogleAuthProvider();
    google.setCustomParameters({ prompt: 'select_account' });
    return google;
  }
  // The address (reading only) is needed to notice that a player already has an account through Google.
  const github = new GithubAuthProvider();
  github.addScope('user:email');
  return github;
}

const sameAddress = (a: string | null | undefined, b: string | null | undefined): boolean => !!a && !!b && a.toLowerCase() === b.toLowerCase();

export function personOf(user: User | null): Person | null {
  if (!user) return null;
  const providers = [...new Set(user.providerData.flatMap((p) => IDS[p.providerId] ?? []))].sort();
  const first = <T>(own: T | null, of: (p: User['providerData'][number]) => T | null): T | null => own || (user.providerData.map(of).find((x) => !!x) ?? null);
  return { uid: user.uid, name: first(user.displayName, (p) => p.displayName), email: first(user.email, (p) => p.email), providers };
}

function signInOf(auth: Auth, windows: Windows, limitMs: number): SignIn {
  type Listener = (person: Person | null) => void;
  const listeners = new Set<{ tell: Listener }>();
  /** Undefined until it is known who is signed in. */
  let last: Person | null | undefined;
  /** What a provider gave us before the service said OTHER_WAY: proof of that account, to be joined to the player's own. */
  let refused: { provider: ProviderId; email: string; credential: OAuthCredential; at: number } | null = null;

  const tell = (): void => {
    const person = personOf(auth.currentUser);
    // (After signing out. Before, the page says when somebody wants to sign in: this file is also loaded for the list of public rooms.)
    if (!person && last) warmUp(auth);
    // The service also reports every renewed token, once an hour.
    if (last !== undefined && JSON.stringify(person) === JSON.stringify(last)) return;
    last = person;
    for (const l of [...listeners]) l.tell(person);
  };
  onIdTokenChanged(auth, tell);

  const remember = (e: unknown, provider: ProviderId): void => {
    if (codeOf(e) !== 'auth/account-exists-with-different-credential') return;
    const email = (e as { customData?: { email?: unknown } }).customData?.email;
    const from = provider === 'google' ? GoogleAuthProvider : GithubAuthProvider;
    const credential = from.credentialFromError(e as Parameters<typeof from.credentialFromError>[0]);
    // Without the address it could not be checked later that both belong to the same person.
    refused = credential && typeof email === 'string' && email ? { provider, email, credential, at: Date.now() } : null;
  };

  const me = (): User => {
    if (!auth.currentUser) throw new AccountError('EXPIRED', 'nobody is signed in');
    return auth.currentUser;
  };

  return {
    watch(listener): () => void {
      const entry = { tell: listener };
      listeners.add(entry);
      // Not from inside this call: the caller does not have the way to end it yet.
      queueMicrotask(() => { if (last !== undefined && listeners.has(entry)) listener(last); });
      return () => { listeners.delete(entry); };
    },
    async signIn(provider): Promise<Person> {
      let user: User;
      // Nothing may be awaited before this line, or Firefox and Safari do not open the window.
      try { ({ user } = await windows.signIn(auth, providerFor(provider))); } catch (e) {
        remember(e, provider);
        throw toAccountError(e);
      }
      const held = refused;
      refused = null;
      if (held && Date.now() - held.at < PROOF_MS && held.provider !== provider && sameAddress(held.email, user.email)) {
        // The player is signed in already. If joining fails they are asked once more the next time, no harm done.
        await within(limitMs, () => linkWithCredential(user, held.credential)).catch(() => undefined);
      }
      tell();
      const person = personOf(user);
      if (!person) throw new AccountError('FAILED');
      return person;
    },
    async signOut(): Promise<void> {
      refused = null;
      try { await signOut(auth); } catch (e) { throw toAccountError(e); }
    },
    prepare(): void { warmUp(auth); },
    async confirm(provider): Promise<void> {
      // As in signIn: nothing awaited before the window.
      try { await windows.confirm(me(), providerFor(provider)); } catch (e) { throw toAccountError(e); }
    },
    async deletePerson(): Promise<void> {
      refused = null;
      const user = me();
      await within(limitMs, () => deleteUser(user));
    },
  };
}

/**
 * The SDK opens the window only after a hidden frame of the service has loaded. On phones and in Safari it loads that frame at the start,
 * elsewhere not before the first click, and on a slow connection Firefox then no longer takes the window for the player's own wish and
 * blocks it. So it is loaded as soon as it is clear that nobody is signed in and somebody wants to (`prepare`).
 * There is no public way to ask for it; should an update of the SDK rename this, everything still works, only without the head start.
 */
function warmUp(auth: Auth): void {
  const inner = auth as unknown as { _popupRedirectResolver?: { _initialize?: (auth: Auth) => Promise<unknown> } | null };
  try { inner._popupRedirectResolver?._initialize?.(auth).catch(() => undefined); } catch { /* the click will load it */ }
}

// ---------------------------------------------------------------- saves

/**
 * A document that is not `{ v, data }`. The rules let no version of the game write one, so it is either from a later version with other rules or
 * from the owner's hand. Taken as missing it would be written over and lost; so it is shown as one from a far later version, which nobody touches.
 */
export const UNREADABLE: Readonly<CloudDoc> = { v: Number.MAX_SAFE_INTEGER, data: '' };

const goodVersion = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;

export function readDoc(x: Record<string, unknown> | undefined): CloudDoc | undefined {
  if (x === undefined) return undefined;
  const { v, data } = x;
  if (!goodVersion(v) || typeof data !== 'string' || Object.keys(x).length !== 2) return { ...UNREADABLE };
  return { v, data };
}

/** Thrown to leave a transaction in which nothing changes: it would only cost a request. */
const NOTHING_TO_WRITE = new Error('nothing to write');

/** Another device has written between our reading and our writing. The service has two names for it. */
const collided = (e: unknown): boolean => ['aborted', 'failed-precondition', 'already-exists'].includes(codeOf(e));

function savesOf(auth: Auth, db: ReturnType<typeof getFirestore>, limitMs: number): CloudSaves {
  const at = (uid: string, kind: DocKind | 'people', slot: Slot = ''): DocumentReference => doc(db, 'players', uid, 'saves', slot === '' || kind === 'people' ? kind : `${kind}-${slot}`);
  const KINDS = [...DOC_KINDS, 'people'] as const;
  /** Asking for somebody else's documents would only be refused, and without anybody signed in as well. */
  const known = async (uid: string): Promise<void> => {
    await auth.authStateReady();
    if (auth.currentUser?.uid !== uid) throw new AccountError('EXPIRED', 'this player is not signed in');
  };

  /**
   * The list of the profiles. The rules of before 0.2.05 know nothing of it and refuse it: then an account has its first profile only, which goes on syncing as ever. (New rules are put in force by hand, and may come
   * later than the game.)
   */
  const refused = (e: unknown): boolean => codeOf(e) === 'permission-denied';
  const once = (uid: string, change: (found: CloudDocs) => CloudDocs, late: () => boolean, slot: Slot): Promise<void> => runTransaction(db, async (t) => {
    let listed = true;
    const read = await Promise.all(KINDS.map(async (kind) => [kind, readDoc((await t.get(at(uid, kind, slot)).catch((e: unknown) => { if (kind !== 'people' || slot !== '' || !refused(e)) throw e; listed = false; return null; }))?.data())] as const));
    if (late()) throw NOTHING_TO_WRITE;
    const found: CloudDocs = {};
    for (const [kind, d] of read) if (d) found[kind] = d;
    const unreadable = new Set(read.filter(([, d]) => d?.v === UNREADABLE.v).map(([kind]) => kind));
    const wanted = change(found);
    let writes = 0;
    for (const kind of KINDS) {
      const d = wanted[kind];
      if (!d || (kind === 'people' && !listed)) continue;
      if (unreadable.has(kind)) throw new AccountError('FAILED', `${kind} cannot be read and must stay as it is`);
      if (!goodVersion(d.v) || d.data.length > DOC_MAX) throw new AccountError('FAILED', `${kind} is too large or has no version`);
      t.set(at(uid, kind, slot), { v: d.v, data: d.data });
      writes++;
    }
    if (writes === 0) throw NOTHING_TO_WRITE;
  }, { maxAttempts: 1 });

  return {
    update: (uid, change, slot = '') => within(limitMs, async (late) => {
      await known(uid);
      // The SDK could try again by itself, but it does so after any error and waits up to a minute in between: a used-up limit would look like no network.
      for (let n = 1; !late(); n++) {
        try { return await once(uid, change, late, slot); } catch (e) {
          if (e === NOTHING_TO_WRITE) return;
          if (n >= TRIES || !collided(e)) throw e;
        }
        // Not the same wait on both devices, or they would meet again.
        await sleep(100 * n * (0.5 + Math.random()));
      }
    }),
    erase: (uid) => within(limitMs, async (late) => {
      await known(uid);
      if (late()) return;
      // What may still stand in the list of public rooms. (Where the rules for it are not in force there is nothing of it.)
      await deleteDoc(doc(db, 'rooms', uid)).catch((e: unknown) => { if ((e as { code?: unknown } | null)?.code !== 'permission-denied') throw e; });
      const all = async (slots: readonly Slot[], list: boolean): Promise<void> => {
        const batch = writeBatch(db);
        for (const slot of slots) for (const kind of DOC_KINDS) batch.delete(at(uid, kind, slot));
        if (list) batch.delete(at(uid, 'people'));
        await batch.commit();
      };
      await all(SLOTS, true).catch((e: unknown) => { if (!refused(e)) throw e; return all([''], false); });
    }),
    drop: (uid, slot, people) => within(limitMs, async (late) => {
      await known(uid);
      if (late()) return;
      await runTransaction(db, async (t) => {
        const next = people(readDoc((await t.get(at(uid, 'people'))).data()));
        for (const kind of DOC_KINDS) t.delete(at(uid, kind, slot));
        if (next) t.set(at(uid, 'people'), { v: next.v, data: next.data });
      }, { maxAttempts: TRIES });
    }),
    people: (uid) => within(limitMs, async () => { await known(uid); return readDoc((await getDoc(at(uid, 'people'))).data()); }),
  };
}

// ---------------------------------------------------------------- the list of public rooms

function roomsOf(auth: Auth, db: ReturnType<typeof getFirestore>, limitMs: number): RoomList {
  const known = async (uid: string): Promise<void> => {
    await auth.authStateReady();
    if (auth.currentUser?.uid !== uid) throw new AccountError('EXPIRED', 'this player is not signed in');
  };
  return {
    put: (uid, r) => within(limitMs, async (late) => {
      await known(uid);
      // (Field by field: the rules refuse a document with anything else in it.)
      if (!late()) await setDoc(doc(db, 'rooms', uid), { code: r.code, host: r.host, app: r.app, map: r.map, live: r.live, teams: r.teams, gravity: r.gravity, payout: r.payout, seats: r.seats, taken: r.taken, at: serverTimestamp() });
    }),
    remove: (uid) => within(limitMs, async (late) => {
      await known(uid);
      if (!late()) await deleteDoc(doc(db, 'rooms', uid));
    }),
    // (Rooms that are long gone are not even asked for: every document that comes counts against the free limit.)
    find: (since) => within(limitMs, async () => {
      const got = await getDocs(query(collection(db, 'rooms'), where('at', '>', Timestamp.fromMillis(since)), orderBy('at', 'desc'), limit(FIND_MOST)));
      return got.docs.map((d) => { const data = d.data(), at: unknown = data.at; return { data, at: at instanceof Timestamp ? at.toMillis() : NaN }; });
    }),
  };
}

// ---------------------------------------------------------------- visits and reports, for the maker of the game

function shelvesOf(db: ReturnType<typeof getFirestore>, limitMs: number): Pick<FirebaseAccounts, 'shelf' | 'reportDone' | 'clear'> {
  return {
    shelf: (name, from, to, after) => within(limitMs, async () => (await getDocs(query(collection(db, name), where(documentId(), '>=', from), where(documentId(), '<', to), orderBy(documentId()), ...(after ? [startAfter(after)] : []), limit(SHELF_PAGE[name]))))
      .docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }))),
    reportDone: (id, done) => within(limitMs, () => updateDoc(doc(db, 'reports', id), { done })),
    clear: async (name, ids): Promise<number> => {
      // (One by one, some at the same time: in one batch the rules would have to ask too often who this is.)
      let gone = 0;
      for (let i = 0; i < ids.length; i += 20) gone += (await within(limitMs, () => Promise.all(ids.slice(i, i + 20).map((id) => deleteDoc(doc(db, name, id)))))).length;
      return gone;
    },
  };
}

// ---------------------------------------------------------------- start

export function createAccounts(config: AccountConfig, { emulators = null, windows = WINDOWS, limitMs = LIMIT_MS, name = 'rrr' }: AccountOptions = {}): FirebaseAccounts {
  try {
    // The SDK writes every failed request to the console, with the whole save in it. What matters of it reaches the page as an AccountError.
    if (!import.meta.env.DEV) setLogLevel('silent');
    // All games of this address share its storage. The SDK chooses the names in there itself, but the name of the app is part of them.
    const app = initializeApp({ ...config }, name);
    // Where the sign-in is kept: the first of these that this browser allows, else only until the page is closed.
    const auth = initializeAuth(app, {
      persistence: [indexedDBLocalPersistence, browserLocalPersistence],
      ...(windows === WINDOWS ? { popupRedirectResolver: browserPopupRedirectResolver } : {}),
    });
    const db = getFirestore(app);
    if (import.meta.env.DEV && emulators) {
      connectAuthEmulator(auth, `http://${emulators.host}:${emulators.auth}`, { disableWarnings: true });
      connectFirestoreEmulator(db, emulators.host, emulators.firestore);
    }
    return { signIn: signInOf(auth, windows, limitMs), saves: savesOf(auth, db, limitMs), rooms: roomsOf(auth, db, limitMs), days: (most) => within(limitMs, async () => {
      // (Newest first would need an index that somebody has to make by hand.)
      const since = new Date(Date.now() - most * 86_400_000).toISOString().slice(0, 10);
      return (await getDocs(query(collection(db, 'days'), where(documentId(), '>=', since), limit(100)))).docs.map((d) => ({ day: d.id, sums: d.data() as Record<string, unknown> })).reverse();
    }), ...shelvesOf(db, limitMs), close: () => deleteApp(app) };
  } catch (e) { throw toAccountError(e); }
}
