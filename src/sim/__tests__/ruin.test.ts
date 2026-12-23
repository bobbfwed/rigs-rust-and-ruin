import { describe, expect, it } from 'vitest';
import { COMBAT_TICKS, GAME_MAPS, LAST_ROUND, SUDDEN_ROUND, createMatch, groundOf, mapById, safeArea, startCombat, stepCombat } from '../index';
import type { MatchState } from '../index';
import { MAPS } from '../maps';
import { EDGE_MOST, ruinFor } from '../ruin';
import { surfaceBelow } from '../terrain';
import { fight, flatMatch, orders } from './matchHelpers';

/** The proving ground with this ruin around it. */
function withRuin(kind: MatchState['ruin']['kind'], round: number, to: { left?: number; right?: number; floor?: number }): MatchState {
  const s = flatMatch([150, 550], round);
  const now = { left: 0, right: 2400, floor: 900 };
  s.ruin = { kind, ...now, next: { ...now, ...to } };
  return s;
}

describe('the ruin', () => {
  it('closes in on every map in the end, and never opens up again', () => {
    for (const map of MAPS) {
      const areas = Array.from({ length: LAST_ROUND + 2 }, (_, i) => safeArea(map, i + 1));
      areas.reduce((a, b) => {
        // Never faster than a rig on wheels can drive.
        expect(b.left - a.left, map.id).toBeLessThanOrEqual(EDGE_MOST);
        expect(a.right - b.right, map.id).toBeLessThanOrEqual(EDGE_MOST);
        expect(a.floor - b.floor, map.id).toBeLessThanOrEqual(EDGE_MOST);
        expect(b.left).toBeGreaterThanOrEqual(a.left);
        expect(b.right).toBeLessThanOrEqual(a.right);
        expect(b.floor).toBeLessThanOrEqual(a.floor);
        return b;
      });
      const start = areas[0]!;
      const last = areas[LAST_ROUND]!;
      if (map.ruin === 'flood') expect(last.floor, map.id).toBeLessThan(start.floor * 0.5);
      else if (GAME_MAPS.includes(map)) expect(last.right - last.left, map.id).toBeLessThan((start.right - start.left) * 0.2);
    }
  });

  it('shows the next safe area a round ahead, and an open map turns stormy in sudden death', () => {
    for (const map of GAME_MAPS) for (let r = 1; r <= LAST_ROUND; r++) expect(ruinFor(map, r).next).toEqual(safeArea(map, r + 1));
    const open = mapById('proving');
    expect(ruinFor(open, SUDDEN_ROUND - 1).kind).toBe('none');
    expect(ruinFor(open, SUDDEN_ROUND).kind).toBe('storm');
  });

  it('moves smoothly from the old edge to the new one during the battle', () => {
    const c = startCombat(withRuin('storm', 4, { left: 600 }), [orders({ t: 'brace', at: 0, len: 1200 }), null]);
    let last = 0;
    while (c.tick < COMBAT_TICKS && !c.done) {
      stepCombat(c);
      expect(c.ruin.left - last).toBeLessThan(1);
      last = c.ruin.left;
    }
    expect(last).toBeGreaterThan(598);
  });

  it('wears down the rig that stays in the storm, and leaves the other alone', () => {
    const { after } = fight(withRuin('storm', 6, { left: 300 }), [null, null]);
    expect(after.rigs[0]!.core).toBeLessThan(0.99);
    expect(Math.max(...after.rigs[0]!.beams.map((b) => b.wear))).toBeGreaterThan(0.1);
    expect(after.rigs[1]).toMatchObject({ core: 1 });
    expect(Math.max(...after.rigs[1]!.beams.map((b) => b.wear))).toBe(0);
  });

  it('drowns the rig that is under water', () => {
    const { after } = fight(withRuin('flood', 9, { floor: 400 }), [null, null]);
    for (const r of after.rigs) expect(r.core).toBeLessThan(0.7);
  });

  it('breaks the ground off at a map that crumbles, the same way in the battle and in the next round', () => {
    const s = withRuin('crumble', 5, { left: 420 });
    const { c, after } = fight(s, [null, null]);
    expect(surfaceBelow(groundOf(after), 200, 300)).toBe(-1);
    expect(surfaceBelow(groundOf(after), 550, 300)).toBeCloseTo(surfaceBelow(groundOf(s), 550, 300), 5);
    expect(after.carves.some((h) => h.shape === 'fall')).toBe(true);
    // The rig that stood there went down with it.
    expect(after.rigs[0]).toMatchObject({ alive: false, out: { how: 'fall' } });
    expect(Array.from(groundOf({ ...after, carves: [...after.carves] }).mat)).toEqual(Array.from(c.world.terrain!.mat));
  });
});

describe('the end of a match', () => {
  it('comes after the last round at the latest: the best Core wins', () => {
    const s = createMatch({ map: 'longgorge', seed: 5, seats: 3 });
    s.round = LAST_ROUND;
    s.ruin = { kind: 'none', left: 0, right: 99999, floor: 99999, next: { left: 0, right: 99999, floor: 99999 } };
    s.rigs[0]!.core = 0.5;
    s.rigs[1]!.core = 0.7;
    s.rigs[2]!.core = 0.6;
    expect(fight(s, [null, null, null]).after).toMatchObject({ over: true, winner: 1 });
  });
});
