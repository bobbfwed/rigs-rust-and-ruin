// The battle as it is drawn with the own rig ahead of it: everything is told exactly once, no shell is there twice, what was wrong
// glides to where it belongs, and the real battle is never touched.

import { describe, expect, it } from 'vitest';
import { LiveBot } from '../../../bots/live';
import { SHELLS, aheadOf, createMatch, giveLive, startCombat, stepAhead, stepCombat, takeOver } from '../../../sim/index';
import type { Combat, LiveAct, MatchState } from '../../../sim/index';
import { EV, EV_STRIDE, hashWorld } from '../../../sim/physics';
import type { World } from '../../../sim/physics';
import { Shown } from '../shown';

const LEAD = 30;
type Act = [number, LiveAct];
const count = (w: World, kind: number, rig: number): number => { let n = 0; for (let i = 0; i < w.nev; i++) if (w.events[i * EV_STRIDE] === kind && w.events[i * EV_STRIDE + 3] === rig) n++; return n; };
const core = (w: World, r: number): [number, number] => [w.jx[w.rigCore[r]!]!, w.jy[w.rigCore[r]!]!];

/** Plays a battle as a page does it: the own rig LEAD ticks ahead, its acts reaching the battle when their tick comes (`lose`: those that never do). */
function play(s: MatchState, acts: readonly Act[], ticks: number, o: { bots?: boolean; lose?: (a: Act) => boolean; each?: (shown: Shown, real: Combat, mine: Combat, t: number) => void; real?: (real: Combat) => void } = {}): { shown: Shown; real: Combat; mine: Combat } {
  const real = startCombat(s, []), shown = new Shown(real, 0), mine = aheadOf(real, 0)!, bots = o.bots ? s.rigs.slice(1).map((_, i) => new LiveBot(i + 1, 'hard')) : [];
  const ahead = (t: number, again: boolean): void => {
    for (const a of acts) if (a[0] === mine.tick && !(again && o.lose?.(a) && t > a[0])) giveLive(mine, { tick: a[0], seat: 0, act: a[1] });
    stepAhead(mine);
  };
  while (mine.tick < LEAD) ahead(0, false);
  shown.begin(mine);
  for (let t = 0; t < ticks && !real.done && real.world.rigAlive[0] !== 0; t++) {
    for (const a of acts) if (a[0] === t && !o.lose?.(a)) giveLive(real, { tick: t, seat: 0, act: a[1] });
    bots.forEach((b, i) => { for (const act of b.think(real)) giveLive(real, { tick: t, seat: i + 1, act }); });
    stepCombat(real);
    o.real?.(real);
    shown.take();
    if (real.world.rigAlive[0] === 0) break;
    if (t % 3 === 2) {
      const to = mine.tick;
      takeOver(mine, real);
      shown.back();
      // (What was lost the host has said by then: it is not done again.)
      while (mine.tick < to) { ahead(t, true); shown.refired(mine); }
      shown.again(mine);
    }
    ahead(t, false);
    shown.fired();
    shown.tick();
    o.each?.(shown, real, mine, t);
  }
  return { shown, real, mine };
}
const match = (map = 'terraces', seats = 2, seed = 5): MatchState => createMatch({ map, seed, seats, live: true });
const gun = (s: MatchState): number => s.rigs[0]!.parts.find(p => SHELLS.some(q => q.id === p.kind) || p.kind === 'scatter')!.at;

describe('the battle as it is shown, with the own rig ahead', () => {
  it('shows a shot in the very next tick, and never two shells for one', () => {
    const s = match(), part = gun(s), acts: Act[] = [[40, { t: 'fire', part, angle: 50, power: 80 }], [420, { t: 'fire', part, angle: 80, power: 60 }]];
    const ids = new Set<number>(), firstAt: number[] = [];
    let most = 0, last: [number, number] | null = null, farthest = 0;
    const { real } = play(s, acts, 700, { each: ({ view: { world: w } }, _, mine) => {
      let n = 0;
      for (let i = 0; i < w.ns; i++) if (w.shLive[i] !== 0 && w.shOwner[i] === 0) {
        n++;
        if (!ids.has(w.shId[i]!)) { ids.add(w.shId[i]!); firstAt.push(mine.tick); last = null; }
        // No jump on its way, also not where the real one takes over.
        if (last) farthest = Math.max(farthest, Math.hypot(w.shX[i]! - last[0], w.shY[i]! - last[1]));
        last = [w.shX[i]!, w.shY[i]!];
      }
      most = Math.max(most, n);
    } });
    expect(real.world.shSerial).toBe(2);
    expect(ids.size).toBe(2);
    expect(firstAt).toEqual([41, 421]);
    expect(most).toBe(1);
    expect(farthest).toBeLessThan(840 / 60 * 1.6);
  });

  it('a shot that did not count disappears, and the next one is shown as a new one', () => {
    const s = match(), part = gun(s), lost: Act = [40, { t: 'fire', part, angle: 50, power: 80 }], ids = new Set<number>();
    let after = 0;
    const { shown } = play(s, [lost, [220, { t: 'fire', part, angle: 50, power: 80 }]], 420, { lose: a => a === lost, each: ({ view: { world: w } }, real, _, t) => {
      for (let i = 0; i < w.ns; i++) if (w.shLive[i] !== 0) { ids.add(w.shId[i]!); if (real.tick > 50 && t < 185) after++; }
    } });
    expect(ids.size).toBe(2);
    expect(after).toBe(0);
    expect(shown.view.world.shSerial).toBe(2);
  });

  it('tells landings, snapped beams, lost parts and the Core thrown out once each, in a battle with bots', () => {
    for (const seed of [3, 4, 5, 6]) {
      const s = match('gorge', 3, seed), kinds = [EV.SNAP, EV.PART_LOST, EV.CORE_OUT] as const, told = kinds.map(() => 0), really = kinds.map(() => 0);
      const acts: Act[] = [];
      for (let t = 20; t < 900; t += 60) acts.push([t, { t: 'drive', dir: t % 240 < 120 ? 1 : -1 }], [t + 25, { t: 'hop', angle: 70, power: 90 }]);
      acts.push([900, { t: 'eject', angle: 85 }]);
      let others = 0, otherTold = 0;
      const { real } = play(s, acts, 1100, { bots: true,
        real: c => { kinds.forEach((k, i) => { really[i] = really[i]! + count(c.world, k, 0); }); for (const r of [1, 2]) others += count(c.world, EV.SNAP, r); },
        each: ({ view: { world: w } }) => { kinds.forEach((k, i) => { told[i] = told[i]! + count(w, k, 0); }); for (const r of [1, 2]) otherTold += count(w, EV.SNAP, r); } });
      // (What happened in the last tick of a rig that was destroyed comes with the next picture.)
      if (real.world.rigAlive[0] !== 0) {
        expect(told[2], `seed ${seed}`).toBe(really[2]);
        // A beam that snapped only in the rig ahead is told although it holds in the end; that must stay rare.
        expect(Math.abs(told[0]! - really[0]!), `seed ${seed}: ${told[0]} told, ${really[0]} snapped`).toBeLessThanOrEqual(Math.max(2, really[0]! * 0.1));
        expect(Math.abs(told[1]! - really[1]!)).toBeLessThanOrEqual(1);
        expect(otherTold).toBe(others);
      }
    }
  });

  it('glides to where it belongs, and is exactly there in the end', () => {
    const s = match(), lost: Act = [60, { t: 'drive', dir: 1 }];
    let worst = 0, before: [number, number] | null = null;
    const { shown, real } = play(s, [lost], 420, { lose: a => a === lost, each: ({ view: { world: w } }) => { const at = core(w, 0); if (before) worst = Math.max(worst, Math.hypot(at[0] - before[0], at[1] - before[1])); before = at; } });
    expect(worst).toBeLessThan(12);
    const a = core(shown.view.world, 0), b = core(real.world, 0);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.5);
    shown.end();
    for (let i = 0; i < 90 && shown.gliding; i++) shown.tick();
    expect(shown.gliding).toBe(false);
  });

  it('draws the others where the real battle has them, and leaves that as it is', () => {
    const acts: Act[] = [[20, { t: 'drive', dir: 1 }], [150, { t: 'hop', angle: 60, power: 100 }]];
    const { shown, real } = play(match('quarry', 4, 8), acts, 400, { bots: true }), w = shown.view.world;
    for (let r = 1; r < 4; r++) for (let j = real.world.rigJ0[r]!; j < real.world.rigJ1[r]!; j++) expect(w.jx[j]).toBe(real.world.jx[j]);
    const alone = startCombat(match('quarry', 4, 8), []), bots = [1, 2, 3].map(q => new LiveBot(q, 'hard'));
    for (let t = 0; t < real.tick; t++) { for (const [at, act] of acts) if (at === t) giveLive(alone, { tick: t, seat: 0, act }); bots.forEach((b, i) => { for (const act of b.think(alone)) giveLive(alone, { tick: t, seat: i + 1, act }); }); stepCombat(alone); }
    expect(hashWorld(real.world)).toBe(hashWorld(alone.world));
  });
});
