// The player's statistics in the account: of every device the greater numbers, so nothing is lost and nothing counts twice.
import { describe, expect, it } from 'vitest';
import { settle } from '../../session/__tests__/helpers';
import { STATS_KEY, readStats } from '../../stats';
import { LEDGER_KEY, loadLedger } from '../ledger';
import { MemoryCloud } from '../memoryCloud';
import { ANN, BEN, Browser, Device, rig } from './devices';

type Raw = Record<string, unknown>;
const profile = (cloud: MemoryCloud, uid = 'ann'): Raw => JSON.parse(cloud.docs(uid).profile?.data ?? '{}') as Raw;
const put = (cloud: MemoryCloud, data: Raw): void => { cloud.players.set('ann', { ...cloud.docs('ann'), profile: { v: 1, data: JSON.stringify(data) } }); };
const devices = (cloud: MemoryCloud, uid = 'ann'): Record<string, Raw> => ((profile(cloud, uid).stats as Raw | undefined)?.devices ?? {}) as Record<string, Raw>;
async function device(cloud: MemoryCloud, person = ANN): Promise<Device> { const d = new Device(cloud); await settle(); await d.signIn(person); return d; }

let battles = 0;
const play = (d: Pick<Device, 'stats'>, shots: number): void => { d.stats.once([`r${++battles}`], { rounds: 1, shots }); };
/** The match is over, and the page says so. */
async function over(d: Device): Promise<void> { d.sync.missionOver(); await settle(); }
const shots = (d: Pick<Device, 'stats'>): number => d.stats.totals.shots ?? 0;

describe('statistics in the account', () => {
  it('of three devices come together in any order, and nothing counts twice', async () => {
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const cloud = new MemoryCloud(), all = [await device(cloud), await device(cloud), await device(cloud)];
      for (const d of all) d.service.saves.online = false;
      all.forEach((d, i) => { play(d, 10 ** i); play(d, 10 ** i); });
      for (const d of all) d.service.saves.online = true;
      for (const i of [...order, ...order, ...order]) await all[i]!.look();
      expect(all.map(shots)).toEqual([222, 222, 222]);
      expect(new Set(all.map(d => d.stats.text())).size).toBe(1);
      expect(Object.keys(devices(cloud))).toHaveLength(3);
      // And once all have them, nobody writes again.
      const { writes } = cloud;
      for (const d of all) await d.look();
      expect(cloud.writes).toBe(writes);
    }
  });
  it('the first time on a device: what both have is added up', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = new Device(cloud);
    play(a, 5);
    await over(a);
    play(b, 7);
    await settle();
    await b.signIn(ANN);
    await a.look();
    expect([shots(a), shots(b)]).toEqual([12, 12]);
  });
  it('alone never start a request, and are not said to be missing; the end of a match, a hidden page and any other change take them along', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    play(d, 1);
    d.sync.changed();
    const { writes } = cloud;
    await d.rest(10 * 60_000);
    expect([cloud.writes, d.sync.state.dirty]).toEqual([writes, false]);
    await over(d);
    expect(Object.values(devices(cloud))[0]!.shots).toBe(1);
    play(d, 2);
    d.sync.hidden();
    await settle();
    expect(Object.values(devices(cloud))[0]!.shots).toBe(3);
    play(d, 4);
    d.campaign.saveDesign(rig(1), 'Tower');
    d.sync.changed();
    await d.rest();
    expect(Object.values(devices(cloud))[0]!.shots).toBe(7);
    // Nothing new: the end of a match asks nothing.
    const after = cloud.writes;
    await over(d);
    expect(cloud.writes).toBe(after);
  });
  it('a battle that ends during the request stays and is sent the next time', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    play(d, 1);
    d.sync.missionOver();
    play(d, 2);
    await settle();
    expect(shots(d)).toBe(3);
    await over(d);
    expect(Object.values(devices(cloud))[0]!.shots).toBe(3);
  });
  it('signing out sends them and takes them off the device; the next player gets none of them', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.campaign.saveDesign(rig(1), 'Tower');
    play(d, 5);
    expect(await d.sync.signOut()).toEqual({ ok: true });
    expect([d.stats.empty, d.store.get(STATS_KEY)]).toEqual([true, null]);
    await d.signIn(BEN);
    play(d, 1);
    await over(d);
    expect([shots(d), Object.values(devices(cloud, 'ben')).map(c => c.shots)]).toEqual([1, [1]]);
    await d.sync.signOut();
    // Back again, and counting goes on: under a new id, or the small new numbers would be lost behind the great old ones.
    await d.signIn(ANN);
    expect(shots(d)).toBe(5);
    await d.sync.signOut();
    play(d, 2);
    await d.signIn(ANN);
    expect([shots(d), Object.values(devices(cloud)).map(c => c.shots).sort()]).toEqual([7, [2, 5]]);
  });
  it('signing out without a network says so, and both ways are possible', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    play(d, 5);
    d.service.saves.online = false;
    expect(await d.sync.signOut()).toMatchObject({ ok: false, code: 'UNSYNCED' });
    expect(shots(d)).toBe(5);
    expect(await d.sync.signOut({ keep: true })).toEqual({ ok: true });
    expect(shots(d)).toBe(5);
  });
  it('another tab forgets them, too', async () => {
    const cloud = new MemoryCloud(), browser = new Browser(cloud), one = browser.open(ANN), two = browser.open(ANN);
    await browser.run(5000);
    play(one, 5);
    await browser.run(1000);
    expect(shots(two)).toBe(5);
    const done = one.sync.signOut();
    await browser.run(3000);
    expect(await done).toEqual({ ok: true });
    expect([shots(one), shots(two)]).toEqual([0, 0]);
  });
  it('another tab forgets them also if the store never took them', async () => {
    const cloud = new MemoryCloud(), browser = new Browser(cloud), one = browser.open(ANN), two = browser.open(ANN);
    await browser.run(5000);
    browser.quota = browser.size;
    play(two, 5);
    expect([shots(two), browser.data.has(STATS_KEY)]).toEqual([5, false]);
    browser.quota = 5_000_000;
    const done = one.sync.signOut();
    await browser.run(3000);
    await done;
    expect([shots(two), browser.data.has(STATS_KEY)]).toEqual([0, false]);
  });
  it('a version that knows nothing of them, or more than this one, loses nothing', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    play(d, 5);
    await over(d);
    // What a later version might add: a counter, something beside the devices, and a field of the document.
    const was = profile(cloud), stats = was.stats as Raw, [[id, mine]] = Object.entries(devices(cloud)) as [[string, Raw]];
    put(cloud, { ...was, more: 1, stats: { ...stats, season: 3, devices: { ...devices(cloud), [id]: { ...mine, loops: 4 }, '?': { shots: 9 } } } });
    play(d, 1);
    await over(d);
    expect(profile(cloud)).toMatchObject({ more: 1, stats: { season: 3, devices: { [id]: { shots: 6, loops: 4 }, '?': { shots: 9 } } } });
    expect(shots(d)).toBe(6);
  });
  it('broken ones in the account are left out and put right', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    for (const stats of [7, null, [], { devices: 'x' }, { devices: { dabcdefgh: { shots: -4, rounds: 'x' } } }]) {
      put(cloud, { name: 'Ann', at: 1, stats });
      play(d, 1);
      await over(d);
      expect(readStats(profile(cloud).stats)).toEqual(d.stats.data);
      expect(profile(cloud).name).toBe('Ann');
    }
  });
  it('a page closed after any of its writes, or a full store, loses nothing and counts nothing twice', async () => {
    for (let left = 0; left < 12; left++) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
      play(a, 5);
      await over(a);
      play(b, 7);
      b.store.left = left;
      await b.look();
      await b.restart();
      await b.look();
      await a.look();
      expect([shots(a), shots(b), left]).toEqual([12, 12, left]);
    }
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    play(a, 5);
    await over(a);
    play(b, 7);
    b.store.full = (key): boolean => key === STATS_KEY;
    await b.look();
    await over(b);
    const { writes } = cloud;
    await b.rest(10 * 60_000);
    expect([shots(b), b.sync.state.error, cloud.writes]).toEqual([12, null, writes]);
    // (The page knows them, the store does not. Opened again, it has only its own until the first sync.)
    await b.restart();
    expect(shots(b)).toBe(12);
    b.store.full = (): boolean => false;
    await b.look();
    await a.look();
    expect([shots(a), shots(b)]).toEqual([12, 12]);
  });
  it('a ledger from before there were statistics only means that they are sent once more', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    play(d, 5);
    await over(d);
    const old = JSON.parse(d.store.get(LEDGER_KEY)!) as Raw;
    delete old.stats;
    d.store.set(LEDGER_KEY, JSON.stringify(old));
    const { writes } = cloud;
    await over(d);
    expect(cloud.writes).toBe(writes);
    expect((loadLedger(d.store) as { stats: string }).stats).not.toBe('');
  });
});
