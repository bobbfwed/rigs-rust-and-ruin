// Accounts: the contract between the rules of syncing (no network, no DOM), the service behind them (firebase.ts, or a stand-in in
// tests) and the page. How it works and why: docs/accounts.md.

import type { Slot } from '../profiles/keys';
import type { GravityId } from '../sim/types';

/** The parts of a player's saves, each one document. Every profile of an account has its own (`progress`, and `progress-2` for the one in place 2). */
export const DOC_KINDS = ['progress', 'builds', 'designs', 'profile'] as const;
export type DocKind = (typeof DOC_KINDS)[number];

/** A document as it is stored. `data` is JSON text: the service never looks inside, and it is checked field by field when read. */
export interface CloudDoc { v: number; data: string }
/** `people`: who is in which place of the account (people.ts). The rules of syncing know nothing of it. */
export type CloudDocs = Partial<Record<DocKind | 'people', CloudDoc>>;
/** The most characters of `data`; the service refuses documents of 1 MiB. */
export const DOC_MAX = 900_000;

export interface CloudSaves {
  /**
   * Reads all documents of the player, asks `change` for those that shall be different, and writes them, all or none. If another device
   * writes at the same time it starts again, so `change` may be called more than once: it must not have effects of its own.
   * Rejects with an `AccountError`. `slot`: of which profile; its `people` come along.
   */
  update(uid: string, change: (found: CloudDocs) => CloudDocs, slot?: Slot): Promise<void>;
  /** Deletes all documents of the player, of every profile. */
  erase(uid: string): Promise<void>;
  /** Deletes those of one profile, and writes the list without it. */
  drop(uid: string, slot: Slot, people: (found: CloudDoc | undefined) => CloudDoc | null): Promise<void>;
  /** Only the list of the profiles. */
  people(uid: string): Promise<CloudDoc | undefined>;
}

export const PROVIDERS = ['google', 'github'] as const;
export type ProviderId = (typeof PROVIDERS)[number];
export interface Person { uid: string; name: string | null; email: string | null; providers: readonly ProviderId[] }

/**
 * CLOSED: the player closed the window. BLOCKED: the browser did not open it. OFFLINE: no answer. OTHER_WAY: this address already
 * belongs to an account with another provider. EXPIRED: has to sign in again. OTHER_PERSON: confirmed as somebody else. FULL: the free limit of the service is
 * used up for now. DENIED: the service refuses (its rules, or an address that is not on its list). FAILED: anything else.
 */
export type AccountErrorCode = 'CLOSED' | 'BLOCKED' | 'OFFLINE' | 'OTHER_WAY' | 'EXPIRED' | 'OTHER_PERSON' | 'FULL' | 'DENIED' | 'FAILED';
export class AccountError extends Error {
  constructor(readonly code: AccountErrorCode, detail = '') { super(detail ? `${code}: ${detail}` : code); this.name = 'AccountError'; }
}

export interface SignIn {
  /** Told at once when it is known who is signed in (null: nobody), and after every change, also one made in another tab. The result ends it. */
  watch(listener: (person: Person | null) => void): () => void;
  /**
   * Opens the provider's window. Has to be called straight from a click, with nothing awaited before, or the browser blocks the window.
   * After OTHER_WAY the refused provider is remembered, and joined to the account at the next `signIn` with the other one,
   * if that comes within a few minutes.
   */
  signIn(provider: ProviderId): Promise<Person>;
  signOut(): Promise<void>;
  /** Loads what the window of `signIn` or `confirm` needs, so that it opens at once. For the moment in which the page offers the button. */
  prepare(): void;
  /** The same person once more, as the service asks for before an account is deleted. Straight from a click, too. */
  confirm(provider: ProviderId): Promise<void>;
  /** Deletes who is signed in, not the saves: `CloudSaves.erase` has to come before. */
  deletePerson(): Promise<void>;
}

/** The room of a host in the list of public rooms, `rooms/{uid}` (docs/public-rooms.md). */
export interface ListedRoom {
  code: string;
  host: string;
  /** The version of the game: only the same one plays together. */
  app: string;
  map: string;
  live: boolean;
  teams: boolean;
  gravity: GravityId;
  payout: number;
  seats: number;
  taken: number;
}
/** As it was found, unchecked (roomList.ts). `at`: the last sign of life, by the clock of the service. */
export interface RawRoom { data: unknown; at: number }
export interface FoundRoom extends ListedRoom { at: number }

export interface RoomList {
  /** The room of this host is there, now; also the sign of life. Rejects with an `AccountError`, as everything here. */
  put(uid: string, room: ListedRoom): Promise<void>;
  remove(uid: string): Promise<void>;
  /** The newest rooms that gave a sign of life after `since`, at most FIND_MOST. No account is needed. */
  find(since: number): Promise<RawRoom[]>;
}
/** The same number is in firestore.rules: the service refuses to give more at once. */
export const FIND_MOST = 30;

export interface AccountService { signIn: SignIn; saves: CloudSaves; rooms: RoomList }
