// What comes out only with several tabs, a real browser's store, or an account that was deleted elsewhere.

import { describe, expect, it } from 'vitest';
import { CAMPAIGN_KEY, DESIGNS_KEY } from '../../campaign';
import { settle } from '../../session/__tests__/helpers';
import { ASKED_KEY, LEDGER_KEY } from '../ledger';
import { MemoryCloud } from '../memoryCloud';
import { NAME_KEY } from '../sync';
import type { Person } from '../types';
import { ANN, BEN, Browser, Device, build, rig, win } from './devices';

const SEC = 1000, MIN = 60 * SEC;
async function device(cloud: MemoryCloud, person = ANN): Promise<Device> { const d = new Device(cloud, null); await settle(); await d.signIn(person); return d; }
/** Ann has two devices, and has deleted her account on the first. */
async function deleted(): Promise<{ cloud: MemoryCloud; b: Device }> {
  const cloud = new MemoryCloud(), a = await device(cloud);
  a.campaign.saveDesign(rig(1), 'A');
  a.campaign.record('s1m01', win('xxx.'), build(1));
  a.name = 'Ann';
  await a.rest();
  const b = await device(cloud);
  expect(await a.sync.deleteAccount('google')).toEqual({ ok: true });
  return { cloud, b };
}
const has = (d: Device): unknown[] => [d.rigs, d.campaign.cogs.have, d.name];
const ALL_OF_ANN = [{ A: 1 }, 3, 'Ann'];
const NEW: Person = { ...ANN, uid: 'ann-2' };

describe('an account that was deleted on another device', () => {
  it('the copy is never taken off a device on which nobody is signed in, unless the player says so', async () => {
    const { b } = await deleted();
    b.person = null;
    await b.restart();
    expect(b.sync.state).toMatchObject({ status: 'expired', dirty: false });
    expect(await b.sync.signOut()).toEqual({ ok: false, code: 'UNCHECKED' });
    expect([...has(b), b.sync.state.status]).toEqual([...ALL_OF_ANN, 'expired']);
    // Kept: the copy of a player without an account, which goes along with whoever signs in next.
    expect(await b.sync.signOut({ keep: true })).toEqual({ ok: true });
    expect([...has(b), b.sync.state.status, b.store.get(LEDGER_KEY)]).toEqual([...ALL_OF_ANN, 'out', null]);
    await b.signIn(NEW);
    expect([...has(b), b.sync.state.status]).toEqual([...ALL_OF_ANN, 'synced']);
    b.service.signIn.become(null);
    expect(await b.sync.signOut({ lose: true })).toEqual({ ok: true });
    expect(has(b)).toEqual([{}, 0, '']);
  });
  it('nor by signing out while the service still knows the person', async () => {
    for (const how of ['empty', 'refused']) {
      const { b } = await deleted();
      if (how === 'refused') b.service.saves.fail = 'EXPIRED';
      expect(b.sync.state).toMatchObject({ status: 'synced', dirty: false });
      expect(await b.sync.signOut()).toEqual(how === 'empty' ? { ok: true } : { ok: false, code: 'UNCHECKED' });
      expect([how, ...has(b)]).toEqual([how, ...ALL_OF_ANN]);
    }
  });
  it('an account without saves does not replace the copy, but can take it in', async () => {
    const { cloud, b } = await deleted();
    b.person = null;
    await b.restart();
    b.campaign.saveDesign(rig(2), 'B');
    await b.signIn(NEW);
    expect(b.sync.state.status).toBe('foreign');
    expect(await b.sync.replaceForeign()).toEqual({ ok: false, code: 'EMPTY' });
    // (A name alone is nothing to replace them with either.)
    cloud.players.set('ann-2', { profile: { v: 1, data: '{"name":"Anna","at":5}' } });
    expect(await b.sync.replaceForeign()).toEqual({ ok: false, code: 'EMPTY' });
    expect([b.rigs, b.campaign.cogs.have, b.sync.state.status]).toEqual([{ A: 1, B: 2 }, 3, 'foreign']);
    expect(await b.sync.adoptForeign()).toEqual({ ok: true });
    expect(b.sync.state).toMatchObject({ status: 'synced', dirty: false });
    const c = await device(cloud, NEW);
    expect(has(c)).toEqual([{ A: 1, B: 2 }, 3, 'Anna']);
  });
  it('taking in follows the rules of the first time, and goes on by itself when it fails', async () => {
    const cloud = new MemoryCloud(), other = await device(cloud, BEN), d = await device(cloud);
    other.campaign.saveDesign(rig(10), 'A');
    other.campaign.saveDraft('s1m01', build(10));
    await other.rest();
    d.campaign.saveDesign(rig(1), 'A');
    d.campaign.saveDraft('s1m01', build(1));
    d.campaign.saveDraft('s1m02', build(2));
    await d.rest();
    const anns = JSON.stringify(cloud.docs('ann'));
    d.service.signIn.become(null);
    await d.signIn(BEN);
    d.service.saves.online = false;
    expect(await d.sync.adoptForeign()).toEqual({ ok: false, code: 'OFFLINE' });
    expect([d.sync.state.status, d.rigs]).toEqual(['waiting', { A: 1 }]);
    d.service.saves.online = true;
    await d.rest(MIN);
    expect([d.sync.state.status, d.rigs, d.buildOf('s1m01'), d.buildOf('s1m02')]).toEqual(['synced', { A: 10, 'A 2': 1 }, 10, 2]);
    expect(JSON.stringify(cloud.docs('ann'))).toBe(anns);
    // Nobody else's copy: nothing to do.
    expect([await d.sync.adoptForeign(), await d.sync.replaceForeign()]).toEqual([{ ok: true }, { ok: true }]);
  });
});

describe('how often it asks', () => {
  it('last builds alone at most once a minute, everything else after 3 s', async () => {
    const d = await device(new MemoryCloud()), { saves } = d.service, first = saves.asked;
    d.campaign.saveDraft('s1m01', build(1));
    await d.rest(3000);
    // Written down, but not sent yet.
    expect([saves.asked - first, d.sync.state.dirty, d.store.get(LEDGER_KEY)?.includes('"due":true')]).toEqual([0, true, true]);
    await d.rest(56 * SEC);
    expect(saves.asked - first).toBe(0);
    await d.rest(SEC);
    expect([saves.asked - first, d.sync.state.dirty]).toEqual([1, false]);
    d.campaign.saveDraft('s1m01', build(2));
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest(3000);
    expect([saves.asked - first, d.sync.state.dirty]).toEqual([2, false]);
    // After a long pause there is nothing to wait for.
    await d.rest(5 * MIN);
    d.campaign.saveDraft('s1m01', build(3));
    await d.rest(3000);
    expect(saves.asked - first).toBe(3);
  });
  it('and at once when the page is hidden, a mission is over, or the player signs out', async () => {
    for (const how of ['hidden', 'missionOver', 'signOut'] as const) {
      const cloud = new MemoryCloud(), d = await device(cloud), first = d.service.saves.asked;
      d.campaign.saveDraft('s1m01', build(1));
      await d.rest(3000);
      if (how === 'signOut') await d.sync.signOut(); else d.sync[how]();
      await settle();
      expect([how, d.service.saves.asked - first, cloud.writes]).toEqual([how, 1, 1]);
      // Nothing new, no request.
      d.sync.missionOver();
      await settle();
      expect(d.service.saves.asked - first).toBe(1);
    }
  });
  it('what waited for the end of a mission comes when it is over', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    b.campaign.saveDraft('s1m01', build(1));
    b.sync.hidden();
    await settle();
    await a.look();
    a.campaign.saveDraft('s1m01', build(2));
    a.sync.hidden();
    await settle();
    b.playing = 's1m01';
    await b.look();
    b.sync.missionOver();
    await settle();
    expect(b.buildOf('s1m01')).toBe(1);
    b.playing = null;
    b.sync.missionOver();
    await settle();
    expect(b.buildOf('s1m01')).toBe(2);
  });
  it('ten minutes of building, and ten of nothing, with one, two and three tabs', async () => {
    for (const n of [1, 2, 3]) {
      const b = new Browser(new MemoryCloud()), tabs = Array.from({ length: n }, () => b.open(ANN));
      await b.run(5000);
      const start = b.asked;
      for (let i = 0; i < 120; i++) { tabs[0]!.campaign.saveDraft('s1m01', build(i)); await b.run(5000); }
      const busy = b.asked - start;
      await b.run(MIN);
      const end = b.asked, { events } = b;
      await b.run(10 * MIN);
      expect([n, busy <= 10, busy >= 9, b.asked - end, b.events - events]).toEqual([n, true, true, 0, 0]);
      for (const t of tabs) expect(t.sync.state).toMatchObject({ status: 'synced', dirty: false });
      // Other things go at once, but from one tab only.
      for (let i = 0; i < 20; i++) { tabs[i % n]!.campaign.saveDesign(rig(i), 'A'); await b.run(5000); }
      expect([n, b.asked - end]).toEqual([n, 20]);
      // And a mission that ends each minute takes its builds along.
      for (let i = 0; i < 60; i++) {
        if (i % 12 < 11) tabs[0]!.campaign.saveDraft('s1m01', build(200 + i)); else { tabs[0]!.campaign.record('s1m01', win('x...'), null); tabs[0]!.sync.missionOver(); }
        await b.run(5000);
      }
      expect([n, b.asked - end - 20 <= 6]).toEqual([n, true]);
    }
  }, 30_000);
  it('a page that is shown asks nothing if another tab has just done so', async () => {
    const b = new Browser(new MemoryCloud()), [one, two] = [b.open(ANN), b.open(ANN)];
    await b.run(40 * SEC);
    one!.sync.shown();
    await b.run(10 * SEC);
    const { asked } = b;
    two!.sync.shown();
    await b.run(SEC);
    expect(b.asked).toBe(asked);
    await b.run(20 * SEC);
    two!.sync.shown();
    await b.run(SEC);
    expect(b.asked).toBe(asked + 1);
  });
  it('what an account brings is no change of the player', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.campaign.saveDesign(rig(1), 'A');
    await a.rest();
    await b.look();
    expect([b.rigs, b.clock.pending]).toEqual([{ A: 1 }, 0]);
  });
});

describe('the store of a real browser', () => {
  it('two tabs do not wake each other when it is full', async () => {
    const b = new Browser(new MemoryCloud()), [one, two] = [b.open(ANN), b.open(ANN)];
    one!.campaign.saveDraft('s1m01', build(1));
    await b.run(70 * SEC);
    b.quota = b.size + 400;
    const big = (n: number): ReturnType<typeof build> => Array.from({ length: 30 }, (_, i) => build(n)[i % 2]!);
    one!.campaign.saveDraft('s1m01', big(2));
    two!.campaign.saveDraft('s1m01', big(3));
    expect([one!.campaign.unkept, two!.campaign.unkept]).toEqual(['builds', 'builds']);
    const { events, asked } = b;
    await b.run(5 * MIN);
    expect(b.events - events).toBeLessThan(40);
    expect(b.asked - asked).toBeLessThan(12);
    // It comes to rest, too.
    const then = b.events;
    await b.run(5 * MIN);
    expect(b.events - then).toBeLessThan(5);
  });
  it('nothing of the account comes onto a device that cannot keep whose it is', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud);
    a.campaign.saveDesign(rig(1), 'Anns');
    a.campaign.record('s1m01', win('xxx.'), build(1));
    await a.rest();
    const need = [CAMPAIGN_KEY, DESIGNS_KEY].reduce((n, k) => n + a.store.get(k)!.length, 0);
    for (let more = -200; more < 1500; more += 50) {
      const b = new Browser(cloud, 0);
      b.quota = need + more;
      const tab = b.open(ANN);
      await b.run(500);
      const kept = b.data.has(LEDGER_KEY);
      if (!kept) expect([more, tab.rigs, b.data.has(DESIGNS_KEY), b.data.has(CAMPAIGN_KEY), tab.sync.state.status, tab.sync.state.error?.code]).toEqual([more, [], false, false, 'waiting', 'FAILED']);
      // The page is opened again, Ann is gone, and Ben signs in: what is hers is not his.
      b.close(tab);
      const next = b.open(null);
      await b.run(100);
      next.service.signIn.people.google = BEN;
      await next.sync.signIn('google');
      await b.run(500);
      expect([more, next.sync.state.status === 'foreign', JSON.stringify(cloud.docs('ben')).includes('Anns')]).toEqual([more, kept, false]);
      cloud.players.delete('ben');
    }
  });
  it('the mark of the owner is there before the first of the saves, and counts', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), d = new Device(cloud);
    a.campaign.saveDesign(rig(1), 'Anns');
    await a.rest();
    d.campaign.saveDesign(rig(2), 'Mine');
    d.store.log = [];
    const open = d.service.saves.hold();
    void d.signIn(ANN);
    await settle();
    // Gone after the mark and the designs.
    d.store.log = [];
    d.store.left = 2;
    open();
    await settle();
    expect(d.store.log).toEqual([LEDGER_KEY, DESIGNS_KEY]);
    d.person = null;
    await d.restart();
    expect([d.sync.state.status, d.sync.state.syncedAt, d.rigs]).toEqual(['expired', null, { Anns: 1, Mine: 2 }]);
    expect(await d.sync.signOut()).toEqual({ ok: false, code: 'UNCHECKED' });
    await d.signIn(BEN);
    expect(d.sync.state.status).toBe('foreign');
    await d.sync.leaveForeign();
    // And she herself goes on from the beginning, which loses and doubles nothing.
    await d.signIn(ANN);
    expect([d.sync.state.status, d.rigs]).toEqual(['synced', { Anns: 1, Mine: 2 }]);
  });
  it('after signing out no tab brings back what it could not store', async () => {
    const cloud = new MemoryCloud(), b = new Browser(cloud), [one, two] = [b.open(ANN), b.open(ANN)];
    one!.campaign.saveDesign(rig(1), 'Anns');
    one!.store.set(NAME_KEY, 'Ann');
    await b.run(8 * SEC);
    b.quota = b.size;
    two!.campaign.saveDesign(rig(2), 'Second');
    two!.campaign.saveDraft('s1m01', build(1));
    two!.store.set(NAME_KEY, 'Ann the Second');
    expect(two!.campaign.unkept).not.toBeNull();
    b.quota = 5_000_000;
    await b.run(8 * SEC);
    const done = one!.sync.signOut({ lose: true });
    await b.run(3 * SEC);
    expect(await done).toEqual({ ok: true });
    two!.service.signIn.become(null);
    await b.run(SEC);
    expect([one!.rigs, two!.rigs, two!.store.get(NAME_KEY), two!.store.get(ASKED_KEY)]).toEqual([[], [], null, null]);
    two!.campaign.saveDesign(rig(3), 'New');
    await b.run(5 * SEC);
    expect([two!.rigs, b.data.get(DESIGNS_KEY)?.match(/"name":"[^"]*"/g), two!.campaign.mission('s1m01').build]).toEqual([['New'], ['"name":"New"'], undefined]);
  });
});

describe('small things', () => {
  it('a request that was called off writes nothing when it gets through after all', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.campaign.saveDesign(rig(1), 'A');
    const open = d.service.saves.holdStart();
    await d.rest();
    expect(await d.sync.signOut({ lose: true })).toEqual({ ok: true });
    open();
    await settle();
    expect(cloud.writes).toBe(0);
  });
  it('an account that is kept before any sync had ended here loses nothing', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), d = new Device(cloud);
    a.campaign.saveDesign(rig(1), 'Tower');
    a.campaign.saveDraft('s1m01', build(1));
    await a.rest();
    // (Its own build is the later one, but it has never seen the account's.)
    d.clock.t += 60 * MIN;
    d.campaign.saveDesign(rig(2), 'Tower');
    d.campaign.saveDraft('s1m01', build(2));
    d.service.saves.fail = 'DENIED';
    await d.signIn(ANN);
    expect(await d.sync.deleteAccount('google')).toEqual({ ok: false, code: 'DENIED' });
    expect(d.sync.state.status).toBe('erased');
    d.service.saves.fail = null;
    expect(await d.sync.keepAccount()).toEqual({ ok: true });
    expect([d.rigs, d.buildOf('s1m01')]).toEqual([{ Tower: 1, 'Tower 2': 2 }, 1]);
  });
  it('the window can be prepared, also where there is nothing to prepare', () => {
    const d = new Device(new MemoryCloud());
    d.sync.prepareWindow();
    expect(d.service.signIn.calls).toEqual(['prepare']);
    d.service.signIn.prepare = (): void => { throw new Error('not there'); };
    d.sync.prepareWindow();
    Object.assign(d.service.signIn, { prepare: undefined });
    d.sync.prepareWindow();
  });
});
