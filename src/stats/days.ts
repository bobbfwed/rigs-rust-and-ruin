// How much the game is played, for its maker: what all devices together did on a day, added up in one document for each day (docs/statistics.md).
// A device only ever says "one more": no name, no account, no number by which it could be known again. So the sums can be wrong (somebody may lie, a
// message may be lost), and nobody can be found in them. It is one small request by the plain interface of the database, without its library, and the player can switch
// it off. No DOM.

import type { KeyStore } from '../session/store';
import type { Scheduler } from '../session/scheduler';
import type { Counters } from './stats';

export const DAYS_KEY = 'rrr.days';
/** The switch. Kept on this device only. */
export const DAYS_OFF_KEY = 'rrr.days.off';

/** What is added up, and the most of it in one message (the same in firestore.rules). `players`: devices that played that day, `fresh`: of these for the first time ever. */
export const DAY_FIELDS = { players: 1, fresh: 1, phones: 1, solo: 200, code: 200, open: 200, won: 200, rounds: 2000, tries: 1000, missionWon: 1000, cogs: 400, minutes: 1500 } as const;
export type DayField = keyof typeof DAY_FIELDS;
export type DayCounts = Partial<Record<DayField, number>>;
const FIELDS = Object.keys(DAY_FIELDS) as DayField[];

/** Messages of one device are at least this far apart; what comes meanwhile waits. */
export const DAYS_GAP_MS = 10 * 60_000;
/** When the page is hidden it may be the last chance, so sooner. */
const HIDDEN_GAP_MS = 60_000;
/** After a refusal (the rules are not in force, or the free limit is used up) it rests. */
const REFUSED_MS = 6 * 60 * 60_000;

export interface DaysDeps {
  store: KeyStore;
  sched: Scheduler;
  /** Adds these to the sums of their days. 'refused': not now, and not soon. Throws if there is no network. */
  send(add: Waiting): Promise<'ok' | 'refused'>;
  /** Played with fingers. */
  phone: boolean;
}
/** What waits, by the day on which it was played: a device that was offline for a while still counts on the right days. */
type Waiting = Record<string, DayCounts>;
interface Kept { /** The last day on which this device was counted, and the one before that (to go back to, if it was never sent). */ day: string; before: string; wait: Waiting; secs: number; next: number }
/** Older than this nothing is sent any more (the same in firestore.rules). */
const DAYS_BACK = 3;

/** A day by the clock of the world, not of the place: all devices have to mean the same one. */
export const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export class DaysCounter {
  private timer: unknown = null;
  constructor(private readonly deps: DaysDeps) {}

  get on(): boolean { return this.deps.store.get(DAYS_OFF_KEY) !== 'yes'; }
  set(on: boolean): void {
    if (on) this.deps.store.remove(DAYS_OFF_KEY); else { this.deps.store.set(DAYS_OFF_KEY, 'yes'); const k = this.read(); this.keep({ ...k, day: k.wait[k.day]?.players ? k.before : k.day, wait: {}, secs: 0 }); this.stop(); } // (If today was never sent, this device has not been counted today.)
  }

  /** This device has counted something in its own statistics (book.ts). */
  add(c: Counters): void {
    if (!this.on) return;
    const k = this.read(), day = dayOf(this.deps.sched.now()), wait: DayCounts = { ...k.wait[day] };
    const plus = (f: DayField, n: number | undefined): void => { if (n && n > 0) wait[f] = Math.min(DAY_FIELDS[f], (wait[f] ?? 0) + n); };
    if (k.day !== day) { plus('players', 1); if (k.day === '') plus('fresh', 1); if (this.deps.phone) plus('phones', 1); }
    for (const f of ['solo', 'code', 'open', 'won', 'rounds', 'tries', 'missionWon', 'cogs'] as const) plus(f, c[f]);
    const secs = k.secs + (c.secs ?? 0), minutes = Math.floor(secs / 60);
    plus('minutes', minutes);
    this.keep({ ...k, day, before: k.day === day ? k.before : k.day, wait: Object.keys(wait).length > 0 ? { ...k.wait, [day]: wait } : k.wait, secs: secs - minutes * 60 });
    this.plan();
  }

  /** At the start of the page, when something is left from the last time; and after every count. */
  plan(): void {
    if (this.timer !== null || !this.on) return;
    const k = this.read();
    if (Object.keys(k.wait).length === 0) return;
    this.timer = this.deps.sched.setTimeout(() => { this.timer = null; void this.send(DAYS_GAP_MS); }, Math.max(5000, Math.min(REFUSED_MS, k.next - this.deps.sched.now())));
  }
  /** The page may never come back. */
  hidden(): void { const k = this.read(); if (this.on && this.deps.sched.now() >= k.next - DAYS_GAP_MS + HIDDEN_GAP_MS) void this.send(DAYS_GAP_MS); }
  stop(): void { this.deps.sched.clearTimeout(this.timer); this.timer = null; }

  private async send(gap: number): Promise<void> {
    const k = this.read(), add = k.wait, now = this.deps.sched.now();
    // (Another tab may have sent it meanwhile, or may have to wait.)
    if (!this.on || Object.keys(add).length === 0) return;
    // Taken off before it goes: a page that is closed now never hears the answer, and better one count is lost than one made twice.
    this.keep({ ...k, wait: {}, next: now + gap });
    let back = false, rest = gap;
    try { if (await this.deps.send(add) === 'refused') { back = true; rest = REFUSED_MS; } } catch { back = true; }
    if (!back) { this.plan(); return; }
    const q = this.read(), wait = { ...q.wait };
    for (const day of Object.keys(add)) { const sum: DayCounts = { ...wait[day] }; for (const f of FIELDS) { const n = add[day]![f]; if (n) sum[f] = Math.min(DAY_FIELDS[f], (sum[f] ?? 0) + n); } wait[day] = sum; }
    this.keep({ ...q, wait, next: now + rest });
    this.plan();
  }

  private read(): Kept {
    let x: Partial<Kept> | null = null;
    try { x = JSON.parse(this.deps.store.get(DAYS_KEY) ?? 'null') as Partial<Kept> | null; } catch { /* begins anew */ }
    const now = this.deps.sched.now(), wait: Waiting = {}, isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d), n = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(most, v)) : 0);
    for (let back = 0; back < DAYS_BACK; back++) {
      const day = dayOf(now - back * 86_400_000), sum: DayCounts = {};
      for (const f of FIELDS) { const v = Math.floor(n(x?.wait?.[day]?.[f], DAY_FIELDS[f])); if (v > 0) sum[f] = v; }
      if (Object.keys(sum).length > 0) wait[day] = sum;
    }
    // (`next` far ahead: the clock of the device was wrong.)
    const next = n(x?.next, Number.MAX_SAFE_INTEGER);
    return { day: isDay(x?.day) ? x.day : '', before: isDay(x?.before) ? x.before : '', wait, secs: n(x?.secs, 60), next: next > now + REFUSED_MS ? now : next };
  }
  private keep(k: Kept): void { this.deps.store.set(DAYS_KEY, JSON.stringify(k)); }
}

/** The request that adds to the sums of these days, by the database's plain interface. `host`: the stand-in on this computer. */
export function daysRequest(project: string, key: string, add: Waiting, host = 'https://firestore.googleapis.com'): { url: string; body: string } {
  const root = `projects/${project}/databases/(default)/documents`;
  const writes = Object.entries(add).map(([day, sums]) => ({ update: { name: `${root}/days/${day}`, fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: FIELDS.filter(f => sums[f]).map(f => ({ fieldPath: f, increment: { integerValue: String(sums[f]) } })) }));
  return { url: `${host}/v1/${root}:commit?key=${key}`, body: JSON.stringify({ writes }) };
}
