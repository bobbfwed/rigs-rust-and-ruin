import { describe, expect, it } from 'vitest';
import type { MemoryAccount } from '../../account/memoryCloud';
import { MemoryCloud, memoryAccount } from '../../account/memoryCloud';
import type { Person } from '../../account/types';
import { FIND_MOST } from '../../account/types';
import { JoinError } from '../../net/conn';
import { REMOVED_PUBLIC_TEXT } from '../../online/onlineRoom';
import type { KeyStore } from '../../session/store';
import { memoryStore } from '../../session/store';
import { NO_RELAY_TEXT, ROOM_GONE_TEXT } from '../controller';
import { IDLE_MS, LISTED_KEY, LOOKS_MOST, LOOK_FOR_MS, LOOK_MS, PUT_GAP_MS, REFUSED_MS, RETRY_MS, SIGN_MS, SLOW_LOOK_MS, STALE_MS } from '../publicList';
import type { AppWorld, Device } from './helpers';
import { device, run, until, world } from './helpers';

const person = (uid: string): Person => ({ uid, name: uid, email: null, providers: ['google'] });

interface Page extends Device { service: MemoryAccount }
interface Table { w: AppWorld; cloud: MemoryCloud; page: (name: string, uid: string | null, o?: Parameters<typeof device>[1]) => Page; wait: (ms: number) => Promise<void> }

function table(): Table {
  const w = world(), cloud = new MemoryCloud();
  cloud.now = (): number => w.clock.now();
  const wait = async (ms: number): Promise<void> => { const end = w.clock.now() + ms; await run(w, new Promise<void>(r => { w.clock.setTimeout(r, end - w.clock.now()); })); };
  return {
    w, cloud, wait,
    page: (name, uid, o = {}): Page => {
      const service = memoryAccount(cloud, uid === null ? null : person(uid));
      return { ...device(w, { name, account: { load: () => Promise.resolve(service) }, ...o }), service };
    },
  };
}
/** A host with a public room, once it stands in the list. */
async function hosting(t: Table, name = 'Ann', uid = 'ann', o: Parameters<typeof device>[1] = {}): Promise<Page> {
  const p = t.page(name, uid, o);
  p.ctrl.openPublic();
  await t.wait(100);
  await run(t.w, p.ctrl.hostPublic());
  await t.wait(100);
  return p;
}
const code = (p: Page): string => p.ctrl.state.online!.code;

describe('a public room in the list', () => {
  it('is there with what others need to know, and another page finds and joins it', async () => {
    const t = table(), ann = await hosting(t);
    expect(ann.asked).toEqual(['public']);
    expect(ann.ctrl.isPublic).toBe(true);
    expect(ann.ctrl.listing!.state).toBe('listed');
    const { settings, seats } = ann.ctrl.room!;
    expect(t.cloud.rooms.get('ann')!.data).toEqual({ code: code(ann), host: 'Ann', app: 'test', map: settings.map, live: settings.live, teams: settings.teams, gravity: 'normal', payout: 1, seats: seats.length, taken: 1 });
    const bob = t.page('Bob', null);
    bob.ctrl.openPublic();
    await t.wait(100);
    expect(bob.ctrl.found!.rooms.map(r => r.host)).toEqual(['Ann']);
    await run(t.w, bob.ctrl.joinPublic(bob.ctrl.found!.rooms[0]!.code));
    expect(bob.asked).toEqual(['public']);
    expect(bob.ctrl.screen).toBe('lobby');
    expect(bob.ctrl.isPublic).toBe(true);
    await t.wait(PUT_GAP_MS + 100);
    expect(t.cloud.rooms.get('ann')!.data).toMatchObject({ taken: 2 });
  });

  it('gives a sign of life, and nothing else is written while nothing changes', async () => {
    const t = table(), ann = await hosting(t), first = t.cloud.rooms.get('ann')!.at;
    const puts = (): number => ann.service.rooms.calls.filter(c => c === 'put').length;
    expect(puts()).toBe(1);
    await t.wait(SIGN_MS - 1000);
    expect(puts()).toBe(1);
    await t.wait(2000);
    expect(puts()).toBe(2);
    expect(t.cloud.rooms.get('ann')!.at).toBeGreaterThan(first);
  });

  it('goes out when it is full, comes back with a free seat, and goes out for good when it starts', async () => {
    const t = table(), ann = await hosting(t);
    await run(t.w, ann.ctrl.configure({ playerCount: 2, planMs: 0 }));
    const bob = t.page('Bob', null);
    await run(t.w, bob.ctrl.joinPublic(code(ann)));
    await t.wait(PUT_GAP_MS + 100);
    expect(t.cloud.rooms.size).toBe(0);
    expect(ann.ctrl.listing!.state).toBe('full');
    bob.ctrl.leave();
    await t.wait(PUT_GAP_MS + 100);
    expect(t.cloud.rooms.size).toBe(1);
    await run(t.w, bob.ctrl.joinPublic(code(ann)));
    for (const p of [ann, bob]) await run(t.w, p.ctrl.setReady(true));
    expect(await run(t.w, ann.ctrl.start())).toBe(true);
    await t.wait(SIGN_MS + 1000);
    expect(t.cloud.rooms.size).toBe(0);
    expect(ann.ctrl.listing!.state).toBeNull();
  });

  it('goes out when the host leaves or the page goes away, and what was left behind is cleared up later', async () => {
    const t = table(), ann = await hosting(t);
    ann.ctrl.pageLeaving(true);
    await t.wait(10);
    expect(t.cloud.rooms.size).toBe(0);
    ann.ctrl.pageLeaving(false);
    await t.wait(PUT_GAP_MS + 100);
    expect(t.cloud.rooms.size).toBe(1);
    ann.ctrl.leave();
    await t.wait(100);
    expect(t.cloud.rooms.size).toBe(0);
    expect(ann.identity.get(LISTED_KEY)).toBeNull();

    // A page that went without a word: its next one takes the room out, but not while it may still be there in another tab.
    const identity: KeyStore = memoryStore();
    const cat = await hosting(t, 'Cat', 'cat', { identity });
    const kept = t.cloud.rooms.get('cat')!, mark = identity.get(LISTED_KEY)!;
    cat.ctrl.leave();
    await t.wait(100);
    t.cloud.rooms.set('cat', kept);
    identity.set(LISTED_KEY, mark);
    const soon = t.page('Cat', 'cat', { identity });
    soon.ctrl.openPublic();
    await t.wait(1000);
    expect(t.cloud.rooms.has('cat')).toBe(true);
    await t.wait(STALE_MS);
    const later = t.page('Cat', 'cat', { identity });
    later.ctrl.openPublic();
    await t.wait(1000);
    expect(t.cloud.rooms.has('cat')).toBe(false);
  });

  it('needs an account to be hosted, and goes on unlisted with a new host who has none', async () => {
    const t = table(), eve = t.page('Eve', null);
    eve.ctrl.openPublic();
    await t.wait(100);
    await run(t.w, eve.ctrl.hostPublic());
    expect(eve.ctrl.state.accountOpen).toBe(true);
    expect(eve.ctrl.room).toBeNull();

    const ann = await hosting(t), bob = t.page('Bob', null);
    await run(t.w, bob.ctrl.joinPublic(code(ann)));
    ann.ctrl.leave();
    await until(t.w, () => bob.ctrl.isHost && bob.ctrl.state.online?.status === 'online');
    await t.wait(SIGN_MS);
    expect(bob.ctrl.isPublic).toBe(true);
    expect(new Set(bob.asked)).toEqual(new Set(['public']));
    expect(bob.ctrl.listing!.state).toBe('signed-out');
    expect(t.cloud.rooms.size).toBe(0);
    // Signed in after all: now it can be found.
    bob.ctrl.openAccount();
    await t.wait(100);
    bob.service.signIn.become(person('bob'));
    await t.wait(1000);
    expect(bob.ctrl.listing!.state).toBe('listed');
    expect(t.cloud.rooms.get('bob')!.data).toMatchObject({ host: 'Bob' });
  });

  it('says that it is not listed while the service refuses, and tries again later', async () => {
    const t = table(), ann = t.page('Ann', 'ann');
    ann.ctrl.openPublic();
    await t.wait(100);
    ann.service.rooms.fail = 'DENIED';
    await run(t.w, ann.ctrl.hostPublic());
    await t.wait(100);
    expect(ann.ctrl.screen).toBe('lobby');
    expect([ann.ctrl.listing!.state, ann.ctrl.listing!.error]).toEqual(['failed', 'DENIED']);
    const puts = (): number => ann.service.rooms.calls.filter(c => c === 'put').length;
    await t.wait(REFUSED_MS - 5000);
    expect(puts()).toBe(1);
    ann.service.rooms.fail = 'OFFLINE';
    await t.wait(10_000);
    expect(puts()).toBe(2);
    ann.service.rooms.fail = null;
    await t.wait(RETRY_MS + 100);
    expect(ann.ctrl.listing!.state).toBe('listed');
  });
});

describe('how often a room is written down', () => {
  const calls = (p: Page, what: string): number => p.service.rooms.calls.filter(c => c === what).length;

  it('is limited also when it fills and empties all the time', async () => {
    const t = table(), ann = await hosting(t);
    await run(t.w, ann.ctrl.configure({ playerCount: 2, planMs: 0 }));
    await t.wait(PUT_GAP_MS + 100);
    const before = calls(ann, 'put') + calls(ann, 'remove'), t0 = t.w.clock.now();
    while (t.w.clock.now() - t0 < 60_000) {
      await run(t.w, ann.ctrl.seatToBot(1));
      await t.wait(500);
      await run(t.w, ann.ctrl.openSeat(1));
      await t.wait(500);
    }
    expect(calls(ann, 'put') + calls(ann, 'remove') - before).toBeLessThanOrEqual(2 * (60_000 / PUT_GAP_MS + 1));
    await t.wait(PUT_GAP_MS + 100);
    expect(ann.ctrl.listing!.state).toBe('listed');
  });

  it('a refusal or a used-up limit is waited out, also when the room was full meanwhile or is another one', async () => {
    for (const why of ['FULL', 'DENIED'] as const) {
      const t = table(), ann = await hosting(t);
      await run(t.w, ann.ctrl.configure({ playerCount: 2, planMs: 0 }));
      ann.service.rooms.fail = why;
      await t.wait(PUT_GAP_MS + 100);
      expect(ann.ctrl.listing!).toMatchObject({ state: 'failed', error: why });
      const before = calls(ann, 'put');
      for (let i = 0; i < 5; i++) {
        // (To take something out has a limit of its own and may work all the while: that does not end the wait.)
        ann.service.rooms.fail = null;
        await run(t.w, ann.ctrl.seatToBot(1));
        await t.wait(PUT_GAP_MS);
        ann.service.rooms.fail = why;
        await run(t.w, ann.ctrl.openSeat(1));
        await t.wait(PUT_GAP_MS);
      }
      ann.ctrl.leave();
      ann.ctrl.openPublic();
      await run(t.w, ann.ctrl.hostPublic());
      await t.wait(PUT_GAP_MS + 100);
      expect(calls(ann, 'put')).toBe(before);
      expect(ann.ctrl.listing!).toMatchObject({ state: 'failed', error: why });
      ann.service.rooms.fail = null;
      await t.wait(REFUSED_MS);
      expect(ann.ctrl.listing!.state).toBe('listed');
    }
  });

  it('ends when nothing has changed for an hour, until the host presses the button', async () => {
    const t = table(), ann = await hosting(t);
    // (In steps: the tests' clock allows half an hour at a time.)
    const wait = async (ms: number): Promise<void> => { for (let left = ms; left > 0; left -= IDLE_MS / 4) await t.wait(Math.min(left, IDLE_MS / 4)); };
    await wait(IDLE_MS / 2);
    await run(t.w, ann.ctrl.configure({ live: !ann.ctrl.room!.settings.live })); // (somebody is there)
    await wait(IDLE_MS - 1000);
    expect(ann.ctrl.listing!.state).toBe('listed');
    await t.wait(2000);
    expect(ann.ctrl.listing!.state).toBe('idle');
    expect(t.cloud.rooms.size).toBe(0);
    const before = ann.service.rooms.calls.length;
    await wait(4 * IDLE_MS);
    expect(ann.service.rooms.calls.length).toBe(before);
    ann.ctrl.listAgain();
    await t.wait(100);
    expect(ann.ctrl.listing!.state).toBe('listed');
    expect(t.cloud.rooms.size).toBe(1);
    await wait(IDLE_MS + 1000);
    expect(ann.ctrl.listing!.state).toBe('idle');
  });
});

describe('looking at the list', () => {
  it('asks only while it is on the screen and the page can be seen, and not for ever', async () => {
    const t = table(), bob = t.page('Bob', null), asked = (): number => bob.service.rooms.calls.length;
    await t.wait(60_000);
    expect(asked()).toBe(0);
    bob.ctrl.openPublic();
    await t.wait(100);
    expect(asked()).toBe(1);
    bob.ctrl.refreshPublic(); // (pressed too soon after)
    await t.wait(LOOK_MS);
    expect(asked()).toBe(2);
    bob.ctrl.pageVisibility(true);
    await t.wait(LOOK_MS * 5);
    expect(asked()).toBe(2);
    bob.ctrl.pageVisibility(false);
    await t.wait(100);
    expect(asked()).toBe(3);
    bob.ctrl.closePublic();
    await t.wait(1000);
    bob.ctrl.openPublic(); // (in again at once: what was found still stands)
    await t.wait(1000);
    expect(asked()).toBe(3);
  });

  it('asks less often after five minutes and not at all after an hour, until somebody presses the button', async () => {
    const t = table(), bob = t.page('Bob', null), asked = (): number => bob.service.rooms.calls.length;
    const quick = LOOK_MS * LOOKS_MOST, slow = Math.floor((LOOK_FOR_MS - LOOK_MS * (LOOKS_MOST - 1)) / SLOW_LOOK_MS);
    // (In steps: the tests' clock allows half an hour at a time.)
    const wait = async (ms: number): Promise<void> => { for (let left = ms; left > 0; left -= LOOK_FOR_MS / 4) await t.wait(Math.min(left, LOOK_FOR_MS / 4)); };
    bob.ctrl.openPublic();
    await t.wait(quick - 1000);
    expect(asked()).toBe(LOOKS_MOST);
    await t.wait(SLOW_LOOK_MS * 2);
    expect(asked()).toBe(LOOKS_MOST + 2);
    expect(bob.ctrl.found!.resting).toBe(false);
    await wait(LOOK_FOR_MS);
    expect(asked()).toBe(LOOKS_MOST + slow);
    expect(bob.ctrl.found!.resting).toBe(true);
    bob.ctrl.refreshPublic();
    await t.wait(LOOK_MS + 1000);
    expect(asked()).toBe(LOOKS_MOST + slow + 2);
    expect(bob.ctrl.found!.resting).toBe(false);
  });

  it('leaves a room that is shown where it is when the list comes anew', async () => {
    const t = table(), ann = await hosting(t);
    await t.wait(1000);
    const dan = await hosting(t, 'Dan', 'dan'), bob = t.page('Bob', null), hosts = (): string[] => bob.ctrl.found!.rooms.map(r => r.host);
    bob.ctrl.openPublic();
    await t.wait(100);
    expect(hosts()).toEqual(['Dan', 'Ann']);
    await run(t.w, ann.ctrl.configure({ live: !ann.ctrl.room!.settings.live })); // (now hers is the newest sign of life)
    await hosting(t, 'Fay', 'fay');
    await t.wait(LOOK_MS + PUT_GAP_MS);
    expect(hosts()).toEqual(['Dan', 'Ann', 'Fay']);
    dan.ctrl.leave();
    await t.wait(LOOK_MS + PUT_GAP_MS);
    expect(hosts()).toEqual(['Ann', 'Fay']);
  });

  it('leaves out what is stale, full or nonsense, and counts rooms of another version', async () => {
    const t = table(), ann = await hosting(t), old = await hosting(t, 'Old', 'old', { app: 'another' }), base = t.cloud.rooms.get('ann')!;
    void old;
    t.cloud.rooms.set('gone', { data: { ...(base.data as object), code: 'GGGGG' }, at: t.w.clock.now() - STALE_MS - 1 });
    t.cloud.rooms.set('full', { data: { ...(base.data as object), code: 'FFFFF', taken: 8, seats: 8 }, at: t.w.clock.now() });
    t.cloud.rooms.set('odd', { data: { code: '<b>', host: 5 }, at: t.w.clock.now() });
    const bob = t.page('Bob', null);
    bob.ctrl.openPublic();
    await t.wait(100);
    expect(bob.ctrl.found!.rooms.map(r => r.code)).toEqual([code(ann)]);
    expect(bob.ctrl.found!.others).toBe(1);
  });

  it('a false entry with the code of a room does not hide that room, whatever version it names', async () => {
    const t = table(), ann = await hosting(t), base = t.cloud.rooms.get('ann')!;
    const bob = t.page('Bob', null), seen = async (): Promise<string[]> => { await t.wait(LOOK_MS + 100); return bob.ctrl.found!.rooms.map(r => `${r.code} ${r.host}`).sort(); };
    bob.ctrl.openPublic();
    t.cloud.rooms.set('false', { data: { ...(base.data as object), app: 'another', host: 'Eve' }, at: t.w.clock.now() + LOOK_MS });
    expect(await seen()).toEqual([`${code(ann)} Ann`]);
    expect(bob.ctrl.found!.others).toBe(0);
    t.cloud.rooms.set('false', { data: { ...(base.data as object), host: 'Eve' }, at: t.w.clock.now() + LOOK_MS });
    expect(await seen()).toEqual([`${code(ann)} Ann`, `${code(ann)} Eve`]);
  });

  it('takes a limited number at a time', async () => {
    const t = table();
    for (let i = 0; i < FIND_MOST + 9; i++) t.cloud.rooms.set(`u${i}`, { data: {}, at: t.w.clock.now() });
    expect(await memoryAccount(t.cloud, null).rooms.find(0)).toHaveLength(FIND_MOST);
  });

  it('says so when the limit is used up or the rules are missing, and rooms with a code go on working', async () => {
    for (const why of ['FULL', 'DENIED'] as const) {
      const t = table(), bob = t.page('Bob', null);
      bob.service.rooms.fail = why;
      bob.ctrl.openPublic();
      await t.wait(LOOK_MS * 5);
      expect(bob.ctrl.found).toMatchObject({ error: why, known: true, resting: true });
      expect(bob.service.rooms.calls).toHaveLength(1); // (not asked again by itself)
      bob.service.rooms.fail = null;
      bob.ctrl.refreshPublic();
      await t.wait(100);
      expect(bob.ctrl.found!.error).toBeNull();
      bob.ctrl.closePublic();
      await run(t.w, bob.ctrl.host());
      expect(bob.ctrl.screen).toBe('lobby');
      expect(bob.ctrl.isPublic).toBe(false);
      expect(bob.asked).toEqual(['internet']);
      expect(bob.ctrl.listing!.state).toBeNull();
    }
  });

  it('uses the time of a server, so that a wrong clock on the device does no harm', async () => {
    const t = table(), ann = await hosting(t);
    const bob = t.page('Bob', null, {});
    t.cloud.rooms.set('ann', { ...t.cloud.rooms.get('ann')!, at: 5_000_000_000 });
    const far = device(t.w, { name: 'Far', account: { load: () => Promise.resolve(bob.service) }, serverNow: () => Promise.resolve(5_000_010_000) });
    far.ctrl.openPublic();
    await t.wait(100);
    expect(far.ctrl.found!.rooms.map(r => r.code)).toEqual([code(ann)]);
  });
});

describe('getting into a public room', () => {
  it('works from an invite link without an account or the list', async () => {
    const t = table(), ann = await hosting(t);
    await ann.ctrl.copyInvite();
    expect(ann.copied).toEqual([`https://example.test/rigs/?open=${code(ann)}`]);
    const bob = t.page('Bob', null, { search: `?open=${code(ann)}` });
    expect(bob.ctrl.screen).toBe('public');
    await t.wait(1000);
    expect(bob.ctrl.accounts!.phase).toBe('idle'); // (nothing was downloaded)
    await run(t.w, bob.ctrl.joinPublic(bob.ctrl.state.invite!));
    expect(bob.ctrl.screen).toBe('lobby');
    expect(bob.asked).toEqual(['public']);
    // The same link in the field for codes leads to the same place.
    const cat = t.page('Cat', null);
    expect(cat.ctrl.setJoinCode(ann.copied[0]!)).toBe('');
    expect([cat.ctrl.screen, cat.ctrl.state.invite]).toEqual(['public', code(ann)]);
    expect(cat.ctrl.goBack()).toBe(true);
    expect(cat.ctrl.screen).toBe('menu');
  });

  it('offers a room with a code when the relay does not answer, and never tries another way', async () => {
    const t = table(), bob = t.page('Bob', 'bob', { transport: () => ({ host: () => Promise.reject(new JoinError('no-relay', '')), join: () => Promise.reject(new JoinError('no-relay', '')) }) as never });
    bob.ctrl.openPublic();
    await t.wait(100);
    for (const go of [(): Promise<void> => bob.ctrl.hostPublic(), (): Promise<void> => bob.ctrl.joinPublic('ABCDE')]) {
      await run(t.w, go());
      expect(bob.ctrl.state).toMatchObject({ error: NO_RELAY_TEXT, relayDown: true, busy: null });
    }
    expect(bob.asked).toEqual(['public', 'public']);
  });

  it('says so when the room is gone, and looks at the list again', async () => {
    const t = table(), ann = await hosting(t), bob = t.page('Bob', null);
    bob.ctrl.openPublic();
    await t.wait(100);
    const old = bob.ctrl.found!.rooms[0]!.code;
    ann.ctrl.leave();
    await t.wait(5000);
    expect(bob.ctrl.found!.rooms).toHaveLength(1); // (the list on the screen is old)
    await run(t.w, bob.ctrl.joinPublic(old));
    expect(bob.ctrl.state).toMatchObject({ error: ROOM_GONE_TEXT, relayDown: false });
    await t.wait(100);
    expect(bob.ctrl.found!.rooms).toEqual([]);
  });

  it('goes on under its old code when somebody hosts it from their copy, so that the others get their seats back', async () => {
    const t = table(), ann = await hosting(t), bob = t.page('Bob', null), cat = t.page('Cat', null), old = code(ann);
    for (const p of [bob, cat]) await run(t.w, p.ctrl.joinPublic(old));
    for (const p of [ann, bob, cat]) for (const x of p.transports) if (p !== cat) t.w.hub.kill(x);
    ann.ctrl.leave();
    bob.ctrl.leave();
    await run(t.w, cat.ctrl.hostFromMyCopy());
    expect(cat.ctrl.isPublic).toBe(true);
    expect(code(cat)).toBe(old);
    const back = t.page('Bobby', null, { identity: bob.identity });
    await run(t.w, back.ctrl.joinPublic(old));
    expect(back.ctrl.mySeat).toBe(1);
  });

  it('is over for a player whom the host has removed', async () => {
    const t = table(), ann = await hosting(t), bob = t.page('Bob', null);
    await run(t.w, bob.ctrl.joinPublic(code(ann)));
    await run(t.w, ann.ctrl.kick(1));
    await until(t.w, () => bob.ctrl.banner?.kind === 'closed');
    expect(bob.ctrl.banner).toEqual({ kind: 'closed', text: REMOVED_PUBLIC_TEXT, actions: ['menu'] });
    const old = code(ann);
    bob.ctrl.leave();
    await run(t.w, bob.ctrl.joinPublic(old));
    expect(bob.ctrl.room).toBeNull();
    expect(bob.ctrl.state.error).toBe(REMOVED_PUBLIC_TEXT);
  });

  it('allows phrases there, and typed text only in a room with a code', async () => {
    const t = table(), ann = await hosting(t);
    expect(ann.ctrl.sendChat('hello')).toBe('empty');
    expect(ann.ctrl.say('e-up')).not.toBe('empty');
    await t.wait(1000);
    expect(ann.ctrl.room!.chat.map(c => c.say)).toEqual(['e-up']);
    ann.ctrl.leave();
    await run(t.w, ann.ctrl.host());
    expect(ann.ctrl.say('e-up')).toBe('empty');
  });
});
