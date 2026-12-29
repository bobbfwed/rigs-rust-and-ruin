// Back on a phone, with a made-up history.

import { describe, expect, it } from 'vitest';
import { BackKey } from '../backKey';

describe('the phone\'s Back', () => {
  it('is caught as long as there is a room, every time, and says how one leaves', () => {
    let room = false, entries = 0, told = 0;
    const k = new BackKey({ push: (): void => { entries++; }, holds: (): boolean => room, tell: (): void => { told++; } });
    k.look();
    expect(entries).toBe(0);
    room = true;
    k.look();
    k.look();
    expect(entries).toBe(1);
    for (let i = 1; i <= 3; i++) {
      entries--;
      k.back();
      expect([entries, told]).toEqual([1, i]);
    }
  });

  it('goes up one level at a time where there is one, and says nothing then', () => {
    let level = 2, entries = 0, told = 0;
    const k = new BackKey({ push: (): void => { entries++; }, holds: (): boolean => level > 0, up: (): boolean => { level--; return true; }, tell: (): void => { told++; } });
    k.look();
    entries--; k.back();
    expect([level, entries, told]).toEqual([1, 1, 0]);
    entries--; k.back();
    expect([level, entries, told]).toEqual([0, 0, 0]);
    k.back(); // (the browser leaves the page now)
    expect(level).toBe(0);
  });

  it('does nothing in the menu, and is ready again for the next room', () => {
    let room = true, pushed = 0, told = 0;
    const k = new BackKey({ push: (): void => { pushed++; }, holds: (): boolean => room, tell: (): void => { told++; } });
    k.look();
    room = false;
    k.back();
    expect([pushed, told]).toEqual([1, 0]);
    room = true;
    k.look();
    expect(pushed).toBe(2);
  });
});
