// Thrusters, fuel tanks and side jets in the picture.
import { beforeAll, describe, expect, it } from 'vitest';
import { shellIndex } from '../../sim/constants';
import { EV, EV_STRIDE, addRig, burn, createWorld, explodeAt, hashWorld, step } from '../../sim/physics';
import type { World } from '../../sim/physics';
import { RigDraft } from '../../sim/presets';
import { jointKey } from '../../sim/types';
import { findPods } from '../devices';
import { Renderer } from '../index';
import { FLAME_REACH } from '../rigs';
import { calls, fakeCanvas, installFakeDom } from './fakeCanvas';

beforeAll(installFakeDom);

/** Two thrusters under two arms, a tank on top, side jets. */
function flyer(high = 60): { w: World; r: number } {
  const w = createWorld({ floorY: 500 });
  const d = new RigDraft(0, 0, 500 - high);
  for (const s of [-1, 1]) d.beam(2 * s, 0, 6 * s, 0, 'steel').beam(2 * s, 2, 6 * s, 0, 'steel').beam(6 * s, 0, 9 * s, -1, 'steel').beam(2 * s, -2, 9 * s, -1, 'steel').part(6 * s, 0, 'thruster', 0);
  d.beam(-2, -2, 0, -5, 'steel').beam(2, -2, 0, -5, 'steel').part(0, -5, 'tank');
  d.rig.gear = 'jets';
  return { w, r: addRig(w, d.rig) };
}
function shown(w: World, quality = 2): Renderer {
  const v = new Renderer(fakeCanvas(), { quality });
  v.resize(1600, 900, 1);
  v.load(w, {});
  v.camera.lookAt(0, 440, 3);
  v.camera.snap();
  return v;
}

describe('thrusters', () => {
  it('drawing them changes nothing', () => {
    const a = flyer(), b = flyer();
    const v = shown(b.w);
    const before = calls.drawImage;
    for (let i = 0; i < 200; i++) {
      for (const { w, r } of [a, b]) { burn(w, r, i % 60 > 10); if (i === 120) explodeAt(w, 0, w.jy[w.rigCore[r]!]! - 60, shellIndex('mortar'), -1); step(w); }
      v.tick(b.w);
      v.drawBattle({ alpha: 0.5, dt: 1 / 60 });
    }
    expect(hashWorld(b.w)).toBe(hashWorld(a.w));
    expect(calls.drawImage).toBeGreaterThan(before + 1000);
  });

  it('catch at once, die down after, and one that is shot off has no flame', () => {
    const { w, r } = flyer();
    const v = shown(w);
    const go = (on: boolean, n: number): void => { for (let i = 0; i < n; i++) { burn(w, r, on); step(w); v.tick(w); } };
    go(false, 3);
    expect(v.rigs.burn[r]).toBe(0);
    go(true, 12);
    expect(v.rigs.burn[r]).toBeGreaterThan(0.9);
    go(false, 5);
    expect(v.rigs.burn[r]).toBeGreaterThan(0.1);
    expect(v.rigs.cough[r]).toBe(0);
    go(false, 40);
    expect(v.rigs.burn[r]).toBe(0);
    go(true, 12);
    const j = w.rigKeys[r]!.get(jointKey(6, 0))!;
    expect(v.rigs.burns(w, j)).toBe(true);
    w.jPart[j] = -1;
    expect(v.rigs.burns(w, j)).toBe(false);
  });

  it('cough when the fuel has run out, not when they are let go', () => {
    const { w, r } = flyer();
    const v = shown(w);
    for (let i = 0; i < 20; i++) { burn(w, r, true); step(w); v.tick(w); }
    burn(w, r, false);
    w.rigDry[r] = 1;
    step(w);
    v.tick(w);
    expect(v.rigs.cough[r]).toBeGreaterThan(0.5);
    let flames = 0;
    for (let i = 0; i < 90; i++) { step(w); v.tick(w); if (i > 25 && v.rigs.burn[r]! > 0.3) flames++; }
    expect(flames).toBeGreaterThan(0);
    expect([v.rigs.cough[r], v.rigs.burn[r]]).toEqual([0, 0]);
  });

  it('strike the ground when they are near it', () => {
    const near = flyer(40), far = flyer(300);
    for (const o of [near, far]) {
      const v = shown(o.w);
      for (let i = 0; i < 4; i++) { burn(o.w, o.r, true); step(o.w); v.tick(o.w); }
      const room = v.rigs.room[0]!;
      if (o === near) expect(room).toBeLessThan(45);
      else expect(room).toBe(FLAME_REACH);
    }
  });
});

describe('a fuel tank', () => {
  it('goes up in fire that is over soon, larger the fuller it was; burning drops only at the best quality', () => {
    const blast = (full: number, quality: number): { n: number; drops: number } => {
      const { w } = flyer();
      const v = shown(w, quality);
      v.tick(w);
      w.events.set([EV.TANK, 0, 400, 0, full, 30 + 46 * full, -1, 0], w.nev++ * EV_STRIDE);
      v.tick(w);
      const n = v.effects.alive, drops = v.effects.drops.n;
      for (let i = 0; i < 60 * 9; i++) v.effects.advance(1 / 60, null);
      expect(v.effects.alive).toBe(0);
      return { n, drops };
    };
    const empty = blast(0, 2), full = blast(1, 2), phone = blast(1, 1);
    expect(full.n).toBeGreaterThan(empty.n * 1.3);
    expect(full.drops).toBeGreaterThan(empty.drops);
    expect(phone.drops).toBe(0);
    expect(phone.n).toBeLessThan(full.n);
  });
});

describe('a fuel tank in the dark', () => {
  it('is only a flash at the edge of the picture, also when its rig is in sight', () => {
    const { w } = flyer();
    const v = shown(w);
    v.tick(w);
    (v.eyes as unknown as { spot: () => boolean }).spot = (): boolean => false;
    w.events.set([EV.TANK, 3000, 400, 0, 1, 76, -1, 0], w.nev++ * EV_STRIDE);
    v.tick(w);
    expect([v.effects.flares.n, v.effects.puffs.n, v.effects.drops.n, v.effects.far.n]).toEqual([0, 0, 0, 1]);
  });
});

describe('where the side jets sit', () => {
  it('at both ends, at about the height of the Core, on joints without a part; and further in when an end is gone', () => {
    //          Core  left   right  low right  high left  a bit further in
    const x = [0, -90, 90, 95, -70, 60], y = [0, -10, -10, 80, -150, 0];
    const out = new Int32Array(2);
    findPods(x, y, 0, 6, (j) => j !== 0, out, 0);
    expect([...out]).toEqual([1, 2]);
    findPods(x, y, 0, 6, (j) => j !== 0 && j !== 2, out, 0);
    expect([...out]).toEqual([1, 3]);
    findPods(x, y, 0, 6, () => false, out, 0);
    expect([...out]).toEqual([-1, -1]);
  });
});
