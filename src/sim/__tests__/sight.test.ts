import { describe, expect, it } from 'vitest';
import { GLOW_SIGHT, GLOW_TICKS, SIGHT, SUDDEN_ROUND, createMatch, jointKey as k, seesNow, sightRange, startCombat, stepCombat, whereabouts } from '../index';
import type { MatchState } from '../index';
import { noise } from '../sight';
import { fight, flatMatch, orders, setDown } from './matchHelpers';

/** Two rigs on the proving ground, out of each other's sight. */
function apart(round = 1): MatchState {
  const s = flatMatch([150, 1700], round);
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

  it('from too far away one only hears a shot: from which side and roughly how far, never whose it was', () => {
    // The two outermost starts of a real map.
    const s = createMatch({ map: 'terraces', seed: 3, seats: 8 });
    const [west, east] = [...s.rigs].sort((a, b) => a.x - b.x).filter((_, i) => i === 0 || i === 7);
    expect(east!.x - west!.x).toBeGreaterThan(SIGHT * GLOW_SIGHT * 1.5);
    const plans = s.rigs.map((r) => (r === east ? orders({ t: 'fire', at: 60, part: k(0, -5), angle: 90, power: 20 }) : null));
    const { c, after } = fight(s, plans);
    expect(after.known![west!.seat]![east!.seat]).toBeNull();
    expect(after.heard![west!.seat]).toEqual([{ dir: 1, up: 0, far: 3 }]);
    expect(whereabouts(after, west!.seat).some((q) => q.seat === east!.seat)).toBe(false);
    // Whoever saw it does not hear it as well, and nobody hears themselves.
    for (const r of after.rigs) if (after.known![r.seat]![east!.seat] || r.seat === east!.seat) expect(after.heard![r.seat]).toEqual([]);
    expect(c.heard[west!.seat]![east!.seat]).not.toBeNull();
    // A round later that is forgotten.
    expect(fight(after, []).after.heard![west!.seat]).toEqual([]);
    expect([noise(0, 0, -3000, 100), noise(0, 0, 5000, 0), noise(0, 0, 2000, -1500), noise(0, 0, -900, 2500)]).toEqual([
      { dir: -1, up: 0, far: 1 }, { dir: 1, up: 0, far: 2 }, { dir: 1, up: 1, far: 1 }, { dir: -1, up: -1, far: 1 },
    ]);
  });

  it('everybody not too far away sees a rig that fires, for a moment, and knows afterwards where that was', () => {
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
    s.known = [[null, { x: 1100, y: 600, round: 2 }], [null, null]];
    const far = fight(s, [null, null]).after;
    // It would see a rig there, and does not.
    expect(far.known![0]![1]).toBeNull();
    s.known = [[null, { x: 1500, y: 700, round: 2 }], [null, null]];
    expect(fight(s, [null, null]).after.known![0]![1]).toEqual({ x: 1500, y: 700, round: 2 });
  });

  it('players who are out see everybody, and so does everybody in sudden death', () => {
    const s = flatMatch([150, 1700, 1000]);
    expect(seesNow(s, 0, 1)).toBe(false);
    Object.assign(s.rigs[0]!, { alive: false, core: 0, beams: [], parts: [], outRound: 1 });
    expect(seesNow(s, 0, 1)).toBe(true);
    expect(seesNow(s, -1, 1)).toBe(true);
    expect(seesNow(apart(SUDDEN_ROUND), 0, 1)).toBe(true);
  });

  it('works in a battle from where the rigs are at that moment', () => {
    const s = apart();
    setDown(s, 1, 1350);
    const c = startCombat(s, [orders({ t: 'drive', at: 10, len: 200, dir: 1 }), null]);
    expect(seesNow(c, 0, 1)).toBe(false);
    while (!c.done) stepCombat(c);
    expect(seesNow(c, 0, 1)).toBe(true);
  });
});
