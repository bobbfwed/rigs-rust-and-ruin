import { describe, expect, it } from 'vitest';
import type { SectionView } from '../../../campaign';
import { MISSIONS, createMission, missionResult, startCombat, stepCombat } from '../../../sim/index';
import type { MissionDef, MissionRun } from '../../../sim/index';
import type { Tried } from '../../../app/missionDesk';
import { gateWords, nextOf } from '../campaignView';
import { aimOfMission, building, challengeItem, challengeWords, clock, exact, goalPill, goalWords, noShop, pillsOf } from '../goals';
import { cardWords } from '../tryCard';

const base = MISSIONS.find(m => m.id === 's1m01')!;
const foe = (name: string, more: Partial<MissionDef['foes'][number]> = {}): MissionDef['foes'][number] => ({ name, rig: 'starter', x: 900, y: 500, mind: { t: 'idle' }, hits: 5, ...more });
const zone = { x: 100, y: 100, w: 200, h: 100 };
const say = (goal: MissionDef['goal'], foes: MissionDef['foes'] = []): string => goalWords({ ...base, goal, foes });

describe('times', () => {
  it('count seconds that have begun, and tenths where it is about a record', () => {
    expect([1500, 1499, 1441, 60, 1, 0, -5].map(clock)).toEqual(['0:25', '0:25', '0:25', '0:01', '0:01', '0:00', '0:00']);
    expect(clock(4500)).toBe('1:15');
    expect([795, 60, 3903].map(exact)).toEqual(['13.3 s', '1.0 s', '1:05.1']);
  });
});

it('a mission without a shop is one where nothing at all is for sale', () => {
  const none = { ...base, mats: [], parts: [], gears: undefined, tunes: undefined } as unknown as MissionDef;
  expect([none, { ...none, mats: ['timber'] }, { ...none, parts: ['wheel'] }, { ...none, tunes: true }, { ...none, gears: [] }].map(d => noShop(d as MissionDef))).toEqual([true, false, false, false, false]);
});

describe('what a mission asks for, in a few words', () => {
  it('for every goal', () => {
    expect(say({ t: 'reach', zone })).toBe('Get the rig to the flag.');
    expect(say({ t: 'reach', zone, loose: true })).toBe('Get the Core to the flag.');
    expect(say({ t: 'reach', zone, bring: { part: 'tank', n: 2 } })).toMatch(/with 2 .*tanks still on it/);
    expect(say({ t: 'destroy' }, [foe('A'), foe('B'), foe('C', { extra: true }), foe('D', { friend: true, ward: true })])).toBe('Destroy 2 Cores. Do not lose D.');
    expect(say({ t: 'destroy', lamps: ['l'] })).toBe('Shoot 1 lamp.');
    expect(say({ t: 'survive', secs: 40 })).toBe('Hold out for 0:40.');
    expect(say({ t: 'escort', zone }, [foe('Moppet', { friend: true, ward: true })])).toBe('See Moppet safely to the flag.');
    const three = ['A', 'B', 'C'].map(name => foe(name, { friend: true, ward: true }));
    expect(say({ t: 'escort', zone }, three)).toBe('See A, B, and C safely to the flag.');
    expect(say({ t: 'survive', secs: 40 }, three)).toBe('Hold out for 0:40. Do not lose A, B, or C.');
    const cogs = [{ t: 'shoot', ids: ['a', 'b'] }, { t: 'fetch', ids: ['c', 'd'] }, { t: 'fetch', ids: ['e'] }] as const;
    expect(([0, 1, 2] as const).map(n => challengeWords({ cogs }, n))).toEqual(['Shoot 2 lamps and win.', 'Pick up 2 brass cogs and win.', 'Pick up 1 copper cog and win.']);
    expect(([0, 1, 2] as const).map(n => challengeItem({ cogs }, n).sign)).toEqual(['lamp', 'cog', 'cog2']);
  });
  it('every mission there is has a goal, three challenges and a place to look at', () => {
    for (const def of MISSIONS) {
      const pills = pillsOf(def, building(0), 0b0101);
      expect(pills.map(p => p.earned), def.id).toEqual([true, false, true, false]);
      for (const p of pills) { expect(p.items.length, def.id).toBeGreaterThan(0); expect(p.words, def.id).toMatch(/^[A-Z].*\.$/); expect(p.state).toBe('open'); }
      const b = aimOfMission(def);
      if (b) expect(b.x1 > b.x0 && b.y1 > b.y0, def.id).toBe(true);
    }
  });
});

describe('how it stands', () => {
  const def: MissionDef = { ...base, cogs: [{ t: 'time', secs: 10 }, { t: 'money', most: 90 }, { t: 'fetch', ids: ['cog'] }] };
  const run = (): MissionRun => startCombat(createMission(base.id), [null]).mission!;
  const look = (o: Partial<Parameters<typeof pillsOf>[1]>): (readonly [string, string])[] => pillsOf(def, { spent: 80, tick: 0, run: run(), loose: false, ...o }, 0).slice(1).map(p => [p.items[0]!.text, p.state] as const);

  it('the clock runs down to the limit, the money is compared, what is picked up counts', () => {
    expect(look({ tick: 120 })).toEqual([['0:08', 'open'], ['80/90', 'open'], ['0/1', 'open']]);
    expect(look({ tick: 601, spent: 95 })).toEqual([['0:00', 'missed'], ['95/90', 'missed'], ['0/1', 'open']]);
    const r = run();
    r.things.find(t => t.def.id === 'cog')!.goneAt = 5;
    expect(look({ run: r })[2]).toEqual(['1/1', 'met']);
  });
  it('a Core out of its cradle cannot win where it has to arrive in it, and only there', () => {
    const s = { spent: 0, tick: 9, run: run(), loose: true };
    expect(goalPill({ ...def, goal: { t: 'reach', zone } }, s, false).state).toBe('missed');
    expect(goalPill({ ...def, goal: { t: 'reach', zone, loose: true } }, s, false).state).toBe('open');
    expect(goalPill({ ...def, goal: { t: 'survive', secs: 20 } }, { ...s, tick: 300 }, false)).toMatchObject({ state: 'open', items: [{ sign: 'shield', text: '0:15' }] });
  });
});

describe('the card and the list', () => {
  const tried = (won: boolean, why?: 'core' | 'time' | 'ward' | 'cargo', cogs = 0): Tried => {
    const c = startCombat(createMission(base.id), [null]);
    stepCombat(c);
    return { id: base.id, round: 2, result: { ...missionResult(c), won, ...(why ? { why } : {}) }, recorded: { progress: { missions: {} }, fresh: [won, false, false, false], first: won, faster: won, cheaper: won }, cogs, opened: [] };
  };
  it('says why it was lost, and another dry line at the next try', () => {
    const guarded = { ...base, foes: [foe('Moppet', { friend: true, ward: true })] };
    expect(cardWords(guarded, tried(false, 'ward'), 0).title).toBe('Moppet is lost');
    expect(cardWords(base, tried(false, 'core'), 0, true).title).toMatch(/cradle/);
    for (const why of ['core', 'time', 'ward', 'cargo'] as const) {
      const lines = [0, 1, 2, 3].map(n => cardWords(guarded, tried(false, why), n).line);
      expect(new Set(lines).size, why).toBe(4);
      for (const l of lines) expect(l).not.toMatch(/[{}]/);
    }
    expect(cardWords(base, tried(true, undefined, 15), 0).line).toMatch(/[Aa]ll four/);
  });
  it('a closed section says what is missing, and the next mission is the first open one not won', () => {
    const m = (id: string, open: boolean, won: boolean): SectionView['missions'][number] => ({ id, open, won, cogs: [won, false, false, false], progress: { cogs: won ? 1 : 0, tries: 0, fails: 0 } });
    const s = (o: Partial<SectionView>): SectionView => ({ index: 0, title: 'Scrapyard', ids: [], needs: 0, open: true, cogs: 0, most: 40, missing: 0, missions: [], ...o });
    expect(gateWords(s({ open: false, missing: 7 }), 'Scrapyard')).toBe('7 more cogs from Scrapyard');
    expect(gateWords(s({ open: false, missing: 1 }), 'Scrapyard')).toBe('1 more cog from Scrapyard');
    expect(gateWords(s({ missions: [m('a', true, false)] }), '')).toBeNull();
    expect(nextOf([s({ missions: [m('a', true, true), m('b', true, false), m('c', true, false)] })])).toBe('b');
    expect(nextOf([s({ missions: [m('a', true, true)] }), s({ open: false, missions: [m('z', false, false)] })])).toBeNull();
  });
});
