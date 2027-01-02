// Progress and designs on the device. Storage may be full, blocked, broken, or written by a newer version: none of it may ever
// stop the game or lose what is there. Reading and writing only; what is merged with what is in campaign.ts.
//
// Another tab may run a newer version of the game and know parts that this one does not. What is not understood is
// therefore never just left out when writing: it goes back as it was found.

import type { KeyStore } from '../session/store';
import type { Design } from './designs';
import { cleanDesignName, readDesigns } from './designs';
import type { MissionProgress, Progress } from './progress';
import { readProgress } from './progress';
import type { Obj } from './read';
import { isObj, readBuild } from './read';
import { sameName } from '../session/room';

export const CAMPAIGN_KEY = 'rrr.campaign';
export const DESIGNS_KEY = 'rrr.designs';
/** Goes up when an older page could no longer make sense of what is stored. */
export const FORMAT = 1;

/** `value`: null when nothing usable is stored. `newer`: a newer version wrote it, and this one must not write over it. */
export interface Kept<T> { value: T | null; newer: boolean }
/** `results`: cogs, times, money and tries are stored. `missing`: the missions whose last build is not. */
export interface Wrote { results: boolean; missing: string[] }

function load<T>(store: KeyStore, key: string, read: (x: Obj) => T): Kept<T> {
  try {
    const text = store.get(key);
    const x: unknown = text === null ? null : JSON.parse(text);
    if (!isObj(x) || typeof x.v !== 'number') return { value: null, newer: false };
    return x.v === FORMAT ? { value: read(x), newer: false } : { value: null, newer: x.v > FORMAT };
  } catch {
    return { value: null, newer: false };
  }
}
/** Whether the store will still have it when the page is opened again. */
function save(store: KeyStore, key: string, x: object): boolean {
  try { return store.set(key, JSON.stringify({ v: FORMAT, ...x })); } catch { return false; }
}

/** The same without the last builds, which take by far the most room. */
export function withoutBuilds(progress: Progress): Progress {
  return { missions: Object.fromEntries(Object.entries(progress.missions).map(([id, { build: _build, ...rest }]) => [id, rest])) };
}

export function loadProgress(store: KeyStore, ids: readonly string[]): Kept<Progress> {
  return load(store, CAMPAIGN_KEY, x => readProgress(x, ids).progress);
}

const KNOWN: ReadonlySet<string> = new Set(['cogs', 'cogs2', 'best', 'least', 'tries', 'fails', 'build'] satisfies (keyof MissionProgress)[]);
/** What a mission's results are, in contrast to its last build. */
export const RESULTS = ['cogs', 'cogs2', 'best', 'least', 'tries', 'fails'] as const;

/**
 * Writes the progress. `own`: the missions whose last build is this page's; of the others one that this version cannot read stays as
 * it is. If there is not room for everything, only those new builds are left out, and the ones that were there before stay. All builds
 * go only when a new cog could not be kept otherwise.
 */
export function saveProgress(store: KeyStore, progress: Progress, own: ReadonlySet<string>): Wrote {
  const found = load(store, CAMPAIGN_KEY, x => (isObj(x.missions) ? x.missions : {}));
  const all = Object.entries(progress.missions);
  if (found.newer) return { results: false, missing: [...own] };
  const there = (id: string): Obj => { const x = found.value?.[id]; return isObj(x) ? x : {}; };
  const foreign = (id: string): boolean => { const { build } = there(id); return build !== undefined && !own.has(id) && readBuild(build) === null; };
  const write = (buildOf: (id: string, m: MissionProgress) => unknown): boolean => save(store, CAMPAIGN_KEY, {
    missions: Object.fromEntries(all.map(([id, m]) => {
      const build = buildOf(id, m), more = Object.entries(there(id)).filter(([k]) => !KNOWN.has(k)), results = Object.entries(m).filter(([k]) => k !== 'build');
      return [id, { ...Object.fromEntries([...more, ...results]), ...(build === undefined ? {} : { build }) }];
    })),
  });
  const normal = (id: string, m: MissionProgress): unknown => (foreign(id) ? there(id).build : m.build);

  if (write(normal)) return { results: true, missing: [] };
  const missing = [...own].filter(id => progress.missions[id]?.build !== undefined);
  // (Only a build is new, and has no room: what is stored is as good as it gets.)
  if (all.every(([id, m]) => RESULTS.every(k => there(id)[k] === m[k]))) return { results: true, missing };
  if (write((id, m) => (own.has(id) ? there(id).build : normal(id, m))) || write((id, m) => (own.has(id) ? undefined : normal(id, m)))) return { results: true, missing };
  const cog = all.some(([id, m]) => { const { cogs, cogs2 } = there(id), is = (v: unknown): number => (typeof v === 'number' ? v : 0); return (m.cogs & ~is(cogs)) !== 0 || ((m.cogs2 ?? 0) & ~is(cogs2)) !== 0; });
  if (cog && write(() => undefined)) return { results: true, missing: all.filter(([, m]) => m.build !== undefined).map(([id]) => id) };
  return { results: false, missing };
}

export function loadDesigns(store: KeyStore): Kept<Design[]> {
  return load(store, DESIGNS_KEY, x => readDesigns(x.designs).designs);
}
/** What is stored and only a newer version can read: missions with such a last build, and names of such designs. */
export function loadUnread(store: KeyStore): { builds: string[]; designs: string[] } {
  const builds = load(store, CAMPAIGN_KEY, x => (isObj(x.missions) ? Object.entries(x.missions) : [])
    .filter(([, m]) => isObj(m) && m.build !== undefined && readBuild(m.build) === null).map(([id]) => id));
  const designs = load(store, DESIGNS_KEY, x => readDesigns(x.designs).unread.map(d => cleanDesignName(d.name)));
  return { builds: builds.value ?? [], designs: designs.value ?? [] };
}
/** `replaced`: names under which this page has saved another rig: one of that name that it cannot read is gone. */
export function saveDesigns(store: KeyStore, designs: readonly Design[], replaced: ReadonlySet<string>): boolean {
  const found = load(store, DESIGNS_KEY, x => readDesigns(x.designs).unread);
  if (found.newer) return false;
  const unread = (found.value ?? []).filter(o => ![...replaced].some(name => sameName(cleanDesignName(o.name), name)));
  return save(store, DESIGNS_KEY, { designs: [...designs, ...unread] });
}
