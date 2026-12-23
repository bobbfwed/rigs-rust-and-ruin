// Two teams: who starts where, who sees what, who has won.
import { describe, expect, it } from 'vitest';
import { GAME_MAPS, LAST_ROUND, SEE_ALL_ROUND, allied, createMatch, finishCombat, hashState, jointKey as k, mapById, seesNow, startCombat, stepCombat, teamOf, whereabouts, wonBy } from '../index';
import type { Combat, MatchState } from '../index';
import { START_CREDITS, shellIndex } from '../constants';
import { launch } from '../physics';
import { fight, flatMatch, orders } from './matchHelpers';

const withTeams = (s: MatchState, teams: number[]): MatchState => ({ ...s, teams });
/** Ends the Core of these seats at a tick, as the ruin would. */
const lose = (...at: [number, number][]) => (c: Combat): void => {
  for (const [seat, tick] of at) {
    const r = c.rigOf[seat]!;
    if (c.tick === tick) for (let j = c.world.rigJ0[r]!; j < c.world.rigJ1[r]!; j++) c.world.jy[j] = c.world.killY + 50;
  }
};

describe('teams', () => {
  it('are asked for by seat; without them everybody is a side', () => {
    const s = withTeams(flatMatch([100, 300, 500]), [0, 1, 0]);
    expect([allied(s, 0, 2), allied(s, 0, 1), allied(s, 1, 1), allied(s, 0, 7), teamOf(s, 2)]).toEqual([true, false, true, false, 0]);
    const free = flatMatch([100, 300]);
    expect([allied(free, 0, 1), allied(free, 1, 1), teamOf(free, 1)]).toEqual([false, true, 1]);
  });

  it('must both have somebody', () => {
    const make = (teams: number[]) => (): MatchState => createMatch({ map: 'terraces', seed: 1, seats: 3, teams });
    for (const bad of [[0, 0, 0], [0, 1], [0, 1, 2], [0, 1, 0.5]]) expect(make(bad)).toThrow();
    expect(make([1, 0, 0])().teams).toEqual([1, 0, 0]);
  });

  it('start on opposite sides of the map, on either, also with uneven sizes; everything else is as without them', () => {
    for (const map of GAME_MAPS) for (const teams of [[0, 1, 0, 1, 0, 1, 0, 1], [0, 1, 1, 1, 1], [1, 0]]) {
      const west = new Set<number>();
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const s = createMatch({ map: map.id, seed, seats: teams.length, teams });
        const of = (t: number): number[] => s.rigs.filter((r) => teams[r.seat] === t).map((r) => r.x);
        const zeroWest = Math.max(...of(0)) < Math.min(...of(1));
        expect(zeroWest || Math.max(...of(1)) < Math.min(...of(0)), `${map.id} seed ${seed}`).toBe(true);
        west.add(zeroWest ? 0 : 1);
        const free = createMatch({ map: map.id, seed, seats: teams.length });
        if (!map.teams?.picks?.[teams.length]) expect([...s.rigs.map((r) => r.x)].sort()).toEqual([...free.rigs.map((r) => r.x)].sort());
        expect(hashState(s)).not.toBe(hashState(free));
      }
      expect(west.size).toBe(2);
    }
  });

  it('on the poorer half of a map get extra money, the same for each of them, other sums in live rounds', () => {
    for (const map of GAME_MAPS) for (const teams of [[0, 1, 0, 1, 0, 1, 0, 1], [0, 1, 1, 1, 1], [1, 0, 1, 0]]) for (const live of [false, true]) for (const seed of [1]) {
      const s = createMatch({ map: map.id, seed, seats: teams.length, teams, ...(live ? { live: true as const } : {}) });
      const money = live ? map.teams!.live : map.teams!.extra;
      const [west, east] = teams.length > 6 ? money.many : money.few;
      expect(Math.min(west, east)).toBe(0);
      const west0 = teams[s.rigs.reduce((a, r) => (r.x < a.x ? r : a)).seat]!;
      for (const r of s.rigs) {
        expect(r.extra ?? 0, `${map.id} seed ${seed}`).toBe(teams[r.seat] === west0 ? west : east);
        expect(r.credits).toBe(START_CREDITS + (r.extra ?? 0));
      }
    }
    // One against one is a match of two, with teams or without.
    const two = (teams?: number[]): (number | undefined)[] => createMatch({ map: 'shelf', seed: 3, seats: 2, ...(teams ? { teams } : {}) }).rigs.map((r) => r.extra).sort();
    expect(two([0, 1])).toEqual(two());
    expect(two([0, 1])).toContain(mapById('shelf').extra![2]![0]);
  });

  it('share their eyes and what they know, also with those who are out, as long as somebody of them is in', () => {
    // 0 and 1 together: 1 stands beside 2, 0 is far from it.
    const s = withTeams(flatMatch([100, 1500, 1900], 3), [0, 0, 1]);
    const alone = flatMatch([100, 1500, 1900], 3);
    expect([seesNow(alone, 0, 1), seesNow(alone, 0, 2), seesNow(alone, 1, 2)]).toEqual([false, false, true]);
    expect([seesNow(s, 0, 1), seesNow(s, 0, 2), seesNow(s, 2, 0)]).toEqual([true, true, false]);
    expect(whereabouts(s, 0).map((q) => q.seat)).toEqual([1, 2]);
    const c = startCombat(s, [null, null, null]);
    stepCombat(c);
    expect([seesNow(c, 0, 2), seesNow(c, 2, 0), seesNow(c, 2, 1)]).toEqual([true, false, true]);
    // 2 has a mate that is out: it still sees only what its team sees. The other team is out: it sees all.
    const four = withTeams(flatMatch([100, 1500, 1900, 60], 3), [0, 0, 1, 1]);
    Object.assign(four.rigs[3]!, { alive: false, core: 0, beams: [], parts: [], outRound: 2 });
    expect([seesNow(four, 3, 1), seesNow(four, 3, 0), seesNow(four, -1, 0)]).toEqual([true, false, true]);
    Object.assign(four.rigs[2]!, { alive: false, core: 0, beams: [], parts: [], outRound: 2 });
    expect(seesNow(four, 3, 0)).toBe(true);
    // After a battle all of a team know the same.
    const { after } = fight(s, [null, orders({ t: 'fire', at: 20, part: k(0, -5), angle: 90, power: 20 }), null]);
    expect(after.known![0]![2]).toEqual(after.known![1]![2]);
    expect(after.known![0]![2]).not.toBeNull();
    expect(seesNow({ ...s, round: SEE_ALL_ROUND }, 2, 0)).toBe(true);
  });

  it('own shots hurt a team-mate but earn nothing', () => {
    const hit = (teams?: number[]): MatchState => {
      const s = flatMatch([150, 550, 1000], 4);
      return fight(teams ? withTeams(s, teams) : s, [null, null, null], (c) => {
        if (c.tick % 30 !== 0 || c.tick > 100) return;
        const w = c.world, j = w.rigCore[1]!;
        launch(w, shellIndex('mortar'), w.jx[j]!, w.jy[j]! - 160, 0, 500, 0, 0);
      }).after;
    };
    const foes = hit();
    const mates = hit([0, 0, 1]);
    expect(foes.rigs[0]!.damageDealt).toBeGreaterThan(20);
    expect(foes.rigs[0]!.earned!.damage).toBeGreaterThan(0);
    expect(mates.rigs[0]!.damageDealt).toBe(0);
    expect(mates.rigs[0]!.earned!.damage).toBe(0);
    expect(mates.rigs[1]!.beams).toEqual(foes.rigs[1]!.beams);
  });

  it('win when the other has no Core left; the best placed of them is the winner', () => {
    const s = withTeams(flatMatch([100, 300, 500, 650], 4), [0, 1, 1, 0]);
    const { after } = fight(s, [null, null, null, null], lose([1, 5], [2, 9]));
    expect(after).toMatchObject({ over: true, winnerTeam: 0 });
    expect([0, 1, 2, 3].map((q) => wonBy(after, q))).toEqual([true, false, false, true]);
    expect([0, 3]).toContain(after.winner);
    expect(wonBy(s, 0)).toBe(false);
    // One of them left on each side: it goes on. A knocked-out player of the winners has won too.
    const on = fight(s, [null, null, null, null], lose([1, 5], [3, 9])).after;
    expect(on.over).toBe(false);
    const last = fight(on, [null, null, null, null], lose([2, 5])).after;
    expect(last).toMatchObject({ over: true, winnerTeam: 0, winner: 0 });
    expect(wonBy(last, 3)).toBe(true);
  });

  it('all gone at once: the team of the last to fall wins, if it was one', () => {
    const s = withTeams(flatMatch([100, 300, 500, 650], 4), [0, 1, 1, 0]);
    const end = (...at: [number, number][]): MatchState => fight(s, [null, null, null, null], lose(...at)).after;
    expect(end([0, 5], [1, 6], [2, 30], [3, 5])).toMatchObject({ over: true, winnerTeam: 1, winner: 2 });
    expect(end([0, 5], [1, 30], [2, 30], [3, 5])).toMatchObject({ over: true, winnerTeam: 1, winner: 1 });
    const draw = end([0, 30], [1, 30], [2, 5], [3, 5]);
    expect(draw).toMatchObject({ over: true, winnerTeam: -1, winner: -1 });
    expect([0, 1, 2, 3].some((q) => wonBy(draw, q))).toBe(false);
  });

  it('after the last round the sum of a team counts', () => {
    const s = withTeams(flatMatch([100, 300, 500], LAST_ROUND), [0, 1, 1]);
    s.ruin = { ...s.ruin, kind: 'none', left: 0, right: 2400, floor: 900, next: { left: 0, right: 2400, floor: 900 } };
    s.rigs[1]!.core = 0.6; s.rigs[2]!.core = 0.6;
    const { after } = fight(s, [null, null, null]);
    expect(after).toMatchObject({ over: true, winnerTeam: 1 });
    s.rigs[1]!.core = 0.4; s.rigs[2]!.core = 0.4;
    expect(fight(s, [null, null, null]).after).toMatchObject({ over: true, winnerTeam: 0, winner: 0 });
  });

  it('a state with teams survives JSON', () => {
    const s = createMatch({ map: 'quarry', seed: 2, seats: 4, teams: [0, 1, 0, 1], live: true });
    const c = startCombat(s, [null, null, null, null]);
    while (!c.done) stepCombat(c);
    const after = finishCombat(c);
    expect(hashState(JSON.parse(JSON.stringify(after)) as MatchState)).toBe(hashState(after));
    expect(after).toMatchObject({ teams: [0, 1, 0, 1], live: true });
  });
});
