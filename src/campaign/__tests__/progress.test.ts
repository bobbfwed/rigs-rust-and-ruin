import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MISSIONS } from '../../sim/missions/index';
import { HARDER } from '../harder';
import type { Progress } from '../progress';
import { NO_PROGRESS, cogMask, cogsOf, hintDue, isMissionId, mergeProgress, missionOpen, nextMission, openMissions, progressOf, readProgress, record, sectionOpen, withBuild } from '../progress';
import { gateFor, sectionIndex, sectionsOf } from '../sections';
import { ALL, beam, result, some } from './helpers';

/** Wins with these cogs, one string for each mission: 'x..x' is won with the last challenge. */
const wins = (ids: readonly string[], cogs: readonly string[], from: Progress = NO_PROGRESS): Progress =>
  cogs.reduce((p, c, i) => record(p, ids[i]!, result(c), []).progress, from);

it('the list decides about the order, not the ids: which come next, and which are open', () => {
  const list = ['s1m07', 's1m01', 's1m05', 's1m02', 's2m09', 's2m01'], won = (...ids: string[]): Progress => ({ missions: Object.fromEntries(ids.map(id => [id, { cogs: 15, tries: 1, fails: 0 }])) });
  expect(sectionsOf(list).map(s => s.ids)).toEqual([['s1m07', 's1m01', 's1m05', 's1m02'], ['s2m09', 's2m01'], [], []]);
  expect([...openMissions(list, NO_PROGRESS)]).toEqual(['s1m07', 's1m01']);
  expect([...openMissions(list, won('s1m07'))]).toEqual(['s1m07', 's1m01', 's1m05']);
  expect(nextMission(list, won('s1m07', 's1m01'), 's1m01')).toBe('s1m05');
  expect(nextMission(list, won('s1m07', 's1m01', 's1m05', 's1m02'), 's1m02')).toBe('s2m09');
});

describe('sections', () => {
  it('take their missions by the id, in the order of the list', () => {
    expect(ALL.map(sectionIndex)).toEqual([...Array<number>(15).fill(0), ...Array<number>(15).fill(1), ...Array<number>(15).fill(2), ...Array<number>(15).fill(3)]);
    expect(['s5m01', 's10m01', 's0m01', 'x1', '', '__proto__'].map(sectionIndex)).toEqual([-1, -1, -1, -1, -1, -1]);
    expect(sectionsOf(['s2m01', 's1m02', 's1m01']).map(s => [s.title, s.ids, s.needs])).toEqual([['Scrapyard', ['s1m02', 's1m01'], 0], ['Open Country', ['s2m01'], 6], ['The Ruin', [], 3], ['The Workshop', [], 0]]);
  });
  it('need 38 of 60 cogs, and the same share of a smaller section', () => {
    expect([15, 10, 8, 4, 2, 1, 0].map(gateFor)).toEqual([38, 26, 21, 11, 6, 3, 0]);
    // More missions ask for no more cogs, or a new one would close what was open.
    expect([16, 20].map(gateFor)).toEqual([38, 38]);
  });
});

describe('what is open', () => {
  it('at the beginning: the first two missions', () => {
    expect([...openMissions(ALL, NO_PROGRESS)]).toEqual(['s1m01', 's1m02']);
    expect([0, 1, 2, 3, 4, -1].map(i => sectionOpen(ALL, NO_PROGRESS, i))).toEqual([true, false, false, false, false, false]);
  });
  it('is what was won, and the next two that were not', () => {
    const p = record(NO_PROGRESS, 's1m02', result('x...'), []).progress;
    expect([...openMissions(ALL, p)].sort()).toEqual(['s1m01', 's1m02', 's1m03']);
    // Losing opens nothing.
    expect(openMissions(ALL, record(p, 's1m01', result('.xxx'), []).progress).size).toBe(3);
  });
  it('the second section opens with 38 cogs, not with 36', () => {
    const p24 = wins(ALL, Array<string>(9).fill('xxxx'));
    expect(cogsOf(p24, ALL)).toBe(36);
    expect(sectionOpen(ALL, p24, 1)).toBe(false);
    expect(missionOpen(ALL, p24, 's2m01')).toBe(false);
    const p25 = record(p24, 's1m10', result('xx..'), []).progress;
    expect(sectionOpen(ALL, p25, 1)).toBe(true);
    expect(sectionOpen(ALL, p25, 2)).toBe(false);
    expect([...openMissions(ALL, p25)].slice(-4)).toEqual(['s1m11', 's1m12', 's2m01', 's2m02']);
  });
  it('the third section counts the cogs of the second only', () => {
    const p = wins(ALL, Array<string>(15).fill('xxxx'));
    expect(cogsOf(p, ALL)).toBe(60);
    expect(sectionOpen(ALL, p, 2)).toBe(false);
    expect(sectionOpen(ALL, wins(some(2, 15), [...Array<string>(9).fill('xxxx'), 'xx..'], p), 2)).toBe(true);
  });
  it('the gate holds for everybody, also for who was behind it before it asked for more; what was won there is kept', () => {
    const p = record(NO_PROGRESS, 's2m05', result('x...'), []).progress;
    expect([...openMissions(ALL, p)].sort()).toEqual(['s1m01', 's1m02']);
    expect([0, 1, 2].map(i => sectionOpen(ALL, p, i))).toEqual([true, false, false]);
    expect(cogsOf(p, some(2, 15))).toBe(1);
    const q = wins(ALL, [...Array<string>(9).fill('xxxx'), 'xx..'], p);
    expect([...openMissions(ALL, q)].filter(id => id.startsWith('s2'))).toEqual(['s2m01', 's2m02', 's2m05']);
  });
  it('works while there are few missions', () => {
    const ids = ['s1m01', 's1m02', 's2m01'];
    const p = wins(ids, ['xxx.', 'xx..']);
    expect(sectionOpen(ids, p, 1)).toBe(false);
    expect(missionOpen(ids, record(p, 's1m02', result('x.x.'), []).progress, 's2m01')).toBe(true);
    expect(openMissions([], NO_PROGRESS).size).toBe(0);
    // An empty section is no way round the gate before it.
    expect(sectionOpen(['s1m01', 's3m01'], NO_PROGRESS, 2)).toBe(false);
  });
  it('goes on to the next that is open and not won', () => {
    const p = wins(['s1m02'], ['x...']);
    expect(nextMission(ALL, p, 's1m02')).toBe('s1m03');
    expect(nextMission(ALL, p, 's1m03')).toBe('s1m01');
    expect(nextMission(['s1m01'], wins(['s1m01'], ['x...']), 's1m01')).toBeNull();
    // From the last of a section into the next one, or back to what was left out.
    const most = wins(ALL, Array<string>(14).fill('xxx.'));
    expect(nextMission(ALL, record(most, 's1m15', result('x...'), []).progress, 's1m15')).toBe('s2m01');
    expect(nextMission(ALL, most, 's1m14')).toBe('s1m15');
  });
});

describe('a challenge that has become harder', () => {
  const H = HARDER as Record<string, number>;
  beforeEach(() => { H.s1m03 = 0b0100; });
  afterEach(() => { delete H.s1m03; });
  it('takes the old cog back, and the new one counts beside the others', () => {
    const old: Progress = { missions: { s1m03: { cogs: 0b1111, tries: 4, fails: 1 } } };
    expect(cogMask(old, 's1m03')).toBe(0b1011);
    const less = record(old, 's1m03', result('xx..'), []);
    expect([less.fresh, cogMask(less.progress, 's1m03')]).toEqual([[false, false, false, false], 0b1011]);
    const won = record(less.progress, 's1m03', result('x.x.'), []);
    expect(won.fresh).toEqual([false, false, true, false]);
    expect(progressOf(won.progress, 's1m03')).toMatchObject({ cogs: 0b1111, cogs2: 0b0100 });
    expect(cogMask(won.progress, 's1m03')).toBe(0b1111);
    // What an old device or file still says does not bring it, and does not take it either.
    expect(cogMask(mergeProgress(old, old), 's1m03')).toBe(0b1011);
    expect(cogMask(mergeProgress(old, won.progress), 's1m03')).toBe(0b1111);
    expect(readProgress(JSON.parse(JSON.stringify(won.progress)), ALL).progress).toEqual(won.progress);
  });
  it('names only missions that there are, and never the cog for winning', () => {
    delete H.s1m03;
    for (const [id, bits] of Object.entries(HARDER)) expect([id, MISSIONS.some(m => m.id === id), bits & 1, bits > 0 && bits < 16]).toEqual([id, true, 0, true]);
  });
});

describe('a try', () => {
  it('adds its cogs to those there are, and says which are new', () => {
    const one = record(NO_PROGRESS, 's1m01', result('xx..', { ticks: 900, spent: 300 }), [beam(2, 2, 4, 3)]);
    expect(one).toMatchObject({ fresh: [true, true, false, false], first: true, faster: true, cheaper: true });
    const two = record(one.progress, 's1m01', result('x.x.', { ticks: 1000, spent: 200 }), []);
    expect(two).toMatchObject({ fresh: [false, false, true, false], first: false, faster: false, cheaper: true });
    expect(progressOf(two.progress, 's1m01')).toEqual({ cogs: 0b0111, best: 900, least: 200, tries: 2, fails: 0, build: [] });
    expect(progressOf(one.progress, 's1m01').cogs).toBe(0b0011);
  });
  it('that is lost brings nothing but its build', () => {
    const lost = record(NO_PROGRESS, 's1m01', result('.xxx', { ticks: 5, spent: 0 }), [beam(2, 2, 4, 3)]);
    expect(lost.fresh).toEqual([false, false, false, false]);
    expect(progressOf(lost.progress, 's1m01')).toEqual({ cogs: 0, tries: 1, fails: 1, build: [beam(2, 2, 4, 3)] });
  });
  it('the hint is offered after three lost ones, until it is won', () => {
    let p = NO_PROGRESS;
    const due = [0, 1, 2, 3].map(() => { const now = hintDue(p, 's1m01'); p = record(p, 's1m01', result('....'), []).progress; return now; });
    expect(due).toEqual([false, false, false, true]);
    expect(hintDue(record(p, 's1m01', result('x...'), []).progress, 's1m01')).toBe(false);
  });
  it('of something that is no mission changes nothing', () => {
    for (const id of ['__proto__', 'constructor', 'toString', '', 's1', 'S1M01']) {
      expect(isMissionId(id)).toBe(false);
      expect(record(NO_PROGRESS, id, result('xxxx'), []).progress).toBe(NO_PROGRESS);
      expect(withBuild(NO_PROGRESS, id, [])).toBe(NO_PROGRESS);
      expect(progressOf(NO_PROGRESS, id)).toEqual({ cogs: 0, tries: 0, fails: 0 });
    }
  });
});

describe('merging and reading', () => {
  it('takes the better of both, either way round', () => {
    const a: Progress = { missions: { s1m01: { cogs: 3, best: 900, least: 300, tries: 4, fails: 3, build: [beam(2, 2, 4, 3)] }, s1m02: { cogs: 0, tries: 1, fails: 1 } } };
    const b: Progress = { missions: { s1m01: { cogs: 5, best: 1000, least: 100, tries: 2, fails: 1, build: [] }, s1m03: { cogs: 1, best: 5, tries: 1, fails: 0 } } };
    const both = { cogs: 7, best: 900, least: 100, tries: 4, fails: 3 };
    expect(mergeProgress(a, b).missions).toEqual({ s1m01: { ...both, build: [beam(2, 2, 4, 3)] }, s1m02: a.missions.s1m02, s1m03: b.missions.s1m03 });
    expect(mergeProgress(b, a).missions).toEqual({ s1m01: { ...both, build: [] }, s1m02: a.missions.s1m02, s1m03: b.missions.s1m03 });
  });
  it('leaves out what is not understood', () => {
    const raw = JSON.parse(`{"missions":{"__proto__":{"cogs":15,"tries":1},"constructor":{"cogs":15},"s1m01":{"cogs":14,"best":3,"tries":2,"fails":9},
      "s1m02":{"cogs":99,"tries":-1,"fails":"x","build":[{"t":"beam","a":1,"b":2,"mat":"gold"}]},"s1m03":{"cogs":3,"best":1.5,"least":1e99,"tries":1,"fails":0,"extra":1},"s1m04":7}}`) as unknown;
    expect(readProgress(raw, ALL)).toEqual({
      dropped: 3,
      progress: { missions: { s1m01: { cogs: 0, tries: 2, fails: 2 }, s1m02: { cogs: 0, tries: 0, fails: 0 }, s1m03: { cogs: 3, tries: 1, fails: 0 } } },
    });
    for (const x of [null, 5, [], 'x', {}, { missions: [] }]) expect(readProgress(x, ALL).progress).toEqual(NO_PROGRESS);
  });
  it('keeps missions of a newer version, but does not count them', () => {
    const { progress } = readProgress({ missions: { s7m01: { cogs: 15, tries: 1, fails: 0 } } }, ALL);
    expect(progress.missions.s7m01?.cogs).toBe(15);
    expect(cogsOf(progress, ALL)).toBe(0);
  });
  it('however many unknown ones there are, those it knows are all read', () => {
    const one = { cogs: 1, tries: 1, fails: 0 }, strange = Object.fromEntries(Array.from({ length: 500 }, (_, i) => [`s9m${1000 + i}`, one]));
    const { progress, dropped } = readProgress({ missions: { ...strange, ...Object.fromEntries(ALL.map(id => [id, one])) } }, ALL);
    expect(cogsOf(progress, ALL)).toBe(60);
    expect(Object.keys(progress.missions)).toHaveLength(100);
    expect(dropped).toBe(460);
  });
  it('the same try recorded once more adds its cogs, and does not count twice', () => {
    const early = record(NO_PROGRESS, 's1m01', result('x...'), null);
    const end = record(early.progress, 's1m01', result('xx..'), [], true);
    expect(progressOf(end.progress, 's1m01')).toMatchObject({ cogs: 0b0011, tries: 1, fails: 0 });
    expect(progressOf(early.progress, 's1m01').build).toBeUndefined();
  });
});
