// Full screen on phones, with a made-up browser: when it is asked for, and when it is left alone.

import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import { FULL_SCREEN_KEY, FullScreen } from '../fullScreen';
import type { FullScreenParts } from '../fullScreen';
import { codeOf, device, run, world } from './helpers';

function browser(o: Partial<FullScreenParts> = {}): { fs: FullScreen; calls: string[]; gesture(): void; hide(when: 'before' | 'after'): void; wait(ms: number): void; store: FullScreenParts['store'] } {
  const calls: string[] = [], store = o.store ?? memoryStore();
  let on = false, seen = true, clock = 0;
  const fs: FullScreen = new FullScreen({
    request: (): Promise<void> => { calls.push('request'); on = true; fs.changed(); return Promise.resolve(); },
    exit: (): Promise<void> => { calls.push('exit'); on = false; fs.changed(); return Promise.resolve(); },
    lock: (): Promise<void> => { calls.push('lock'); return Promise.resolve(); },
    active: (): boolean => on, visible: (): boolean => seen, now: (): number => clock, store, ...o,
  });
  return { fs, calls, store, gesture: (): void => { on = false; fs.changed(); }, wait: (ms): void => { clock += ms; },
    // (Told of the end a moment before the page is hidden, or only once it is back.)
    hide: (when): void => { on = false; if (when === 'before') fs.changed(); seen = false; fs.hidden(); seen = true; if (when === 'after') fs.changed(); } };
}
const settle = (): Promise<void> => new Promise((r) => { setTimeout(r, 0); });

describe('full screen', () => {
  it('is asked for at once, within the tap, and then turned sideways; not again while it is on', async () => {
    const b = browser();
    b.fs.begin();
    expect(b.calls).toEqual(['request']);
    await settle();
    expect(b.calls).toEqual(['request', 'lock']);
    b.fs.begin();
    b.fs.goOn();
    expect(b.calls).toHaveLength(2);
  });

  it('left by the phone\'s gesture it stays off for this match, and comes back with the next or by the button', () => {
    const b = browser();
    b.fs.begin();
    b.gesture();
    b.fs.goOn();
    expect(b.fs.active).toBe(false);
    expect(b.fs.wanted).toBe(true);
    b.fs.begin();
    expect(b.fs.active).toBe(true);
    b.gesture();
    b.fs.set(true);
    expect(b.fs.active).toBe(true);
  });

  it('comes back with Resume after the page was hidden: nobody chose to leave it', () => {
    for (const when of ['before', 'after'] as const) {
      const b = browser();
      b.fs.begin();
      b.hide(when);
      b.fs.goOn();
      expect(b.fs.active, when).toBe(true);
    }
    // Left by a wish long before the page was hidden: it stays off.
    const b = browser();
    b.fs.begin();
    b.gesture();
    b.wait(5000);
    b.hide('before');
    b.fs.goOn();
    expect(b.fs.active).toBe(false);
  });

  it('remembers the choice under this game\'s own key', () => {
    const b = browser();
    expect(FULL_SCREEN_KEY.startsWith('rrr.')).toBe(true);
    b.fs.begin();
    b.fs.set(false);
    expect(b.fs.active).toBe(false);
    const later = browser({ store: b.store });
    later.fs.begin();
    expect(later.calls).toEqual([]);
    later.fs.set(true);
    expect(browser({ store: b.store }).fs.wanted).toBe(true);
  });

  it('is silent where it is missing or refused', async () => {
    const none = new FullScreen({ exit: (): Promise<void> => Promise.resolve(), active: (): boolean => false, now: (): number => 0, visible: (): boolean => true, store: memoryStore() });
    none.begin();
    none.set(true);
    expect(none.possible).toBe(false);
    for (const request of [(): Promise<void> => Promise.reject(new TypeError('no tap')), (): Promise<void> => { throw new Error('old'); }]) browser({ request }).fs.begin();
    browser({ lock: () => Promise.reject(new Error('not supported')) }).fs.begin();
    await settle();
  });
});

describe('the taps that ask for it', () => {
  it('Play solo, Join and Start, before anything is waited for; not without a name', async () => {
    const w = world(), a = browser(), b = browser();
    const none = device(w, { fullScreen: a.fs });
    void none.ctrl.solo();
    expect(a.calls).toEqual([]);
    const host = device(w, { name: 'Ann', fullScreen: a.fs });
    await run(w, host.ctrl.host());
    expect(a.calls).toEqual([]);
    const guest = device(w, { name: 'Ben', fullScreen: b.fs });
    const joined = guest.ctrl.join(codeOf(host));
    expect(b.calls).toEqual(['request']);
    await run(w, joined);
    const started = host.ctrl.start();
    expect(a.calls).toEqual(['request']);
    await run(w, started);
    a.gesture();
    const solo = device(w, { name: 'Cid', fullScreen: a.fs });
    const go = solo.ctrl.solo();
    expect(a.calls.filter(c => c === 'request')).toHaveLength(2);
    await run(w, go);
  });
});
