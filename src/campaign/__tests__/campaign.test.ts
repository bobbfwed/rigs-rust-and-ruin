import { describe, expect, it } from 'vitest';
import type { KeyStore } from '../../session/store';
import { memoryStore, webStore } from '../../session/store';
import { startingRig } from '../../sim/build';
import type { BuildOp } from '../../sim/types';
import { Campaign } from '../campaign';
import { designOf, readDesigns } from '../designs';
import { FILE_MAX, campaignFileName, campaignFileText, merge, readCampaignFile } from '../file';
import type { Progress } from '../progress';
import { NO_PROGRESS } from '../progress';
import { CAMPAIGN_KEY, DESIGNS_KEY } from '../store';
import { ALL, bareRig, beam, built, result, stateWith } from './helpers';

const rigA = startingRig(0, 0);
const rigB = built(stateWith(bareRig(500)), [beam(2, 2, 4, 5)]);
const NOON = new Date(2026, 11, 28, 12);
const kept = (store: KeyStore): { missions: Progress['missions'] } => JSON.parse(store.get(CAMPAIGN_KEY)!) as { missions: Progress['missions'] };

describe('the campaign of this device', () => {
  it('is there again when the page is opened again', () => {
    const store = memoryStore();
    const c = new Campaign(store, ALL);
    c.record('s1m01', result('xx..'), [beam(2, 2, 4, 5)]);
    c.saveDraft('s1m02', [beam(2, 2, 5, 5)]);
    expect(c.saveDesign(rigB, 'Stick')).toMatchObject({ ok: true, replaced: false });
    const again = new Campaign(store, ALL);
    expect(again.progress).toEqual(c.progress);
    expect(again.designs).toEqual([designOf(rigB, 'Stick')]);
    expect(again.mission('s1m02')).toEqual({ cogs: 0, tries: 0, fails: 0, build: [beam(2, 2, 5, 5)] });
    expect(again.cogs).toEqual({ have: 2, most: 240 });
    expect(again.next('s1m01')).toBe('s1m02');
    expect(again.isOpen('s1m03')).toBe(true);
    expect(again.isOpen('s1m04')).toBe(false);
    const [one, two] = again.sections();
    expect(one).toMatchObject({ title: 'Scrapyard', open: true, cogs: 2, most: 60, missing: 0 });
    expect(one!.missions[0]).toMatchObject({ id: 's1m01', open: true, won: true, cogs: [true, true, false, false] });
    expect(two).toMatchObject({ title: 'Open Country', open: false, cogs: 0, missing: 36, needs: 38 });
    again.removeDesign('stick');
    expect(new Campaign(store, ALL).designs).toEqual([]);
  });

  it('two tabs do not wipe what the other has done', () => {
    const store = memoryStore();
    const a = new Campaign(store, ALL);
    const b = new Campaign(store, ALL);
    a.record('s1m01', result('xx..'), [beam(2, 2, 4, 5)]);
    b.record('s1m01', result('x..x'), [beam(2, 2, 5, 5)]);
    b.record('s1m02', result('....'), []);
    a.saveDesign(rigA, 'Mine');
    b.saveDesign(rigB, 'Yours');
    a.record('s1m03', result('x...'), []);
    // The other tab's build is the newer one, although this tab wrote last.
    expect(kept(store).missions.s1m01).toEqual({ cogs: 0b1011, best: 900, least: 300, tries: 2, fails: 0, build: [beam(2, 2, 5, 5)] });
    expect(Object.keys(kept(store).missions)).toEqual(['s1m01', 's1m02', 's1m03']);
    expect(new Campaign(store, ALL).designs.map(d => d.name)).toEqual(['Mine', 'Yours']);
    // What one deletes does not come back through the other.
    a.removeDesign('Yours');
    b.saveDesign(rigA, 'Third');
    expect(new Campaign(store, ALL).designs.map(d => d.name)).toEqual(['Mine', 'Third']);
    let told = 0;
    a.subscribe(() => told++);
    a.refresh();
    a.refresh();
    expect(told).toBe(1);
    expect(a.designs.map(d => d.name)).toEqual(['Mine', 'Third']);
  });

  it('tells who listens of every change, until they stop', () => {
    const c = new Campaign(memoryStore(), ALL);
    let told = 0;
    const stop = c.subscribe(() => told++);
    c.record('s1m01', result('x...'), []);
    c.saveDraft('s1m01', []); // nothing new
    c.saveDesign(rigA, 'A');
    expect(told).toBe(2);
    stop();
    c.saveDraft('s1m01', [beam(2, 2, 4, 5)]);
    expect(told).toBe(2);
  });

  it('goes on without a store that works', () => {
    const fail = (): never => { throw new Error('blocked'); };
    const c = new Campaign({ get: fail, set: fail, remove: fail }, ALL);
    c.record('s1m01', result('x...'), []);
    c.saveDesign(rigA, 'A');
    c.record('s1m01', result('xx..'), []);
    expect(c.cogs.have).toBe(2);
    expect(c.designs).toHaveLength(1);
    expect(c.unkept).toBe('progress');
  });

  it('a browser that keeps things for this page only is found out', () => {
    // Blocked: nothing can be asked at all. Full: what is there can be read, nothing can be written.
    const old = JSON.stringify({ v: 1, missions: { s1m05: { cogs: 1, tries: 1, fails: 0 } } });
    const full = { getItem: (k: string): string | null => (k === CAMPAIGN_KEY ? old : null), setItem: (): void => { throw new Error('QuotaExceededError'); }, removeItem: (): void => undefined };
    for (const pick of [(): Storage => { throw new Error('SecurityError'); }, (): undefined => undefined, (): Storage => full as unknown as Storage]) {
      const c = new Campaign(webStore(pick), ALL);
      expect(c.unkept).toBeNull();
      c.record('s1m01', result('xx..'), []);
      expect([c.unkept, c.mission('s1m01').cogs]).toEqual(['progress', 0b0011]);
      c.record('s1m02', result('x...'), []);
      expect(c.mission('s1m01').cogs).toBe(0b0011);
    }
  });

  /** A browser's store with room for so many characters under each key: what is too large is not taken, and the old stays. */
  const roomFor = (most: { n: number }): KeyStore => { const inner = memoryStore(); return { ...inner, set: (k, v) => v.length <= most.n && inner.set(k, v) }; };
  const big = (n: number): BuildOp[] => Array.from({ length: n }, (_, i) => beam(2, 2, 5 + (i % 9), 5));

  it('leaves out only the build that has no room, and the others stay', () => {
    const most = { n: 1000 }, store = roomFor(most), c = new Campaign(store, ALL);
    c.record('s1m01', result('x...'), big(3));
    c.record('s1m02', result('x...'), big(4));
    const before = kept(store);
    c.saveDraft('s1m02', big(40));
    expect(kept(store)).toEqual(before);
    expect([c.unkept, c.mission('s1m02').build!.length]).toEqual(['builds', 40]);
    // A result finds its place beside them; of the build that is too large the one before is still there.
    c.record('s1m02', result('xx..'), big(41));
    expect(kept(store).missions.s1m01).toEqual(before.missions.s1m01);
    expect(kept(store).missions.s1m02).toEqual({ ...before.missions.s1m02, cogs: 3, tries: 2 });
    // Another change here does not take this page's build away, and once there is room it is written, too.
    most.n = 1e6;
    c.saveDraft('s1m03', big(1));
    expect(c.unkept).toBeNull();
    expect(kept(store).missions.s1m02!.build).toHaveLength(41);
  });
  it('all builds go only for a cog that could not be kept otherwise', () => {
    const most = { n: 1e6 }, store = roomFor(most), c = new Campaign(store, ALL);
    c.record('s1m01', result('x...'), big(9));
    c.record('s1m02', result('x...'), big(9));
    most.n = store.get(CAMPAIGN_KEY)!.length;
    // A lost try is not worth it.
    c.record('s1m03', result('....'), big(9));
    expect([c.unkept, kept(store).missions.s1m01!.build!.length, kept(store).missions.s1m03]).toEqual(['progress', 9, undefined]);
    c.record('s1m03', result('x...'), big(9));
    expect(kept(store).missions).toEqual(Object.fromEntries(['s1m01', 's1m02', 's1m03'].map(id => [id, { cogs: 1, best: 900, least: 300, tries: id === 's1m03' ? 2 : 1, fails: id === 's1m03' ? 1 : 0 }])));
    expect([c.unkept, c.mission('s1m01').build!.length]).toEqual(['builds', 9]);
  });

  it('gives back what a newer version in another tab has written and it cannot read', () => {
    const store = memoryStore(), strange = [{ t: 'part', at: 33000, kind: 'catapult', facing: 0 }], dream = { name: 'Dream', beams: [], parts: [{ at: 33000, kind: 'catapult', facing: 0 }] };
    const old = new Campaign(store, ALL);
    old.record('s1m01', result('x...'), [beam(2, 2, 4, 5)]);
    old.saveDesign(rigA, 'Mine');
    store.set(CAMPAIGN_KEY, JSON.stringify({ v: 1, missions: { s1m01: { cogs: 3, best: 5, least: 5, tries: 2, fails: 0, build: strange, stars: 7 }, s1m02: { cogs: 0, tries: 1, fails: 1, build: strange } } }));
    store.set(DESIGNS_KEY, JSON.stringify({ v: 1, designs: [designOf(rigA, 'Mine'), dream] }));
    old.record('s1m03', result('x...'), []);
    old.saveDesign(rigB, 'Stick');
    expect(kept(store).missions).toMatchObject({ s1m01: { cogs: 3, build: strange, stars: 7 }, s1m02: { build: strange }, s1m03: { cogs: 1 } });
    const designs = (): unknown[] => (JSON.parse(store.get(DESIGNS_KEY)!) as { designs: unknown[] }).designs;
    expect(designs()).toEqual([designOf(rigA, 'Mine'), designOf(rigB, 'Stick'), dream]);
    expect(old.designs.map(d => d.name)).toEqual(['Mine', 'Stick']);
    // What the player does here all the same counts.
    old.saveDraft('s1m02', [beam(2, 2, 5, 5)]);
    old.saveDesign(rigB, 'dream');
    expect(kept(store).missions).toMatchObject({ s1m01: { build: strange }, s1m02: { build: [beam(2, 2, 5, 5)] } });
    expect(designs()).toEqual([designOf(rigA, 'Mine'), designOf(rigB, 'Stick'), designOf(rigB, 'dream')]);
  });
  it('takes in what the account has made of its copy, and says what only this page has', () => {
    const store = memoryStore(), full = { on: false }, c = new Campaign({ ...store, set: (k, v): boolean => !full.on && store.set(k, v) }, ALL);
    expect(c.copy()).toMatchObject({ designs: [], known: false, loose: { builds: [], designs: false } });
    c.record('s1m01', result('xx..'), [beam(2, 2, 4, 5)]);
    c.saveDesign(rigA, 'Mine');
    let told = 0;
    c.subscribe(() => told++);
    const { progress, designs, known } = c.copy();
    expect(known).toBe(true);
    c.take(progress, designs);
    expect(told).toBe(0);
    // Results only get better; the build and the list of designs are what is given.
    c.take({ missions: { s1m01: { cogs: 0b1001, best: 5, tries: 1, fails: 0, build: [beam(2, 2, 5, 5)] } } }, [designOf(rigB, 'Stick')]);
    expect([told, new Campaign(store, ALL).mission('s1m01'), new Campaign(store, ALL).designs]).toEqual([1, { cogs: 0b1011, best: 5, least: 300, tries: 1, fails: 0, build: [beam(2, 2, 5, 5)] }, [designOf(rigB, 'Stick')]]);
    full.on = true;
    c.take({ missions: { s1m02: { cogs: 0, tries: 0, fails: 0, build: [] } } }, []);
    expect(c.copy().loose).toEqual({ builds: ['s1m02'], designs: true });
  });
  it('starts over with what is stored now', () => {
    const store = memoryStore(), c = new Campaign(store, ALL);
    c.record('s1m01', result('xx..'), []);
    c.saveDesign(rigA, 'Mine');
    store.remove(CAMPAIGN_KEY);
    store.remove(DESIGNS_KEY);
    c.restart();
    expect([c.progress, c.designs]).toEqual([NO_PROGRESS, []]);
    c.record('s1m02', result('x...'), []);
    expect(Object.keys(kept(store).missions)).toEqual(['s1m02']);
  });
  it('two stored designs of one name are both read', () => {
    expect(readDesigns([designOf(rigA, 'Tower'), designOf(rigB, 'Tower'), designOf(rigA, 'Tower')]).designs.map(d => d.name)).toEqual(['Tower', 'Tower 2']);
  });

  it('is empty where something broken is stored, and leaves alone what a newer version wrote', () => {
    for (const text of ['', '{', 'null', '[]', '{"v":1}', '{"v":1,"missions":5,"designs":{}}', '{"v":"1"}', '{"missions":{}}']) {
      const store = memoryStore();
      store.set(CAMPAIGN_KEY, text);
      store.set(DESIGNS_KEY, text);
      const c = new Campaign(store, ALL);
      expect([c.progress, c.designs]).toEqual([NO_PROGRESS, []]);
      c.record('s1m01', result('x...'), []);
      expect(new Campaign(store, ALL).cogs.have).toBe(1);
    }
    const store = memoryStore();
    store.set(CAMPAIGN_KEY, '{"v":2,"other":true}');
    const c = new Campaign(store, ALL);
    c.record('s1m01', result('x...'), []);
    expect(c.cogs.have).toBe(1);
    expect(c.unkept).toBe('progress');
    expect(store.get(CAMPAIGN_KEY)).toBe('{"v":2,"other":true}');
  });
});

describe('the file to keep', () => {
  const filled = (): Campaign => {
    const c = new Campaign(memoryStore(), ALL);
    c.record('s1m01', result('xxx.', { ticks: 700, spent: 100 }), [beam(2, 2, 4, 5)]);
    c.record('s1m02', result('x...'), []);
    c.saveDesign(rigA, 'Rig');
    c.saveDesign(rigB, 'Stick');
    return c;
  };

  it('has a name with the day, and brings everything to another device', () => {
    expect(campaignFileName(NOON)).toBe('rigs-rust-and-ruin-campaign-2026-12-28.json');
    const from = filled();
    const to = new Campaign(memoryStore(), ALL);
    expect(to.importText(from.exportText(NOON))).toEqual({ ok: true, missions: 2, cogs: 4, designs: 2, left: 0, dropped: 0, text: '2 missions, 4 cogs, and 2 designs added.' });
    expect(to.progress).toEqual(from.progress);
    expect(to.designs).toEqual(from.designs);
    expect(to.importText(from.exportText(NOON))).toMatchObject({ missions: 0, cogs: 0, designs: 0, text: 'There was nothing new in that file.' });
  });

  it('never takes anything away', () => {
    const to = new Campaign(memoryStore(), ALL);
    to.record('s1m01', result('x..x', { ticks: 500, spent: 400 }), [beam(2, 2, 6, 6)]);
    to.saveDesign(rigB, 'Rig');
    expect(to.importText(filled().exportText())).toMatchObject({ missions: 2, cogs: 3, designs: 2 });
    expect(to.mission('s1m01')).toEqual({ cogs: 15, best: 500, least: 100, tries: 1, fails: 0, build: [beam(2, 2, 6, 6)] });
    expect(to.designs.map(d => d.name)).toEqual(['Rig', 'Rig 2', 'Stick']);
  });

  it('merges the same results in both directions', () => {
    const a = { progress: filled().progress, designs: filled().designs };
    const b = { progress: { missions: { s1m02: { cogs: 9, best: 5, least: 900, tries: 7, fails: 6 }, s2m01: { cogs: 1, tries: 1, fails: 0 } } }, designs: [designOf(rigB, 'Rig')] };
    expect(merge(a, b).progress).toEqual(merge(b, a).progress);
    expect(merge(a, b).designs).toHaveLength(3);
    expect(merge(b, a).designs).toHaveLength(3);
  });

  it('says what is wrong with one that is not a campaign file, and changes nothing', () => {
    const c = filled();
    const before = JSON.stringify([c.progress, c.designs]);
    const deep = '['.repeat(400_000);
    for (const text of ['', '{', 'null', '7', '[]', '{}', deep, '{"game":"other","kind":"campaign","v":1}', '{"game":"rigs-rust-and-ruin","kind":"campaign"}', undefined, 5, {}]) {
      expect(c.importText(text)).toEqual({ ok: false, code: 'FORM', message: 'That is not a campaign file of this game.' });
    }
    expect(readCampaignFile('{"game":"rigs-rust-and-ruin","kind":"campaign","v":2}', ALL)).toMatchObject({ ok: false, code: 'NEWER' });
    expect(readCampaignFile(' '.repeat(FILE_MAX + 1), ALL)).toMatchObject({ ok: false, code: 'SIZE' });
    expect(readCampaignFile('\u20ac'.repeat(FILE_MAX / 2), ALL)).toMatchObject({ ok: false, code: 'SIZE' });
    expect(JSON.stringify([c.progress, c.designs])).toBe(before);
  });

  it('may hold anything, and only what is understood comes in', () => {
    const file = `{"game":"rigs-rust-and-ruin","kind":"campaign","v":1,"missions":{"__proto__":{"cogs":15,"tries":1},"constructor":{"cogs":15},"s9m99":{"cogs":15,"tries":1},
      "s1m01":{"cogs":1,"best":60,"tries":1,"build":[{"t":"beam","a":-1}]}},"designs":[{"name":"__proto__","beams":[],"parts":[]},{"name":"Bad","beams":[{}],"parts":[]}]}`;
    const c = new Campaign(memoryStore(), ALL);
    expect(c.importText(file)).toMatchObject({ ok: true, missions: 1, cogs: 1, designs: 1, dropped: 3 });
    expect(Object.getPrototypeOf(c.progress.missions)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).cogs).toBeUndefined();
    expect(c.mission('s1m01')).toEqual({ cogs: 1, best: 60, tries: 1, fails: 0 });
    // Of a newer version: kept, handed on, not counted.
    expect(c.exportText()).toContain('s9m99');
    expect(c.cogs.have).toBe(1);
  });

  it('with hundreds of missions nobody knows takes nothing from those there are', () => {
    const store = memoryStore(), c = new Campaign(store, ALL), one = { cogs: 1, tries: 1, fails: 0 };
    const file = JSON.stringify({ game: 'rigs-rust-and-ruin', kind: 'campaign', v: 1, missions: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`s9m${100 + i}`, one])), designs: [] });
    c.importText(file);
    c.importText(file.replaceAll('"s9m', '"s8m'));
    c.record('s1m01', result('xx..'), []);
    const again = new Campaign(store, ALL);
    expect(again.cogs.have).toBe(2);
    expect(Object.keys(again.progress.missions).length).toBeLessThan(50);
  });

  it('is never written too large to be read again', () => {
    const big: BuildOp[] = Array.from({ length: 600 }, () => beam(2, 2, 5, 5));
    const progress: Progress = { missions: Object.fromEntries(ALL.concat(ALL.slice(0, 15).map(id => `${id}x`)).map(id => [id, { cogs: 1, tries: 1, fails: 0, build: big }])) };
    const got = readCampaignFile(campaignFileText(progress, [], NOON), ALL);
    expect(got).toMatchObject({ ok: true, dropped: 0 });
    expect(got.ok && Object.keys(got.value.progress.missions)).toHaveLength(75);
  });
});
