// The rules of a mission: its things, how it is won and lost, what counts, and that every try is the same.
import { describe, expect, it } from 'vitest';
import { CORE_TOUGH, FUEL_TANK, GAME_MAPS, MISSIONS, combatTicks, createMatch, applyBuild, createMission, finishCombat, flies, flightOf, fuelMost, fuelNow, giveLive, hashState, jointKey as k, mapById, restLoads, rigOfSpec, seesNow, shellIndex, startCombat, stepCombat } from '../index';
import type { Combat, LiveAct, MissionDef, RigSpec } from '../index';
import { SHELLS } from '../constants';
import { MAPS } from '../maps';
import { AFTER_TICKS, softnessFor } from '../mission';
import { EV, eject, explodeAt, hashWorld, launch, pinJoint, rigMass } from '../physics';
import { groundOf } from '../ground';
import { surfaceBelow } from '../terrain';
import { eventsOf } from './matchHelpers';
import { CART, FLOOR, POST, attempt, coreX, coreY, draft, drive, kill } from './missionHelpers';

const CANNON = shellIndex('cannon');
const post = (x: number, more: Partial<MissionDef['foes'][number]> = {}): MissionDef['foes'][number] => ({ name: 'Post', rig: POST, x, y: 500, mind: { t: 'idle' }, hits: 5, ...more });
/** All events of a kind in a try, with the tick at which they were there to be drawn. */
function log(kinds: readonly number[]): { each: (c: Combat) => void; got: { tick: number; kind: number; e: number[] }[] } {
  const got: { tick: number; kind: number; e: number[] }[] = [];
  return { got, each: (c) => { for (const kind of kinds) for (const e of eventsOf(c, kind)) got.push({ tick: c.tick, kind, e }); } };
}

describe('the state of a mission', () => {
  it('is live, in teams, with money and rig of its own, and on a map that no lobby offers', () => {
    const def = draft({ foes: [post(900), post(1200, { friend: true })], money: 345, wind: 7 });
    const s = createMission(def.id);
    expect(s).toMatchObject({ mission: def.id, live: true, teams: [0, 1, 0], round: 1, wind: 7, seed: 5, carves: [], over: false });
    expect(s.rigs.map((r) => r.credits)).toEqual([345, 0, 0]);
    expect(s.crates).toBeUndefined();
    expect(combatTicks(s)).toBe(1200);
    expect(mapById(s.map)).toMatchObject({ id: `m-${def.id}`, w: 2000, ruin: 'none' });
    for (const m of MISSIONS) {
      expect(GAME_MAPS.some((g) => g.id === `m-${m.id}`)).toBe(false);
      expect(MAPS.some((g) => g.id === `m-${m.id}`)).toBe(false);
    }
    expect(() => createMission('nowhere')).toThrow();
  });

  it('puts the rigs on the ground below their points, not into each other, and survives points where nothing can stand', () => {
    const s = createMission(draft({ foes: [post(900), post(905), post(900)] }).id);
    const xs = s.rigs.slice(1).map((r) => r.x).sort((a, b) => a - b);
    expect(xs[1]! - xs[0]!).toBeGreaterThan(60);
    expect(xs[2]! - xs[1]!).toBeGreaterThan(60);
    expect(s.rigs[0]!.y).toBeGreaterThan(FLOOR - 40);
    const pit = draft({ map: { w: 800, h: 600, pieces: [] }, foes: [post(400)] });
    const { last } = attempt(pit);
    expect(last).toMatchObject({ won: false, why: 'core' });
    expect(() => createMission(draft({ start: { x: 300, y: 800 }, foes: [post(300, { y: 850 }), post(-500)] }).id)).not.toThrow();
  });

  it('everybody sees everybody, unless it is dark', () => {
    const seen = (def: MissionDef): boolean => { const s = createMission(def.id); return seesNow(s, 0, 1) && seesNow(startCombat(s, [null, null]), 0, 1); };
    const wide = { map: { ...draft().map, w: 4000 }, foes: [post(1900)] };
    expect(seen(draft(wide))).toBe(true);
    expect(seen(draft({ ...wide, dark: true }))).toBe(false);
  });
});

describe('things', () => {
  it('a cog is taken by any part of the rig, once, and by the loose Core, but not by a foe', () => {
    const cog = { t: 'cog', id: 'a', x: 700, y: FLOOR - 60 } as const;
    const { each, got } = log([EV.COG]);
    const { last, c } = attempt(draft({ rig: CART, things: [cog, { t: 'cog', id: 'b', x: 900, y: 200 }] }), drive(1), [], each);
    expect(last.got).toEqual(['a']);
    expect(got).toHaveLength(1);
    expect(got[0]!.e.slice(1, 5)).toEqual([700, FLOOR - 60, 0, 0]);
    expect(c.mission!.things.map((t) => t.goneAt >= 0)).toEqual([true, false]);
    // A beam that sticks out reaches it as well: no joint of it comes near.
    const mast = draft({ rig: 'bare', start: { x: 300, y: 500 }, things: [{ t: 'cog', id: 'a', x: 330, y: FLOOR - 120, r: 5 }], secs: 5 });
    const top = [{ t: 'beam', a: k(2, -2), b: k(4, -18), mat: 'steel' }, { t: 'beam', a: k(0, -2), b: k(4, -18), mat: 'steel' }] as const;
    expect(attempt(mast, undefined, [...top]).last.got).toEqual(['a']);
    expect(attempt(mast).last.got).toEqual([]);
    // The Core alone, out of its cradle, where it rolls on after it has come down.
    const near = draft({ things: [{ t: 'cog', id: 'a', x: 850, y: FLOOR - 20 }], secs: 6 });
    expect(attempt(near, (b) => (b.tick === 0 ? [{ t: 'eject', angle: 60 }, { t: 'steer', x: 100 }] : [])).last).toMatchObject({ got: ['a'], won: false });
    // A foe that stands in it.
    expect(attempt(draft({ foes: [post(900)], things: [{ t: 'cog', id: 'a', x: 900, y: FLOOR - 25 }], secs: 3 })).last.got).toEqual([]);
  });

  it('a lamp is hit by the path of a shell of the player, by a blast beside it, and never twice by one shell', () => {
    const lamp = { t: 'lamp', id: 'l', x: 1000, y: 300 } as const;
    const shot = (def: MissionDef, act: (c: Combat) => void): { got: string[]; left: number; events: number[] } => {
      const { each, got } = log([EV.LAMP_HIT, EV.LAMP_OUT]);
      const { last, c } = attempt(def, (b) => { act(b); return []; }, [], each);
      return { got: last.got, left: c.mission!.things[0]!.left, events: got.map((g) => g.kind) };
    };
    type Hand = (c: Combat) => void;
    const at = (tick: number, f: Hand): Hand => (c) => { if (c.tick === tick) f(c); };
    // A railgun shell moves 50 units in a tick: it is hit between two of them.
    const rail = at(5, (c) => { launch(c.world, shellIndex('rail'), 400, 300, 3000, 0, 0, 0); });
    expect(shot(draft({ things: [lamp], secs: 5 }), rail)).toEqual({ got: ['l'], left: 0, events: [EV.LAMP_OUT] });
    // It flies on, through a second one; and one that takes three has two left.
    const { last } = attempt(draft({ things: [lamp, { ...lamp, id: 'm', x: 1200 }], secs: 5 }), (c) => { rail(c); return []; });
    expect(last.got).toEqual(['l', 'm']);
    expect(shot(draft({ things: [{ ...lamp, hits: 3 }], secs: 5 }), rail)).toEqual({ got: [], left: 2, events: [EV.LAMP_HIT] });
    // A cannon shell goes off at it, and that blast is still the same shell.
    const cannon = (y: number, by = 0): Hand => at(5, (c) => { launch(c.world, CANNON, 900, y, 800, 0, by, 0); });
    expect(shot(draft({ things: [{ ...lamp, hits: 3 }], secs: 5 }), cannon(300)).left).toBe(2);
    // Beside it: the blast reaches 72.
    const blast = (d: number, by = 0): Hand => at(5, (c) => { explodeAt(c.world, 1000, 300 + d, CANNON, by); });
    expect(shot(draft({ things: [lamp], secs: 5 }), blast(80)).got).toEqual(['l']);
    expect(shot(draft({ things: [lamp], secs: 5 }), blast(95)).got).toEqual([]);
    // Not from others: their shells fly through it.
    const foe = { foes: [post(200)], things: [lamp], secs: 5 };
    expect(shot(draft(foe), cannon(300, 1)).got).toEqual([]);
    expect(shot(draft(foe), blast(20, 1)).got).toEqual([]);
    expect(shot(draft(foe), blast(20, -1)).got).toEqual([]);
  });

  it('a lamp with a path is where the tick says, there and back', () => {
    const def = draft({ things: [{ t: 'lamp', id: 'l', x: 500, y: 300, path: { x: 900, y: 200, secs: 2 } }], secs: 10 });
    const xs: number[] = [];
    const { c } = attempt(def, undefined, [], (b) => { xs[b.tick] = b.mission!.things[0]!.x; expect(b.mission!.things[0]!.px).toBe(b.tick === 1 ? 500 : xs[b.tick - 1]); });
    expect(c.tick).toBeGreaterThan(480);
    expect([xs[60], xs[120], xs[180], xs[240], xs[300]].map((x) => Math.round(x!))).toEqual([700, 900, 700, 500, 700]);
    expect(xs[300]).toBe(xs[60]);
    // It is hit there, and only there.
    const at = (x: number): string[] => attempt(def, (b) => { if (b.tick === 100) launch(b.world, shellIndex('rail'), x, 100, 0, 3000, 0, 0); return []; }).last.got;
    expect(at(xs[101]!)).toEqual(['l']);
    expect(at(xs[101]! - 60)).toEqual([]);
  });

  it('a mine goes off under a rig, leaves a shallow dent, hurts, and sets off its neighbour one tick later', () => {
    const { each, got } = log([EV.MINE, EV.EXPLOSION, EV.CARVE]);
    const def = draft({ rig: CART, things: [{ t: 'mine', id: 'n', x: 760, y: FLOOR - 4 }, { t: 'mine', id: 'm', x: 700, y: FLOOR - 4, power: 2 }, { t: 'mine', id: 'far', x: 1100, y: FLOOR - 4 }], secs: 8 });
    const { c, last } = attempt(def, (b) => (b.tick === 0 ? [{ t: 'drive', dir: 1 }] : []), [], (b) => { if (b.tick < 330) each(b); });
    const mines = got.filter((g) => g.kind === EV.MINE);
    expect(mines.slice(0, 2).map((g) => g.e.slice(3, 5))).toEqual([[1, 2], [0, 1]]);
    expect(mines[1]!.tick).toBe(mines[0]!.tick + 1);
    expect(got.filter((g) => g.kind === EV.EXPLOSION && g.tick === mines[0]!.tick)).toHaveLength(1);
    expect(got.filter((g) => g.kind === EV.CARVE).length).toBeGreaterThan(1);
    const dent = surfaceBelow(c.world.terrain!, 700, FLOOR - 60) - FLOOR;
    expect(dent).toBeGreaterThan(2);
    expect(dent).toBeLessThan(12);
    let worn = 0;
    for (let b = 0; b < c.world.nb; b++) worn += c.world.bWear[b]!;
    expect(worn).toBeGreaterThan(0.1);
    expect(last.got).toEqual([]);
    // Everything is there again at the next try.
    expect(surfaceBelow(groundOf(createMission(def.id)), 700, FLOOR - 60)).toBeLessThan(FLOOR + 2);
  });

  it('no rig gets stuck where a strong mine went off', () => {
    const def = draft({ rig: 'starter', hits: 40, things: [{ t: 'mine', id: 'm', x: 700, y: FLOOR - 8, power: 4 }], secs: 12 });
    const { c, last } = attempt(def, (b) => (b.tick === 60 ? [{ t: 'drive', dir: 1 }] : []), [], (b) => { if (b.tick === 9) launch(b.world, shellIndex('pellet'), 640, FLOOR - 8, 900, 0, -1, 0); });
    expect(last.got).toEqual([]);
    expect(c.world.jx[c.world.rigCore[c.rigOf[0]!]!]!).toBeGreaterThan(900);
  });

  it('a mine is set off by any shell and by foes', () => {
    const mine = { t: 'mine', id: 'm', x: 1000, y: FLOOR - 4 } as const;
    const gone = (def: MissionDef, act: (c: Combat) => void = () => undefined): boolean => attempt(def, (b) => { act(b); return []; }).c.mission!.things[0]!.goneAt >= 0;
    expect(gone(draft({ things: [mine], secs: 5 }))).toBe(false);
    expect(gone(draft({ things: [mine], secs: 5 }), (c) => { if (c.tick === 9) launch(c.world, shellIndex('pellet'), 900, FLOOR - 4, 900, 0, -1, 0); })).toBe(true);
    expect(gone(draft({ things: [mine], foes: [post(1000)], secs: 5 }))).toBe(true);
  });

  it('a can fills the tank, never beyond the brim, and waits while that is full', () => {
    const { each, got } = log([EV.CAN]);
    const def = draft({ rig: CART, things: [{ t: 'can', id: 'c', x: 420, y: FLOOR - 40, fuel: 60 }], secs: 6 });
    let before = 0;
    const hop = (c: Combat): ReturnType<ReturnType<typeof drive>> => { before = got.length === 0 ? fuelNow(c, 0) : before; return c.tick === 0 ? [{ t: 'hop', angle: 100, power: 100 }] : c.tick === 50 ? [{ t: 'drive', dir: 1 }] : []; };
    const { c } = attempt(def, hop, [], each);
    expect(got).toHaveLength(1);
    expect(got[0]!.e[5]).toBe(60);
    expect(before).toBeLessThan(80);
    expect(fuelMost(c, 0)).toBe(FUEL_TANK);
    expect(fuelNow(c, 0)).toBeLessThanOrEqual(FUEL_TANK);
    // With nothing used up it drives over it and leaves it there.
    expect(attempt(def, drive(1)).c.mission!.things[0]!.goneAt).toBe(-1);
    // Room for a part of it only.
    const little: number[] = [];
    attempt(draft({ rig: CART, things: [{ t: 'can', id: 'c', x: 330, y: FLOOR - 40, fuel: 90 }], secs: 5 }), (b) => (b.tick === 0 ? [{ t: 'hop', angle: 90, power: 40 }] : []), [], (b) => { for (const e of eventsOf(b, EV.CAN)) little.push(e[5]!); });
    expect(little).toHaveLength(1);
    expect(little[0]).toBeGreaterThan(35);
    expect(little[0]).toBeLessThanOrEqual(40);
  });
});

describe('fuel in a mission', () => {
  it('comes back faster where the mission says so, on the ground only, and only for the player', () => {
    /** Everybody hops once, as high as it goes. How much fuel comes back: in the air (it takes a second to begin), and in half a second on the ground after it. */
    const back = (refuel?: number): { air: number; ground: number; foe: number } => {
      const at: number[] = [], foe: number[] = [], high: number[] = [];
      const other = { name: 'Other', rig: CART, x: 900, y: 500, mind: { t: 'idle' }, hits: 5 } as const;
      const hop: LiveAct = { t: 'hop', angle: 90, power: 100 };
      attempt(draft({ rig: CART, ...(refuel === undefined ? {} : { refuel }), foes: [other], secs: 6 }), (b) => (b.tick === 0 ? [hop] : []), [],
        (b) => { at[b.tick] = fuelNow(b, 0); foe[b.tick] = fuelNow(b, 1); high[b.tick] = coreY(b); }, (b) => { if (b.tick === 0) giveLive(b, { tick: 0, seat: 1, act: hop }); });
      expect(high[66]).toBeLessThan(FLOOR - 45);
      return { air: at[66]! - at[61]!, ground: at[210]! - at[180]!, foe: foe[210]! - foe[180]! };
    };
    const near = (got: ReturnType<typeof back>, ground: number): void => { expect(got.air).toBeCloseTo((8 * 5) / 60, 6); expect(got.ground).toBeCloseTo(ground, 6); expect(got.foe).toBeCloseTo(4, 6); };
    near(back(), 4);
    near(back(1), 4);
    near(back(3), 12);
  });
});

describe('winning', () => {
  it('reach: half a second in the zone, then a moment more to see it', () => {
    const { each, got } = log([EV.WON, EV.FAILED]);
    let first = -1;
    const { c, last, after } = attempt(draft({ rig: CART }), drive(1), [], (b) => { each(b); if (first < 0 && coreX(b) >= 1700) first = b.tick; });
    expect(last).toMatchObject({ won: true, ticks: first + 29, spent: 0 });
    expect(last.why).toBeUndefined();
    expect(c.tick).toBe(last.ticks + AFTER_TICKS);
    expect(got.map((g) => [g.kind, g.tick])).toEqual([[EV.WON, last.ticks + 1]]);
    expect(after).toMatchObject({ round: 2, over: false, carves: [] });
  });

  it('reach: only through the zone is not enough, and a loose Core counts only where the mission says so', () => {
    const thin = draft({ rig: CART, goal: { t: 'reach', zone: { x: 1000, y: 400, w: 30, h: 200 } }, secs: 9 });
    expect(attempt(thin, drive(1)).last).toMatchObject({ won: false, why: 'time' });
    const zone = { x: 420, y: 400, w: 500, h: 200 };
    const roll = (c: Combat): ReturnType<ReturnType<typeof drive>> => (c.tick === 0 ? [{ t: 'eject', angle: 60 }, { t: 'steer', x: 60 }] : coreX(c) > 500 ? [{ t: 'steer', x: 0 }] : []);
    expect(attempt(draft({ goal: { t: 'reach', zone }, secs: 8 }), roll).last).toMatchObject({ won: false, why: 'core' });
    expect(attempt(draft({ goal: { t: 'reach', zone, loose: true }, secs: 8 }), roll).last).toMatchObject({ won: true });
  });

  it('destroy: all foes but the extra ones, and the lamps named', () => {
    const def = draft({ foes: [post(900), post(1100, { extra: true }), post(1300, { friend: true })], things: [{ t: 'lamp', id: 'l', x: 600, y: 300 }, { t: 'lamp', id: 'other', x: 700, y: 200 }], goal: { t: 'destroy', lamps: ['l'] } });
    const hand = (lamp: boolean) => (c: Combat): never[] => {
      if (c.tick === 20) { kill(c, 1); explodeAt(c.world, coreX(c, 1), coreY(c, 1) - 30, CANNON, 0); }
      if (lamp && c.tick === 60) explodeAt(c.world, 600, 300, CANNON, 0);
      return [];
    };
    expect(attempt(def, hand(true)).last).toMatchObject({ won: true, ticks: 61, got: ['l'] });
    const { c, last } = attempt(def, hand(false));
    expect(last).toMatchObject({ won: false, why: 'time' });
    expect(c.mission).toMatchObject({ foesLeft: 0, lampsLeft: 1 });
  });

  it('survive: until the time of the goal, or that of the mission', () => {
    expect(attempt(draft({ goal: { t: 'survive', secs: 4 }, secs: 9 })).last).toMatchObject({ won: true, ticks: 240 });
    expect(attempt(draft({ goal: { t: 'survive', secs: 30 }, secs: 5 })).last).toMatchObject({ won: true, ticks: 300 });
  });

  it('escort: all wards in the zone at once, wherever the player is', () => {
    const ward = (x: number): MissionDef['foes'][number] => post(x, { friend: true, ward: true, rig: CART, mind: { t: 'traveller', x: 1500, wait: 0 } });
    const goal = { t: 'escort', zone: { x: 1300, y: 400, w: 400, h: 200 } } as const;
    /** The wards drive, each until its tick. */
    const go = (def: MissionDef, stops: number[], extra?: (c: Combat) => void): ReturnType<typeof attempt> => attempt(def, undefined, [], undefined, (c) => {
      stops.forEach((at, i) => { if (c.tick === 0 || c.tick === at) giveLive(c, { tick: c.tick, seat: i + 1, act: { t: 'drive', dir: c.tick === 0 ? 1 : 0 } }); });
      extra?.(c);
    });
    const two = draft({ foes: [ward(1000), ward(700), post(1900)], goal });
    let first = -1;
    const won = go(two, [220, 350], (c) => { if (first < 0 && coreX(c, 1) >= 1300 && coreX(c, 2) >= 1300) first = c.tick; });
    expect(won.last).toMatchObject({ won: true, ticks: first + 29 });
    expect(coreX(won.c)).toBeLessThan(400);
    // One is not enough, and a ward that is lost loses.
    const one = go(two, [220, 100]);
    expect(one.last).toMatchObject({ won: false, why: 'time' });
    expect(one.c.mission!.inZone).toBe(0);
    expect(go(two, [220, 350], (c) => { if (c.tick === 100) { kill(c, 2); explodeAt(c.world, coreX(c, 2), coreY(c, 2) - 30, CANNON, -1); } }).last).toMatchObject({ won: false, why: 'ward' });
    // The player's own Core may be out: it is not the one that has to arrive.
    expect(go(two, [220, 350], (c) => { if (c.tick === 5) giveLive(c, { tick: 5, seat: 0, act: { t: 'eject', angle: 90 } }); }).last.won).toBe(true);
  });

  it('at the very last tick goes before the clock, and stays won if the Core is lost right after', () => {
    const { last: free } = attempt(draft({ rig: CART }), drive(1));
    const tight = (ticks: number): MissionDef => draft({ rig: CART, secs: ticks / 60 });
    expect(attempt(tight(free.ticks), drive(1)).last).toMatchObject({ won: true, ticks: free.ticks });
    expect(attempt(tight(free.ticks - 1), drive(1)).last).toMatchObject({ won: false, why: 'time', ticks: free.ticks - 1 });
    const dies = attempt(draft({ rig: CART }), (c) => { if (c.mission!.endAt > 0 && c.mission!.endAt === c.tick - 10) { kill(c, 0); explodeAt(c.world, coreX(c), coreY(c) - 20, CANNON, -1); } return drive(1)(c); });
    expect(dies.c.world.rigAlive[0]).toBe(0);
    expect(dies.last.won).toBe(true);
  });
});

describe('losing', () => {
  const dies = (seat: number) => (c: Combat): never[] => { if (c.tick === 100) { kill(c, seat); explodeAt(c.world, coreX(c, seat), coreY(c, seat) - 30, CANNON, -1); } return []; };
  it('the Core, the time, a ward: each with its reason and its event', () => {
    const { each, got } = log([EV.FAILED, EV.WON]);
    expect(attempt(draft({ foes: [post(900)] }), dies(0), [], each).last).toMatchObject({ won: false, why: 'core', ticks: 101 });
    expect(attempt(draft({ secs: 5 }), undefined, [], each).last).toMatchObject({ won: false, why: 'time', ticks: 300 });
    const warded = draft({ foes: [post(900, { friend: true, ward: true }), post(1300, { friend: true })], goal: { t: 'survive', secs: 5 } });
    expect(attempt(warded, dies(1), [], each).last).toMatchObject({ won: false, why: 'ward', ticks: 101 });
    expect(attempt(warded, dies(2)).last.won).toBe(true);
    expect(got.map((g) => g.e.slice(0, 1).concat(g.e.slice(3, 5)))).toEqual([[EV.FAILED, 0, 0], [EV.FAILED, 0, 1], [EV.FAILED, 0, 2]]);
  });

  it('a Core out of its cradle, where it had to arrive in it: three seconds later, and only there', () => {
    const { each, got } = log([EV.CORE_OUT, EV.FAILED]);
    const out = (c: Combat): LiveAct[] => (c.tick === 60 ? [{ t: 'eject', angle: 90 }] : []);
    const zone = { x: 1700, y: 400, w: 200, h: 200 };
    const { last } = attempt(draft({ goal: { t: 'reach', zone } }), out, [], each);
    expect(last).toMatchObject({ won: false, why: 'core', ticks: 61 + 180 });
    expect(got.map((g) => g.kind)).toEqual([EV.CORE_OUT, EV.FAILED]);
    expect(got[1]!.e.slice(3, 5)).toEqual([0, 0]);
    // Time that runs out before that is still time.
    expect(attempt(draft({ goal: { t: 'reach', zone }, secs: 3 }), out).last.why).toBe('time');
    for (const goal of [{ t: 'reach', zone, loose: true }, { t: 'destroy' }] as const) expect(attempt(draft({ goal, foes: [post(900)], secs: 6 }), out).last).toMatchObject({ why: 'time', ticks: 360 });
    // Holding out: the same, or running away with the bare Core would do. Thrown out in the last moment, it has held out.
    expect(attempt(draft({ goal: { t: 'survive', secs: 6 }, secs: 9 }), out).last).toMatchObject({ won: false, why: 'core', ticks: 61 + 180 });
    expect(attempt(draft({ goal: { t: 'survive', secs: 6, loose: true }, secs: 9 }), out).last).toMatchObject({ won: true, ticks: 360 });
    expect(attempt(draft({ goal: { t: 'survive', secs: 3 }, secs: 9 }), out).last).toMatchObject({ won: true, ticks: 180 });
  });

  it('what had to be brought: as soon as too few are left', () => {
    const goal = { t: 'reach', zone: { x: 900, y: 400, w: 300, h: 200 }, bring: { part: 'tank', n: 1 } } as const;
    const def = draft({ rig: { ...CART, beams: [[2, -2, 0, -4, 'steel']], parts: [[2, 2, 'wheel'], [0, -4, 'tank']] }, goal, keep: true });
    expect(attempt(def, drive(1)).last).toMatchObject({ won: true });
    const shot = attempt(def, (c) => { if (c.tick === 100) for (let i = 0; i < 7; i++) explodeAt(c.world, coreX(c), coreY(c) - 60, CANNON, -1); return drive(1)(c); });
    expect(shot.last).toMatchObject({ won: false, why: 'cargo', ticks: 101 });
    // Two are asked for, one is there.
    expect(attempt(draft({ ...def, id: 'cargo-2', goal: { ...goal, bring: { part: 'tank', n: 2 } } }), drive(1)).last).toMatchObject({ why: 'cargo', ticks: 1 });
  });
});

describe('what counts', () => {
  it('challenges only in a try that wins; money is what the rig has cost', () => {
    const def = draft({ things: [{ t: 'cog', id: 'a', x: 700, y: FLOOR - 40 }, { t: 'lamp', id: 'l', x: 700, y: 300 }], money: 300, cogs: [{ t: 'time', secs: 14 }, { t: 'money', most: 80 }, { t: 'fetch', ids: ['a'] }] });
    const wheels = [{ t: 'part', at: k(-2, 2), kind: 'wheel', facing: 0 }, { t: 'part', at: k(2, 2), kind: 'wheel', facing: 0 }] as const;
    expect(attempt(def, drive(1), [...wheels]).last).toMatchObject({ won: true, spent: 80, cogs: [true, true, true, true], got: ['a'] });
    const more = attempt(def, drive(1), [...wheels, { t: 'beam', a: k(-2, -2), b: k(0, -4), mat: 'timber' }]).last;
    expect(more.spent).toBeGreaterThan(80);
    expect(more.cogs).toEqual([true, true, false, true]);
    // Backward: the cog is not reached, nor the zone.
    expect(attempt(def, (c) => (c.tick === 0 ? [{ t: 'drive', dir: 1 }] : c.tick === 300 ? [{ t: 'drive', dir: -1 }] : []), [...wheels]).last).toMatchObject({ won: false, cogs: [false, false, false, false], got: ['a'] });
    const shoot = draft({ things: def.things, goal: { t: 'survive', secs: 5 }, cogs: [{ t: 'shoot', ids: ['l'] }, { t: 'time', secs: 4 }, { t: 'money', most: 0 }] });
    expect(attempt(shoot, (c) => { if (c.tick === 9) explodeAt(c.world, 700, 300, CANNON, 0); return []; }).last.cogs).toEqual([true, true, false, true]);
    // The other way round: a lamp that has to stay whole. Only a try that wins counts here, too.
    const spare = draft({ things: def.things, goal: { t: 'survive', secs: 5 }, cogs: [{ t: 'spare', ids: ['l'] }, { t: 'time', secs: 4 }, { t: 'money', most: 0 }] });
    expect(attempt(spare, () => []).last.cogs).toEqual([true, true, false, true]);
    expect(attempt(spare, (c) => { if (c.tick === 9) explodeAt(c.world, 700, 300, CANNON, 0); return []; }).last.cogs).toEqual([true, false, false, true]);
    // A rig that has to stay whole: a beam shot off while it is open counts, one that breaks after the win does not.
    const whole = draft({ goal: { t: 'survive', secs: 5 }, cogs: [{ t: 'whole' }, { t: 'time', secs: 4 }, { t: 'money', most: 0 }] });
    const snap = (tick: number) => (c: Combat): LiveAct[] => { if (c.tick === tick) { const w = c.world, r = c.rigOf[0]!; w.bBroken[w.rigB1[r]! - 1] = 1; w.topoDirty = true; } return []; };
    const built = [{ t: 'beam', a: k(-2, -2), b: k(0, -4), mat: 'timber' }] as const;
    expect(attempt(whole, () => [], [...built]).last.cogs).toEqual([true, true, false, false]);
    expect(attempt(whole, snap(60), [...built]).last.cogs).toEqual([true, false, false, false]);
    expect(attempt(whole, snap(5 * 60 + 20), [...built]).last.cogs).toEqual([true, true, false, false]);
    const lost = draft({ things: [...def.things, { t: 'lamp', id: 'm', x: 1200, y: 300 }], secs: 4, goal: { t: 'destroy', lamps: ['l'] }, cogs: [{ t: 'spare', ids: ['m'] }, { t: 'time', secs: 3 }, { t: 'money', most: 0 }] });
    expect(attempt(lost, () => []).last.cogs).toEqual([false, false, false, false]);
  });

  it('a Core falls to about as many direct cannon shells as the mission says', () => {
    for (const hits of [1, 2, 3, 5, 8, 15, 25, 41, 80]) {
      const def = draft({ foes: [post(900, { hits })], secs: 100, hits, goal: { t: 'survive', secs: 99, loose: true } });
      for (const seat of [0, 1]) {
        const c = startCombat(createMission(def.id), [null, null]);
        const w = c.world;
        const r = c.rigOf[seat]!;
        // Nothing of the rig around it, so that every shell strikes the Core itself.
        eject(w, r, 90);
        for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) w.bBroken[b] = 1;
        w.topoDirty = true;
        stepCombat(c);
        for (let j = 0; j < w.nj; j++) pinJoint(w, j);
        const core = w.rigCore[r]!;
        let n = 0;
        while (w.rigAlive[r] !== 0 && n < 200) {
          launch(w, CANNON, w.jx[core]! - 100, w.jy[core]! - 1, SHELLS[CANNON]!.speed * 0.8, 0, -1, 0);
          for (let i = 0; i < 12; i++) stepCombat(c);
          n++;
        }
        expect(Math.abs(n - hits), `${hits} hits, seat ${seat}: ${n}`).toBeLessThanOrEqual(hits * 0.25);
      }
    }
    // About what a match has, so nothing changes for a mission that asks for that.
    expect(softnessFor(41)).toBeGreaterThan(0.93);
    expect(softnessFor(41)).toBeLessThan(1.07);
    const plain = startCombat(createMission(draft().id), [null]);
    expect(plain.world.rigSoft[0]).toBe(1);
  });

  it('ballast weighs, in the figures of the build screen and in the battle, and cannot be got rid of', () => {
    const rig = (ballast?: number): RigSpec => ({ mirror: true, beams: [[2, 0, 5, 0, 'steel'], [2, 2, 5, 0, 'steel']], parts: [[5, 0, 'thruster'], [2, 2, 'wheel']], ...(ballast ? { ballast } : {}) });
    const start = (ballast?: number): Combat => startCombat(createMission(draft({ rig: rig(ballast) }).id), [null]);
    const light = start();
    const heavy = start(400);
    expect(rigMass(heavy.world, 0) - rigMass(light.world, 0)).toBeCloseTo(400, 6);
    for (const c of [light, heavy]) expect(flightOf(c.before.rigs[0]!).mass).toBeCloseTo(rigMass(c.world, 0), 6);
    expect(flightOf(light.before.rigs[0]!).flies && flies(light, 0)).toBe(true);
    expect(flightOf(heavy.before.rigs[0]!).flies || flies(heavy, 0)).toBe(false);
    // A hop gets a heavy rig less far up.
    const top = (ballast: number): number => { let y = Infinity; attempt(draft({ rig: { ...CART, ballast }, secs: 5 }), (c) => (c.tick === 30 ? [{ t: 'hop', angle: 90, power: 100 }] : []), [], (c) => { y = Math.min(y, coreY(c)); }); return y; };
    expect(top(2000)).toBeGreaterThan(top(0) + 30);
    // Beams under the cradle feel it.
    const legs: RigSpec = { mirror: true, beams: [[2, 2, 3, 5, 'steel'], [0, 2, 3, 5, 'steel'], [-3, 5, 3, 5, 'steel']], parts: [] };
    const most = (spec: RigSpec): number => Math.max(...[...restLoads(rigOfSpec(spec, 0)).load].map(Math.abs));
    expect(most({ ...legs, ballast: 400 })).toBeGreaterThan(2 * most(legs));
    // Whatever the player does to the rig, it stays; it is worth nothing; and a Core that is thrown out leaves it behind.
    const s = heavy.before;
    const built = applyBuild(s, 0, [{ t: 'unpart', at: k(2, 2) }, { t: 'unpart', at: k(-2, 2) }]);
    expect(built.ok && built.value.ballast).toBe(400);
    expect(built.ok && built.value.credits).toBe(1000);
    const core = heavy.world.rigCore[0]!;
    expect(heavy.world.jm[core]).toBe(light.world.jm[core]);
    // In the hash only where there is some.
    expect(hashState({ ...s, rigs: [{ ...s.rigs[0]!, ballast: 401 }] })).not.toBe(hashState(s));
    expect('ballast' in light.before.rigs[0]!).toBe(false);
  });

  it('the ruin closes in during the battle, as fast and as hard as the mission says', () => {
    const area = { left: 0, right: 2000, floor: 1000 };
    const storm = { ...draft().map, ruin: { kind: 'storm', from: area, to: { ...area, left: 800 }, secs: 4 } } as const;
    const mid: number[] = [];
    const { c, last } = attempt(draft({ map: storm, secs: 60 }), undefined, [], (b) => { mid[b.tick] = b.ruin.left; });
    expect(mid[121]).toBe(400);
    expect(mid[400]).toBe(800);
    expect(last.why).toBe('core');
    expect(last.ticks).toBeGreaterThan(900);
    expect(last.ticks).toBeLessThan(1800);
    expect(c.world.rigLost[0]).toBe(3);
    // One that waits stands still until then, and is as fast afterwards.
    const late: number[] = [];
    attempt(draft({ map: { ...storm, ruin: { ...storm.ruin, wait: 3 } }, secs: 60 }), undefined, [], (b) => { late[b.tick] = b.ruin.left; });
    expect(late[180]).toBe(0);
    expect(late[301]).toBe(400);
    expect(late[440]).toBe(800);
    const mild = attempt(draft({ map: { ...storm, ruin: { ...storm.ruin, round: 1 } }, secs: 60 }));
    expect(mild.last.why).toBe('time');
    expect(1 - mild.c.world.rigHp[0]!).toBeLessThan((60 * 0.35) / CORE_TOUGH);
  });
});

describe('every try', () => {
  it('begins from the same world, whatever happened before, and the same try ends the same', () => {
    const def = draft({ rig: 'starter', foes: [post(900), post(1200)], things: [{ t: 'mine', id: 'm', x: 600, y: FLOOR - 4 }, { t: 'lamp', id: 'l', x: 800, y: 300, path: { x: 1000, y: 300, secs: 1.7 } }] });
    const play = (s: ReturnType<typeof createMission>): ReturnType<typeof attempt> => attempt(s, (c) => (c.tick === 0 ? [{ t: 'drive', dir: 1 }] : c.tick % 241 === 0 ? [{ t: 'fire', part: k(0, -5), angle: 30, power: 60 }] : []));
    const one = play(createMission(def.id));
    const two = play(one.after);
    const three = play(JSON.parse(JSON.stringify(two.after)) as typeof two.after);
    expect(hashWorld(two.c.world)).toBe(hashWorld(one.c.world));
    expect(hashWorld(three.c.world)).toBe(hashWorld(one.c.world));
    expect(two.last).toEqual(one.last);
    expect(two.after.round).toBe(3);
    expect(hashState({ ...two.after, round: 2 })).toBe(hashState(one.after));
    expect(hashState(play(createMission(def.id)).after)).toBe(hashState(one.after));
    // The state is JSON, and its hash knows what came of the try.
    expect(hashState(JSON.parse(JSON.stringify(one.after)) as typeof one.after)).toBe(hashState(one.after));
    expect(hashState({ ...one.after, last: { ...one.last, ticks: one.last.ticks + 1 } })).not.toBe(hashState(one.after));
  });

  it('does not touch the state it started from, and a rehearsal is no try', () => {
    const s = createMission(draft({ rig: CART, foes: [post(900)] }).id);
    const before = JSON.stringify(s);
    attempt(s, drive(1));
    expect(JSON.stringify(s)).toBe(before);
    const alone = startCombat(s, [null, null], { only: 0 });
    expect(alone.mission).toBeNull();
    while (!alone.done && alone.tick < 100) stepCombat(alone);
    expect(finishCombat(alone).last).toBeUndefined();
  });

  it('a match knows nothing of all this', () => {
    const s = createMatch({ map: 'quarry', seed: 3, seats: 2, live: true });
    expect('mission' in s).toBe(false);
    const c = startCombat(s, [null, null]);
    expect(c.mission).toBeNull();
    expect(c.world.nTg).toBe(0);
  });
});
