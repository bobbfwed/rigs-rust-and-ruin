import { describe, expect, it } from 'vitest';
import { GAME_MAPS, PARTS, applyBuild, createMatch, finishCombat, partIndex, startCombat, stepCombat, whereabouts } from '../../sim/index';
import type { MatchState } from '../../sim/index';
import { groundOf } from '../../sim/ground';
import { CHARACTERS } from '../drawings';
import { RUN_UP, hopTo } from '../pilot';
import { botPlan, characterOf } from '../plan';
import { floorsOf, reachFrom, wayTo } from '../ways';

function round(s: MatchState): MatchState {
  const c = startCombat(s, s.rigs.map((r) => (r.alive ? botPlan(s, r.seat, 'medium') : null)));
  while (!c.done) stepCombat(c);
  return finishCombat(c);
}

describe('characters', () => {
  it('are drawn from the seed: all different as long as there are enough, and the same all through a match', () => {
    for (let seed = 1; seed < 20; seed++) {
      const seven = Array.from({ length: 7 }, (_, seat) => characterOf(seed, seat));
      expect(new Set(seven).size).toBe(CHARACTERS.length);
      expect(characterOf(seed, 7)).not.toBe(characterOf(seed, 0));
    }
  });
});

describe('ways', () => {
  it('lead from every start of every map to the last safe area', () => {
    for (const map of GAME_MAPS) {
      const s = createMatch({ map: map.id, seed: 7, seats: 8 });
      const last = map.ruinPlan![map.ruinPlan!.length - 1]!;
      const jets = { mass: 500, facing: [] };
      for (const r of s.rigs) {
        const reach = reachFrom(groundOf(s), r.x, r.y + 30, { tall: 90, half: 50, drop: 260, hop: (dx, up) => hopTo(dx, -up, 1, RUN_UP, jets, 100) !== null });
        const f = floorsOf(groundOf(s));
        let best = -1;
        for (let n = 0; n < f.x.length; n++) if (f.x[n]! > last.left + 100 && f.x[n]! < last.right - 100 && f.y[n]! < last.floor - 100 && (best < 0 || reach.cost[n]! < reach.cost[best]!)) best = n;
        const way = wayTo(reach, best);
        expect(way, `${map.id} from ${r.x},${r.y}`).not.toBeNull();
        expect(way!.x[0]!).toBeGreaterThan(r.x - 60);
        expect(way!.x[0]!).toBeLessThan(r.x + 60);
      }
    }
  });
});

describe('hopTo', () => {
  it('finds a hop over a gap of 200, none over one of 500, and lower ones for the heavy', () => {
    const light = { mass: 400, facing: [] };
    const over = hopTo(200, 0, 1, 120, light, 100)!;
    expect(over.angle).toBeLessThan(90);
    expect(hopTo(-200, 0, -1, -120, light, 100)!.angle).toBeGreaterThan(90);
    expect(hopTo(500, 0, 1, 120, light, 100)).toBeNull();
    expect(hopTo(200, 0, 1, 120, light, 30)).toBeNull();
    expect(hopTo(60, -50, 1, 100, light, 100)).not.toBeNull();
    expect(hopTo(60, -50, 1, 100, { mass: 2500, facing: [] }, 100)).toBeNull();
  });
});

describe('a bot at work', () => {
  it('shoots with most of its weapons once somebody is near, and gets bigger', () => {
    let near = 0;
    let shots = 0;
    for (const [map, seed] of [['terraces', 4]] as const) {
      let s = createMatch({ map, seed, seats: 8 });
      const first = s.rigs[0]!.beams.length;
      for (let r = 1; r <= 4 && !s.over; r++) {
        for (const rig of s.rigs) {
          const close = whereabouts(s, rig.seat).some((k) => k.now && Math.abs(k.x - rig.x) < 900 && Math.abs(k.y - rig.y) < 300);
          if (!rig.alive || !close) continue;
          const plan = botPlan(s, rig.seat, 'hard');
          const built = applyBuild(s, rig.seat, plan.build);
          const guns = built.ok ? built.value.parts.filter((p) => PARTS[partIndex(p.kind)]!.shell) : [];
          near += guns.length;
          shots += guns.filter((g) => plan.orders.some((o) => o.t === 'fire' && o.part === g.at)).length;
        }
        s = round(s);
      }
      const left = s.rigs.filter((r) => r.alive);
      expect(Math.max(...left.map((r) => r.beams.length))).toBeGreaterThan(first + 10);
    }
    expect(near).toBeGreaterThan(8);
    expect(shots / near).toBeGreaterThan(0.6);
  }, 60000);
});
