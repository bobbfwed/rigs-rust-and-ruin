// Where a page keeps small things on the device (the player's name, the device token). Every key
// starts with `rrr.`: the published site shares its storage with the owner's other games. With several profiles on a device each has
// keys of its own (src/profiles/keys.ts); who uses a store never notices.

import type { Slot } from '../profiles/keys';
import { keyIn, mayWrite, ownKey } from '../profiles/keys';

export interface KeyStore {
  get(key: string): string | null;
  /** Store a value. False: it could not be kept durably, and is there for this page only (`get` may still give what was there before). */
  set(key: string, value: string): boolean;
  remove(key: string): void;
  /** Let go of a value that only this page has, because it could not be kept. What is really stored stays. */
  forget?(key: string): void;
}

export const KEY_PREFIX = 'rrr.';

export function memoryStore(): KeyStore {
  const data = new Map<string, string>();
  return {
    get: (k): string | null => data.get(k) ?? null,
    set: (k, v): boolean => { data.set(k, v); return true; },
    remove: (k): void => { data.delete(k); },
  };
}

/** A browser store (localStorage or sessionStorage); blocked or full: this page's memory instead. */
export function webStore(pick: () => Storage | undefined, at: (key: string) => string = k => k, writes: (key: string) => boolean = () => true): KeyStore {
  const fallback = memoryStore();
  const store = (): Storage | null => {
    try { return pick() ?? null; } catch { return null; }
  };
  return {
    get(k): string | null {
      try { const v = store()?.getItem(at(k)); if (v != null) return v; } catch { /* fall back */ }
      return fallback.get(k);
    },
    set(k, v): boolean {
      if (!writes(k)) return true;
      try { const s = store(); if (s) { s.setItem(at(k), v); fallback.remove(k); return true; } } catch { /* fall back */ }
      fallback.set(k, v);
      return false;
    },
    remove(k): void {
      if (!writes(k)) return;
      try { store()?.removeItem(at(k)); } catch { /* blocked */ }
      fallback.remove(k);
    },
    forget(k): void { fallback.remove(k); },
  };
}

/** That of the player whose page this is. */
export const localStorageStore = (): KeyStore => webStore(() => globalThis.localStorage, ownKey, mayWrite);
/** The same by the browser's own names, for the small things of the screen; null: there is none. */
export function ownStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  try { const s = globalThis.localStorage; return { getItem: k => s.getItem(ownKey(k)), setItem: (k, v) => { s.setItem(ownKey(k), v); }, removeItem: (k) => { s.removeItem(ownKey(k)); } }; } catch { return null; }
}
/** That of the player in this place, whoever plays now. */
export const slotStore = (slot: Slot): KeyStore => webStore(() => globalThis.localStorage, k => keyIn(slot, k));
export const sessionStorageStore = (): KeyStore => webStore(() => globalThis.sessionStorage);
