import { describe, expect, it } from 'vitest';
import { pauseAfter, sendsNow } from '../sending';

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
});
