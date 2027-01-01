// The player's settings in the account: each part has a time of its own, and what was changed last counts.
import { describe, expect, it } from 'vitest';
import { settle } from '../../session/__tests__/helpers';
import { PARTS, SETTINGS_KEY, tidyText } from '../../settings';
import { ASKED_KEY, LEDGER_KEY, loadLedger } from '../ledger';
import { MemoryCloud } from '../memoryCloud';
import { ANN, BEN, Browser, DAY, Device, build, rig } from './devices';

const MIN = 60_000;
type Raw = Record<string, unknown>;
const profile = (cloud: MemoryCloud, uid = 'ann'): Raw => JSON.parse(cloud.docs(uid).profile?.data ?? '{}') as Raw;
const inCloud = (cloud: MemoryCloud): Raw => (profile(cloud).settings ?? {}) as Raw;
const put = (cloud: MemoryCloud, data: Raw, v = 1): void => { cloud.players.set('ann', { ...cloud.docs('ann'), profile: { v, data: JSON.stringify(data) } }); };
async function device(cloud: MemoryCloud, person = ANN, now?: number): Promise<Device> { const d = new Device(cloud, null, now); await settle(); await d.signIn(person); return d; }
const texts = (d: Device): (string | null)[] => PARTS.map(p => d.settings.partText(p));
/** After a change of settings alone: written down after 3 s, sent within a minute. */
const sent = (d: Device): Promise<void> => d.rest(MIN + 4000);

describe('settings in the account', () => {
  it('go to the other device, each part by itself', async () => {
    const cloud = new MemoryCloud(), pc = await device(cloud), phone = await device(cloud);
    // Both offline, and both change something else.
    for (const d of [pc, phone]) d.service.saves.online = false;
    pc.settings.setKey('fire', 0, 'KeyV');
    phone.clock.t += DAY;
    phone.settings.setPlaces({ fire: { x: -80, y: -90, s: 1.3 } });
    phone.settings.setSound('battle', 0.4);
    await pc.rest();
    await phone.rest();
    for (const d of [pc, phone]) d.service.saves.online = true;
    for (const d of [phone, pc, phone]) await d.look();
    expect(texts(pc)).toEqual(texts(phone));
    expect([pc.settings.now.keys.fire, pc.settings.now.touch.places.fire?.x, pc.settings.now.sound.battle]).toEqual([['KeyV'], -80, 0.4]);
    expect(pc.settings.partText('pad')).toBeNull();
    expect(Object.keys(inCloud(cloud)).sort()).toEqual(['keys', 'sound', 'touch']);
    expect([pc.sync.state.dirty, phone.sync.state.dirty]).toEqual([false, false]);
  });
  it('of one part the newer one counts, by the time it was changed and not by who syncs later', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.service.saves.online = false;
    a.settings.setSound('all', 0.1);
    await a.rest();
    b.clock.t += DAY;
    b.settings.setSound('wind', 0.2);
    await sent(b);
    a.clock.t += 2 * DAY;
    a.service.saves.online = true;
    await a.look();
    // (A part is not taken apart: two halves of it might not fit together, as with keys.)
    expect([a.settings.now.sound.all, a.settings.now.sound.wind]).toEqual([0.7, 0.2]);
    await b.look();
    expect(texts(b)).toEqual(texts(a));
  });
  it('setting back to the defaults travels, too', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.settings.setKey('fire', 0, 'KeyV');
    a.settings.setPlaces({ fire: { x: 9, y: 9, s: 1 } });
    a.settings.setSound('ui', 0);
    await sent(a);
    await b.look();
    expect(b.settings.now.keys.fire).toEqual(['KeyV']);
    for (const p of ['keys', 'touch', 'sound'] as const) b.settings.reset(p);
    await sent(b);
    await a.look();
    expect([a.settings.now.keys.fire, a.settings.now.touch.places, a.settings.now.sound.ui, a.settings.partText('keys')]).toEqual([['Space'], {}, 1, '{}']);
    expect(inCloud(cloud).keys).toMatchObject({ v: {} });
    await b.look();
    expect(texts(b)).toEqual(texts(a));
  });
  it('a slider that is dragged for a while is one request, and that can wait', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud), { asked } = d.service.saves;
    for (let i = 0; i < 100; i++) { d.settings.setSound('all', i / 100); await d.rest(100); }
    await d.rest(20_000);
    expect([d.service.saves.asked, d.sync.state.dirty]).toEqual([asked, true]);
    // The time is that of the change all the same.
    expect((loadLedger(d.store) as { entries: { profile: Map<string, { is: { at: number } }> } }).entries.profile.get('sound')!.is.at).toBeLessThan(d.clock.t - 15_000);
    await d.rest(MIN);
    expect([d.service.saves.asked, d.sync.state.dirty, inCloud(cloud).sound]).toMatchObject([asked + 1, false, { v: { all: 0.99 } }]);
    // With anything else, or when the page is hidden, it goes at once.
    d.settings.setSound('all', 0.5);
    d.campaign.saveDesign(rig(1), 'A');
    await d.rest();
    expect(inCloud(cloud).sound).toMatchObject({ v: { all: 0.5 } });
    d.settings.setSound('all', 0.6);
    d.sync.hidden();
    await settle();
    expect(inCloud(cloud).sound).toMatchObject({ v: { all: 0.6 } });
  });
  it('mute and the volume of older versions stay on the device', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.store.set('rrr.sound', '{"level":0.3,"muted":true}');
    d.settings.setKey('fire', 0, 'KeyV');
    await sent(d);
    expect(Object.keys(inCloud(cloud))).toEqual(['keys']);
  });
});

describe('what other versions write', () => {
  it('an account from before there were settings gets them beside what it has', async () => {
    const cloud = new MemoryCloud();
    put(cloud, { name: 'Ann', at: 5 });
    const d = await device(cloud);
    expect([d.name, texts(d)]).toEqual(['Ann', [null, null, null, null]]);
    expect(cloud.writes).toBe(0);
    d.settings.setSound('all', 0.5);
    await sent(d);
    expect(profile(cloud)).toEqual({ name: 'Ann', at: 5, settings: { sound: { at: expect.any(Number) as number, v: { all: 0.5 } } } });
  });
  it('parts, actions and fields that only a later version knows stay', async () => {
    const cloud = new MemoryCloud(), later = {
      name: 'Ann', at: 5, mood: 'grim', settings: {
        look: { at: 9, v: { dark: true } },
        keys: { at: 9, by: 'x', v: { fire: ['KeyV'], dance: ['KeyZ'] } },
        touch: { at: 9, v: { places: { horn: { x: 1, y: 2, s: 1 }, fire: { x: 3, y: 4, s: 1 } } } },
        pad: { at: 9, v: 'all new' },
      },
    };
    put(cloud, later);
    const d = await device(cloud);
    expect([d.settings.now.keys.fire, d.settings.partText('keys'), d.settings.partText('pad')]).toEqual([['KeyV'], '{"fire":["KeyV"]}', null]);
    expect([cloud.writes, d.sync.state.dirty]).toEqual([0, false]);
    d.name = 'Bo';
    await d.rest();
    expect(profile(cloud)).toEqual({ ...later, name: 'Bo', at: expect.any(Number) as number });
    d.settings.setKey('jump', 0, 'KeyJ');
    d.settings.setPlaces({ jump: { x: 5, y: 6, s: 1 } });
    await sent(d);
    expect(inCloud(cloud)).toMatchObject({
      look: later.settings.look, pad: later.settings.pad, keys: { by: 'x', v: { fire: ['KeyV'], jump: ['KeyJ', 'ArrowUp'], dance: ['KeyZ'] } }, touch: { v: { places: { horn: { x: 1, y: 2, s: 1 }, jump: { x: 5, y: 6, s: 1 } } } },
    });
    expect((inCloud(cloud).touch as { v: { places: Raw } }).v.places.fire).toBeUndefined();
    d.settings.reset('keys');
    await sent(d);
    expect((inCloud(cloud).keys as Raw).v).toEqual({ dance: ['KeyZ'] });
    const { writes } = cloud;
    await d.look();
    expect([cloud.writes, d.sync.state.dirty, d.settings.partText('keys')]).toEqual([writes, false, '{}']);
    // One that cannot be read at all is only replaced by a change made here.
    d.settings.setButton('fire', 0, 3);
    await sent(d);
    expect(inCloud(cloud).pad).toMatchObject({ v: { fire: [3] } });
  });
  it('nonsense in the account changes nothing here', async () => {
    for (const settings of ['x', 7, [], null, { keys: 1 }, { keys: { at: 'x', v: { fire: 'KeyV' } } }, { sound: { at: -1, v: { all: 'loud', wind: 900 } } }]) {
      const cloud = new MemoryCloud();
      put(cloud, { name: 'Ann', at: 5, settings });
      const d = await device(cloud);
      expect(d.settings.now.keys.fire).toEqual(['Space']);
      for (const x of Object.values(d.settings.now.sound)) expect(x).toBeLessThanOrEqual(1);
      d.settings.setKey('fire', 0, 'KeyB');
      await sent(d);
      expect([d.sync.state.status, d.sync.state.dirty, inCloud(cloud).keys]).toMatchObject(['synced', false, { v: { fire: ['KeyB'] } }]);
    }
  });
  it('a profile of a newer format is neither read nor written', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    put(cloud, { settings: { keys: { at: 9, v: { fire: ['KeyV'] } } } }, 2);
    d.settings.setSound('all', 0.5);
    d.campaign.saveDraft('s1m01', build(1));
    await sent(d);
    expect([d.settings.now.keys.fire, d.settings.now.sound.all, d.sync.state.dirty, cloud.docs('ann').profile!.v]).toEqual([['Space'], 0.5, true, 2]);
    expect(cloud.docs('ann').builds).toBeDefined();
  });
});

describe('the first time on a device', () => {
  it('a part that the account has counts, and one that it does not have goes there', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = new Device(cloud, null, 1_900_000_000_000);
    a.settings.setKey('fire', 0, 'KeyV');
    await sent(a);
    b.settings.setKey('fire', 0, 'KeyB');
    b.settings.setSound('all', 0.2);
    await b.signIn(ANN);
    expect([b.settings.now.keys.fire, b.settings.now.sound.all, b.sync.state.dirty]).toEqual([['KeyV'], 0.2, false]);
    await a.look();
    expect(texts(a)).toEqual(texts(b));
  });
  it('an account without any settings gets those of the device, and a device without any those of the account', async () => {
    const cloud = new MemoryCloud(), a = new Device(cloud);
    a.settings.setSound('all', 0.2);
    await a.signIn(ANN);
    const b = await device(cloud);
    expect([b.settings.now.sound.all, cloud.writes]).toEqual([0.2, 1]);
  });
  it('a lost answer makes nobody else of it: what was changed since then is a change', async () => {
    const cloud = new MemoryCloud(), b = new Device(cloud);
    b.settings.setSound('all', 0.2);
    b.service.saves.loseAnswer = true;
    await b.signIn(ANN);
    expect([b.sync.state.status, b.store.get(LEDGER_KEY)]).toEqual(['waiting', null]);
    b.settings.setSound('all', 0.3);
    b.service.saves.loseAnswer = false;
    await b.restart();
    expect([b.settings.now.sound.all, inCloud(cloud).sound, b.store.get(ASKED_KEY)]).toMatchObject([0.3, { v: { all: 0.3 } }, null]);
  });
});

describe('signing out, and somebody else', () => {
  it('takes them off the device, back to the defaults; signing in brings them back', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud), told: unknown[] = [];
    d.settings.subscribe(p => told.push(p));
    d.settings.setKey('fire', 0, 'KeyV');
    expect(await d.sync.signOut()).toEqual({ ok: true });
    expect([d.store.get(SETTINGS_KEY), d.settings.now.keys.fire, told.at(-1)]).toEqual([null, ['Space'], null]);
    await d.signIn(ANN);
    expect(d.settings.now.keys.fire).toEqual(['KeyV']);
  });
  it('without a network it says that they would be lost', async () => {
    const d = await device(new MemoryCloud());
    d.service.saves.online = false;
    d.settings.setKey('fire', 0, 'KeyV');
    expect(await d.sync.signOut()).toEqual({ ok: false, code: 'UNSYNCED', why: 'OFFLINE' });
    expect(await d.sync.signOut({ keep: true })).toEqual({ ok: true });
    expect([d.settings.now.keys.fire, d.store.get(LEDGER_KEY)]).toEqual([['KeyV'], null]);
  });
  it("another person's settings are replaced with the rest, and never mixed", async () => {
    const cloud = new MemoryCloud(), d = await device(cloud), ben = await device(cloud, BEN);
    d.settings.setKey('fire', 0, 'KeyV');
    d.settings.setSound('all', 0.1);
    await sent(d);
    d.service.signIn.become(null);
    ben.settings.setSound('all', 0.9);
    await sent(ben);
    await d.signIn(BEN);
    // Settings alone are nothing that could take the place of somebody's saves.
    expect([d.sync.state.status, await d.sync.replaceForeign()]).toEqual(['foreign', { ok: false, code: 'EMPTY' }]);
    expect(d.settings.now.keys.fire).toEqual(['KeyV']);
    ben.campaign.saveDesign(rig(1), 'Bens');
    await ben.rest();
    expect(await d.sync.replaceForeign()).toEqual({ ok: true });
    expect([d.settings.now.keys.fire, d.settings.now.sound.all]).toEqual([['Space'], 0.9]);
    expect(JSON.stringify(cloud.docs('ben'))).not.toContain('KeyV');
  });
  it('deleting the account leaves them here', async () => {
    const cloud = new MemoryCloud(), d = await device(cloud);
    d.settings.setKey('fire', 0, 'KeyV');
    await sent(d);
    expect(await d.sync.deleteAccount('google')).toEqual({ ok: true });
    expect([d.settings.now.keys.fire, cloud.players.size]).toEqual([['KeyV'], 0]);
  });
});

describe('a store that is full, a page that is closed, two tabs', () => {
  it('what the store does not take is no change by the player', async () => {
    for (const old of [false, true]) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
      if (old) { a.settings.setSound('all', 0.1); await sent(a); await b.look(); }
      b.store.full = (k): boolean => k === SETTINGS_KEY;
      a.settings.setSound('all', 0.2);
      await sent(a);
      await b.look();
      expect([old, b.sync.state.dirty]).toEqual([old, false]);
      await b.restart();
      a.settings.setSound('all', 0.3);
      await sent(a);
      b.clock.t += DAY;
      await b.look();
      b.store.full = (): boolean => false;
      await b.look();
      expect([old, b.settings.now.sound.all, inCloud(cloud).sound]).toMatchObject([old, 0.3, { v: { all: 0.3 } }]);
    }
  });
  it('a page that is closed after any of its writes invents no change', async () => {
    for (let left = 0; left < 8; left++) {
      const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
      a.settings.setSound('all', 0.1);
      await sent(a);
      await b.look();
      a.settings.setSound('all', 0.2);
      a.settings.setKey('fire', 0, 'KeyV');
      a.name = 'Ann';
      await sent(a);
      const open = b.service.saves.hold();
      void b.look();
      await settle();
      b.store.left = left;
      open();
      await settle();
      b.sync.stop();
      a.settings.setSound('all', 0.3);
      await sent(a);
      b.clock.t += DAY;
      await b.restart();
      expect([left, b.settings.now.sound.all, b.settings.now.keys.fire, b.name]).toEqual([left, 0.3, ['KeyV'], 'Ann']);
    }
  });
  it('what is changed during a request stays', async () => {
    const cloud = new MemoryCloud(), a = await device(cloud), b = await device(cloud);
    a.settings.setSound('all', 0.1);
    a.settings.setKey('fire', 0, 'KeyV');
    await sent(a);
    const open = b.service.saves.hold();
    void b.look();
    await settle();
    b.settings.setSound('all', 0.8);
    open();
    await settle();
    expect([b.settings.now.sound.all, b.settings.now.keys.fire]).toEqual([0.8, ['KeyV']]);
    await sent(b);
    await a.look();
    expect(a.settings.now.sound.all).toBe(0.8);
  });
  it('two tabs: one change, one request, and both show it', async () => {
    const cloud = new MemoryCloud(), pc = new Browser(cloud), other = await device(cloud), [a, b] = [pc.open(ANN), pc.open(ANN)];
    await pc.run(5000);
    const { asked } = pc;
    for (let i = 0; i < 20; i++) { a.settings.setSound('all', i / 100); await pc.run(100); }
    expect(b.settings.now.sound.all).toBe(0.19);
    await pc.run(3 * MIN);
    expect([pc.asked - asked, a.sync.state.dirty, b.sync.state.dirty]).toEqual([1, false, false]);
    const { events } = pc;
    await pc.run(MIN);
    expect(pc.events).toBe(events);
    await other.look();
    expect(other.settings.now.sound.all).toBe(0.19);
    // Signed out in one: the other forgets them, too.
    expect(await Promise.all([a.sync.signOut({ lose: true }), pc.run(2000)])).toEqual([{ ok: true }, undefined]);
    expect([b.settings.now.sound.all, pc.data.has(SETTINGS_KEY)]).toEqual([0.7, false]);
  });
});

it('a part comes back from the account as it was sent', async () => {
  const d = await device(new MemoryCloud());
  d.settings.setKey('fire', 1, 'KeyV');
  d.settings.setButton('fire', 1, 3);
  d.settings.setPlaces({ stick: { x: 100.4, y: -80, s: 1.234 } });
  d.settings.setSound('wind', 0.333);
  for (const p of PARTS) expect(tidyText(p, d.settings.partText(p)!)).toBe(d.settings.partText(p));
});
