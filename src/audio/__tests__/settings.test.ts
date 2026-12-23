import { expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import { createAudio } from '../index';
import { DEFAULTS, gainOf, loadSettings } from '../settings';

it('keeps volume and mute on the device', () => {
  const store = memoryStore();
  const a = createAudio({ store });
  expect(a.level).toBe(DEFAULTS.level);
  a.setLevel(0.3);
  a.mute(true);
  expect(store.get('rrr.sound')).toBe('{"level":0.3,"muted":true}');
  const b = createAudio({ store });
  expect([b.level, b.muted]).toEqual([0.3, true]);
  a.setLevel(7);
  expect(a.level).toBe(1);
});

it('is not upset by nonsense in the store', () => {
  const store = memoryStore();
  for (const v of ['{', 'null', '3', '{"level":"loud"}', '{"level":-2}']) {
    store.set('rrr.sound', v);
    const s = loadSettings(store);
    expect(s.level).toBeGreaterThanOrEqual(0);
    expect(s.muted).toBe(false);
  }
  expect([gainOf(0), gainOf(1)]).toEqual([0, 1]);
});

it('does nothing, quietly, where there is no sound', () => {
  const a = createAudio({ store: memoryStore() });
  a.unlock(); a.ui('order'); a.ambience(true); a.suspend(); a.resume(); a.ambience(false); a.dispose();
});
