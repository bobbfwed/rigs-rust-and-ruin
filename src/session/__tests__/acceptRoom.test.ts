// A room received from the host is another browser's word: it is cleaned, and one of the wrong shape is
// refused, never thrown on. An unexpected error at the host changes nothing.

import { describe, it, expect, vi } from 'vitest';
import { createMatch } from '../../sim/index';
import { acceptRoom, isMatchState } from '../acceptRoom';
import { ClientSession } from '../clientSession';
import { fakeRules } from '../fakeRules';
import { memoryPair } from '../memoryConn';
import { PROTOCOL, parseClientMsg, parseHostMsg } from '../protocol';
import type { Room } from '../room';
import { SEAT_COLORS } from '../room';
import { ManualScheduler, allReady, hostOn, planOf, settle, table, tok } from './helpers';

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
async function live(): Promise<{ planning: Room; battle: Room }> {
  const t = await table(3);
  const planning = t.host.room;
  await allReady([t.me, ...t.p.map(j => j.client)]);
  return { planning, battle: t.host.room };
}

describe('a room from the host', () => {
  it('passes unchanged when it is well formed', async () => {
    const { planning, battle } = await live();
    expect(acceptRoom(copy(planning))).toEqual(planning);
    expect(acceptRoom(copy(battle))).toEqual(battle);
  });

  it('gets a known colour for every seat, without repeats, and clean names', async () => {
    const r = copy((await live()).planning) as unknown as { seats: Record<string, unknown>[]; waiting: unknown[] };
    r.seats[0]!.color = 'url(javascript:alert(1))';
    r.seats[1]!.color = 'blue';
    r.seats[2]!.color = 'blue';
    r.seats[0]!.name = '  Ann\u0007 the   Great and Terrible Host of Everything  ';
    r.seats[1]!.name = '   ';
    r.seats[2]!.name = 42;
    r.waiting = [{ id: 'w1', name: '\u0000\u0000' }];
    const ok = acceptRoom(r)!;
    expect(ok.seats.every(s => SEAT_COLORS.includes(s.color))).toBe(true);
    expect(new Set(ok.seats.map(s => s.color)).size).toBe(3);
    expect(ok.seats.map(s => s.name)).toEqual(['Ann the Great and Te', 'Seat 2', 'Seat 3']);
    expect(ok.waiting[0]!.name).toBe('Guest');
  });

  it('is refused with a device or steps of tuning that do not exist', async () => {
    const { planning } = await live();
    const fitted = (more: object): unknown => ({ ...planning, match: { ...planning.match!, rigs: planning.match!.rigs.map((r, i) => (i ? r : { ...r, ...more })) } });
    for (const good of [{}, { gear: 'jets' }, { gear: 'legs', engine: 3, tread: 0 }, { gear: 'gyro', tread: 1 }]) expect(acceptRoom(fitted(good)), JSON.stringify(good)).not.toBeNull();
    for (const bad of [{ gear: 'wings' }, { gear: null }, { gear: 1 }, { engine: 4 }, { engine: -1 }, { engine: 1.5 }, { tread: '2' }, { tread: NaN }, { tread: null }]) expect(acceptRoom(fitted(bad)), JSON.stringify(bad)).toBeNull();
  });

  it('is refused with anything that only a mission of the campaign has, unless the host is this very page', async () => {
    const { planning } = await live(), match = planning.match!;
    const bad: Room[] = [
      { ...planning, match: { ...match, rigs: match.rigs.map((r, i) => (i ? r : { ...r, ballast: 500 })) } },
      { ...planning, match: { ...match, last: { won: true, ticks: 1, spent: 0, cogs: [true, true, true, true], got: [] } } },
      { ...planning, match: { ...match, map: 'm-s1m01' } },
      { ...planning, match: { ...match, map: 'nowhere' } },
      { ...planning, settings: { ...planning.settings, map: 'm-s1m01' } },
    ];
    for (const b of bad) { expect(acceptRoom(copy(b))).toBeNull(); expect(acceptRoom(copy(b), true)).toEqual(b); }
    expect(isMatchState(copy(bad[1]!.match), match.rigs.length)).toBe(false);
  });

  it('gets the usual gravity and payout for settings that nobody knows; a match under one that nobody knows is refused', async () => {
    const { planning } = await live();
    const rules = (gravity: unknown, payout: unknown): Room => ({ ...planning, settings: { ...planning.settings, gravity, payout } } as Room);
    expect(acceptRoom(copy(rules('heavy', 3)))!.settings).toMatchObject({ gravity: 'heavy', payout: 3 });
    // (A host of an older version sends none at all.)
    for (const [g, p] of [['moon', 7], [undefined, undefined], [3, '2'], [null, null], [['low'], -1], ['toString', 1e9]]) expect(acceptRoom(copy(rules(g, p)))!.settings, String(g)).toMatchObject({ gravity: 'normal', payout: 1 });
    const match = createMatch({ map: 'quarry', seed: 4, seats: 3, gravity: 'fickle', payout: 2 });
    expect(isMatchState(copy(match), 3)).toBe(true);
    for (const bad of [{ gravity: 'moon' }, { gravity: 1 }, { gravity: null }, { payout: 7 }, { payout: '2' }, { payout: null }, { payout: -1 }]) expect(isMatchState({ ...copy(match), ...bad }, 3), JSON.stringify(bad)).toBe(false);
  });

  it('is refused when its shape is wrong, without throwing', async () => {
    const { planning, battle } = await live();
    const bad: unknown[] = [
      null, 5, 'room', [], {},
      { ...planning, seats: 'everyone' },
      { ...planning, seats: planning.seats.slice(0, 2) },
      { ...planning, seats: [...planning.seats, ...planning.seats, ...planning.seats] },
      { ...planning, seats: planning.seats.map(s => ({ ...s, index: 'x' })) },
      { ...planning, match: null },
      { ...planning, match: { ...planning.match!, rigs: planning.match!.rigs.slice(1) } },
      { ...planning, match: { ...planning.match!, wind: 'strong' } },
      { ...planning, phase: 'dancing' },
      { ...planning, hostSeat: 9 },
      { ...battle, battle: null },
      { ...battle, battle: { ...battle.battle!, plans: [null] } },
      { ...battle, battle: { ...battle.battle!, plans: [null, null, { build: 'much', orders: [] }] } },
    ];
    for (const b of bad) expect(acceptRoom(b)).toBeNull();
  });

  it('that is broken is ignored by the client session, which keeps the last good one', async () => {
    const good = (await live()).planning;
    const [hostEnd, clientEnd] = memoryPair();
    hostEnd.onmessage = (raw): void => {
      if ((raw as { t: string }).t === 'hello') hostEnd.send({ t: 'welcome', v: PROTOCOL, seat: 1, room: good, now: 1, app: 'dev' });
    };
    const c = new ClientSession(clientEnd, { name: 'Bea', token: tok('bea'), rules: fakeRules });
    await settle();
    expect(c.status).toBe('joined');
    const before = c.room;
    hostEnd.send({ t: 'room', room: { ...good, seats: 'nobody' }, now: 2 });
    hostEnd.send({ t: 'room', room: { ...good, match: null }, now: 2 });
    hostEnd.send({ t: 'fix', battle: 'b1', state: { v: 1 } });
    await settle();
    expect(c.room).toBe(before);
    expect(c.fixed).toBeNull();
    c.dispose();
  });
});

describe('messages of an unknown shape', () => {
  it('are not understood', () => {
    for (const m of [
      null, 7, { t: 'dance' }, { t: 'draft', round: 1 }, { t: 'draft', round: 1, plan: { build: [], orders: 'all' } }, { t: 'draft', round: 1, plan: { build: [1], orders: [] } },
      { t: 'ready', ready: 'yes' }, { t: 'result', battle: '', hash: null, ticks: 1 }, { t: 'result', battle: 'b', hash: 5, ticks: 1 }, { t: 'result', battle: 'b', hash: null, ticks: -1 },
      { t: 'color', color: 'mauve' }, { t: 'name' }, { t: 'name', name: 'x'.repeat(101) }, { t: 'botLevel', seat: 1, botId: 'genius' }, { t: 'kick' }, { t: 'sync', id: 5 },
    ]) expect(parseClientMsg(m)).toBeNull();
    expect(parseClientMsg({ t: 'draft', round: 1, plan: planOf(1) })).not.toBeNull();
    for (const m of [null, { t: 'room', now: 1 }, { t: 'closed', why: 'bored' }, { t: 'nope', id: null, error: 'no' }, { t: 'fix', battle: 'b', state: 5 }]) expect(parseHostMsg(m)).toBeNull();
  });
});

describe('an unexpected error at the host', () => {
  it('leaves the room unchanged, is answered INTERNAL, and the host keeps working', async () => {
    const sched = new ManualScheduler();
    let boom = false;
    const { host, me } = hostOn(sched, { rules: { ...fakeRules, createMatch: s => { if (boom) throw new Error('boom'); return fakeRules.createMatch(s); } } });
    await settle();
    await me.configure({ playerCount: 2 });
    await me.setSeat(1, 'bot');
    const before = host.room;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    boom = true;
    expect(await me.start()).toMatchObject({ ok: false, error: { code: 'INTERNAL' } });
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
    expect(host.room).toBe(before);
    boom = false;
    expect(await me.start()).toEqual({ ok: true });
  });
});

it('a beam with joints says which line it came from: two places, or the state is refused', () => {
  const s = createMatch({ map: 'terraces', seed: 1, seats: 2 });
  const withLine = (line: unknown): unknown => { const c = copy(s) as unknown as { rigs: { beams: Record<string, unknown>[] }[] }; c.rigs[0]!.beams[0]!.line = line; return c; };
  expect(isMatchState(withLine([30000, 31000]), 2)).toBe(true);
  for (const bad of [null, 7, [], [1], [1, 2, 3], ['1', 2], [1.5, 2], [-1, 2], [1, 70000]]) expect(isMatchState(withLine(bad), 2), JSON.stringify(bad)).toBe(false);
});
