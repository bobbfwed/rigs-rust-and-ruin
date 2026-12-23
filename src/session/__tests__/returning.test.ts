// A returning player gets their own seat back, exactly once: the same device taking over a seat that still looks connected, a page told it was
// replaced that must not take the seat back by itself, the host's own device opening the invite
// link, a player back from another browser, the seat a bot played meanwhile, and the lobby's hold
// on a seat whose link closed.

import { describe, it, expect } from 'vitest';
import { STAND_IN_BOT } from '../botLevels';
import { LOBBY_HOLD_MS } from '../hostSession';
import { memoryPair } from '../memoryConn';
import { PROTOCOL } from '../protocol';
import { join, newLobby, rejoin, settle, tok } from './helpers';
import type { Joined, Lobby } from './helpers';

const GRACE = 60_000;

async function lobby(players = 3): Promise<Lobby & { bea: Joined; cy: Joined }> {
  const l = await newLobby({ settings: { playerCount: players, awayGraceMs: GRACE } });
  const bea = join(l.host, 'Bea', tok('bea'));
  await settle();
  const cy = join(l.host, 'Cy', tok('cy'));
  await settle();
  return { ...l, bea, cy };
}

async function started(): Promise<Lobby & { bea: Joined; cy: Joined }> {
  const l = await lobby();
  for (const c of [l.me, l.bea.client, l.cy.client]) expect((await c.setReady(true)).ok).toBe(true);
  expect(await l.me.start()).toEqual({ ok: true });
  return l;
}

/** The same client object on a fresh link, as its own automatic reconnect does. */
function sameDeviceAgain(l: Lobby, name: string): Joined {
  return join(l.host, name, tok(name));
}

describe('the same device joins again while its seat still looks connected', () => {
  it('in the lobby: the new page takes the seat over (same seat, still ready), the old page is told why', async () => {
    const l = await lobby();
    expect((await l.bea.client.setReady(true)).ok).toBe(true);
    const again = sameDeviceAgain(l, 'Bea');
    await settle();
    await l.sched.advance(50);
    expect(again.client.seat).toBe(1);
    expect(l.host.room.seats[1]).toMatchObject({ kind: 'human', name: 'Bea', connected: true, ready: true });
    expect(l.bea.client.closedWhy).toBe('replaced');
    expect(l.host.room.seats.filter(s => s.kind === 'human')).toHaveLength(3);
    l.host.dispose();
  });

  it('in a match: the same seat, and nobody is told anyone left or came back', async () => {
    const l = await started();
    const lines = l.host.room.log.length;
    const again = sameDeviceAgain(l, 'Bea');
    await settle();
    await l.sched.advance(50);
    expect(again.client.seat).toBe(1);
    expect(l.host.room.seats[1]).toMatchObject({ connected: true, autopilot: false });
    expect(l.host.room.log.slice(lines).map(e => e.text)).toEqual([]);
    l.host.dispose();
  });

  it('the replaced page reconnecting by itself is turned away, and the page now playing keeps the seat', async () => {
    const l = await lobby();
    const again = sameDeviceAgain(l, 'Bea');
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.closedWhy).toBe('replaced');
    // The old page's link had died before it heard why, so it reconnects on its own.
    rejoin(l.host, l.bea);
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.status).toBe('closed');
    expect(l.bea.client.closedWhy).toBe('replaced');
    expect(again.client.status).toBe('joined');
    expect(again.client.seat).toBe(1);
    l.host.dispose();
  });

  it('a replaced page that asks to play here gets the seat back, and the other page is told why', async () => {
    const l = await lobby();
    const again = sameDeviceAgain(l, 'Bea');
    await settle();
    await l.sched.advance(50);
    const [hostEnd, clientEnd] = memoryPair();
    l.host.accept(hostEnd);
    l.bea.client.reattach(clientEnd, { playHere: true });
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.status).toBe('joined');
    expect(l.bea.client.seat).toBe(1);
    expect(again.client.closedWhy).toBe('replaced');
    l.host.dispose();
  });
});

describe('a removed player', () => {
  it('whose page never heard it and reconnects by itself is told again and gets no seat; a fresh page may join', async () => {
    const l = await lobby();
    l.bea.hostEnd.dropOutgoing = true; // the "removed" notice is lost on the way
    expect(await l.me.kick(1)).toEqual({ ok: true });
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.closedWhy).toBeNull();
    rejoin(l.host, l.bea); // its own reconnect
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.closedWhy).toBe('kicked');
    expect(l.host.room.seats[1]!.kind).toBe('open');
    const fresh = join(l.host, 'Bea', tok('bea')); // Rejoin: a new page of the same device
    await settle();
    expect(fresh.client.seat).toBe(1);
    l.host.dispose();
  });

  it('in a match, removing an away player sticks: their page reconnecting by itself is told it was removed', async () => {
    const l = await started();
    l.bea.clientEnd.close(); // Bea's phone drops: away
    await settle();
    expect(await l.me.kick(1)).toEqual({ ok: true });
    await settle();
    rejoin(l.host, l.bea); // the phone's page comes back by itself
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.closedWhy).toBe('kicked');
    expect(l.host.room.seats[1]).toMatchObject({ connected: false, autopilot: true });
    expect(l.host.room.log.some(e => e.text === 'Bea is back.')).toBe(false);
    const fresh = join(l.host, 'Bea', tok('bea')); // Join again: a new page gets the seat back
    await settle();
    expect(fresh.client.seat).toBe(1);
    l.host.dispose();
  });

  it('in the lobby, removing a held seat sticks: the phone\'s page coming back by itself takes no seat', async () => {
    const l = await lobby();
    l.bea.clientEnd.close(); // held for Bea
    await settle();
    expect(await l.me.kick(1)).toEqual({ ok: true });
    await settle();
    rejoin(l.host, l.bea);
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.closedWhy).toBe('kicked');
    expect(l.host.room.seats[1]!.kind).toBe('open');
    l.host.dispose();
  });
});

describe('the host\'s page is hidden', () => {
  it('a player who joins meanwhile learns it from the welcome', async () => {
    const l = await lobby(4);
    l.host.setHidden(true);
    await settle();
    expect(l.bea.client.hostHidden).toBe(true);
    const dee = join(l.host, 'Dee', tok('dee'));
    await settle();
    expect(dee.client.seat).not.toBeNull();
    expect(dee.client.hostHidden).toBe(true);
    l.host.setHidden(false);
    await settle();
    expect(dee.client.hostHidden).toBe(false);
    l.host.dispose();
  });
});

describe('one page, two links', () => {
  it('a second hello from the same page takes over silently: the page that was just let in is not told it was replaced', async () => {
    const l = await lobby();
    expect(l.bea.client.status).toBe('joined');
    // The same page's hello arrives a second time on another link (a slow first answer, two links).
    const [hostEnd, clientEnd] = memoryPair();
    l.host.accept(hostEnd);
    const got: Array<{ t: string; why?: string }> = [];
    clientEnd.onmessage = (m): void => { got.push(m as { t: string }); };
    clientEnd.send({ t: 'hello', v: PROTOCOL, app: 'dev', name: 'Bea', token: tok('bea'), page: l.bea.client.page });
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.closedWhy).toBeNull();
    expect(l.bea.client.status).toBe('joined');
    expect(got.map(m => m.t)).toEqual(['welcome']);
    expect(l.host.room.seats[1]).toMatchObject({ kind: 'human', name: 'Bea', connected: true });
    // And the page is not marked as replaced: its next hello is welcomed, not turned away.
    rejoin(l.host, l.bea);
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.status).toBe('joined');
    expect(l.bea.client.seat).toBe(1);
    l.host.dispose();
  });
});

describe('back in the lobby after the hold ran out', () => {
  it('the page is told once that it joined again as a newcomer', async () => {
    const l = await lobby();
    expect((await l.bea.client.setReady(true)).ok).toBe(true);
    l.bea.clientEnd.close();
    await settle();
    await l.sched.advance(LOBBY_HOLD_MS + 10);
    rejoin(l.host, l.bea);
    await settle();
    expect(l.bea.client.seat).toBe(1);
    expect(l.bea.client.takeRejoinedFresh()).toBe(true);
    expect(l.bea.client.takeRejoinedFresh()).toBe(false);
    // Coming back within the hold says nothing.
    l.bea.clientEnd.close();
    await settle();
    rejoin(l.host, l.bea);
    await settle();
    expect(l.bea.client.takeRejoinedFresh()).toBe(false);
    l.host.dispose();
  });
});

describe('the host\'s own device opens the invite link', () => {
  it('no second player is seated, the host stays connected, and the new page is told why', async () => {
    const l = await lobby();
    const second = join(l.host, 'Ann', 'tok-ann-0123456789');
    await settle();
    await l.sched.advance(50);
    expect(second.client.status).toBe('closed');
    expect(second.client.closedWhy).toBe('host-device');
    expect(l.me.status).toBe('joined');
    expect(l.me.seat).toBe(0);
    expect(l.host.room.seats.filter(s => s.kind === 'human').map(s => s.name)).toEqual(['Ann', 'Bea', 'Cy']);
    l.host.dispose();
  });
});

describe('a player comes back from another browser on the same phone', () => {
  it('takes, by name, a connected seat the host has not heard from for 5 seconds', async () => {
    const l = await started();
    (l.bea.hostEnd as unknown as { silentMs: () => number }).silentMs = (): number => 6000;
    const other = join(l.host, 'Bea', tok('bea-other-browser'));
    await settle();
    await l.sched.advance(50);
    expect(other.client.seat).toBe(1);
    // The page that lost the seat is told someone joined under its name from another device.
    expect(l.bea.client.closedWhy).toBe('name-taken');
    expect(l.host.room.waiting).toEqual([]);
    l.host.dispose();
  });

  it('the first device\'s "play here" takes the seat back by its token at once; the other cannot take it again while the first is heard from', async () => {
    const l = await lobby(4);
    (l.bea.hostEnd as unknown as { silentMs: () => number }).silentMs = (): number => 6000;
    const other = join(l.host, 'Bea', tok('bea-other-browser'));
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.closedWhy).toBe('name-taken');
    // At once: the other browser's link is live (heard just now), so no name rule could give it back.
    const [hostEnd, clientEnd] = memoryPair();
    l.host.accept(hostEnd);
    l.bea.client.reattach(clientEnd, { playHere: true });
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.seat).toBe(1);
    expect(other.client.closedWhy).toBe('name-taken');
    expect(l.host.room.seats.filter(s => s.kind === 'human').map(s => s.name)).toEqual(['Ann', 'Bea', 'Cy']);
    // The other browser's own reconnect is turned away; its "play here" does not take the seat back.
    rejoin(l.host, other);
    await settle();
    await l.sched.advance(50);
    expect(other.client.closedWhy).toBe('name-taken');
    const [hostEnd2, clientEnd2] = memoryPair();
    l.host.accept(hostEnd2);
    other.client.reattach(clientEnd2, { playHere: true });
    await settle();
    await l.sched.advance(50);
    expect(other.client.seat).not.toBe(1);
    expect(l.bea.client.status).toBe('joined');
    expect(l.bea.client.seat).toBe(1);
    l.host.dispose();
  });

  it('but not one the host heard from a moment ago (in the lobby they get a seat of their own)', async () => {
    const l = await lobby(4);
    (l.bea.hostEnd as unknown as { silentMs: () => number }).silentMs = (): number => 1000;
    const other = join(l.host, 'Bea', tok('bea-other-browser'));
    await settle();
    await l.sched.advance(50);
    expect(l.bea.client.status).toBe('joined');
    expect(other.client.seat).toBe(3);
    expect(l.host.room.seats[3]!.name).toBe('Bea 2');
    l.host.dispose();
  });
});

describe('after the away grace time a bot plays the seat', () => {
  it('the returning player gets the seat back, with the same rig', async () => {
    const l = await started();
    l.bea.clientEnd.close();
    await settle();
    await l.sched.advance(GRACE + 10);
    expect(l.host.room.seats[1]).toMatchObject({ connected: false, autopilot: true, botId: STAND_IN_BOT });
    const before = l.host.room.match!.rigs[1];
    const back = rejoin(l.host, l.bea);
    await settle();
    expect(back.client.seat).toBe(1);
    expect(l.host.room.seats[1]).toMatchObject({ connected: true, autopilot: false });
    expect(l.host.room.match!.rigs[1]).toEqual(before);
    l.host.dispose();
  });
});

describe('the lobby holds a seat whose link closed', () => {
  it(`for ${LOBBY_HOLD_MS / 1000} seconds, shown as not connected, name and Ready kept; back in time: the same seat, still ready`, async () => {
    const l = await lobby();
    expect((await l.bea.client.setReady(true)).ok).toBe(true);
    l.bea.clientEnd.close();
    await settle();
    expect(l.host.room.seats[1]).toMatchObject({ kind: 'human', name: 'Bea', connected: false, ready: true });
    await l.sched.advance(LOBBY_HOLD_MS - 1000);
    const back = rejoin(l.host, l.bea);
    await settle();
    expect(back.client.seat).toBe(1);
    expect(l.host.room.seats[1]).toMatchObject({ kind: 'human', name: 'Bea', connected: true, ready: true });
    await l.sched.advance(LOBBY_HOLD_MS);
    expect(l.host.room.seats[1]).toMatchObject({ kind: 'human', connected: true });
    l.host.dispose();
  });

  it('when the hold runs out the seat opens (and Ready goes with it)', async () => {
    const l = await lobby();
    expect((await l.bea.client.setReady(true)).ok).toBe(true);
    l.bea.clientEnd.close();
    await settle();
    await l.sched.advance(LOBBY_HOLD_MS + 10);
    expect(l.host.room.seats[1]).toMatchObject({ kind: 'open', ready: false });
    // The device is a newcomer now: it gets the first open seat again, not ready.
    const back = rejoin(l.host, l.bea);
    await settle();
    expect(back.client.seat).toBe(1);
    expect(l.host.room.seats[1]).toMatchObject({ kind: 'human', connected: true, ready: false });
    l.host.dispose();
  });

  it('the host may still open a held seat or give it to a bot at once', async () => {
    const l = await lobby();
    l.bea.clientEnd.close();
    await settle();
    expect(await l.me.setSeat(1, 'bot')).toEqual({ ok: true });
    await l.sched.advance(LOBBY_HOLD_MS + 10);
    expect(l.host.room.seats[1]!.kind).toBe('bot');
    l.host.dispose();
  });
});
