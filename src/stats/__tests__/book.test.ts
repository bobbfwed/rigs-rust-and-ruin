import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import type { KeyStore } from '../../session/store';
import { StatsBook } from '../book';
import { STATS_KEY } from '../stats';

let n = 0;
const random = (): number[] => { n++; return Array.from({ length: 20 }, (_, i) => (n * 37 + i * 11) % 256); };
const open = (store = memoryStore(), day = 20_000): StatsBook => new StatsBook(store, { random, now: () => day * 86_400_000 });

describe('the book of statistics', () => {
  it('is empty at first and writes nothing by itself', () => {
    const store = memoryStore(), b = open(store);
    expect(b.empty).toBe(true);
    expect(b.text()).toBeNull();
    expect(store.get(STATS_KEY)).toBeNull();
  });
  it('counts the same thing once, also after the page was opened again and in a second tab', () => {
    const store = memoryStore(), a = open(store), tab = open(store);
    expect(a.once(['r1:1', 'p1'], { shots: 3, rounds: 1 })).toBe(true);
    expect(a.once(['r1:1', 'p1'], { shots: 3, rounds: 1 })).toBe(false);
    expect(tab.once(['r1:1', 'p1'], { shots: 3, rounds: 1 })).toBe(false);
    expect(open(store).once(['r1:1'], { shots: 3 })).toBe(false);
    expect(open(store).totals).toMatchObject({ shots: 3, rounds: 1, since: 20_000 });
  });
  it('two tabs add to each other and are one device', () => {
    const store = memoryStore(), a = open(store), b = open(store);
    a.once(['r1:1'], { shots: 3 });
    b.once(['r2:1'], { shots: 4 });
    a.once(['r1:2'], { shots: 5 });
    b.refresh();
    expect(b.totals.shots).toBe(12);
    expect(Object.keys(b.data.devices)).toHaveLength(1);
  });
  it('refresh tells only when something is new', () => {
    const store = memoryStore(), a = open(store), b = open(store);
    let told = 0;
    b.subscribe(() => { told++; });
    b.refresh();
    expect(told).toBe(0);
    a.once(['r1:1'], { shots: 3 });
    b.refresh();
    b.refresh();
    expect(told).toBe(1);
  });
  it('two devices on one account come to the sum, however often they meet', () => {
    const a = open(), b = open(undefined, 19_000);
    a.once(['r1:1'], { shots: 3, bestShot: 40 });
    b.once(['r2:1'], { shots: 4, bestShot: 70 });
    for (let i = 0; i < 3; i++) { a.take(b.text()); b.take(a.text()); }
    expect(a.text()).toBe(b.text());
    expect(a.totals).toMatchObject({ shots: 7, bestShot: 70, since: 19_000 });
    a.once(['r3:1'], { shots: 1 });
    b.take(a.text());
    expect(b.totals.shots).toBe(8);
  });
  it('after signing out the next counters are not mistaken for old ones of the account', () => {
    const a = open();
    a.once(['r1:1'], { shots: 50 });
    const account = a.text();
    a.take(null);
    expect(a.empty).toBe(true);
    a.once(['r2:1'], { shots: 2 });
    a.take(account);
    expect(a.totals.shots).toBe(52);
  });
  it('a broken store is an empty book, and one that takes nothing breaks nothing', () => {
    const store = memoryStore();
    store.set(STATS_KEY, '{"devices":7');
    store.set('rrr.stats.here', '[1,');
    const b = open(store);
    expect(b.empty).toBe(true);
    expect(b.once(['r1:1'], { shots: 1 })).toBe(true);
    const full = open({ get: () => null, set: () => false, remove: () => undefined });
    expect(() => full.once(['r1:1'], { shots: 1 })).not.toThrow();
  });
});

it('in a store that is full the same thing still counts only once', () => {
  // (Full from now on: what was there before can be read all the same.)
  const data = new Map<string, string>();
  let full = false;
  const store: KeyStore = { get: k => data.get(k) ?? null, set: (k, v) => { if (!full) data.set(k, v); return !full; }, remove: k => { data.delete(k); } };
  const book = new StatsBook(store), told: unknown[] = [];
  book.counted = (c): void => { told.push(c); };
  book.once(['p1'], { played: 1 });
  full = true;
  for (let i = 0; i < 5; i++) book.once(['w1'], { won: 1 });
  expect(told).toEqual([{ played: 1 }, { won: 1 }]);
  full = false;
  book.once(['p2'], { played: 1 });
  expect([book.once(['w1'], { won: 1 }), new StatsBook(store).has('w1')]).toEqual([false, true]);
});
