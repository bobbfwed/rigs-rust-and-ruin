// What a guest's page shows before the host has answered (shownRoom.ts), over a link that takes 170 ms each way: at once, without ever
// jumping back after a yes, and back at the host's word after a no, a lost link or another host.

import { describe, expect, it } from 'vitest';
import type { MemoryHub, MemoryTransport } from '../../net/memory';
import { createMemoryHub } from '../../net/memory';
import { ClientSession } from '../clientSession';
import type { ActResult } from '../clientSession';
import { fakeRules } from '../fakeRules';
import { HostSession } from '../hostSession';
import type { ClientMsg } from '../protocol';
import type { Room, RoomSettings, SeatColor } from '../room';
import { SEAT_COLORS } from '../room';
import { applyOwn, landed, onTheWay, saidIn } from '../shownRoom';
import type { ChatOnTheWay } from '../shownRoom';
import { ManualScheduler, NAMES, hostOn, join, must, newLobby, planOf, settle, table, tok } from './helpers';

const WAY = 170;
const THERE_AND_BACK = 2 * WAY;

function freeze<T>(x: T): T {
  if (typeof x === 'object' && x !== null && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); }
  return x;
}

interface Guest { c: ClientSession; at: MemoryTransport; refused: string[] }
interface Slow { host: HostSession; me: ClientSession; sched: ManualScheduler; hub: MemoryHub; home: MemoryTransport; g: Guest[] }

/** Ann hosts; the others are WAY away. Nobody's `room` can be changed by anything: every one of them is frozen as it comes. */
async function slow(players: number, settings: Partial<RoomSettings> = {}, publicRoom = false): Promise<Slow> {
  const sched = new ManualScheduler();
  const { host, me } = hostOn(sched, { publicRoom });
  await settle();
  must(await me.configure({ playerCount: players, live: false, planMs: 0, ...settings }));
  const hub = createMemoryHub({ scheduler: sched, delivery: { delayMs: WAY } });
  const home = hub.transport();
  void home.host('KQMTV', conn => host.accept(conn));
  await sched.advance(WAY);
  const s: Slow = { host, me, sched, hub, home, g: [] };
  for (const name of NAMES.slice(1, players)) {
    const at = hub.transport(), coming = at.join('KQMTV');
    await sched.advance(WAY);
    const c = new ClientSession(await coming, { name, token: tok(name), rules: fakeRules, scheduler: sched, publicRoom });
    const guest: Guest = { c, at, refused: [] };
    c.subscribe(() => { freeze(c.room); });
    c.onChatRefused(r => { guest.refused.push(`${r.code}: ${r.text}`); });
    await sched.advance(3 * WAY);
    expect(c.status).toBe('joined');
    s.g.push(guest);
  }
  return s;
}

/** (What the host and its own page say to each other takes no time, so it comes first.) */
async function pass(s: Pick<Slow, 'sched'>, ms: number): Promise<void> { await settle(); await s.sched.advance(ms); }

async function startMatch(s: Slow): Promise<void> {
  const all = [s.me, ...s.g.map(g => g.c)].map(c => c.setReady(true));
  await pass(s, THERE_AND_BACK);
  (await Promise.all(all)).forEach(must);
  const started = s.me.start();
  await pass(s, WAY);
  must(await started);
}

/** Link `g` to a host again. */
async function again(s: Slow, g: Guest, quiet = false): Promise<void> {
  const coming = g.at.join('KQMTV');
  await pass(s, WAY);
  g.c.reattach(await coming, { quiet });
}

/** Every different thing a page shows from now on, one after the other. */
function watch<T>(c: ClientSession, pick: (r: Room) => T): T[] {
  const seen = [pick(c.shownRoom!)];
  c.subscribe(() => {
    const now = pick(c.shownRoom!);
    if (JSON.stringify(now) !== JSON.stringify(seen.at(-1))) seen.push(now);
  });
  return seen;
}
const lines = (r: Room): string[] => r.chat.map(e => e.text);

/** Nothing is on the way any more: every page shows the room of the host, and every colour is there once. */
function atRest(s: Slow): void {
  for (const { c } of s.g) {
    expect(c.shownRoom).toBe(c.room);
    expect(c.room!.seats).toEqual(s.host.room.seats);
    expect(c.room!.chat).toEqual(s.host.room.chat);
  }
  expect(new Set(s.host.room.seats.map(x => x.color)).size).toBe(s.host.room.seats.length);
}

describe('a change the host takes', () => {
  it('shows at once and stays: Ready, colour, name and team', async () => {
    const s = await slow(3, { teams: true }), { c } = s.g[0]!;
    const free = SEAT_COLORS.find(k => !s.host.room.seats.some(x => x.color === k))!;
    for (const [act, pick, now] of [
      [(): Promise<ActResult> => c.setReady(true), (r: Room): unknown => r.seats[1]!.ready, true],
      [(): Promise<ActResult> => c.setColor(free), (r: Room): unknown => r.seats[1]!.color, free],
      [(): Promise<ActResult> => c.setName('  cy '), (r: Room): unknown => r.seats[1]!.name, 'cy 2'],
      [(): Promise<ActResult> => c.setTeam(1, 0), (r: Room): unknown => r.seats[1]!.team, 0],
    ] as const) {
      const before = pick(c.room!), seen = watch(c, pick);
      const answer = act();
      expect(pick(c.shownRoom!)).toBe(now);
      expect([pick(c.room!), pick(s.host.room)]).toEqual([before, before]);
      const early = c.shownRoom!.seats;
      expect(c.shownRoom).toBe(c.shownRoom); // (made once, not at every look)
      await pass(s, THERE_AND_BACK);
      must(await answer);
      expect(seen).toEqual([before, now]);
      expect(c.room!.seats).toEqual(early);
      atRest(s);
    }
  });

  it('a change by somebody else meanwhile does not take it back', async () => {
    const s = await slow(3), [b, d] = [s.g[0]!.c, s.g[1]!.c];
    const seen = watch(b, r => r.seats[1]!.ready);
    void d.setReady(true);
    await pass(s, WAY);
    void b.setReady(true);
    await pass(s, WAY);
    expect([b.room!.seats[2]!.ready, b.room!.seats[1]!.ready]).toEqual([true, false]);
    await pass(s, WAY);
    expect(seen).toEqual([false, true]);
    atRest(s);
  });

  it('Ready on, off, on: the answers to the first two undo nothing', async () => {
    for (const planning of [false, true]) {
      const s = await slow(3), { c } = s.g[0]!;
      if (planning) await startMatch(s);
      const seen = watch(c, r => r.seats[1]!.ready);
      for (const on of [true, false, true]) { void c.setReady(on, planOf(1)); await pass(s, 50); }
      expect(seen).toEqual([false, true, false, true]);
      await pass(s, THERE_AND_BACK);
      expect(seen).toEqual([false, true, false, true]);
      expect(s.host.room.seats[1]!.ready).toBe(true);
      atRest(s);
    }
  });

  it('the last Ready of a round never changes the phase ahead of the host', async () => {
    const s = await slow(2), { c } = s.g[0]!;
    await startMatch(s);
    must(await s.me.setReady(true, planOf(0)));
    void c.setReady(true, planOf(1));
    expect([c.shownRoom!.phase, c.shownRoom!.seats[1]!.ready, c.room!.seats[1]!.ready]).toEqual(['planning', true, false]);
    await pass(s, THERE_AND_BACK);
    expect(c.shownRoom!.phase).toBe('battle');
  });

  it('the own seat comes back from the bot at once', async () => {
    const s = await slow(2), { c } = s.g[0]!;
    await startMatch(s);
    must(await s.me.setAutopilot(1, true));
    await pass(s, WAY);
    const seen = watch(c, r => r.seats[1]!.autopilot);
    void c.setAutopilot(1, false);
    expect(c.shownRoom!.seats[1]).toMatchObject({ autopilot: false, botId: null });
    expect(c.shownRoom!.log).toBe(c.room!.log); // (the news of it are the host's)
    await pass(s, THERE_AND_BACK);
    expect(seen).toEqual([true, false]);
    atRest(s);
  });
});

describe('a change the host refuses', () => {
  it('two take the same colour: the first at the host has it, the other one is back at the old one', async () => {
    const s = await slow(3), [b, d] = [s.g[0]!.c, s.g[1]!.c];
    const want = SEAT_COLORS[6]!, old = d.room!.seats[2]!.color;
    const hers = watch(b, r => r.seats[1]!.color), his = watch(d, r => r.seats[2]!.color);
    const first = b.setColor(want), second = d.setColor(want);
    expect([b.shownRoom!.seats[1]!.color, d.shownRoom!.seats[2]!.color]).toEqual([want, want]);
    await pass(s, THERE_AND_BACK);
    must(await first);
    expect(await second).toMatchObject({ ok: false, error: { code: 'COLOR_TAKEN' } });
    expect(hers).toHaveLength(2);
    expect(his).toEqual([old, want, old]);
    atRest(s);
    // At no moment does a page show one colour twice, and one somebody has is not shown as one's own at all.
    void d.setColor(want);
    expect(d.shownRoom!.seats[2]!.color).toBe(old);
  });

  it('a plan the rules refuse: not ready after all', async () => {
    const s = await slow(2), { c } = s.g[0]!;
    await startMatch(s);
    const seen = watch(c, r => r.seats[1]!.ready);
    const answer = c.setReady(true, { build: [], orders: Array.from({ length: 500 }, () => planOf(1).orders[0]!) });
    await pass(s, THERE_AND_BACK);
    expect(await answer).toMatchObject({ ok: false, error: { code: 'PLAN_TOO_LONG' } });
    expect(seen).toEqual([false, true, false]);
    atRest(s);
  });

  it('what is known to be refused is not shown: Ready without a plan or for another round, a name of nothing, a team without teams', async () => {
    const s = await slow(2), room = s.g[0]!.c.room!, me = { seat: 1, name: 'Bea' };
    const same = (r: Room, msg: ClientMsg): void => { expect(applyOwn(r, me, { msg, at: 0 }), JSON.stringify(msg)).toBe(r); };
    same(room, { t: 'name', name: ' \n ' });
    same(room, { t: 'team', seat: 1, team: 0 });
    same(room, { t: 'chat', text: 'x', team: true, id: 'a' });
    same(room, { t: 'say', say: 'hello', id: 'a' });
    same(room, { t: 'start' });
    await startMatch(s);
    const on = s.g[0]!.c.room!;
    same(on, { t: 'ready', ready: true, round: 1 });
    same(on, { t: 'ready', ready: true, round: 2, plan: planOf(1) });
    same(on, { t: 'color', color: SEAT_COLORS[6]! });
    same(on, { t: 'name', name: 'Zoe' });
  });
});

describe('the own chat messages', () => {
  it('stand at the end at once, and the host\'s copy takes their place', async () => {
    const s = await slow(3), { c } = s.g[0]!, d = s.g[1]!.c;
    must(await s.me.setReady(true));
    s.me.sendChat('before');
    await pass(s, WAY);
    const seen = watch(c, lines);
    expect(d.sendChat('from Cy')).toBe('sent');
    await pass(s, WAY / 2);
    expect(c.sendChat('  one \n')).toBe('sent');
    expect(c.sendChat('two')).toBe('sent');
    expect(c.shownRoom!.chat.map(e => [e.id, e.name, onTheWay(e)])).toEqual([[1, 'Ann', false], [2, 'Bea', true], [3, 'Bea', true]]);
    expect(saidIn(c.shownRoom!.chat)).toEqual(c.room!.chat);
    expect(c.ownChat.size).toBe(0);
    await pass(s, THERE_AND_BACK);
    expect(seen).toEqual([['before'], ['before', 'one'], ['before', 'one', 'two'], ['before', 'from Cy', 'one', 'two']]);
    expect([...c.ownChat]).toEqual([3, 4]);
    expect(s.g[0]!.refused).toEqual([]);
    atRest(s);
  });

  it('in a public room: phrases and emoji with their ids', async () => {
    const s = await slow(2, {}, true), { c } = s.g[0]!;
    c.say('e-up');
    expect(c.shownRoom!.chat).toMatchObject([{ seat: 1, name: 'Bea', say: 'e-up', text: '👍' }]);
    await pass(s, THERE_AND_BACK);
    expect(c.shownRoom!.chat).toMatchObject([{ id: 1, say: 'e-up' }]);
    atRest(s);
  });

  it('only for the own team, with its mark', async () => {
    const s = await slow(4, { teams: true }), { c } = s.g[0]!;
    c.sendChat('psst', true);
    expect(c.shownRoom!.chat).toMatchObject([{ text: 'psst', team: 1 }]);
    await pass(s, THERE_AND_BACK);
    expect(c.shownRoom!.chat).toMatchObject([{ text: 'psst', team: 1 }]);
    expect(s.g[1]!.c.shownRoom!.chat).toEqual([]);
  });

  it('one the host refuses goes, and the one after it stays', async () => {
    const s = await slow(2), { c, refused } = s.g[0]!;
    // (Five that this page's own limit does not know of: another clock.)
    const limit = (c as unknown as { chatLimit: { take(now: number): boolean } }).chatLimit;
    limit.take = (): boolean => true;
    for (let i = 1; i <= 6; i++) c.sendChat(`m${i}`);
    expect(lines(c.shownRoom!)).toHaveLength(6);
    await pass(s, THERE_AND_BACK);
    expect(lines(c.shownRoom!)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
    expect(refused).toEqual(['CHAT_TOO_FAST: m6']);
    atRest(s);
  });

  it('the host\'s copies are found again by sender and text, in order', () => {
    const e = (id: number, seat: number, text: string, key?: string): ChatOnTheWay => ({ id, seat, text, name: '', at: 0, ...(key ? { key } : {}) }) as ChatOnTheWay;
    const gone = [e(5, 1, 'hm', 'a'), e(6, 1, 'hm', 'b'), e(7, 1, 'no', 'c')], fresh = [e(5, 0, 'hm'), e(6, 1, 'hm'), e(7, 1, 'hm')];
    expect([...landed(gone, fresh)].map(([f, g]) => [f.id, g.key])).toEqual([[6, 'a'], [7, 'b']]);
  });
});

describe('the link', () => {
  it('lost with commands waiting: the page is at the host\'s word at once, and the text comes back after the welcome', async () => {
    const s = await slow(2), g = s.g[0]!;
    const old = g.c.room!.seats[1]!;
    const answers = [g.c.setReady(true), g.c.setColor(SEAT_COLORS[6]!)];
    g.c.sendChat('are you there?');
    await pass(s, WAY / 2);
    s.hub.sever(g.at);
    await settle();
    expect(g.c.status).toBe('connecting');
    expect(g.c.shownRoom).toBe(g.c.room);
    expect(g.c.shownRoom!.seats[1]).toEqual(old);
    for (const a of answers) expect(await a).toMatchObject({ ok: false, error: { code: 'CLOSED' } });
    await again(s, g);
    await pass(s, THERE_AND_BACK);
    expect(g.c.status).toBe('joined');
    expect(g.refused).toEqual(['CLOSED: are you there?']);
    atRest(s);
  });

  it('lost after the host got the message, before its answer: it is simply there again', async () => {
    const s = await slow(2), g = s.g[0]!;
    g.c.sendChat('got it?');
    await pass(s, WAY + 10);
    expect(lines(s.host.room)).toEqual(['got it?']);
    s.hub.sever(g.at);
    await settle();
    expect(lines(g.c.shownRoom!)).toEqual([]);
    await again(s, g);
    await pass(s, THERE_AND_BACK);
    expect(lines(g.c.shownRoom!)).toEqual(['got it?']);
    expect([g.refused, [...g.c.ownChat]]).toEqual([[], [1]]);
  });

  it('a quiet rejoin: what sets a value stays and is said again; a message stays only if the host has it', async () => {
    const s = await slow(2), g = s.g[0]!;
    const ready = watch(g.c, r => r.seats[1]!.ready), said = watch(g.c, lines);
    g.c.sendChat('heard');
    await pass(s, WAY);
    for (const l of s.hub.links()) { l.mute('to-host'); l.mute('to-joiner'); }
    const answer = g.c.setReady(true);
    g.c.sendChat('unheard');
    await pass(s, 1000);
    // (What was under way when the link fell silent still came.)
    expect([ready, said.at(-1)]).toEqual([[false, true], ['heard', 'unheard']]);
    await again(s, g, true);
    await pass(s, 4 * WAY);
    must(await answer);
    expect(ready).toEqual([false, true]);
    expect(said).toEqual([[], ['heard'], ['heard', 'unheard'], ['heard']]);
    expect(g.refused).toEqual(['CLOSED: unheard']);
    atRest(s);
  });

  it('another player takes over with commands waiting: nothing is left that the new host does not have', async () => {
    const s = await slow(3), [b, d] = s.g as [Guest, Guest];
    void b.c.setReady(true);
    void d.c.setReady(true);
    void d.c.setColor(SEAT_COLORS[6]!);
    d.c.sendChat('hello?');
    await pass(s, WAY / 2);
    s.hub.kill(s.home);
    s.host.dispose();
    await pass(s, WAY);
    expect(d.c.shownRoom).toBe(d.c.room);
    const room = b.c.room!;
    expect(room.seats[1]!.ready).toBe(false);
    const next = new HostSession({ code: 'KQMTV', hostName: 'x', hostToken: tok('Bea'), rules: fakeRules, room, hostSeat: 1, scheduler: s.sched, workClock: (): number => 0 });
    b.c.reattach(next.connectLocal(), { local: true });
    void b.at.host('KQMTV', conn => next.accept(conn));
    await pass(s, WAY);
    await again(s, d);
    await pass(s, THERE_AND_BACK);
    expect([b.c.status, d.c.status]).toEqual(['joined', 'joined']);
    for (const { c } of [b, d]) {
      expect(c.shownRoom).toBe(c.room);
      expect(c.room!.seats).toEqual(next.room.seats);
      expect(c.room!.chat).toEqual([]);
    }
    expect(next.room.seats[2]!.ready).toBe(false);
    expect(d.refused).toEqual(['CLOSED: hello?']);
  });

  it('closed for good: nothing waits, and the text is not lost', async () => {
    const s = await slow(2), g = s.g[0]!;
    g.c.sendChat('wait');
    void g.c.setReady(true);
    void s.me.kick(1);
    await pass(s, WAY - 1);
    expect(g.c.shownRoom!.seats[1]!.ready).toBe(true);
    await pass(s, 1);
    expect([g.c.closedWhy, g.c.shownRoom === g.c.room, g.refused]).toEqual(['kicked', true, ['CLOSED: wait']]);
  });
});

describe('the same as the host does', () => {
  /** A small row of numbers that is the same every time. */
  const dice = (seed: number) => (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };

  it('for hundreds of commands of every kind: the seats are those the host makes, or it refuses and nothing was shown', async () => {
    const roll = dice(7);
    let shown = 0, refused = 0;
    for (const teams of [false, true]) {
      const l = await newLobby({ settings: { playerCount: 6, teams } });
      const p = ['Bea', 'Cy', 'Dee'].map(n => join(l.host, n));
      await settle();
      must(await l.me.setSeat(4, 'bot'));
      await settle();
      for (let i = 0; i < 250; i++) {
        const { client } = p[roll(3)]!, before = freeze(client.room!), seat = client.seat!;
        const color = SEAT_COLORS[roll(SEAT_COLORS.length)]! as SeatColor, name = ['Ann', 'bea', 'Cy ', ' Dee', 'Zoe', '', 'A name that is far too long'][roll(7)]!;
        const msg = ([{ t: 'ready', ready: roll(2) === 1 }, { t: 'color', color }, { t: 'name', name }, { t: 'team', seat: roll(4) ? seat : roll(6), team: roll(2) as 0 | 1 }, { t: 'autopilot', seat, on: false }] as ClientMsg[])[roll(5)]!;
        const early = applyOwn(before, { seat, name: '' }, { msg, at: 0 });
        const r = await (msg.t === 'ready' ? client.setReady(msg.ready) : msg.t === 'color' ? client.setColor(msg.color) : msg.t === 'name' ? client.setName(msg.name) : msg.t === 'team' ? client.setTeam(msg.seat, msg.team) : client.setAutopilot(seat, false));
        await settle();
        expect(early.seats, JSON.stringify(msg)).toEqual(l.host.room.seats);
        if (!r.ok) { refused++; expect(early).toBe(before); } else if (early !== before) shown++;
      }
    }
    expect(shown).toBeGreaterThan(150);
    expect(refused).toBeGreaterThan(50);
  }, 30_000);

  it('a host\'s own page shows its room as it is', async () => {
    const t = await table(2, {}, { start: false });
    const seen: boolean[] = [];
    t.me.subscribe(() => { seen.push(t.me.shownRoom === t.me.room); });
    void t.me.setReady(true);
    t.me.sendChat('hi');
    expect(t.me.shownRoom).toBe(t.me.room);
    await settle();
    expect(seen.length > 0 && seen.every(Boolean)).toBe(true);
  });
});
