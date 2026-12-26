// What players do by hand during a battle: every browser applies each act at the same tick, whatever the
// link does to the messages; nobody runs ahead of what is known; and a silent or changed host stops nothing.

import { describe, expect, it } from 'vitest';
import type { LiveAct } from '../../sim/types';
import { BattleRunner, SILENCE_MS } from '../battleRun';
import type { FakeBattle } from '../fakeRules';
import { fakeRules } from '../fakeRules';
import { HIDDEN_AHEAD, LIVE_LAG, LIVE_RATE, SOLO_LAG } from '../liveHost';
import { runBattle } from '../rules';
import type { GameRules } from '../rules';
import type { Joined, ManualScheduler, Table } from './helpers';
import { allReady, join, must, newLobby, rejoin, settle, table, takeOver, tok, until } from './helpers';

const FRAME = 16;
const steer = (x: number): LiveAct => ({ t: 'steer', x });

/** Messages both ways arrive late by `base` and up to `jitter` more (ms), but in order. */
function slow(j: Joined, sched: ManualScheduler, base: number, jitter: number): void {
  let seed = base * 7919 + jitter;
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

async function battle(players: number, opts: { live?: boolean; rules?: GameRules; frameMs?: number } = {}): Promise<Table> {
  const rules = opts.rules ?? fakeRules;
  const t = await table(players, { live: opts.live ?? true, planMs: 0 }, { rules, join: { rules, frameMs: opts.frameMs ?? FRAME } });
  await allReady([t.me, ...t.p.map(j => j.client)]);
  expect(t.host.room.phase).toBe('battle');
  return t;
}
const did = (r: BattleRunner): FakeBattle['did'] => ((r.battle ?? r.last) as FakeBattle).did;
const passed = (t: Table): number => Math.floor(((t.sched.now() - t.host.room.battle!.at) * 60) / 1000);

describe('live acts', () => {
  it('several who act at once under delay and jitter get the same battle, without a correction', async () => {
    const t = await battle(3);
    slow(t.p[0]!, t.sched, 40, 35);
    slow(t.p[1]!, t.sched, 90, 60);
    const all = [t.me, ...t.p.map(j => j.client)];
    let stalls = 0;
    for (let i = 0; i < 150; i++) {
      all.forEach((c, k) => {
        c.act(steer(((i * 13 + k * 31) % 201) - 100));
        if (i % 9 === k) c.act({ t: 'fire', part: 0 as never, angle: i, power: 50 });
      });
      await t.sched.advance(40);
      if (t.p[0]!.runner.behind > 3) stalls++;
    }
    expect(stalls).toBeLessThan(12); // the lag swallows the jitter of a good link
    const list = t.host.room.battle!.live;
    const [host, bea, cy] = [did(t.runner), did(t.p[0]!.runner), did(t.p[1]!.runner)];
    expect(host.length).toBeGreaterThan(300);
    expect(bea).toEqual(host.slice(0, bea.length));
    expect(cy).toEqual(host.slice(0, cy.length));
    expect(list.every((e, i) => i === 0 || e.tick >= list[i - 1]!.tick)).toBe(true);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.records).toEqual([]);
    expect(all.map(c => c.fixed)).toEqual([null, null, null]);
    // Every act counted at the tick the host gave it.
    for (const r of [t.runner, ...t.p.map(j => j.runner)]) expect(did(r).every(e => list.some(x => x.tick === e.tick && x.seat === e.seat))).toBe(true);
  });

  it('go out by themselves: the room is not sent for them, and a room message does not carry them', async () => {
    const t = await battle(2);
    const p = t.p[0]!;
    p.heard.length = 0;
    t.me.act({ t: 'eject', angle: 90 });
    p.client.act(steer(50));
    await t.sched.advance(300);
    expect(p.heard.some(m => m.startsWith('{"t":"room"'))).toBe(false);
    expect(p.client.room!.battle!.live).toEqual(t.host.room.battle!.live);
    must(await p.client.sync());
    expect(p.heard.find(m => m.startsWith('{"t":"room"'))).toContain('"live":[]');
    expect(p.client.room!.battle!.live).toHaveLength(2);
  });

  it('someone who joins late, or loads the page again, runs the battle from its start with all acts', async () => {
    const t = await battle(3);
    t.me.act({ t: 'eject', angle: 45 });
    t.p[0]!.client.act(steer(-80));
    await t.sched.advance(3000);
    t.p[1]!.clientEnd.close();
    await settle();
    const again = join(t.host, 'Cy', tok('cy'), { frameMs: FRAME });
    await t.sched.advance(1000);
    expect(again.client.seat).toBe(2);
    expect(did(again.runner)).toEqual(did(t.runner));
    again.client.act(steer(20));
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.records).toEqual([]);
  });

  it('a page whose link was gone longer than it waits runs the battle again with what it missed, once', async () => {
    const t = await battle(2);
    const p = t.p[0]!;
    await t.sched.advance(500);
    p.hostEnd.close();
    await t.sched.advance(SILENCE_MS + 600);
    expect(p.runner.ticks).toBeGreaterThan(150);
    t.me.act({ t: 'drive', dir: 1 });
    await t.sched.advance(400);
    const wrong = p.runner.battle;
    let begun = 0;
    p.runner.subscribe(() => { if (p.runner.running) begun++; });
    rejoin(t.host, p);
    await t.sched.advance(300);
    expect(p.runner.battle).not.toBe(wrong);
    expect(did(p.runner)).toEqual(did(t.runner));
    expect(p.runner.behind).toBeLessThan(3);
    expect(begun).toBe(1);
    for (let i = 0; i < 20; i++) { t.me.act(steer(i)); await t.sched.advance(50); }
    expect(begun).toBe(1);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.records).toEqual([]);
  });

  it('on a link that is late again and again, the comparison has to put it right', async () => {
    const t = await battle(2);
    const p = t.p[0]!;
    // Bea's page hears nothing for longer than it waits, and goes on alone.
    p.hostEnd.dropOutgoing = true;
    await t.sched.advance(SILENCE_MS + 1500);
    expect(p.runner.ticks).toBeGreaterThan(150);
    const kept = p.runner.ticks;
    t.me.act(steer(77));
    await t.sched.advance(100);
    p.hostEnd.dropOutgoing = false;
    // (The act itself was lost: no later one tells this page that something is missing.)
    expect(p.runner.ticks).toBeGreaterThan(kept);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.records).toHaveLength(1);
    expect(p.client.room!.match).toEqual(t.host.room.match);
  });

  it('a host that falls silent holds nobody up for more than about two seconds', async () => {
    const t = await battle(2);
    await t.sched.advance(500);
    const p = t.p[0]!;
    p.hostEnd.dropOutgoing = true;
    await t.sched.advance(1500);
    const waiting = p.runner.ticks;
    expect(waiting).toBeLessThan(40);
    await t.sched.advance(1000);
    expect(p.runner.ticks).toBeGreaterThan(passed(t) - LIVE_LAG - 10);
  });

  it('watching at double speed goes up to the live moment, and is never "behind" there', async () => {
    const t = await battle(3);
    const p = t.p[1]!;
    for (const r of [t.host.room, t.me.room!, p.client.room!, t.p[0]!.client.room!]) r.match!.rigs[2]!.alive = false; // out since an earlier round
    slow(p, t.sched, 40, 30);
    await t.sched.advance(1000);
    p.runner.setRate(2);
    expect(p.runner.rate).toBe(2);
    for (let i = 0; i < 40; i++) {
      await t.sched.advance(150);
      expect(p.runner.behind).toBeLessThan(8);
      expect(p.runner.ticks).toBeGreaterThan(passed(t) - 20);
      expect(p.runner.ticks).toBeLessThanOrEqual(passed(t) + 1);
    }
    // Back at normal speed: again a little behind the host's clock, and smooth.
    p.runner.setRate(1);
    await t.sched.advance(500);
    expect(p.runner.behind).toBeLessThan(3);
    expect(passed(t) - p.runner.ticks).toBeGreaterThanOrEqual(LIVE_LAG - 1);
  });

  it('nobody can skip or hurry past what is known; when all have given up, the end comes at once', async () => {
    const t = await battle(2);
    await t.sched.advance(1000);
    expect(t.p[0]!.runner.mayHurry || t.runner.mayHurry).toBe(false);
    t.p[0]!.runner.skip();
    await t.sched.advance(200);
    expect(t.p[0]!.runner.hurrying).toBe(true);
    expect(t.p[0]!.runner.ticks).toBeLessThanOrEqual(passed(t) + 1);
    t.me.act(steer(5));
    await t.sched.advance(500);
    expect(did(t.p[0]!.runner)).toHaveLength(1);
    t.me.giveUpActing(t.host.room.battle!.id);
    await settle();
    expect(t.p[0]!.runner.mayHurry && t.runner.mayHurry).toBe(true);
    t.runner.skip();
    await t.sched.advance(300);
    expect(t.host.room.phase).toBe('planning');
    expect(t.host.records).toEqual([]);
  });

  it('are limited, but the newest position of a control always gets through', async () => {
    const t = await battle(2);
    const p = t.p[0]!;
    const id = t.host.room.battle!.id;
    for (let i = 0; i < 40; i++) p.clientEnd.send({ t: 'live', battle: id, acts: Array.from({ length: 20 }, (_, k) => (k % 2 ? steer((i * 20 + k) % 100) : { t: 'jump', angle: 90, power: 50 })) });
    p.clientEnd.send({ t: 'live', battle: id, acts: [steer(0)] });
    await t.sched.advance(100);
    const live = t.host.room.battle!.live;
    expect(live.length).toBeLessThan(LIVE_RATE.live.burst + 10);
    await t.sched.advance(300);
    expect(t.host.room.battle!.live.filter(i => i.act.t === 'steer').at(-1)!.act).toEqual(steer(0));
  });

  it('from somebody without a rig, for another battle, or junk: nothing happens', async () => {
    const t = await battle(3);
    const [bea, cy] = [t.p[0]!, t.p[1]!];
    const id = t.host.room.battle!.id;
    cy.clientEnd.close();
    await settle();
    const zed = join(t.host, 'Zed');
    await settle();
    expect(zed.client.seat).toBeNull();
    zed.clientEnd.send({ t: 'live', battle: id, acts: [steer(9)] });
    bea.clientEnd.send({ t: 'live', battle: 'another', acts: [steer(9)] });
    bea.clientEnd.send({ t: 'live', battle: id, acts: [{ t: 'win' }] });
    bea.clientEnd.send({ t: 'live', battle: id, acts: 'x' });
    bea.clientEnd.send({ t: 'live', battle: id, acts: Array.from({ length: 1000 }, () => steer(1)) });
    must(await t.me.setAutopilot(1, true));
    bea.clientEnd.send({ t: 'live', battle: id, acts: [steer(9)] });
    await t.sched.advance(200);
    expect(t.host.room.battle!.live).toEqual([]);
    expect(t.host.room.phase).toBe('battle');
  });

  it('are let go when their player drops out, and pressed again when they are back', async () => {
    const t = await battle(2);
    const p = t.p[0]!;
    p.client.act({ t: 'drive', dir: 1 });
    await t.sched.advance(200);
    p.hostEnd.close();
    await t.sched.advance(200);
    rejoin(t.host, p);
    await t.sched.advance(200);
    expect(t.host.room.battle!.live.map(i => i.act)).toEqual([{ t: 'drive', dir: 1 }, { t: 'drive', dir: 0 }, { t: 'drive', dir: 1 }]);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(t.host.records).toEqual([]);
  });
});

describe('what a page says about the battle\'s length', () => {
  it('a page that cannot run it, or claims it was over at once, does not end it for the others', async () => {
    for (const lie of [false, true]) {
      const t = await battle(3);
      await t.sched.advance(1000);
      const { id, at } = t.host.room.battle!;
      if (lie) t.p[0]!.clientEnd.send({ t: 'result', battle: id, hash: 'abc', ticks: 0 });
      else t.p[0]!.client.skipBattle(id);
      await settle();
      const full = (fakeRules.combatTicks(t.host.room.match!) * 1000) / 60;
      if (lie) expect(t.host.room.deadline! - at).toBeGreaterThanOrEqual(full + 10_000);
      else expect(t.host.room.deadline).toBeNull();
      await until(t.host, t.sched, r => r.phase === 'planning');
      expect(t.p[1]!.client.lastResult).toMatchObject({ battle: id, ticks: fakeRules.combatTicks({ live: true } as never) });
      expect(t.sched.now() - at).toBeLessThan(full + 2000);
    }
  });
});

describe('a host that goes away while somebody steers', () => {
  it('and was hidden before: the new one stays clear of the ticks it had promised to somebody who skipped', async () => {
    for (const taker of [0, 1]) {
      const long: GameRules<FakeBattle> = { ...fakeRules, combatDone: b => b.tick >= 1200 };
      const t = await battle(4, { rules: long });
      const [bea, cy, dee] = t.p as [Joined, Joined, Joined];
      await t.sched.advance(1000);
      t.host.setHidden(true);
      bea.runner.skip();
      await t.sched.advance(1000);
      expect(bea.runner.ticks).toBeGreaterThan(passed(t) + HIDDEN_AHEAD - 10);
      const next = taker === 0 ? bea : cy;
      const host = await takeOver(t.host, next, [bea, cy, dee].filter(j => j !== next), { rules: long });
      dee.client.act({ t: 'fire', part: 0 as never, angle: 1, power: 1 });
      await t.sched.advance(100);
      expect(host.room.battle!.live).toHaveLength(1);
      await until(host, t.sched, r => r.phase === 'planning');
      expect(host.records).toEqual([]);
    }
  });

  it('another carries the same list on, never at a tick somebody may have passed', async () => {
    const t = await battle(3);
    const [bea, cy] = [t.p[0]!, t.p[1]!];
    t.me.act({ t: 'drive', dir: 1 });
    cy.client.act({ t: 'drive', dir: -1 });
    await t.sched.advance(2000);
    const known = structuredClone(bea.client.room!.battle!.live);
    t.host.dispose();
    await settle();
    await t.sched.advance(3000); // both go on by the clock
    const at = Math.max(bea.runner.ticks, cy.runner.ticks);
    expect(at).toBeGreaterThan(270);
    const host = await takeOver(t.host, bea, [cy]);
    await t.sched.advance(100);
    cy.client.act({ t: 'fire', part: 0 as never, angle: 10, power: 90 });
    await t.sched.advance(100);
    const live = host.room.battle!.live;
    expect(live.slice(0, known.length)).toEqual(known);
    expect(live.length).toBeGreaterThan(known.length + 2);
    for (const i of live.slice(known.length)) expect(i.tick).toBeGreaterThan(at);
    expect(live.filter(i => i.seat === 2).map(i => i.act.t)).toEqual(['drive', 'drive', 'drive', 'fire']);
    await until(host, t.sched, r => r.phase === 'planning');
    expect(did(cy.runner)).toEqual(did(bea.runner));
    expect(host.records).toHaveLength(0);
  });

  it('nobody acts any more when it is not known how far the battle was', async () => {
    const t = await battle(2);
    await t.sched.advance(1000);
    const host = await takeOver(t.host, t.p[0]!, [], { battleMs: null });
    t.p[0]!.client.act(steer(10));
    await t.sched.advance(200);
    expect(host.room.battle!.live).toEqual([]);
    await until(host, t.sched, r => r.phase === 'planning');
  });
});

describe('alone, and with bots', () => {
  /** A bot that turns round every half second. */
  const calls: number[] = [];
  const withBots: GameRules<FakeBattle> = {
    ...fakeRules,
    liveBot: () => ({ think: (b): LiveAct[] => { calls.push(b.tick); return b.tick % 30 === 0 ? [{ t: 'drive', dir: b.tick % 60 === 0 ? 1 : -1 }] : []; } }),
  };
  async function solo(live: boolean): Promise<Table> {
    const l = await newLobby({ rules: withBots, settings: { playerCount: 3, live, planMs: 0 } });
    for (const i of [1, 2]) must(await l.me.setSeat(i, 'bot', 'easy'));
    must(await l.me.start());
    await allReady([l.me]);
    return { ...l, p: [] };
  }

  it('one\'s own act counts almost at once', async () => {
    const t = await solo(false);
    expect(t.host.room.battle!.lag).toBe(SOLO_LAG);
    await t.sched.advance(1000);
    t.me.act({ t: 'eject', angle: 90 });
    await settle();
    expect(t.host.room.battle!.live[0]!.tick - passed(t)).toBeLessThanOrEqual(1);
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(did(t.runner)).toHaveLength(1);
  });

  it('bots act in live rounds only, once per tick, and the skipped battle is theirs to the end', async () => {
    calls.length = 0;
    const planned = await solo(false);
    await until(planned.host, planned.sched, r => r.phase === 'planning');
    expect(calls).toEqual([]);
    const t = await solo(true);
    await t.sched.advance(1000);
    expect(t.runner.ticks).toBeLessThan(70);
    const list = t.host.room.battle!.live;
    t.runner.skip();
    await t.sched.advance(400);
    expect(t.host.room.phase).toBe('planning');
    expect(list.filter(i => i.seat === 1).length).toBeGreaterThan(18);
    const { before, plans } = t.runner.last as FakeBattle;
    expect(runBattle(fakeRules, before, plans, list).state).toEqual(t.host.room.match);
  });

  it('whatever is held goes back to rest when a seat changes hands, and when a new host takes over', async () => {
    const holds: LiveAct[] = [{ t: 'brace', on: true }, { t: 'guard', part: 7 as never, on: true }, { t: 'guard', part: 9 as never, on: true }, { t: 'lean', to: 90 }, { t: 'level', on: true }, { t: 'auto', on: false }, { t: 'burn', on: true }];
    const rest: LiveAct[] = [{ t: 'brace', on: false }, { t: 'guard', part: 7 as never, on: false }, { t: 'guard', part: 9 as never, on: false }, { t: 'lean', to: null }, { t: 'level', on: false }, { t: 'auto', on: true }, { t: 'burn', on: false }];
    let made = 0;
    const bracing: GameRules<FakeBattle> = { ...fakeRules, liveBot: () => { made++; let first = true; return { think: (): LiveAct[] => { const acts = first ? holds : []; first = false; return acts; } }; } };
    const t = await battle(3, { rules: bracing });
    const bea = t.p[0]!, acts = (h = t.host): LiveAct[] => h.room.battle!.live.filter(i => i.seat === 1).map(i => i.act);
    must(await t.me.setAutopilot(1, true));
    await t.sched.advance(200);
    expect(acts()).toEqual(holds);
    must(await bea.client.setAutopilot(1, false));
    await t.sched.advance(200);
    expect(acts()).toEqual([...holds, ...rest]);
    must(await t.me.setAutopilot(1, true));
    await t.sched.advance(200);
    must(await t.me.setBotLevel(1, 'hard'));
    await t.sched.advance(200);
    expect(made).toBe(3);
    expect(acts()).toEqual([...holds, ...rest, ...holds, ...rest, ...holds]);
    // The new host's bot is a new one, too.
    const host = await takeOver(t.host, t.p[1]!, [], { rules: bracing });
    await t.sched.advance(100);
    expect(acts(host).slice(-(rest.length + holds.length))).toEqual([...rest, ...holds]);
  });

  it('two people and a bot: the same battle for both', async () => {
    const t = await table(3, { live: true, planMs: 0 }, { rules: withBots, start: false, join: { rules: withBots, frameMs: FRAME } });
    must(await t.me.kick(2));
    must(await t.me.setSeat(2, 'bot', 'hard'));
    for (const c of [t.me, t.p[0]!.client]) must(await c.setReady(true));
    must(await t.me.start());
    slow(t.p[0]!, t.sched, 50, 30);
    t.p[0]!.client.setReady(true, { build: [], orders: [] });
    void t.me.setReady(true, { build: [], orders: [] });
    await until(t.host, t.sched, r => r.phase === 'battle');
    await t.sched.advance(500);
    t.p[0]!.client.act(steer(3));
    await until(t.host, t.sched, r => r.phase === 'planning');
    expect(did(t.p[0]!.runner).filter(i => i.seat === 2).length).toBeGreaterThan(15);
    expect(t.host.records).toEqual([]);
  });
});
