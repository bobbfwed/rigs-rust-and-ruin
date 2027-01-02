// Accounts in the memory of this page, for tests and for trying things out: several devices with one cloud. They can be slow, fail, go
// offline, lose an answer, and meet another device that writes at the same time.

import type { Slot } from '../profiles/keys';
import type { AccountErrorCode, AccountService, CloudDoc, CloudDocs, CloudSaves, ListedRoom, Person, ProviderId, RawRoom, RoomList, SignIn } from './types';
import { AccountError, DOC_KINDS, DOC_MAX, FIND_MOST } from './types';

const copyOf = (docs: CloudDocs | undefined): CloudDocs => JSON.parse(JSON.stringify(docs ?? {})) as CloudDocs;

/** What the service keeps: the documents of every player. */
export class MemoryCloud {
  readonly players = new Map<string, CloudDocs>();
  /** The list of public rooms, and the clock of the service. */
  readonly rooms = new Map<string, RawRoom>();
  now: () => number = () => Date.now();
  /** Updates that have written something. */
  writes = 0;
  /** Of the profile in this place, with the list of all of them. */
  docs(uid: string, slot: Slot = ''): CloudDocs { const own = copyOf(this.players.get(slot === '' ? uid : `${uid}/${slot}`)), people = this.people.get(uid); return people ? { ...own, people: { ...people } } : own; }
  readonly people = new Map<string, CloudDoc>();
}

/** One device's way to the cloud. */
export class MemorySaves implements CloudSaves {
  online = true;
  /** The next requests fail with this before anything is read. */
  fail: AccountErrorCode | null = null;
  /** The next requests are carried out, but the device hears OFFLINE. */
  loseAnswer = false;
  /** `change` is called twice, the first time for nothing. `between` happens in the meantime (another device writes). */
  twice = false;
  between: (() => void) | null = null;
  /** Requests so far. */
  asked = 0;
  private gate: Promise<void> | null = null;
  private door: Promise<void> | null = null;

  constructor(readonly cloud: MemoryCloud) {}

  /** Requests wait before anything is read, until the result is called. */
  holdStart(): () => void {
    let open = (): void => undefined;
    this.door = new Promise(r => { open = r; });
    return () => { this.door = null; open(); };
  }
  /** Requests wait after having been written, until the result is called. */
  hold(): () => void {
    let open = (): void => undefined;
    this.gate = new Promise(r => { open = r; });
    return () => { this.gate = null; open(); };
  }

  async update(uid: string, change: (found: CloudDocs) => CloudDocs, slot: Slot = ''): Promise<void> {
    await this.begin();
    if (this.twice) {
      change(this.cloud.docs(uid, slot));
      this.between?.();
    }
    const found = this.cloud.docs(uid, slot), { people, ...write } = copyOf(change(this.cloud.docs(uid, slot)));
    for (const kind of DOC_KINDS) {
      const doc = write[kind];
      if (doc && (doc.data.length > DOC_MAX || doc.v < (found[kind]?.v ?? 1))) throw new AccountError('FAILED', 'too large, or older than what is there');
    }
    if (Object.keys(write).length > 0) {
      delete found.people;
      this.cloud.players.set(slot === '' ? uid : `${uid}/${slot}`, { ...found, ...write });
      this.cloud.writes++;
    }
    if (people) this.cloud.people.set(uid, people);
    await this.end();
  }
  async erase(uid: string): Promise<void> {
    await this.begin();
    for (const key of [...this.cloud.players.keys()]) if (key === uid || key.startsWith(`${uid}/`)) this.cloud.players.delete(key);
    this.cloud.people.delete(uid);
    await this.end();
  }
  async drop(uid: string, slot: Slot, people: (found: CloudDoc | undefined) => CloudDoc | null): Promise<void> {
    await this.begin();
    const next = people(this.cloud.people.get(uid));
    this.cloud.players.delete(`${uid}/${slot}`);
    if (next) this.cloud.people.set(uid, next);
    await this.end();
  }
  async people(uid: string): Promise<CloudDoc | undefined> { await this.begin(); await this.end(); return this.cloud.people.get(uid); }

  private async begin(): Promise<void> {
    this.asked++;
    await (this.door ?? Promise.resolve());
    if (!this.online) throw new AccountError('OFFLINE');
    if (this.fail) throw new AccountError(this.fail);
  }
  private async end(): Promise<void> {
    await this.gate;
    if (this.loseAnswer) throw new AccountError('OFFLINE', 'the answer was lost');
  }
}

/** Who is signed in on one device. */
export class MemorySignIn implements SignIn {
  /** Who chooses which provider. */
  readonly people: Partial<Record<ProviderId, Person>> = {};
  fail: AccountErrorCode | null = null;
  failDelete: AccountErrorCode | null = null;
  /** The calls so far. */
  readonly calls: string[] = [];
  private readonly listeners = new Set<(person: Person | null) => void>();

  /** `person`: signed in already; undefined: the service has not answered yet. */
  constructor(private person?: Person | null) {}

  watch(listener: (person: Person | null) => void): () => void {
    this.listeners.add(listener);
    queueMicrotask(() => { if (this.person !== undefined && this.listeners.has(listener)) listener(this.person); });
    return () => { this.listeners.delete(listener); };
  }
  /** What another tab, or the service itself, has changed. */
  become(person: Person | null): void {
    this.person = person;
    for (const listener of [...this.listeners]) listener(person);
  }
  async signIn(provider: ProviderId): Promise<Person> {
    this.calls.push(`signIn ${provider}`);
    await Promise.resolve();
    const person = this.people[provider];
    if (this.fail || !person) throw new AccountError(this.fail ?? 'CLOSED');
    this.become(person);
    return person;
  }
  async signOut(): Promise<void> {
    this.calls.push('signOut');
    await Promise.resolve();
    this.become(null);
  }
  prepare(): void { this.calls.push('prepare'); }
  async confirm(provider: ProviderId): Promise<void> {
    this.calls.push(`confirm ${provider}`);
    await Promise.resolve();
    if (this.fail) throw new AccountError(this.fail);
    if (this.people[provider]?.uid !== this.person?.uid) throw new AccountError('OTHER_PERSON');
  }
  async deletePerson(): Promise<void> {
    this.calls.push('deletePerson');
    await Promise.resolve();
    if (this.failDelete) throw new AccountError(this.failDelete);
    this.become(null);
  }
}

/** One device's way to the list of public rooms. */
export class MemoryRooms implements RoomList {
  /** The next requests fail with this: FULL (the limit is used up), DENIED (the rules are not in force), OFFLINE ... */
  fail: AccountErrorCode | null = null;
  /** The calls so far. */
  readonly calls: ('put' | 'remove' | 'find')[] = [];
  private gate: Promise<void> | null = null;
  constructor(readonly cloud: MemoryCloud) {}

  /** Requests wait before anything is done, until the result is called. */
  hold(): () => void {
    let open = (): void => undefined;
    this.gate = new Promise(r => { open = r; });
    return () => { this.gate = null; open(); };
  }
  async put(uid: string, room: ListedRoom): Promise<void> {
    await this.begin('put');
    this.cloud.rooms.set(uid, { data: { ...room }, at: this.cloud.now() });
  }
  async remove(uid: string): Promise<void> {
    await this.begin('remove');
    this.cloud.rooms.delete(uid);
  }
  async find(since: number): Promise<RawRoom[]> {
    await this.begin('find');
    return [...this.cloud.rooms.values()].filter(r => r.at > since).sort((a, b) => b.at - a.at).slice(0, FIND_MOST);
  }
  private async begin(call: 'put' | 'remove' | 'find'): Promise<void> {
    this.calls.push(call);
    await (this.gate ?? Promise.resolve());
    if (this.fail) throw new AccountError(this.fail);
  }
}

export interface MemoryAccount extends AccountService { signIn: MemorySignIn; saves: MemorySaves; rooms: MemoryRooms }
/** One device. */
export function memoryAccount(cloud: MemoryCloud, person?: Person | null): MemoryAccount {
  return { signIn: new MemorySignIn(person), saves: new MemorySaves(cloud), rooms: new MemoryRooms(cloud) };
}
