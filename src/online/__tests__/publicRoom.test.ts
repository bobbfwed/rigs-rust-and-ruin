// What the pages in a public room say about their devices: to a host who is a stranger, on every way into the room and back.
import { describe, expect, it } from 'vitest';
import type { Conn } from '../../net/conn';
import { roomToken, seatMark } from '../../session/publicRoom';
import { OnlineRoom } from '../onlineRoom';
import type { World } from './helpers';
import { newWorld, pass, pump, settled, tokenFor } from './helpers';

type Net = Omit<World, 'rooms'>;
/** Everything that leaves the page of player `i`, whoever it is for. */
function listen(w: Net, i: number): string[] {
  const t = w.transports[i]!, sent: string[] = [], join = t.join.bind(t), host = t.host.bind(t);
  const tap = (c: Conn): Conn => { const send = c.send.bind(c); c.send = (m): void => { sent.push(JSON.stringify(m)); send(m); }; return c; };
  t.join = async (code): Promise<Conn> => tap(await join(code));
  t.host = (code, on): ReturnType<typeof host> => host(code, c => on(tap(c)));
  return sent;
}
const tokens = (sent: string[]): string[] => sent.map(s => JSON.parse(s) as { t: string; token?: string }).filter(m => m.t === 'hello').map(m => m.token!);

async function open(w: Net, n: number): Promise<OnlineRoom[]> {
  const host = await settled(w, OnlineRoom.host(w.opts(0))), rooms = [host];
  await settled(w, host.client.configure({ playerCount: n, live: false }));
  for (let i = 1; i < n; i++) rooms.push(await settled(w, OnlineRoom.join({ ...w.opts(i), code: host.code })));
  return rooms;
}

describe('the device token in a public room', () => {
  it('never leaves the page: joining, coming back, taking over and as the host; the seat is found again all the same', async () => {
    const w = newWorld({}, { publicRoom: true }), sent = [0, 1, 2].map(i => listen(w, i));
    const rooms = await open(w, 3), [ann, bea, cy] = rooms as [OnlineRoom, OnlineRoom, OnlineRoom], { code } = ann;
    for (const r of rooms) await settled(w, r.client.setReady(true));
    await settled(w, ann.client.start());
    expect(ann.hostSession!.room.seats.map(s => s.mark)).toEqual(['Ann', 'Bea', 'Cy'].map(n => seatMark(roomToken(tokenFor(n), code))));
    // Cy's link drops ...
    w.hub.sever(w.transports[2]!);
    await pump(w.hub, w.clock, () => cy.status === 'reconnecting');
    await pump(w.hub, w.clock, () => cy.status === 'online' && cy.client.status === 'joined' && ann.hostSession!.room.seats[2]!.connected);
    expect(cy.client.seat).toBe(2);
    // ... then the host is gone, and Bea takes over ...
    w.hub.kill(w.transports[0]!);
    ann.leave();
    await pump(w.hub, w.clock, () => bea.role === 'host' && cy.status === 'online' && cy.client.status === 'joined');
    expect([bea.client.seat, cy.client.seat]).toEqual([1, 2]);
    // ... and Ann comes back to her seat from a new page, under another name.
    const t = w.hub.transport(), again = await settled(w, OnlineRoom.join({ ...w.opts(0), transport: t, name: 'Anna', code }));
    expect(again.client.seat).toBe(0);
    expect(bea.hostSession!.room.seats[0]).toMatchObject({ name: 'Ann', connected: true });

    expect(tokens(sent[2]!)).toEqual(Array(3).fill(roomToken(tokenFor('Cy'), code)));
    const all = [...sent.flat(), JSON.stringify(bea.hostSession!.room)].join('\n');
    for (const n of ['Ann', 'Bea', 'Cy']) expect(all).not.toContain(tokenFor(n));
    for (const r of [bea, cy, again]) r.leave();
  });

  it('is another one in every room, so that a host cannot use it anywhere else', async () => {
    const w = newWorld({}, { publicRoom: true }), sent = listen(w, 1);
    const one = await open(w, 2);
    for (const r of one) r.leave();
    await pass(w, 1000);
    const two = await open(w, 2), [a, b] = tokens(sent);
    expect(one[0]!.code).not.toBe(two[0]!.code);
    expect(a).not.toBe(b);
    for (const r of two) r.leave();
    // What such a host would do with it: come into a room with a code, where the player is away.
    const c = newWorld(), code = await open(c, 3);
    for (const r of code) await settled(c, r.client.setReady(true));
    await settled(c, code[0]!.client.start());
    code[1]!.leave();
    await pump(c.hub, c.clock, () => !code[0]!.hostSession!.room.seats[1]!.connected);
    const thief = await settled(c, OnlineRoom.join({ ...c.opts(5), token: a!, name: 'Thief', code: code[0]!.code }));
    expect(thief.client.seat).toBeNull();
    for (const r of [...code, thief]) r.leave();
  });

  it('a room with a code knows a device as before', async () => {
    const w = newWorld(), sent = listen(w, 1), rooms = await open(w, 2);
    expect(tokens(sent)).toEqual([tokenFor('Bea')]);
    expect(JSON.stringify(rooms[0]!.hostSession!.room)).not.toContain('"mark"');
    for (const r of rooms) r.leave();
  });
});
