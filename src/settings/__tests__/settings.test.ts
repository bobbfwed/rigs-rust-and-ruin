import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import { KEYS, KEY_ACTIONS, PAD, PAD_ACTIONS, SETTINGS_KEY, SettingsBook, clashes, keyName, mayBind, tidyText } from '../index';

const make = (): { store: ReturnType<typeof memoryStore>; book: SettingsBook } => { const store = memoryStore(); return { store, book: new SettingsBook(store) }; };

describe('settings', () => {
  it('begin with the defaults, and nothing is written down', () => {
    const { store, book } = make();
    expect(book.now.keys.left).toEqual(['KeyA', 'ArrowLeft']);
    expect(book.now.sound).toEqual({ all: 0.7, battle: 1, engines: 1, ui: 1, wind: 1 });
    expect(book.now.touch).toEqual({ rim: true, places: {}, gone: [] });
    expect(store.get(SETTINGS_KEY)).toBe(null);
    expect(book.partText('keys')).toBe(null);
  });

  it('the defaults do not clash, in keys or buttons', () => {
    for (const a of KEY_ACTIONS) for (const b of KEY_ACTIONS) if (clashes(a, b)) expect(KEYS[a].keys.filter(k => KEYS[b].keys.includes(k)), `${a} ${b}`).toEqual([]);
    const all = PAD_ACTIONS.flatMap(a => PAD[a].buttons);
    expect(new Set(all).size).toBe(all.length);
  });

  it('take over the volume and the rim of older versions until they are changed', () => {
    const store = memoryStore();
    store.set('rrr.sound', JSON.stringify({ level: 0.3, muted: true })); store.set('rrr.ring', 'off');
    const book = new SettingsBook(store);
    expect([book.now.sound.all, book.now.touch.rim]).toEqual([0.3, false]);
    expect(store.get(SETTINGS_KEY)).toBe(null);
    book.setSound('all', 0.9); book.setRim(true);
    expect([new SettingsBook(store).now.sound.all, new SettingsBook(store).now.touch.rim]).toEqual([0.9, true]);
    book.reset('sound');
    expect(book.now.sound.all).toBe(0.7);
  });

  it('a key that is given to something else is taken from what had it', () => {
    const { book } = make();
    expect(book.setKey('fire', 1, 'KeyA')).toEqual(['left']);
    expect([book.now.keys.fire, book.now.keys.left]).toEqual([['Space', 'KeyA'], ['ArrowLeft']]);
    // While building a key may mean something else than in a battle.
    expect(book.setKey('lift', 0, 'KeyF')).toEqual([]);
    expect(book.now.keys.guards).toEqual(['KeyF']);
    expect(book.setKey('fire', 0, null)).toEqual([]);
    expect(book.now.keys.fire).toEqual(['KeyA']);
    for (const bad of ['Escape', 'Digit1', 'Enter', 'F5', 'ShiftLeft', 'ControlLeft']) { expect(mayBind(bad)).toBe(false); book.setKey('fire', 0, bad); }
    expect(book.now.keys.fire).toEqual(['KeyA']);
  });

  it('trying again and the overcharge share R, but the overcharge always keeps a key for missions', () => {
    const { book } = make();
    expect(book.setKey('again', 0, 'KeyC')).toEqual([]);
    expect(book.now.keys.surge).toEqual(['KeyR', 'KeyC']);
    book.setKey('surge', 0, null);
    expect(book.now.keys.surge).toEqual(['KeyC']);
    expect(book.setKey('again', 0, 'KeyR')).toEqual([]);
    expect(book.setKey('surge', 0, 'KeyR')).toEqual(['again']);
    expect(book.now.keys.again).toEqual([]);
  });

  it('the overcharge never silently loses its last key for missions', () => {
    const { book } = make();
    expect(book.setKey('again', 1, 'KeyC')).toEqual(['surge']);
    expect([book.now.keys.again, book.now.keys.surge]).toEqual([['KeyR', 'KeyC'], []]);
    book.reset('keys'); expect(book.surgeHidden).toBe(false);
    book.setKey('surge', 1, null); expect(book.surgeHidden).toBe(true);
  });

  it('a button of the controller does one thing, and the menu button stays', () => {
    const { book } = make();
    expect(book.setButton('fire', 1, 0)).toEqual(['jump']);
    expect([book.now.pad.fire, book.now.pad.jump]).toEqual([[7, 0], [6]]);
    book.setButton('fire', 0, 9);
    expect(book.now.pad.fire).toEqual([7, 0]);
  });

  it('says what was changed, and back again', () => {
    const { book } = make(), heard: unknown[] = [];
    book.subscribe(p => heard.push(p));
    book.setPlaces({ fire: { x: -60.4, y: -50, s: 9 } });
    expect(book.now.touch.places.fire).toEqual({ x: -60, y: -50, s: 1.8 });
    expect([book.changed('touch'), book.changed('keys')]).toEqual([true, false]);
    book.reset('touch');
    expect([book.changed('touch'), book.now.touch.places, heard]).toEqual([false, {}, ['touch', 'touch']]);
    // Buttons that were removed: in the order of the list, nothing that is no button, and putting all back brings them back.
    book.setPlaces({}, ['surge', 'fire', 'horn' as never]);
    expect([book.now.touch.gone, book.changed('touch'), book.partText('touch')]).toEqual([['fire', 'surge'], true, '{"rim":true,"gone":["fire","surge"]}']);
    book.setRim(false);
    expect(book.now.touch.gone).toHaveLength(2);
    book.setRim(true); book.reset('touch');
    expect(book.now.touch.gone).toEqual([]);
    // (Not the same as never changed: the other devices have to hear of it.)
    expect(book.partText('touch')).toBe('{"rim":true}');
  });

  it('nothing broken gets in', () => {
    const store = memoryStore();
    store.set(SETTINGS_KEY, JSON.stringify({ sound: { all: 7, ui: 'loud' }, keys: { fire: ['Escape', 'KeyP', 'KeyP', 'KeyO', 'KeyI'], left: 3, nonsense: ['KeyZ'] }, pad: { fire: [99, 9, 2] }, touch: { rim: 'yes', places: { fire: { x: null, y: 1, s: 1 }, hack: {} } } }));
    const { now } = new SettingsBook(store);
    expect(now.sound).toMatchObject({ all: 1, ui: 1 });
    expect([now.keys.fire, now.keys.left, now.pad.fire]).toEqual([['KeyP', 'KeyO'], ['KeyA', 'ArrowLeft'], [2]]);
    expect(now.touch).toEqual({ rim: true, places: {}, gone: [] });
    store.set(SETTINGS_KEY, '{broken');
    expect(new SettingsBook(store).now.keys.fire).toEqual(['Space']);
  });

  it('parts go to the account and come back from it, each for itself', () => {
    const a = make().book, b = make().book;
    a.setKey('fire', 0, 'KeyP'); b.setSound('wind', 0.2);
    b.take({ keys: a.partText('keys') });
    expect([b.now.keys.fire, b.now.sound.wind]).toEqual([['KeyP'], 0.2]);
    expect(b.partText('keys')).toBe(a.partText('keys'));
    b.take({ keys: 'junk' });
    expect(b.now.keys.fire).toEqual(['KeyP']);
    b.take({ keys: null, sound: null });
    expect([b.now.keys.fire, b.now.sound.wind]).toEqual([['Space'], 1]);
    expect(tidyText('sound', '{"wind":0.204,"x":1}')).toBe('{"wind":0.2}');
    expect(tidyText('sound', '[]')).toBe(null);
  });

  it('two tabs do not undo each other', () => {
    const { store, book } = make(), other = new SettingsBook(store);
    book.setSound('ui', 0.5);
    other.setSound('wind', 0.5);
    book.refresh();
    expect(book.now.sound).toMatchObject({ ui: 0.5, wind: 0.5 });
  });

  it('names the keys as they stand on the keyboard', () => {
    expect(['KeyQ', 'Space', 'ArrowUp', 'Numpad4', 'Slash'].map(keyName)).toEqual(['Q', 'Space', '↑', 'Num 4', '/']);
  });
});
