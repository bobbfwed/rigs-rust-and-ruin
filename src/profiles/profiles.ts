// The profiles of this device: several players who take turns on it, each with a name, progress, rigs, statistics and settings of their own (keys.ts). For a family: a child
// plays on a parent's phone without touching what the parent has. There is no password; whoever holds the device can go to any of them.
//
// With an account all of its profiles are in the account, and the list of them, too (src/account/people.ts), so that they are found on every device. No DOM.

import type { KeyStore } from '../session/store';
import type { Slot } from './keys';
import { OWN_KEYS, SLOTS, isSlot } from './keys';

export const PROFILES_KEY = 'rrr.profiles';
export const PROFILES_MOST = SLOTS.length;
const NAME = 'rrr.name', SETTINGS = 'rrr.settings', LEDGER = 'rrr.account', ASKED = 'rrr.account.asked';

/**
 * One profile. `born`: made by chance when it was; two devices may fill the same place without knowing of each other, and this tells the two apart. `away`: it is in the account, and nothing of it is on this
 * device yet.
 */
export interface Profile { slot: Slot; name: string; born: string; away: boolean }
/** What the account says: who is in which place, and which were deleted. */
export interface People { list: Partial<Record<Slot, { name: string; born: string }>>; gone: readonly string[] }
export const NOBODY: People = { list: {}, gone: [] };

interface Kept { now: Slot; list: Partial<Record<Slot, { name: string; born: string }>>; /** The account whose profiles these are, if any. */ uid: string | null }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const nameOf = (x: unknown): string => (typeof x === 'string' ? x.slice(0, 40) : '');
export const isBorn = (x: unknown): x is string => typeof x === 'string' && /^[0-9a-z]{6,24}$/.test(x);
/** A list from outside, checked field by field. */
export function readList(x: unknown): Partial<Record<Slot, { name: string; born: string }>> {
  const out: Partial<Record<Slot, { name: string; born: string }>> = {};
  for (const slot of SLOTS) { const e = isObj(x) ? x[slot] : undefined; if (isObj(e) && isBorn(e.born)) out[slot] = { name: nameOf(e.name), born: e.born }; }
  return out;
}

export interface ProfilesDeps {
  /** What belongs to the device. */
  device: KeyStore;
  /** What belongs to the player in a place. */
  of: (slot: Slot) => KeyStore;
  random?: () => ArrayLike<number>;
}

export class Profiles {
  private readonly listeners = new Set<() => void>();
  /** Whose page this is, for as long as it lives. */
  readonly slot: Slot;

  constructor(private readonly deps: ProfilesDeps) {
    const k = this.read();
    this.slot = k.now;
    if (!k.list['']) { k.list[''] = { name: '', born: this.chance() }; this.keep(k); }
  }

  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  /** In the order of their places. */
  get all(): Profile[] {
    const { list } = this.read();
    return SLOTS.flatMap((slot) => { const e = list[slot]; if (!e) return []; const away = !this.has(slot); return [{ slot, born: e.born, away, name: (away ? null : this.deps.of(slot).get(NAME)) ?? e.name }]; });
  }
  get mine(): Profile { return this.all.find(p => p.slot === this.slot) ?? { slot: this.slot, name: '', born: '', away: false }; }
  /** The account that this device has profiles of. */
  get uid(): string | null { return this.read().uid; }
  get full(): boolean { return this.free() === null; }

  /** Somebody new, with the volumes and buttons that are set now. Null: there are as many as there can be. */
  create(name: string): Slot | null {
    const slot = this.free();
    if (slot === null) return null;
    const k = this.read(), to = this.deps.of(slot), settings = this.deps.of(this.slot).get(SETTINGS);
    // (What an older one may have left there.)
    this.clear(slot);
    to.set(NAME, name);
    if (settings !== null) to.set(SETTINGS, settings);
    k.list[slot] = { name, born: this.chance() };
    this.keep(k);
    return slot;
  }
  /** From the next page on this is the player. */
  use(slot: Slot): boolean { const k = this.read(); if (!k.list[slot]) return false; k.now = slot; this.keep(k); return true; }
  /** Takes one off this device. (The first place is never empty: of it only what is in it goes.) `forget`: also out of the list. */
  drop(slot: Slot, forget = true): void {
    this.clear(slot);
    const k = this.read();
    if (slot === '') k.list[''] = { name: '', born: this.chance() };
    else if (forget) { delete k.list[slot]; if (k.now === slot) k.now = ''; }
    this.keep(k);
  }

  // ---------------------------------------------------------------- with an account

  /** The places on this device that hold the copy of this account. */
  ofAccount(uid: string): Slot[] {
    return this.all.filter((p) => { if (p.away) return false; try { return (JSON.parse(this.deps.of(p.slot).get(LEDGER) ?? 'null') as { uid?: unknown } | null)?.uid === uid; } catch { return false; } }).map(p => p.slot);
  }
  storeOf(slot: Slot): KeyStore { return this.deps.of(slot); }
  /** The account is none of this device any more: who was only in it goes out of the list, and nobody here belongs to it. */
  leaveAccount(): void {
    const k = this.read();
    for (const p of this.all) if (p.away && p.slot !== '') { delete k.list[p.slot]; if (k.now === p.slot) k.now = ''; } else this.unbind(p.slot);
    k.uid = null;
    this.keep(k);
  }
  /**
   * What the account says about its profiles comes to what is here. Somebody in a place that the account has given to somebody else moves to a free one and counts as new; who was deleted there goes here, too.
   * True: that was the player of this page, which has to be loaded anew.
   */
  take(uid: string, people: People): boolean {
    const k = this.read();
    let me = false;
    const out = (slot: Slot): void => { delete k.list[slot]; if (slot === this.slot) { k.now = ''; me = true; } else if (k.now === slot) k.now = ''; };
    // (First those who go: that makes room.)
    for (const slot of SLOTS) { const here = k.list[slot]; if (here && slot !== '' && people.gone.includes(here.born)) { this.clear(slot); out(slot); } }
    for (const slot of SLOTS) {
      const here = k.list[slot], there = people.list[slot];
      if (here && there && here.born !== there.born) {
        // (The first place is one person's with and without an account: what is in it is brought together by the rules for a first time.)
        if (slot !== '' && this.has(slot)) {
          const to = SLOTS.find(s => s !== '' && !k.list[s] && !people.list[s]);
          // (No place is left: it stays as it is, and keeps out of the account.)
          if (to === undefined) continue;
          this.move(slot, to);
          k.list[to] = here;
          if (slot === this.slot) { k.now = to; me = true; } else if (k.now === slot) k.now = to;
        }
      } else if (here && !there && slot !== '' && !this.has(slot)) {
        // (It was only in the account, and is not any more.)
        out(slot);
      }
      if (there && (slot === '' || !this.has(slot))) k.list[slot] = { ...there };
    }
    k.uid = uid;
    this.keep(k);
    return me;
  }

  // ----------------------------------------------------------------

  /** Whether anything of this player is on the device. */
  private has(slot: Slot): boolean { const s = this.deps.of(slot); return slot === '' || OWN_KEYS.some(k => s.get(k) !== null); }
  private free(): Slot | null { const { list } = this.read(); return SLOTS.find(s => !list[s]) ?? null; }
  private clear(slot: Slot): void { const s = this.deps.of(slot); for (const k of OWN_KEYS) s.remove(k); }
  private unbind(slot: Slot): void { const s = this.deps.of(slot); s.remove(LEDGER); s.remove(ASKED); }
  private move(from: Slot, to: Slot): void {
    const a = this.deps.of(from), b = this.deps.of(to);
    this.clear(to);
    for (const key of OWN_KEYS) { const v = a.get(key); if (v !== null && key !== LEDGER && key !== ASKED) b.set(key, v); }
    this.clear(from);
  }
  private chance(): string { return Array.from(this.deps.random?.() ?? globalThis.crypto.getRandomValues(new Uint8Array(12)), b => (b % 36).toString(36)).join('').padEnd(8, '0').slice(0, 12); }
  private read(): Kept {
    let x: unknown = null;
    try { x = JSON.parse(this.deps.device.get(PROFILES_KEY) ?? 'null'); } catch { /* begins anew: who is in which place is lost, not what they have */ }
    const list = readList(isObj(x) ? x.list : null), now = isObj(x) && isSlot(x.now) && list[x.now] ? x.now : '';
    return { now, list, uid: isObj(x) && typeof x.uid === 'string' ? x.uid : null };
  }
  private keep(k: Kept): void { this.deps.device.set(PROFILES_KEY, JSON.stringify(k)); for (const fn of [...this.listeners]) fn(); }
}
