// A live round with the real rules: two people drive and fire at once over uneven links, beside bots, and every
// browser gets the same battle.

import { describe, expect, it } from 'vitest';
import type { MatchState } from '../../sim/types';
import { PARTS } from '../../sim/index';
import type { Combat } from '../../sim/index';
import { gameRules } from '../gameRules';
import type { Joined, ManualScheduler } from './helpers';
import { must, settle, table } from './helpers';

function slow(j: Joined, sched: ManualScheduler, base: number, jitter: number): void {
  let seed = base;
  for (const end of [j.hostEnd, j.clientEnd]) {
    const send = end.send.bind(end);
    let last = 0;
    end.send = (m): void => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      const copy: unknown = JSON.parse(JSON.stringify(m));
      last = Math.max(last, sched.now() + base + ((seed >>> 8) % (jitter + 1)));
      sched.setTimeout(() => send(copy), last - sched.now());
    };
  }
}

describe('live rounds with the real rules', () => {
  it('two who drive and fire at once, with two bots: equal hashes, no correction', async () => {
    const t = await table(4, { live: true, teams: true, planMs: 0 }, { rules: gameRules as never, start: false, join: { rules: gameRules as never, frameMs: 33 } });
    for (const seat of [2, 3]) { must(await t.me.kick(seat)); must(await t.me.setSeat(seat, 'bot', 'easy')); }
    const [me, bea] = [t.me, t.p[0]!.client];
    for (const c of [me, bea]) must(await c.setReady(true));
    must(await me.start());
    const match = t.host.room.match as MatchState;
    expect(match).toMatchObject({ live: true, teams: [0, 1, 0, 1] });
    slow(t.p[0]!, t.sched, 45, 40);
    for (const c of [me, bea]) void c.setReady(true, { build: [], orders: [] });
    for (let i = 0; i < 200 && t.host.room.phase !== 'battle'; i++) { await t.sched.advance(50); await new Promise(r => setTimeout(r, 0)); }
    expect(t.host.room.phase).toBe('battle');
    const gun = (seat: number): number => match.rigs[seat]!.parts.find(p => PARTS.some(row => row.id === p.kind && row.shell))!.at;
    const list = t.host.room.battle!.live;
    for (let i = 0; t.host.room.phase === 'battle' && i < 700; i++) {
      for (const c of [me, bea]) {
        const n = i + c.seat! * 7;
        if (n % 20 === 0) c.act({ t: 'drive', dir: n % 60 === 0 ? 0 : n % 40 === 0 ? 1 : -1 });
        if (n % 11 === 0) c.act({ t: 'fire', part: gun(c.seat!), angle: 20 + (n % 140), power: 80 });
        if (n % 90 === 45) c.act({ t: 'hop', angle: 80, power: 60 });
        if (i === 500 && c === bea) c.act({ t: 'eject', angle: 90 });
        if (i > 500 && n % 9 === 0) c.act({ t: 'steer', x: (n % 200) - 100 });
      }
      await t.sched.advance(100);
    }
    await settle();
    await t.sched.advance(200);
    expect(t.host.room.phase).not.toBe('battle');
    for (const seat of [0, 1, 2, 3]) expect(list.some(i => i.seat === seat), `seat ${seat}`).toBe(true);
    expect(t.host.records.map(r => r.name)).toEqual([]);
    expect(bea.lastResult!.hash).toBe(me.lastResult!.hash);
    expect(bea.fixed).toBeNull();
  }, 60_000);

  it('a player who takes the seat back from a bot that had braced can drive at once', async () => {
    const t = await table(2, { live: true, planMs: 0 }, { rules: gameRules as never, join: { rules: gameRules as never, frameMs: 33 } });
    const bea = t.p[0]!.client;
    must(await t.me.setAutopilot(1, true));
    void t.me.setReady(true, { build: [], orders: [] });
    for (let i = 0; i < 300 && t.host.room.phase !== 'battle'; i++) { await t.sched.advance(50); await new Promise(r => setTimeout(r, 0)); }
    const c = t.runner.battle as Combat;
    const run = c.runs.find(r => r.seat === 1)!;
    for (let i = 0; i < 300 && !run.brace; i++) await t.sched.advance(100);
    expect(run.brace).toBe(true);
    must(await bea.setAutopilot(1, false));
    await t.sched.advance(300);
    const x = (): number => c.world.jx[c.world.rigCore[c.rigOf[1]!]!]!;
    const from = x();
    bea.act({ t: 'drive', dir: 1 });
    await t.sched.advance(3000);
    expect(run.brace).toBe(false);
    expect(Math.abs(x() - from)).toBeGreaterThan(50);
  }, 60_000);
});
