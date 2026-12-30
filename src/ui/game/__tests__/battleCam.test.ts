import { describe, expect, it } from 'vitest';
import { Camera } from '../../../render/camera';
import { CELL, startCombat } from '../../../sim/index';
import { EV } from '../../../sim/physics';
import type { World } from '../../../sim/physics';
import { BattleCam } from '../battleCam';
import { toMap } from '../miniMap';
import { testMatch } from './helpers';

function setup(): { cam: Camera; w: World; bc: BattleCam; core: (i: number) => { x: number; y: number } } {
  const w = startCombat(testMatch(3), [null, null, null]).world;
  const cam = new Camera();
  cam.setView(1600, 900);
  cam.setBounds(0, 0, w.terrain!.w * CELL, w.terrain!.h * CELL);
  return { cam, w, bc: new BattleCam(cam, () => false), core: i => ({ x: w.jx[w.rigCore[i]!]!, y: w.jy[w.rigCore[i]!]! }) };
}
const near = (cam: Camera, p: { x: number; y: number }): boolean => Math.abs(cam.tx - p.x) < 800 / cam.tk && Math.abs(cam.ty - p.y) < 450 / cam.tk;

describe('the camera of a battle', () => {
  it('stays with the own rig, does not show where an unseen one is, and goes where it is told', () => {
    const { cam, w, bc, core } = setup();
    bc.begin(true);
    bc.update(w, 0, -1, () => false);
    expect(near(cam, core(0))).toBe(true);
    const alone = [cam.tx, cam.ty, cam.tk];
    bc.follow = 1; // a tap on a player nobody sees: back to the own rig
    bc.update(w, 0, 1, i => i !== 1);
    expect(bc.follow).toBe('me');
    expect([cam.tx, cam.ty, cam.tk]).toEqual(alone);
    bc.follow = 1;
    bc.update(w, 0, 1, () => true);
    expect(near(cam, core(1))).toBe(true);
    bc.follow = 'free';
    cam.lookAt(500, 500, 1);
    bc.update(w, 0, -1, () => true);
    expect([cam.tx, cam.ty]).toEqual([800, 500]); // (held inside the map)
  });
  it('comes close to the own rig while nobody is near, and backs off when something goes off beside it', () => {
    const { cam, w, bc, core } = setup();
    bc.begin(true);
    for (let i = 0; i < 100; i++) bc.update(w, 0, -1, () => false);
    const close = cam.tk;
    expect(near(cam, core(0))).toBe(true);
    w.nev = 1;
    w.events.set([EV.EXPLOSION, core(0).x + 900, core(0).y, 30], 0);
    bc.take(w);
    bc.update(w, 0, -1, () => false);
    expect(cam.tk).toBeLessThan(close * 0.7);
  });
  it('goes over to the action when the own rig is out', () => {
    const { w, bc } = setup();
    bc.begin(true);
    w.rigAlive[0] = 0;
    bc.update(w, 0, -1, () => true);
    expect(bc.follow).toBe('action');
  });
});

interface Fight { cam: Camera; w: World; bc: BattleCam; hands: NonNullable<BattleCam['hands']>; run: (n: number, sees?: boolean) => void; at: (rig: number) => { x: number; y: number }; g: number }
describe('the guardian of a mission', () => {
  /** The own rig at `x`, steered by hand, and the guardian (rig 1) `far` to its right. `run` lets time pass for the camera only. */
  function fight(far: number, small = false): Fight {
    const { cam, w } = setup(), bc = new BattleCam(cam, () => small), a = w.rigCore[0]!, g = w.rigCore[1]!;
    if (small) cam.setView(844, 390);
    w.jx[a] = 1500; w.jy[a] = 1000; w.jx[g] = 1500 + far; w.jy[g] = 1010;
    bc.begin(true);
    bc.guardian = 1;
    const hands = { loose: false, near: null as number | null, x: 60, y: -10, byHand: false };
    bc.hands = hands;
    const run = (n: number, sees = true): void => { for (let i = 0; i < n; i++) { bc.update(w, 0, -1, () => sees); cam.update(1 / 60); } };
    /** Where the Core of a rig is on the screen, once the camera has arrived. */
    const at = (rig: number): { x: number; y: number } => ({ x: (w.jx[w.rigCore[rig]!]! - cam.tx) * cam.tk + cam.w / 2, y: (w.jy[w.rigCore[rig]!]! - cam.ty) * cam.tk + cam.h / 2 });
    return { cam, w, bc, hands, run, at, g };
  }
  /** What the camera does with the same hands and no guardian. */
  const usual = (far: number, small = false): number[] => { const f = fight(far, small); f.bc.guardian = -1; f.run(1); return [f.cam.tx, f.cam.ty, f.cam.tk]; };

  it('is in the picture together with the own rig', () => {
    const f = fight(1400);
    f.run(200);
    expect(f.at(0).x).toBeGreaterThan(80);
    expect(f.at(1).x).toBeLessThan(1600 - 80);
    expect(f.cam.tk).toBeGreaterThan(0.8);
    // On the left just as well.
    f.w.jx[f.g] = 300;
    f.run(300);
    expect(f.at(1).x).toBeGreaterThan(80);
    expect(f.at(0).x).toBeLessThan(1600 - 80);
  });
  it('is above the thumbs on a phone, and so is the own rig', () => {
    const f = fight(1400, true);
    f.run(200);
    for (const p of [f.at(0), f.at(1)]) { expect(p.x).toBeGreaterThan(40); expect(p.x).toBeLessThan(844 - 40); expect(p.y).toBeGreaterThan(20); expect(p.y).toBeLessThan(195); }
    expect(f.cam.tk).toBeGreaterThanOrEqual(0.4);
  });
  it('does not make the own rig too small: from too far away the picture is the usual one', () => {
    for (const small of [false, true]) {
      const f = fight(3000, small);
      f.run(200);
      expect([f.cam.tx, f.cam.ty, f.cam.tk]).toEqual(usual(3000, small));
    }
  });
  it('changes nothing where the usual picture has both', () => {
    const f = fight(300);
    f.run(200);
    [f.cam.tx, f.cam.ty, f.cam.tk].forEach((v, i) => { expect(v).toBeCloseTo(usual(300)[i]!, 6); });
  });
  it('comes and goes in a glide, and says so while it does', () => {
    const f = fight(3000), step = (): number => { const { tk } = f.cam, x = f.at(0).x; f.run(1); return Math.max(Math.abs(Math.log(f.cam.tk / tk)), Math.abs(f.at(0).x - x) / f.cam.w); };
    f.run(50);
    expect(f.bc.turning).toBe(false);
    f.w.jx[f.g] = 2900;
    let most = 0;
    for (let i = 0; i < 60; i++) { most = Math.max(most, step()); if (i < 40) expect(f.bc.turning).toBe(true); }
    f.run(100);
    expect(f.bc.turning).toBe(false);
    const both = f.cam.tk;
    // Destroyed: the picture stays there for a moment, and goes back to the usual one.
    f.w.rigAlive[1] = 0;
    f.run(60);
    expect(f.cam.tk).toBe(both);
    for (let i = 0; i < 100; i++) most = Math.max(most, step());
    expect([f.cam.tx, f.cam.ty, f.cam.tk]).toEqual(usual(3000));
    expect(most).toBeLessThan(0.03);
  });
  it('is not betrayed while it is not seen, and gives way to the zoom the player sets and to a loose Core', () => {
    const f = fight(1400);
    f.run(200, false);
    expect([f.cam.tx, f.cam.ty, f.cam.tk]).toEqual(usual(1400));
    f.run(200);
    expect(f.cam.tk).toBeLessThan(1);
    f.hands.near = 1.3; f.hands.byHand = true;
    f.run(1);
    expect(f.cam.tk).toBe(1.3);
    f.hands.near = null; f.hands.byHand = false;
    f.run(200);
    expect(f.cam.tk).toBeLessThan(1);
    f.hands.loose = true;
    f.run(200);
    expect(f.cam.tk).toBe(1.45);
  });
});

describe('the overview', () => {
  it('turns a point of the strip into a place on the map, and never leaves it', () => {
    expect(toMap(170, 37, 340, 74, 12000, 2600)).toEqual({ x: 6000, y: 1300 });
    expect(toMap(-20, 900, 340, 74, 12000, 2600)).toEqual({ x: 0, y: 2600 });
  });
});
