// Public rooms: phrases and emoji instead of typing, on the host's side and on everybody else's; names of strangers; removed players stay
// out; and nothing of all this in a room with a code.
import { describe, expect, it } from 'vitest';
import { acceptRoom } from '../acceptRoom';
import { CHAT_RATE_COUNT, normalizeChat } from '../chat';
import { EMOJI, PHRASES, isEmoji, isSay, sayText } from '../phrases';
import { cleanPublicName, isKnownLine, plainVersion, refusalText, seatMark } from '../publicRoom';
import { VERSION_NOTICE_MS } from '../hostSession';
import type { Room } from '../room';
import { newLobbyRoom } from '../room';
import type { Joined, Table } from './helpers';
import { allReady, join, must, newLobby, planOf, rejoin, settle, table, takeOver, tok, until } from './helpers';

const PUB = { publicRoom: true, join: { publicRoom: true } };
/** What a page sends that was changed by somebody. */
const forge = async (j: Joined, msg: object): Promise<void> => { j.clientEnd.send(msg); await settle(); };
const lastNope = (j: Joined): string | null => {
  const n = j.heard.map(t => JSON.parse(t) as { t: string; error?: { code: string } }).filter(m => m.t === 'nope').at(-1);
  return n?.error?.code ?? null;
};
const open = (n = 3): Promise<Table> => table(n, {}, { ...PUB, start: false });

describe('the tables', () => {
  it('hold 16 to 24 short phrases and about eight emoji, each with an id of its own', () => {
    expect(PHRASES.length).toBeGreaterThanOrEqual(16);
    expect(PHRASES.length).toBeLessThanOrEqual(24);
    expect(EMOJI).toHaveLength(8);
    const all = [...PHRASES, ...EMOJI];
    expect(new Set(all.map(r => r.id)).size).toBe(all.length);
    expect(new Set(all.map(r => r.text)).size).toBe(all.length);
    for (const p of PHRASES) expect(p.text.length).toBeLessThanOrEqual(40);
    expect([isEmoji('e-up'), isEmoji('hello'), isSay('e-up'), isSay('toString'), isSay('')]).toEqual([true, false, true, false, false]);
  });
});

describe('talking in a public room', () => {
  it('phrases and emoji arrive at everybody, with the words of the table', async () => {
    const t = await open();
    expect(t.host.room.public).toBe(true);
    expect(t.p[0]!.client.say('luck')).toBe('sent');
    expect(t.me.say('e-clap')).toBe('sent');
    await settle();
    for (const c of [t.me, ...t.p.map(j => j.client)]) {
      expect(c.room!.public).toBe(true);
      expect(c.room!.chat.map(e => [e.seat, e.name, e.say, e.text])).toEqual([[1, 'Bea', 'luck', sayText('luck')], [0, 'Ann', 'e-clap', '👏']]);
    }
    t.host.dispose();
  });

  it('the host refuses typed text and unknown ids, whatever page sends them', async () => {
    const t = await open(), bea = t.p[0]!;
    expect(bea.client.sendChat('hi there')).toBe('empty'); // (its own page does not even send it)
    await forge(bea, { t: 'chat', text: 'hi there', id: 'x1' });
    expect(lastNope(bea)).toBe('CHAT_KIND');
    await forge(bea, { t: 'say', say: 'buy my things', id: 'x2' });
    expect(lastNope(bea)).toBe('BAD_MESSAGE');
    await forge(bea, { t: 'say', say: 'hello', text: 'buy my things', id: 'x3' });
    expect(t.host.room.chat.map(e => e.text)).toEqual([sayText('hello')]);
    t.host.dispose();
  });

  it('has the same rate limit as the chat', async () => {
    const t = await open(), bea = t.p[0]!;
    for (let i = 0; i < CHAT_RATE_COUNT; i++) expect(bea.client.say('e-up')).toBe('sent');
    expect(bea.client.say('e-up')).toBe('too-fast');
    await settle();
    await forge(bea, { t: 'say', say: 'e-up', id: 'x' });
    expect(lastNope(bea)).toBe('CHAT_TOO_FAST');
    expect(t.host.room.chat).toHaveLength(CHAT_RATE_COUNT);
    t.host.dispose();
  });

  it('works for one team too', async () => {
    const t = await table(4, { teams: true }, { ...PUB, start: false });
    expect(t.p[1]!.client.say('left', true)).toBe('sent'); // (seat 2 is in Ann's team)
    await settle();
    expect([t.me, ...t.p.map(j => j.client)].map(c => c.room!.chat.length)).toEqual([1, 0, 1, 0]);
    expect(t.me.room!.chat[0]).toMatchObject({ say: 'left', team: 0 });
    t.host.dispose();
  });

  it('a room with a code is as before: typed text, and no phrases', async () => {
    const t = await table(2, {}, { start: false }), bea = t.p[0]!;
    expect(t.host.room).not.toHaveProperty('public');
    expect(bea.client.say('hello')).toBe('empty');
    await forge(bea, { t: 'say', say: 'hello', id: 'x' });
    expect(lastNope(bea)).toBe('CHAT_KIND');
    expect(bea.client.sendChat('typed')).toBe('sent');
    await settle();
    expect(t.me.room!.chat).toMatchObject([{ text: 'typed', seat: 1 }]);
    expect(t.me.room!.chat[0]).not.toHaveProperty('say');
    // Also when its host says it is a public one: the page knows by which way it came.
    expect(acceptRoom({ ...newLobbyRoom('KQMTV', 'Ann'), public: true })).not.toHaveProperty('public');
    t.host.dispose();
  });
});

describe('what a page takes from a host it does not know', () => {
  const room = (over: object): Room => acceptRoom(JSON.parse(JSON.stringify({ ...newLobbyRoom('KQMTV', 'Ann'), ...over })), false, true)!;

  it('drops typed text, and uses its own words for the ids', () => {
    const chat = [
      { id: 1, seat: 0, name: 'Ann', text: 'come to my site', at: 5 }, { id: 2, seat: 0, name: 'Ann', text: 'come to my site', say: 'hello', at: 6 },
      { id: 3, seat: 0, name: 'Ann', text: 'x', say: 'nothing', at: 7 }, { id: 4, seat: 1, name: 'B\u202eea\u200b', say: 'e-wow', at: 8 },
    ];
    expect(normalizeChat(chat, 4, true)).toEqual([
      { id: 2, seat: 0, name: 'Ann', text: sayText('hello'), say: 'hello', at: 6 }, { id: 4, seat: 1, name: 'Bea', text: '😮', say: 'e-wow', at: 8 },
    ]);
    const seen = room({ chat, public: undefined });
    expect(seen.public).toBe(true);
    expect(seen.chat).toHaveLength(2);
  });

  it('shows only the game\'s own sentences of the log, about people at the table', () => {
    const log = ['The match begins.', 'Ann took over as host.', 'Come to my site.', 'Buy at evil dot com took over as host.', 'Team A wins the match: Ann.', 'Team A wins the match: Ann, evil.']
      .map((text, i) => ({ id: i + 1, seat: null, text }));
    expect(room({ log }).log.map(e => e.id)).toEqual([1, 2, 5]);
  });

  it('knows every sentence a host really writes', async () => {
    const t = await table(3, { awayGraceMs: 1000 }, PUB), [bea, cy] = t.p as [Joined, Joined];
    await allReady([t.me, bea.client, cy.client]);
    await until(t.host, t.sched, r => r.phase === 'planning' && r.match!.round === 2);
    bea.clientEnd.close();
    await t.sched.advance(3000);
    rejoin(t.host, bea);
    await settle();
    must(await t.me.kick(1));
    must(await t.me.setBotLevel(1, 'hard'));
    cy.client.bye();
    cy.clientEnd.close();
    await settle();
    must(await t.me.setBotLevel(2, 'easy'));
    await t.sched.advance(3000);
    const names = t.host.room.seats.map(s => s.name), { log } = t.host.room;
    expect(log.length).toBeGreaterThan(7);
    expect(log.filter(e => !isKnownLine(e.text, names)).map(e => e.text)).toEqual([]);
    expect(t.me.room!.log).toEqual(log);
    t.host.dispose();
  });

  it('takes neither its refusals nor its version for text to show', () => {
    expect(refusalText('come to my site')).toBe('The host did not accept that.');
    expect(refusalText('toString')).toBe('The host did not accept that.');
    expect(plainVersion('0.2.3+abc1234')).toBe('0.2.3+abc1234');
    expect(plainVersion('come to my site')).toBeNull();
  });
});

describe('names of strangers', () => {
  it('lose direction controls and everything that cannot be seen', () => {
    expect(cleanPublicName('  A\u202en\u2066n\u200b\u200d\u3164 ')).toBe('Ann');
    expect(cleanPublicName('A\u0301\u0301\u0301\u0301\u0301nn')).toBe('A\u0301\u0301nn');
    expect(cleanPublicName('Zo\u00eb \u4e2d\u6587')).toBe('Zo\u00eb \u4e2d\u6587');
    expect(cleanPublicName(`${'x'.repeat(19)}\u{1f600}`)).toBe('x'.repeat(19));
    expect(cleanPublicName('\u200b\u2060')).toBe('');
    expect(cleanPublicName(7)).toBe('');
  });

  it('are cleaned by the host, when joining and when changed later; nobody is without one', async () => {
    const t = await newLobby({ publicRoom: true });
    const a = join(t.host, 'B\u202eea', tok('b'), { publicRoom: true }), b = join(t.host, '\u200b\u200b', tok('c'), { publicRoom: true });
    await settle();
    expect(t.host.room.seats.map(s => s.name).slice(0, 3)).toEqual(['Ann', 'Bea', 'Player']);
    must(await a.client.setName('An\u200bn'));
    expect(t.host.room.seats[1]!.name).toBe('Ann 2'); // (does not pass for the host)
    expect(b.client.room!.seats[1]!.name).toBe('Ann 2');
    t.host.dispose();
  });
});

describe('a player the host of a public room removes', () => {
  it('stays out of the lobby, also from a new page; others come in', async () => {
    const t = await open(3);
    must(await t.me.kick(1));
    await t.sched.advance(100);
    expect(t.p[0]!.client.closedWhy).toBe('kicked');
    const again = join(t.host, 'Somebody', tok('Bea'), { publicRoom: true });
    await settle();
    expect(again.client.closedWhy).toBe('kicked');
    expect(t.host.room.seats[1]!.kind).toBe('open');
    const dee = join(t.host, 'Dee', tok('Dee'), { publicRoom: true });
    await settle();
    expect(dee.client.seat).toBe(1);
    t.host.dispose();
  });

  it('stays out of the match, and nobody gets the seat by its name', async () => {
    const t = await table(3, {}, PUB);
    must(await t.me.kick(1));
    await t.sched.advance(100);
    const again = join(t.host, 'Bea', tok('Bea'), { publicRoom: true }), other = join(t.host, 'Bea', tok('Other'), { publicRoom: true });
    await settle();
    expect(again.client.closedWhy).toBe('kicked');
    expect(other.client.seat).toBeNull();
    expect(t.host.room.seats[1]).toMatchObject({ connected: false, autopilot: true });
    t.host.dispose();
  });

  it('stays out also when the player had already lost the connection', async () => {
    const t = await open(3);
    t.p[0]!.clientEnd.close();
    await settle();
    must(await t.me.kick(1));
    const again = join(t.host, 'Bea', tok('Bea'), { publicRoom: true });
    await settle();
    expect(again.client.closedWhy).toBe('kicked');
    t.host.dispose();
  });

  it('is not kept out of a room with a code', async () => {
    const t = await table(3, {}, { start: false });
    must(await t.me.kick(1));
    await t.sched.advance(100);
    const again = join(t.host, 'Bea', tok('Bea'));
    await settle();
    expect(again.client.seat).toBe(1);
    t.host.dispose();
  });

  it('nobody can read a device token out of the room', async () => {
    const t = await open(3);
    must(await t.me.kick(1));
    expect(t.host.room.barred).toEqual([seatMark(tok('Bea'))]);
    expect(t.host.room.seats.map(s => s.mark)).toEqual([seatMark(tok('ann')), undefined, seatMark(tok('Cy'))]);
    for (const n of ['ann', 'Bea', 'Cy']) expect(JSON.stringify(t.host.room)).not.toContain(tok(n));
    // Everybody sees the marks, so nobody may be able to work out a token that fits one: at least 128 bits of a real hash.
    expect(seatMark(tok('Bea'))).toMatch(/^[0-9a-f]{32,}$/);
    expect(acceptRoom(JSON.parse(JSON.stringify(t.host.room)), false, true)!.seats).toEqual(t.host.room.seats);
    expect(acceptRoom(JSON.parse(JSON.stringify(t.host.room)))!.seats.some(s => 'mark' in s)).toBe(false);
    t.host.dispose();
  });
});

describe('whose seat it is in a public room', () => {
  const PLAYER = { publicRoom: true };

  it('nobody gets the seat of an away player by the name, and removing a stranger does not bar the player', async () => {
    const t = await table(3, {}, PUB), bea = t.p[0]!;
    bea.clientEnd.close();
    await settle();
    const thief = join(t.host, 'Bea', tok('Thief'), PLAYER);
    await settle();
    expect(thief.client.seat).toBeNull();
    // Even if the host gives it the seat and removes it again: that device is out, Bea is not.
    must(await t.me.assign(t.host.room.waiting[0]!.id, 1));
    expect(thief.client.seat).toBe(1);
    must(await t.me.kick(1));
    await t.sched.advance(100);
    expect(t.host.room.barred).toEqual([seatMark(tok('Thief'))]);
    rejoin(t.host, bea);
    await settle();
    expect(bea.client.closedWhy).toBeNull();
    t.host.dispose();
  });

  it('nor does somebody who waited under that name when the player lost the connection; the player does', async () => {
    const t = await table(3, {}, PUB), [bea, cy] = t.p as [Joined, Joined];
    cy.clientEnd.close();
    await settle();
    const thief = join(t.host, 'Bea', tok('Thief'), PLAYER);
    await settle();
    bea.clientEnd.close();
    await settle();
    expect(thief.client.seat).toBeNull();
    rejoin(t.host, bea);
    await settle();
    expect(bea.client.seat).toBe(1);
    t.host.dispose();
  });

  it('after a hand-over each seat goes back to its device, whatever it is called now, and to nobody else', async () => {
    const t = await table(4, {}, PUB), [bea, cy, dee] = t.p as [Joined, Joined, Joined];
    const next = await takeOver(t.host, bea, [cy]);
    const thief = join(next, 'Dee', tok('Thief'), PLAYER);
    await settle();
    expect(thief.client.seat).toBeNull();
    expect(cy.client.seat).toBe(2);
    const back = join(next, 'Somebody', tok('Dee'), PLAYER);
    await settle();
    expect(back.client.seat).toBe(3);
    void dee;
    next.dispose();
  });

  it('a player who was away at the hand-over and is removed by the new host stays out', async () => {
    const t = await table(4, {}, PUB), [bea, cy, dee] = t.p as [Joined, Joined, Joined];
    dee.clientEnd.close();
    await settle();
    const next = await takeOver(t.host, bea, [cy]);
    must(await bea.client.kick(3));
    const back = join(next, 'Dee', tok('Dee'), PLAYER);
    await settle();
    expect(back.client.closedWhy).toBe('kicked');
    next.dispose();
  });

  it('a removed player who waits in a second tab as well is out there, too, and gets no seat after the match', async () => {
    const t = await table(3, {}, PUB), cy = t.p[1]!;
    cy.clientEnd.close();
    await settle();
    const tabs = [join(t.host, 'Zed', tok('Zed'), PLAYER), join(t.host, 'Zed', tok('Zed'), PLAYER)];
    await settle();
    expect(t.host.room.waiting.length).toBeGreaterThan(0);
    must(await t.me.assign(t.host.room.waiting[0]!.id, 2));
    await settle();
    expect(tabs.filter(z => z.client.seat === 2)).toHaveLength(1);
    must(await t.me.kick(2));
    await settle();
    for (const z of tabs) expect(z.client.closedWhy).not.toBeNull();
    expect(t.host.room.waiting).toEqual([]);
    t.host.dispose();
  });

  it('a host who leaves cannot bar the one who follows', async () => {
    const t = await table(3, {}, PUB), [bea, cy] = t.p as [Joined, Joined], mark = t.host.room.seats[1]!.mark!;
    expect(mark).toMatch(/^[0-9a-f]{40}$/);
    const next = await takeOver(t.host, bea, [cy], { room: { ...structuredClone(bea.client.room!), barred: [mark] } });
    expect(next.room.barred).toEqual([]);
    expect([bea.client.closedWhy, bea.client.seat, cy.client.seat]).toEqual([null, 1, 2]);
    next.dispose();
  });
});

describe('a player with another version who comes to a public room', () => {
  const said = (t: { host: Table['host'] }): { name: string; app: string | null }[] => { const all: { name: string; app: string | null }[] = []; t.host.onVersionRefused(r => all.push(r)); return all; };

  it('is told to the host without any words of theirs, and not again and again', async () => {
    const t = await open(2), heard = said(t);
    const knock = async (name: string, appVersion: string): Promise<void> => { join(t.host, name, tok(name), { publicRoom: true, appVersion }); await settle(); };
    await knock('Eve', 'come to my site');
    await knock('Eve', '9.9.9');
    await knock('Fay', '9.9.9');
    expect(heard).toEqual([{ name: 'Eve', app: null }]);
    await t.sched.advance(VERSION_NOTICE_MS);
    await knock('Fay', '9.9.9');
    expect(heard.slice(1)).toEqual([{ name: 'Fay', app: '9.9.9' }]);
    t.host.dispose();
  });

  it('is not mentioned at all after having been removed', async () => {
    const t = await open(3), heard = said(t);
    must(await t.me.kick(1));
    const again = join(t.host, 'Bea', tok('Bea'), { publicRoom: true, appVersion: '9.9.9' });
    await settle();
    expect(again.client.closedWhy).toBe('kicked');
    expect(heard).toEqual([]);
    t.host.dispose();
  });
});

describe('another player takes a public room over', () => {
  it('it stays one: phrases only, and whoever was removed stays out', async () => {
    const t = await table(4, {}, PUB), [bea, cy, dee] = t.p as [Joined, Joined, Joined];
    dee.client.say('hello');
    await settle();
    must(await t.me.kick(3));
    await t.sched.advance(100);
    const next = await takeOver(t.host, bea, [cy]);
    expect(next.room.public).toBe(true);
    expect(next.room.chat.map(e => e.say)).toEqual(['hello']);
    await forge(cy, { t: 'chat', text: 'typed', id: 'x' });
    expect(next.room.chat).toHaveLength(1);
    expect(cy.client.say('bye')).toBe('sent');
    await settle();
    expect(bea.client.room!.chat.at(-1)).toMatchObject({ say: 'bye', seat: 2 });
    const again = join(next, 'Dee', tok('Dee'), { publicRoom: true });
    await settle();
    expect(again.client.closedWhy).toBe('kicked');
    must(await cy.client.setReady(true, planOf(3)));
    next.dispose();
  });
});
