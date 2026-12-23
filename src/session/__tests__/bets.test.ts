// Bets of knocked-out players: who may, for which round they count, that they stay secret, and the score.

import { describe, expect, it } from 'vitest';
import { BET_OPEN_MS, BetBook, betScores, betsOf } from '../bets';
import { acceptRoom } from '../acceptRoom';
import type { ClientSession } from '../clientSession';
import type { Room } from '../room';
import { allReady, settle, table, until } from './helpers';
import type { Table } from './helpers';

/** Play until somebody is out and at least two are left (the fake battles decide who). */
async function someoneOut(t: Table, all: readonly ClientSession[]): Promise<ClientSession> {
  for (let i = 0; i < 40; i++) {
    const out = all.find(c => !c.mayPlan);
    if (out && t.host.room.phase === 'planning') return out;
    await round(t, all);
  }
  throw new Error('nobody was knocked out');
}
async function round(t: Table, all: readonly ClientSession[]): Promise<void> {
  await allReady(all.filter(c => c.mayPlan));
  await until(t.host, t.sched, r => r.phase !== 'battle');
}

describe('bets', () => {
  it('only knocked-out players bet, on a rig in the match; the others learn it when the round is over', async () => {
    const t = await table(4);
    const all = [t.me, ...t.p.map(j => j.client)];
    expect(await all[1]!.bet(0)).toMatchObject({ ok: false, error: { code: 'BAD_BET' } });
    const out = await someoneOut(t, all);
    const alive = t.host.room.match!.rigs.filter(r => r.alive).map(r => r.seat);
    expect(await out.bet(out.seat!)).toMatchObject({ ok: false, error: { code: 'BAD_BET' } });
    for (const j of t.p) j.heard.length = 0;
    expect(await out.bet(alive[0]!)).toEqual({ ok: true });
    expect(await out.bet(alive[1]!)).toEqual({ ok: true }); // changed: the last one counts
    await settle();
    expect(t.host.room.bets ?? []).toEqual([]);
    for (const j of t.p) if (j.client !== out) expect(j.heard).toEqual([]);
    const n = t.host.room.match!.round;
    await round(t, all);
    expect(t.host.room.bets).toEqual([{ round: n, seat: out.seat, on: alive[1] }]);
    for (const c of all) expect(c.room!.bets).toEqual(t.host.room.bets);
  });

  it('a bet stands until changed or its rig is out, is scored at the end, and is gone in the next lobby', async () => {
    const t = await table(4);
    const all = [t.me, ...t.p.map(j => j.client)];
    await someoneOut(t, all);
    for (let i = 0; i < 60 && t.host.room.phase !== 'finished'; i++) {
      const up = t.host.room.match!.rigs.filter(r => r.alive).map(r => r.seat);
      for (const c of all) if (!c.mayPlan && !up.includes(-1)) await c.bet(up[0]!);
      await round(t, all);
    }
    const r = t.host.room;
    expect(r.phase).toBe('finished');
    const s = betScores(r);
    expect(s.length).toBeGreaterThan(0);
    for (const e of s) expect(e).toEqual({ seat: e.seat, of: r.bets!.filter(b => b.seat === e.seat).length, right: r.bets!.filter(b => b.seat === e.seat && b.on === r.match!.winner).length });
    expect(await t.me.again()).toEqual({ ok: true });
    expect(t.host.room.bets).toBeUndefined();
  });

  it('a pick late in a battle counts from the next round on', () => {
    const rig = (seat: number, alive: boolean): object => ({ seat, alive });
    const room = { phase: 'battle', seats: [0, 1, 2].map(i => ({ index: i, kind: 'human' })), battle: { at: 1000 }, match: { round: 4, rigs: [rig(0, false), rig(1, true), rig(2, true)] } } as unknown as Room;
    const book = new BetBook();
    expect(book.place(room, 0, 1, 1000 + BET_OPEN_MS)).toBeNull();
    expect(book.place(room, 0, 2, 1001 + BET_OPEN_MS)).toBeNull();
    const bets = book.settle(room);
    expect(bets).toEqual([{ round: 4, seat: 0, on: 1 }]);
    const next = { ...room, bets, match: { ...room.match!, round: 5 } } as Room;
    const two = book.settle(next);
    expect(two.at(-1)).toEqual({ round: 5, seat: 0, on: 2 });
    // The rig it was on is out: nothing counts until a new pick.
    const gone = { ...next, bets: two, match: { ...next.match!, round: 6, rigs: [rig(0, false), rig(1, true), rig(2, false)] } } as unknown as Room;
    expect(book.settle(gone)).toEqual(two);
  });

  it('bets from another browser are checked', async () => {
    expect(betsOf([{ round: 1, seat: 0, on: 1 }, { round: 1, seat: 9, on: 1 }, null, 'x', { round: 'a', seat: 0, on: 1 }], 3)).toEqual([{ round: 1, seat: 0, on: 1 }]);
    const t = await table(2);
    expect(acceptRoom({ ...t.host.room, bets: [{ round: 1, seat: 0, on: 1, more: 1 }] })!.bets).toEqual([{ round: 1, seat: 0, on: 1 }]);
    expect(acceptRoom(t.host.room)).toEqual(t.host.room);
  });
});
