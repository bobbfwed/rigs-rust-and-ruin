import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../session/store';
import type { KeyStore } from '../../session/store';
import type { Slot } from '../keys';
import { keyIn, plainOf } from '../keys';
import { PROFILES_KEY, Profiles } from '../profiles';

let n = 0;
/** A device; `page()` opens the page on it once more. */
function device(): { raw: KeyStore; page: () => Profiles; of: (slot: Slot) => KeyStore } {
  const raw = memoryStore();
  const of = (slot: Slot): KeyStore => ({ get: k => raw.get(keyIn(slot, k)), set: (k, v) => raw.set(keyIn(slot, k), v), remove: (k) => { raw.remove(keyIn(slot, k)); } });
  return { raw, of, page: () => new Profiles({ device: raw, of, random: () => Array.from({ length: 12 }, (_, i) => (++n * 7 + i) % 36) }) };
}

describe('keys', () => {
  it('the first player has the keys of always, the others their own; what belongs to the device is shared', () => {
    expect([keyIn('', 'rrr.campaign'), keyIn('2', 'rrr.campaign'), keyIn('2', 'rrr.token')]).toEqual(['rrr.campaign', 'rrr.2.campaign', 'rrr.token']);
    expect([plainOf('2', 'rrr.2.campaign'), plainOf('2', 'rrr.campaign'), plainOf('', 'rrr.2.campaign'), plainOf('', 'rrr.campaign'), plainOf('2', 'rrr.token')]).toEqual(['rrr.campaign', null, null, 'rrr.campaign', 'rrr.token']);
  });
});

describe('the players of a device', () => {
  it('there is one to begin with, and what was there is theirs', () => {
    const d = device();
    d.raw.set('rrr.name', 'Ann');
    const p = d.page();
    expect(p.all).toMatchObject([{ slot: '', name: 'Ann', away: false }]);
    expect(d.page().mine.born).toBe(p.mine.born);
  });
  it('a new one has nothing but a name and the settings of now; changing over leaves both untouched', () => {
    const d = device();
    d.raw.set('rrr.name', 'Ann'); d.raw.set('rrr.campaign', 'A'); d.raw.set('rrr.settings', 'S');
    const p = d.page(), slot = p.create('Ben')!;
    expect(slot).toBe('2');
    expect([d.of('2').get('rrr.name'), d.of('2').get('rrr.campaign'), d.of('2').get('rrr.settings')]).toEqual(['Ben', null, 'S']);
    expect([p.use('2'), p.slot, d.page().slot]).toEqual([true, '', '2']);
    d.of('2').set('rrr.campaign', 'B');
    expect(d.raw.get('rrr.campaign')).toBe('A');
    d.page().use('');
    d.page().drop('2');
    expect([d.raw.get('rrr.2.campaign'), d.raw.get('rrr.campaign'), d.page().all.length]).toEqual([null, 'A', 1]);
  });
  it('six at most; a broken list loses nobody\'s things', () => {
    const d = device(), p = d.page();
    for (const name of ['B', 'C', 'D', 'E', 'F']) expect(p.create(name)).not.toBeNull();
    expect([p.full, p.create('G'), p.use('2')]).toEqual([true, null, true]);
    d.raw.set(PROFILES_KEY, '{{');
    expect([d.page().slot, d.raw.get('rrr.2.name')]).toEqual(['', 'B']);
  });
  it('takes what the account says: new ones are there to choose, deleted ones go, and a place given to somebody else is left', () => {
    const d = device(), p = d.page();
    p.create('Ben'); p.create('Cat');
    const [, ben, cat] = p.all;
    d.of('2').set('rrr.campaign', 'B'); d.of('2').set('rrr.account', '{"uid":"u"}');
    expect(p.take('u', { list: { '': { name: 'Ann', born: 'annannann' }, 2: { name: 'Zoe', born: 'zoezoezoe' }, 4: { name: 'Dan', born: 'dandandan' } }, gone: [cat!.born] })).toBe(false);
    expect(p.all.map(q => [q.slot, q.name, q.away])).toEqual([['', 'Ann', false], ['2', 'Zoe', true], ['3', 'Ben', false], ['4', 'Dan', true]]);
    expect([p.all[2]!.born, d.of('3').get('rrr.campaign'), d.of('3').get('rrr.account')]).toEqual([ben!.born, 'B', null]);
    // Of the account nobody is left when it goes, but who is here stays.
    p.leaveAccount();
    expect([p.all.map(q => q.name), p.uid]).toEqual([['Ann', 'Ben'], null]);
  });
  it('tells the page when it was its own player', () => {
    const d = device();
    d.page().create('Ben'); d.page().use('2');
    const p = d.page(), born = p.mine.born;
    expect(p.take('u', { list: { 2: { name: 'Zoe', born: 'zoezoezoe' } }, gone: [] })).toBe(true);
    expect([d.page().slot, d.page().mine.born, d.page().mine.name]).toEqual(['3', born, 'Ben']);
    const q = d.page();
    expect(q.take('u', { list: {}, gone: [born] })).toBe(true);
    expect([d.page().slot, d.raw.get('rrr.3.name')]).toEqual(['', null]);
  });
});
