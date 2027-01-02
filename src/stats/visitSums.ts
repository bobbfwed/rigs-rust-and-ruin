// What the records of visits say together (numbers.html). A visit may have come in several records (visit.ts): the first has no `more`, and each further one
// says how many minutes were told before it. No DOM.

import type { VisitNumber, VisitRecord, VisitText } from './visit';
import { AGE_STEPS, BEEN_STEPS, readMissions, tidyVisit } from './visit';

export interface VisitRow { day: string; r: VisitRecord }
/** `data` as it stands in the database; null: not a record. */
export function readVisit(id: string, data: Record<string, unknown>): VisitRow | null {
  if (!/^\d{4}-\d\d-\d\d-\d+$/.test(id) || typeof data.data !== 'string') return null;
  try { const r = tidyVisit(JSON.parse(data.data)); return Object.keys(r).length ? { day: id.slice(0, 10), r } : null; } catch { return null; }
}

/** One line of a list: what it is, and in how many visits. */
export interface Count { name: string; n: number }
export interface Speed { name: string; n: number; ms: number; slow: number; stalls: number }
export interface MissionSum {
  id: string;
  /** Visits in which it was tried, and those in which it was won, by players who had not won it in an earlier visit. */
  tried: number; won: number;
  /** All tries and wins, also by those who had won it before. */
  tries: number; wins: number; cogs: number;
  /** Tries for each win of somebody who had not won it before; 0: nobody has. */
  perWin: number;
  /** It was the last mission of a record, and not won. */
  stopped: number;
}
export interface VisitSums {
  records: number; visits: number; minutes: number;
  /** Minutes of a visit: the middle one, and those below which a quarter and three quarters of all are. */
  length: { low: number; middle: number; high: number }; lengths: Count[];
  where: Count[]; ages: Count[]; been: Count[]; gaps: Count[];
  kinds: Count[]; models: Count[]; systems: Count[]; browsers: Count[]; installed: Count[]; asks: Count[]; art: Count[]; versions: Count[]; languages: Count[]; from: Count[]; hands: Count[]; settings: Count[]; hours: Count[];
  speeds: Speed[]; missions: MissionSum[];
  matches: { name: 'solo' | 'code' | 'open'; begun: number; finished: number; left: number }[];
  likes: [number, number, number]; fails: Count[];
  /** Records with this error in this version. */
  errors: { version: string; text: string; n: number }[];
}

/** The value below which the part `q` (0 to 1) of all lies. */
export function part(list: readonly number[], q: number): number {
  if (list.length === 0) return 0;
  const s = [...list].sort((a, b) => a - b), at = (s.length - 1) * q, i = Math.floor(at);
  return s[i]! + ((s[i + 1] ?? s[i]!) - s[i]!) * (at - i);
}
class Tally {
  private readonly m = new Map<string, number>();
  constructor(...first: readonly string[]) { for (const k of first) this.m.set(k, 0); }
  add(k: string | undefined, n = 1): void { if (k) this.m.set(k, (this.m.get(k) ?? 0) + n); }
  /** The most first. */
  get most(): Count[] { return this.asIs.sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1)); }
  get asIs(): Count[] { return [...this.m].map(([name, n]) => ({ name, n })); }
}
const LENGTHS: readonly [string, number][] = [['under 2 min', 2], ['2 to 5 min', 5], ['5 to 15 min', 15], ['15 to 30 min', 30], ['30 to 60 min', 60], ['over an hour', Infinity]];
/** Numbers in a version count as numbers, the newest first. */
export const byVersion = (a: string, b: string): number => b.localeCompare(a, 'en', { numeric: true });
export const deviceName = (r: VisitRecord): string => r.model || `${r.kind === 'phone' ? 'Phone' : r.kind === 'tablet' ? 'Tablet' : 'Computer'}, ${r.sys ?? 'unknown'}`;

/** The minutes of each visit, from records of which some go on where others ended. */
export function lengthsOf(rows: readonly VisitRow[]): number[] {
  const ends = new Map<number, number>();
  const change = (m: number, by: number): void => { const n = (ends.get(m) ?? 0) + by; if (n > 0) ends.set(m, n); else ends.delete(m); };
  for (const { r } of rows) change((r.had ?? 0) + (r.min ?? 0), 1);
  // (A record that goes on makes an end out of a stop on the way. One whose beginning is not among these takes nothing away.)
  for (const { r } of rows) if (r.more && ends.has(r.had ?? 0)) change(r.had ?? 0, -1);
  return [...ends].flatMap(([m, n]) => Array.from({ length: n }, () => m));
}

export function sumsOf(rows: readonly VisitRow[]): VisitSums {
  const lengths = lengthsOf(rows), sum = (k: VisitNumber): number => rows.reduce((n, { r }) => n + (r[k] ?? 0), 0);
  const firsts = rows.filter(({ r }) => !r.more), count = (k: VisitText, ...order: readonly string[]): Tally => { const t = new Tally(...order); for (const { r } of firsts) t.add(r[k]); return t; };
  const split = (k: VisitText, all = firsts): Tally => { const t = new Tally(); for (const { r } of all) for (const s of new Set((r[k] ?? '').split('+'))) t.add(s); return t; };
  const steps = new Tally(...LENGTHS.map(l => l[0]));
  for (const m of lengths) steps.add(LENGTHS.find(l => m < l[1])![0]);

  const devices = new Map<string, VisitRecord[]>();
  for (const { r } of rows) if (r.ms) { const k = deviceName(r), l = devices.get(k); if (l) l.push(r); else devices.set(k, [r]); }
  const middle = (l: VisitRecord[], k: 'ms' | 'slow'): number => part(l.flatMap(r => (r[k] ? [r[k]] : [])), 0.5);
  const speeds = [...devices].map(([name, l]): Speed => ({ name, n: l.length, ms: middle(l, 'ms'), slow: middle(l, 'slow'), stalls: l.reduce((n, r) => n + (r.stalls ?? 0), 0) / l.length })).sort((a, b) => b.slow - a.slow || b.ms - a.ms || (a.name < b.name ? -1 : 1));

  const missions = new Map<string, MissionSum & { first: number }>();
  for (const { r } of rows) for (const m of readMissions(r.map)) {
    let s = missions.get(m.id);
    if (!s) missions.set(m.id, s = { id: m.id, tried: 0, won: 0, tries: 0, wins: 0, cogs: 0, perWin: 0, stopped: 0, first: 0 });
    s.tries += m.tries; s.wins += m.won; s.cogs += m.cogs;
    if (!m.before) { s.tried++; s.first += m.tries; if (m.won > 0) s.won++; }
    if (r.last === m.id && m.won === 0 && !m.before) s.stopped++;
  }
  const errors = new Map<string, { version: string; text: string; n: number }>();
  for (const { r } of rows) if (r.err) { const version = r.app ?? '?', k = `${version} ${r.err}`, e = errors.get(k); if (e) e.n++; else errors.set(k, { version, text: r.err, n: 1 }); }
  const hours = new Tally(...Array.from({ length: 24 }, (_, i) => String(i))), installed = new Tally('In a browser', 'Installed');
  // (Whether the pictures behind the menu came may depend on what the device asks for: so each way is counted by itself.)
  const asks = new Tally('Neither', 'Saves data', 'Less movement', 'Both'), art = new Tally('Shown', 'Not shown', 'Not shown, and saves data', 'The menu was not opened');
  for (const { r } of firsts) { hours.add(String(r.hour ?? 0)); installed.add(r.inst ? 'Installed' : 'In a browser'); asks.add(r.saves ? (r.calm ? 'Both' : 'Saves data') : r.calm ? 'Less movement' : 'Neither'); art.add(r.art === 1 ? 'Shown' : r.art !== 2 ? 'The menu was not opened' : r.saves ? 'Not shown, and saves data' : 'Not shown'); }

  return {
    records: rows.length, visits: firsts.length, minutes: sum('min'), length: { low: part(lengths, 0.25), middle: part(lengths, 0.5), high: part(lengths, 0.75) }, lengths: steps.asIs,
    where: [{ name: 'Building', n: sum('build') }, { name: 'In battle', n: sum('battle') }, { name: 'Menus and lobby', n: sum('menu') }],
    ages: count('age', ...AGE_STEPS).asIs, been: count('been', ...BEEN_STEPS).asIs, gaps: count('gap', ...AGE_STEPS.slice(1)).asIs,
    kinds: count('kind').most, models: count('model').most, systems: count('sys').most, browsers: count('web').most, installed: installed.asIs, asks: asks.asIs, art: art.asIs, versions: count('app').asIs.sort((a, b) => byVersion(a.name, b.name)),
    languages: count('lang').most, from: count('from').most, hands: split('by').most, settings: split('set').most, hours: hours.asIs,
    speeds, missions: [...missions.values()].map(({ first, ...m }) => ({ ...m, perWin: m.won ? first / m.won : 0 })).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })),
    matches: (['solo', 'code', 'open'] as const).map(name => ({ name, begun: sum(name), finished: sum(`${name}End`), left: sum(`${name}Left`) })),
    likes: [3, 2, 1].map(n => rows.filter(({ r }) => r.like === n).length) as [number, number, number], fails: split('fail', [...rows]).most,
    errors: [...errors.values()].sort((a, b) => byVersion(a.version, b.version) || b.n - a.n || (a.text < b.text ? -1 : 1)),
  };
}
