// Brings the saves of this device and those of the account together: the copy both have afterwards, and the documents that have to be written for it.
// Pure, and the only place where anything is decided about the saves. All devices must come to the same result in whatever order they
// sync, and nothing may be lost: docs/accounts.md.

import type { Design } from '../campaign';
import { DESIGNS_MAX, cleanDesignName } from '../campaign';
import { numbered, placeFor, readDesign, sameRig } from '../campaign/designs';
import type { Progress } from '../campaign/progress';
import { isMissionId, mergeProgress, readProgress, withBuild } from '../campaign/progress';
import type { Obj } from '../campaign/read';
import { isCount, isObj, readBuild } from '../campaign/read';
import { withoutBuilds } from '../campaign/store';
import { NAME_MAX, cleanName } from '../session/room';
import type { Part } from '../settings';
import { PARTS, tidyText } from '../settings';
import { isDeviceId, isEmptyStats, mergeStats, readStats, statsText } from '../stats/stats';
import type { BuildOp } from '../sim/types';
import type { Asked, Copy, Entry, Ledger, PartTexts, Version, Versions } from './ledger';
import { NAME, cleanBuild, cleanRig, hasResults, hereOf, isFrom, isTime, keyOf, markOf, namelessMark, newFrom, note, partMark, rigMark, skipOf, timeAfter } from './ledger';
import type { CloudDoc, CloudDocs, DocKind } from './types';
import { DOC_KINDS, DOC_MAX } from './types';

/** Goes up when an older version of the game could no longer make sense of the documents: it then leaves them alone. */
export const DOC_FORMAT = 1;
/** So many deleted designs stay in the account, by name and time. */
export const GONE_MAX = 200;

/** A name as it may be used, or null. */
export function readName(x: unknown): string | null { return cleanName(x).slice(0, NAME_MAX).trim() || null; }

// ---------------------------------------------------------------- reading the documents

/** Null: from a newer version, neither read nor written. What cannot be read at all counts as empty. */
function readDoc(doc: CloudDoc | undefined): Obj | null {
  if (!doc) return {};
  if (doc.v > DOC_FORMAT) return null;
  try { const x: unknown = JSON.parse(doc.data); return isObj(x) ? x : {}; } catch { return {}; }
}
/** The document to write, or null if it would be as it was found. */
function docOf(found: CloudDoc | undefined, old: Obj, now: Obj): CloudDoc | null {
  const data = JSON.stringify(now);
  const nothing = !found && Object.values(now).every(x => (isObj(x) || Array.isArray(x)) && Object.keys(x).length === 0);
  return nothing || data === JSON.stringify(old) || data.length > DOC_MAX ? null : { v: DOC_FORMAT, data };
}
const timeOf = (x: unknown): number => (isTime(x) ? x : 0);

/** One thing in the account. `value` null: this version cannot read it, or it is deleted (then `mark` is ''). `from`: of designs, as in `Version`. */
interface Theirs<T> { at: number; mark: string; value: T | null; raw: Obj; from?: string }
/** The version a device has once it has taken this in. `mark`: what it is there. */
const taken = (t: { at: number; from?: string }, mark: string): Version => ({ at: t.at, mark, ...(t.from === undefined ? {} : { from: t.from }) });
/** Of two of the same key, which no version writes, the greater one counts. */
const greater = (a: { at: number; mark: string }, b: { at: number; mark: string }): boolean => a.at > b.at || (a.at === b.at && a.mark > b.mark);

function readBuilds(doc: Obj): Map<string, Theirs<BuildOp[]>> {
  const out = new Map<string, Theirs<BuildOp[]>>();
  for (const [id, raw] of isObj(doc.builds) ? Object.entries(doc.builds) : []) {
    if (isMissionId(id) && isObj(raw) && raw.build !== undefined) out.set(id, { at: timeOf(raw.at), mark: markOf(raw.build), value: readBuild(raw.build), raw });
  }
  return out;
}
/** Null: not understood, stays as it is. */
function readRig(raw: unknown): { key: string; theirs: Theirs<Design> } | null {
  if (!isObj(raw)) return null;
  const { design, gone } = raw;
  const key = keyOf(cleanDesignName(isObj(design) ? design.name : gone));
  if (key === '') return null;
  const more = { at: timeOf(raw.at), raw, ...(isFrom(raw.from) ? { from: raw.from } : {}) };
  return { key, theirs: isObj(design) ? { ...more, mark: markOf(design), value: readDesign(design) } : { ...more, mark: '', value: null } };
}
function readRigs(doc: Obj): Map<string, Theirs<Design>> {
  const out = new Map<string, Theirs<Design>>();
  for (const raw of listOf(doc)) {
    const rig = readRig(raw), old = rig && out.get(rig.key);
    if (rig && !(old && greater(old, rig.theirs))) out.set(rig.key, rig.theirs);
  }
  return out;
}
const listOf = (doc: Obj): unknown[] => (Array.isArray(doc.designs) ? (doc.designs as unknown[]) : []);
function readProfile(doc: Obj): Theirs<string> | undefined {
  const name = readName(doc.name);
  return name === null ? undefined : { at: timeOf(doc.at), mark: markOf(name), value: name, raw: doc };
}

/** The parts of the settings: `settings: { keys: { at, v: { ... } }, ... }`. Unknown ones are of a later version and stay as they are. */
function readSettings(doc: Obj): Map<Part, Theirs<string>> {
  const out = new Map<Part, Theirs<string>>(), all = isObj(doc.settings) ? doc.settings : {};
  for (const p of PARTS) {
    const raw = all[p];
    if (!isObj(raw) || raw.v === undefined) continue;
    const value = tidyText(p, JSON.stringify(raw.v));
    out.set(p, { at: timeOf(raw.at), mark: value === null ? markOf(raw.v) : partMark(value), value, raw });
  }
  return out;
}
/** `mine`, with what a later version has written into `raw` and this one did not find a meaning for (`read`). */
function withUnread(mine: Obj, raw: unknown, read: unknown): Obj {
  const out = { ...mine }, known = isObj(read) ? read : {};
  for (const [k, x] of isObj(raw) ? Object.entries(raw) : []) {
    if (isObj(x) && (out[k] === undefined || isObj(out[k]))) {
      const inner = withUnread((out[k] ?? {}) as Obj, x, known[k]);
      if (Object.keys(inner).length > 0) out[k] = inner;
    } else if (known[k] === undefined && out[k] === undefined) out[k] = x;
  }
  return out;
}

/** Whether the account has no saves at all. */
export const isEmpty = (docs: CloudDocs): boolean => DOC_KINDS.every(kind => !docs[kind]);

/** Whether there is anything in it that a player would miss: a result, a build or a design (also one that this version cannot read). The name, settings and statistics alone are nothing. */
export function hasSaves(docs: CloudDocs): boolean {
  const progress = readDoc(docs.progress), builds = readDoc(docs.builds), designs = readDoc(docs.designs);
  if (!progress || !builds || !designs) return true;
  return (isObj(progress.missions) && Object.keys(progress.missions).length > 0) || (isObj(builds.builds) && Object.keys(builds.builds).length > 0)
    || listOf(designs).some(raw => !isObj(raw) || typeof raw.gone !== 'string');
}

// ---------------------------------------------------------------- the rule

/**
 * Whether the version of this device goes to the account. What was not changed here never does: the account has had it, and whatever it
 * has now came later. Otherwise the later one counts, and of two of the same moment the one with the greater mark.
 */
const wins = (mine: Version, theirs: { at: number; mark: string } | undefined): boolean => !theirs || (mine.due === true && greater(mine, theirs));

// ---------------------------------------------------------------- the first time

/** What is known of a device that had no ledger, after its first look into the account. `names`: the names its designs get, by the key of the old ones. */
export interface Introduced { names: Map<string, string>; versions: Versions; seen: Seen }
/** The times of what the account has, for each thing that the device does not have so. */
export type Seen = Record<keyof Versions, Map<string, number>>;
/** The entries with what was seen in the account. */
export function withSeen(entries: Ledger['entries'], seen: Seen): Ledger['entries'] {
  const add = (kind: keyof Versions): Map<string, Entry> => {
    const out = new Map(entries[kind]);
    for (const [key, at] of seen[kind]) {
      const e = out.get(key);
      if (at > Math.max(e?.is?.at ?? -1, e?.next?.at ?? -1)) out.set(key, { ...e, seen: at });
    }
    return out;
  };
  return { builds: add('builds'), designs: add('designs'), profile: add('profile') };
}
const timesOf = (all: ReadonlyMap<string, { at: number }>): Map<string, number> => new Map([...all].map(([key, t]) => [key, t.at]));

const readable = (rigs: Map<string, Theirs<Design>>): Design[] => [...rigs.values()].flatMap(t => t.value ?? []);
const strange = (rigs: Map<string, Theirs<Design>>): string[] => [...rigs].filter(([, t]) => t.mark !== '' && !t.value).map(([key]) => key);

/**
 * With no ledger nothing tells what is new. So no design of the device is lost: one whose name the account has given to another gets a number, and
 * deletions do not touch it. Last builds, the name and each part of the settings are those of the account, where it has one. `asked`: what the device has sent there before
 * without hearing whether it arrived. Where the account has just that, the device's version of now is a change of it.
 */
export function introduce(copy: Copy, found: CloudDocs, now: number, asked: Asked | null = null): Introduced {
  const versions: Versions = { builds: new Map(), designs: new Map(), profile: new Map() }, names = new Map<string, string>();
  const here = hereOf(copy);
  const builds = readBuilds(readDoc(found.builds) ?? {}), rigs = readRigs(readDoc(found.designs) ?? {}), profile = readDoc(found.profile) ?? {}, name = readProfile(profile), settings = readSettings(profile);
  const first = (mark: string, t: { at: number } | undefined): Version => (t ? { at: t.at, mark } : { at: timeAfter(now), mark, due: true });
  /** The mark under which the device knows what the account has: its own, if it sent it itself, and else that of now, so that nothing seems changed. */
  const sent = (kind: 'builds' | 'profile', key: string, mark: string, t: { at: number; mark: string } | undefined): Version =>
    (t && asked?.marks[kind].get(key)?.includes(t.mark) ? { at: t.at, mark: t.mark } : first(mark, t));
  for (const [id, mark] of here.builds.marks) versions.builds.set(id, sent('builds', id, mark, builds.get(id)));
  for (const [key, mark] of here.profile.marks) versions.profile.set(key, sent('profile', key, mark, key === NAME ? name : settings.get(key as Part)));

  const placed = readable(rigs), unread = strange(rigs);
  const free = (d: Design): boolean => { const t = rigs.get(keyOf(d.name)); return !t || t.mark === ''; };
  // (Those that can keep their names first, so that none of them is taken by a number.)
  for (const key of asked?.marks.designs.keys() ?? []) {
    const own = arrived(rigs, asked, key, copy.designs.find(d => keyOf(d.name) === key)?.name ?? key, k => versions.designs.has(k));
    if (!own) continue;
    names.set(key, own.design.name);
    versions.designs.set(own.key, taken(own, rigMark(own.design)));
  }
  for (const d of [...copy.designs.filter(free), ...copy.designs.filter(x => !free(x))]) {
    if (names.has(keyOf(d.name))) continue;
    const place = placeFor(placed, d, unread), key = keyOf(place.name), t = rigs.get(key), mark = rigMark({ ...d, name: place.name }), at = timeAfter(now, t?.at);
    names.set(keyOf(d.name), place.name);
    if (!place.there) placed.push({ ...d, name: place.name });
    if (!versions.designs.has(key)) versions.designs.set(key, place.there && t ? taken(t, mark) : { at, mark, due: true, fresh: true, from: newFrom(at, mark) });
  }
  return { names, versions, seen: { builds: timesOf(builds), designs: timesOf(rigs), profile: timesOf(settings) } };
}

/** Whether a design called `name` could have got this key. */
function isNumbered(key: string, own: string, name: string): boolean {
  const n = / (\d+)$/.exec(key)?.[1];
  return key === own || (n !== undefined && keyOf(numbered(name, Number(n))) === key);
}

/** The design in the account that this device has sent there itself, as `name` or with a number. */
function arrived(rigs: Map<string, Theirs<Design>>, asked: Asked | null, key: string, name: string, claimed: (key: string) => boolean): { key: string; at: number; from?: string; design: Design } | null {
  const marks = asked?.marks.designs.get(key) ?? [];
  for (const [k, t] of marks.length > 0 ? rigs : []) if (t.value && !claimed(k) && marks.includes(namelessMark(t.value)) && isNumbered(k, key, name)) return { ...t, key: k, design: t.value };
  return null;
}

// ---------------------------------------------------------------- two rigs of one name

/** The account has another design under this name than the one this version is of. */
const stranger = (v: Version, t: Theirs<Design> | undefined): boolean => t !== undefined && t.mark !== '' && v.from !== undefined && t.from !== undefined && v.from !== t.from;

/**
 * Later, too, the account may have a design under a name that this device has given to another one: made here without knowing of that, or made elsewhere after
 * the old one was deleted. These are not two versions of one: both stay, and the one of this device gets a number. Nor does deleting the one delete the other.
 * `versions` as they were noted; back come the copy and the versions with the new names.
 */
export function settle(copy: Copy, versions: Versions, found: CloudDocs, asked: Asked | null): { copy: Copy; versions: Versions } {
  const doc = readDoc(found.designs), rigs = readRigs(doc ?? {}), fresh = [...versions.designs].filter(([key, v]) => v.due && (v.fresh || stranger(v, rigs.get(key))));
  if (!doc || fresh.length === 0) return { copy, versions };
  const mine = new Map(versions.designs), skip = skipOf(copy).designs;
  const own = new Map<string, Design | null>(copy.designs.map(d => [keyOf(d.name), d]));
  /** What the designs of the device are called now, by their old keys. */
  const now = new Map<string, Design | null>(own);
  const has = (key: string): Design | undefined => [...now.values()].find(d => d !== null && keyOf(d.name) === key) ?? undefined;
  const later = (at: number, t: { at: number } | undefined): number => timeAfter(at, t?.at);
  /** The deletion of the design that had the name before. */
  const lost = (key: string, v: Version): void => { if (v.after !== undefined) mine.set(key, { at: v.after, mark: '', due: true, ...(v.lost === undefined ? {} : { from: v.lost }) }); };
  /** The account has what this one has replaced here, and nothing newer. */
  const replaced = (v: Version, t: Theirs<Design>): boolean => v.after !== undefined && t.at < v.after && (t.from === undefined || v.lost === undefined || t.from === v.lost);

  for (const [key, v] of fresh) {
    const d = own.get(key) ?? null, there = arrived(rigs, asked, key, d?.name ?? key, k => k !== key && mine.has(k)), t = rigs.get(key);
    if (there) {
      // It has arrived, although nobody told us. From here on this is that rig, and what was done to it since is a change of it.
      const base = taken(there, rigMark(there.design)), moved = there.key !== key;
      mine.delete(key);
      if (moved && t && (t.mark === '' || replaced(v, t))) lost(key, v);
      if (!d) { mine.set(there.key, { ...base, at: later(v.at, there), mark: '', due: true }); continue; }
      const same = moved ? { ...d, name: there.design.name } : d, mark = rigMark(same);
      now.set(key, same);
      mine.set(there.key, mark === base.mark ? base : { ...base, at: later(v.at, there), mark, due: true });
    } else if (!d) {
      // Made and deleted before the account heard of it. What was deleted before that is still to be told, if it is still there.
      mine.delete(key);
      if (t && replaced(v, t)) lost(key, v);
    } else if (!t || t.mark === '') {
      mine.set(key, { ...v, at: later(v.at, t) });
    } else if (!replaced(v, t)) {
      mine.delete(key);
      now.set(key, null);
      for (let n = 1; ; n++) {
        const name = n === 1 ? d.name : numbered(d.name, n), k = keyOf(name), c = rigs.get(k), o = has(k);
        if (skip.has(k) || mine.get(k)?.mark === '') continue;
        const live = c && c.mark !== '' ? c : undefined;
        if (live?.value && sameRig(live.value, d) && (!o || sameRig(o, d))) {
          if (!o) { now.set(key, { ...d, name }); mine.set(k, taken(live, rigMark({ ...d, name }))); }
          break;
        }
        if (live || o) continue;
        now.set(key, { ...d, name });
        const mark = rigMark({ ...d, name }), at = later(v.at, c);
        mine.set(k, { at, mark, due: true, fresh: true, from: newFrom(at, mark) });
        break;
      }
    }
  }
  return { copy: { ...copy, designs: [...now.values()].filter(d => d !== null) }, versions: { ...versions, designs: mine } };
}

/** The copy with the names its designs got at the first time. What was saved since then finds its place as well. */
export function renamed(copy: Copy, names: ReadonlyMap<string, string>, found: CloudDocs): Copy {
  const rigs = readRigs(readDoc(found.designs) ?? {}), designs: Design[] = [];
  const all = [...copy.designs].sort((a, b) => Number(names.has(keyOf(b.name))) - Number(names.has(keyOf(a.name))));
  for (const d of all) {
    let name = names.get(keyOf(d.name)) ?? placeFor(readable(rigs), d, strange(rigs)).name;
    if (designs.some(o => keyOf(o.name) === keyOf(name))) {
      const place = placeFor([...readable(rigs), ...designs], d, strange(rigs));
      if (place.there) continue;
      name = place.name;
    }
    designs.push(name === d.name ? d : { ...d, name });
  }
  // (In the order the player knows.)
  const order = (d: Design): number => copy.designs.findIndex(o => (names.get(keyOf(o.name)) ?? o.name) === d.name);
  return { ...copy, designs: designs.sort((a, b) => order(a) - order(b)) };
}

/** What the player has changed since the device was introduced, as `note` finds it. */
export function noteSince(copy: Copy, known: Introduced, now: number): Versions {
  const is = (m: Map<string, Version>): Map<string, { is: Version }> => new Map([...m].map(([key, v]) => [key, { is: v }]));
  const { builds, designs, profile } = known.versions;
  const ledger: Pick<Ledger, 'entries'> = { entries: withSeen({ builds: is(builds), designs: is(designs), profile: is(profile) }, known.seen) };
  return note(copy, ledger as Ledger, now).versions;
}

// ---------------------------------------------------------------- merging

export interface Merged {
  progress: Progress;
  designs: readonly Design[];
  name: string | null;
  settings: PartTexts;
  stats: string | null;
  /** Of everything that is on the device afterwards, or was deleted there and the account does not know it yet. */
  versions: Versions;
  seen: Seen;
  /** Whether the document could be read at all. If not, the ledger still says of these things what it said before. */
  read: Record<keyof Versions, boolean>;
  /** Things of the device that were left alone, and with them what the ledger says of them: only a newer version of the game knows them. */
  skipped: Record<keyof Versions, ReadonlySet<string>>;
  /** Only those that have to be different. */
  write: CloudDocs;
  /** The account has all results of this device. */
  resultsThere: boolean;
  /** And all its statistics. */
  statsThere: boolean;
  /** Designs of the account that have no room on the device. */
  waiting: number;
  /** The last build of the mission being played would have been replaced. */
  heldBack: boolean;
}

/** `ids`: the missions of this version; others of the account stay there. `playing`: the mission whose build must stay on the device for now. */
export function mergeSaves(copy: Copy, versions: Versions, found: CloudDocs, ids: readonly string[], playing: string | null = null): Merged {
  const skip = skipOf(copy), write: CloudDocs = {};
  const out: Merged = {
    progress: copy.progress, designs: copy.designs, name: copy.name, settings: { ...copy.settings }, stats: copy.stats, versions: { ...versions },
    seen: { builds: new Map(), designs: new Map(), profile: new Map() }, read: { builds: false, designs: false, profile: false }, skipped: skip, write, resultsThere: false, statsThere: false, waiting: 0, heldBack: false,
  };
  const known = (id: string): boolean => ids.includes(id) || copy.progress.missions[id] !== undefined;
  const put = (kind: DocKind, doc: CloudDoc | null): void => { if (doc) write[kind] = doc; };

  // Results: of both the better, field by field.
  const results = readDoc(found.progress);
  if (results) {
    const old = isObj(results.missions) ? results.missions : {};
    const theirs = readProgress({ missions: Object.fromEntries(Object.entries(old).filter(([id]) => known(id)).map(([id, m]) => [id, isObj(m) ? { ...m, build: undefined } : m])) }, ids).progress;
    out.progress = mergeProgress(copy.progress, theirs);
    const both = withoutBuilds(out.progress).missions;
    const missions = { ...old };
    for (const id of Object.keys(both).filter(q => hasResults(out.progress, q)).sort()) {
      const raw = isObj(old[id]) ? old[id] : {}, m = both[id]!;
      // (From what is there and not from what was read: a later version may know more cogs, and this one then takes the mission for not won.)
      const most = (k: 'tries' | 'fails'): number => Math.max(m[k], isCount(raw[k]) ? raw[k] : 0);
      const again = (m.cogs2 ?? 0) | (isCount(raw.cogs2, 2 ** 30) ? raw.cogs2 : 0);
      const less = (k: 'best' | 'least'): object => (isCount(raw[k]) ? { [k]: Math.min(raw[k], m[k] ?? Infinity) } : {});
      missions[id] = { ...raw, ...m, ...less('best'), ...less('least'), tries: most('tries'), fails: most('fails'), cogs: m.cogs | (isCount(raw.cogs, 2 ** 30) ? raw.cogs : 0), ...(again === 0 ? {} : { cogs2: again }) };
    }
    out.resultsThere = JSON.stringify(missions) === JSON.stringify(old);
    put('progress', docOf(found.progress, results, { ...results, missions }));
  }

  const builds = readDoc(found.builds);
  if (builds) {
    const theirs = readBuilds(builds), mine = new Map<string, Version>(), sent = new Map<string, Theirs<unknown>>(theirs);
    out.seen.builds = timesOf(theirs);
    out.read.builds = true;
    for (const id of new Set([...versions.builds.keys(), ...theirs.keys()])) {
      const v = versions.builds.get(id), t = theirs.get(id), build = copy.progress.missions[id]?.build;
      if (skip.builds.has(id)) continue;
      if (v && build && wins(v, t)) {
        const raw = { ...t?.raw, at: v.at, build: cleanBuild(build) };
        sent.set(id, { at: v.at, mark: v.mark, value: null, raw });
        mine.set(id, { at: v.at, mark: v.mark, due: true });
      } else if (t) {
        const mark = t.value && markOf(t.value), same = mark !== null && mark === v?.mark;
        if (same) mine.set(id, { at: t.at, mark });
        else if (!t.value || !known(id) || id === playing) {
          if (v) mine.set(id, { at: v.at, mark: v.mark });
          if (t.value && known(id)) out.heldBack = true;
        } else {
          out.progress = withBuild(out.progress, id, t.value);
          mine.set(id, { at: t.at, mark: markOf(t.value) });
        }
      }
    }
    // The newest ones, as many as there is room for. (A build is never deleted, so one that is not in the account is only not in the account.)
    const old = isObj(builds.builds) ? builds.builds : {}, others = Object.entries(old).filter(([id]) => !theirs.has(id));
    let left = DOC_MAX - JSON.stringify({ ...builds, builds: Object.fromEntries(others) }).length;
    const kept = new Set<string>();
    for (const [id, t] of [...sent].sort(([p, a], [q, b]) => b.at - a.at || (p < q ? -1 : 1))) {
      left -= JSON.stringify(id).length + JSON.stringify(t.raw).length + 2;
      if (left < 0) break;
      kept.add(id);
    }
    const all = Object.fromEntries([...others, ...[...sent].filter(([id]) => kept.has(id)).map(([id, t]) => [id, t.raw] as const)]);
    const order = [...Object.keys(old), ...[...sent.keys()].filter(id => old[id] === undefined).sort()].filter(id => all[id] !== undefined);
    put('builds', docOf(found.builds, builds, { ...builds, builds: Object.fromEntries(order.map(id => [id, all[id]])) }));

    out.versions.builds = mine;
  }

  const designs = readDoc(found.designs);
  if (designs) mergeRigs(copy, versions, skip.designs, found.designs, designs, out);

  const profile = readDoc(found.profile);
  if (profile) {
    out.read.profile = true;
    const v = versions.profile.get(NAME), t = readProfile(profile), mine = new Map<string, Version>(), now: Obj = { ...profile };
    if (v && copy.name !== null && wins(v, t)) {
      Object.assign(now, { name: copy.name, at: v.at });
      mine.set(NAME, { ...v, due: true });
    } else if (t) {
      out.name = t.value;
      mine.set(NAME, { at: t.at, mark: t.mark });
    }
    mergeSettings(copy, versions, profile, now, mine, out);
    mergeCounts(copy, profile, now, out);
    put('profile', docOf(found.profile, profile, now));
    out.versions.profile = mine;
  }
  return out;
}

/** Of each part of the settings the newer one, so that what was set on the phone and what was set on the PC do not undo each other. */
function mergeSettings(copy: Copy, versions: Versions, old: Obj, now: Obj, mine: Map<string, Version>, out: Merged): void {
  const theirs = readSettings(old), all: Obj = { ...(isObj(old.settings) ? old.settings : {}) };
  out.seen.profile = timesOf(theirs);
  for (const p of PARTS) {
    const v = versions.profile.get(p), t = theirs.get(p), text = copy.settings[p];
    if (v && text !== undefined && wins(v, t)) {
      all[p] = { ...t?.raw, at: v.at, v: withUnread(JSON.parse(text) as Obj, t?.raw.v, t?.value && JSON.parse(t.value)) };
      now.settings = all;
      mine.set(p, { ...v, due: true });
    } else if (t?.value) {
      out.settings[p] = t.value;
      mine.set(p, { at: t.at, mark: t.mark });
    } else if (t && v) mine.set(p, { at: v.at, mark: v.mark }); // Only a newer version can read it. What this device has stays until then.
  }
}

/** Statistics: of each device the greater numbers. So no order, no clock and no lost answer can count anything twice. */
function mergeCounts(copy: Copy, old: Obj, now: Obj, out: Merged): void {
  const raw = isObj(old.stats) ? old.stats : {}, theirs = readStats(raw), all = mergeStats(theirs, readStats(JSON.parse(copy.stats ?? 'null')));
  out.stats = isEmptyStats(all) ? null : statsText(all);
  out.statsThere = statsText(all) === statsText(theirs);
  if (out.statsThere) return;
  const others = Object.entries(isObj(raw.devices) ? raw.devices : {}).filter(([id]) => !isDeviceId(id));
  now.stats = { ...raw, devices: { ...Object.fromEntries(others), ...all.devices } };
}

function mergeRigs(copy: Copy, versions: Versions, skip: ReadonlySet<string>, found: CloudDoc | undefined, doc: Obj, out: Merged): void {
  const theirs = readRigs(doc), mine = new Map<string, Version>();
  out.seen.designs = timesOf(theirs);
  out.read.designs = true;
  const own = new Map(copy.designs.map(d => [keyOf(d.name), d]));
  /** What the account shall have instead, or besides. */
  const change = new Map<string, { at: number; raw: Obj; gone: boolean }>();
  const come: { key: string; design: Design; version: Version }[] = [];
  for (const key of new Set([...versions.designs.keys(), ...theirs.keys()])) {
    const v = versions.designs.get(key), t = theirs.get(key), d = own.get(key);
    if (skip.has(key)) continue;
    if (v?.mark === '' && !t) continue; // Deleted before the account ever heard of it.
    if (v && (v.mark === '' || d) && wins(v, t)) {
      const rest = { ...Object.fromEntries(Object.entries(t?.raw ?? {}).filter(([k]) => k !== 'design' && k !== 'gone')), ...(v.from === undefined ? {} : { from: v.from }) };
      change.set(key, { at: v.at, raw: d ? { ...rest, at: v.at, design: cleanRig(d) } : { ...rest, at: v.at, gone: goneName(t, key) }, gone: !d });
      // (Over a rig of the account it is a later version of that one from now on.)
      mine.set(key, t && t.mark !== '' ? { ...taken(v, v.mark), due: true } : { ...v, due: true });
    } else if (t && t.mark === '') {
      own.delete(key);
      // (Known to both: the ledger needs to say so only until the device has it off its list.)
      if (v && v.mark !== '') mine.set(key, taken(t, ''));
    } else if (t && !t.value) {
      // Only a newer version can show it. What this device has stays until then.
      if (d && v) mine.set(key, taken(v, v.mark));
    } else if (t?.value) {
      const mark = rigMark(t.value);
      if (d) {
        if (mark !== v?.mark) own.set(key, t.value);
        mine.set(key, taken(t, mark));
      } else come.push({ key, design: t.value, version: taken(t, mark) });
    }
  }
  // Those of the account that are not here yet, the newest first, as long as there is room. In the list they stand in the order they were made in.
  come.sort((a, b) => b.version.at - a.version.at || (a.key < b.key ? -1 : 1));
  const fit = come.slice(0, Math.max(0, DESIGNS_MAX - own.size));
  out.waiting = come.length - fit.length;
  for (const { key, design, version } of fit.reverse()) { own.set(key, design); mine.set(key, version); }
  out.designs = [...own.values()];

  // The oldest deletions are forgotten.
  const gone = [...new Set([...theirs.keys(), ...change.keys()])].map(key => ({ key, ...(change.get(key) ?? { at: theirs.get(key)!.at, gone: theirs.get(key)!.mark === '' }) })).filter(x => x.gone);
  const forget = new Set(gone.sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1)).slice(GONE_MAX).map(x => x.key));
  const text = (): CloudDoc | null => {
    const seen = new Set<string>(), list: unknown[] = [];
    for (const raw of listOf(doc)) {
      const key = readRig(raw)?.key;
      if (key === undefined) { list.push(raw); continue; }
      if (seen.has(key) || forget.has(key)) continue;
      seen.add(key);
      list.push(change.get(key)?.raw ?? theirs.get(key)!.raw);
    }
    for (const [key, c] of change) if (!seen.has(key) && !forget.has(key)) list.push(c.raw);
    // Should there not be room for all, what is new waits on the device, the oldest first. It stays `due`, so the player hears of it.
    const now = { ...doc, designs: list };
    if (JSON.stringify(now).length > DOC_MAX) {
      const last = [...change].filter(([, c]) => !c.gone).sort(([p, a], [q, b]) => a.at - b.at || (p < q ? -1 : 1))[0];
      if (last) { change.delete(last[0]); return text(); }
    }
    return docOf(found, doc, now);
  };
  const write = text();
  if (write) out.write.designs = write;
  out.versions.designs = mine;
}
const goneName = (t: Theirs<Design> | undefined, key: string): string => (isObj(t?.raw.design) ? cleanDesignName(t.raw.design.name) : key);
