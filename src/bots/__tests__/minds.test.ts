// The foes and friends of missions: each does what its mind says, by proper acts, and does the same again.
import { describe, expect, it } from 'vitest';
import { ANCHOR, DIRT, ROCK, createMatch, createMission, fuelNow, giveLive, hashState, jointKey as k, missionById, readLive, startCombat, stepCombat } from '../../sim/index';
import type { Combat, LiveAct, MapPiece, Mind, MissionDef, MissionResult, RigSpec } from '../../sim/index';
import { EV, EV_STRIDE, grounded, hashWorld, jointOf } from '../../sim/physics';
import { piece, slab } from '../../sim/pieces';
import { FLOOR, attempt, coreX, coreY, draft, drive } from '../../sim/__tests__/missionHelpers';
import { gameRules } from '../../session/gameRules';
import { runBattle } from '../../session/rules';
import { LiveBot } from '../live';
import { SeatPilot, mindFor } from '../minds';

const BUGGY: RigSpec = { mirror: true, beams: [[2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'steel']], parts: [[4, 3, 'wheel'], [0, -4, 'cannon', 90]] };
const BIRD: RigSpec = {
  mirror: true, beams: [[2, 0, 4, -1, 'steel'], [2, -2, 4, -1, 'steel'], [2, 2, 4, 3, 'steel'], [2, 0, 4, 3, 'steel'], [2, -2, 0, -4, 'steel'], [4, -1, 5, -3, 'steel'], [2, -2, 5, -3, 'steel']],
  parts: [[4, -1, 'thruster'], [5, -3, 'tank'], [0, -4, 'cannon', 90]],
};
type Foe = MissionDef['foes'][number];
const foe = (mind: Mind, x: number, more: Partial<Foe> = {}): Foe => ({ name: 'Foe', rig: BUGGY, x, y: 300, mind, hits: 5000, ...more });
const land = (w: number, ...pieces: MapPiece[]): MissionDef['map'] => ({ w, h: 1000, pieces: [...pieces, slab(ANCHOR, 0, w, 980, 20)] });
const flat = land(4000, slab(DIRT, 0, 4000, FLOOR, 400));

interface Seen { c: Combat; last: MissionResult; acts: { tick: number; act: LiveAct }[]; fired: number[]; x: number[] }
/** Lets the rig in seat 1 (and all after it) follow its mind, while the player does what the test says. */
function watch(part: Partial<MissionDef>, hands?: (c: Combat) => LiveAct[], each?: (c: Combat) => void): Seen {
  const def = draft({ map: flat, secs: 60, goal: { t: 'survive', secs: 59 }, hits: 5000, ...part });
  const s = createMission(def.id);
  const minds = def.foes.map((_, i) => mindFor(s, i + 1));
  const out: Omit<Seen, 'c' | 'last'> = { acts: [], fired: [], x: [] };
  const { c, last } = attempt(s, hands, [], (b) => { out.x[b.tick] = coreX(b, 1); each?.(b); }, (b) => minds.forEach((m, i) => {
    for (const act of m.think(b)) {
      expect(readLive(act)).toEqual(act);
      giveLive(b, { tick: b.tick, seat: i + 1, act });
      if (i > 0) continue;
      out.acts.push({ tick: b.tick, act });
      if (act.t === 'fire') out.fired.push(b.tick);
    }
  }));
  return { c, last, ...out };
}
const upright = (c: Combat, seat = 1): boolean => c.world.rigAlive[seat] === 1 && c.world.rigOut[seat] === 0;
/** The nearest that shells of a rig came to the Core of the player, shot by shot. */
function misses(part: Partial<MissionDef>, hands?: (c: Combat) => LiveAct[]): number[] {
  const near = new Map<number, number>();
  watch(part, hands, (c) => {
    const w = c.world;
    for (let e = 0; e < w.nev; e++) {
      const o = e * EV_STRIDE;
      if (w.events[o] !== EV.EXPLOSION || w.events[o + 5] !== 1) continue;
      const dx = w.events[o + 1]! - coreX(c), dy = w.events[o + 2]! - coreY(c);
      near.set(c.tick, Math.sqrt(dx * dx + dy * dy));
    }
  });
  return [...near.values()];
}

describe('idle and turret', () => {
  const turret = (range: number, slack: number, every: number): Mind => ({ t: 'turret', range, slack, every });

  it('idle does nothing at all, and the player has no mind', () => {
    const { acts, x } = watch({ foes: [foe({ t: 'idle' }, 700)], secs: 10, goal: { t: 'survive', secs: 9 } });
    expect(acts).toEqual([]);
    expect(Math.abs(x[500]! - x[60]!)).toBeLessThan(2);
    const s = createMission(draft().id);
    expect(mindFor(s, 0).think(startCombat(s, [null]))).toEqual([]);
  });

  it('a turret that stands crooked can have a rhythm of its own', () => {
    const hill = land(4000, slab(DIRT, 0, 4000, FLOOR, 400), piece(DIRT, [800, FLOOR, 1000, FLOOR - 70, 1300, FLOOR - 70, 1500, FLOOR], [800, FLOOR + 50, 1500, FLOOR + 50]));
    const gaps = (x: number): number => {
      const { fired } = watch({ map: hill, foes: [foe({ ...turret(1300, 4, 5), crooked: 2 } as Mind, x, { y: 200 })], secs: 30, goal: { t: 'survive', secs: 29 } });
      return (fired.at(-1)! - fired[0]!) / (fired.length - 1);
    };
    expect(gaps(1150)).toBeGreaterThanOrEqual(300);
    // (No faster than its gun loads.)
    expect(gaps(900)).toBeLessThanOrEqual(246);
  });

  it('a turret stands and shoots at whoever is in range, not more often than it may', () => {
    const { fired, x, c } = watch({ foes: [foe(turret(900, 4, 5), 900)] });
    expect(fired.length).toBeGreaterThanOrEqual(10);
    expect(fired[0]).toBeGreaterThanOrEqual(45);
    for (let i = 1; i < fired.length; i++) expect(fired[i]! - fired[i - 1]!).toBeGreaterThanOrEqual(300);
    expect(Math.abs(x[3000]! - x[60]!)).toBeLessThan(40);
    expect(upright(c)).toBe(true);
    expect(watch({ foes: [foe(turret(500, 4, 5), 900)] }).fired).toEqual([]);
  });

  it('it aims at where somebody stands, wind included, and errs by its slack', () => {
    const near = (slack: number, wind: number): number[] => misses({ wind, foes: [foe(turret(2000, slack, 4), 1100)] });
    for (const wind of [0, 60, -60]) {
      const l = near(0, wind);
      expect(l.length).toBeGreaterThan(8);
      expect(l.filter((d) => d < 60).length / l.length, `wind ${wind}`).toBeGreaterThan(0.75);
    }
    const wild = near(14, 0);
    expect(wild.filter((d) => d > 80).length / wild.length).toBeGreaterThan(0.4);
  });

  it('only with little slack does it aim ahead of somebody who moves', () => {
    const ride = (slack: number): number => {
      const l = misses({ rig: BUGGY, start: { x: 700, y: 500 }, foes: [foe(turret(3000, slack, 4), 3300, {})], secs: 20, goal: { t: 'survive', secs: 14 } }, drive(1));
      return l.reduce((a, b) => a + b, 0) / l.length;
    };
    expect(ride(2)).toBeGreaterThan(ride(0) + 100);
  });

  it('it does not waste shells on a wall that goes up to a roof, but shoots over one that does not', () => {
    const between = (roof: boolean): Partial<MissionDef> => ({ map: land(4000, slab(DIRT, 0, 4000, FLOOR, 400), slab(ROCK, 800, 860, FLOOR - 200, 220), ...(roof ? [slab(ROCK, 0, 2000, FLOOR - 220, 30)] : [])), foes: [foe(turret(2000, 0, 4), 1300, { y: 500 })] });
    expect(watch(between(true)).fired.length).toBe(0);
    expect(misses(between(false)).filter((d) => d < 70).length).toBeGreaterThan(6);
  });

  it('puts up its dome only while a shell comes', () => {
    const rig: RigSpec = { ...BUGGY, parts: [[4, 3, 'wheel'], [0, -4, 'dome', 180]] };
    const { acts } = watch({ rig: 'starter', foes: [foe(turret(900, 3, 3), 900, { rig })], secs: 15, goal: { t: 'survive', secs: 14 } }, (c) => (c.tick === 200 ? [{ t: 'fire', part: k(0, -5), angle: 45, power: 58 }] : []));
    expect(acts.filter((a) => a.act.t === 'guard').map((a) => (a.act as { on: boolean }).on)).toEqual([true, false]);
    expect(acts.find((a) => a.act.t === 'guard')!.tick).toBeGreaterThan(200);
  });
});

describe('on wheels', () => {
  const beat = (x0: number, x1: number): Mind => ({ t: 'patrol', x0, x1, range: 700, slack: 5, every: 3 });
  const turns = (x: readonly number[], lo: number, hi: number): number => { let n = 0, at = 0; for (const v of x) { if (v === undefined) continue; if (v < lo && at !== -1) { at = -1; n++; } if (v > hi && at !== 1) { at = 1; n++; } } return n; };

  it('a patrol goes to and fro over rough ground, and shoots at whoever comes near', () => {
    const map = land(4000, piece(DIRT, [0, 600, 900, 600, 1100, 560, 1300, 620, 1500, 550, 1700, 600, 4000, 600], [0, 1000, 4000, 1000], 10, 80));
    const { x, fired, c } = watch({ map, foes: [foe(beat(900, 1700), 1000)] });
    expect(turns(x, 960, 1640)).toBeGreaterThanOrEqual(6);
    expect(Math.min(...x.slice(1))).toBeGreaterThan(840);
    expect(Math.max(...x.slice(1))).toBeLessThan(1760);
    expect(fired.length).toBeGreaterThan(3);
    expect(upright(c)).toBe(true);
  });

  it('it turns round before a cliff and before a wall, also if its beat goes on behind them', () => {
    const canyon = land(4000, piece(DIRT, [0, 600, 1500, 600, 1502, 950, 2500, 950, 2502, 600, 4000, 600], [0, 1000, 4000, 1000], 6, 80));
    const edge = watch({ map: canyon, foes: [foe(beat(700, 2800), 900)] });
    expect(Math.max(...edge.x.slice(1))).toBeLessThan(1500);
    expect(turns(edge.x, 760, 1300)).toBeGreaterThanOrEqual(5);
    expect(upright(edge.c)).toBe(true);
    const wall = watch({ map: land(4000, slab(DIRT, 0, 4000, FLOOR, 400), slab(ROCK, 1500, 1700, FLOOR - 200, 220)), foes: [foe(beat(700, 2800), 900)] });
    expect(turns(wall.x, 760, 1300)).toBeGreaterThanOrEqual(3);
  });

  it('a traveller waits, sets off, gets over bumps and holes, stays where it was to go, and never drives over a cliff', () => {
    const go: Mind = { t: 'traveller', x: 2400, wait: 3 };
    const curbs = (h: number): MissionDef['map'] => land(4000, slab(DIRT, 0, 4000, FLOOR, 400), slab(ROCK, 1200, 1400, FLOOR - h, 60), slab(ROCK, 1700, 1720, FLOOR - h, 60));
    for (const h of [8, 16, 24, 40]) {
      const { x, acts, c } = watch({ map: curbs(h), foes: [foe(go, 900, { friend: true })] });
      expect(acts.find((a) => a.act.t === 'drive')!.tick, `${h}`).toBeGreaterThanOrEqual(180);
      expect(Math.abs(x[60 * 58]! - 2400), `${h}`).toBeLessThan(80);
      expect(acts.at(-1)!.tick, `${h}`).toBeLessThan(60 * 55);
      expect(upright(c)).toBe(true);
    }
    const cliff = watch({ map: land(4000, piece(DIRT, [0, 600, 1500, 600, 1502, 950, 4000, 950], [0, 1000, 4000, 1000], 6, 80)), foes: [foe(go, 900)] });
    expect(cliff.x[3000]!).toBeGreaterThan(1300);
    expect(cliff.x[3000]!).toBeLessThan(1500);
    // It stands there, and does not fidget.
    expect(cliff.acts.filter((a) => a.tick > 1200).length).toBeLessThan(4);
  });

  it('a traveller that keeps its distance stops behind the player, goes on when they do, and comes up to them at the end', () => {
    const go: Mind = { t: 'traveller', x: 2400, wait: 0, keeps: 300 };
    // The player (start at 300) stands in the way for ten seconds, then drives to where the other one is going.
    const { x, c } = watch({ map: land(4000, slab(DIRT, 0, 4000, FLOOR, 400)), start: { x: 900, y: 500 }, rig: BUGGY, foes: [foe(go, 300, { friend: true })], secs: 40, goal: { t: 'survive', secs: 39 } }, (b) => (b.tick === 600 ? [{ t: 'drive', dir: 1 }] : b.tick === 1260 ? [{ t: 'drive', dir: 0 }] : []));
    expect(Math.abs(x[590]! - 600)).toBeLessThan(60);
    expect(coreX(c)).toBeGreaterThan(2200);
    expect(x[2300]!).toBeGreaterThan(2200);
  });

  it('the friend of s2m08 gets into the box wherever in it the player stands, parked or with the feet in the ground', () => {
    const def = missionById('s2m08')!, { goal, foes } = def, friend = foes.find((f) => f.ward)!;
    if (goal.t !== 'escort') throw new Error('no escort');
    const { x, w } = goal.zone;
    for (const px of [x - 100, x + 5, x + 60, x + w / 2, x + w - 5]) for (const brace of [false, true]) {
      const { last } = watch({ map: def.map, goal, things: [], hits: 5000, rig: 'starter', start: { x: px, y: 640 }, foes: [{ ...friend, x: 2700 }], secs: 40 }, (c) => (brace && c.tick === 0 ? [{ t: 'brace', on: true }] : []));
      expect(last.won, `${px} ${brace}`).toBe(true);
      expect(last.ticks, `${px} ${brace}`).toBeLessThan(60 * 25);
    }
  });

  it('a chaser stays until it notices somebody, then comes near them and shoots', () => {
    const chase: Mind = { t: 'chaser', range: 900, slack: 5, every: 3 };
    const still = watch({ foes: [foe(chase, 1500)], secs: 15, goal: { t: 'survive', secs: 14 } });
    expect(Math.abs(still.x[800]! - still.x[60]!)).toBeLessThan(3);
    // The player drives up to it and away again: it follows.
    const { x, fired, c } = watch({ rig: BUGGY, foes: [foe(chase, 1500)], secs: 40, goal: { t: 'survive', secs: 39 } }, (b) => (b.tick === 0 ? [{ t: 'drive', dir: 1 }] : b.tick === 240 ? [{ t: 'drive', dir: -1 }] : b.tick === 420 ? [{ t: 'drive', dir: 0 }] : []));
    expect(x[2300]!).toBeLessThan(900);
    expect(Math.abs(x[2300]! - coreX(c))).toBeLessThan(330);
    expect(fired.length).toBeGreaterThan(5);
    // How near it comes the mission can say.
    const far = watch({ foes: [foe({ ...chase, range: 2000, near: 500 }, 1500)], secs: 15, goal: { t: 'survive', secs: 14 } });
    expect(Math.abs(far.x[800]! - coreX(far.c) - 500)).toBeLessThan(70);
  });

  it('a chaser that shoots only from near comes from as far off as any other, and holds its fire until then', () => {
    const from = (shoots?: number): number => {
      const { fired, x, c } = watch({ foes: [foe({ t: 'chaser', range: 3000, slack: 5, every: 3, ...(shoots === undefined ? {} : { shoots }) }, 2300)], secs: 25, goal: { t: 'survive', secs: 24 } });
      expect(x[600]!).toBeLessThan(1500);
      return Math.abs(x[fired[0]! - 1]! - coreX(c));
    };
    expect(from()).toBeGreaterThan(900);
    expect(from(500)).toBeLessThanOrEqual(505);
    expect(from(500)).toBeGreaterThan(350);
  });
});

describe('through the air', () => {
  const stops = [[900, 250], [1900, 250]] as const;
  const fly: Mind = { t: 'flier', stops, range: 800, slack: 5, every: 3 };

  it('a flier goes from stop to stop, over and over, comes down when its fuel runs short, and goes up again', () => {
    let air = 0, at = 0, downs = 0, was = false, low = Infinity;
    const { c, fired } = watch({ foes: [foe(fly, 1400, { rig: BIRD })] }, undefined, (b) => {
      const on = grounded(b.world, 1);
      if (!on) air++;
      if (on && !was && b.tick > 60) downs++;
      was = on;
      low = Math.min(low, fuelNow(b, 1));
      const [x, y] = stops[at % 2]!;
      if (Math.abs(coreX(b, 1) - x) < 90 && Math.abs(coreY(b, 1) - y) < 90) at++;
    });
    expect(upright(c)).toBe(true);
    expect(at).toBeGreaterThanOrEqual(3);
    expect(air / c.tick).toBeGreaterThan(0.3);
    expect(downs).toBeGreaterThan(0);
    expect(low).toBeLessThan(80);
    expect(fired.length).toBeGreaterThan(2);
  });

  it('one that is tireless stays up', () => {
    let air = 0, at = 0;
    const { c } = watch({ foes: [foe(fly, 1400, { rig: BIRD, tireless: true })] }, undefined, (b) => {
      if (!grounded(b.world, 1)) air++;
      const [x, y] = stops[at % 2]!;
      if (Math.abs(coreX(b, 1) - x) < 90 && Math.abs(coreY(b, 1) - y) < 90) at++;
    });
    expect(air / c.tick).toBeGreaterThan(0.95);
    expect(at).toBeGreaterThanOrEqual(6);
    expect(fuelNow(c, 1)).toBeGreaterThan(300);
  });

  /** Seconds that a tireless flier still has in the air after some of its parts are gone, and how often it was up again after that. */
  const without = (kind: 'tank' | 'cannon'): { down: number; ups: number; fired: number } => {
    const at = 8 * 60;
    let down = -1, ups = 0;
    const { fired } = watch({ foes: [foe({ ...fly, range: 2500 } as Mind, 1400, { rig: BIRD, tireless: true })] }, undefined, (b) => {
      const w = b.world;
      if (b.tick === at) for (const p of b.rigs[1]!.parts) if (p.kind === kind) w.jPart[jointOf(w, b.rigOf[1]!, p.at)] = -1;
      if (b.tick <= at) return;
      if (down < 0 && grounded(w, 1)) down = (b.tick - at) / 60;
      if (down >= 0 && coreY(b, 1) < 380) ups++;
    });
    return { down, ups, fired: fired.filter((t) => t > at + 60).length };
  };
  it('one that is tireless comes down soon once its last tank is gone, and goes on shooting', () => {
    const { down, fired } = without('tank');
    expect(down).toBeGreaterThan(0);
    expect(down).toBeLessThan(8);
    expect(fired).toBeGreaterThan(2);
  });
  it('one that has lost its last gun lands and stays on the ground', () => {
    const { down, ups, fired } = without('cannon');
    expect(down).toBeGreaterThan(0);
    expect(down).toBeLessThan(8);
    expect(ups).toBe(0);
    expect(fired).toBe(0);
  });

  it('with its thrusters gone it only shoots', () => {
    const { fired, x } = watch({ foes: [foe(fly, 900, { rig: BUGGY })], secs: 15, goal: { t: 'survive', secs: 14 } });
    expect(fired.length).toBeGreaterThan(2);
    expect(Math.abs(x[800]! - x[60]!)).toBeLessThan(40);
  });
});

describe('in the water', () => {
  it('a foe shoots until the flood is over its Core, and then no more', () => {
    const cliff = land(4000, slab(DIRT, 0, 4000, FLOOR, 400), slab(ROCK, 0, 700, FLOOR - 300, 300));
    const flood = { kind: 'flood', from: { left: 0, right: 4000, floor: 1000 }, to: { left: 0, right: 4000, floor: FLOOR - 120 }, secs: 20, round: 1 } as const;
    const part = { start: { x: 400, y: FLOOR - 400 }, foes: [foe({ t: 'turret', range: 3000, slack: 3, every: 3 }, 1100)], secs: 40, goal: { t: 'survive', secs: 39 } as const };
    const dry = watch({ ...part, map: cliff });
    let wet = -1;
    const { fired } = watch({ ...part, map: { ...cliff, ruin: flood } }, undefined, (c) => { if (wet < 0 && coreY(c, 1) > c.ruin.floor) wet = c.tick; });
    expect(wet).toBeGreaterThan(0);
    expect(fired.length).toBeGreaterThan(0);
    expect(Math.max(...fired)).toBeLessThanOrEqual(wet);
    expect(Math.max(...dry.fired)).toBeGreaterThan(wet + 300);
  });
});

describe('the sides', () => {
  it('foes shoot at friends of the player, and friends at foes', () => {
    const mind: Mind = { t: 'turret', range: 900, slack: 1, every: 4 };
    const hurt = [0, 0, 0];
    const { c } = watch({ start: { x: 200, y: 500 }, foes: [foe(mind, 2600), foe(mind, 2000, { friend: true })], secs: 20, goal: { t: 'survive', secs: 19 } }, undefined, (b) => {
      const w = b.world;
      for (let e = 0; e < w.nev; e++) if (w.events[e * EV_STRIDE] === EV.CORE_HIT) hurt[w.events[e * EV_STRIDE + 3]!]!++;
    });
    expect(hurt[0]).toBe(0);
    expect(hurt[1]).toBeGreaterThan(0);
    expect(hurt[2]).toBeGreaterThan(0);
    expect(c.mission!.won).toBe(true);
  });

  it('friends that drive shoot at foes, too', () => {
    for (const mind of [{ t: 'patrol', x0: 1500, x1: 1800, range: 1500, slack: 2, every: 3 }, { t: 'chaser', range: 1500, slack: 2, every: 3 }] as const) {
      const hurt = [0, 0, 0];
      const { fired } = watch({ start: { x: 200, y: 500 }, foes: [foe(mind, 1600, { friend: true }), foe({ t: 'idle' }, 2400)], secs: 30, goal: { t: 'survive', secs: 29 } }, undefined, (b) => {
        for (let e = 0; e < b.world.nev; e++) if (b.world.events[e * EV_STRIDE] === EV.CORE_HIT) hurt[b.world.events[e * EV_STRIDE + 3]!]!++;
      });
      expect(fired.length, mind.t).toBeGreaterThan(3);
      expect(hurt[2], mind.t).toBeGreaterThan(0);
      expect(hurt[0], mind.t).toBe(0);
    }
  });

  it('a foe aims at whom it is told to: the player, or the wards as long as there are any', () => {
    // The ward is on its left, the player nearer on its right.
    const shots = (aims: Foe['aims'], playerX: number, wardX: number, each?: (c: Combat) => void): { left: number[]; right: number[] } => {
      const { acts } = watch({ start: { x: playerX, y: 500 }, foes: [foe({ t: 'turret', range: 900, slack: 0, every: 2 }, 1500, aims ? { aims } : {}), foe({ t: 'idle' }, wardX, { friend: true, ward: true }), foe({ t: 'idle' }, 3900)], secs: 20, goal: { t: 'survive', secs: 19 } }, undefined, each);
      const fire = acts.flatMap((a) => (a.act.t === 'fire' ? [{ tick: a.tick, angle: a.act.angle }] : []));
      return { left: fire.filter((f) => f.angle > 90 && f.angle < 270).map((f) => f.tick), right: fire.filter((f) => f.angle < 90 || f.angle > 270).map((f) => f.tick) };
    };
    const near = shots(undefined, 1900, 900);
    expect([near.left.length, near.right.length > 3]).toEqual([0, true]);
    const ward = shots('ward', 1900, 900);
    expect([ward.left.length > 3, ward.right.length]).toEqual([true, 0]);
    const player = shots('player', 2200, 1200);
    expect([player.left.length, player.right.length > 3]).toEqual([0, true]);
    // Out of range is out of range, whoever else is near.
    expect(shots('player', 2700, 1200)).toEqual({ left: [], right: [] });
  });

  it('with no ward left it turns to the nearest', () => {
    const s = createMission(draft({ map: flat, start: { x: 1900, y: 500 }, foes: [foe({ t: 'turret', range: 900, slack: 0, every: 2 }, 1500, { aims: 'ward' }), foe({ t: 'idle' }, 900, { friend: true, ward: true })], goal: { t: 'survive', secs: 19 } }).id);
    const c = startCombat(s, [null, null, null]);
    c.world.rigAlive[2] = 0;
    const mind = mindFor(s, 1);
    let angle = -1;
    while (angle < 0 && c.tick < 200) { for (const act of mind.think(c)) { if (act.t === 'fire') angle = act.angle; giveLive(c, { tick: c.tick, seat: 1, act }); } stepCombat(c); }
    expect(angle).toBeGreaterThanOrEqual(0);
    expect(angle).toBeLessThan(90);
  });

  it('a bot is the computer player of a match, on the side of the others', () => {
    const s = createMission(draft({ map: flat, foes: [foe({ t: 'bot', level: 'hard' }, 900, { rig: 'starter' })] }).id);
    expect(mindFor(s, 1)).toBeInstanceOf(LiveBot);
    const { fired, c } = watch({ foes: [foe({ t: 'bot', level: 'hard' }, 900, { rig: 'starter' }), foe({ t: 'bot', level: 'hard' }, 1200, { rig: 'starter' })], secs: 25, goal: { t: 'survive', secs: 24 } });
    expect(fired.length).toBeGreaterThan(2);
    expect(c.world.rigHp[0]).toBeLessThan(1);
  });
});

describe('in the session', () => {
  it('the rules make a mission, and its seats follow their minds, the same at every try', () => {
    const def = draft({ map: flat, foes: [foe({ t: 'turret', range: 900, slack: 6, every: 3 }, 900), foe({ t: 'patrol', x0: 1200, x1: 1600, range: 900, slack: 6, every: 3 }, 1300), foe({ t: 'bot', level: 'medium' }, 2000)], secs: 20 });
    const first = gameRules.createMission!(def.id);
    const steps = gameRules.planSteps!(first, 1, 'hard').next();
    expect(steps).toEqual({ done: true, value: { build: [], orders: [] } });
    expect(gameRules.botPlan(first, 2, 'hard')).toEqual({ build: [], orders: [] });
    const play = (s: typeof first): { after: typeof first; world: string; live: { tick: number; seat: number; act: LiveAct }[] } => {
      const c = gameRules.startCombat(s, s.rigs.map(() => null));
      const pilots = s.rigs.map((r) => gameRules.liveBot!(r.seat, 'medium'));
      const live: { tick: number; seat: number; act: LiveAct }[] = [];
      while (!gameRules.combatDone(c)) {
        for (let seat = 1; seat < pilots.length; seat++) for (const act of pilots[seat]!.think(c)) { live.push({ tick: c.tick, seat, act }); gameRules.giveLive(c, { tick: c.tick, seat, act }); }
        gameRules.stepCombat(c);
      }
      return { after: gameRules.finishCombat(c), world: hashWorld(c.world), live };
    };
    const one = play(first);
    const two = play(one.after);
    expect(two.world).toBe(one.world);
    expect(two.live).toEqual(one.live);
    expect(one.live.some((l) => l.seat === 1) && one.live.some((l) => l.seat === 2)).toBe(true);
    // Any other browser that has only the acts comes to the same end.
    expect(runBattle(gameRules, first, first.rigs.map(() => null), one.live).hash).toBe(hashState(one.after));
    expect(one.after).toMatchObject({ round: 2, mission: def.id, last: { won: false } });
  });

  it('in a match the same pilot is a computer player', () => {
    const s = createMatch({ map: 'quarry', seed: 4, seats: 2, live: true });
    const play = (make: () => { think(c: Combat): LiveAct[] }): string => {
      const c = startCombat(s, [null, null]);
      const bot = make();
      const out: string[] = [];
      while (c.tick < 600) { for (const a of bot.think(c)) { out.push(JSON.stringify(a)); giveLive(c, { tick: c.tick, seat: 1, act: a }); } stepCombat(c); }
      return out.join();
    };
    expect(play(() => new SeatPilot(1, 'medium'))).toBe(play(() => new LiveBot(1, 'medium')));
  });
});
