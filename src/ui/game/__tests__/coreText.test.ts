// The health of a Core as the player reads it, and the remembered switch for auto-upright.
import { describe, expect, it } from 'vitest';
import { AUTO_KEY, loadAuto, saveAuto } from '../autoPref';
import { CoreHits, corePoints } from '../coreText';

describe('the health of a Core', () => {
  it('loses a point with the first scratch, and is never 0 while it lives', () => {
    expect([1, 0.999, 0.5, 0.29, 0.004, 0, -1].map(corePoints)).toEqual([100, 99, 50, 29, 1, 0, 0]);
  });
  it('flashes for every hit that can be seen; small ones count together', () => {
    const h = new CoreHits();
    expect([h.look(1), h.flash]).toEqual([false, '']);
    expect([h.look(0.98), h.was, h.flash]).toEqual([true, 1, ' hit-a']);
    expect([h.look(0.98), h.look(0.977), h.look(0.974)]).toEqual([false, false, true]);
    expect([h.was, h.flash]).toEqual([0.98, ' hit-b']);
    // Mended, and hit again.
    expect([h.look(1), h.look(0.9), h.count]).toEqual([false, true, 3]);
    // Another battle begins with less: that is no hit.
    h.reset();
    expect([h.look(0.4), h.look(0), h.look(-1)]).toEqual([false, true, false]);
  });
});

describe('auto-upright on this device', () => {
  it('is on until it is switched off, also where nothing can be kept', () => {
    const kept = new Map<string, string>(), store = { getItem: (k: string): string | null => kept.get(k) ?? null, setItem: (k: string, v: string): void => { kept.set(k, v); } };
    expect(AUTO_KEY.startsWith('rrr.')).toBe(true);
    expect(loadAuto(store)).toBe(true);
    saveAuto(store, false); expect(loadAuto(store)).toBe(false);
    saveAuto(store, true); expect(loadAuto(store)).toBe(true);
    const broken = { getItem: (): string | null => { throw new Error('no'); }, setItem: (): void => { throw new Error('no'); } };
    saveAuto(broken, false);
    expect([loadAuto(broken), loadAuto(null)]).toEqual([true, true]);
  });
});
