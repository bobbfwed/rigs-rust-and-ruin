import { expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import { SettingsBook } from '../../settings';
import { createAudio } from '../index';
import { LEVELS, gainOf, loadMuted } from '../settings';

it('keeps mute on the device, and leaves the volume of older versions as it is', () => {
  const store = memoryStore();
  store.set('rrr.sound', '{"level":0.3,"muted":false}');
  const a = createAudio({ store });
  a.mute(true);
  a.setLevels({ ...LEVELS, all: 0.9 });
  expect(store.get('rrr.sound')).toBe('{"level":0.3,"muted":true}');
  expect(createAudio({ store }).muted).toBe(true);
  // That is still the player's volume, until they change it.
  const book = new SettingsBook(store);
  expect(book.now.sound.all).toBe(0.3);
  book.setSound('all', 0.5);
  createAudio({ store }).mute(false);
  expect([new SettingsBook(store).now.sound.all, store.get('rrr.sound')]).toEqual([0.5, '{"level":0.3,"muted":false}']);
});

it('takes the volumes it is given, whatever they are', () => {
  const a = createAudio({ store: memoryStore() });
  expect(a.level).toBe(LEVELS.all);
  a.setLevels({ ...LEVELS, all: 7 });
  expect(a.level).toBe(1);
  a.setLevels({ ...LEVELS, all: NaN });
  expect(a.level).toBe(LEVELS.all);
});

it('is not upset by nonsense in the store', () => {
  const store = memoryStore();
  for (const v of ['{', 'null', '3', '[]', '{"muted":"yes"}', '{"level":-2}']) {
    store.set('rrr.sound', v);
    expect(loadMuted(store)).toBe(false);
  }
  expect([gainOf(0), gainOf(0.5), gainOf(1)]).toEqual([0, 0.25, 1]);
});

it('does nothing, quietly, where there is no sound', () => {
  const a = createAudio({ store: memoryStore() });
  a.unlock(); a.ui('order'); a.sample('wind'); a.ambience(true); a.suspend(); a.resume(); a.ambience(false); a.dispose();
});
