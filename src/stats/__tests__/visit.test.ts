import { describe, expect, it } from 'vitest';
import type { KeyStore } from '../../session/store';
import { memoryStore } from '../../session/store';
import { DAYS_OFF_KEY } from '../days';
import { deviceFacts } from '../device';
import type { Answer } from '../slots';
import type { VisitDeps, VisitRecord } from '../visit';
import { PART_GAP_MS, VISITS_KEY, VISIT_KEY, VISIT_MOST, VISIT_WAIT_KEY, VisitCounter, missionsText, readMissions, tidyVisit } from '../visit';
import type { Clock } from './clock';
import { clock } from './clock';

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Version/18.6 Mobile/15E148 Safari/604.1', PC = 'Mozilla/5.0 (Windows NT 10.0) Chrome/142.0 Safari/537.36';
interface Made { v: VisitCounter; sent: { day: string; r: VisitRecord }[]; c: Clock; store: KeyStore; answer: { is: Answer | 'offline' } }
function make(o: { phone?: boolean; store?: KeyStore; c?: Clock; sent?: Made['sent'] } & Partial<VisitDeps> = {}): Made {
  const c = o.c ?? clock(), store = o.store ?? memoryStore(), sent = o.sent ?? [], answer = { is: 'ok' as Answer | 'offline' };
  const v = new VisitCounter({
    store, sched: c.sched, app: o.app ?? '0.2.5', from: o.from ?? 'direct', hour: () => 19, settings: () => ['keys'], signedIn: () => false,
    device: () => deviceFacts({ ua: o.phone ? PHONE : PC, touches: 0, coarse: false, installed: false, width: 1000, height: 700, ratio: 1 }),
    send: async (g) => { if (answer.is === 'offline') throw new Error('offline'); if (answer.is === 'ok') sent.push({ day: g.day, r: JSON.parse(g.data) as VisitRecord }); return answer.is; },
    ...(o.since ? { since: o.since } : {}), ...(o.turn ? { turn: o.turn } : {}),
  });
  return { v, sent, c, store, answer };
}
/** Plays for some minutes, with a tap in each. */
const play = async (t: Made, minutes: number): Promise<void> => { for (let i = 0; i < minutes; i++) { t.v.use('mouse'); await t.c.pass(MIN); } };

describe('the record of a visit', () => {
  it('a page on which nothing was done says nothing', async () => {
    const t = make(); t.v.show(); await t.c.pass(HOUR); t.v.leave(); await t.c.pass(DAY);
    expect([t.sent, t.store.get(VISIT_KEY)]).toEqual([[], null]);
  });

  it('times, matches, missions, and what it ran on', async () => {
    const t = make({ from: 'invite' }), { v } = t;
    v.show(); await play(t, 2);
    v.at('build'); v.match(77, 'code', 1, false); await play(t, 3);
    v.at('battle'); v.round(); await play(t, 4); v.match(77, 'code', 2, true); v.at('menu'); v.noMatch();
    v.match(78, 'solo', 1, false); v.noMatch();
    v.mission('s1m01', true); v.tried('s1m01', true, 1); v.mission('s1m02', false); v.tried('s1m02', false, 0); v.tried('s1m02', false, 0);
    v.error('Error: a at https://x.example/y/main-1.js:1:2'); v.error('b'); v.failed('no-route'); v.failed('no-route');
    for (let i = 0; i < 400; i++) v.frames.add(16);
    v.leave(); await t.c.pass(0);
    expect(t.sent).toEqual([{ day: '2027-01-05', r: {
      app: '0.2.5', hour: 19, kind: 'computer', sys: 'Windows', web: 'Chrome 142', view: '1000x700', ratio: 1, by: 'mouse', set: 'keys', from: 'invite', age: 'first', been: '1',
      min: 9, build: 3, battle: 4, menu: 2, code: 1, codeEnd: 1, solo: 1, soloLeft: 1, rounds: 1, tries: 3, won: 1, cogs: 1, unwon: 1, map: 's1m01:1/1/1+ s1m02:2/0/0', last: 's1m02',
      ms: 17, slow: 17, errs: 2, err: 'Error: a at main-1.js:1:2', fail: 'no-route',
    } }]);
  });

  it('nothing in it says who, and no number of a match is told', async () => {
    const t = make(); t.v.show(); t.v.use('touch'); t.v.match(987654, 'open', 1, false); await t.c.pass(MIN); t.v.leave(); await t.c.pass(0);
    expect(JSON.stringify(t.sent)).not.toMatch(/987654|[0-9a-f]{12}/);
  });

  it('on a phone it goes when the page is hidden; who comes back goes on with the same visit', async () => {
    const t = make({ phone: true });
    t.v.show(); await play(t, 12); t.v.hide(); await t.c.pass(2 * MIN);
    expect(t.sent.map(s => [s.r.min, s.r.more, s.r.age])).toEqual([[12, undefined, 'first']]);
    t.v.show(); await play(t, 8); t.v.hide(); await t.c.pass(0);
    expect(t.sent[1]!.r).toMatchObject({ more: 1, had: 12, min: 8 });
    expect([t.sent[1]!.r.age, t.sent[1]!.r.from, t.sent[1]!.r.been]).toEqual([undefined, undefined, undefined]);
  });

  it('a phone that is hidden again and again does not write each time', async () => {
    const t = make({ phone: true });
    t.v.show(); for (let i = 0; i < 20; i++) { await play(t, 1); t.v.hide(); await t.c.pass(5000); t.v.show(); }
    expect(t.sent.length).toBeLessThanOrEqual(1 + Math.ceil(22 * MIN / PART_GAP_MS));
    t.v.leave(); await t.c.pass(HOUR); t.v.show(); t.v.use('touch'); await t.c.pass(0);
    expect(t.sent.reduce((n, s) => n + (s.r.min ?? 0), 0)).toBeGreaterThanOrEqual(19);
    expect(t.sent.filter(s => !s.r.more)).toHaveLength(1);
  });

  it('on a computer another tab for a moment ends nothing, a longer while or closing the page does', async () => {
    const t = make(); t.v.show(); await play(t, 3); t.v.hide(); await t.c.pass(4 * MIN); t.v.show(); await play(t, 3); expect(t.sent).toHaveLength(0);
    t.v.hide(); await t.c.pass(6 * MIN); expect(t.sent.map(s => s.r.min)).toEqual([6]);
  });

  it('after half an hour without a tap it is over, and the next one is another visit', async () => {
    const t = make(); t.v.show(); await play(t, 4); await t.c.pass(31 * MIN);
    // (The time in which nobody was there any more counts for five minutes.)
    expect(t.sent.map(s => s.r.min)).toEqual([8]);
    t.v.use('keys'); await t.c.pass(MIN); t.v.leave(); await t.c.pass(0);
    expect(t.sent[1]!.r).toMatchObject({ been: '2-3', age: '1d', gap: '1d', by: 'keys' }); expect(t.sent[1]!.r.more).toBeUndefined();
  });

  it('a page that died without a word is told of at the next start, if that is not days later', async () => {
    const dead = make({ phone: true }); dead.v.show(); await play(dead, 6); await dead.c.pass(1000);
    const text = dead.store.get(VISIT_KEY)!;
    const after = async (ms: number): Promise<(number | undefined)[]> => { const store = memoryStore(), c = clock(dead.c.now() + ms); store.set(VISIT_KEY, text); const t = make({ store, c }); t.v.show(); await c.pass(MIN); return t.sent.map(s => s.r.min); };
    expect([await after(2 * HOUR), await after(5 * DAY)]).toEqual([[6], []]);
  });

  it('a page opened anew goes on with the visit, and a new version has a record of its own', async () => {
    const a = make(); a.v.show(); await play(a, 2); a.v.leave(); await a.c.pass(1000);
    const b = make({ store: a.store, c: a.c, sent: a.sent, app: '0.2.6' }); b.v.show(); await play(b, 7); b.v.leave(); await a.c.pass(0);
    expect(a.sent.map(s => [s.r.app, s.r.min, s.r.had])).toEqual([['0.2.5', 2, undefined], ['0.2.6', 7, 2]]);
  });

  it('two tabs: one counts, and the other goes on when it is its turn', async () => {
    const queue: (() => void)[] = []; let held = false;
    const turn = (got: () => void): (() => void) => {
      let mine = false; const run = (): void => { held = mine = true; got(); };
      if (held) queue.push(run); else run();
      return () => { if (!mine) { const i = queue.indexOf(run); if (i >= 0) queue.splice(i, 1); return; } held = false; queue.shift()?.(); };
    };
    const a = make({ turn }), b = make({ turn, store: a.store, c: a.c, sent: a.sent });
    a.v.show(); b.v.show(); a.v.use('mouse'); b.v.use('mouse'); await play(a, 6); b.v.use('mouse');
    a.v.hide(); await play(b, 6); await a.c.pass(0); expect(a.sent).toHaveLength(0);
    b.v.leave(); await a.c.pass(10 * MIN); expect(a.sent.map(s => [s.r.min, s.r.been])).toEqual([[12, '1']]);
  });

  it('switched off it keeps nothing and sends nothing, also not what was waiting', async () => {
    const t = make(); t.answer.is = 'offline'; t.v.show(); await play(t, 6); t.v.leave(); await t.c.pass(0); expect(t.store.get(VISIT_WAIT_KEY)).not.toBeNull();
    t.v.show(); t.store.set(DAYS_OFF_KEY, 'yes'); t.v.switched(); t.answer.is = 'ok'; await play(t, 6); t.v.leave(); await t.c.pass(DAY);
    expect([t.sent, t.store.get(VISIT_KEY), t.store.get(VISIT_WAIT_KEY), JSON.parse(t.store.get(VISITS_KEY)!)]).toEqual([[], null, null, { first: '', last: '', n: 0, secs: 0, done: 0, asked: false }]);
    t.v.show(); t.store.remove(DAYS_OFF_KEY); t.v.switched(); await play(t, 1); t.v.leave(); await t.c.pass(0); expect(t.sent).toHaveLength(1);
  });

  it('the rules are not in force: it rests for hours, and nothing else happens', async () => {
    const t = make(); let asked = 0; t.answer.is = 'refused';
    const v = new VisitCounter({ store: t.store, sched: t.c.sched, app: 'x', from: '', device: () => deviceFacts({ ua: PC, touches: 0, coarse: false, installed: false, width: 1, height: 1, ratio: 1 }), settings: () => [], signedIn: () => false, send: async () => { asked++; return 'refused'; } });
    v.show(); for (let i = 0; i < 5; i++) { v.use('mouse'); await t.c.pass(MIN); v.leave(); await t.c.pass(40 * MIN); v.show(); }
    expect(asked).toBe(1);
  });

  it('asks once whether the game is liked, after real play', async () => {
    const t = make(); t.v.show(); await play(t, 31); expect(t.v.asks).toBe(false);
    for (let i = 0; i < 3; i++) { t.v.mission(`s1m0${i}`, false); t.v.tried(`s1m0${i}`, true, 1); }
    expect(t.v.asks).toBe(true); t.v.liked(3); expect(t.v.asks).toBe(false);
    t.v.leave(); await t.c.pass(0); expect(t.sent[0]!.r.like).toBe(3);
    const next = make({ store: t.store, c: t.c }); next.v.show(); await play(next, 60); expect(next.v.asks).toBe(false);
  });

  it('who has played long before is not new', async () => {
    const t = make({ since: () => '2026-11-01' }); t.v.show(); await play(t, 1); t.v.leave(); await t.c.pass(0);
    expect(t.sent[0]!.r).toMatchObject({ age: '4w+', been: '1' });
  });

  it('is never longer than the rules take, and a broken store begins anew', async () => {
    const t = make({ store: (() => { const s = memoryStore(); s.set(VISIT_KEY, '{"part":{}}'); s.set(VISITS_KEY, '[3]'); s.set(VISIT_WAIT_KEY, '{"a":1}'); return s; })() });
    t.v.show(); await play(t, 1);
    for (let s = 1; s < 4; s++) for (let m = 10; m < 25; m++) { t.v.mission(`s${s}m${m}`, true); for (let i = 0; i < 120; i++) t.v.tried(`s${s}m${m}`, true, 0); }
    t.v.error('\u65e5'.repeat(400)); t.v.leave(); await t.c.pass(0);
    expect(JSON.stringify(t.sent[0]!.r).length).toBeLessThan(VISIT_MOST); expect(t.sent[0]!.r.last).toBe('s3m24'); expect(readMissions(t.sent[0]!.r.map).length).toBeGreaterThan(15);
  });
});

describe('reading records', () => {
  it('takes nothing that does not belong there', () => {
    expect(tidyVisit({ app: 'x'.repeat(99), min: 1e9, battle: -4, hour: '5', name: 'Bob', like: 2, last: 7 })).toEqual({ app: 'x'.repeat(24), min: 1440, like: 2 });
    expect([tidyVisit(null), tidyVisit('a')]).toEqual([{}, {}]);
  });
  it('missions there and back', () => {
    const rows = [{ id: 's1m03', tries: 4, won: 1, cogs: 2, before: false }, { id: 's2m01', tries: 1, won: 1, cogs: 0, before: true }];
    expect(readMissions(missionsText(rows))).toEqual(rows);
    expect([missionsText(rows, 14), readMissions('s1m03:1/2 <b>:1/1/1 s1m04:0/0/0')]).toEqual(['s2m01:1/1/0+', [{ id: 's1m04', tries: 0, won: 0, cogs: 0, before: false }]]);
  });
});
