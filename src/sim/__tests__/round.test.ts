import { describe, expect, it } from 'vitest';
import {
  CARRY_ROUNDS, GAME_MAPS, INCOME_START, INCOME_STEP, START_CREDITS, applyBuild, checkPlan, createMatch, finishCombat, groundOf, hashState, incomeForecast, jointKey as k,
  startCombat, stepCombat,
} from '../index';
import type { BuildOp, MatchState, Rig } from '../index';
import { shellIndex } from '../constants';
import { explodeAt, launch, restLoads } from '../physics';
import { rigsMeet, shapeOf } from '../place';
import { surfaceBelow } from '../terrain';
import { fight, flatMatch, orders } from './matchHelpers';

const at = (r: Rig): Parameters<typeof rigsMeet>[0] => ({ x: r.x, y: r.y, shape: shapeOf(r) });
const steel = (ax: number, ay: number, bx: number, by: number): BuildOp => ({ t: 'beam', a: k(ax, ay), b: k(bx, by), mat: 'steel' });

/** A battle in which `n` shells of a kind come down on seat 1, sent by seat 0. */
function shelled(s: MatchState, kind: string, n: number): MatchState {
  const c = startCombat(s, [orders({ t: 'brace', at: 0, len: 60 + n * 30 }), null]);
  while (!c.done) {
    if (c.tick >= 30 && c.tick % 30 === 0 && c.tick < 30 + n * 30) {
      const w = c.world;
      const core = w.rigCore[c.rigOf[1]!]!;
      launch(w, shellIndex(kind), w.jx[core]!, w.jy[core]! - 160, 0, 500, c.rigOf[0]!, 0);
    }
    stepCombat(c);
  }
  return finishCombat(c);
}

describe('the start of a match', () => {
  it('puts everybody on firm ground, apart from each other, and shuffles who starts where', () => {
    for (const map of GAME_MAPS) {
      const places = new Set<number>();
      for (const seed of [1, 2, 3, 4]) {
        const s = createMatch({ map: map.id, seed, seats: 8 });
        places.add(s.rigs[0]!.x);
        for (const a of s.rigs) {
          for (const b of s.rigs) if (b.seat > a.seat) expect(rigsMeet(at(a), at(b))).toBe(false);
        }
        // Nobody falls or slides away.
        const { after } = fight(s, []);
        for (const r of after.rigs) {
          expect(r.core, `${map.id} seat ${r.seat}`).toBe(1);
          expect(Math.abs(r.x - s.rigs[r.seat]!.x) + Math.abs(r.y - s.rigs[r.seat]!.y)).toBeLessThan(30);
        }
      }
      expect(places.size).toBeGreaterThan(1);
    }
  });

  it('gives everybody a rig that carries itself with a lot to spare', () => {
    const got = restLoads(createMatch({ map: 'terraces', seed: 1, seats: 2 }).rigs[0]!);
    expect(got.stable).toBe(true);
    expect(Math.max(...got.load)).toBeLessThan(0.3);
  });

  it('takes 2 to 8 players and lays out crates away from them', () => {
    expect(() => createMatch({ map: 'terraces', seed: 1, seats: 1 })).toThrow();
    expect(() => createMatch({ map: 'terraces', seed: 1, seats: 9 })).toThrow();
    for (const map of GAME_MAPS) {
      const s = createMatch({ map: map.id, seed: 6, seats: 4 });
      expect(s.crates!.length, map.id).toBeGreaterThan(2);
      for (const c of s.crates!) for (const r of s.rigs) expect(Math.abs(c.x - r.x) + Math.abs(c.y - r.y)).toBeGreaterThan(290);
    }
  });
});

describe('after a battle', () => {
  it('what is no longer connected to the Core is gone, and brings a little money as scrap', () => {
    const s = flatMatch([150, 550], 4);
    const after = shelled(s, 'howitzer', 2);
    const was = s.rigs[1]!;
    const is = after.rigs[1]!;
    expect(is.beams.length).toBeLessThan(was.beams.length);
    if (is.alive) {
      expect(is.earned!.scrap).toBeGreaterThan(0);
      expect(applyBuild(after, 1, [steel(0, -2, 0, -6)]).ok).toBe(true);
    }
    expect(after.rigs[0]!.damageDealt).toBeGreaterThan(100);
    expect(after.rigs[0]!.earned!.damage).toBeGreaterThan(0);
  });

  it('a rig that has been thrown over stands upright again, on the ground and clear of the others', () => {
    const s = flatMatch([150, 300], 3);
    const c = startCombat(s, [orders({ t: 'hop', at: 10, angle: 20, power: 100 }, { t: 'hop', at: 170, angle: 20, power: 100 }, { t: 'drive', at: 0, len: 400, dir: 1 }), null]);
    while (!c.done) stepCombat(c);
    const after = finishCombat(c);
    const [a, b] = after.rigs as [Rig, Rig];
    expect(rigsMeet(at(a), at(b))).toBe(false);
    // Left alone for a battle, both stay as they are.
    const still = fight(after, [null, null]).after;
    for (const r of still.rigs) expect(Math.abs(r.x - after.rigs[r.seat]!.x) + Math.abs(r.y - after.rigs[r.seat]!.y)).toBeLessThan(40);
    expect(groundOf(after)).toBe(groundOf({ ...after }));
  });

  it('nobody is knocked out while the seal holds, by any one shell', () => {
    for (const kind of ['cannon', 'mortar', 'drill', 'rail', 'howitzer']) {
      const after = shelled(flatMatch([150, 550], 1), kind, 1);
      expect(after.rigs[1]!.alive, kind).toBe(true);
      expect(after.rigs[1]!.sealed).toBe(true);
    }
    // It holds for two rounds.
    expect(fight(flatMatch([150, 550], 2), [null, null]).after.rigs[1]!.sealed).toBe(false);
  });

  it('the last Core standing wins; those who are out keep their round and who did it', () => {
    const s = flatMatch([150, 550], 4);
    s.rigs[1]!.core = 0.05;
    s.rigs[1]!.beams = [];
    s.rigs[1]!.parts = [];
    const after = shelled(s, 'howitzer', 1);
    expect(after).toMatchObject({ over: true, winner: 0, round: 5 });
    expect(after.rigs[1]).toMatchObject({ alive: false, core: 0, outRound: 4, out: { how: 'shot', by: 0 }, beams: [], parts: [] });
    expect(checkPlan(after, 0, { build: [], orders: [] }).ok).toBe(false);
  });
});

describe('money', () => {
  it('grows every round, and only two rounds of income can be saved up', () => {
    const s = flatMatch([150, 550], 1, 5000);
    const a = fight(s, [null, null]).after;
    expect(a.rigs[0]!.credits).toBe(CARRY_ROUNDS * INCOME_START + INCOME_START);
    const b = fight(a, [null, null]).after;
    expect(b.rigs[0]!.earned!.base).toBe(INCOME_START + INCOME_STEP);
    expect(incomeForecast(a, 0)).toMatchObject({ base: INCOME_START + INCOME_STEP, balance: 0, carry: 2 * (INCOME_START + INCOME_STEP) });
  });

  it('gives more to a rig that is worth little beside the others, and takes upkeep from the heaviest', () => {
    const s = flatMatch([150, 550, 1000], 4, 3000);
    const big = applyBuild(s, 0, [steel(0, -5, 0, -15), steel(0, -5, 6, -13), steel(0, -5, -6, -13), steel(2, -4, 8, -10), { t: 'part', at: k(0, -15), kind: 'railgun', facing: 0 }, { t: 'part', at: k(6, -13), kind: 'railgun', facing: 0 }]);
    if (!big.ok) throw new Error(big.code);
    s.rigs[0] = { ...big.value, credits: 0 };
    expect(incomeForecast(s, 0).balance).toBeLessThan(0);
    expect(incomeForecast(s, 1).balance).toBeGreaterThan(0);
    // What the forecast says is what comes.
    const { after } = fight(s, [null, null, null]);
    for (const r of after.rigs) expect(r.earned).toMatchObject({ base: incomeForecast(s, r.seat).base, balance: incomeForecast(s, r.seat).balance });
  });
});

describe('the state', () => {
  it('survives JSON after a hole at the very side of the map', () => {
    const s = flatMatch();
    const c = startCombat(s, [null, null]);
    const y = surfaceBelow(groundOf(s), 4, 300);
    explodeAt(c.world, -0.3, y, shellIndex('cannon'), 0);
    while (!c.done) stepCombat(c);
    const after = finishCombat(c);
    expect(after.carves.length).toBeGreaterThan(0);
    expect(Object.is(after.carves[0]!.x, 0)).toBe(true);
    expect(hashState(JSON.parse(JSON.stringify(after)) as MatchState)).toBe(hashState(after));
  });
});

describe('poor starts', () => {
  it('get extra money, which everybody can see, always the same start the same', () => {
    for (const map of GAME_MAPS) for (const seats of [8]) {
      const at = [1, 2, 3].map((seed) => new Map(createMatch({ map: map.id, seed, seats }).rigs.map((r) => [r.x, r.extra ?? 0])));
      for (const m of at) expect([...m].sort()).toEqual([...at[0]!].sort());
      const extra = [...at[0]!.values()];
      expect(Math.min(...extra)).toBe(0);
      expect(Math.max(...extra)).toBeGreaterThan(0);
    }
    const s = createMatch({ map: 'quarry', seed: 1, seats: 8 });
    for (const r of s.rigs) expect(r.credits).toBe(START_CREDITS + (r.extra ?? 0));
    // Unspent, it does not count toward the savings limit until the end of round 3.
    let now = s;
    for (let round = 1; round <= 4; round++) {
      const richest = now.rigs.reduce((a, r) => ((r.extra ?? 0) > (a.extra ?? 0) ? r : a));
      const seat = richest.seat;
      now = { ...now, rigs: now.rigs.map((r) => ({ ...r, credits: 9999 })) };
      const { base, carry } = incomeForecast(now, seat);
      expect(carry).toBe(CARRY_ROUNDS * base + (round <= 3 ? richest.extra! : 0));
      const next = fight(now, []).after;
      const got = next.rigs[seat]!;
      expect(got.credits).toBe(carry + base + got.earned!.damage + got.earned!.scrap + got.earned!.crates + got.earned!.balance);
      now = { ...next, rigs: s.rigs };
    }
    // Whoever sets the money (tests, trials) gets just that.
    expect(createMatch({ map: 'quarry', seed: 1, seats: 8, startCredits: 700 }).rigs.every((r) => r.credits === 700 && r.extra === undefined)).toBe(true);
  });
});
