// The gravity of a match: which one a round has, that it is the same for everybody, and that a rig gets on under each of them.
import { describe, expect, it } from 'vitest';
import {
  CORE_R, GAME_MAPS, GRAVITIES, GRAVITY, MISSIONS, createMatch, createMission, flightOf, giveLive, gravityOf, gravityRow, hashState, jointKey as k, pullOf, rehearse, restLoads, shellIndex, shellPath,
  startCombat, stepCombat,
} from '../index';
import type { Combat, GravityId, MatchState } from '../index';
import { fuzzMatch } from '../fuzz';
import { DIRT } from '../constants';
import { eject, grounded, hop, rollCore } from '../physics';
import { startingRig } from '../build';
import { buildTerrain } from '../terrain';
import { mapById } from '../maps';
import { piece } from '../pieces';
import { fight, flatMatch, orders } from './matchHelpers';

const IDS = GRAVITIES.map((g) => g.id);
const under = (s: MatchState, gravity: GravityId): MatchState => ({ ...s, gravity });
const pulls = (gravity: GravityId, seed: number, rounds: number): number[] => Array.from({ length: rounds }, (_, i) => pullOf({ gravity, seed, round: i + 1 }));
const coreAt = (c: Combat, seat: number): { x: number; y: number } => { const w = c.world, j = w.rigCore[c.rigOf[seat]!]!; return { x: w.jx[j]!, y: w.jy[j]! }; };

describe('the gravity of a round', () => {
  it('is one and the same all match long for normal, low and heavy', () => {
    expect(pulls('normal', 5, 12)).toEqual(Array(12).fill(1));
    expect(pulls('low', 5, 12)).toEqual(Array(12).fill(gravityRow('low').shares[0]));
    expect(pulls('heavy', 5, 12)).toEqual(Array(12).fill(gravityRow('heavy').shares[0]));
    expect(pullOf({ gravity: 'low', seed: 5, round: 1 })).toBeLessThan(0.7);
    expect(pullOf({ gravity: 'heavy', seed: 5, round: 1 })).toBeGreaterThan(1.3);
  });

  it('starts strong and fades with every round for fading, and stays weak then', () => {
    const got = pulls('fading', 5, 15);
    expect(got[0]).toBeGreaterThanOrEqual(1.2);
    for (let i = 1; i < 10; i++) expect(got[i]!).toBeLessThan(got[i - 1]!);
    expect(got.slice(9)).toEqual(Array(6).fill(0.4));
  });

  it('changes every round for fickle, from the seed of the match alone, and everything turns up', () => {
    const seen = new Set<number>();
    const ways = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const got = pulls('fickle', seed, 14);
      for (let i = 1; i < got.length; i++) expect(Math.abs(got[i]! - got[i - 1]!), `seed ${seed}, round ${i + 1}`).toBeGreaterThanOrEqual(0.25);
      for (const p of got) seen.add(p);
      ways.add(got.join());
      expect(pulls('fickle', seed, 14)).toEqual(got);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([0.5, 0.75, 1, 1.25, 1.5]);
    expect(ways.size).toBeGreaterThan(50);
  });

  it('is known for the next round as well, and is what the battle then has', () => {
    for (const id of IDS) {
      const s = createMatch({ map: 'quarry', seed: 9, seats: 2, gravity: id });
      const next = pullOf(s, 2);
      const { c, after } = fight(s, [null, null]);
      expect(c.world.gravity).toBe(GRAVITY * pullOf(s, 1));
      expect(pullOf(after)).toBe(next);
      expect(startCombat(after, [null, null]).world.gravity).toBe(gravityOf(s, 2));
      expect(after.gravity).toBe(s.gravity);
    }
  });

  it('is always the normal one in a mission', () => {
    const s = createMission(MISSIONS[0]!.id);
    expect(s.gravity).toBeUndefined();
    expect(s.payout).toBeUndefined();
    expect(pullOf({ ...s, gravity: 'low' })).toBe(1);
  });
});

describe('the state of a match', () => {
  it('has a gravity only if it is not the normal one, so that all other matches stay what they were', () => {
    const plain = createMatch({ map: 'quarry', seed: 9, seats: 3 });
    const said = createMatch({ map: 'quarry', seed: 9, seats: 3, gravity: 'normal', payout: 1 });
    expect(JSON.stringify(said)).toBe(JSON.stringify(plain));
    expect('gravity' in said || 'payout' in said).toBe(false);
    const all = [plain, ...IDS.slice(1).map((gravity) => createMatch({ map: 'quarry', seed: 9, seats: 3, gravity }))];
    expect(new Set(all.map(hashState)).size).toBe(all.length);
  });

  it('refuses a gravity that does not exist', () => {
    for (const gravity of ['moon', '', null, 3, 'toString']) expect(() => createMatch({ map: 'quarry', seed: 9, seats: 3, gravity: gravity as never }), String(gravity)).toThrow();
  });
});

describe('a battle under another gravity', () => {
  it('ends the same when it is run twice, planned and live, with whatever players do', () => {
    // (fuzzMatch itself runs every battle twice and fails if the two differ.)
    for (const gravity of IDS) for (const seed of [503, 510]) {
      const a = fuzzMatch(seed, 'quarry', 3, 1, 900, { gravity });
      expect(a.battles).toBe(1);
    }
  }, 120000);

  it('makes things fall faster or slower, and shells and hops shorter or longer', () => {
    const w = startCombat(flatMatch(), [null, null]).world;
    const kind = shellIndex('cannon');
    const reach = (pull: number): number => shellPath(w.terrain!, 0, GRAVITY * pull, kind, 0, 600, 45, 30).points.at(-2)!;
    expect(reach(0.5)).toBeGreaterThan(reach(1) * 1.5);
    expect(reach(1.5)).toBeLessThan(reach(1) * 0.8);
    const high = (id: GravityId): number => {
      const s = under(flatMatch(), id);
      const from = rehearse(s, 0, orders())!.y[0]!;
      return from - Math.min(...rehearse(s, 0, orders({ t: 'hop', at: 30, angle: 90, power: 100 }))!.y);
    };
    expect(high('low')).toBeGreaterThan(high('normal') * 1.5);
    expect(high('heavy')).toBeLessThan(high('normal') * 0.85);
    expect(high('heavy')).toBeGreaterThan(5);
  });

  it('loads the beams of a standing rig in proportion, and lets fewer thrusters fly', () => {
    const rig = flatMatch().rigs[0]!;
    const most = (pull: number): number => Math.max(...restLoads(rig, GRAVITY * pull).load);
    expect(most(1.5)).toBeGreaterThan(most(1) * 1.3);
    expect(most(0.5)).toBeLessThan(most(1) * 0.7);
    const wings = { ...startingRig(0, 40), parts: [{ at: k(-2, 2), kind: 'thruster', facing: 0, wear: 0 }, { at: k(2, 2), kind: 'thruster', facing: 0, wear: 0 }] } as never;
    const f = [0.5, 1, 1.5].map((p) => flightOf(wings, p));
    expect(f[0]!.lift).toBe(f[1]!.lift * 2);
    expect(f[2]!.lift).toBeCloseTo(f[1]!.lift / 1.5, 9);
    expect(flightOf(wings)).toEqual(f[1]);
  });

  it('leaves the starting rig standing whole on every map', () => {
    for (const id of IDS) for (const map of GAME_MAPS) {
      const s = createMatch({ map: map.id, seed: 3, seats: 4, gravity: id });
      const { after } = fight(s, []);
      for (const r of after.rigs) {
        expect(r.core, `${id} ${map.id} seat ${r.seat}`).toBe(1);
        expect(r.beams.length).toBe(s.rigs[r.seat]!.beams.length);
        expect(Math.abs(r.x - s.rigs[r.seat]!.x) + Math.abs(r.y - s.rigs[r.seat]!.y), `${id} ${map.id} seat ${r.seat}`).toBeLessThan(30);
      }
    }
  }, 60000);

  it('lets the starting rig drive on the level and up the ramp', () => {
    for (const id of IDS) {
      const s = under({ ...flatMatch([450, 100]), live: true }, id);
      const c = startCombat(s, [null, null]);
      giveLive(c, { tick: 0, seat: 0, act: { t: 'drive', dir: 1 } });
      let far = 0;
      while (!c.done && c.tick < 1200 && far < 920) { stepCombat(c); far = Math.max(far, coreAt(c, 0).x); }
      expect(far, id).toBeGreaterThan(900);
      expect(c.world.rigOut[c.rigOf[0]!], id).toBe(0);
    }
  });

  it('does not let a loose Core creep up a sheer wall that it is steered against', () => {
    for (const id of IDS) {
      const s = under(flatMatch([150, 550]), id);
      const c = startCombat(s, [null, null]);
      const w = c.world, r = c.rigOf[0]!, j = w.rigCore[r]!;
      w.terrain = buildTerrain({ ...mapById('proving'), h: 1500, pieces: [piece(DIRT, [0, 700, 399, 700, 400, 0, 1200, 0], [0, 1400, 1200, 1400])] }, 7, []);
      eject(w, r, 90);
      w.jx[j] = 400 - CORE_R - 1; w.jy[j] = 700 - CORE_R; w.jvx[j] = 0; w.jvy[j] = 0;
      let top = 1e9, last = -99;
      for (let i = 0; i < 900; i++) {
        if (i > last + 5 && grounded(w, r) && w.jy[j]! > 700 - CORE_R - 4) { hop(w, r, 70, 100); last = i; }
        rollCore(w, r, 1);
        stepCombat(c);
        top = Math.min(top, w.jy[j]!);
      }
      // One jump high (about 210 under the normal gravity), and not a wall high.
      expect(700 - top, id).toBeLessThan(260 / pullOf(s));
    }
  });
});
