// The ledger of an account on this device: whose copy the saves here are, and under which mark (a hash) and time each last build, each
// design, the name and each part of the settings were last known. What differs from its mark was changed here since. Pure but for reading and writing it.
// Why it is so: docs/accounts.md.

import type { CampaignCopy, Design } from '../campaign';
import { readDesign } from '../campaign/designs';
import type { Progress } from '../campaign/progress';
import { progressOf } from '../campaign/progress';
import type { Obj } from '../campaign/read';
import { isObj, readBuild } from '../campaign/read';
import { RESULTS } from '../campaign/store';
import type { KeyStore } from '../session/store';
import type { Part } from '../settings';
import { PARTS } from '../settings';
import type { BuildOp } from '../sim/types';

/** In the store of the campaign. */
export const LEDGER_KEY = 'rrr.account';
/** Goes up when an older page could no longer make sense of it: that page then leaves the account alone. */
const FORMAT = 1;

/** What has a time of its own. (Results and statistics have none: of those the better ones, or the greater numbers, are always kept.) */
export const ITEMS = ['builds', 'designs', 'profile'] as const;
export type Items = (typeof ITEMS)[number];
/** Among the items of the profile; the others are the parts of the settings (`PARTS`), each with a time of its own. */
export const NAME = 'name';
/** The parts of the settings that were ever changed, as `SettingsBook.partText` gives them. */
export type PartTexts = Partial<Record<Part, string>>;

/**
 * `mark`: of the content; '' is a design that was deleted. `due`: made on this device, and the account does not have it yet. `fresh`: a design made under a
 * name that was free here, so that another one the account may have under it is no older version of this one. `after`: when the design was deleted that had the name before.
 * `from`: where the design comes from. All later versions of it keep that, and one of the same name made anew has another. `lost`: the `from` of the deleted one before it.
 */
export interface Version { at: number; mark: string; due?: true; fresh?: true; after?: number; from?: string; lost?: string }
/**
 * `is`: what the store of this device has. `next`: what it may have as well, because it was about to be written or did not fit. A page that is closed
 * between two writes, or a full store, is so never mistaken for a change by the player. `seen`: the time of what the account has instead, where the device
 * does not have that: it was deleted, waits for room, or only a newer version of the game can read it. What the player makes here now came later.
 */
export interface Entry { is?: Version; next?: Version; seen?: number }
export type Versions = Record<Items, Map<string, Version>>;

export interface Ledger {
  uid: string;
  /**
   * The first sync is putting the account's saves onto the device, or could not end that. So this says only whose copy it is: for the rules it is as if there
   * were no ledger yet.
   */
  first: boolean;
  /** When this device last heard from the account; 0: never. */
  synced: number;
  /** The account had saves then. If it has none at all the next time, they were deleted on purpose. */
  filled: boolean;
  /** The account is being deleted, or its saves are gone: nothing is sent there until the player says so. */
  erased: boolean;
  /** Designs of the account that have no room here. */
  waiting: number;
  /** The mark of the results that the account has. */
  results: string;
  /** The same of the statistics. */
  stats: string;
  entries: Record<Items, Map<string, Entry>>;
}

/** Everything of this device that is synced. `name`: null when there is none (an empty field is none either). */
export interface Copy extends CampaignCopy {
  name: string | null;
  looseName: boolean;
  settings: PartTexts;
  /** The statistics, as `StatsBook.text` gives them. */
  stats: string | null;
  /** Keys of the designs that this page had when it last looked. */
  had: ReadonlySet<string>;
}

export function newLedger(uid: string): Ledger {
  return { uid, first: false, synced: 0, filled: false, erased: false, waiting: 0, results: '', stats: '', entries: { builds: new Map(), designs: new Map(), profile: new Map() } };
}

// ---------------------------------------------------------------- marks

/** JSON with its keys in order, so that the same content always gives the same text. */
export function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join()}]`;
  if (isObj(x)) return `{${Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(x[k])}`).join()}}`;
  return JSON.stringify(x) ?? 'null';
}
/** A hash of 53 bits (two halves that mix with each other): plenty for some hundred things of one player. Never ''. */
export function markOf(x: unknown): string {
  const text = canonical(x);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const plain = (x: unknown): unknown => JSON.parse(JSON.stringify(x));
// (As they are when read again: a page that has just made one may have it in a slightly different form.)
export const cleanBuild = (build: readonly BuildOp[]): readonly BuildOp[] => readBuild(plain(build)) ?? build;
export const cleanRig = (d: Design): Design => readDesign(plain(d)) ?? d;
export const buildMark = (build: readonly BuildOp[]): string => markOf(cleanBuild(build));
export const rigMark = (d: Design): string => markOf(cleanRig(d));
export const partMark = (text: string): string => markOf(JSON.parse(text));

/** Names of designs that are the same to the player have the same key (as `sameName`). */
export const keyOf = (name: string): string => name.trim().toLowerCase();

/** Whether there is anything to tell of a mission besides its build. */
export const hasResults = (progress: Progress, id: string): boolean => RESULTS.some(k => progressOf(progress, id)[k]);
export function resultsMark(progress: Progress): string {
  const ids = Object.keys(progress.missions).filter(id => hasResults(progress, id)).sort();
  return ids.length === 0 ? '' : markOf(ids.map(id => [id, ...RESULTS.map(k => progressOf(progress, id)[k] ?? -1)]));
}

// ---------------------------------------------------------------- times

/** The last moment a clock can show. */
const LAST = 8.64e15;
export const isTime = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= LAST;
/** The time of a change: the clock's, but later than everything the player may have seen before it. */
export function timeAfter(now: number, ...seen: (number | undefined)[]): number {
  return Math.min(LAST, Math.max(isTime(Math.floor(now)) ? Math.floor(now) : 0, ...seen.map(t => (t === undefined ? 0 : t + 1))));
}

// ---------------------------------------------------------------- what has changed here

/** What the device has of a kind: its marks, those that are not in the store, and those that nothing may be done about. */
// `had`: what this page had when it last looked. `names`: they are called as the player likes, so two devices may use a name for different things.
interface Here { marks: Map<string, string>; loose(key: string): boolean; skip: ReadonlySet<string>; /** One that is missing was deleted by the player. */ deletes: boolean; had: ReadonlySet<string>; names: boolean }

/** What only a newer version of the game can read, and this one therefore leaves alone. */
export function skipOf(copy: Copy): Record<Items, ReadonlySet<string>> {
  return { builds: new Set(copy.unread.builds.filter(id => !copy.loose.builds.includes(id))), designs: new Set(copy.unread.designs.map(keyOf)), profile: new Set() };
}

export function hereOf(copy: Copy): Record<Items, Here> {
  const skip = skipOf(copy);
  const builds = new Map<string, string>();
  for (const [id, m] of Object.entries(copy.progress.missions)) if (m.build && !skip.builds.has(id)) builds.set(id, buildMark(m.build));
  const profile = new Map<string, string>(copy.name === null ? [] : [[NAME, markOf(copy.name)]]);
  for (const p of PARTS) { const text = copy.settings[p]; if (text !== undefined) profile.set(p, partMark(text)); }
  return {
    builds: { marks: builds, loose: id => copy.loose.builds.includes(id), skip: skip.builds, deletes: false, had: new Set(), names: false },
    designs: { marks: new Map(copy.designs.map(d => [keyOf(d.name), rigMark(d)])), loose: () => copy.loose.designs, skip: skip.designs, deletes: copy.known, had: copy.had, names: true },
    // (Settings that the store did not take are not in the copy either: it has what is stored.)
    profile: { marks: profile, loose: key => key === NAME && copy.looseName, skip: skip.profile, deletes: false, had: new Set(), names: false },
  };
}

/** What becomes of an entry when its item is `v` now (undefined: there is none, and nothing is known of it). `loose`: the store may not have it. */
export function entryFor(old: Entry | undefined, v: Version, loose: boolean): Entry | undefined {
  if (loose && old?.is?.mark !== v.mark) {
    // (Once the account has `v`, what came before it need not be sent any more. But a design the account may never have had is still that.)
    const is = old?.is && (v.due || old.is.fresh ? old.is : { at: old.is.at, mark: old.is.mark, ...originOf(old.is) });
    return { ...(is ? { is } : {}), next: v };
  }
  // Of a deletion that the account knows of only the time counts (`seen`).
  return v.mark === '' && !v.due ? undefined : { is: v };
}

type Origin = Pick<Version, 'fresh' | 'after' | 'from' | 'lost'>;
/** What stays the same from one version of a design to the next. */
export const originOf = (v: Version): Origin => ({
  ...(v.fresh ? { fresh: true as const } : {}), ...(v.after === undefined ? {} : { after: v.after }), ...(v.from === undefined ? {} : { from: v.from }), ...(v.lost === undefined ? {} : { lost: v.lost }),
});
/** The origin of a design that is made now: a new one, or that of what the player has seen under this name. */
function originNow({ is, next }: Entry, had: boolean, from: string): Origin {
  if (is && is.mark !== '') return originOf(is);
  // (What is about to come from the account is not known to the player before it has been shown.)
  if (next && next.mark !== '' && (next.fresh || had)) return originOf(next);
  const gone = is ?? (next?.due && next.mark === '' ? next : undefined);
  const after = gone?.fresh ? gone.after : gone?.at, lost = gone?.fresh ? gone.lost : gone?.from;
  return { fresh: true, from, ...(after === undefined ? {} : { after }), ...(lost === undefined ? {} : { lost }) };
}
export const newFrom = (at: number, mark: string): string => `${at.toString(36)}-${mark}`;

function noteOne(old: Entry | undefined, mark: string | undefined, here: Here, key: string, now: number): { entry: Entry | undefined; version: Version | undefined } {
  const { is, next } = old ?? {};
  const loose = here.loose(key);
  if (mark === undefined) {
    const missed = here.deletes && here.had.has(key);
    if (next?.mark === '') return { entry: entryFor(old, next, loose), version: next };
    if (is?.mark === '' && !(next && missed)) return { entry: old, version: is };
    // The store has lost it, or cannot be read. Should it come up again it is still the version it was.
    if (!here.deletes) return { entry: is ? { next: is, ...(old?.seen === undefined ? {} : { seen: old.seen }) } : old, version: undefined };
    // (Never seen in the store, so it may simply never have got there. Unless the page has shown it.)
    if (!is && !(next && missed)) return { entry: old, version: undefined };
    const last = next && missed && !(is && is.mark !== '') ? next : is;
    const gone: Version = { at: timeAfter(now, is?.at, next?.at, old?.seen), mark: '', due: true, ...(last ? originOf(last) : {}) };
    return { entry: entryFor(old, gone, loose), version: gone };
  }
  if (is?.mark === mark) return { entry: old, version: is };
  if (next?.mark === mark) return { entry: entryFor(old, next, loose), version: next };
  const at = timeAfter(now, is?.at, next?.at, old?.seen);
  const made: Version = { at, mark, due: true, ...(here.names ? originNow(old ?? {}, here.had.has(key), newFrom(at, mark)) : {}) };
  return { entry: entryFor(old, made, loose), version: made };
}

/**
 * Writes down what the player has changed since the last time, with the time of now. The versions are those of everything on the device, and
 * of what was deleted there and the account may still have. `quiet`: the ledger does not mention what only this page has.
 */
export function note(copy: Copy, ledger: Ledger, now: number, quiet = false): { ledger: Ledger; versions: Versions } {
  const here = hereOf(copy);
  const versions: Versions = { builds: new Map(), designs: new Map(), profile: new Map() };
  const entries: Ledger['entries'] = { builds: new Map(), designs: new Map(), profile: new Map() };
  for (const kind of ITEMS) {
    const old = ledger.entries[kind], h = here[kind];
    for (const key of new Set([...old.keys(), ...h.marks.keys()])) {
      if (h.skip.has(key)) { const e = old.get(key); if (e) entries[kind].set(key, e); continue; }
      const { entry, version } = noteOne(old.get(key), h.marks.get(key), h, key, now);
      const kept = quiet && h.loose(key) ? old.get(key) : entry;
      if (kept) entries[kind].set(key, kept);
      if (version) versions[kind].set(key, version);
    }
  }
  return { ledger: { ...ledger, entries }, versions };
}

export const versionName = (kind: Items, key: string, v: Version): string => `${kind} ${key} ${v.at} ${v.mark}`;
/** Of these names: what changes all the time, or with every step of a slider, and may wait a while. */
export const canWait = (pending: string): boolean => pending.startsWith('builds ') || (pending.startsWith('profile ') && !pending.startsWith(`profile ${NAME} `));
/** Numbers that only grow and are never lost by waiting: they go with whatever else is sent, and when a match or a mission is over. */
export const isCount = (pending: string): boolean => pending.startsWith('stats ');
export const statsMark = (copy: Copy): string => (copy.stats === null ? '' : markOf(copy.stats));
/** A name for each thing on this device that the account does not have. `known`: the marks of the results and statistics it has. */
export function pendingOf(versions: Versions, known: Pick<Ledger, 'results' | 'stats'>, copy: Copy): string[] {
  const out = ITEMS.flatMap(kind => [...versions[kind]].filter(([, v]) => v.due).map(([key, v]) => versionName(kind, key, v)));
  const results = resultsMark(copy.progress), stats = statsMark(copy);
  if (results !== '' && results !== known.results) out.push(`results ${results}`);
  if (stats !== '' && stats !== known.stats) out.push(`stats ${stats}`);
  return out;
}

// ---------------------------------------------------------------- sent without an answer yet

/** Beside the ledger, until an answer has come. */
export const ASKED_KEY = 'rrr.account.asked';
/** An item that is changed again and again while no sync ever ends: so many of its versions are remembered. */
const ASKED_MAX = 20;
/**
 * What the device had each time it asked an account for the first time, and later each design that was changed here. The answer may be lost although the saves have arrived: then the account has
 * the device's own older version of something, and that must not be taken for somebody else's. (Rigs without their names, which may have got a number.)
 */
export interface Asked { uid: string; marks: Record<Items, Map<string, string[]>> }

export const namelessMark = (d: Design): string => rigMark({ ...d, name: 'Rig' });

export function loadAsked(store: KeyStore, uid: string): Asked | null {
  try {
    const x: unknown = JSON.parse(store.get(ASKED_KEY) ?? 'null');
    if (!isObj(x) || x.v !== FORMAT || x.uid !== uid) return null;
    const read = (all: unknown): Map<string, string[]> => new Map((isObj(all) ? Object.entries(all) : []).map(([key, m]) => [key, Array.isArray(m) ? m.filter((q): q is string => typeof q === 'string') : []]));
    return { uid, marks: { builds: read(x.builds), designs: read(x.designs), profile: read(x.profile) } };
  } catch {
    return null;
  }
}
/** Adds what the device has now, and gives back everything asked so far. `versions`: there is a ledger, and only designs that were changed here matter. */
export function saveAsked(store: KeyStore, uid: string, copy: Copy, versions: Versions | null): Asked {
  const asked = loadAsked(store, uid) ?? { uid, marks: { builds: new Map(), designs: new Map(), profile: new Map() } };
  let more = false;
  const add = (kind: Items, key: string, mark: string): void => {
    const old = asked.marks[kind].get(key) ?? [];
    if (old.includes(mark)) return;
    asked.marks[kind].set(key, [...old, mark].slice(-ASKED_MAX));
    more = true;
  };
  for (const d of copy.designs) if (!versions || versions.designs.get(keyOf(d.name))?.due) add('designs', keyOf(d.name), namelessMark(d));
  if (!versions) {
    const here = hereOf(copy);
    for (const [id, mark] of here.builds.marks) add('builds', id, mark);
    for (const [key, mark] of here.profile.marks) add('profile', key, mark);
  }
  if (!more) return asked;
  const out = (kind: Items): Obj => Object.fromEntries(asked.marks[kind]);
  try { store.set(ASKED_KEY, JSON.stringify({ v: FORMAT, uid, builds: out('builds'), designs: out('designs'), profile: out('profile') })); } catch { /* blocked: this page knows it */ }
  return asked;
}

// ---------------------------------------------------------------- in the store

const versionOut = (v: Version): Obj => ({ at: v.at, mark: v.mark, ...(v.due ? { due: true } : {}), ...originOf(v) });
export function ledgerText(ledger: Ledger): string {
  const { entries, ...rest } = ledger;
  const out = (kind: Items): Obj => Object.fromEntries([...entries[kind]].map(([key, e]) => [key, { ...(e.is ? { is: versionOut(e.is) } : {}), ...(e.next ? { next: versionOut(e.next) } : {}), ...(e.seen === undefined ? {} : { seen: e.seen }) }]));
  return JSON.stringify({ v: FORMAT, ...rest, builds: out('builds'), designs: out('designs'), profile: out('profile') });
}

export const isFrom = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 40;
function readVersion(x: unknown): Version | undefined {
  if (!isObj(x) || !isTime(x.at) || typeof x.mark !== 'string' || x.mark.length > 20) return undefined;
  return { at: x.at, mark: x.mark, ...(x.due === true ? { due: true as const } : {}), ...(x.fresh === true ? { fresh: true as const } : {}), ...(isTime(x.after) ? { after: x.after } : {}), ...(isFrom(x.from) ? { from: x.from } : {}), ...(isFrom(x.lost) ? { lost: x.lost } : {}) };
}
function readEntries(x: unknown): Map<string, Entry> {
  const out = new Map<string, Entry>();
  for (const [key, raw] of isObj(x) ? Object.entries(x) : []) {
    const is = readVersion(isObj(raw) ? raw.is : null), next = readVersion(isObj(raw) ? raw.next : null);
    const seen = isObj(raw) && isTime(raw.seen) ? raw.seen : undefined;
    if (is || next || seen !== undefined) out.set(key, { ...(is ? { is } : {}), ...(next ? { next } : {}), ...(seen === undefined ? {} : { seen }) });
  }
  return out;
}

/** 'newer': a newer version of the game keeps the account of this device. */
export function loadLedger(store: KeyStore): Ledger | 'newer' | null {
  try {
    const x: unknown = JSON.parse(store.get(LEDGER_KEY) ?? 'null');
    if (!isObj(x) || typeof x.v !== 'number') return null;
    if (x.v > FORMAT) return 'newer';
    if (x.v !== FORMAT || typeof x.uid !== 'string' || x.uid === '') return null;
    return {
      uid: x.uid, first: x.first === true, synced: isTime(x.synced) ? x.synced : 0, filled: x.filled === true, erased: x.erased === true,
      waiting: isTime(x.waiting) ? x.waiting : 0, results: typeof x.results === 'string' ? x.results : '', stats: typeof x.stats === 'string' ? x.stats : '',
      entries: { builds: readEntries(x.builds), designs: readEntries(x.designs), profile: readEntries(x.profile) },
    };
  } catch {
    return null;
  }
}

/** Whether it is really stored. False: the old one still is, or none. */
export function saveLedger(store: KeyStore, ledger: Ledger): boolean {
  const text = ledgerText(ledger);
  try {
    if (store.get(LEDGER_KEY) === text || store.set(LEDGER_KEY, text)) return true;
    // (One that only this page knows would be worse than none: the saves would stay without it.)
    store.forget?.(LEDGER_KEY);
  } catch { /* blocked */ }
  return false;
}
