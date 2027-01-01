// The own rig ahead of the battle (ahead.ts): as long as nobody else meddles it has to do exactly what the real battle does later,
// whatever the moment at which it was taken out of it; and it must never leave a trace in the real battle.
import { describe, expect, it } from 'vitest';
import { LiveBot } from '../../bots/live';
import { aheadOf, createMatch, giveLive, rigMark, shellWay, startCombat, stepAhead, stepCombat, takeOver } from '../index';
import type { Combat, LiveAct, MatchState } from '../index';
import { hashWorld } from '../physics';

const GEARS = ['gyro', 'jets', 'legs'] as const;
type Act = [number, LiveAct];
/** A busy pair of hands: the same for the same number. */
function hands(s: MatchState, seat: number, n: number, ticks: number): Act[] {
  const guns = s.rigs[seat]!.parts.filter((p) => p.kind === 'cannon' || p.kind === 'mortar' || p.kind === 'scatter').map((p) => p.at), out: Act[] = [];
  let r = n * 7919 + 13;
  const next = (m: number): number => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return (r >>> 8) % m; };
  for (let t = 5; t < ticks; t += 3 + next(25)) {
    const k = next(8);
    out.push([t, k < 3 ? { t: 'drive', dir: (next(3) - 1) as -1 | 0 | 1 } : k === 3 ? { t: 'hop', angle: 60 + next(60), power: 50 + next(50), spin: next(60) - 30 }
      : k === 4 ? { t: 'lean', to: next(3) === 0 ? null : next(70) - 35 } : k === 5 ? { t: 'brace', on: next(2) === 0 } : k === 6 ? { t: 'level', on: next(2) === 0 }
        : { t: 'fire', part: guns[next(Math.max(1, guns.length))] ?? 0, angle: next(180), power: 40 + next(60) }]);
  }
  return out;
}

describe('the own rig ahead of the battle', () => {
  it('does what the real battle does later, taken out at any moment', () => {
    let apart = 0;
    for (const map of ['terraces', 'quarry']) for (let seat = 0; seat < 3; seat++) {
      const s = createMatch({ map, seed: 5 + seat, seats: 3, live: true });
      s.rigs[seat]!.gear = GEARS[seat]!;
      const acts = hands(s, seat, seat + 1, 600), real = startCombat(s, []), lead = 17 + seat * 9;
      const c = aheadOf(real, seat)!, marks: number[] = [];
      let tookAt = 0;
      const give = (to: Combat, t: number): void => { for (const [at, act] of acts) if (at === t) giveLive(to, { tick: t, seat, act }); };
      const run = (to: number): void => { while (c.tick < to) { give(c, c.tick); stepAhead(c); marks[c.tick] = rigMark(c, seat); } };
      run(lead);
      for (let t = 0; t < 600; t++) {
        give(real, t);
        stepCombat(real);
        // (Its own shells make holes the one ahead learns of later: then it takes over, as on the page.)
        if (marks[t + 1] !== rigMark(real, seat)) { apart++; tookAt = t; takeOver(c, real); expect(rigMark(c, seat)).toBe(rigMark(real, seat)); }
        // Now and then for no reason: it must make no difference.
        else if (t % 97 === 50) { takeOver(c, real); const was = [...marks]; run(t + 1 + lead); for (let k = t + 2; k <= t + 1 + lead; k++) if (was[k] !== undefined) expect(marks[k], `${map} seat ${seat} tick ${k}`).toBe(was[k]); }
        run(t + 1 + lead);
      }
      expect(tookAt).toBeLessThan(600);
    }
    // 3600 ticks of driving, hopping and firing: only holes may make it differ.
    expect(apart).toBeLessThan(60);
  });

  it('changes nothing in the real battle', () => {
    const play = (withAhead: boolean): string => {
      const s = createMatch({ map: 'gorge', seed: 9, seats: 4, live: true }), real = startCombat(s, []), bots = [1, 2, 3].map((q) => new LiveBot(q, 'hard')), acts = hands(s, 0, 4, 900);
      const c = withAhead ? aheadOf(real, 0) : null;
      for (let t = 0; t < 900 && !real.done; t++) {
        for (const [at, act] of acts) if (at === t) giveLive(real, { tick: t, seat: 0, act });
        bots.forEach((b, i) => { for (const act of b.think(real)) giveLive(real, { tick: t, seat: i + 1, act }); });
        stepCombat(real);
        if (c && t % 7 === 0) { takeOver(c, real); for (let k = 0; k < 30; k++) { if (k % 9 === 0) giveLive(c, { tick: c.tick, seat: 0, act: { t: 'fire', part: s.rigs[0]!.parts.find((p) => p.kind === 'cannon')?.at ?? 0, angle: 270, power: 100 } }); stepAhead(c); } }
      }
      return hashWorld(real.world);
    };
    expect(play(true)).toBe(play(false));
  });

  it('throws the Core out and steers it the same way, in a planned battle too', () => {
    const s = createMatch({ map: 'terraces', seed: 3, seats: 2 }), real = startCombat(s, []);
    for (let t = 0; t < 40; t++) stepCombat(real);
    const c = aheadOf(real, 1)!, acts: Act[] = [[45, { t: 'eject', angle: 80 }], [60, { t: 'steer', x: 100 }], [150, { t: 'jump', angle: 70, power: 100 }], [200, { t: 'steer', x: -100 }]];
    const marks: number[] = [];
    while (c.tick < 300) { for (const [at, act] of acts) if (at === c.tick) giveLive(c, { tick: at, seat: 1, act }); stepAhead(c); marks[c.tick] = rigMark(c, 1); }
    while (real.tick < 300) { for (const [at, act] of acts) if (at === real.tick) giveLive(real, { tick: at, seat: 1, act }); stepCombat(real); expect(rigMark(real, 1), `tick ${real.tick}`).toBe(marks[real.tick]); }
  });

  it('knows the way of a shell as the physics flies it', () => {
    const s = createMatch({ map: 'quarry', seed: 3, seats: 2, live: true }), real = startCombat(s, []), c = aheadOf(real, 0)!, gun = s.rigs[0]!.parts.find((p) => p.kind === 'cannon' || p.kind === 'scatter')!;
    const act: LiveAct = { t: 'fire', part: gun.at, angle: 60, power: 70 };
    giveLive(c, { tick: 0, seat: 0, act }); giveLive(real, { tick: 0, seat: 0, act });
    stepAhead(c);
    const w = c.world;
    expect(w.ns).toBeGreaterThan(0);
    const way = shellWay(w, w.shKind[0]!, w.shX[0]!, w.shY[0]!, w.shVX[0]!, w.shVY[0]!, 40, () => false).points;
    for (let i = 1; i <= 30; i++) { stepCombat(real); if (real.world.shLive[0] === 0) break; expect(real.world.shX[0]).toBeCloseTo(way[i * 2]!, 6); expect(real.world.shY[0]).toBeCloseTo(way[i * 2 + 1]!, 6); }
  });
});
