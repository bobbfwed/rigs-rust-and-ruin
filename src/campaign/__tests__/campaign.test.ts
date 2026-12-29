import { describe, expect, it } from 'vitest';
import type { KeyStore } from '../../session/store';
import { memoryStore } from '../../session/store';
import { startingRig } from '../../sim/build';
import type { BuildOp } from '../../sim/types';
import { Campaign } from '../campaign';
import { designOf } from '../designs';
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
    expect(again.cogs).toEqual({ have: 2, most: 120 });
    expect(again.next('s1m01')).toBe('s1m02');
    expect(again.isOpen('s1m03')).toBe(true);
    expect(again.isOpen('s1m04')).toBe(false);
    const [one, two] = again.sections();
    expect(one).toMatchObject({ title: 'Scrapyard', open: true, cogs: 2, most: 40, missing: 0 });
    expect(one!.missions[0]).toMatchObject({ id: 's1m01', open: true, won: true, cogs: [true, true, false, false] });
    expect(two).toMatchObject({ title: 'Open Country', open: false, cogs: 0, missing: 23, needs: 25 });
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
    expect(c.kept).toBe(false);
  });

  it('keeps the results when there is no room for the builds', () => {
    const inner = memoryStore();
    // (As a browser's store that is full: what is too large is not taken, and the old stays.)
    const small: KeyStore = { ...inner, set: (k, v) => { if (v.length < 200) inner.set(k, v); } };
    const c = new Campaign(small, ALL);
    c.record('s1m01', result('x...'), []);
    const big: BuildOp[] = Array.from({ length: 9 }, (_, i) => beam(2, 2, 5 + i, 5));
    c.record('s1m02', result('x...'), big);
    c.saveDraft('s1m03', big);
    expect(kept(small).missions.s1m02).toEqual({ cogs: 1, best: 900, least: 300, tries: 1, fails: 0 });
    expect(c.mission('s1m02').build).toEqual(big);
    expect(c.mission('s1m03').build).toEqual(big);
    expect(c.kept).toBe(false);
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
    expect(c.kept).toBe(false);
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
    expect(to.importText(from.exportText(NOON))).toEqual({ ok: true, missions: 2, cogs: 4, designs: 2, left: 0, dropped: 0, text: '2 missions, 4 cogs and 2 designs added.' });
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
    expect(readCampaignFile('{"game":"rigs-rust-and-ruin","kind":"campaign","v":2}')).toMatchObject({ ok: false, code: 'NEWER' });
    expect(readCampaignFile(' '.repeat(FILE_MAX + 1))).toMatchObject({ ok: false, code: 'SIZE' });
    expect(readCampaignFile('\u20ac'.repeat(FILE_MAX / 2))).toMatchObject({ ok: false, code: 'SIZE' });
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

  it('is never written too large to be read again', () => {
    const big: BuildOp[] = Array.from({ length: 600 }, () => beam(2, 2, 5, 5));
    const progress: Progress = { missions: Object.fromEntries(ALL.concat(ALL.map(id => `${id}x`)).map(id => [id, { cogs: 1, tries: 1, fails: 0, build: big }])) };
    const got = readCampaignFile(campaignFileText(progress, [], NOON));
    expect(got).toMatchObject({ ok: true, dropped: 0 });
    expect(got.ok && Object.keys(got.value.progress.missions)).toHaveLength(60);
  });
});
