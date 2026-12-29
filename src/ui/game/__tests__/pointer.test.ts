// Which clicks count: one that began where it ends, and none that was meant for something that is gone.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pointers } from '../pointer';

describe('a click', () => {
  beforeEach(() => vi.stubGlobal('window', new EventTarget()));
  afterEach(() => vi.unstubAllGlobals());
  it('does not count while something new has only just appeared under the hand', () => {
    const root = new EventTarget(), none = (): void => undefined;
    let fresh = true;
    const since: number[] = [];
    new Pointers(new EventTarget() as HTMLElement, root as HTMLElement, { press: (): null => null, pinch: none, wheel: none, changed: none, fresh: (ms): boolean => { since.push(ms); return fresh; } });
    const down = (): boolean => root.dispatchEvent(new Event('pointerdown'));
    /** Whether it gets through to the button. */
    const click = (detail = 1): boolean => root.dispatchEvent(Object.assign(new Event('click', { cancelable: true }), { detail }));
    down();
    expect(click()).toBe(false);
    // Pressed too early and let go later: it was still meant for what was there before.
    down(); fresh = false;
    expect(click()).toBe(false);
    down();
    expect(click()).toBe(true);
    // The keyboard has its own rule.
    fresh = true; down();
    expect(click(0)).toBe(true);
    // Whoever decides is told whether it is one of a quick series.
    expect(since[0]).toBeGreaterThan(1e6);
    expect(since.slice(1).every(ms => ms >= 0 && ms < 1000)).toBe(true);
  });
});
