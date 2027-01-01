import { describe, expect, it } from 'vitest';
import { COUNT_MOST, DEVICES_MOST, NO_STATS, deviceId, isDeviceId, isEmptyStats, mergeStats, readStats, statsText, totals } from '../stats';
import type { Counters, StatsData } from '../stats';

const A = 'daaaaaaa', B = 'dbbbbbbb', C = 'dccccccc';
const of = (devices: Record<string, Counters>): StatsData => readStats({ devices });

describe('statistics as they are kept', () => {
  it('reads only what is as it should be, and never throws', () => {
    for (const x of [null, undefined, 3, 'x', [], {}, { devices: [] }, { devices: { [A]: 7 } }]) expect(readStats(x)).toEqual(NO_STATS);
    const d = readStats(JSON.parse(`{"devices":{"${A}":{"played":3,"won":-1,"shots":1.5,"hits":"9","cores":1e12,"lost":null,"rounds":0,"laterField":5,"x y":4},"constructor":{"played":1},"__proto__":{"played":1},"short":{"played":1},"${B}":{}}}`));
    expect(d).toEqual({ devices: { [A]: { played: 3, laterField: 5 } } });
    expect(readStats(d)).toEqual(d);
    expect(isEmptyStats(d)).toBe(false);
    expect(isEmptyStats(readStats({ devices: { [B]: { played: 0 } } }))).toBe(true);
  });

  it('a counter named like something every object has is not taken for it', () => {
    const d = mergeStats(of({ [A]: { played: 1 } }), readStats({ devices: { [A]: { constructor: 4 } } }));
    expect((d.devices[A] as Record<string, unknown>).constructor).toBe(4);
    expect(totals(of({ [A]: { played: 1 }, [B]: { won: 1 } }))).toEqual({ played: 1, won: 1 });
  });

  it('merging takes the later of each device and adds nothing twice', () => {
    const a = of({ [A]: { played: 5, won: 2, since: 100 }, [B]: { played: 1, since: 90 } }), b = of({ [A]: { played: 4, won: 2, since: 99 }, [C]: { played: 7, bestShot: 50 } });
    const m = mergeStats(a, b);
    expect(m).toEqual(of({ [A]: { played: 5, won: 2, since: 99 }, [B]: { played: 1, since: 90 }, [C]: { played: 7, bestShot: 50 } }));
    expect(mergeStats(m, a)).toEqual(m);
    expect(totals(m)).toEqual({ played: 13, won: 2, bestShot: 50, since: 90 });
  });

  it('best values are not added up', () => {
    expect(totals(of({ [A]: { bestCores: 3, bestShot: 200 }, [B]: { bestCores: 2, bestShot: 900 } }))).toEqual({ bestCores: 3, bestShot: 900 });
  });

  it('comes to the same text in every order, also with more devices than are kept', () => {
    let n = 7;
    const rnd = (most: number): number => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 8) % most; };
    const ids = Array.from({ length: DEVICES_MOST + 30 }, () => deviceId(Array.from({ length: 12 }, () => rnd(256))));
    expect(ids.every(isDeviceId)).toBe(true);
    // (As in real life: every copy of a device is an earlier or later state of the same counters.)
    const parts = Array.from({ length: 6 }, () => of(Object.fromEntries(ids.filter(() => rnd(3) > 0).map(id => { const t = rnd(5), k = ids.indexOf(id) % 9; return [id, { rounds: t * (k + 1), shots: t * 10 }]; }))));
    const merged = (order: number[]): string => statsText(order.map(i => parts[i]!).reduce(mergeStats));
    const one = merged([0, 1, 2, 3, 4, 5]);
    expect(merged([5, 3, 1, 0, 4, 2])).toBe(one);
    expect(merged([2, 2, 4, 5, 0, 1, 3, 0])).toBe(one);
    expect(statsText(mergeStats(mergeStats(parts[0]!, parts[1]!), mergeStats(mergeStats(parts[2]!, parts[3]!), mergeStats(parts[4]!, parts[5]!))))).toBe(one);
    expect(Object.keys((JSON.parse(one) as StatsData).devices)).toHaveLength(DEVICES_MOST);
  });

  it('stops at the limit instead of becoming unreadable', () => {
    const d = of({ [A]: { shots: COUNT_MOST }, [B]: { shots: 5 } });
    expect(totals(d).shots).toBe(COUNT_MOST);
  });
});
