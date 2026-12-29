// Progress and designs on the device. Storage may be full, blocked, broken, or written by a newer version: none of it may ever
// stop the game or lose what is there. Reading and writing only; what is merged with what is in campaign.ts.

import type { KeyStore } from '../session/store';
import type { Design } from './designs';
import { readDesigns } from './designs';
import type { Progress } from './progress';
import { readProgress } from './progress';
import { isObj } from './read';

export const CAMPAIGN_KEY = 'rrr.campaign';
export const DESIGNS_KEY = 'rrr.designs';
/** Goes up when an older page could no longer make sense of what is stored (or would drop much of it). */
export const FORMAT = 1;

/** `value`: null when nothing usable is stored. `newer`: a newer version wrote it, and this one must not write over it. */
export interface Kept<T> { value: T | null; newer: boolean }
/** `slim`: there was no room for the builds, only for the results. */
export type Wrote = 'all' | 'slim' | 'none';

function load<T>(store: KeyStore, key: string, read: (x: Record<string, unknown>) => T): Kept<T> {
  try {
    const text = store.get(key);
    const x: unknown = text === null ? null : JSON.parse(text);
    if (!isObj(x) || typeof x.v !== 'number') return { value: null, newer: false };
    return x.v === FORMAT ? { value: read(x), newer: false } : { value: null, newer: x.v > FORMAT };
  } catch {
    return { value: null, newer: false };
  }
}
/** Whether the store really has it now: one that is full says nothing. */
function save(store: KeyStore, key: string, x: object): boolean {
  try {
    const text = JSON.stringify({ v: FORMAT, ...x });
    store.set(key, text);
    return store.get(key) === text;
  } catch {
    return false;
  }
}

/** The same without the last builds, which take by far the most room. */
export function withoutBuilds(progress: Progress): Progress {
  return { missions: Object.fromEntries(Object.entries(progress.missions).map(([id, { build: _build, ...rest }]) => [id, rest])) };
}

export function loadProgress(store: KeyStore): Kept<Progress> {
  return load(store, CAMPAIGN_KEY, x => readProgress(x).progress);
}
export function saveProgress(store: KeyStore, progress: Progress): Wrote {
  if (save(store, CAMPAIGN_KEY, { missions: progress.missions })) return 'all';
  return save(store, CAMPAIGN_KEY, { missions: withoutBuilds(progress).missions }) ? 'slim' : 'none';
}
export function loadDesigns(store: KeyStore): Kept<Design[]> {
  return load(store, DESIGNS_KEY, x => readDesigns(x.designs).designs);
}
export function saveDesigns(store: KeyStore, designs: readonly Design[]): boolean {
  return save(store, DESIGNS_KEY, { designs });
}
