// Keeps the statistics on the device: the counters, which device this is, and what has been counted already. Several tabs of one browser are one
// device: each adds what it has counted to what the store holds at that moment, and never writes an old copy over it. No DOM.

import type { KeyStore } from '../session/store';
import type { SeatCount } from './count';
import { noCount } from './count';
import type { Counters, StatsData } from './stats';
import { NO_STATS, STATS_KEY, deviceId, isDeviceId, isEmptyStats, mergeStats, plus, readStats, statsText, totals } from './stats';

/** What only this device needs: which of the counters are its own (that id is also in what the account gets), what was counted last, and the table of the match being played. */
export const STATS_HERE_KEY = 'rrr.stats.here';
/** So many things that were counted are remembered. (Nobody comes back to a battle after so many others.) */
const DONE_MOST = 60;

/** What all players have done in a match so far, by seat, and the rounds of it that this page has seen. */
export interface MatchCount { seed: number; rounds: number[]; seats: (SeatCount | null)[] }
interface Here { id: string | null; /** Its counters were written down once. */ used: boolean; done: string[]; match: MatchCount | null }

export interface BookOptions { now?: () => number; random?: () => ArrayLike<number> }

export class StatsBook {
  private kept: StatsData = NO_STATS;
  private sum: Counters = {};
  private here: Here = { id: null, used: false, done: [], match: null };
  /** What the store held when it was last read or written. */
  private was: string | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly store: KeyStore, private readonly opts: BookOptions = {}) { this.load(); }

  get data(): StatsData { return this.kept; }
  /** Of all devices of the player together. */
  get totals(): Counters { return this.sum; }
  get empty(): boolean { return isEmptyStats(this.kept); }
  /** Told after every change, wherever it came from. */
  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }

  // ---------------------------------------------------------------- counting

  /** Told what has just been counted on this page, once each: for the sums of the day (days.ts). */
  counted: ((more: Counters) => void) | null = null;
  /** Whether this has been counted already. */
  has(key: string): boolean { this.readHere(); return this.here.done.includes(key); }
  /** Adds something that may happen only once; `keys[0]` says what. The others are noted with it. False: it was counted before. */
  once(keys: readonly string[], more: Counters): boolean {
    if (this.has(keys[0]!)) return false;
    this.pull();
    const h = this.here;
    // (Its counters are gone: the player has signed out, or cleared them. Under the old id the account would take the new, small numbers for old ones.)
    if (h.id === null || (h.used && !Object.hasOwn(this.kept.devices, h.id))) h.id = deviceId(this.random());
    h.used = true;
    h.done = [...h.done.filter(k => !keys.includes(k)), ...keys].slice(-DONE_MOST);
    this.writeHere();
    const since = Math.max(1, Math.floor((this.opts.now ?? Date.now)() / 86_400_000));
    this.kept = { devices: { ...this.kept.devices, [h.id]: plus(this.kept.devices[h.id] ?? {}, { ...more, since }) } };
    this.write();
    this.counted?.(more);
    return true;
  }

  /** The match whose table was kept last. */
  get match(): MatchCount | null { return this.here.match; }
  setMatch(match: MatchCount | null): void { this.readHere(); this.here.match = match; this.writeHere(); }

  // ---------------------------------------------------------------- for the account

  /** All of it, always written the same way; null: nothing. */
  text(): string | null { return this.empty ? null : statsText(this.kept); }
  /** What the account has comes to what is here. Null: everything is taken off this device. */
  take(text: string | null): void {
    this.pull();
    if (text === null) { if (this.empty) return; this.kept = NO_STATS; } else {
      const next = mergeStats(this.kept, readStats(parsed(text)));
      if (statsText(next) === statsText(this.kept)) return;
      this.kept = next;
    }
    this.write();
  }
  /** Another tab may have written something. */
  refresh(): void { if (this.pull()) this.tell(); }

  // ----------------------------------------------------------------

  private random(): ArrayLike<number> { return this.opts.random ? this.opts.random() : globalThis.crypto.getRandomValues(new Uint8Array(20)); }
  private tell(): void { for (const fn of [...this.listeners]) fn(); }
  private pull(): boolean {
    const text = this.store.get(STATS_KEY);
    if (text === this.was) return false;
    this.was = text;
    this.kept = readStats(parsed(text));
    this.sum = totals(this.kept);
    return true;
  }
  private write(): void {
    this.sum = totals(this.kept);
    const text = this.text();
    if (text === null) this.store.remove(STATS_KEY); else this.store.set(STATS_KEY, text);
    // (As it will be read again, whether the store took it or not.)
    this.was = this.store.get(STATS_KEY);
    this.tell();
  }
  private load(): void { this.pull(); this.readHere(); }
  /** The store did not take it the last time: then what this page knows counts, or the same would be counted again and again. */
  private stuck = false;
  private readHere(): void {
    if (this.stuck) return;
    const x = parsed(this.store.get(STATS_HERE_KEY)) as Partial<Record<keyof Here, unknown>> | null;
    if (typeof x !== 'object' || x === null) { this.here = { id: null, used: false, done: [], match: null }; return; }
    this.here = {
      id: isDeviceId(x.id) ? x.id : null, used: x.used === true,
      done: Array.isArray(x.done) ? x.done.filter((k): k is string => typeof k === 'string' && k.length < 80).slice(-DONE_MOST) : [],
      match: readMatch(x.match),
    };
  }
  private writeHere(): void { this.stuck = !this.store.set(STATS_HERE_KEY, JSON.stringify(this.here)); }
}

function readMatch(x: unknown): MatchCount | null {
  const m = x as Partial<MatchCount> | null | undefined, whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
  if (typeof m !== 'object' || m === null || !whole(m.seed) || !Array.isArray(m.rounds) || !m.rounds.every(whole) || !Array.isArray(m.seats) || m.seats.length > 8) return null;
  const seats = m.seats.map((s: unknown) => {
    if (typeof s !== 'object' || s === null) return null;
    const out = noCount();
    for (const k of Object.keys(out) as (keyof SeatCount)[]) { const v = (s as Record<string, unknown>)[k]; out[k] = whole(v) ? v : 0; }
    return out;
  });
  return { seed: m.seed, rounds: [...m.rounds], seats };
}
function parsed(text: string | null): unknown { try { return JSON.parse(text ?? 'null'); } catch { return null; } }
