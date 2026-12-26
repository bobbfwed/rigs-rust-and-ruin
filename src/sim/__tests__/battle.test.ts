import { describe, expect, it } from 'vitest';
import {
  CALM_TICKS, COMBAT_TICKS, CORE_HIT_MOST, CORE_TOUGH, CRATE_WORTH, SURGE_COST, aimPath, combatDone, finishCombat, giveLive, hashState, jointKey as k, rehearse, startCombat, stepCombat,
} from '../index';
import type { BuildOp, Combat, MatchState, Order } from '../index';
import { shellIndex } from '../constants';
import { EV, explodeAt, launch } from '../physics';
import { built, eventsOf, fight, flatMatch, orders, plan } from './matchHelpers';

const GUN = k(0, -5);
const fire = (at: number, angle = 40, power = 60): Order => ({ t: 'fire', at, part: GUN, angle, power });
const steel = (ax: number, ay: number, bx: number, by: number): BuildOp => ({ t: 'beam', a: k(ax, ay), b: k(bx, by), mat: 'steel' });
const coreX = (c: Combat, seat: number): number => c.world.jx[c.world.rigCore[c.rigOf[seat]!]!]!;
const coreY = (c: Combat, seat: number): number => c.world.jy[c.world.rigCore[c.rigOf[seat]!]!]!;

/** Counts the shells fired in a battle. */
function shots(s: MatchState, plans: Parameters<typeof fight>[1], each?: (c: Combat) => void): number {
  let n = 0;
  let had = 0;
  fight(s, plans, (c) => {
    const now = c.world.ns;
    if (now > had) n += now - had;
    had = now;
    each?.(c);
  });
  return n;
}

describe('orders in a battle', () => {
  it('drive the rig, for as long as the bar lasts', () => {
    const { after } = fight(flatMatch(), [orders({ t: 'drive', at: 60, len: 90, dir: 1 }), null]);
    expect(after.rigs[0]!.x).toBeGreaterThan(250);
    expect(after.rigs[0]!.x).toBeLessThan(420);
    expect(Math.abs(after.rigs[1]!.x - 550)).toBeLessThan(5);
  });

  it('hop, and fire when their time has come', () => {
    let top = 1e9;
    let first = -1;
    const n = shots(flatMatch(), [orders({ t: 'hop', at: 30, angle: 90, power: 100 }, fire(200)), null], (c) => {
      top = Math.min(top, coreY(c, 0));
      if (first < 0 && c.world.ns > 0) first = c.tick;
    });
    expect(top).toBeLessThan(flatMatch().rigs[0]!.y - 40);
    expect(first).toBe(201);
    expect(n).toBe(1);
  });

  it('do nothing for a gun that has been shot off or switched off by an EMP shell', () => {
    const s = flatMatch([150, 550], 3);
    s.rigs[1]!.parts.push({ at: k(2, -4), kind: 'emp', facing: 140, wear: 0 });
    const plans = [orders(fire(100)), null];
    expect(shots(s, plans)).toBe(1);
    // An EMP shell set off on top of the gun first.
    const c = startCombat(s, plans);
    while (!c.done) {
      if (c.tick === 20) launch(c.world, shellIndex('emp'), s.rigs[0]!.x, s.rigs[0]!.y - 120, 0, 300, 1, 0);
      stepCombat(c);
      if (c.tick > 80) expect(c.world.ns).toBe(0);
    }
    expect(Math.max(...c.offUntil)).toBeGreaterThan(300);
  });

  it('eject the Core out of its cradle; it gets a new one after the battle', () => {
    const { c, after } = fight(flatMatch(), [orders({ t: 'brace', at: 0, len: 100 }), null], (b) => { if (b.tick === 60) giveLive(b, { tick: 60, seat: 0, act: { t: 'eject', angle: 80 } }); });
    expect(c.world.rigOut[c.rigOf[0]!]).toBe(1);
    const rig = after.rigs[0]!;
    expect(rig).toMatchObject({ alive: true, beams: [], parts: [] });
    // And it can be built on again at once.
    expect(built(after, 0, [steel(0, -2, 0, -6)]).beams).toHaveLength(1);
  });

  it('an overcharged Core fires a strong beam and pays for it itself', () => {
    const s = flatMatch([150, 450], 4);
    s.rigs[1]!.y = s.rigs[0]!.y;
    let surged = 0;
    const { after } = fight(s, [orders({ t: 'overcharge', at: 60, angle: 0 }), null], (c) => { surged += eventsOf(c, EV.SURGE).length; });
    expect(surged).toBe(1);
    expect(after.rigs[0]!.core).toBeCloseTo(1 - SURGE_COST / CORE_TOUGH, 2);
    expect(after.rigs[0]!.damageDealt).toBeGreaterThan(80);
  });
});

describe('defences', () => {
  /** A rig with a dome or a flak gun on its roof, and cannon shells coming down on it. */
  function under(kind: 'dome' | 'flak', on: boolean): { events: number; core: number; dealt: number } {
    const s = flatMatch([150, 550], 3);
    s.rigs[1]!.parts = s.rigs[1]!.parts.filter((p) => p.at !== GUN);
    s.rigs[1]!.parts.push({ at: GUN, kind, facing: 90, wear: 0 });
    const x = s.rigs[1]!.x;
    const y = s.rigs[1]!.y;
    // (Braced all the time, so that the battle does not end early.)
    const c = startCombat(s, [orders({ t: 'brace', at: 0, len: 500 }), orders(...(on ? [{ t: 'guard', at: 10, len: 400, part: GUN } as const] : []))]);
    let events = 0;
    while (!c.done && c.tick < 400) {
      if (c.tick === 60 || c.tick === 120) launch(c.world, shellIndex('cannon'), x, y - 350, 0, 300, c.rigOf[0]!, 0);
      stepCombat(c);
      events += eventsOf(c, kind === 'dome' ? EV.SHIELD : EV.FLAK).length;
    }
    return { events, core: c.world.rigHp[c.rigOf[1]!]!, dealt: c.world.rigDealt[c.rigOf[0]!]! };
  }
  for (const kind of ['dome', 'flak'] as const) {
    it(`a ${kind} stops shells while it is on, and not otherwise`, () => {
      const off = under(kind, false);
      const on = under(kind, true);
      expect(off.events).toBe(0);
      expect(off.dealt).toBeGreaterThan(20);
      expect(on.events).toBeGreaterThan(1);
      expect(on.dealt).toBeLessThan(off.dealt / 4);
    });
  }

  it('a repair bay mends what is near it after the battle', () => {
    const s = flatMatch([150, 550], 3);
    for (const b of s.rigs[0]!.beams) b.wear = 0.5;
    for (const b of s.rigs[1]!.beams) b.wear = 0.5;
    s.rigs[0]!.parts.push({ at: k(2, -4), kind: 'repair', facing: 0, wear: 0 });
    const { after } = fight(s, [null, null]);
    expect(Math.max(...after.rigs[0]!.beams.map((b) => b.wear))).toBeLessThan(0.2);
    expect(Math.min(...after.rigs[1]!.beams.map((b) => b.wear))).toBeGreaterThan(0.45);
  });
});

describe('the length of a battle', () => {
  it('is short when nobody does anything, and never more than twenty seconds and the calm after', () => {
    const idle = fight(flatMatch(), [null, null]).c;
    expect(idle.tick).toBeLessThan(200);
    const long = fight(flatMatch(), [orders({ t: 'drive', at: 1100, len: 100, dir: 1 }, fire(1190, 90, 100)), null]).c;
    expect(long.tick).toBeGreaterThan(1200);
    expect(long.tick).toBeLessThanOrEqual(COMBAT_TICKS + CALM_TICKS);
  });

  it('does not end while a rig hangs at the top of a jump', () => {
    for (const power of [40, 70, 100]) {
      let lift = 0;
      let last = 0;
      const start = fight(flatMatch(), [null, null]).after.rigs[0]!.y;
      fight(flatMatch(), [orders({ t: 'hop', at: 60, angle: 90, power }), null], (c) => {
        last = start - coreY(c, 0);
        lift = Math.max(lift, last);
      });
      expect(lift).toBeGreaterThan(5);
      expect(last).toBeLessThan(3);
    }
  });

  it('ends soon after only one Core is left', () => {
    const s = flatMatch([150, 550], 4);
    s.rigs[1]!.core = 0.01;
    s.rigs[1]!.beams = [];
    s.rigs[1]!.parts = [];
    const c = startCombat(s, [orders(fire(1000)), null]);
    while (!combatDone(c)) {
      if (c.tick === 60) launch(c.world, shellIndex('mortar'), s.rigs[1]!.x, s.rigs[1]!.y - 200, 0, 300, c.rigOf[0]!, 0);
      stepCombat(c);
    }
    expect(c.tick).toBeLessThan(400);
    expect(finishCombat(c)).toMatchObject({ over: true, winner: 0 });
  });
});

describe('crates', () => {
  it('go to the first rig that comes up to them, as money after the battle', () => {
    const s = flatMatch();
    s.crates = [{ x: 330, y: 670, worth: CRATE_WORTH }, { x: 2200, y: 670, worth: CRATE_WORTH }];
    let taken = 0;
    const { after } = fight(s, [orders({ t: 'drive', at: 10, len: 110, dir: 1 }), null], (c) => { taken += eventsOf(c, EV.CRATE).length; });
    expect(taken).toBe(1);
    expect(after.crates).toMatchObject([{ x: 2200 }]);
    expect(after.rigs[0]!.earned!.crates).toBe(CRATE_WORTH);
    const e = after.rigs[0]!.earned!;
    expect(after.rigs[0]!.credits).toBe(600 + e.base + e.balance + e.damage + e.scrap + e.crates);
  });
});

describe('planning ahead', () => {
  it('a rehearsal shows where the rig will really be, if nobody is in the way', () => {
    const s = flatMatch([150, 1000]);
    const p = orders({ t: 'drive', at: 30, len: 100, dir: 1 }, { t: 'hop', at: 200, angle: 60, power: 80 });
    const run = rehearse(s, 0, p)!;
    fight(s, [p, null], (c) => {
      if (c.tick > run.ticks) return;
      expect(run.x[c.tick]).toBe(Math.fround(coreX(c, 0)));
      expect(run.y[c.tick]).toBe(Math.fround(coreY(c, 0)));
    });
    expect(run.alive).toBe(true);
  });

  it('the aiming path is the path the shell flies, also from a rig that has moved, with wind', () => {
    const s = flatMatch([150, 2000]);
    s.wind = 60;
    const p = orders({ t: 'drive', at: 30, len: 60, dir: 1 }, fire(300, 50, 70));
    const path = aimPath(s, 0, p, { part: GUN, at: 300, angle: 50, power: 70 }, rehearse(s, 0, p))!;
    expect(path.points.length).toBeGreaterThan(100);
    let worst = 0;
    let seen = 0;
    fight(s, [p, null], (c) => {
      const w = c.world;
      const i = c.tick - 300;
      if (i < 1 || w.ns === 0 || 2 * i + 1 >= path.points.length - 2) return;
      seen++;
      worst = Math.max(worst, Math.abs(w.shX[0]! - path.points[2 * i]!) + Math.abs(w.shY[0]! - path.points[2 * i + 1]!));
    });
    expect(seen).toBeGreaterThan(50);
    expect(worst).toBeLessThan(3);
  });
});

describe('the same battle', () => {
  it('ends the same every time, also from a state that has been through JSON', () => {
    const s = flatMatch([150, 550], 4, 2000);
    const plans = [plan([steel(0, -5, 4, -9)], { t: 'drive', at: 30, len: 60, dir: 1 }, fire(200), fire(440)), orders(fire(100, 140, 50))];
    const text = JSON.stringify([s, plans]);
    const a = hashState(fight(s, plans).after);
    const [s2, plans2] = JSON.parse(text) as [MatchState, typeof plans];
    expect(JSON.stringify([s, plans])).toBe(text);
    expect(hashState(fight(s2, plans2).after)).toBe(a);
    expect(hashState(fight(s, [plans[0]!, null]).after)).not.toBe(a);
  });
});

describe('what a Core can take in one battle', () => {
  /** What each of many shells that go off right beside a bare Core takes of it. */
  const losses = (round: number, live: boolean, seats: number): number[] => {
    const s = flatMatch([150, 550, 900].slice(0, seats), round);
    if (live) s.live = true;
    const c = startCombat(s, s.rigs.map(() => null));
    const w = c.world;
    const r = c.rigOf[1]!;
    const core = w.rigCore[r]!;
    const lost: number[] = [];
    while (c.tick < 1100 && w.rigAlive[r] !== 0) {
      const was = w.rigHp[r]!;
      if (c.tick % 2 === 1) explodeAt(w, w.jx[core]! + 14, w.jy[core]!, shellIndex('cannon'), c.rigOf[0]!);
      stepCombat(c);
      if (w.rigHp[r]! < was && w.rigAlive[r] !== 0) lost.push(was - w.rigHp[r]!);
    }
    expect(w.rigAlive[r], 'it can be lost in one battle').toBe(0);
    return lost;
  };

  it('every hit takes something, less and less, and no hit more than its share', () => {
    expect(Math.max(...losses(5, false, 2))).toBeLessThanOrEqual(CORE_HIT_MOST + 1e-9);
    // (In a live battle one hit is less, so there are more of them.)
    const lost = losses(5, true, 2);
    expect(lost.length).toBeGreaterThan(10);
    expect(Math.min(...lost)).toBeGreaterThan(0.002);
    const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
    const third = Math.floor(lost.length / 3);
    expect(mean(lost.slice(-third))).toBeLessThan(mean(lost.slice(0, third)) * 0.6);
  });

  it('is the same in every round and for any number of players', () => {
    for (const live of [false, true]) {
      const first = losses(1, live, 2);
      // (Later the broken pieces lie about differently.)
      expect(losses(9, live, 2).slice(0, 8)).toEqual(first.slice(0, 8));
      // (The other rigs stand elsewhere, so the shells meet the same Core.)
      expect(losses(3, live, 3).slice(0, 3)).toEqual(first.slice(0, 3));
    }
  });
});
