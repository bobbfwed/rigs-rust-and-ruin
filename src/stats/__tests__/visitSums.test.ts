import { describe, expect, it } from 'vitest';
import type { VisitRecord } from '../visit';
import { lengthsOf, part, readVisit, sumsOf } from '../visitSums';
import type { VisitRow } from '../visitSums';

const row = (r: VisitRecord): VisitRow => ({ day: '2027-01-05', r: { app: '0.2.5', kind: 'phone', ...r } });

describe('what the records say together', () => {
  it('a visit that came in three records is one visit of its whole length', () => {
    const rows = [row({ min: 6 }), row({ min: 4, more: 1, had: 6 }), row({ min: 20, more: 1, had: 10 }), row({ min: 10 })];
    expect(lengthsOf(rows).sort((a, b) => a - b)).toEqual([10, 30]);
    const s = sumsOf(rows);
    expect([s.visits, s.records, s.minutes, s.length.middle]).toEqual([2, 4, 40, 20]);
    expect(s.lengths.filter(l => l.n)).toEqual([{ name: '5 to 15 min', n: 1 }, { name: '30 to 60 min', n: 1 }]);
  });
  it('a record that goes on from one that is not there takes nothing away', () => {
    expect(lengthsOf([row({ min: 5, more: 1, had: 7 }), row({ min: 3 })]).sort((a, b) => a - b)).toEqual([3, 12]);
  });
  it('missions: who came first to it, who won, how many tries a win takes, and where people stopped', () => {
    const s = sumsOf([row({ map: 's1m01:2/1/1 s1m02:5/0/0', last: 's1m02' }), row({ map: 's1m02:3/1/2', last: 's1m02' }), row({ map: 's1m02:4/2/1+ s1m10:1/1/1', last: 's1m10' })]);
    expect(s.missions.map(m => m.id)).toEqual(['s1m01', 's1m02', 's1m10']);
    expect(s.missions[1]).toEqual({ id: 's1m02', tried: 2, won: 1, tries: 12, wins: 3, cogs: 3, perWin: 8, stopped: 1 });
  });
  it('speed: the slowest devices first, by what is slow; those without a battle are not there', () => {
    const s = sumsOf([row({ model: 'A1', ms: 17, slow: 20 }), row({ model: 'B2', ms: 33, slow: 60, stalls: 2 }), row({ model: 'B2', ms: 35, slow: 70 }), row({ model: 'C3' })]);
    expect(s.speeds).toEqual([{ name: 'B2', n: 2, ms: 34, slow: 65, stalls: 1 }, { name: 'A1', n: 1, ms: 17, slow: 20, stalls: 0 }]);
  });
  it('errors by version, the newest first; faces, controls, and matches', () => {
    const s = sumsOf([row({ app: '0.2.9', err: 'x', by: 'touch+pad', like: 3, solo: 2, soloEnd: 1 }), row({ app: '0.2.10', err: 'x' }), row({ app: '0.2.9', err: 'x', by: 'touch', like: 1 })]);
    expect(s.errors).toEqual([{ version: '0.2.10', text: 'x', n: 1 }, { version: '0.2.9', text: 'x', n: 2 }]);
    expect([s.likes, s.hands, s.matches[0]]).toEqual([[1, 0, 1], [{ name: 'touch', n: 2 }, { name: 'pad', n: 1 }], { name: 'solo', begun: 2, finished: 1, left: 0 }]);
  });
  it('the pictures behind the menu, beside what the device asks for', () => {
    const s = sumsOf([row({ art: 1 }), row({ art: 2, saves: 1 }), row({ art: 2, saves: 1, calm: 1 }), row({}), row({ art: 1, more: 1 })]);
    expect(s.art.map(c => c.n)).toEqual([1, 0, 2, 1]);
    expect(s.asks.map(c => c.n)).toEqual([2, 1, 0, 1]);
  });
  it('nothing at all is no error, and neither is rubbish', () => {
    expect(sumsOf([]).length.middle).toBe(0);
    expect(part([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect([readVisit('2027-01-05-0001', { data: '{' }), readVisit('x', { data: '{"min":3}' }), readVisit('2027-01-05-0001', { data: '{"min":3,"name":"Bob"}' })]).toEqual([null, null, { day: '2027-01-05', r: { min: 3 } }]);
  });
});
