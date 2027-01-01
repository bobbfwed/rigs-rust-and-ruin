import { describe, expect, it } from 'vitest';
import type { Scheduler } from '../../session/scheduler';
import { memoryStore } from '../../session/store';
import type { DayCounts } from '../days';
import { DAYS_GAP_MS, DAYS_KEY, DaysCounter, daysRequest } from '../days';

const DAY = 86_400_000;
function make(store = memoryStore(), phone = false): { c: DaysCounter; sent: [string, DayCounts][]; store: ReturnType<typeof memoryStore>; pass: (ms: number) => Promise<void>; answer: { is: 'ok' | 'refused' | 'offline' } } {
  let now = Date.UTC(2027, 0, 5, 12), timers: { at: number; fn: () => void }[] = [];
  const sent: [string, DayCounts][] = [], answer = { is: 'ok' as 'ok' | 'refused' | 'offline' };
  const sched = { now: () => now, setTimeout: (fn: () => void, ms: number) => { const t = { at: now + ms, fn }; timers.push(t); return t; }, clearTimeout: (t: unknown) => { timers = timers.filter(x => x !== t); } } as unknown as Scheduler;
  const c = new DaysCounter({ store, sched, phone, send: async (add) => { if (answer.is === 'offline') throw new Error('offline'); if (answer.is === 'ok') sent.push(...Object.entries(add)); return answer.is; } });
  const pass = async (ms: number): Promise<void> => {
    for (const end = now + ms; ;) { const t = timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!t) { now = end; break; } now = Math.max(now, t.at); timers = timers.filter(x => x !== t); t.fn(); for (let i = 0; i < 5; i++) await Promise.resolve(); }
  };
  return { c, sent, store, pass, answer };
}

describe('the sums of a day', () => {
  it('a device counts once a day, and as new only once', async () => {
    const t = make(undefined, true);
    t.c.add({ played: 1, solo: 1, rounds: 1, secs: 40 });
    await t.pass(6000);
    expect(t.sent).toEqual([['2027-01-05', { players: 1, fresh: 1, phones: 1, solo: 1, rounds: 1 }]]);
    t.c.add({ rounds: 1, secs: 50 }); t.c.add({ rounds: 1, won: 1, secs: 50 });
    await t.pass(60_000); expect(t.sent).toHaveLength(1);
    await t.pass(DAYS_GAP_MS); expect(t.sent[1]).toEqual(['2027-01-05', { rounds: 2, won: 1, minutes: 2 }]);
    await t.pass(DAY);
    t.c.add({ tries: 1, missionWon: 1, cogs: 2 }); await t.pass(6000);
    expect(t.sent[2]).toEqual(['2027-01-06', { players: 1, phones: 1, tries: 1, missionWon: 1, cogs: 2 }]);
  });

  it('nothing in it says who', async () => {
    const t = make();
    t.c.add({ played: 1, code: 1, shots: 12, metres: 99 }); await t.pass(6000);
    expect(Object.keys(t.sent[0]![1]).sort()).toEqual(['code', 'fresh', 'players']);
    expect(JSON.stringify(JSON.parse(t.store.get(DAYS_KEY)!))).not.toMatch(/[0-9a-f]{16}/);
  });

  it('switched off it counts nothing, and forgets what was waiting', async () => {
    const t = make();
    t.c.add({ solo: 1 }); await t.pass(DAY); t.sent.length = 0;
    // (Switched off before today was sent: not counted today, but not new either when it is on again.)
    t.c.add({ solo: 1 }); t.c.set(false); t.c.add({ solo: 1 }); await t.pass(DAY);
    expect([t.sent, t.c.on]).toEqual([[], false]);
    t.c.set(true); t.c.add({ solo: 1 }); await t.pass(6000);
    expect(t.sent[0]![1]).toEqual({ players: 1, solo: 1 });
  });

  it('what was played offline counts on its own day, and not at all when that is long ago', async () => {
    const t = make();
    t.answer.is = 'offline'; t.c.add({ solo: 1 }); await t.pass(DAY); t.c.add({ solo: 2 });
    t.answer.is = 'ok'; await t.pass(DAYS_GAP_MS);
    expect([...t.sent].sort()).toEqual([['2027-01-05', { players: 1, fresh: 1, solo: 1 }], ['2027-01-06', { players: 1, solo: 2 }]]);
    t.answer.is = 'refused'; t.c.add({ rounds: 1 }); await t.pass(4 * DAY);
    t.answer.is = 'ok'; await t.pass(DAY); expect(t.sent).toHaveLength(2);
  });

  it('without a network it waits, and after a refusal much longer', async () => {
    const t = make();
    t.answer.is = 'offline'; t.c.add({ solo: 1 }); await t.pass(6000);
    t.answer.is = 'ok'; await t.pass(DAYS_GAP_MS);
    expect(t.sent).toEqual([['2027-01-05', { players: 1, fresh: 1, solo: 1 }]]);
    t.answer.is = 'refused'; t.c.add({ solo: 1 }); await t.pass(DAYS_GAP_MS);
    t.answer.is = 'ok'; await t.pass(60 * 60_000); expect(t.sent).toHaveLength(1);
    await t.pass(6 * 60 * 60_000); expect(t.sent).toHaveLength(2);
  });

  it('a page that is hidden sends what it has, but not every few seconds', async () => {
    const t = make();
    t.c.add({ solo: 1 }); t.c.hidden(); await t.pass(0); expect(t.sent).toHaveLength(1);
    t.c.add({ rounds: 1 }); t.c.hidden(); await t.pass(0); expect(t.sent).toHaveLength(1);
    await t.pass(61_000); t.c.hidden(); await t.pass(0); expect(t.sent).toHaveLength(2);
  });

  it('a broken store begins anew, and never sends more than the rules take', async () => {
    const store = memoryStore(); store.set(DAYS_KEY, '{"wait":{"2027-01-05":{"solo":1e9,"hack":5,"won":"x"},"2026-01-01":{"solo":1},"x":3},"day":7,"next":9e99,"secs":-4}');
    const t = make(store); t.c.plan(); await t.pass(6000);
    expect(t.sent).toEqual([['2027-01-05', { solo: 200 }]]);
  });

  it('is one small request', () => {
    const r = daysRequest('p', 'k', { '2027-01-05': { players: 1, minutes: 3 } });
    expect(r.url).toBe('https://firestore.googleapis.com/v1/projects/p/databases/(default)/documents:commit?key=k');
    expect(JSON.parse(r.body)).toEqual({ writes: [{ update: { name: 'projects/p/databases/(default)/documents/days/2027-01-05', fields: {} }, updateMask: { fieldPaths: [] }, updateTransforms: [{ fieldPath: 'players', increment: { integerValue: '1' } }, { fieldPath: 'minutes', increment: { integerValue: '3' } }] }] });
  });
});
