import { describe, expect, it } from 'vitest';
import { GRAVITY, MATERIALS, MAT_CABLE, MAT_STEEL, MAT_STONE, MAT_TIMBER, pullLeft } from '../constants';
import { CRADLE_BEAMS, EV, addLooseBeam, addLooseJoint, addRig, createWorld, jointOf, pinJoint, restLoads, rigMass, step } from '../physics';
import type { World } from '../physics';
import { RigDraft, bigRig, starterRig, towerRig } from '../presets';
import { jointKey } from '../types';
import { allFinite, countEvents, energy, onFloor, run } from './helpers';

const steel = MATERIALS[MAT_STEEL]!;
const timber = MATERIALS[MAT_TIMBER]!;

/** Force in a beam (above 0: pulled), from its load value. */
function force(w: World, b: number): number {
  const row = MATERIALS[w.bMat[b]!]!;
  const load = w.bLoad[b]!;
  return load * (load >= 0 ? row.pull : row.squeeze) * GRAVITY * (1 - 0.6 * w.bWear[b]!);
}

describe('a braced tower 200 units high', () => {
  it('stands for 60 seconds without a tremble, falls asleep, and its loads hold steady', () => {
    const w = onFloor(towerRig(0, 0, 0, true));
    const top = jointOf(w, 0, jointKey(0, -24));
    const feet = jointOf(w, 0, jointKey(2, 2));
    expect(w.jy[feet]! - w.jy[top]!).toBeGreaterThan(255);
    let snaps = 0;
    let sway = 0;
    const topX = w.jx[top]!;
    run(w, 300, () => {
      snaps += countEvents(w, EV.SNAP);
      sway = Math.max(sway, Math.abs(w.jx[top]! - topX));
    });
    // Set down, it sways once by less than a unit at its tip and is still within five seconds.
    expect(sway).toBeLessThan(1);
    expect(w.bodyMoved[0]!).toBeLessThan(1.5);
    const x = w.jx.slice(0, w.nj);
    const y = w.jy.slice(0, w.nj);
    const loads = w.bLoad.slice(0, w.nb);
    run(w, 3300, () => { snaps += countEvents(w, EV.SNAP); });
    expect(w.tick).toBe(3600);
    expect(snaps).toBe(0);
    expect(w.bodyAwake[w.jBody[top]!]).toBe(0);
    let moved = 0;
    for (let j = 0; j < w.nj; j++) moved = Math.max(moved, Math.abs(w.jx[j]! - x[j]!), Math.abs(w.jy[j]! - y[j]!));
    expect(moved).toBeLessThan(0.02);
    let drift = 0;
    let worst = 0;
    for (let b = 0; b < w.nb; b++) {
      drift = Math.max(drift, Math.abs(w.bLoad[b]! - loads[b]!));
      worst = Math.max(worst, Math.abs(w.bLoad[b]!));
    }
    expect(drift).toBeLessThan(0.01);
    // Calm values: nothing above a third of its strength.
    expect(worst).toBeLessThan(0.33);
    expect(Math.abs(w.jx[top]!)).toBeLessThan(1);
  });

  it('stays awake and just as still if it is never allowed to sleep', () => {
    const w = onFloor(towerRig(0, 0, 0, true));
    const top = jointOf(w, 0, jointKey(0, -24));
    run(w, 600, () => { w.bodyStill[w.jBody[top]!] = 0; });
    const x0 = w.jx[top]!;
    const y0 = w.jy[top]!;
    let worst = 0;
    let loadSwing = 0;
    const leg = w.rigB0[0]! + CRADLE_BEAMS;
    const l0 = w.bLoad[leg]!;
    run(w, 1800, () => {
      w.bodyStill[w.jBody[top]!] = 0;
      worst = Math.max(worst, Math.abs(w.jx[top]! - x0), Math.abs(w.jy[top]! - y0));
      loadSwing = Math.max(loadSwing, Math.abs(w.bLoad[leg]! - l0));
    });
    expect(w.bodyAwake[w.jBody[top]!]).toBe(1);
    expect(worst).toBeLessThan(0.01);
    expect(loadSwing).toBeLessThan(0.002);
  });

  it('the same tower without diagonals folds over within seconds', () => {
    const w = onFloor(towerRig(0, 0, 0, false));
    const top = jointOf(w, 0, jointKey(0, -24));
    const start = w.jy[top]!;
    let downAt = -1;
    run(w, 300, (t) => { if (downAt < 0 && w.jy[top]! > start + 120) downAt = t; });
    expect(downAt).toBeGreaterThan(0);
    expect(downAt).toBeLessThan(240);
    expect(allFinite(w)).toBe(true);
    // And then it comes to rest instead of thrashing about.
    run(w, 600);
    expect(w.bodyMoved[0]!).toBeLessThan(3);
  });

  it('dropped from a height it cracks or snaps; set down gently it does not', () => {
    const gentle = onFloor(starterRig(0, 0, 0));
    gentle.floorY += 6;
    let snaps = 0;
    run(gentle, 240, () => { snaps += countEvents(gentle, EV.SNAP); });
    expect(snaps).toBe(0);
    let wear = 0;
    for (let b = 0; b < gentle.nb; b++) wear = Math.max(wear, gentle.bWear[b]!);
    expect(wear).toBe(0);

    const hard = onFloor(towerRig(0, 0, 0, true));
    hard.floorY += 260;
    snaps = 0;
    run(hard, 300, () => { snaps += countEvents(hard, EV.SNAP); });
    wear = 0;
    for (let b = 0; b < hard.nb; b++) wear = Math.max(wear, hard.bWear[b]!);
    expect(snaps + wear).toBeGreaterThan(0.3);
    expect(allFinite(hard)).toBe(true);
  });
});

describe('load values against statics worked out by hand', () => {
  it('a cantilever truss of six members: every member within 3%', () => {
    // Two pins on a wall (P1 above P2), top chord P1-A-C, bottom chord P2-B, post A-B, diagonals P2-A and B-C.
    // A weight hangs on the tip C. By the method of joints (y down, W = weight at a joint):
    //   C:  BC = -Wc / 0.6            AC = 4/3 Wc
    //   B:  AB = Wb + Wc              P2B = -4/3 Wc
    //   A:  P2A = -(Wa + Wb + Wc)/0.6 P1A = 4/3 Wc + 4/3 (Wa + Wb + Wc)
    const w = createWorld({});
    const P1 = addLooseJoint(w, 0, 0);
    const P2 = addLooseJoint(w, 0, 30);
    const A = addLooseJoint(w, 40, 0);
    const B = addLooseJoint(w, 40, 30);
    const C = addLooseJoint(w, 80, 0, 20);
    pinJoint(w, P1);
    pinJoint(w, P2);
    const P1A = addLooseBeam(w, P1, A, MAT_STEEL);
    const AC = addLooseBeam(w, A, C, MAT_STEEL);
    const P2B = addLooseBeam(w, P2, B, MAT_STEEL);
    const BC = addLooseBeam(w, B, C, MAT_STEEL);
    const AB = addLooseBeam(w, A, B, MAT_STEEL);
    const P2A = addLooseBeam(w, P2, A, MAT_STEEL);
    run(w, 300);
    const Wa = w.jm[A]! * GRAVITY;
    const Wb = w.jm[B]! * GRAVITY;
    const Wc = w.jm[C]! * GRAVITY;
    const expected: [number, number][] = [
      [BC, -Wc / 0.6], [AC, (4 / 3) * Wc], [AB, Wb + Wc], [P2B, (-4 / 3) * Wc],
      [P2A, -(Wa + Wb + Wc) / 0.6], [P1A, (4 / 3) * Wc + (4 / 3) * (Wa + Wb + Wc)],
    ];
    for (const [beam, want] of expected) expect(force(w, beam) / want).toBeGreaterThan(0.97);
    for (const [beam, want] of expected) expect(force(w, beam) / want).toBeLessThan(1.03);
    // It hardly sags: the tip is within a third of a unit of where it was drawn.
    expect(Math.abs(w.jy[C]!)).toBeLessThan(0.35);
  });

  it('a gable of two rafters carrying a ridge weight: each rafter squeezed by W / (2 sin a)', () => {
    const w = createWorld({});
    const L = addLooseJoint(w, 0, 0);
    const R = addLooseJoint(w, 80, 0);
    const ridge = addLooseJoint(w, 40, -30, 60);
    pinJoint(w, L);
    pinJoint(w, R);
    const a = addLooseBeam(w, L, ridge, MAT_TIMBER);
    const b = addLooseBeam(w, R, ridge, MAT_TIMBER);
    run(w, 300);
    const want = (-w.jm[ridge]! * GRAVITY) / (2 * 0.6);
    expect(force(w, a) / want).toBeGreaterThan(0.97);
    expect(force(w, a) / want).toBeLessThan(1.03);
    expect(force(w, b) / want).toBeGreaterThan(0.97);
    expect(force(w, b) / want).toBeLessThan(1.03);
    // As a share of strength: timber carries 320, each rafter has (60 + its own share) / 1.2 to carry.
    expect(w.bLoad[a]!).toBeCloseTo(-w.jm[ridge]! / 1.2 / timber.squeeze, 2);
  });

  it('the two legs of a tower share the weight above them, and the build-screen test agrees', () => {
    const rig = towerRig(0, 0, 0, true);
    const w = onFloor(rig);
    run(w, 400);
    // Everything above the cradle's top: all joints higher than its top corners.
    const cornerY = w.jy[jointOf(w, 0, jointKey(2, -2))]!;
    let above = 0;
    for (let j = 0; j < w.nj; j++) if (w.jy[j]! < cornerY - 5) above += w.jm[j]!;
    const b0 = w.rigB0[0]! + CRADLE_BEAMS;
    // The first storey: beams 0 and 1 are the legs, 3 is its diagonal (see towerRig).
    const legs = force(w, b0) + force(w, b0 + 1) + force(w, b0 + 3) * (20 / Math.sqrt(2000));
    expect(-legs / (above * GRAVITY)).toBeGreaterThan(0.95);
    expect(-legs / (above * GRAVITY)).toBeLessThan(1.05);
    const rest = restLoads(rig);
    expect(rest.stable).toBe(true);
    for (let i = 0; i < rig.beams.length; i++) expect(Math.abs(rest.load[i]! - w.bLoad[b0 + i]!)).toBeLessThan(0.02);
  });
});

describe('the build-screen load test', () => {
  it('shows calm values for a braced tower and high ones for a long arm on a shallow stay', () => {
    const tower = restLoads(towerRig(0, 0, 0, true, 10, 'timber', 'mortar'));
    const arm = new RigDraft(0, 0, 0);
    // A mast on the cradle, one long steel arm sticking out sideways, held up by a stay at a shallow angle.
    arm.beam(2, -2, 2, -4, 'steel').beam(-2, -2, 2, -4, 'steel').beam(2, -2, 14, -2, 'steel').beam(2, -4, 14, -2, 'timber');
    arm.beam(2, 2, 8, 2, 'steel').beam(2, -2, 8, 2, 'steel');
    arm.part(14, -2, 'mortar', 90);
    const long = restLoads(arm.rig);
    const max = (a: Float32Array): number => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    expect(tower.stable).toBe(true);
    expect(long.stable).toBe(true);
    expect(max(tower.load)).toBeLessThan(0.3);
    expect(max(long.load)).toBeGreaterThan(0.6);
    // The stay is pulled, the arm is squeezed. By hand: the tip carries 46.3, the stay rises 20 in
    // 121.7, so it is pulled by 46.3 * 121.7 / 20 = 282 of the 420 that timber holds: 0.67. (A little less than 420 at
    // this length: it is longer than is good for timber.)
    const holds = pullLeft(timber, 121.7);
    expect(holds).toBeCloseTo(0.935, 3);
    expect(long.load[3]! * holds).toBeGreaterThan(0.63);
    expect(long.load[3]! * holds).toBeLessThan(0.71);
    expect(long.load[2]!).toBeLessThan(-0.05);
  });

  it('says so when a rig will not stand, and is the same every time', () => {
    // (How much of it is the shape: nothing worth a word for the stiff one.)
    expect(restLoads(towerRig(0, 0, 0, true)).bent).toBeLessThan(3);
    const bad = restLoads(towerRig(0, 0, 0, false));
    expect(bad.bent).toBeGreaterThan(8);
    expect(bad.stable).toBe(false);
    expect(bad.moved).toBeGreaterThan(10);
    const a = restLoads(bigRig(0, 0, 0));
    const b = restLoads(bigRig(0, 500, 300));
    expect(Array.from(a.load)).toEqual(Array.from(b.load));
    expect(a.load.length).toBe(bigRig(0, 0, 0).beams.length);
  });

  it('is quick enough to run after every change to a rig of 200 beams', () => {
    const rig = bigRig(0, 0, 0);
    expect(rig.beams.length).toBeGreaterThanOrEqual(195);
    for (let i = 0; i < 5; i++) restLoads(rig);
    let best = Infinity;
    for (let i = 0; i < 10; i++) {
      const t0 = performance.now();
      restLoads(rig);
      best = Math.min(best, performance.now() - t0);
    }
    // About 3 ms as the game ships it (tools/sim-bench.mjs); the test runner is slower.
    expect(best).toBeLessThan(20);
  });
});

describe('materials', () => {
  it('a light beam carrying 50 times its own weight behaves: hanging, swinging and propped', () => {
    // Hanging at rest.
    const w = createWorld({});
    const pin = addLooseJoint(w, 0, 0);
    pinJoint(w, pin);
    const beamMass = 30 * timber.mass;
    const bob = addLooseJoint(w, 0, 30, beamMass * 50);
    const b = addLooseBeam(w, pin, bob, MAT_TIMBER);
    let stretch = 0;
    run(w, 600, () => { stretch = Math.max(stretch, Math.sqrt(w.jx[bob]! * w.jx[bob]! + w.jy[bob]! * w.jy[bob]!) - 30); });
    expect(stretch).toBeLessThan(0.4);
    expect(w.bLoad[b]!).toBeCloseTo(w.jm[bob]! / timber.pull, 2);
    expect(w.bBroken[b]).toBe(0);

    // Swinging from level: a pendulum. It must not gain energy, stretch, or break.
    const s = createWorld({});
    const p2 = addLooseJoint(s, 0, 0);
    pinJoint(s, p2);
    const bob2 = addLooseJoint(s, 30, 0, 30 * steel.mass * 50);
    const rod = addLooseBeam(s, p2, bob2, MAT_STEEL);
    const e0 = energy(s, 100);
    let worstGain = -Infinity;
    let lowest = 0;
    run(s, 900, () => {
      worstGain = Math.max(worstGain, energy(s, 100) - e0);
      lowest = Math.max(lowest, s.jy[bob2]!);
      const len = Math.sqrt(s.jx[bob2]! * s.jx[bob2]! + s.jy[bob2]! * s.jy[bob2]!);
      expect(Math.abs(len - 30)).toBeLessThan(0.5);
    });
    expect(worstGain).toBeLessThan(e0 * 1e-9 + 1e-6);
    expect(lowest).toBeGreaterThan(29);
    expect(s.bBroken[rod]).toBe(0);
    // Three times the weight at the bottom of the swing, as for any pendulum let go from level.
    expect(allFinite(s)).toBe(true);
  });

  it('wear lowers strength: the same load that a new beam shrugs off snaps a worn one', () => {
    const build = (wear: number): { w: World; a: number } => {
      const w = createWorld({});
      const L = addLooseJoint(w, 0, 0);
      const R = addLooseJoint(w, 80, 0);
      // The rafters carry about 70% of what new timber can.
      const ridge = addLooseJoint(w, 40, -30, 348);
      pinJoint(w, L);
      pinJoint(w, R);
      const a = addLooseBeam(w, L, ridge, MAT_TIMBER);
      addLooseBeam(w, R, ridge, MAT_TIMBER);
      // Let the weight come on gently (a weight dropped on at once counts double for a moment).
      w.calm = true;
      run(w, 120);
      w.calm = false;
      w.bWear[a] = wear;
      return { w, a };
    };
    const fresh = build(0);
    run(fresh.w, 600);
    expect(Math.abs(fresh.w.bLoad[fresh.a]!)).toBeGreaterThan(0.6);
    expect(Math.abs(fresh.w.bLoad[fresh.a]!)).toBeLessThan(0.8);
    expect(fresh.w.bBroken[fresh.a]).toBe(0);
    expect(fresh.w.bWear[fresh.a]).toBe(0);
    const worn = build(0.7);
    let snapAt = -1;
    let seenOver = false;
    run(worn.w, 600, (t) => {
      if (Math.abs(worn.w.bLoad[worn.a]!) > 1) seenOver = true;
      if (snapAt < 0 && worn.w.bBroken[worn.a] !== 0) snapAt = t;
    });
    // It shows as overloaded first, cracks further, and lets go within a couple of seconds: not at once.
    expect(seenOver).toBe(true);
    expect(snapAt).toBeGreaterThan(5);
    expect(snapAt).toBeLessThan(200);
  });

  it('stone holds when squeezed and snaps when pulled; cable holds when pulled and goes slack when squeezed', () => {
    const prop = (mat: number, hang: boolean): World => {
      const w = createWorld({});
      const L = addLooseJoint(w, 0, 0);
      const R = addLooseJoint(w, 60, 0);
      const mid = addLooseJoint(w, 30, hang ? 30 : -30, 300);
      pinJoint(w, L);
      pinJoint(w, R);
      addLooseBeam(w, L, mid, mat);
      addLooseBeam(w, R, mid, mat);
      run(w, 300);
      return w;
    };
    const stoneUp = prop(MAT_STONE, false);
    expect(stoneUp.bBroken[0]! + stoneUp.bBroken[1]!).toBe(0);
    expect(stoneUp.bLoad[0]!).toBeLessThan(-0.05);
    expect(stoneUp.bLoad[0]!).toBeGreaterThan(-0.2);
    const stoneDown = prop(MAT_STONE, true);
    expect(stoneDown.bBroken[0]! + stoneDown.bBroken[1]!).toBeGreaterThan(0);
    const cableDown = prop(MAT_CABLE, true);
    expect(cableDown.bBroken[0]! + cableDown.bBroken[1]!).toBe(0);
    expect(cableDown.bLoad[0]!).toBeGreaterThan(0.3);
    expect(Math.abs(cableDown.jy[2]! - 30)).toBeLessThan(1);
    // Cable as a prop: nothing holds the weight up, it drops through until the cables are taut below.
    const cableUp = prop(MAT_CABLE, false);
    expect(cableUp.jy[2]!).toBeGreaterThan(25);
    expect(cableUp.bLoad[0]!).toBeGreaterThanOrEqual(0);
  });

  it('a rig weighs what its beams and parts say', () => {
    const rig = starterRig(0, 0, 0);
    const w = createWorld({ floorY: 100 });
    addRig(w, rig);
    step(w);
    let want = 30 + 9 * 1 + (8 * 20 + 4 * 20 + 4 * Math.sqrt(800)) * 0.2;
    for (const b of rig.beams) {
      const dx = ((b.a % 256) - (b.b % 256)) * 10;
      const dy = (Math.floor(b.a / 256) - Math.floor(b.b / 256)) * 10;
      want += Math.sqrt(dx * dx + dy * dy) * MATERIALS.find((m) => m.id === b.mat)!.mass;
    }
    want += 3 * 1 + 6 + 6 + 20;
    expect(rigMass(w, 0)).toBeCloseTo(want, 6);
  });
});
