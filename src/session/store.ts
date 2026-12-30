// Where a page keeps small things on the device (the player's name, the device token). Every key
// starts with `rrr.`: the published site shares its storage with the owner's other games.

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
export function webStore(pick: () => Storage | undefined): KeyStore {
  const fallback = memoryStore();
  const store = (): Storage | null => {
    try { return pick() ?? null; } catch { return null; }
  };
  return {
    get(k): string | null {
      try { const v = store()?.getItem(k); if (v != null) return v; } catch { /* fall back */ }
      return fallback.get(k);
    },
    set(k, v): boolean {
      try { const s = store(); if (s) { s.setItem(k, v); fallback.remove(k); return true; } } catch { /* fall back */ }
      fallback.set(k, v);
      return false;
    },
    remove(k): void {
      try { store()?.removeItem(k); } catch { /* blocked */ }
      fallback.remove(k);
    },
    forget(k): void { fallback.remove(k); },
  };
}

export const localStorageStore = (): KeyStore => webStore(() => globalThis.localStorage);
export const sessionStorageStore = (): KeyStore => webStore(() => globalThis.sessionStorage);
