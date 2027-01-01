import { describe, expect, it } from 'vitest';
import { awards } from '../awards';
import { noCount } from '../count';
import type { SeatCount } from '../count';

const seat = (c: Partial<SeatCount>): SeatCount => ({ ...noCount(), ...c });

describe('remarks at the end of a match', () => {
  it('says nothing when nothing was done, or when nobody stands out', () => {
    expect(awards([seat({}), seat({}), null])).toEqual([]);
    expect(awards([seat({ shots: 20, secs: 60 }), seat({ shots: 20, secs: 60 })])).toEqual([]);
    expect(awards([seat({ shots: 20 })])).toEqual([]);
  });
  it('names who wasted the most, and not one who hit with half of it', () => {
    expect(awards([seat({ shots: 30, hits: 15 }), seat({ shots: 12, hits: 2 })])[0]).toEqual({ title: 'Most ammunition wasted', seat: 1, note: '10 of 12 shots hit no opponent' });
  });
  it('a tie for the lead has no winner, also when a third is behind or comes later', () => {
    const a = seat({ beams: 9 }), b = seat({ beams: 6 });
    for (const list of [[a, a, b], [b, a, a], [a, b, a]]) expect(awards(list)).toEqual([]);
    expect(awards([b, b, a]).map(x => x.seat)).toEqual([2]);
  });
  it('the one who never fired is only named if everybody else did', () => {
    const quiet = seat({ secs: 40 }), loud = seat({ shots: 3, hits: 1, secs: 40 });
    expect(awards([quiet, loud, loud]).map(a => a.seat)).toEqual([0]);
    expect(awards([quiet, quiet, loud])).toEqual([]);
  });
  it('at most three, and different players first', () => {
    const all = awards([seat({ shots: 40, hits: 1, beams: 30, air: 50, metres: 400, bestShot: 90 }), seat({ shots: 5, hits: 5, beams: 2, air: 5 }), seat({ shots: 5, hits: 3 })]);
    expect(all).toHaveLength(3);
    expect(all.map(a => a.seat)).toEqual([0, 1, 0]);
  });
});
