// The player's account as the page uses it: when the service is loaded, what waits for the end of a battle, the name, and the question
// about somebody else's saves. What is synced, and how, is tested in src/account.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LEDGER_KEY } from '../../account/ledger';
import type { MemoryAccount } from '../../account/memoryCloud';
import { MemoryCloud, memoryAccount } from '../../account/memoryCloud';
import { NAME_KEY as SYNCED_NAME } from '../../account/sync';
import type { AccountService, Person } from '../../account/types';
import { gameRules } from '../../session/gameRules';
import { tick } from '../../online/__tests__/helpers';
import type { KeyStore } from '../../session/store';
import { memoryStore } from '../../session/store';
import { SettingsBook } from '../../settings';
import { StatsBook } from '../../stats';
import { ANCHOR, DIRT, addMission, jointKey } from '../../sim/index';
import type { BuildOp, MissionDef } from '../../sim/index';
import { piece, slab } from '../../sim/pieces';
import { NAME_KEY } from '../controller';
import type { AppWorld, Device } from './helpers';
import { device, run, until, world } from './helpers';

const ID = 's1m81';
beforeAll(() => {
  addMission({
    id: ID, title: 'Flat', hint: 'Over there.', map: { w: 1600, h: 800, pieces: [piece(DIRT, [0, 600, 1600, 600], [0, 800, 1600, 800], 0, 90), slab(ANCHOR, 0, 1600, 780, 20)] },
    seed: 5, wind: 0, light: 1, start: { x: 300, y: 500 }, rig: 'bare', money: 200, mats: ['timber'], parts: ['wheel'], secs: 10, foes: [], things: [],
    goal: { t: 'reach', zone: { x: 1300, y: 400, w: 200, h: 200 } }, cogs: [{ t: 'money', most: 100 }, { t: 'time', secs: 9 }, { t: 'time', secs: 1 }],
  } satisfies MissionDef);
});
const wheel = (x: number): BuildOp[] => [{ t: 'part', at: jointKey(x, 2), kind: 'wheel', facing: 0 }];

const WREN: Person = { uid: 'u-wren', name: 'Wren', email: 'wren@example.test', providers: ['google'] };
const HOBB: Person = { uid: 'u-hobb', name: 'Hobb', email: null, providers: ['github'] };

interface Page extends Device { w: AppWorld; service: MemoryAccount; loads: () => number; settle: (ms?: number) => Promise<void> }
/** A page on a device with this storage; `person` is signed in there. */
function page(cloud: MemoryCloud, o: { identity?: KeyStore; person?: Person | null; load?: () => Promise<AccountService> } = {}): Page {
  const w = world(), service = memoryAccount(cloud, o.person ?? null);
  service.signIn.people.google = WREN;
  service.signIn.people.github = HOBB;
  const load = vi.fn(o.load ?? ((): Promise<AccountService> => Promise.resolve(service)));
  const d = device(w, { rules: gameRules as never, missions: [ID, 's1m82'], identity: o.identity ?? memoryStore(), account: { load } });
  /** Lets so much time pass (none: only what is under way ends). */
  const settle = async (ms = 0): Promise<void> => {
    await tick();
    let over = ms === 0;
    if (!over) w.clock.setTimeout(() => { over = true; }, ms);
    while (!over) { w.clock.fireNext(); await tick(); }
    await tick();
  };
  return { ...d, w, service, loads: () => load.mock.calls.length, settle };
}
async function signedIn(cloud: MemoryCloud, identity: KeyStore = memoryStore()): Promise<Page> {
  const p = page(cloud, { identity });
  p.ctrl.openAccount();
  await p.settle();
  await p.ctrl.accounts!.sync.signIn('google');
  await p.settle();
  p.ctrl.closeAccount();
  expect(p.ctrl.accounts!.state.status).toBe('synced');
  return p;
}
const play = async (p: Page, build = wheel(2)): Promise<void> => {
  p.ctrl.openCampaign();
  await run(p.w, p.ctrl.playMission(ID));
  await until(p.w, () => p.ctrl.mission === ID && p.ctrl.mySeat === 0);
  await run(p.w, p.ctrl.setReady(true, { build, orders: [] }));
  await until(p.w, () => p.ctrl.room!.phase === 'battle');
  p.ctrl.firstMove();
};

describe('accounts on the page', () => {
  it('are not there without a project', () => {
    const { ctrl } = device(world());
    ctrl.openAccount();
    expect([ctrl.accounts, ctrl.state.accountOpen]).toEqual([null, false]);
  });
  it('and the synced name are about the same key', () => { expect(SYNCED_NAME).toBe(NAME_KEY); });
});

describe('the service', () => {
  it('is loaded when the panel opens, not before, for a player without an account', async () => {
    const p = page(new MemoryCloud());
    p.ctrl.accounts!.loadIfOurs();
    p.ctrl.setName('Wren');
    p.ctrl.pageVisibility(false);
    p.ctrl.networkChanged();
    await p.settle(60_000);
    expect([p.loads(), p.ctrl.accounts!.phase]).toEqual([0, 'idle']);
    p.ctrl.openAccount();
    expect(p.ctrl.accounts!.phase).toBe('loading');
    await p.settle();
    p.ctrl.openAccount();
    expect([p.loads(), p.ctrl.accounts!.phase, p.ctrl.accounts!.state.status]).toEqual([1, 'ready', 'out']);
  });

  it('is asked for its window within the click', async () => {
    const p = page(new MemoryCloud());
    p.ctrl.openAccount();
    await p.settle();
    void p.ctrl.accounts!.sync.signIn('google');
    expect(p.service.signIn.calls).toEqual(['prepare', 'signIn google']); // (the panel is open: the window was made ready)
    await p.settle();
    void p.ctrl.accounts!.sync.deleteAccount('google');
    expect(p.service.signIn.calls.at(-1)).toBe('confirm google');
  });

  it('says so when a click comes too early, and nothing breaks', async () => {
    const p = page(new MemoryCloud());
    expect(await p.ctrl.accounts!.sync.signIn('google')).toEqual({ ok: false, code: 'OFFLINE' });
  });

  it('is loaded by itself on a device that belongs to an account, again when the network is back', async () => {
    const cloud = new MemoryCloud(), identity = memoryStore();
    await signedIn(cloud, identity);
    const service = memoryAccount(cloud, WREN);
    const load = vi.fn((): Promise<AccountService> => Promise.resolve(service)).mockRejectedValueOnce(new Error('no network'));
    const p = page(cloud, { identity, load });
    expect([p.ctrl.accounts!.state.status, p.loads()]).toEqual(['unknown', 0]);
    p.ctrl.accounts!.loadIfOurs();
    await p.settle();
    expect([p.ctrl.accounts!.phase, p.ctrl.accounts!.state.status]).toEqual(['failed', 'unknown']);
    p.ctrl.networkChanged();
    await p.settle();
    expect([p.ctrl.accounts!.phase, p.ctrl.accounts!.state.status]).toEqual(['ready', 'synced']);
  });
});

describe('the name', () => {
  it('goes to the other device, and into the state there', async () => {
    const cloud = new MemoryCloud(), a = await signedIn(cloud), b = await signedIn(cloud);
    a.ctrl.setName('Wrenna');
    await a.settle(3000);
    b.ctrl.networkChanged();
    await b.settle();
    expect([b.ctrl.state.name, b.identity.get(NAME_KEY)]).toEqual(['Wrenna', 'Wrenna']);
  });
  it('is gone after signing out', async () => {
    const p = await signedIn(new MemoryCloud());
    p.ctrl.setName('Wren');
    await p.settle(3000);
    expect(await p.ctrl.accounts!.sync.signOut()).toEqual({ ok: true });
    expect([p.ctrl.state.name, p.identity.get(NAME_KEY), p.ctrl.accounts!.state.status]).toEqual(['', null, 'out']);
  });
  it('is taken over from another tab', async () => {
    const p = await signedIn(new MemoryCloud());
    p.identity.set(NAME_KEY, 'Other');
    p.ctrl.accounts!.storage(NAME_KEY);
    expect(p.ctrl.state.name).toBe('Other');
    p.ctrl.accounts!.storage('rrr.sound');
    expect(p.ctrl.state.name).toBe('Other');
  });
});

describe('during a battle', () => {
  it('nothing is synced; afterwards it is', async () => {
    const cloud = new MemoryCloud(), p = await signedIn(cloud), before = p.service.saves.asked;
    await play(p);
    await p.settle(4000);
    p.ctrl.networkChanged();
    await p.settle();
    expect([p.ctrl.room!.phase, p.service.saves.asked]).toEqual(['battle', before]);
    await until(p.w, () => p.ctrl.room!.phase === 'planning');
    await p.settle(3000);
    expect(p.service.saves.asked).toBeGreaterThan(before);
    expect(cloud.docs(WREN.uid).builds?.data).toContain(ID);
  });

  it('it is, once the page is hidden: there may be no later', async () => {
    const cloud = new MemoryCloud(), p = await signedIn(cloud);
    await play(p);
    p.ctrl.pageVisibility(true);
    await p.settle();
    expect(cloud.docs(WREN.uid).builds?.data).toContain(ID);
  });

  it('an answer on its way is taken in afterwards', async () => {
    const cloud = new MemoryCloud(), a = await signedIn(cloud), b = await signedIn(cloud);
    b.ctrl.setName('Wrenna');
    await b.settle(3000);
    const answer = a.service.saves.hold();
    a.ctrl.networkChanged();
    await a.settle();
    await play(a);
    answer();
    await a.settle();
    expect([a.ctrl.room!.phase, a.ctrl.state.name]).toEqual(['battle', '']);
    await until(a.w, () => a.ctrl.room!.phase === 'planning');
    await a.settle();
    expect(a.ctrl.state.name).toBe('Wrenna');
  });
});

it('the build of the mission in play waits until the player has left it', async () => {
  const cloud = new MemoryCloud(), a = await signedIn(cloud), b = await signedIn(cloud);
  a.ctrl.openCampaign();
  await run(a.w, a.ctrl.playMission(ID));
  await until(a.w, () => a.ctrl.mission === ID && a.ctrl.mySeat === 0);
  b.ctrl.campaign.saveDraft(ID, wheel(-2));
  await b.settle(61_000); // (last builds are sent once a minute at most)
  expect(cloud.docs(WREN.uid).builds?.data).toContain(ID);
  a.ctrl.networkChanged();
  await a.settle();
  expect(a.ctrl.campaign.mission(ID).build).toBeUndefined();
  a.ctrl.leave();
  await a.settle();
  expect(a.ctrl.campaign.mission(ID).build).toEqual(wheel(-2));
});

describe("somebody else's saves", () => {
  it('bring up the question once, but not in a room', async () => {
    const cloud = new MemoryCloud(), identity = memoryStore();
    await signedIn(cloud, identity);
    const p = page(cloud, { identity, person: HOBB });
    p.ctrl.openCampaign();
    await run(p.w, p.ctrl.playMission(ID));
    await until(p.w, () => p.ctrl.mission === ID && p.ctrl.mySeat === 0);
    p.ctrl.accounts!.loadIfOurs();
    await p.settle();
    expect([p.ctrl.accounts!.state.status, p.ctrl.state.accountOpen]).toEqual(['foreign', false]);
    p.ctrl.leave();
    expect(p.ctrl.state.accountOpen).toBe(true);
    // The Back of a phone closes it, and leads nowhere else.
    expect([p.ctrl.goBack(), p.ctrl.state.accountOpen, p.ctrl.screen]).toEqual([true, false, 'campaign']);
    p.ctrl.accounts!.sync.networkBack();
    await p.settle(60_000);
    expect(p.ctrl.state.accountOpen).toBe(false);
    p.ctrl.openAccount();
    expect(await p.ctrl.accounts!.sync.leaveForeign()).toEqual({ ok: true });
    expect([p.ctrl.accounts!.state.status, p.identity.get(LEDGER_KEY) === null]).toEqual(['expired', false]);
  });
});

describe('settings and statistics', () => {
  it('go from one page to the next with the account, and leave the device with it', async () => {
    const cloud = new MemoryCloud(), a = memoryStore(), b = memoryStore(), one = await signedIn(cloud, a), two = await signedIn(cloud, b);
    new SettingsBook(a).setKey('fire', 0, 'KeyV');
    new StatsBook(a).once(['r1'], { rounds: 1, shots: 3 });
    one.ctrl.accounts!.sync.hidden();
    await one.settle();
    two.w.clock.t += 60_000;
    two.ctrl.accounts!.sync.shown();
    await two.settle();
    expect([new SettingsBook(b).now.keys.fire, new StatsBook(b).totals.shots]).toEqual([['KeyV'], 3]);
    expect(await two.ctrl.accounts!.sync.signOut()).toEqual({ ok: true });
    expect([new SettingsBook(b).partText('keys'), new StatsBook(b).empty]).toEqual([null, true]);
  });
});
