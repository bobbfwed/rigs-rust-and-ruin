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

describe('the overview', () => {
  it('turns a point of the strip into a place on the map, and never leaves it', () => {
    expect(toMap(170, 37, 340, 74, 12000, 2600)).toEqual({ x: 6000, y: 1300 });
    expect(toMap(-20, 900, 340, 74, 12000, 2600)).toEqual({ x: 0, y: 2600 });
  });
});
