import { describe, expect, it } from 'vitest';
import { SAME_MOST, Voices, scoreOf } from '../voices';

describe('voices', () => {
  it('ranks big and near before small and far', () => {
    expect(scoreOf(3, -12, 0.5)).toBeGreaterThan(scoreOf(1, -12, 1));
    expect(scoreOf(1, -20, 1)).toBeGreaterThan(scoreOf(1, -20, 0.2));
    expect(Number.isFinite(scoreOf(0, -30, 0))).toBe(true);
  });
  it('uses free voices first, and again once they are done', () => {
    const v = new Voices(3);
    expect([v.take(1, 0, 1, 0), v.take(2, 0, 1, 0), v.take(3, 0, 5, 0)]).toEqual([0, 1, 2]);
    expect(v.active(0.5)).toBe(3);
    expect(v.take(4, 1, 2, -50)).toBe(0);
    expect(v.stolen).toBe(false);
    expect(v.lastEnd()).toBe(5);
  });
  it('takes the least important voice when full, and refuses what is less important still', () => {
    const v = new Voices(3);
    v.take(1, 0, 9, 10);
    v.take(2, 0, 9, -10);
    v.take(3, 0, 9, 5);
    expect(v.take(4, 0, 9, -20)).toBe(-1);
    expect(v.take(4, 0, 9, 0)).toBe(1);
    expect(v.stolen).toBe(true);
  });
  it('gives up the tail of an old sound sooner than the start of a new one', () => {
    const v = new Voices(2);
    v.take(1, 0, 9, 10);
    v.take(2, 1.9, 9, 6);
    expect(v.take(3, 2, 9, 3)).toBe(0);
  });
  it('never plays too many of the same', () => {
    const v = new Voices(10);
    for (let i = 0; i < SAME_MOST; i++) expect(v.take(7, i * 0.01, 9, 0)).toBe(i);
    expect(v.take(7, 0.05, 9, -30)).toBe(-1);
    expect(v.take(7, 0.05, 9, 5)).toBe(0);
    expect(v.active(0.1)).toBe(SAME_MOST);
  });
});
