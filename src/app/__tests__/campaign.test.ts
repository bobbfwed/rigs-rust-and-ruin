// Missions on the page, without the page: the list, a try that wins, one that is given up, the next mission, and what is kept.

import { beforeAll, describe, expect, it } from 'vitest';
import { CAMPAIGN_KEY } from '../../campaign';
import { gameRules } from '../../session/gameRules';
import { memoryStore } from '../../session/store';
import type { KeyStore } from '../../session/store';
import { acceptRoom } from '../../session/acceptRoom';
import { ANCHOR, DIRT, addMission, jointKey as k } from '../../sim/index';
import type { BuildOp, MissionDef } from '../../sim/index';
import { piece, slab } from '../../sim/pieces';
import { SOLO_KEY } from '../soloSave';
import type { AppWorld, Device } from './helpers';
import { device, run, until, world } from './helpers';

const IDS = ['s1m91', 's1m92', 's1m93', 's2m91'];
const WHEELS: BuildOp[] = [2, -2].map((x): BuildOp => ({ t: 'part', at: k(x, 2), kind: 'wheel', facing: 0 }));
/** Flat land, a flag 300 further on, ten seconds. */
const plain = (id: string, foes: MissionDef['foes'] = []): MissionDef => ({
  id, title: id, hint: 'Over there.', map: { w: 1600, h: 800, pieces: [piece(DIRT, [0, 600, 1600, 600], [0, 800, 1600, 800], 0, 90), slab(ANCHOR, 0, 1600, 780, 20)] },
  seed: 5, wind: 0, light: 1, start: { x: 300, y: 500 }, rig: 'bare', money: 200, mats: ['timber'], parts: ['wheel'], secs: 10, foes, things: [],
  goal: { t: 'reach', zone: { x: 560, y: 400, w: 300, h: 200 } }, cogs: [{ t: 'money', most: 100 }, { t: 'time', secs: 9 }, { t: 'time', secs: 1 }],
});
beforeAll(() => { for (const id of IDS) addMission(plain(id, id === 's1m92' ? [{ name: 'Post', rig: { beams: [], parts: [] }, x: 1300, y: 500, mind: { t: 'idle' }, hits: 5 }] : [])); });

const make = (o: Parameters<typeof device>[1] = {}, identity: KeyStore = memoryStore()): { w: AppWorld; a: Device } => { const w = world(); return { w, a: device(w, { rules: gameRules as never, missions: IDS, identity, ...o }) }; };
async function open(w: AppWorld, a: Device, id: string): Promise<void> { a.ctrl.openCampaign(); await run(w, a.ctrl.playMission(id)); await until(w, () => a.ctrl.mission === id && a.ctrl.mySeat === 0); }
/** What the battle screen does after every tick. */
function counting(a: Device): void { const { runner } = a.ctrl.state.online!; runner.onTick = (): void => a.ctrl.stats.tick(runner.battle); }
async function go(w: AppWorld, a: Device, build: BuildOp[] = WHEELS): Promise<void> {
  await run(w, a.ctrl.setReady(true, { build, orders: [] }));
  await until(w, () => a.ctrl.room!.phase === 'battle');
  a.ctrl.firstMove();
  await until(w, () => a.ctrl.state.online!.runner.ticks > 10);
}
const over = (w: AppWorld, a: Device): Promise<void> => until(w, () => a.ctrl.room!.phase === 'planning');

describe('a mission', () => {
  it('is played alone, without a name, a lobby or a limit; the foes are named as the mission says', async () => {
    const { w, a } = make();
    a.ctrl.openCampaign();
    expect(a.ctrl.screen).toBe('campaign');
    await open(w, a, 's1m92');
    expect(a.ctrl.screen).toBe('game');
    expect(a.ctrl.room).toMatchObject({ phase: 'planning', deadline: null, match: { mission: 's1m92', round: 1 } });
    expect(a.ctrl.room!.seats.map(s => [s.name, s.kind])).toEqual([['You', 'human'], ['Post', 'bot']]);
    expect([a.ctrl.state.solo, a.ctrl.chatAvailable, a.ctrl.state.error, a.ctrl.state.notice]).toEqual([true, false, null, null]);
    a.ctrl.leave();
    expect([a.ctrl.screen, a.ctrl.mission]).toEqual(['campaign', null]);
    a.ctrl.closeCampaign();
    expect(a.ctrl.screen).toBe('menu');
  });

  it('stands still until the player does something, and then has its full time', async () => {
    const { w, a } = make();
    await open(w, a, 's1m92');
    await run(w, a.ctrl.setReady(true, { build: WHEELS, orders: [] }));
    await until(w, () => a.ctrl.room!.phase === 'battle');
    const runner = a.ctrl.state.online!.runner;
    let minute = false;
    w.clock.setTimeout(() => { minute = true; }, 60_000);
    await until(w, () => minute);
    expect([a.ctrl.waits, a.ctrl.paused, runner.running, runner.ticks]).toEqual([true, false, true, 0]);
    // (Hidden and shown again meanwhile: it still waits, and nobody has to press Resume.)
    a.ctrl.pageVisibility(true); a.ctrl.pageVisibility(false);
    expect([a.ctrl.waits, a.ctrl.paused]).toEqual([true, false]);
    a.ctrl.firstMove();
    a.ctrl.live({ t: 'drive', dir: 1 });
    await until(w, () => !a.ctrl.waits && runner.ticks > 0);
    await over(w, a);
    // The act counted from the very start, and the time before it was none.
    expect(a.ctrl.tried!.result.won).toBe(true);
    expect(a.ctrl.tried!.result.ticks).toBeLessThan(600);
    // The next try waits again.
    await run(w, a.ctrl.setReady(true, { build: WHEELS, orders: [] }));
    await until(w, () => a.ctrl.room!.phase === 'battle');
    expect(a.ctrl.waits).toBe(true);
    expect(a.ctrl.retryMission()).toBe(true);
    await over(w, a);
    expect(a.ctrl.waits).toBe(false);
  });

  it('that is won is written down once, and the next one begins in the same room', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    counting(a);
    await go(w, a);
    a.ctrl.live({ t: 'drive', dir: 1 });
    await over(w, a);
    expect(a.ctrl.tried).toMatchObject({ id: 's1m91', round: 2, cogs: 0b0111, result: { won: true, spent: 80 }, recorded: { first: true, fresh: [true, true, true, false] } });
    expect(a.ctrl.campaign.mission('s1m91')).toMatchObject({ cogs: 0b0111, tries: 1, fails: 0, build: WHEELS });
    a.ctrl.notify('something else happens');
    expect(a.ctrl.campaign.mission('s1m91').tries).toBe(1);
    expect(a.ctrl.stats.book.totals).toMatchObject({ tries: 1, missionWon: 1, cogs: 3 });
    const room = a.ctrl.state.online;
    await run(w, a.ctrl.playMission('s1m92'));
    await until(w, () => a.ctrl.mission === 's1m92');
    expect(a.ctrl.state.online).toBe(room);
    expect(a.ctrl.room).toMatchObject({ phase: 'planning', match: { mission: 's1m92' }, seats: [{ name: 'You' }, { name: 'Post' }] });
    expect(a.ctrl.tried).toBeNull();
    // And it can be fought at once.
    await go(w, a, []);
  });

  it('is given up in the middle with one call: the same world again, counted as a lost try', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    const before = a.ctrl.room!.match!;
    // (Whoever wants to drive on at once has to know whether there is a next try.)
    expect(a.ctrl.retryMission()).toBe(false);
    await go(w, a);
    expect(a.ctrl.retryMission()).toBe(true);
    await over(w, a);
    // (After a moment only it was no try.)
    expect(a.ctrl.campaign.mission('s1m91').tries).toBe(0);
    await go(w, a);
    await until(w, () => a.ctrl.state.online!.runner.ticks > 150);
    a.ctrl.retryMission();
    await over(w, a);
    expect(a.ctrl.campaign.mission('s1m91')).toMatchObject({ cogs: 0, tries: 1, fails: 1, build: WHEELS });
    expect(a.ctrl.room!.match).toEqual({ ...before, round: 3 });
    expect(a.ctrl.state.online!.runner.running).toBe(false);
    // Nothing of the old battle comes after it, and the next try runs from its beginning.
    await go(w, a);
    expect(a.ctrl.state.online!.runner.ticks).toBeLessThan(60);
    await over(w, a);
    expect(a.ctrl.tried).toMatchObject({ round: 4, result: { won: false, why: 'time' } });
    expect(a.ctrl.campaign.mission('s1m91').fails).toBe(2);
  });

  it('won and then given up is won all the same', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    await go(w, a);
    a.ctrl.live({ t: 'drive', dir: 1 });
    await until(w, () => (a.ctrl.state.online!.runner.battle as { mission?: { won: boolean } } | null)?.mission?.won === true);
    expect(a.ctrl.retryMission()).toBe(false);
    await over(w, a);
    expect(a.ctrl.tried?.result.won).toBe(true);
    expect(a.ctrl.campaign.mission('s1m91').tries).toBe(1);
  });

  it('keeps what is built as it is built, and the kept solo match stays as it is', async () => {
    const identity = memoryStore();
    identity.set(SOLO_KEY, 'whatever is there');
    const { w, a } = make({}, identity);
    // (That one was of no use and is gone; from here on nothing may be written there.)
    identity.set(SOLO_KEY, 'a match');
    await open(w, a, 's1m91');
    a.ctrl.setDraft({ build: WHEELS, orders: [] });
    await go(w, a);
    a.ctrl.pageVisibility(true);
    a.ctrl.pageLeaving(true);
    expect(identity.get(SOLO_KEY)).toBe('a match');
    const { a: b } = make({}, identity);
    expect(b.ctrl.campaign.mission('s1m91').build).toEqual(WHEELS);
    a.ctrl.leave();
    expect(a.ctrl.screen).toBe('campaign');
  });

  it('stands still while the page is hidden, like any solo battle', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    await go(w, a);
    a.ctrl.pageVisibility(true);
    await until(w, () => a.ctrl.paused);
    a.ctrl.pageVisibility(false);
    expect(a.ctrl.paused).toBe(true);
    a.ctrl.resume();
    await over(w, a);
    expect(a.ctrl.tried?.result.why).toBe('time');
  });
});

const wins = (a: Device): boolean => (a.ctrl.state.online!.runner.battle as { mission?: { won: boolean } } | null)?.mission?.won === true;

describe('a page that goes away in the middle', () => {
  it('a try that is won is written down when the page is hidden, once, and its end only adds to it', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    counting(a);
    await go(w, a);
    a.ctrl.live({ t: 'drive', dir: 1 });
    a.ctrl.pageVisibility(true);
    a.ctrl.pageVisibility(false);
    a.ctrl.resume();
    expect(a.ctrl.campaign.mission('s1m91').tries).toBe(0);
    await until(w, () => wins(a));
    expect(a.ctrl.room!.phase).toBe('battle');
    a.ctrl.pageVisibility(true);
    a.ctrl.pageLeaving(true);
    // Whoever opens the page again finds it.
    expect(make({}, a.identity).a.ctrl.campaign.mission('s1m91')).toMatchObject({ cogs: 0b0111, tries: 1, fails: 0, build: WHEELS });
    a.ctrl.pageLeaving(false);
    a.ctrl.pageVisibility(false);
    a.ctrl.resume();
    await over(w, a);
    expect(a.ctrl.campaign.mission('s1m91')).toMatchObject({ cogs: 0b0111, tries: 1 });
    expect(a.ctrl.tried).toMatchObject({ round: 2, recorded: { first: true, fresh: [true, true, true, false] } });
    // (The cogs were written down in the middle of the try, and are new to the statistics all the same.)
    expect(a.ctrl.stats.book.totals).toMatchObject({ tries: 1, missionWon: 1, cogs: 3 });
    // The next try counts by itself again.
    await go(w, a);
    a.ctrl.live({ t: 'drive', dir: 1 });
    await until(w, () => wins(a));
    a.ctrl.pageLeaving(true);
    a.ctrl.leave();
    expect(a.ctrl.campaign.mission('s1m91').tries).toBe(2);
  });

  it('the last change before Go is kept from the moment the battle begins', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    a.ctrl.setDraft({ build: WHEELS.slice(0, 1), orders: [] });
    await go(w, a, WHEELS);
    expect(make({}, a.identity).a.ctrl.campaign.mission('s1m91').build).toEqual(WHEELS);
  });
});

it('a build that a changed mission no longer takes as it is stays kept until the player changes something', async () => {
  const identity = memoryStore(), old: BuildOp[] = [{ t: 'part', at: k(0, -2), kind: 'howitzer', facing: 90 }, ...WHEELS];
  identity.set(CAMPAIGN_KEY, JSON.stringify({ v: 1, missions: { s1m91: { cogs: 0, tries: 1, fails: 1, build: old } } }));
  const { w, a } = make({}, identity);
  await open(w, a, 's1m91');
  // (As the game screen does with what is left of it.)
  a.ctrl.patchedBuild(WHEELS);
  a.ctrl.setDraft({ build: WHEELS, orders: [] });
  await go(w, a);
  await over(w, a);
  expect(a.ctrl.campaign.mission('s1m91')).toMatchObject({ tries: 2, build: old });
  a.ctrl.setDraft({ build: WHEELS.slice(0, 1), orders: [] });
  expect(a.ctrl.campaign.mission('s1m91').build).toEqual(WHEELS.slice(0, 1));
  a.ctrl.setDraft({ build: WHEELS, orders: [] });
  expect(a.ctrl.campaign.mission('s1m91').build).toEqual(WHEELS);
});

describe('what is open', () => {
  it('a closed mission does not begin from the list; by the address it does, and leaves no trace', async () => {
    const { w, a } = make();
    a.ctrl.openCampaign();
    for (const id of ['s1m93', 's2m91', 's9m99']) { await run(w, a.ctrl.playMission(id)); expect(a.ctrl.mission).toBeNull(); }
    const { w: w2, a: b } = make({ search: '?mission=s1m93' });
    await run(w2, b.ctrl.playFromAddress());
    await until(w2, () => b.ctrl.mission === 's1m93');
    await go(w2, b);
    b.ctrl.live({ t: 'drive', dir: 1 });
    await over(w2, b);
    expect(b.ctrl.tried?.result.won).toBe(true);
    expect(b.ctrl.book.mission('s1m93').cogs).toBe(0b0111);
    expect(b.identity.get(CAMPAIGN_KEY)).toBeNull();
    b.ctrl.leave();
    expect(b.ctrl.campaign.isOpen('s1m93')).toBe(false);
  });

  it('nobody else\'s browser can send one, and no online room can begin one', async () => {
    const { w, a } = make();
    await open(w, a, 's1m92');
    const room: unknown = JSON.parse(JSON.stringify(a.ctrl.room));
    expect(acceptRoom(room)).toBeNull();
    expect(acceptRoom(room, true)).toEqual(room);
    const { w: w2, a: b } = make({ name: 'Bea' });
    await run(w2, b.ctrl.host());
    await run(w2, b.ctrl.playMission('s1m91'));
    expect([b.ctrl.mission, b.ctrl.screen]).toEqual([null, 'lobby']);
    expect(b.ctrl.state.online!.hostSession!.playMission('s1m91')).toBe(false);
  });
});

describe('the Back of a phone', () => {
  it('goes from a battle to building, to the missions of the section, to the sections, to the menu', async () => {
    const { w, a } = make();
    expect(a.ctrl.goBack()).toBe(false);
    await open(w, a, 's1m91');
    await go(w, a);
    expect(a.ctrl.goBack()).toBe(true);
    await over(w, a);
    expect(a.ctrl.goBack()).toBe(true);
    expect([a.ctrl.screen, a.ctrl.state.section]).toEqual(['campaign', 0]);
    expect(a.ctrl.goBack()).toBe(true);
    expect([a.ctrl.screen, a.ctrl.state.section]).toEqual(['campaign', null]);
    expect(a.ctrl.goBack()).toBe(true);
    expect(a.ctrl.screen).toBe('menu');
    expect(a.ctrl.goBack()).toBe(false);
  });
});

describe('a menu over the game', () => {
  it('holds the try for as long as anything is open, and it goes on by itself', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    // While building nothing runs that could be held.
    a.ctrl.hold('menu', true);
    expect([a.ctrl.paused, a.ctrl.canPause]).toEqual([false, false]);
    a.ctrl.hold('menu', false);
    await go(w, a);
    expect(a.ctrl.canPause).toBe(true);
    a.ctrl.hold('menu', true);
    a.ctrl.openSettings();
    await until(w, () => a.ctrl.paused);
    expect([a.ctrl.paused, a.ctrl.held]).toEqual([true, true]);
    const at = a.ctrl.state.online!.runner.ticks;
    const from = w.clock.now();
    await until(w, () => w.clock.now() > from + 3000);
    expect(a.ctrl.state.online!.runner.ticks).toBe(at);
    a.ctrl.closeSettings();
    expect(a.ctrl.paused).toBe(true);
    a.ctrl.hold('menu', false);
    await until(w, () => !a.ctrl.paused && a.ctrl.state.online!.runner.ticks > at + 30);
  });
  it('a mission that waits for its first move goes on waiting when the menu is closed', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    await run(w, a.ctrl.setReady(true, { build: WHEELS, orders: [] }));
    await until(w, () => a.ctrl.room!.phase === 'battle');
    a.ctrl.hold('menu', true);
    expect([a.ctrl.waits, a.ctrl.held]).toEqual([true, false]);
    a.ctrl.hold('menu', false);
    expect(a.ctrl.waits).toBe(true);
  });
  it('hidden behind an open menu, it asks for Resume as always', async () => {
    const { w, a } = make();
    await open(w, a, 's1m91');
    await go(w, a);
    a.ctrl.hold('menu', true);
    a.ctrl.pageVisibility(true);
    a.ctrl.hold('menu', false);
    a.ctrl.pageVisibility(false);
    await until(w, () => a.ctrl.paused);
    expect([a.ctrl.paused, a.ctrl.held]).toEqual([true, false]);
    a.ctrl.resume();
    await until(w, () => !a.ctrl.paused);
  });
});

it('the file: out of one browser and into another, and back in plain words', async () => {
  const { w, a } = make();
  await open(w, a, 's1m91');
  await go(w, a);
  a.ctrl.live({ t: 'drive', dir: 1 });
  await over(w, a);
  a.ctrl.saveCampaign();
  const { a: b } = make();
  expect(b.ctrl.loadCampaign(a.saved[0]!.text)).toEqual({ ok: true, text: '1 mission and 3 cogs added.' });
  expect(b.ctrl.campaign.mission('s1m91').cogs).toBe(0b0111);
  expect(b.ctrl.loadCampaign('not a file').ok).toBe(false);
});
