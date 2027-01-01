import { describe, expect, it } from 'vitest';
import { NAME_KEY as PAGE_NAME_KEY } from '../../app/controller';
import { CAMPAIGN_KEY, DESIGNS_KEY, DESIGNS_MAX, designOf } from '../../campaign';
import { settle } from '../../session/__tests__/helpers';
import { memoryStore } from '../../session/store';
import { UNREADABLE } from '../firebase';
import type { Copy, Ledger } from '../ledger';
import { ASKED_KEY, LEDGER_KEY, canonical, loadLedger, markOf, newLedger, note, timeAfter } from '../ledger';
import { MemoryCloud } from '../memoryCloud';
import { GONE_MAX, mergeSaves } from '../merge';
import { NAME_KEY } from '../sync';
import type { CloudDoc, DocKind } from '../types';
import { DOC_MAX } from '../types';
import { ANN, BEN, DAY, Device, build, buildNumber, rig, win } from './devices';

const MIN = 60_000;
type Raw = Record<string, unknown>;
const doc = (cloud: MemoryCloud, kind: DocKind, uid = 'ann'): Raw => JSON.parse(cloud.docs(uid)[kind]?.data ?? '{}') as Raw;
const put = (cloud: MemoryCloud, kind: DocKind, data: Raw, v = 1): void => { cloud.players.set('ann', { ...cloud.docs('ann'), [kind]: { v, data: JSON.stringify(data) } }); };
const ledger = (d: Device): Ledger => loadLedger(d.store) as Ledger;
/** A device that is signed in and has synced. */
async function device(cloud: MemoryCloud, person = ANN, now?: number): Promise<Device> { const d = new Device(cloud, null, now); await settle(); await d.signIn(person); return d; }


describe('what is synced', () => {
  it('results are the better of both, builds, designs and the name the newer ones', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.campaign.record('s1m01', win('xx..', { ticks: 700, spent: 500 }), build(1));
    a.campaign.saveDesign(rig(1), 'Tower');
    a.name = 'Ann';
    await a.rest();
    await b.look();
    b.clock.t += 10_000;
    b.campaign.record('s1m01', win('x..x', { ticks: 900, spent: 200 }), build(2));
    b.campaign.record('s1m01', win('....'), build(3));
    b.campaign.saveDesign(rig(2), 'tower');
    b.name = 'Annie';
    await b.rest();
    await a.look();
    expect(b.all).toBe(a.all);
    expect(a.campaign.mission('s1m01')).toEqual({ cogs: 0b1011, best: 700, least: 200, tries: 3, fails: 1, build: build(3) });
    expect(a.rigs).toEqual({ tower: 2 });
    expect([a.name, a.names, b.names]).toEqual(['Annie', ['Annie'], ['Ann']]);
    // A deletion counts as a change.
    a.clock.t += 20_000;
    a.campaign.removeDesign('Tower');
    await a.rest();
    await b.look();
    expect([a.rigs, b.rigs]).toEqual([{}, {}]);
    // An older change that comes later does not.
    b.campaign.saveDesign(rig(3), 'Ram');
    await b.rest();
    expect(doc(cloud, 'designs').designs).toMatchObject([{ at: expect.any(Number) as number, gone: 'tower' }, { at: expect.any(Number) as number, design: designOf(rig(3), 'Ram') }]);
  });
  it('nothing else: not the token, the solo match or a setting', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    for (const key of ['rrr.token', 'rrr.solo', 'rrr.sound']) d.store.set(key, 'secret');
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    expect(JSON.stringify(cloud.docs('ann'))).not.toContain('secret');
    await d.sync.signOut();
    expect([d.store.get('rrr.token'), d.store.get('rrr.solo'), d.store.get('rrr.sound')]).toEqual(['secret', 'secret', 'secret']);
    expect(NAME_KEY).toBe(PAGE_NAME_KEY);
  });
  it('what this version does not know stays in the documents as it was', async () => {
    const cloud = new MemoryCloud(), strange = { name: 'Dream', beams: [], parts: [{ at: 33000, kind: 'catapult', facing: 0 }] };
    put(cloud, 'progress', { era: 2, missions: { s1m01: { cogs: 0b10001, best: 5, tries: 1, stars: 7 }, s9m01: { cogs: 1, tries: 1, fails: 0 } } });
    put(cloud, 'builds', { era: 2, builds: { s1m01: { at: 5, build: [{ t: 'magic' }], by: 'x' }, s9m01: { at: 5, build: build(9) } } });
    put(cloud, 'designs', { era: 2, designs: [{ at: 5, design: strange, by: 'x' }, { what: 1 }, 7] });
    put(cloud, 'profile', { era: 2, name: 'Ann', at: 5 });
    const d = await device(cloud);
    d.campaign.record('s1m01', win('xx..', { ticks: 900 }), null);
    d.campaign.saveDraft('s1m02', build(1));
    d.campaign.saveDesign(rig(1), 'Tower');
    d.name = 'Bo';
    await d.rest();
    expect(doc(cloud, 'progress')).toEqual({ era: 2, missions: { s1m01: { cogs: 0b10011, best: 5, least: 300, tries: 2, fails: 0, stars: 7 }, s9m01: { cogs: 1, tries: 1, fails: 0 } } });
    expect(doc(cloud, 'builds')).toMatchObject({ era: 2, builds: { s1m01: { at: 5, build: [{ t: 'magic' }], by: 'x' }, s9m01: { at: 5 }, s1m02: { build: build(1) } } });
    expect((doc(cloud, 'designs').designs as unknown[]).slice(0, 3)).toEqual([{ at: 5, design: strange, by: 'x' }, { what: 1 }, 7]);
    expect(doc(cloud, 'profile')).toMatchObject({ era: 2, name: 'Bo' });
    expect(d.rigs).toEqual({ Tower: 1 });
    expect(d.sync.state).toMatchObject({ status: 'synced', dirty: false });
    // A rig of the same name saved here does not take the place of the strange one.
    d.campaign.saveDesign(rig(2), 'dream');
    await d.rest();
    expect(d.rigs).toEqual({ Tower: 1, 'dream 2': 2 });
    expect((doc(cloud, 'designs').designs as Raw[])[0]).toEqual({ at: 5, design: strange, by: 'x' });
  });
  for (const [name, bad] of [['of a newer version', { v: 2, data: '{"other":1}' }], ['that is malformed', { ...UNREADABLE }]] as [string, CloudDoc][]) {
    it(`a document ${name} is neither read nor written, and the others sync`, async () => {
      const cloud = new MemoryCloud(), d = await device(cloud);
      d.campaign.saveDesign(rig(1), 'Tower');
      await d.rest();
      cloud.players.set('ann', { ...cloud.docs('ann'), designs: bad });
      d.campaign.saveDesign(rig(2), 'Ram');
      d.campaign.record('s1m01', win('x...'), build(1));
      d.name = 'Ann';
      await d.rest();
      expect(d.sync.state).toMatchObject({ status: 'synced', dirty: true });
      expect(d.rigs).toEqual({ Ram: 2, Tower: 1 });
      expect(cloud.docs('ann').designs).toEqual(bad);
      expect([doc(cloud, 'profile').name, Object.keys(doc(cloud, 'builds').builds as Raw), Object.keys(doc(cloud, 'progress').missions as Raw)]).toEqual(['Ann', ['s1m01'], ['s1m01']]);
      // It does not try again and again for that, but says so when something would be lost.
      const { asked } = d.service.saves;
      d.sync.hidden();
      await d.rest(10_000);
      expect(d.service.saves.asked).toBe(asked);
      expect(await d.sync.signOut()).toEqual({ ok: false, code: 'UNSYNCED', why: null });
      // The same at the first sign-in.
      const e = new Device(cloud);
      e.campaign.saveDesign(rig(5), 'Tower');
      await e.signIn(ANN);
      expect([e.rigs, e.name, e.buildOf('s1m01')]).toEqual([{ Tower: 5 }, 'Ann', 1]);
      expect(cloud.docs('ann').designs).toEqual(bad);
    });
  }
  it('writes only what is different, and nothing for a device without saves', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud);
    expect([cloud.writes, cloud.players.size, a.sync.state.status, a.sync.state.dirty]).toEqual([0, 0, 'synced', false]);
    a.campaign.saveDesign(rig(1), 'A');
    await a.rest();
    expect(Object.keys(cloud.docs('ann'))).toEqual(['designs']);
    await a.look();
    await a.restart();
    await device(cloud);
    expect(cloud.writes).toBe(1);
  });
  it('the oldest builds are left out when there is no room, and do not count as deleted', () => {
    const big = (n: number): ReturnType<typeof build> => Array.from({ length: 500 }, () => build(n)[0]!);
    const ids = Array.from({ length: 60 }, (_, i) => `s${1 + Math.floor(i / 20)}m${10 + (i % 20)}`);
    const copy: Copy = { progress: { missions: Object.fromEntries(ids.map(id => [id, { cogs: 0, tries: 0, fails: 0, build: big(1) }])) }, designs: [], known: true, unread: { builds: [], designs: [] }, loose: { builds: [], designs: false }, name: null, looseName: false, settings: {}, stats: null, had: new Set() };
    const noted = note(copy, newLedger('ann'), 1000), { versions } = noted;
    ids.forEach((id, i) => versions.builds.set(id, { ...versions.builds.get(id)!, at: 1000 + i }));
    const m = mergeSaves(copy, versions, {}, ids), there = Object.keys((JSON.parse(m.write.builds!.data) as { builds: Raw }).builds);
    expect(m.write.builds!.data.length).toBeLessThanOrEqual(DOC_MAX);
    expect(there.length).toBeGreaterThan(20);
    expect(there.length).toBeLessThan(60);
    expect(there.sort()).toEqual(ids.slice(-there.length).sort());
    expect(Object.values(m.progress.missions).every(x => x.build?.length === 500)).toBe(true);
    // Once more with what is there now: nothing to write, nothing lost.
    const again = mergeSaves(copy, m.versions, m.write, ids);
    expect(again.write).toEqual({});
    expect(again.progress).toEqual(copy.progress);
  });
  it('rigs that find no room in the document stay on the device and are not lost at signing out', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    put(cloud, 'designs', { ...doc(cloud, 'designs'), pad: 'x'.repeat(DOC_MAX - 300) });
    d.campaign.saveDesign(rig(2), 'B');
    d.campaign.saveDesign(rig(3), 'C');
    await d.rest();
    expect([d.rigs, d.sync.state.dirty]).toEqual([{ A: 1, B: 2, C: 3 }, true]);
    expect((doc(cloud, 'designs').designs as unknown[]).length).toBeLessThan(3);
    expect(await d.sync.signOut()).toMatchObject({ code: 'UNSYNCED' });
    expect(d.rigs).toEqual({ A: 1, B: 2, C: 3 });
  });
});

describe('how a change is noticed', () => {
  it('also when it was made offline, by an older version, or while the page was closed', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.campaign.saveDesign(rig(1), 'A');
    a.campaign.saveDesign(rig(2), 'B');
    await a.rest();
    await b.look();
    a.sync.stop();
    a.campaign.saveDesign(rig(3), 'A');
    a.campaign.removeDesign('B');
    a.campaign.saveDraft('s1m01', build(4));
    await a.restart();
    await b.look();
    expect([b.rigs, b.buildOf('s1m01')]).toEqual([{ A: 3 }, 4]);
  });
  it('gets its time when it is made, not when the network is back', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.campaign.saveDesign(rig(9), 'Tower');
    await a.rest();
    await b.look();
    a.service.saves.online = false;
    a.campaign.saveDesign(rig(1), 'Tower');
    await a.rest();
    b.clock.t += DAY;
    b.campaign.saveDesign(rig(2), 'Tower');
    await b.rest();
    a.clock.t += 2 * DAY;
    a.service.saves.online = true;
    await a.look();
    expect([a.rigs, b.rigs]).toEqual([{ Tower: 2 }, { Tower: 2 }]);
  });
  it('who changes something after having seen it wins, with any clock', async () => {
    // One clock is years ahead, the other years behind; and that also when a lot of time goes by between the changes.
    const cloud = new MemoryCloud(), a = await device(cloud, ANN, 4_000_000_000_000), b = await device(cloud, ANN, 1_000_000_000_000);
    for (let n = 1; n < 9; n++) {
      const [x, y] = n % 2 ? [a, b] : [b, a];
      x.campaign.saveDesign(rig(n), 'Tower');
      x.campaign.saveDraft('s1m01', build(n));
      x.name = `N${n}`;
      await x.rest();
      y.clock.t += 5 * DAY;
      await y.look();
      expect([y.rigs, y.buildOf('s1m01'), y.name]).toEqual([{ Tower: n }, n, `N${n}`]);
    }
    b.campaign.removeDesign('Tower');
    await b.rest();
    await a.look();
    expect(a.rigs).toEqual({});
    b.campaign.saveDesign(rig(20), 'Tower');
    await b.rest();
    await a.look();
    expect(a.rigs).toEqual({ Tower: 20 });
  });
  it('at the same time the same one wins on both, whoever comes first', async () => {
    const results = [];
    for (const first of [0, 1]) {
      const cloud = new MemoryCloud(), both = [await device(cloud), await device(cloud)];
      both[0]!.campaign.saveDesign(rig(9), 'Tower');
      await both[0]!.rest();
      await both[1]!.look();
      both.forEach((d, i) => { d.clock.t = 1_800_000_000_000; d.campaign.saveDesign(rig(i + 1), 'Tower'); d.campaign.saveDraft('s1m01', build(i + 1)); d.sync.storageChanged(); });
      for (const i of [first, 1 - first, first]) { both[i]!.sync.networkBack(); await settle(); }
      expect(both[0]!.all).toBe(both[1]!.all);
      results.push(both[0]!.all);
    }
    expect(results[0]).toBe(results[1]);
  });
  it('the newest deletions stay in the account, and no more than that', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    put(cloud, 'designs', { designs: Array.from({ length: GONE_MAX }, (_, i) => ({ at: 1000 + i, gone: `Old ${i}` })) });
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    d.campaign.removeDesign('A');
    await d.rest();
    const gone = (doc(cloud, 'designs').designs as { gone: string }[]).map(x => x.gone);
    expect([gone.length, gone.includes('Old 0'), gone.includes('Old 1'), gone.includes('A')]).toEqual([GONE_MAX, false, true, true]);
    expect(d.sync.state.dirty).toBe(false);
  });
  it('marks and times', () => {
    expect(canonical({ b: 1, a: [undefined, { d: 2, c: undefined }] })).toBe('{"a":[null,{"d":2}],"b":1}');
    expect(markOf({ a: 1, b: 2 })).toBe(markOf({ b: 2, a: 1 }));
    expect(new Set(Array.from({ length: 20_000 }, (_, i) => markOf({ i }))).size).toBe(20_000);
    expect([timeAfter(50, 10), timeAfter(5, 10), timeAfter(NaN, 7), timeAfter(5, 8.64e15)]).toEqual([50, 11, 8, 8.64e15]);
  });
});

describe('a store that does not take or give everything', () => {
  it('an empty, broken or newer list of designs deletes nothing in the account', async () => {
    for (const text of [null, '', '{', '{"v":1', 'null', '{"v":2,"designs":[]}']) {
      const cloud = new MemoryCloud(), d = await device(cloud);
      d.campaign.saveDesign(rig(1), 'A');
      d.campaign.saveDesign(rig(2), 'B');
      d.campaign.saveDraft('s1m01', build(3));
      await d.rest();
      if (text === null) d.store.inner.remove(DESIGNS_KEY); else d.store.inner.set(DESIGNS_KEY, text);
      d.store.inner.set(CAMPAIGN_KEY, '{"v":1,"missions":');
      d.service.saves.online = false;
      await d.restart();
      // Even if the player saves one before the account answers, which makes the list readable again.
      d.campaign.saveDesign(rig(3), 'C');
      await d.rest();
      d.service.saves.online = true;
      await d.look();
      expect([text, d.rigs, d.buildOf('s1m01')]).toEqual([text, { A: 1, B: 2, C: 3 }, 3]);
      expect((doc(cloud, 'designs').designs as Raw[]).some(x => 'gone' in x)).toBe(false);
      if (text?.includes('"v":2')) expect(d.store.get(DESIGNS_KEY)).toBe(text);
      // What the player really deletes, though, is gone.
      if (!text?.includes('"v":2')) {
        d.campaign.removeDesign('A');
        await d.rest();
        expect((doc(cloud, 'designs').designs as Raw[]).filter(x => 'gone' in x)).toHaveLength(1);
      }
    }
  });
  it('what does not fit reaches the account all the same, and is not taken for deleted later', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud), other = await device(cloud);
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    d.store.full = (k): boolean => k === DESIGNS_KEY || k === CAMPAIGN_KEY;
    d.campaign.saveDesign(rig(2), 'B');
    d.campaign.saveDraft('s1m01', build(5));
    other.campaign.saveDesign(rig(3), 'C');
    await other.rest();
    await d.rest();
    expect(d.campaign.unkept).not.toBeNull();
    expect([d.rigs, d.sync.state.status]).toEqual([{ A: 1, B: 2, C: 3 }, 'synced']);
    await d.restart();
    expect(d.rigs).toEqual({ A: 1, B: 2, C: 3 });
    await other.look();
    expect([other.rigs, other.buildOf('s1m01')]).toEqual([{ A: 1, B: 2, C: 3 }, 5]);
    d.store.full = (): boolean => false;
    d.campaign.removeDesign('B');
    await d.rest();
    await other.look();
    expect([other.rigs, d.rigs]).toEqual([{ A: 1, C: 3 }, { A: 1, C: 3 }]);
  });
  it('changes nothing on a device that cannot keep the ledger', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud), other = await device(cloud);
    other.campaign.saveDesign(rig(3), 'C');
    await other.rest();
    d.store.full = (k): boolean => k === LEDGER_KEY;
    await d.look();
    expect([d.rigs, d.sync.state.status, d.sync.state.error?.code]).toEqual([{}, 'waiting', 'FAILED']);
    d.store.full = (): boolean => false;
    await d.rest(MIN);
    expect([d.rigs, d.sync.state.status]).toEqual([{ C: 3 }, 'synced']);
  });
  it('a page that is closed after any of its writes loses nothing and invents no change', async () => {
    for (const first of [true, false]) for (let left = 0; left < 7; left++) {
      const cloud = new MemoryCloud(), other = await device(cloud), d = first ? new Device(cloud) : await device(cloud);
      if (first) { d.campaign.saveDesign(rig(8), 'A'); d.campaign.saveDraft('s1m02', build(8)); }
      other.campaign.saveDesign(rig(1), 'A');
      other.campaign.saveDraft('s1m01', build(1));
      other.name = 'Ann';
      await other.rest();
      const open = d.service.saves.hold();
      if (first) { d.person = ANN; d.service.signIn.people.google = ANN; void d.sync.signIn('google'); } else void d.look();
      await settle();
      d.store.left = left;
      open();
      await settle();
      d.sync.stop();
      // Before it is opened again the other device goes on. Its new versions win.
      other.clock.t += 5000;
      other.campaign.saveDesign(rig(2), 'A');
      other.campaign.saveDraft('s1m01', build(2));
      other.name = 'Anna';
      await other.rest();
      d.clock.t += DAY;
      await d.restart();
      const rigs = first ? { A: 2, 'A 2': 8 } : { A: 2 };
      expect([first, left, d.rigs, d.buildOf('s1m01'), d.name]).toEqual([first, left, rigs, 2, 'Anna']);
    }
  });
});

describe('the first time on a device', () => {
  it('nothing of the device is lost', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = new Device(cloud);
    a.campaign.saveDesign(rig(1), 'Tower');
    a.campaign.saveDesign(rig(2), 'Same');
    a.campaign.saveDesign(rig(3), 'Gone');
    a.campaign.saveDraft('s1m01', build(1));
    a.campaign.record('s1m02', win('xx..', { ticks: 500 }), null);
    a.name = 'Ann';
    await a.rest();
    a.campaign.removeDesign('Gone');
    await a.rest();
    b.clock.t -= DAY;
    b.campaign.saveDesign(rig(11), 'tower');
    b.campaign.saveDesign(rig(2), 'Same');
    b.campaign.saveDesign(rig(13), 'Gone');
    b.campaign.saveDraft('s1m01', build(11));
    b.campaign.saveDraft('s1m03', build(13));
    b.campaign.record('s1m02', win('x.x.', { ticks: 400 }), null);
    b.name = 'Bea';
    await b.signIn(ANN);
    expect(b.rigs).toEqual({ Tower: 1, 'tower 2': 11, Same: 2, Gone: 13 });
    expect([b.buildOf('s1m01'), b.buildOf('s1m03'), b.name, b.names]).toEqual([1, 13, 'Ann', ['Ann']]);
    expect(b.campaign.mission('s1m02')).toMatchObject({ cogs: 7, best: 400 });
    await a.look();
    expect(a.all).toBe(b.all);
    expect(b.sync.state).toMatchObject({ status: 'synced', dirty: false, syncedAt: b.clock.t });
  });
  it('what the player does meanwhile stays as well', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = new Device(cloud);
    a.campaign.saveDesign(rig(1), 'Tower');
    await a.rest();
    b.campaign.saveDesign(rig(11), 'Tower');
    b.campaign.saveDesign(rig(12), 'Ram');
    b.campaign.saveDesign(rig(13), 'Crab');
    b.campaign.saveDraft('s1m01', build(11));
    b.name = 'Bea';
    const open = b.service.saves.hold();
    void b.signIn(ANN);
    await settle();
    expect(b.sync.state.status).toBe('syncing');
    b.campaign.saveDesign(rig(21), 'Tower');
    b.campaign.removeDesign('Ram');
    b.campaign.saveDesign(rig(14), 'New');
    b.campaign.saveDraft('s1m01', build(21));
    b.campaign.record('s1m01', win('x...'), null);
    b.name = 'Beate';
    open();
    await settle();
    await b.rest();
    const all = { Tower: 1, 'Tower 2': 21, Crab: 13, New: 14 };
    expect([b.rigs, b.buildOf('s1m01'), b.name, b.campaign.cogs.have]).toEqual([all, 21, 'Beate', 1]);
    await a.look();
    expect([a.rigs, a.buildOf('s1m01'), a.name, a.campaign.cogs.have]).toEqual([all, 21, 'Beate', 1]);
  });
  it('an answer that was lost gives no second copy and no number', async () => {
    for (const again of ['same page', 'opened again']) for (const taken of [false, true]) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = new Device(cloud), own = taken ? 'Tower 2' : 'Tower';
      if (taken) { a.campaign.saveDesign(rig(1), 'Tower'); await a.rest(); }
      b.campaign.saveDesign(rig(11), 'Tower');
      b.campaign.saveDesign(rig(12), 'Ram');
      b.campaign.saveDesign(rig(13), 'Crab');
      b.campaign.saveDraft('s1m01', build(11));
      b.name = 'Bea';
      b.service.saves.loseAnswer = true;
      await b.signIn(ANN);
      expect([b.sync.state.status, b.sync.state.error?.code, b.store.get(LEDGER_KEY)]).toEqual(['waiting', 'OFFLINE', null]);
      expect((doc(cloud, 'designs').designs as unknown[]).length).toBe(taken ? 4 : 3);
      // Not only that nothing doubles: what was changed since then is a change.
      b.campaign.saveDesign(rig(21), 'Tower');
      b.campaign.removeDesign('Crab');
      b.campaign.saveDraft('s1m01', build(21));
      b.name = 'Beate';
      b.service.saves.loseAnswer = false;
      if (again === 'same page') await b.rest(MIN); else await b.restart();
      const all = { ...(taken ? { Tower: 1 } : {}), [own]: 21, Ram: 12 };
      expect([again, taken, b.rigs, b.buildOf('s1m01'), b.name]).toEqual([again, taken, all, 21, 'Beate']);
      expect([b.sync.state.status, b.store.get(ASKED_KEY)]).toEqual(['synced', null]);
      await a.look();
      expect(a.all).toBe(b.all);
    }
  });
  it('later an answer that was lost changes nothing either', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.service.saves.loseAnswer = true;
    d.campaign.saveDesign(rig(1), 'Tower');
    await d.rest();
    d.service.saves.loseAnswer = false;
    const { writes } = cloud;
    await d.rest(MIN);
    expect([d.rigs, d.sync.state.status, d.sync.state.dirty, cloud.writes]).toEqual([{ Tower: 1 }, 'synced', false, writes]);
  });
});

describe('two rigs of one name that never knew of each other', () => {
  it('both stay, and the one that comes later gets a number', async () => {
    // Whatever the clocks say: this is not about which one is newer.
    for (const off of [-400 * DAY, 0, 400 * DAY]) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud, ANN, 1_700_000_000_000 + off);
      a.campaign.saveDesign(rig(1), 'Tower');
      b.campaign.saveDesign(rig(2), 'tower');
      b.campaign.saveDesign(rig(3), 'Ram');
      await a.rest();
      await b.rest();
      expect(b.rigs).toEqual({ Ram: 3, Tower: 1, 'tower 2': 2 });
      await a.look();
      expect([a.all, b.sync.state.dirty]).toEqual([b.all, false]);
      // From now on the account's rig is known here: saved again under the old name, it is a change of that one, and the newer one stays.
      b.campaign.saveDesign(rig(4), 'Tower');
      await b.rest();
      await a.look();
      expect([a.rigs, b.rigs]).toEqual([{ Ram: 3, Tower: 4, 'tower 2': 2 }, { Ram: 3, Tower: 4, 'tower 2': 2 }]);
    }
  });
  it('the same rig stays one', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.campaign.saveDesign(rig(1), 'Tower');
    b.campaign.saveDesign(rig(1), 'tower');
    await a.rest();
    await b.rest();
    await a.look();
    expect([a.rigs, b.rigs]).toEqual([{ tower: 1 }, { tower: 1 }]);
  });
  it('also after a deletion that both know, but a deletion alone is replaced', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud, ANN, 1_600_000_000_000);
    a.campaign.saveDesign(rig(1), 'Tower');
    await a.rest();
    await b.look();
    a.campaign.removeDesign('Tower');
    await a.rest();
    // The deletion is not known here yet, and its time is far ahead of this clock.
    const c = await device(cloud, ANN, 1_600_000_000_000);
    c.campaign.saveDesign(rig(5), 'Tower');
    await c.rest();
    expect(c.rigs).toEqual({ Tower: 5 });
    c.campaign.removeDesign('Tower');
    await c.rest();
    await a.look();
    await b.look();
    expect([a.rigs, b.rigs]).toEqual([{}, {}]);
    a.campaign.saveDesign(rig(2), 'Tower');
    b.campaign.saveDesign(rig(3), 'Tower');
    await a.rest();
    await b.rest();
    await a.look();
    expect([a.rigs, b.rigs]).toEqual([{ Tower: 2, 'Tower 2': 3 }, { Tower: 2, 'Tower 2': 3 }]);
  });
  it('deleted and made anew at one go: the deleted one goes, and a stranger stays', async () => {
    for (const stranger of [false, true]) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
      a.campaign.saveDesign(rig(1), 'Tower');
      await a.rest();
      await b.look();
      b.service.saves.online = false;
      b.campaign.removeDesign('Tower');
      await b.rest();
      b.campaign.saveDesign(rig(2), 'Tower');
      await b.rest();
      if (stranger) {
        a.clock.t += MIN;
        a.campaign.removeDesign('Tower');
        await a.rest();
        a.campaign.saveDesign(rig(3), 'Tower');
        await a.rest();
      }
      b.service.saves.online = true;
      await b.rest(MIN);
      await a.look();
      expect([stranger, a.rigs]).toEqual([stranger, stranger ? { Tower: 3, 'Tower 2': 2 } : { Tower: 2 }]);
      expect(b.rigs).toEqual(a.rigs);
    }
  });
  it('one that waits for room is not replaced by one saved under its name', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    for (let i = 0; i < DESIGNS_MAX - 1; i++) b.campaign.saveDesign(rig(100 + i), `B${i}`);
    b.service.saves.online = false;
    a.campaign.saveDesign(rig(1), 'One');
    a.clock.t += 10;
    a.campaign.saveDesign(rig(2), 'Two');
    await a.rest();
    b.service.saves.online = true;
    await b.rest();
    expect(b.sync.state.waitingRigs).toBe(1);
    const waits = b.rigs.One === undefined ? 'One' : 'Two';
    b.campaign.removeDesign('B0');
    b.campaign.saveDesign(rig(50), waits);
    b.clock.t += DAY;
    await b.rest();
    const all = (doc(cloud, 'designs').designs as { design?: { name: string } }[]).flatMap(x => x.design?.name ?? []);
    expect([all.includes(waits), b.rigs[`${waits} 2`], b.sync.state.waitingRigs]).toEqual([true, 50, 1]);
  });
  it('an answer that was lost gives no second copy, whatever the player did since then', async () => {
    for (const again of ['same page', 'opened again']) for (const taken of [false, true]) for (const then of ['nothing', 'changed', 'deleted']) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud), own = taken ? 'Tower 2' : 'Tower';
      if (taken) { a.campaign.saveDesign(rig(1), 'Tower'); await a.rest(); }
      b.service.saves.loseAnswer = true;
      b.campaign.saveDesign(rig(11), 'Tower');
      await b.rest();
      expect(b.sync.state.error?.code).toBe('OFFLINE');
      if (then === 'changed') b.campaign.saveDesign(rig(12), 'Tower');
      if (then === 'deleted') b.campaign.removeDesign('Tower');
      b.service.saves.loseAnswer = false;
      if (again === 'same page') await b.rest(MIN); else await b.restart();
      const all = { ...(taken ? { Tower: 1 } : {}), ...(then === 'deleted' ? {} : { [own]: then === 'changed' ? 12 : 11 }) };
      expect([again, taken, then, b.rigs, b.sync.state.dirty]).toEqual([again, taken, then, all, false]);
      await a.look();
      expect(a.rigs).toEqual(all);
      expect(b.store.get(ASKED_KEY)).toBeNull();
    }
  });
  it('what is done to it during the request that gives it a number is done to that one', async () => {
    for (const then of ['changed', 'deleted']) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
      a.campaign.saveDesign(rig(1), 'Tower');
      await a.rest();
      b.campaign.saveDesign(rig(11), 'Tower');
      const open = b.service.saves.hold();
      await b.rest();
      if (then === 'changed') b.campaign.saveDesign(rig(12), 'Tower'); else b.campaign.removeDesign('Tower');
      open();
      await settle();
      await b.rest();
      await a.look();
      const all = { Tower: 1, ...(then === 'changed' ? { 'Tower 2': 12 } : {}) };
      expect([then, b.rigs, a.rigs]).toEqual([then, all, all]);
    }
  });
  it('a page that is closed after any of its writes keeps both', async () => {
    for (let left = 0; left < 7; left++) for (const then of ['nothing', 'changed']) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
      a.campaign.saveDesign(rig(1), 'Tower');
      await a.rest();
      b.campaign.saveDesign(rig(11), 'Tower');
      const open = b.service.saves.hold();
      await b.rest();
      b.store.left = left;
      open();
      await settle();
      b.sync.stop();
      b.store.left = Infinity;
      b.service.saves.online = false;
      await b.restart();
      const number = b.rigs['Tower 2'] === 11;
      if (then === 'changed') b.campaign.saveDesign(rig(12), number ? 'Tower 2' : 'Tower');
      await b.rest();
      b.service.saves.online = true;
      await b.look();
      await a.look();
      const all = { Tower: 1, 'Tower 2': then === 'changed' ? 12 : 11 };
      expect([left, then, b.rigs, a.rigs]).toEqual([left, then, all, all]);
    }
  });
});

describe('two rigs of one name, the less obvious ways', () => {
  it('one made anew elsewhere is neither changed nor deleted by what is done to the old one here', async () => {
    for (const then of ['changed', 'deleted']) for (const first of ['a', 'b']) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
      a.campaign.saveDesign(rig(1), 'Tower');
      await a.rest();
      await b.look();
      for (const d of [a, b]) d.service.saves.online = false;
      a.campaign.removeDesign('Tower');
      await a.rest();
      a.campaign.saveDesign(rig(2), 'Tower');
      await a.rest();
      b.clock.t = a.clock.t + DAY;
      if (then === 'changed') b.campaign.saveDesign(rig(3), 'Tower'); else b.campaign.removeDesign('Tower');
      await b.rest();
      for (const d of [a, b]) d.service.saves.online = true;
      for (const d of first === 'a' ? [a, b, a] : [b, a, b]) await d.look();
      expect([then, first, Object.values(a.rigs).sort()]).toEqual([then, first, then === 'changed' ? [2, 3] : [2]]);
      expect(b.rigs).toEqual(a.rigs);
    }
  });
  it('one that was about to come when the page was closed was never seen', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.campaign.saveDesign(rig(1), 'Tower');
    await a.rest();
    // Only the first write is done: the ledger says that the rig may be there soon.
    const open = b.service.saves.hold();
    void b.look();
    await settle();
    b.store.left = 1;
    open();
    await settle();
    b.service.saves.online = false;
    await b.restart();
    expect([b.rigs, ledger(b).entries.designs.get('tower')?.next?.mark]).toEqual([{}, expect.any(String)]);
    b.campaign.saveDesign(rig(2), 'Tower');
    await b.rest();
    b.service.saves.online = true;
    await b.look();
    await a.look();
    expect([a.rigs, b.rigs]).toEqual([{ Tower: 1, 'Tower 2': 2 }, { Tower: 1, 'Tower 2': 2 }]);
  });
});

describe('more rigs than places', () => {
  it('they wait in the account and come when there is room', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = new Device(cloud);
    for (let i = 0; i < DESIGNS_MAX; i++) { a.campaign.saveDesign(rig(i), `A${i}`); b.campaign.saveDesign(rig(100 + i), `B${i}`); }
    await a.rest();
    await b.signIn(ANN);
    expect([b.sync.state.waitingRigs, b.campaign.designs.length, b.campaign.designs.every(d => d.name.startsWith('B'))]).toEqual([DESIGNS_MAX, DESIGNS_MAX, true]);
    await a.look();
    expect([a.sync.state.waitingRigs, a.campaign.designs.every(d => d.name.startsWith('A'))]).toEqual([DESIGNS_MAX, true]);
    b.campaign.removeDesign('B3');
    await b.rest();
    expect([b.sync.state.waitingRigs, b.campaign.designs.length]).toEqual([DESIGNS_MAX - 1, DESIGNS_MAX]);
    expect(b.campaign.designs.filter(d => d.name.startsWith('A'))).toHaveLength(1);
    await a.look();
    const all = doc(cloud, 'designs').designs as Raw[];
    expect([all.filter(x => 'design' in x).length, all.filter(x => 'gone' in x)]).toMatchObject([2 * DESIGNS_MAX - 1, [{ at: expect.any(Number) as number, gone: 'B3' }]]);
    // The number is known when the page is opened again without a network, too.
    b.online = false;
    await b.restart();
    expect(b.sync.state.waitingRigs).toBe(DESIGNS_MAX - 1);
  });
});

describe('somebody else', () => {
  const foreign = async (): Promise<{ cloud: MemoryCloud; d: Device }> => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.campaign.saveDesign(rig(1), 'Anns');
    d.name = 'Ann';
    await d.rest();
    const other = await device(cloud, BEN);
    other.campaign.saveDesign(rig(2), 'Bens');
    other.campaign.record('s1m01', win('x...'), build(2));
    await other.rest();
    d.service.signIn.become(null);
    d.campaign.saveDesign(rig(3), 'New');
    await d.rest();
    expect(d.sync.state).toMatchObject({ status: 'expired', dirty: true });
    await d.signIn(BEN);
    return { cloud, d };
  };
  it('nothing is merged until the player says so', async () => {
    const { cloud, d } = await foreign();
    expect(d.sync.state).toMatchObject({ status: 'foreign', dirty: true, person: BEN });
    d.sync.hidden();
    d.sync.networkBack();
    await d.look();
    await d.rest(MIN);
    expect(d.rigs).toEqual({ Anns: 1, New: 3 });
    expect(JSON.stringify(cloud.docs('ben'))).not.toContain('Anns');
    // Not wanted: the copy stays, and Ann goes on with it.
    expect(await d.sync.leaveForeign()).toEqual({ ok: true });
    expect([d.sync.state.status, d.rigs]).toEqual(['expired', { Anns: 1, New: 3 }]);
    await d.signIn(ANN);
    expect(d.sync.state).toMatchObject({ status: 'synced', dirty: false });
    expect(JSON.stringify(cloud.docs('ann'))).toContain('New');
  });
  it('wanted: the copy is replaced, but not before the other one is here', async () => {
    const { cloud, d } = await foreign(), before = JSON.stringify(cloud.docs('ann'));
    d.service.saves.online = false;
    expect(await d.sync.replaceForeign()).toEqual({ ok: false, code: 'OFFLINE' });
    expect([d.sync.state.status, d.rigs]).toEqual(['foreign', { Anns: 1, New: 3 }]);
    d.service.saves.online = true;
    expect(await d.sync.replaceForeign()).toEqual({ ok: true });
    expect(d.sync.state).toMatchObject({ status: 'synced', dirty: false });
    expect([d.rigs, d.name, d.buildOf('s1m01'), d.campaign.cogs.have, ledger(d).uid]).toEqual([{ Bens: 2 }, '', 2, 1, 'ben']);
    expect(JSON.stringify(cloud.docs('ann'))).toBe(before);
    expect(JSON.stringify(cloud.docs('ben'))).not.toContain('Ann');
  });
});

describe('signing out', () => {
  it('syncs a last time and takes the copy off the device', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.campaign.saveDesign(rig(1), 'A');
    d.campaign.record('s1m01', win('x...'), build(1));
    d.name = 'Ann';
    expect(await d.sync.signOut()).toEqual({ ok: true });
    expect([d.rigs, d.name, d.campaign.cogs.have, d.sync.state.status, d.names.at(-1)]).toEqual([{}, '', 0, 'out', '']);
    expect([CAMPAIGN_KEY, DESIGNS_KEY, NAME_KEY, LEDGER_KEY, ASKED_KEY].map(k => d.store.get(k))).toEqual([null, null, null, null, null]);
    // The page does not bring it back either.
    d.campaign.record('s1m02', win('x...'), null);
    expect(Object.keys((JSON.parse(d.store.get(CAMPAIGN_KEY)!) as { missions: Raw }).missions)).toEqual(['s1m02']);
    await d.signIn(ANN);
    expect([d.rigs, d.name, d.campaign.cogs.have]).toEqual([{ A: 1 }, 'Ann', 2]);
  });
  it('refuses when something would be lost, unless the player wants that', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.service.saves.online = false;
    d.campaign.saveDesign(rig(1), 'A');
    expect(await d.sync.signOut()).toEqual({ ok: false, code: 'UNSYNCED', why: 'OFFLINE' });
    expect([d.rigs, d.service.signIn.calls.includes('signOut'), d.sync.state.status]).toEqual([{ A: 1 }, false, 'waiting']);
    expect(await d.sync.signOut({ lose: true })).toEqual({ ok: true });
    expect([d.rigs, d.sync.state.status]).toEqual([{}, 'out']);
  });
  it('does not wait for a request that hangs, if nothing has to be kept', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.campaign.saveDesign(rig(1), 'A');
    const open = d.service.saves.hold();
    await d.rest();
    expect(await d.sync.signOut({ lose: true })).toEqual({ ok: true });
    open();
    await settle();
    expect([d.rigs, d.store.get(LEDGER_KEY), d.sync.state.status]).toEqual([{}, null, 'out']);
  });
  it('asks without a network, also when all is synced: the account may have been deleted elsewhere', async () => {
    const d = await device(new MemoryCloud());
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    d.online = d.service.saves.online = false;
    expect(await d.sync.signOut()).toEqual({ ok: false, code: 'UNCHECKED' });
    expect([d.rigs, d.sync.state.person]).toEqual([{ A: 1 }, ANN]);
    expect(await d.sync.signOut({ lose: true })).toEqual({ ok: true });
    expect(d.rigs).toEqual({});
  });
  it('keeps the copy if it was changed in the last moment', async () => {
    const d = await device(new MemoryCloud()), { signIn } = d.service, out = signIn.signOut.bind(signIn);
    signIn.signOut = async (): Promise<void> => { await out(); d.campaign.saveDesign(rig(1), 'Late'); };
    expect(await d.sync.signOut()).toEqual({ ok: false, code: 'UNSYNCED', why: null });
    expect([d.rigs, d.sync.state]).toMatchObject([{ Late: 1 }, { status: 'expired', dirty: true }]);
    expect(await d.sync.signOut({ lose: true })).toEqual({ ok: true });
    expect([d.rigs, d.sync.state.status]).toEqual([{}, 'out']);
  });
  it('before the first sync has ended the copy is nobody\'s, and stays', async () => {
    const d = new Device(new MemoryCloud());
    d.campaign.saveDesign(rig(1), 'A');
    d.service.saves.online = false;
    await d.signIn(ANN);
    expect(await d.sync.signOut()).toEqual({ ok: true });
    expect([d.rigs, d.sync.state.status]).toEqual([{ A: 1 }, 'out']);
  });
  it('only that empties the device: when the sign-in has run out all stays, and goes on', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.campaign.saveDesign(rig(1), 'A');
    d.name = 'Ann';
    await d.rest();
    d.service.signIn.become(null);
    await settle();
    expect(d.sync.state).toMatchObject({ status: 'expired', person: null, dirty: false });
    d.person = null;
    await d.restart();
    expect(d.sync.state.status).toBe('expired');
    d.campaign.saveDesign(rig(2), 'B');
    await d.rest();
    expect([d.rigs, d.name, d.sync.state.dirty]).toEqual([{ A: 1, B: 2 }, 'Ann', true]);
    await d.signIn(ANN);
    expect(d.sync.state).toMatchObject({ status: 'synced', dirty: false });
    // Also if the service still knows the person, but refuses.
    d.service.saves.fail = 'EXPIRED';
    d.campaign.saveDesign(rig(3), 'C');
    await d.rest();
    expect(d.sync.state).toMatchObject({ status: 'expired', person: ANN, dirty: true });
    d.service.saves.fail = null;
    await d.signIn(ANN);
    expect(d.sync.state).toMatchObject({ status: 'synced', dirty: false });
    expect(d.rigs).toEqual({ A: 1, B: 2, C: 3 });
  });
  it('another tab forgets the copy, too, and takes nothing in from a request on its way', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud), tab = new Device(cloud, ANN);
    d.campaign.record('s1m01', win('x...'), build(1));
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    Object.assign(tab, { store: d.store });
    tab.sync.stop();
    tab.open();
    await settle();
    expect([tab.rigs, tab.campaign.cogs.have]).toEqual([{ A: 1 }, 1]);
    const open = tab.service.saves.hold();
    void tab.look();
    await settle();
    expect(await d.sync.signOut()).toEqual({ ok: true });
    open();
    await settle();
    expect([tab.rigs, tab.campaign.cogs.have, d.store.get(DESIGNS_KEY)]).toEqual([{}, 0, null]);
    tab.service.signIn.become(null);
    tab.campaign.record('s1m02', win('x...'), null);
    expect([tab.sync.state.status, new Device(cloud).campaign.cogs.have, tab.campaign.cogs.have]).toEqual(['out', 0, 1]);
  });
  it('a request for one person has no effect once another is signed in', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud), other = await device(cloud);
    other.campaign.saveDesign(rig(1), 'Anns');
    await other.rest();
    const open = d.service.saves.hold();
    d.clock.t += MIN;
    d.sync.shown();
    await settle();
    d.service.signIn.become(BEN);
    open();
    await settle();
    expect([d.rigs, d.sync.state.status]).toEqual([{}, 'foreign']);
  });
});

describe('deleting the account', () => {
  const ready = async (): Promise<{ cloud: MemoryCloud; d: Device }> => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.campaign.saveDesign(rig(1), 'A');
    d.name = 'Ann';
    await d.rest();
    return { cloud, d };
  };
  it('asks for the person at once, deletes all, and leaves the copy', async () => {
    const { cloud, d } = await ready();
    const done = d.sync.deleteAccount('google');
    expect(d.service.signIn.calls.at(-1)).toBe('confirm google');
    expect(await done).toEqual({ ok: true });
    expect([cloud.players.size, d.rigs, d.name, d.sync.state.status, d.store.get(LEDGER_KEY)]).toEqual([0, { A: 1 }, 'Ann', 'out', null]);
    // The copy is that of a player without an account: whoever signs in next takes it along.
    await d.signIn(BEN);
    expect(JSON.stringify(doc(cloud, 'designs', 'ben'))).toContain('"A"');
  });
  it('that fails half way brings nothing back, on no way', async () => {
    for (const where of ['erase', 'person'] as const) {
      const { cloud, d } = await ready();
      if (where === 'erase') d.service.saves.loseAnswer = true; else d.service.signIn.failDelete = 'OFFLINE';
      expect(await d.sync.deleteAccount('google')).toEqual({ ok: false, code: 'OFFLINE' });
      expect(d.sync.state).toMatchObject({ status: 'erased', error: { code: 'OFFLINE', nextTry: null } });
      d.service.saves.loseAnswer = false;
      d.campaign.saveDesign(rig(2), 'B');
      await d.rest();
      d.sync.hidden();
      d.sync.networkBack();
      await d.look();
      await d.rest(20 * MIN);
      await d.restart();
      await d.look();
      expect([cloud.players.size, d.sync.state.status, d.rigs]).toEqual([0, 'erased', { A: 1, B: 2 }]);
      // Once more, or not at all.
      if (where === 'erase') {
        d.service.signIn.failDelete = null;
        expect(await d.sync.deleteAccount('google')).toEqual({ ok: true });
        expect(d.sync.state.status).toBe('out');
      } else {
        expect(await d.sync.keepAccount()).toEqual({ ok: true });
        expect(d.sync.state).toMatchObject({ status: 'synced', dirty: false });
        expect((doc(cloud, 'designs').designs as unknown[]).length).toBe(2);
      }
    }
  });
  it('changes nothing if the player closes the window, is somebody else, or has no network', async () => {
    const { cloud, d } = await ready();
    d.service.signIn.fail = 'CLOSED';
    expect(await d.sync.deleteAccount('google')).toEqual({ ok: false, code: 'CLOSED' });
    d.service.signIn.fail = null;
    d.service.signIn.people.github = BEN;
    expect(await d.sync.deleteAccount('github')).toEqual({ ok: false, code: 'OTHER_PERSON' });
    d.online = false;
    expect(await d.sync.deleteAccount('google')).toEqual({ ok: false, code: 'OFFLINE' });
    expect([cloud.players.size, d.sync.state.status]).toEqual([1, 'synced']);
  });
  it('the person\'s other devices do not bring the saves back, and keep their copy', async () => {
    const { cloud, d } = await ready(), other = await device(cloud);
    expect(await d.sync.deleteAccount('google')).toEqual({ ok: true });
    other.campaign.saveDesign(rig(2), 'B');
    await other.rest();
    expect([cloud.players.size, other.sync.state.status, other.rigs]).toEqual([0, 'erased', { A: 1, B: 2 }]);
    // Its sign-in ends some time later.
    other.service.signIn.become(null);
    expect([other.sync.state.status, other.rigs, other.store.get(LEDGER_KEY)]).toEqual(['out', { A: 1, B: 2 }, null]);
  });
  it('a request that is on its way brings nothing back either', async () => {
    const { cloud, d } = await ready();
    d.campaign.saveDesign(rig(2), 'B');
    const open = d.service.saves.hold();
    await d.rest();
    const done = d.sync.deleteAccount('google');
    await settle();
    open();
    expect(await done).toEqual({ ok: true });
    await d.rest(20 * MIN);
    expect(cloud.players.size).toBe(0);
  });
});

describe('when it syncs', () => {
  it('at the start, 3 s after the last change, and at once when the page is hidden', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud), { saves } = d.service;
    expect(saves.asked).toBe(1);
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest(2000);
    d.campaign.saveDesign(rig(2), 'B');
    await d.rest(2900);
    expect(saves.asked).toBe(1);
    await d.rest(100);
    expect(saves.asked).toBe(2);
    d.sync.hidden();
    d.sync.changed();
    await d.rest(5000);
    expect(saves.asked).toBe(2);
    d.campaign.saveDesign(rig(3), 'C');
    d.sync.hidden();
    await settle();
    expect([saves.asked, cloud.writes]).toEqual([3, 2]);
    await d.restart();
    expect(d.service.saves.asked).toBe(1);
  });
  it('when the page is shown again, at most every 30 s, and when the network is back', async () => {
    const d = await device(new MemoryCloud()), { saves } = d.service;
    await d.rest(29_000);
    d.sync.shown();
    await settle();
    expect(saves.asked).toBe(1);
    await d.rest(1000);
    d.sync.shown();
    d.sync.shown();
    await settle();
    expect(saves.asked).toBe(2);
    d.sync.networkBack();
    await settle();
    expect(saves.asked).toBe(3);
  });
  it('after an error again after 1, 2, 5, 15 and 15 minutes', async () => {
    const d = await device(new MemoryCloud()), { saves } = d.service;
    saves.online = false;
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    for (const wait of [1, 2, 5, 15, 15]) {
      const { asked } = saves;
      expect(d.sync.state).toMatchObject({ status: 'waiting', dirty: true, error: { code: 'OFFLINE', nextTry: d.clock.t + wait * MIN } });
      await d.rest(wait * MIN - 1);
      expect(saves.asked).toBe(asked);
      await d.rest(1);
      expect(saves.asked).toBe(asked + 1);
    }
    saves.online = true;
    d.sync.networkBack();
    await settle();
    expect(d.sync.state).toMatchObject({ status: 'synced', dirty: false, error: null });
    // From the beginning.
    saves.online = false;
    d.sync.networkBack();
    await settle();
    expect(d.sync.state.error?.nextTry).toBe(d.clock.t + MIN);
  });
  it('an hour later when the free limit is used up, and not before', async () => {
    const d = await device(new MemoryCloud()), { saves } = d.service;
    saves.fail = 'FULL';
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    const { asked } = saves;
    d.sync.hidden();
    d.sync.networkBack();
    await d.look();
    d.campaign.saveDesign(rig(2), 'B');
    await d.rest(10 * MIN);
    expect([saves.asked, d.sync.state.error?.code]).toEqual([asked, 'FULL']);
    saves.fail = null;
    await d.rest(50 * MIN);
    expect([saves.asked, d.sync.state.status]).toEqual([asked + 1, 'synced']);
  });
  it('without a network it does not even ask', async () => {
    const d = await device(new MemoryCloud());
    d.online = false;
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    expect([d.service.saves.asked, d.sync.state.error?.code]).toEqual([1, 'OFFLINE']);
  });
  it('never changes the mission being played, and does so afterwards', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    for (const id of ['s1m01', 's1m02']) b.campaign.saveDraft(id, build(1));
    await b.rest();
    await a.look();
    b.playing = 's1m01';
    a.clock.t += MIN;
    for (const id of ['s1m01', 's1m02']) a.campaign.saveDraft(id, build(2));
    a.campaign.record('s1m01', win('x...'), null);
    await a.rest();
    await b.look();
    expect([b.buildOf('s1m01'), b.buildOf('s1m02'), b.campaign.cogs.have, b.sync.state.dirty]).toEqual([1, 2, 1, false]);
    b.playing = null;
    b.sync.changed();
    await b.rest();
    expect(b.buildOf('s1m01')).toBe(2);
    // If the player builds on, theirs is the newer one.
    b.playing = 's1m02';
    a.campaign.saveDraft('s1m02', build(3));
    await a.rest();
    await b.look();
    b.clock.t += MIN;
    b.campaign.saveDraft('s1m02', build(4));
    await b.rest();
    await a.look();
    expect([a.buildOf('s1m02'), b.buildOf('s1m02')]).toEqual([4, 4]);
  });
  it('what is changed during a request survives it, whatever it brings', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    for (const n of [1, 2, 3]) a.campaign.saveDesign(rig(n), `R${n}`);
    a.campaign.saveDraft('s1m01', build(1));
    await a.rest();
    await b.look();
    a.campaign.saveDesign(rig(11), 'R1');
    a.campaign.saveDraft('s1m01', build(11));
    a.name = 'Ann';
    await a.rest();
    const open = b.service.saves.hold();
    b.clock.t += MIN;
    b.sync.shown();
    await settle();
    b.campaign.saveDesign(rig(21), 'R1');
    b.campaign.removeDesign('R2');
    b.campaign.saveDraft('s1m01', build(21));
    b.campaign.record('s1m02', win('x...'), null);
    b.name = 'Bea';
    open();
    await settle();
    expect([b.rigs, b.buildOf('s1m01'), b.name, b.sync.state.dirty]).toEqual([{ R1: 21, R3: 3 }, 21, 'Bea', true]);
    await b.rest();
    expect(b.sync.state.dirty).toBe(false);
    await a.look();
    expect(a.all).toBe(b.all);
  });
  it('`change` may run twice, and another device may write in between', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud);
    a.service.saves.twice = true;
    a.service.saves.between = (): void => put(cloud, 'designs', { designs: [{ at: 5, design: designOf(rig(7), 'Other') }] });
    a.campaign.saveDesign(rig(1), 'A');
    await a.rest();
    expect(a.rigs).toEqual({ A: 1, Other: 7 });
    expect((doc(cloud, 'designs').designs as unknown[]).length).toBe(2);
  });
  it('one tab at a time, each in its turn', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    let most = 0, now = 0, turn: Promise<unknown> = Promise.resolve();
    const lock = <T>(run: () => Promise<T>): Promise<T> => { const done = turn.then(async (): Promise<T> => { most = Math.max(most, ++now); try { return await run(); } finally { now--; } }); turn = done.catch(() => undefined); return done; };
    const tabs = [0, 1].map(() => { const t = new Device(cloud, ANN); Object.assign(t, { store: d.store }); t.sync.stop(); Object.assign(t.open().sync, { o: { ...(t.sync as unknown as { o: object }).o, lock } }); return t; });
    await settle();
    tabs[0]!.campaign.saveDesign(rig(1), 'A');
    tabs[1]!.campaign.saveDesign(rig(2), 'B');
    for (const t of tabs) t.sync.hidden();
    await settle();
    await settle();
    expect([most, cloud.writes > 0, d.store.get(DESIGNS_KEY)?.includes('"A"')]).toEqual([1, true, true]);
    for (const t of tabs) { t.sync.storageChanged(); expect(t.sync.state).toMatchObject({ status: 'synced', dirty: false }); }
  });
});

describe('what the page is told', () => {
  it('out, unknown, syncing, synced', async () => {
    const cloud = new MemoryCloud(), d = new Device(cloud), seen: string[] = [];
    d.sync.subscribe(() => { const s = d.sync.state.status; if (seen.at(-1) !== s) seen.push(s); });
    expect(d.sync.state).toEqual({ status: 'out', person: null, syncedAt: null, error: null, waitingRigs: 0, dirty: false });
    d.service.signIn.fail = 'BLOCKED';
    expect(await d.sync.signIn('google')).toEqual({ ok: false, code: 'BLOCKED' });
    d.service.signIn.fail = null;
    d.service.signIn.people.google = ANN;
    const done = d.sync.signIn('google');
    expect(d.service.signIn.calls).toEqual(['signIn google', 'signIn google']);
    expect(await done).toEqual({ ok: true });
    await settle();
    expect(seen).toEqual(['syncing', 'synced']);
    expect(d.sync.state).toMatchObject({ person: ANN, syncedAt: d.clock.t });
    // Opened again: nothing is known of the person until the service answers.
    d.sync.stop();
    d.service = { ...d.service, signIn: new (d.service.signIn.constructor as new () => typeof d.service.signIn)() };
    d.open();
    await settle();
    expect(d.sync.state).toMatchObject({ status: 'unknown', person: null });
    d.service.signIn.become(ANN);
    await settle();
    expect(d.sync.state.status).toBe('synced');
  });
  it('a player without an account pays nothing for it', async () => {
    const d = new Device(new MemoryCloud());
    await settle();
    d.campaign.saveDesign(rig(1), 'A');
    d.sync.shown();
    d.sync.hidden();
    d.sync.networkBack();
    await d.rest(MIN);
    expect([d.service.saves.asked, d.store.log, d.clock.pending]).toEqual([0, [DESIGNS_KEY], 0]);
  });
  it('a ledger of a newer version is left alone, and a broken one is none', async () => {
    const d = await device(new MemoryCloud()), newer = '{"v":2,"uid":"ann"}';
    d.store.inner.set(LEDGER_KEY, newer);
    await d.restart();
    d.campaign.saveDesign(rig(1), 'A');
    await d.look();
    expect([d.store.get(LEDGER_KEY), d.sync.state.status, d.cloud.writes]).toEqual([newer, 'waiting', 0]);
    for (const text of ['{', '[]', '{"v":1}', '{"v":1,"uid":7}']) { const s = memoryStore(); s.set(LEDGER_KEY, text); expect(loadLedger(s)).toBeNull(); }
  });
});

it('numbers of the test rigs and builds', () => { expect([buildNumber(build(77)), buildNumber(undefined)]).toEqual([77, -1]); });

