// A Core out of its cradle has to be able to get away: from any place, past any rig. Without getting through the ground.
import { describe, expect, it } from 'vitest';
import { CORE_R, CORE_ROLL_SPEED, DIRT } from '../constants';
import { MISSIONS, createMatch, giveLive, mapById, mapIdOf, startCombat, stepCombat } from '../index';
import { GAME_MAPS } from '../maps';
import { makeRng, rngRange } from '../fixed';
import { addRig, createWorld, eject, grounded, hashWorld, hop, rollCore } from '../physics';
import type { World } from '../physics';
import { crawlerRig, starterRig } from '../presets';
import { buildTerrain, rayGround, solidAt, surfaceBelow } from '../terrain';
import type { MapPiece } from '../terrain';
import { piece } from '../pieces';
import type { LiveInput } from '../types';
import { run } from './helpers';

const FLOOR = 700;
/** A Core that lies at a place; what was its rig is out of the way, unless that is to stay (`wreck`). */
function core(w: World, x: number, y: number, wreck = false): { r: number; c: number } {
  const r = addRig(w, starterRig(0, x, y));
  eject(w, r, 90);
  const c = w.rigCore[r]!;
  w.jx[c] = x; w.jy[c] = y; w.jvx[c] = 0; w.jvy[c] = 0;
  if (!wreck) for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) if (j !== c) w.jpx[j] = w.jx[j] = w.jx[j]! + 1e5;
  return { r, c };
}
const flat = (): World => createWorld({ floorY: FLOOR });
/** A world with ground of its own. */
function ground(pieces: MapPiece[]): World {
  const w = createWorld({ map: 'proving', seed: 7 });
  w.terrain = buildTerrain({ ...mapById('proving'), h: 1500, pieces }, 7, []);
  w.killY = 1800;
  return w;
}
/** Steers one way with the jump held, as the rules do it: whenever it has something to push off from. */
function flee(w: World, r: number, dir: number, ticks: number, each?: () => void): void {
  let last = -99;
  for (let i = 0; i < ticks; i++) {
    if (i > last + 5 && grounded(w, r)) { hop(w, r, 90 - 20 * dir, 100); last = i; }
    rollCore(w, r, dir);
    run(w, 1);
    each?.();
  }
}

describe('how a loose Core moves', () => {
  /** One jump: how high, how far, and how long. */
  const jump = (angle: number, rolling: boolean): { high: number; far: number; ticks: number } => {
    const w = flat();
    const { r, c } = core(w, 0, FLOOR - CORE_R);
    rollCore(w, r, rolling ? 1 : 0);
    run(w, 90);
    const x = w.jx[c]!;
    let high = 0;
    let ticks = 0;
    hop(w, r, angle, 100);
    do { run(w, 1); high = Math.max(high, FLOOR - CORE_R - w.jy[c]!); } while (++ticks < 5 || !grounded(w, r));
    return { high, far: w.jx[c]! - x, ticks };
  };

  it('jumps about 210 high, and 420 far at 45 degrees', () => {
    const up = jump(90, false), far = jump(45, false);
    expect(up.high).toBeGreaterThan(200);
    expect(up.high).toBeLessThan(220);
    expect(Math.abs(up.far)).toBeLessThan(1);
    expect(far.far).toBeGreaterThan(350);
    expect(far.far).toBeLessThan(450);
  });

  it('carries its speed along when it jumps while steered, and many jumps do not make it faster and faster', () => {
    const one = jump(70, true);
    expect(one.far).toBeGreaterThan(400);
    expect(one.far).toBeLessThan(500);
    expect(one.high).toBeGreaterThan(170);
    const w = flat();
    const { r, c } = core(w, 0, FLOOR - CORE_R);
    let fast = 0;
    flee(w, r, 1, 900, () => { fast = Math.max(fast, w.jvx[c]!); });
    expect(fast).toBeLessThan(CORE_ROLL_SPEED + 1);
  });

  it('rolls at 220, is at it in half a second, and turns round as quickly', () => {
    const w = flat();
    const { r, c } = core(w, 0, FLOOR - CORE_R);
    run(w, 10);
    rollCore(w, r, 1);
    run(w, 30);
    expect(w.jvx[c]!).toBeGreaterThan(200);
    run(w, 60);
    expect(w.jvx[c]!).toBeGreaterThan(210);
    expect(w.jvx[c]!).toBeLessThan(230);
    rollCore(w, r, -1);
    run(w, 50);
    expect(w.jvx[c]!).toBeLessThan(-200);
  });

  it('corrects its flight, but does not hang in the air by it', () => {
    const w = flat();
    const { r, c } = core(w, 0, FLOOR - CORE_R);
    run(w, 5);
    hop(w, r, 90, 100);
    rollCore(w, r, 1);
    let ticks = 0;
    do run(w, 1); while (++ticks < 5 || !grounded(w, r));
    expect(ticks).toBe(jump(90, false).ticks);
    expect(w.jx[c]!).toBeGreaterThan(250);
  });

  it('climbs a slope of 58 degrees and none of 72, and no wall however long it jumps at it', () => {
    const up = (deg: number): number => {
      const x1 = 900 + 600 / Math.tan((deg * Math.PI) / 180);
      const w = ground([piece(DIRT, [0, 1200, 900, 1200, x1, 600, 2400, 600], [0, 1500, 2400, 1500])]);
      const { r, c } = core(w, 860, 1200 - CORE_R);
      rollCore(w, r, 1);
      let top = 1200;
      run(w, 420, () => { top = Math.min(top, w.jy[c]!); });
      return 1200 - top;
    };
    expect(up(58)).toBeGreaterThan(300);
    expect(up(72)).toBeLessThan(80);
    const w = ground([piece(DIRT, [0, 1200, 1000, 1200, 1001, 200, 2400, 200], [0, 1500, 2400, 1500])]);
    const { r, c } = core(w, 900, 1200 - CORE_R);
    let top = 1200;
    flee(w, r, 1, 1200, () => { top = Math.min(top, w.jy[c]!); });
    expect(1200 - CORE_R - top).toBeLessThan(220);
  });

  it('gets out of a pit with sheer walls, and out of a crack in which it sticks', () => {
    for (const [top, bottom] of [[80, 80], [30, 30], [21, 21], [60, 0], [30, 0]] as const) {
      const w = ground([piece(DIRT, [0, 700, 1000 - top / 2, 700, 1000 - bottom / 2, 870, 1000 + bottom / 2 + 0.5, 870, 1000 + top / 2 + 1, 700, 2400, 700], [0, 1500, 2400, 1500])]);
      const { r, c } = core(w, 1000, 680);
      run(w, 120);
      expect(w.jy[c]!, `${top}/${bottom}`).toBeGreaterThan(690);
      flee(w, r, 1, 500);
      expect(w.jx[c]!, `${top}/${bottom}`).toBeGreaterThan(1100);
    }
  });
});

describe('a loose Core and the rigs', () => {
  /** A rig that stands at 400, and how it lies after so many ticks with a Core that does as it is told; or without one. */
  const beside = (from: number | null, act: (w: World, r: number) => void, ticks: number): { rig: number[]; core: { x: number; y: number; hp: number }; hp: number } => {
    const w = flat();
    const other = addRig(w, crawlerRig(1, 400, FLOOR - 39));
    run(w, 200);
    const at = from === null ? 1e6 : from, { r, c } = core(w, at, FLOOR - CORE_R);
    for (let i = 0; i < ticks; i++) { act(w, r); run(w, 1); }
    const rig: number[] = [];
    for (let j = w.rigJ0[other]!; j < w.rigJ1[other]!; j++) rig.push(w.jx[j]!, w.jy[j]!, w.jvx[j]!, w.jvy[j]!);
    for (let b = w.rigB0[other]!; b < w.rigB1[other]!; b++) rig.push(w.bWear[b]!, w.bBroken[b]!);
    return { rig, core: { x: w.jx[c]!, y: w.jy[c]!, hp: w.rigHp[r]! }, hp: w.rigHp[other]! };
  };
  const roll = (dir: number) => (w: World, r: number): void => rollCore(w, r, dir);

  it('it rolls straight through one from either side, as over open ground, and the rig does not notice', () => {
    const alone = beside(null, roll(0), 240);
    for (const dir of [1, -1]) {
      const q = beside(400 - 300 * dir, roll(dir), 240);
      expect((q.core.x - 400) * dir).toBeGreaterThan(400);
      expect(q.core.y).toBeCloseTo(FLOOR - CORE_R, 0);
      expect(q.core.hp).toBe(1);
      expect(q.rig).toEqual(alone.rig);
      expect(q.hp).toBe(1);
    }
  });

  it('it gets out from under one that stands over it, and up through it, and nothing lies on it', () => {
    const alone = beside(null, roll(0), 60);
    const under = beside(400, roll(1), 60);
    expect(under.core.x).toBeGreaterThan(520);
    expect(under.rig).toEqual(alone.rig);
    let top = FLOOR;
    const up = beside(400, (w, r) => { if (w.tick === 210) hop(w, r, 90, 100); top = Math.min(top, w.jy[w.rigCore[r]!]!); }, 130);
    expect(top).toBeLessThan(FLOOR - 200);
    // It comes down through the rig again, onto the ground, and not onto the rig.
    expect(beside(400, (w, r) => { if (w.tick === 210) hop(w, r, 90, 100); }, 200).core.y).toBeGreaterThan(FLOOR - CORE_R - 1);
    expect(up.rig).toEqual(beside(null, roll(0), 130).rig);
  });

  it('thrown out in the middle of a heap of rigs it leaves it at once, faster than by a jump, whatever it did before', () => {
    const w = flat();
    const me = addRig(w, starterRig(0, 400, FLOOR - 45));
    run(w, 60);
    // Another one comes down on top of it.
    const other = addRig(w, crawlerRig(1, 410, FLOOR - 190));
    run(w, 60);
    const c = w.rigCore[me]!;
    const x = w.jx[c]!, y = w.jy[c]!;
    for (let j = w.rigJ0[me]!; j < w.rigJ1[me]!; j++) w.jvy[j] = 300;
    expect(eject(w, me, 90)).toBe(true);
    const hp = w.rigHp[me]!;
    let top = y;
    run(w, 80, () => { top = Math.min(top, w.jy[c]!); });
    expect(y - top).toBeGreaterThan(230);
    expect(Math.abs(w.jx[c]! - x)).toBeLessThan(5);
    expect(w.rigHp[me]).toBe(hp);
    expect(w.rigAlive[other]).toBe(1);
  });

  it('its own wreck does not hold it either', () => {
    for (const dir of [1, -1]) {
      const w = flat();
      const { r, c } = core(w, 400, FLOOR - 45, true);
      rollCore(w, r, dir);
      run(w, 90);
      expect((w.jx[c]! - 400) * dir).toBeGreaterThan(200);
    }
  });
});

describe('a loose Core and the ground', () => {
  it('never gets into it or through it, on any map or mission, however thin', () => {
    const rng = makeRng(77);
    let ticks = 0;
    for (const id of [...GAME_MAPS.map((m) => m.id), ...MISSIONS.map((m) => mapIdOf(m.id))]) {
      const w = createWorld({ map: id, seed: 3 });
      const t = w.terrain!, m = mapById(id);
      const all: { r: number; c: number; dir: number }[] = [];
      for (let k = 0; k < 40 && all.length < 6; k++) {
        const x = rngRange(rng, 60, m.w - 60), y = surfaceBelow(t, x, rngRange(rng, 0, m.h));
        if (y >= 0 && !solidAt(t, x, y - 13) && !solidAt(t, x, y - 24)) all.push({ ...core(w, x, y - 13), dir: k % 2 ? 1 : -1 });
      }
      const px = new Float64Array(all.length), py = new Float64Array(all.length);
      for (let i = 0; i < 400; i++) {
        all.forEach((q, k) => {
          if (rngRange(rng, 0, 90) === 0) q.dir = -q.dir;
          // (Now and then a blast.)
          if (rngRange(rng, 0, 150) === 0) { w.jvx[q.c] = rngRange(rng, -700, 700); w.jvy[q.c] = rngRange(rng, -700, 700); }
          rollCore(w, q.r, q.dir);
          if (rngRange(rng, 0, 9) === 0 && grounded(w, q.r)) hop(w, q.r, 90 - 20 * q.dir, 100);
          px[k] = w.jx[q.c]!; py[k] = w.jy[q.c]!;
        });
        run(w, 1);
        all.forEach((q, k) => {
          if (w.rigAlive[q.r] === 0) return;
          ticks++;
          if (rayGround(t, px[k]!, py[k]!, w.jx[q.c]!, w.jy[q.c]!) >= 0) expect.fail(`${id}: from ${px[k]!.toFixed(0)}, ${py[k]!.toFixed(0)} to ${w.jx[q.c]!.toFixed(0)}, ${w.jy[q.c]!.toFixed(0)}`);
        });
      }
    }
    expect(ticks).toBeGreaterThan(40000);
  }, 60000);

  it('two battles full of loose Cores that jump about are the same to the last bit', () => {
    const play = (): string => {
      const s = createMatch({ map: 'terraces', seed: 9, seats: 6, live: true });
      const c = startCombat(s, s.rigs.map(() => null));
      const rng = makeRng(5);
      const acts: LiveInput[] = [];
      for (let seat = 0; seat < 5; seat++) acts.push({ tick: 20 + seat * 30, seat, act: { t: 'eject', angle: 80 + seat * 5 } });
      for (let t = 60; t < 900; t += 7) { const seat = rngRange(rng, 0, 4), x = rngRange(rng, -1, 1) * 100; acts.push({ tick: t, seat, act: t % 2 ? { t: 'steer', x } : { t: 'jump', angle: rngRange(rng, 50, 130), power: 100 } }); }
      for (const a of acts) giveLive(c, a);
      for (let i = 0; i < 1000 && !c.done; i++) stepCombat(c);
      return hashWorld(c.world);
    };
    expect(play()).toBe(play());
  });
});
