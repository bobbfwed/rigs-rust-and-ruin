// What the game tells its maker, from the controller on: the record of a visit, and reports of problems.

import { beforeAll, describe, expect, it } from 'vitest';
import { gameRules } from '../../session/gameRules';
import { memoryStore } from '../../session/store';
import { ANCHOR, DIRT, addMission, jointKey as k } from '../../sim/index';
import type { BuildOp } from '../../sim/index';
import { piece, slab } from '../../sim/pieces';
import type { VisitDeps } from '../../stats';
import type { DeviceFacts } from '../../stats/device';
import type { Parcel } from '../../stats/reports';
import type { VisitRecord } from '../../stats/visit';
import { ErrorLog, cameFrom } from '../deviceFacts';
import { sceneOf } from '../reportDesk';
import type { AppWorld, Device } from './helpers';
import { codeOf, device, match, run, until, world } from './helpers';

const PHONE: DeviceFacts = { kind: 'phone', model: 'M1', sys: 'Android 15', web: 'Chrome 140', installed: false, view: '840x390', ratio: 0, mem: 0, cores: 0, lang: 'en', saves: true, calm: false, art: 2 };
const WHEELS: BuildOp[] = [2, -2].map((x): BuildOp => ({ t: 'part', at: k(x, 2), kind: 'wheel', facing: 0 }));
beforeAll(() => addMission({
  id: 's1m95', title: 'Flat', hint: 'Over there.', map: { w: 1600, h: 800, pieces: [piece(DIRT, [0, 600, 1600, 600], [0, 800, 1600, 800], 0, 90), slab(ANCHOR, 0, 1600, 780, 20)] },
  seed: 5, wind: 0, light: 1, start: { x: 300, y: 500 }, rig: 'bare', money: 200, mats: ['timber'], parts: ['wheel'], secs: 10, foes: [], things: [],
  goal: { t: 'reach', zone: { x: 560, y: 400, w: 300, h: 200 } }, cogs: [{ t: 'money', most: 100 }, { t: 'time', secs: 9 }, { t: 'time', secs: 1 }],
}));

const make = (w: AppWorld, o: Parameters<typeof device>[1] = {}): { a: Device; told: VisitRecord[]; sent: Parcel[] } => {
  const told: VisitRecord[] = [], sent: Parcel[] = [];
  const visit: Pick<VisitDeps, 'send' | 'device' | 'from'> = { device: () => PHONE, from: 'direct', send: async (g) => { told.push(JSON.parse(g.data) as VisitRecord); return 'ok'; } };
  const a = device(w, { rules: gameRules as never, missions: ['s1m95'], visit, report: { device: () => PHONE, errors: () => ['x is not a function'], send: async (p) => { sent.push(p); return 'ok'; } }, ...o });
  return { a, told, sent };
};
async function tryMission(w: AppWorld, a: Device): Promise<void> {
  a.ctrl.openCampaign();
  await run(w, a.ctrl.playMission('s1m95'));
  await until(w, () => a.ctrl.mission === 's1m95' && a.ctrl.mySeat === 0);
  await run(w, a.ctrl.setReady(true, { build: WHEELS, orders: [] }));
  await until(w, () => a.ctrl.room!.phase === 'battle');
  a.ctrl.firstMove();
  await until(w, () => a.ctrl.state.online!.runner.ticks > 10);
}

describe('the record of a visit', () => {
  it('a mission that was left in the middle, and its settings', async () => {
    const w = world(), { a, told } = make(w);
    a.ctrl.visit!.show();
    a.ctrl.visit!.use('touch');
    a.ctrl.settings.setSound('battle', 0.2);
    await tryMission(w, a);
    a.ctrl.leave();
    a.ctrl.visit!.use('touch');
    a.ctrl.pageVisibility(true);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ app: 'test', kind: 'phone', model: 'M1', by: 'touch', set: 'sound', saves: 1, art: 2, last: 's1m95', unwon: 1, age: 'first' });
    expect(told[0]!.map).toMatch(/^s1m95:/);
  });
  it('switched off, nothing is told', async () => {
    const w = world(), identity = memoryStore(), { a, told } = make(w, { identity });
    identity.set('rrr.days.off', 'yes');
    a.ctrl.visit!.switched();
    a.ctrl.visit!.show();
    a.ctrl.visit!.use('touch');
    a.ctrl.pageVisibility(true);
    expect([told, identity.get('rrr.visit')]).toEqual([[], null]);
  });
  it('a match in a room with a code is one of that kind, without its code or a name', async () => {
    const w = world(), { a, told } = make(w, { name: 'Zebediah', rules: undefined as never }), b = device(w, { name: 'Obadiah' });
    a.ctrl.visit!.show(); a.ctrl.visit!.use('keys');
    await match(w, a, b);
    const code = codeOf(a);
    a.ctrl.leave();
    a.ctrl.visit!.use('keys');
    a.ctrl.pageVisibility(true);
    expect(told[0]).toMatchObject({ code: 1, codeLeft: 1 });
    expect(JSON.stringify(told)).not.toMatch(new RegExp(`Zebediah|Obadiah|${code}`));
  });
});

describe('a report of a problem', () => {
  it('a solo battle waits behind the form, also when the settings led there, and goes on by itself', async () => {
    const w = world(), { a, sent } = make(w);
    await tryMission(w, a);
    a.ctrl.openSettings();
    await until(w, () => a.ctrl.paused);
    a.ctrl.openReport();
    expect([a.ctrl.state.settingsOpen, a.ctrl.state.reportOpen, a.ctrl.paused, a.ctrl.held]).toEqual([false, true, true, true]);
    const scene = sceneOf(a.ctrl);
    expect(scene).toMatchObject({ screen: 'game', game: 'mission', phase: 'battle', mission: 's1m95', seed: 5 });
    expect(JSON.parse(scene.rig)).toEqual(WHEELS);
    expect(await a.ctrl.reports!.send(a.ctrl.reports!.make(scene, 'broken', '  It does not move at all. ', null), null)).toBe(true);
    expect(JSON.parse(sent[0]!.data)).toMatchObject({ kind: 'broken', text: 'It does not move at all.', errors: ['x is not a function'], device: { model: 'M1' } });
    expect(a.ctrl.goBack()).toBe(true);
    await until(w, () => !a.ctrl.paused);
    expect(a.ctrl.state.reportOpen).toBe(false);
  });
  it('says nobody\'s name and no room code', async () => {
    const w = world(), { a, sent } = make(w, { name: 'Zebediah', rules: undefined as never }), b = device(w, { name: 'Obadiah' });
    await match(w, a, b);
    await a.ctrl.reports!.send(a.ctrl.reports!.make(sceneOf(a.ctrl), 'looks', 'The ground looks odd.', { ms: 17, slow: 40 }), null);
    expect(JSON.parse(sent[0]!.data)).toMatchObject({ game: 'code', players: 2, bots: 0, host: true, ms: 17 });
    expect(sent[0]!.data).not.toMatch(new RegExp(`Zebediah|Obadiah|${codeOf(a)}`));
  });
  it('is not there where it leads nowhere', () => {
    const a = device(world());
    a.ctrl.openReport();
    expect([a.ctrl.reports, a.ctrl.visit, a.ctrl.state.reportOpen]).toEqual([null, null, false]);
  });
});

describe('the page', () => {
  it('how the player came: only the name of another site, never its page', () => {
    const here = 'https://example.test/rigs/';
    expect(cameFrom('?join=ABCDE', '', here)).toBe('invite');
    expect(cameFrom('', '', here)).toBe('direct');
    expect(cameFrom('', 'https://example.test/rigs/privacy.html', here)).toBe('direct');
    expect(cameFrom('', 'https://forum.example/thread/12?user=bob', here)).toBe('forum.example');
    expect(cameFrom('', 'android-app://com.example', here)).toBe('direct');
  });
  it('keeps the last mistakes of the program, each once in a row', () => {
    const log = new ErrorLog(t => t.trim()), heard: string[] = [];
    log.heard = (t): void => { heard.push(t); };
    for (const t of ['a', 'a', 'ResizeObserver loop limit exceeded', 'b', 'c', 'd', 'e']) log.add(t);
    expect([log.last, heard.length]).toEqual([['b', 'c', 'd', 'e'], 6]);
  });
});
