// A clock that tests move by hand, with the timers that come due on the way.
import type { Scheduler } from '../../session/scheduler';

export interface Clock { sched: Scheduler; pass(ms: number): Promise<void>; now(): number }
export function clock(start = Date.UTC(2027, 0, 5, 12)): Clock {
  let now = start, timers: { at: number; fn: () => void }[] = [];
  const settle = async (): Promise<void> => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  return {
    now: () => now,
    sched: { now: () => now, setTimeout: (fn, ms) => { const t = { at: now + ms, fn }; timers.push(t); return t; }, clearTimeout: (t) => { timers = timers.filter(x => x !== t); } },
    async pass(ms) {
      await settle();
      for (const end = now + ms; ;) {
        const t = timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!t) { now = end; break; }
        now = Math.max(now, t.at); timers = timers.filter(x => x !== t); t.fn(); await settle();
      }
      await settle();
    },
  };
}
