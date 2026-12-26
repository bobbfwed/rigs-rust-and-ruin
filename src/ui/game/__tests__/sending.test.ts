import { describe, expect, it } from 'vitest';
import { PlanModel } from '../planModel';
import { UNSENT, handsOff, hasNews, pauseAfter, sendsNow } from '../sending';
import { testMatch } from './helpers';

describe('sending the plan while it is made', () => {
  it('waits for the hand to let go, but not when the time runs out', () => {
    const at = { now: 1000, notBefore: 900 };
    expect(sendsNow({ ...at, drag: false, left: 60_000 })).toBe(true);
    expect(sendsNow({ ...at, drag: true, left: 60_000 })).toBe(false);
    expect(sendsNow({ ...at, drag: true, left: null })).toBe(false);
    expect(sendsNow({ ...at, drag: true, left: 2500 })).toBe(true);
    expect(sendsNow({ ...at, drag: true, left: 0 })).toBe(true);
    expect(sendsNow({ ...at, now: 800, drag: false, left: 2500 })).toBe(false);
    expect(pauseAfter(2000)).toBeLessThan(pauseAfter(20_000));
    expect(pauseAfter(null)).toBe(pauseAfter(20_000));
  });
  it('a plan nobody has touched is only sent to say that auto-upright is off, just before the time is up', () => {
    const m = new PlanModel(testMatch(), 0), news = (left: number | null, more: { sent?: number; age?: number } = {}): boolean => hasNews({ version: m.version, sent: UNSENT, auto: m.auto, left, age: 60_000, ...more });
    expect([news(60_000), news(1000)]).toEqual([false, false]);
    m.beginAuto(false);
    expect([news(null), news(60_000), news(1000), m.plan().auto]).toEqual([false, false, true, false]);
    // Said already, by Ready for example; and a page just opened again waits for the plan that the host may have kept.
    expect([news(1000, { sent: 0 }), news(1000, { age: 300 })]).toEqual([false, false]);
    // Any change goes at once.
    m.setAuto(true);
    expect([news(null), news(60_000, { age: 0 }), news(60_000, { sent: m.version })]).toEqual([true, true, false]);
  });
  it('takes what is in the hand as let go just before the end, never without a limit', () => {
    expect([handsOff(null), handsOff(5000), handsOff(300), handsOff(-5)]).toEqual([false, false, true, true]);
  });
});
