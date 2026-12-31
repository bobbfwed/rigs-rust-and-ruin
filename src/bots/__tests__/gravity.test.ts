// Computer players under another gravity: what they build, whom they hit, how they get about and how they land.
import { describe, expect, it } from 'vitest';
import { GRAVITIES, GRAVITY, applyBuild, createMatch, finishCombat, flightOf, giveLive, pullOf, restLoads, startCombat, stepCombat } from '../../sim/index';
import type { Combat, MatchState } from '../../sim/index';
import { grounded } from '../../sim/physics';
import { isFlier } from '../drawings';
import { LiveBot } from '../live';
import { botPlan } from '../plan';

const OTHER = GRAVITIES.filter((g) => g.id !== 'normal').map((g) => g.id);

/** A match in which everybody has built for some rounds without a fight. */
function grown(s: MatchState, rounds: number, each?: (s: MatchState) => void): MatchState {
  for (let r = 1; r <= rounds; r++) {
    const now = { ...s, round: r };
    s = { ...now, rigs: s.rigs.map((rig, i) => { const b = applyBuild(now, i, botPlan(now, i, 'medium').build); expect(b.ok).toBe(true); return b.ok ? b.value : rig; }) };
    each?.(s);
    if (r < rounds) s = { ...s, rigs: s.rigs.map((rig) => ({ ...rig, credits: rig.credits + 420 })) };
  }
  return s;
}
function battle(s: MatchState, each?: (c: Combat) => void): { c: Combat; after: MatchState } {
  const c = startCombat(s, s.rigs.map((r) => (r.alive ? botPlan(s, r.seat, 'medium') : null)));
  const bots = s.rigs.map((r) => new LiveBot(r.seat, 'medium'));
  while (!c.done) {
    for (const b of bots) for (const act of b.think(c)) giveLive(c, { tick: c.tick, seat: b.seat, act });
    stepCombat(c);
    each?.(c);
  }
  return { c, after: finishCombat(c) };
}

describe('computer players under another gravity', () => {
  it('build frames that carry themselves in this round and the next, and thrusters enough to fly or none', () => {
    for (const gravity of OTHER) {
      grown(createMatch({ map: 'terraces', seed: 4, seats: 5, live: true, gravity }), 8, (now) => {
        const pull = Math.max(pullOf(now), pullOf(now, now.round + 1));
        for (const r of now.rigs) {
          const rest = restLoads(r, GRAVITY * pull);
          expect(rest.stable && Math.max(...rest.load) < 1, `${gravity}, round ${now.round}, seat ${r.seat}`).toBe(true);
          if (!isFlier(now, r.seat) || !r.parts.some((p) => p.kind === 'thruster')) continue;
          const f = flightOf(r, pull);
          expect(f.lift / f.mass, `${gravity}, round ${now.round}`).toBeGreaterThan(1.2);
        }
      });
    }
  }, 120000);

  it('get about, hit each other, and do not break by themselves', () => {
    for (const gravity of OTHER) {
      const s = grown(createMatch({ map: 'quarry', seed: 6, seats: 4, live: true, gravity }), 4);
      let air = 0;
      const { c, after } = battle(s, (b) => { for (const r of b.rigOf) if (r >= 0 && !grounded(b.world, r)) air++; });
      expect(c.runs.filter((r) => r.furthest > 200).length, gravity).toBeGreaterThanOrEqual(2);
      expect(air, gravity).toBeGreaterThan(0);
      expect(after.rigs.reduce((n, r) => n + r.damageDealt, 0), gravity).toBeGreaterThan(100);
      for (const r of after.rigs) if (!r.alive) expect(r.out?.how, `${gravity} seat ${r.seat}`).not.toBe('crash');
    }
  }, 120000);
});
