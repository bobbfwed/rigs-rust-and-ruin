// How far the player is: for each mission the cogs of all tries together, the best results, and the last build. Plain
// JSON; every change gives a new object, the old one is never touched.

import type { MissionResult } from '../sim/missions/types';
import type { BuildOp } from '../sim/types';
import { HARDER, inForce } from './harder';
import { isCount, isObj, readBuild } from './read';
import { COGS_EACH, sectionsOf } from './sections';

export interface MissionProgress {
  /** A bit for each cog: 1 for winning, 2, 4 and 8 for the challenges. The first is there whenever another is. What counts of them says `cogMask`. */
  cogs: number;
  /** The same for challenges that are harder than they were (harder.ts): won since then. */
  cogs2?: number;
  /** Ticks of the fastest win. */
  best?: number;
  /** The least money spent in a win. */
  least?: number;
  /** All tries, and those of them that were lost. */
  tries: number;
  fails: number;
  /** What the player built last, also when it was not tried yet. */
  build?: BuildOp[];
}
export interface Progress { missions: Readonly<Record<string, MissionProgress>> }
export type Cogs = [boolean, boolean, boolean, boolean];

export interface Recorded {
  progress: Progress;
  /** The cogs the player did not have before. */
  fresh: Cogs;
  /** The mission was won for the first time. */
  first: boolean;
  /** Faster, or for less money, than in any win before (also true for the first win). */
  faster: boolean;
  cheaper: boolean;
}

/** Lost tries after which the hint is offered, as long as the mission was never won. */
export const HINT_AFTER = 3;
/** How many missions not yet won are open at a time in a section. */
const OPEN_AHEAD = 2;
/** So many missions that this version does not know are kept for the one that does. */
const STRANGERS_MAX = 40;
const COUNT_MAX = 1e6;

export const NO_PROGRESS: Progress = { missions: {} };
const NOTHING: MissionProgress = { cogs: 0, tries: 0, fails: 0 };

/** The form of a mission's id, also of missions this version does not know. (No name that every object has can look like this.) */
export function isMissionId(x: unknown): x is string {
  return typeof x === 'string' && /^s\d{1,2}[a-z0-9-]{1,16}$/.test(x);
}

export function progressOf(progress: Progress, id: string): MissionProgress {
  return (isMissionId(id) ? progress.missions[id] : undefined) ?? NOTHING;
}
export function cogList(mask: number): Cogs {
  return [(mask & 1) !== 0, (mask & 2) !== 0, (mask & 4) !== 0, (mask & 8) !== 0];
}
export function cogCount(mask: number): number {
  return cogList(mask).filter(Boolean).length;
}
/** The cogs of a mission that the player has, as bits. */
export const cogMask = (progress: Progress, id: string): number => { const p = progressOf(progress, id); return inForce(id, p.cogs, p.cogs2); };
export const isWon = (progress: Progress, id: string): boolean => (progressOf(progress, id).cogs & 1) !== 0;
/** The cogs that a try has brought, as bits. (Winning is the first one, whatever the result says of it.) */
export const cogsIn = (result: MissionResult): number => (result.won ? result.cogs.reduce((mask, on, i) => (on ? mask | (1 << i) : mask), 1) : 0);
/** Cogs of these missions together. */
export function cogsOf(progress: Progress, ids: readonly string[]): number {
  return ids.reduce((sum, id) => sum + cogCount(cogMask(progress, id)), 0);
}

function put(progress: Progress, id: string, mission: MissionProgress): Progress {
  return { missions: { ...progress.missions, [id]: mission } };
}

/**
 * One more try is over. `build`: the steps from the mission's first rig to the one it was played with; null leaves the kept one alone.
 * `again`: the same try was recorded before, and there may be more to it now; it does not count twice.
 */
export function record(progress: Progress, id: string, result: MissionResult, build: readonly BuildOp[] | null, again = false): Recorded {
  const old = progressOf(progress, id);
  const none: Recorded = { progress, fresh: [false, false, false, false], first: false, faster: false, cheaper: false };
  if (!isMissionId(id)) return none;
  const next: MissionProgress = { ...old, tries: old.tries + (again ? 0 : 1), fails: old.fails + (result.won || again ? 0 : 1), ...(build ? { build: [...build] } : {}) };
  if (!result.won) return { ...none, progress: put(progress, id, next) };
  const got = cogsIn(result);
  const had = cogMask(progress, id), harder = got & (Object.hasOwn(HARDER, id) ? HARDER[id]! : 0);
  next.cogs = old.cogs | got;
  if (harder !== 0) next.cogs2 = (old.cogs2 ?? 0) | harder;
  next.best = Math.min(old.best ?? Infinity, result.ticks);
  next.least = Math.min(old.least ?? Infinity, result.spent);
  return {
    progress: put(progress, id, next), fresh: cogList(got & ~had), first: (old.cogs & 1) === 0,
    faster: next.best !== old.best, cheaper: next.least !== old.least,
  };
}

/** Keep what the player has built so far, without a try. */
export function withBuild(progress: Progress, id: string, build: readonly BuildOp[]): Progress {
  return isMissionId(id) ? put(progress, id, { ...progressOf(progress, id), build: [...build] }) : progress;
}

/**
 * Whether a section (by its place, from 0) is open: the one before it is, and has brought the cogs. That holds for everybody, also for who was in it before more cogs were
 * asked for (decision of the owner); what was won there is kept, and counts again once it is open.
 */
export function sectionOpen(ids: readonly string[], progress: Progress, index: number): boolean {
  const all = sectionsOf(ids), section = all[index];
  if (!section) return false;
  if (index === 0) return true;
  return cogsOf(progress, all[index - 1]!.ids) >= section.needs && sectionOpen(ids, progress, index - 1);
}

/** All missions that can be played, in the open sections: what was won once, and the next two that were not. */
export function openMissions(ids: readonly string[], progress: Progress): Set<string> {
  const open = new Set<string>();
  for (const section of sectionsOf(ids)) {
    if (!sectionOpen(ids, progress, section.index)) continue;
    let ahead = 0;
    for (const id of section.ids) if (isWon(progress, id) || ahead++ < OPEN_AHEAD) open.add(id);
  }
  return open;
}
export function missionOpen(ids: readonly string[], progress: Progress, id: string): boolean {
  return openMissions(ids, progress).has(id);
}

/**
 * Where to go on after this mission: the next one in order that is open and was not won yet, or else the first one before it.
 * Null when there is none: all are won, or the next section still needs cogs.
 */
export function nextMission(ids: readonly string[], progress: Progress, id: string): string | null {
  const open = openMissions(ids, progress);
  const todo = (q: string): boolean => q !== id && open.has(q) && !isWon(progress, q);
  return ids.slice(ids.indexOf(id) + 1).find(todo) ?? ids.find(todo) ?? null;
}

/** Whether the hint is offered now: three tries lost, and never won. */
export function hintDue(progress: Progress, id: string): boolean {
  return !isWon(progress, id) && progressOf(progress, id).fails >= HINT_AFTER;
}

/** Of two numbers that may be missing, the smaller. */
const least = (a: number | undefined, b: number | undefined): number | undefined => (a === undefined ? b : b === undefined ? a : Math.min(a, b));

/** Of every mission the better of both: nothing that either has is lost. The last build is `a`'s where both have one. */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const missions: Record<string, MissionProgress> = { ...a.missions };
  for (const [id, y] of Object.entries(b.missions)) {
    const x = progressOf(a, id);
    const best = least(x.best, y.best);
    const money = least(x.least, y.least);
    const build = x.build ?? y.build;
    const again = (x.cogs2 ?? 0) | (y.cogs2 ?? 0);
    missions[id] = {
      cogs: x.cogs | y.cogs, ...(again === 0 ? {} : { cogs2: again }), tries: Math.max(x.tries, y.tries), fails: Math.max(x.fails, y.fails),
      ...(best === undefined ? {} : { best }), ...(money === undefined ? {} : { least: money }), ...(build === undefined ? {} : { build }),
    };
  }
  return { missions };
}

function readMission(x: unknown): MissionProgress | null {
  if (!isObj(x)) return null;
  const cogs = isCount(x.cogs, (1 << COGS_EACH) - 1) && (x.cogs & 1) !== 0 ? x.cogs : 0;
  const tries = isCount(x.tries, COUNT_MAX) ? x.tries : 0;
  const build = readBuild(x.build);
  const won = cogs !== 0;
  const again = won && isCount(x.cogs2, (1 << COGS_EACH) - 1) ? x.cogs2 : 0;
  return {
    cogs, ...(again === 0 ? {} : { cogs2: again }), tries: Math.max(tries, won ? 1 : 0), fails: isCount(x.fails, COUNT_MAX) ? Math.min(tries, x.fails) : 0,
    ...(won && isCount(x.best) ? { best: x.best } : {}), ...(won && isCount(x.least) ? { least: x.least } : {}), ...(build ? { build } : {}),
  };
}

/**
 * Progress from outside, field by field. `ids`: the missions of this version. A few others are kept if they are well formed, so that an
 * older page does not lose them; they count nowhere, because everything is counted over the list of missions, and they never take the
 * place of one that is known. `dropped`: entries that were left out.
 */
export function readProgress(x: unknown, ids: readonly string[]): { progress: Progress; dropped: number } {
  const missions: Record<string, MissionProgress> = {}, known = new Set(ids);
  let dropped = 0;
  let strangers = 0;
  for (const [id, raw] of isObj(x) && isObj(x.missions) ? Object.entries(x.missions) : []) {
    const mission = isMissionId(id) && (known.has(id) || strangers < STRANGERS_MAX) ? readMission(raw) : null;
    if (!mission) { dropped++; continue; }
    missions[id] = mission;
    if (!known.has(id)) strangers++;
  }
  return { progress: { missions }, dropped };
}
