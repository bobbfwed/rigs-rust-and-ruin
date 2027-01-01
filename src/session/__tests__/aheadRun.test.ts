// The own rig ahead of the host, over links like those of the two relays, with the real rules: what a player does shows at once,
// counts exactly once for everybody, and is taken back when the host does not take it.

import { describe, expect, it } from 'vitest';
import { coreState, loaded } from '../../sim/index';
import type { Combat, LiveAct, LiveInput, MatchState } from '../../sim/index';
import { AHEAD_MOST } from '../aheadRun';
import type { BattleRunner } from '../battleRun';
import type { ClientSession } from '../clientSession';
import { gameRules } from '../gameRules';
import type { Joined, ManualScheduler, Table } from './helpers';
import { rejoin, settle, table } from './helpers';

interface Link { ways: { toHost: boolean; toPage: boolean } }
/** Every message takes `base` to `base + jitter` ms, and none overtakes another. */
function slow(j: Joined, sched: ManualScheduler, base: number, jitter: number): Link {
  const ways = { toHost: true, toPage: true };
  let seed = base + 7;
  for (const [end, key] of [[j.hostEnd, 'toPage'], [j.clientEnd, 'toHost']] as const) {
    const send = end.send.bind(end);
    let last = 0;
    end.send = (m): void => {
      seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
      const copy: unknown = JSON.parse(JSON.stringify(m)), open = ways[key];
      last = Math.max(last, sched.now() + base + ((seed >>> 8) % (jitter + 1)));
      if (open) sched.setTimeout(() => { if (end.open) send(copy); }, last - sched.now());
    };
  }
  return { ways };
}

const NEAR = { base: 27, jitter: 10 }, FAR = { base: 160, jitter: 30 };

async function battle(players: number, link: { base: number; jitter: number }, live = true): Promise<Table & { bea: Joined; way: Link }> {
  const t = await table(players, { live, planMs: 0 }, { rules: gameRules as never, join: { rules: gameRules as never, frameMs: 16 } }), bea = t.p[0]!;
  const way = slow(bea, t.sched, link.base, link.jitter);
  // (As on a page, where plans go to and fro while building: how long the link takes is known by then.)
  void bea.client.sync(); await t.sched.advance(800); void bea.client.sync(); await t.sched.advance(800);
  for (const c of [t.me, ...t.p.map(p => p.client)]) void c.setReady(true, { build: [], orders: [] });
  for (let i = 0; i < 400 && (t.host.room.phase !== 'battle' || bea.client.room?.phase !== 'battle'); i++) { await t.sched.advance(20); await new Promise(r => setTimeout(r, 0)); }
  expect(bea.client.room!.phase).toBe('battle');
  return Object.assign(t, { bea, way });
}
const real = (r: BattleRunner): Combat => r.battle as Combat, mine = (r: BattleRunner): Combat => r.ahead!.mine as Combat;
const coreX = (c: Combat, seat: number): number => c.world.jx[c.world.rigCore[c.rigOf[seat]!]!]!;
const gunOf = (c: ClientSession): number => (c.room!.match as MatchState).rigs[c.seat!]!.parts.find(p => p.kind === 'cannon' || p.kind === 'scatter')!.at;
const own = (list: readonly LiveInput[], seat: number, kind: LiveAct['t']): LiveInput[] => list.filter(i => i.seat === seat && i.act.t === kind);
async function toEnd(t: Table): Promise<void> {
  for (let i = 0; i < 900 && t.host.room.phase === 'battle'; i++) await t.sched.advance(100);
  await settle(); await t.sched.advance(600);
}

describe('the own rig ahead of the host', () => {
  for (const [name, link] of [['the near relay', NEAR], ['the far relay', FAR]] as const) {
    it(`over ${name}: an act counts on the page in the very next tick, and the battle does later what was shown`, async () => {
      const t = await battle(2, link), { client, runner } = t.bea;
      await t.sched.advance(1500);
      const from = runner.ahead!.at, lag = from - runner.ticks;
      client.act({ t: 'drive', dir: 1 });
      await t.sched.advance(40);
      expect(mine(runner).runs[0]!.dir).toBe(1);
      expect(real(runner).runs.find(r => r.seat === 1)!.dir).toBe(0);
      // What the player sees now ...
      const seen = new Map<number, number>();
      const was = runner.ahead!.on;
      runner.ahead!.on = (n): void => { was?.(n); if (n === 'tick') seen.set(runner.ahead!.at, coreX(mine(runner), 1)); };
      const again = runner.ahead!.stats.again;
      let compared = 0;
      runner.onTick = (): void => { const x = seen.get(runner.ticks); if (x !== undefined) { compared++; expect(coreX(real(runner), 1)).toBe(x); } };
      await t.sched.advance(2000);
      // ... is what happens, to the last bit, and without having been put right once.
      expect(compared).toBeGreaterThan(50);
      expect(runner.ahead!.stats.again).toBe(again);
      expect(own(t.host.room.battle!.live, 1, 'drive')).toEqual([{ tick: from, seat: 1, act: { t: 'drive', dir: 1 } }]);
      // Before, all of this had to be waited for.
      expect(lag).toBeGreaterThan(link === FAR ? 24 : 9);
      await toEnd(t);
      expect(client.lastResult!.hash).toBe(t.me.lastResult!.hash);
      expect(t.host.records).toEqual([]);
    }, 60_000);
  }

  it('the host\'s own page does the same, without a link', async () => {
    const t = await battle(2, NEAR);
    await t.sched.advance(1000);
    const at = t.runner.ahead!.at;
    t.me.act({ t: 'drive', dir: 1 });
    await t.sched.advance(400);
    expect(own(t.host.room.battle!.live, 0, 'drive')[0]!.tick).toBe(at);
    expect(t.me.waiting).toEqual([]);
  }, 60_000);

  it('thousands of acts by three people over uneven links: each counts once, in order, and all browsers agree', async () => {
    const t = await battle(3, { base: 120, jitter: 90 }), cy = t.p[1]!;
    slow(cy, t.sched, 25, 40);
    const list = t.host.room.battle!.live, did = new Map<number, string[]>([[0, []], [1, []], [2, []]]);
    let shots = 0;
    for (let i = 0; i < 2300 && t.host.room.phase === 'battle'; i++) {
      for (const [k, c] of [t.me, t.bea.client, cy.client].entries()) {
        const n = i * 7 + k * 5, acts: LiveAct[] = [];
        if (n % 35 < 7) acts.push({ t: 'drive', dir: n % 2 === 0 ? 1 : -1 });
        if (n % 90 < 7) acts.push({ t: 'hop', angle: 80, power: 60 });
        if (n % 21 < 7) { acts.push({ t: 'fire', part: gunOf(c), angle: 30 + (n % 120), power: 80 }); shots++; }
        for (const a of acts) { if (c.room?.phase !== 'battle' || c.lastResult?.battle === c.room.battle?.id) continue; c.act(a); did.get(k)!.push(JSON.stringify(a)); }
      }
      await t.sched.advance(16);
    }
    await toEnd(t);
    expect(shots).toBeGreaterThan(500);
    for (const k of [0, 1, 2]) {
      // (Nobody here ever stops: a stop is the host's, which lets go of the controls of whoever is out.)
      const stops = list.filter(x => x.seat === k && x.act.t === 'drive' && x.act.dir === 0);
      expect(stops.length, 'stops by the host').toBeLessThanOrEqual(1);
      const got = list.filter(x => x.seat === k && !stops.includes(x)).map(x => JSON.stringify(x.act)), sent = did.get(k)!;
      // Everything that is in the list was done, in this order, and nothing is in it twice. (What holds is only said when it is the newest of its tick; over the limit shots are dropped.)
      let at = 0;
      for (const g of got) { const p = sent.indexOf(g, at); expect(p, `seat ${k}: ${g}`).toBeGreaterThanOrEqual(0); at = p + 1; }
      expect(got.length).toBeGreaterThan(200);
    }
    for (let i = 1; i < list.length; i++) expect(list[i]!.tick).toBeGreaterThanOrEqual(list[i - 1]!.tick);
    for (const c of [t.bea.client, cy.client]) { expect(c.lastResult!.hash).toBe(t.me.lastResult!.hash); expect(c.fixed).toBeNull(); }
    expect(t.host.records).toEqual([]);
  }, 60_000);

  it('a shot that never reaches the host is taken back: the gun is loaded again and the rig stands where it stood', async () => {
    const t = await battle(2, FAR), { client, runner } = t.bea, gun = gunOf(client);
    await t.sched.advance(1500);
    client.act({ t: 'fire', part: gun, angle: 90, power: 50 });
    await t.sched.advance(34);
    expect(loaded(mine(runner), 1, gun)).toBeLessThan(1);
    // The host has a limit of its own: here it says that it has dealt with the act, but it is not in the list.
    const host = t.bea.hostEnd, send = host.send.bind(host);
    host.send = (m): void => { const x = m as { t: string; inputs?: LiveInput[] }; if (x.t === 'live') x.inputs = x.inputs!.filter(i => i.act.t !== 'fire'); send(m); };
    const fired = own(t.host.room.battle!.live, 1, 'fire');
    await t.sched.advance(700);
    fired.length = 0;
    expect(client.waiting).toEqual([]);
    expect(client.overruled).toBe(1);
    expect(loaded(mine(runner), 1, gun)).toBe(1);
  }, 60_000);

  it('whoever loses the link stops after a second, gets back what did not count, and agrees with the others in the end', async () => {
    const t = await battle(2, FAR), { client, runner } = t.bea;
    await t.sched.advance(1500);
    t.bea.hostEnd.close();
    client.act({ t: 'hop', angle: 90, power: 100 });
    await t.sched.advance(1000);
    expect(client.waiting).toEqual([]);
    expect(runner.ahead!.mine).toBeNull();
    const j = rejoin(t.host, t.bea);
    slow(j, t.sched, 160, 30);
    await t.sched.advance(2500);
    expect(runner.ahead!.mine).not.toBeNull();
    client.act({ t: 'drive', dir: -1 });
    await t.sched.advance(600);
    expect(own(t.host.room.battle!.live, 1, 'hop')).toEqual([]);
    expect(own(t.host.room.battle!.live, 1, 'drive')).toHaveLength(1);
    await toEnd(t);
    expect(client.lastResult!.hash).toBe(t.me.lastResult!.hash);
  }, 60_000);

  it('the host silent, the link open: the rig stops instead of running further and further ahead', async () => {
    const t = await battle(2, FAR), { runner } = t.bea;
    await t.sched.advance(1500);
    t.bea.hostEnd.send = (): void => { /* nothing gets through */ };
    let most = 0;
    for (let i = 0; i < 150; i++) { await t.sched.advance(16); if (runner.ahead!.mine) most = Math.max(most, runner.ahead!.at - runner.ticks); }
    expect(most).toBeGreaterThan(25);
    expect(most).toBeLessThanOrEqual(AHEAD_MOST);
  }, 60_000);

  it('the link gets slower in the middle of the battle: the rig goes further ahead by itself, and acts come in time again', async () => {
    const t = await battle(2, NEAR), { client, runner } = t.bea;
    await t.sched.advance(1500);
    const before = runner.ahead!.lead;
    slow(t.bea, t.sched, 130, 20);
    await t.sched.advance(4000);
    expect(runner.ahead!.lead).toBeGreaterThan(before + 8);
    const at = runner.ahead!.at;
    client.act({ t: 'drive', dir: 1 });
    await t.sched.advance(700);
    expect(own(t.host.room.battle!.live, 1, 'drive')[0]!.tick).toBe(at);
  }, 60_000);

  it('on a slow device it is put right in small steps, and the picture goes on meanwhile', async () => {
    const t = await battle(2, FAR), { client, runner } = t.bea, ahead = runner.ahead!;
    // (Every look at the clock takes a millisecond: after three ticks the time of a picture is used up.)
    let clock = 0, slices = 0, most = 0, ticks = 0;
    (ahead as unknown as { work: () => number }).work = (): number => ++clock;
    await t.sched.advance(1000);
    const heard = ahead.on;
    ahead.on = (n): void => { heard?.(n); if (n === 'back') slices = 0; if (n === 'retick') ticks++; if (n === 'tick') { slices += ticks > 0 ? 1 : 0; most = Math.max(most, ticks); ticks = 0; } };
    client.act({ t: 'drive', dir: 1 });
    await t.sched.advance(300);
    client.overruled++; // (as if the host had decided otherwise)
    const from = ahead.at, again = ahead.stats.again;
    await t.sched.advance(500);
    expect(ahead.stats.again).toBeGreaterThan(again);
    expect(slices).toBeGreaterThan(3);
    expect(most).toBeLessThanOrEqual(8);
    expect(ahead.at - from).toBeGreaterThan(24);
    await toEnd(t);
    expect(client.lastResult!.hash).toBe(t.me.lastResult!.hash);
  }, 60_000);

  it('on a slow device, with answers of the host coming in between, no act is shown twice', async () => {
    const t = await battle(2, { base: 110, jitter: 80 }), { client, runner } = t.bea, ahead = runner.ahead!;
    let clock = 0, redone = 0;
    const inner = ahead as unknown as { work: () => number; all: typeof gameRules };
    inner.work = (): number => ++clock;
    const gave = new Map<unknown, number[]>(), { giveLive } = inner.all;
    inner.all = { ...inner.all, giveLive: (c, i) => { if (i.act.t === 'hop') { const l = gave.get(c) ?? []; l.push(i.act.power); gave.set(c, l); } giveLive(c, i); } };
    const heard = ahead.on;
    ahead.on = (n): void => {
      heard?.(n);
      if (n === 'back') gave.delete(ahead.redo);
      if (n === 'again') { redone++; const l = gave.get(ahead.mine) ?? []; expect(new Set(l).size, l.join()).toBe(l.length); }
    };
    for (let i = 0; i < 60; i++) { client.act({ t: 'hop', angle: 90, power: 30 + i }); if (i % 4 === 0) client.overruled++; await t.sched.advance(70); }
    expect(redone).toBeGreaterThan(10);
  }, 60_000);

  it('while a bot plays the seat its player does nothing, also not in their own picture', async () => {
    const t = await battle(2, NEAR), { client, runner } = t.bea;
    await t.sched.advance(600);
    void t.me.setAutopilot(1, true);
    client.act({ t: 'drive', dir: 1 });
    await t.sched.advance(300);
    for (let i = 0; i < 20; i++) { client.act({ t: 'drive', dir: i % 2 ? 1 : -1 }); await t.sched.advance(50); }
    client.act({ t: 'eject', angle: 90 });
    await t.sched.advance(200);
    expect(runner.ahead!.mine).toBeNull();
    expect(client.waiting).toEqual([]);
    expect(own(t.host.room.battle!.live, 1, 'eject')).toEqual([]);
    void client.setAutopilot(1, false);
    await t.sched.advance(300);
    client.act({ t: 'hop', angle: 90, power: 90 });
    await t.sched.advance(300);
    expect(runner.ahead!.mine).not.toBeNull();
    expect(own(t.host.room.battle!.live, 1, 'hop')).toHaveLength(1);
  }, 60_000);

  it('over the limit, the last word of what is held is still the one that counts', async () => {
    const t = await battle(2, NEAR), { client } = t.bea;
    await t.sched.advance(600);
    for (let i = 0; i < 150; i++) client.act({ t: 'fire', part: gunOf(client), angle: i % 180, power: 50 });
    for (let i = 0; i < 90; i++) { client.act({ t: 'drive', dir: i % 2 ? 1 : -1 }); await t.sched.advance(8); }
    client.act({ t: 'drive', dir: 0 });
    await t.sched.advance(1500);
    expect(own(t.host.room.battle!.live, 1, 'drive').at(-1)!.act).toEqual({ t: 'drive', dir: 0 });
    expect(client.waiting).toEqual([]);
  }, 60_000);

  it('a page that only asks and asks does not make the host write to everybody', async () => {
    const t = await battle(3, NEAR), { client } = t.bea, cy = t.p[1]!, { id } = t.host.room.battle!;
    await t.sched.advance(600);
    const before = cy.heard.length, mine = t.bea.heard.length;
    for (let i = 0; i < 500; i++) (client as unknown as { conn: { send(m: unknown): void } }).conn.send({ t: 'live', battle: id, acts: [], ask: { now: i * 1e6 - 1e8, from: 5, at: [] } });
    await t.sched.advance(500);
    expect(cy.heard.length - before).toBeLessThan(30);
    expect(t.bea.heard.length - mine).toBeLessThan(40);
    expect(cy.heard.slice(before).some(m => m.includes('"seen":[[1'))).toBe(false);
  }, 60_000);

  it('an act that still waits for its tick counts although its player skips right after it', async () => {
    const t = await battle(2, FAR), { client, runner } = t.bea;
    await t.sched.advance(900);
    client.act({ t: 'eject', angle: 90 });
    client.giveUpActing(runner.id!);
    await t.sched.advance(600);
    expect(own(t.host.room.battle!.live, 1, 'eject')).toHaveLength(1);
  }, 60_000);

  it('a silent host, and then the next battle: nothing of before is kept', async () => {
    const t = await battle(2, FAR), { client } = t.bea;
    await t.sched.advance(900);
    t.way.ways.toHost = false;
    for (let i = 0; i < 400; i++) { client.act({ t: 'hop', angle: 90, power: 40 + (i % 60) }); await t.sched.advance(16); }
    expect(client.waiting.length).toBeGreaterThan(10);
    expect(client.waiting.length).toBeLessThanOrEqual(128);
    t.way.ways.toHost = true;
    await toEnd(t);
    expect(client.room!.phase).not.toBe('battle');
    expect(client.waiting).toEqual([]);
  }, 60_000);

  it('in a planned battle nothing is ahead until the Core is thrown out, which shows at once', async () => {
    const t = await battle(2, FAR, false), { client, runner } = t.bea;
    await t.sched.advance(900);
    expect(runner.ahead!.mine).toBeNull();
    client.act({ t: 'eject', angle: 90 });
    await t.sched.advance(34);
    expect(coreState(mine(runner), 1)).toBe('loose');
    expect(coreState(real(runner), 1)).toBe('seated');
    await toEnd(t);
    expect(own((t.host.room.battle?.live ?? []), 1, 'eject').length).toBeLessThanOrEqual(1);
    expect(client.lastResult!.hash).toBe(t.me.lastResult!.hash);
  }, 60_000);
});
