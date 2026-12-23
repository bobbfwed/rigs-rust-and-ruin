import { describe, expect, it, vi } from 'vitest';
import type { GameAudio } from '../../../audio/index';
import { guarded } from '../sound';

describe('the sound of the game', () => {
  it('passes everything on while it works', () => {
    const ui = vi.fn();
    const s = guarded(() => ({ ui, level: 0.4, muted: false }) as unknown as GameAudio);
    s.ui('order');
    expect(ui).toHaveBeenCalledWith('order');
    expect([s.level, s.muted]).toEqual([0.4, false]);
  });
  it('is silent if it cannot start', () => {
    const s = guarded(() => { throw new Error('no sound here'); });
    expect(() => { s.ui('order'); s.ambience(true); s.mute(false); s.dispose(); }).not.toThrow();
    expect(s.muted).toBe(true);
  });
  it('is off for good after its first failure', () => {
    const ui = vi.fn(() => { throw new Error('broken'); }), dispose = vi.fn();
    const s = guarded(() => ({ ui, dispose, level: 1, muted: false }) as unknown as GameAudio);
    expect(() => { s.ui('order'); s.ui('order'); }).not.toThrow();
    expect(ui).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
