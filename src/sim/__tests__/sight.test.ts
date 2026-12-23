import { describe, expect, it } from 'vitest';
import { GLOW_TICKS, SIGHT, SUDDEN_ROUND, jointKey as k, seesNow, sightRange, startCombat, stepCombat, whereabouts } from '../index';
import type { MatchState } from '../index';
import { fight, flatMatch, orders, setDown } from './matchHelpers';

/** Two rigs on the proving ground, out of each other's sight. */
function apart(round = 1): MatchState {
  const s = flatMatch([150, 2200], round);
  expect(s.rigs[1]!.x - s.rigs[0]!.x).toBeGreaterThan(SIGHT + 100);
  return s;
}

describe('sight', () => {
  it('reaches so far from the Core, and further from a tall rig', () => {
    const s = apart();
    expect(seesNow(s, 0, 1)).toBe(false);
    expect(whereabouts(s, 0)).toEqual([]);
    s.rigs[0]!.beams.push({ a: k(0, -40), b: k(0, -39), mat: 'steel', wear: 0 });
    expect(sightRange(s.rigs[0]!)).toBeGreaterThan(sightRange(s.rigs[1]!) + 500);
    expect(seesNow(s, 0, 1)).toBe(true);
    // The other one is small, and still does not see it.
    expect(seesNow(s, 1, 0)).toBe(false);
  });

  it('everybody sees a rig that fires, for a moment, and knows afterwards where that was', () => {
    const s = apart();
    const c = startCombat(s, [orders({ t: 'fire', at: 120, part: k(0, -5), angle: 100, power: 10 }, { t: 'brace', at: 0, len: 500 }), null]);
    const seen: number[] = [];
    while (!c.done) {
      stepCombat(c);
      if (seesNow(c, 1, 0)) seen.push(c.tick);
      expect(seesNow(c, 0, 1)).toBe(false);
    }
    expect(seen[0]).toBe(121);
    expect(seen.at(-1)).toBeGreaterThanOrEqual(120 + GLOW_TICKS - 1);
    expect(seen.length).toBeLessThan(200);
    const { after } = fight(s, [orders({ t: 'fire', at: 120, part: k(0, -5), angle: 100, power: 10 }), null]);
    expect(after.known![1]![0]!.round).toBe(1);
    // The recoil has moved it a little.
    expect(Math.abs(after.known![1]![0]!.x - s.rigs[0]!.x)).toBeLessThan(5);
    expect(after.known![0]![1]).toBeNull();
    expect(whereabouts(after, 1)).toMatchObject([{ seat: 0, now: false, round: 1 }]);
  });

  it('remembers the last place, until one can see that nobody is there any more', () => {
    const s = apart(3);
    s.known = [[null, { x: 1600, y: 600, round: 2 }], [null, null]];
    const far = fight(s, [null, null]).after;
    // It would see a rig there, and does not.
    expect(far.known![0]![1]).toBeNull();
    s.known = [[null, { x: 2000, y: 700, round: 2 }], [null, null]];
    expect(fight(s, [null, null]).after.known![0]![1]).toEqual({ x: 2000, y: 700, round: 2 });
  });

  it('players who are out see everybody, and so does everybody in sudden death', () => {
    const s = flatMatch([150, 2200, 1000]);
    expect(seesNow(s, 0, 1)).toBe(false);
    Object.assign(s.rigs[0]!, { alive: false, core: 0, beams: [], parts: [], outRound: 1 });
    expect(seesNow(s, 0, 1)).toBe(true);
    expect(seesNow(s, -1, 1)).toBe(true);
    expect(seesNow(apart(SUDDEN_ROUND), 0, 1)).toBe(true);
  });

  it('works in a battle from where the rigs are at that moment', () => {
    const s = apart();
    setDown(s, 1, 1750);
    const c = startCombat(s, [orders({ t: 'drive', at: 10, len: 200, dir: 1 }), null]);
    expect(seesNow(c, 0, 1)).toBe(false);
    while (!c.done) stepCombat(c);
    expect(seesNow(c, 0, 1)).toBe(true);
  });
});
