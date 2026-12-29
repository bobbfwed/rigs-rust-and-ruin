// What lies about in a mission: drawn while building and in the battle, and only looked at.

import { beforeAll, describe, expect, it } from 'vitest';
import { MISSIONS, addMission, createMission, groundOf, hashState, startCombat, stepCombat } from '../../sim/index';
import type { MissionDef } from '../../sim/index';
import { addRig, createWorld, hashWorld } from '../../sim/physics';
import { Renderer } from '../index';
import { Markers } from '../markers';
import { gearPoints } from '../things';
import { calls, fakeCanvas, installFakeDom } from './fakeCanvas';

beforeAll(installFakeDom);
const all: MissionDef = {
  ...MISSIONS.find(m => m.id === 's1m01')!, id: 's1m94',
  things: [
    { t: 'cog', id: 'c', x: 360, y: 520 }, { t: 'lamp', id: 'l', x: 420, y: 500, hits: 2 }, { t: 'lamp', id: 'k', x: 460, y: 480, path: { x: 520, y: 480, secs: 2 } },
    { t: 'mine', id: 'm', x: 560, y: 600 }, { t: 'can', id: 'f', x: 250, y: 560, fuel: 50 },
  ],
  goal: { t: 'reach', zone: { x: 380, y: 400, w: 220, h: 220 } },
};

it('a friend that only stands about has a sign where it is, and none at the edge', () => {
  const signs = (bystander: boolean, x: number): number => {
    const m = new Markers(), n = calls.drawImage, g = fakeCanvas().getContext('2d') as never;
    m.setPlayers(['Bone'], -1, [], [], [bystander]);
    const rigs = { shown: [1], boxX0: [x], boxX1: [x + 40], boxY0: [100], boxY1: [140] } as never, world = { nr: 1, rigAlive: [1], rigSeat: [0] } as never;
    m.draw(g, world, rigs, { K: 1, left: 0, top: 0, right: 800, bottom: 400, ratio: 1 }, 1, true, { padL: 0, padT: 0, padR: 0, padB: 0 });
    return calls.drawImage - n;
  };
  expect([signs(false, 300), signs(true, 300), signs(false, 1200), signs(true, 1200)]).toEqual([1, 1, 1, 0]);
});

describe('drawing a mission', () => {
  it('changes nothing in its battle, and goes on when things are taken', () => {
    addMission(all);
    const state = createMission(all.id), bare = startCombat(state, [null]), c = startCombat(state, [null]);
    const r = new Renderer(fakeCanvas(), {});
    r.resize(800, 400, 1);
    r.load(c.world, { map: state.map, seed: state.seed, mission: { def: all, run: c.mission } });
    r.camera.lookAt(420, 540, 1.2);
    r.camera.snap();
    for (let i = 0; i < 90; i++) {
      stepCombat(c); stepCombat(bare);
      r.tick(c.world);
      if (i === 40) { c.mission!.things[0]!.goneAt = c.tick; bare.mission!.things[0]!.goneAt = bare.tick; r.things.dim = true; }
      if (i % 3 === 0) { calls.drawImage = 0; r.drawBattle({ alpha: 0.5, dt: 0.05 }); expect(calls.drawImage).toBeGreaterThan(0); }
    }
    expect(hashWorld(c.world)).toBe(hashWorld(bare.world));
    r.destroy();
  });
  it('shows it while it is being built for, and nothing of it in a match', () => {
    const state = createMission(all.id), before = hashState(state), w = createWorld({ terrain: groundOf(state), seed: 1, wind: 0 });
    addRig(w, state.rigs[0]!);
    const r = new Renderer(fakeCanvas(), {});
    r.resize(800, 400, 1);
    r.load(w, { map: state.map, seed: state.seed, mission: { def: all, run: null } });
    expect(r.things.any).toBe(true);
    r.drawBattle({ alpha: 1, dt: 0.02 });
    r.load(w, { map: state.map, seed: state.seed });
    expect(r.things.any).toBe(false);
    r.drawBattle({ alpha: 1, dt: 0.02 });
    expect(hashState(state)).toBe(before);
    r.destroy();
  });
  it('a gear has its teeth evenly around it', () => {
    const p = gearPoints(8, 10, 7), far = p.filter((_, i) => i % 2 === 0).map((x, i) => Math.hypot(x, p[i * 2 + 1]!));
    expect(p).toHaveLength(8 * 4 * 2);
    expect([Math.min(...far), Math.max(...far)].map(v => Math.round(v * 100) / 100)).toEqual([7, 10]);
  });
});
