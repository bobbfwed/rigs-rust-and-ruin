// Timers that run only while they have something to do (they cost a phone's battery otherwise).
// Checked with a made-up clock.

import { describe, expect, it } from 'vitest';
import { intervalWhile, type IntervalTimers } from '../intervalWhile';

/** A made-up clock: intervals by id, run by advance(). */
function fakeTimers(): IntervalTimers & { advance(ms: number): void; readonly live: number } {
  let now = 0, next = 1;
  const all = new Map<number, { fn: () => void; ms: number; due: number }>();
  return {
    setInterval(fn, ms): number { const id = next++; all.set(id, { fn, ms, due: now + ms }); return id; },
    clearInterval(h): void { all.delete(h as number); },
    advance(ms): void {
      const end = now + ms;
      for (;;) {
        let first: [number, { fn: () => void; ms: number; due: number }] | null = null;
        for (const e of all) if (e[1].due <= end && (!first || e[1].due < first[1].due)) first = e;
        if (!first) break;
        now = first[1].due;
        first[1].due += first[1].ms;
        first[1].fn();
      }
      now = end;
    },
    get live(): number { return all.size; },
  };
}

function changes(): { subscribe(fn: () => void): () => void; emit(): void; readonly listeners: number } {
  const fns = new Set<() => void>();
  return {
    subscribe: (fn) => { fns.add(fn); return () => { fns.delete(fn); }; },
    emit: (): void => { for (const f of [...fns]) f(); },
    get listeners(): number { return fns.size; },
  };
}

describe('a timer that runs only while it has something to do', () => {
  it('starts when wanted, ticks, stops at the next change or tick that finds nothing to do', () => {
    const t = fakeTimers(), c = changes();
    let wanted = false, ticks = 0, stops = 0;
    const w = intervalWhile({ subscribe: c.subscribe, wanted: () => wanted, tick: () => { ticks++; }, ms: 500, timers: t, stopped: () => { stops++; } });
    expect(w.running).toBe(false);
    t.advance(5000);
    expect(ticks).toBe(0);
    wanted = true;
    c.emit();
    expect(w.running).toBe(true);
    t.advance(2000);
    expect(ticks).toBe(4);
    // Nothing to do any more: the next tick stops it without ticking.
    wanted = false;
    t.advance(500);
    expect(ticks).toBe(4);
    expect(w.running).toBe(false);
    expect(t.live).toBe(0);
    expect(stops).toBe(1);
    // Wanted again, then a change that ends it.
    wanted = true;
    c.emit();
    wanted = false;
    c.emit();
    expect(t.live).toBe(0);
    expect(stops).toBe(2);
  });
  it('can tick at once when it starts; never two timers; dispose stops and stops listening', () => {
    const t = fakeTimers(), c = changes();
    let ticks = 0;
    const w = intervalWhile({ subscribe: c.subscribe, wanted: () => true, tick: () => { ticks++; }, ms: 1000, timers: t, tickOnStart: true });
    expect(ticks).toBe(1);
    c.emit(); c.emit();
    expect(t.live).toBe(1);
    w.dispose();
    expect(t.live).toBe(0);
    expect(c.listeners).toBe(0);
  });
  it('a failing wanted() counts as nothing to do', () => {
    const t = fakeTimers(), c = changes();
    const w = intervalWhile({ subscribe: c.subscribe, wanted: () => { throw new Error('x'); }, tick: () => undefined, ms: 1000, timers: t });
    expect(w.running).toBe(false);
  });
});
