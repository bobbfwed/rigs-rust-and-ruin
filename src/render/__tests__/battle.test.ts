// The whole renderer on canvases that draw nothing: it must follow a battle, and never change it.
import { beforeAll, describe, expect, it } from 'vitest';
import { shellIndex } from '../../sim/constants';
import { EV, EV_STRIDE, eject, explodeAt, hashWorld, step } from '../../sim/physics';
import { battle } from '../../sim/scenarios';
import type { Ruin } from '../../sim/types';
import { Renderer } from '../index';
import { calls, fakeCanvas, installFakeDom } from './fakeCanvas';

const STORM: Ruin = { kind: 'storm', left: 300, right: 6000, floor: 2100, next: { left: 700, right: 5600, floor: 2100 } };

beforeAll(installFakeDom);

function renderer(): Renderer {
  const r = new Renderer(fakeCanvas(), { quality: 2 });
  r.resize(1600, 900, 1);
  return r;
}

describe('drawing a battle', () => {
  it('leaves the battle exactly as it is without drawing', () => {
    const plain = battle('gorge', 5);
    const drawn = battle('gorge', 5);
    const r = renderer();
    r.load(drawn.world, { map: 'gorge', seed: 5 });
    for (let i = 0; i < 260; i++) {
      plain.tick();
      drawn.tick();
      r.tick(drawn.world);
      if (i % 3 === 0) {
        r.camera.lookAt(800 + i * 12, 800, i % 2 ? 0.25 : 2.5);
        r.camera.snap();
        r.drawBattle({ alpha: 0.4, dt: 1 / 20, ruin: STORM, next: 'STORM NEXT ROUND' });
      }
      if (i % 65 === 0) expect(hashWorld(drawn.world)).toBe(hashWorld(plain.world));
    }
    expect(hashWorld(drawn.world)).toBe(hashWorld(plain.world));
    expect(calls.drawImage).toBeGreaterThan(5000);
  }, 60000);

  it('answers explosions, holes and lost Cores, and lets everything fade', () => {
    const b = battle('terraces', 3);
    const w = b.world;
    const r = renderer();
    r.load(w, { map: 'terraces', seed: 3 });
    r.tick(w);
    expect(r.effects.alive).toBe(0);
    const c = w.rigCore[0]!;
    explodeAt(w, w.jx[c]! + 30, w.jy[c]! + 40, shellIndex('howitzer'), 1);
    step(w);
    let kinds = 0;
    for (let i = 0; i < w.nev; i++) kinds |= 1 << w.events[i * EV_STRIDE]!;
    expect(kinds & (1 << EV.EXPLOSION)).not.toBe(0);
    r.tick(w);
    expect(r.effects.alive).toBeGreaterThan(40);
    expect(r.camera.shake).toBeGreaterThan(0);
    eject(w, 0, 80);
    step(w);
    r.tick(w);
    for (let i = 0; i < 60 * 30; i++) r.effects.advance(1 / 60, null);
    expect(r.effects.alive).toBe(0);
  }, 30000);

  it('makes fewer particles at a lower quality', () => {
    const count = (quality: number): number => {
      const b = battle('terraces', 3);
      const r = new Renderer(fakeCanvas(), { quality });
      r.resize(800, 400, 1);
      r.load(b.world, { map: 'terraces', seed: 3 });
      r.effects.explosion(1000, 600, 60, true);
      return r.effects.alive;
    };
    expect(count(0)).toBeLessThan(count(2) * 0.7);
  }, 30000);
});
