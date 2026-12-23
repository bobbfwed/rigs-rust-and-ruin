// A hop is set by dragging the rig to where it should land: how near does it really come down there?
import { beforeAll, describe, expect, it } from 'vitest';
import { Camera } from '../../../render/camera';
import { createMatch, fuelTank, jointKey } from '../../../sim/index';
import { installFakeDom } from '../../../render/__tests__/fakeCanvas';
import { Editor } from '../editor';
import type { EditorHost } from '../editor';
import { PlanModel } from '../planModel';
import type { Pointers } from '../pointer';

function deskEditor(state: ReturnType<typeof createMatch>, seat = 0): Editor {
  const cam = new Camera();
  cam.setView(1600, 900);
  cam.setBounds(0, -2000, 20000, 6000, 9);
  const none = (): void => undefined;
  const host: EditorHost = {
    touch: false, small: (): boolean => false, view: (): { l: number; t: number; r: number; b: number } => ({ l: 280, t: 80, r: 8, b: 270 }), size: (): { w: number; h: number } => ({ w: 1600, h: 900 }), say: none, sound: none, changed: none,
    mayEdit: (): boolean => true, walls: (): readonly [] => [], nameOf: (): string => '', colorOf: (): number => 0, had: (): null => null, shots: (): readonly [] => [],
  };
  return new Editor(new PlanModel(state, seat), { camera: cam } as never, { drag: null } as Pointers, host);
}
const work = (e: Editor): void => { for (let i = 0; i < 4000; i++) { e.think(performance.now() + 1e6); if (!e.thinking) return; } };

beforeAll(installFakeDom);

describe('a hop by dragging', () => {
  it('lands within half a width of where the rig was put, and level, in nine of ten', () => {
    let near = 0, level = 0, all = 0;
    const list: string[] = [];
    for (const [map, seed] of [['terraces', 5], ['quarry', 7], ['longgorge', 3], ['shelf', 2], ['terraces', 9]] as const) for (const seat of [0, 1]) for (const to of [-0.8, 0.6]) {
      const s = createMatch({ map, seed, seats: 4 }), e = deskEditor(s, seat);
      work(e);
      const id = e.addOrder('hop', 'hop', 120);
      expect(id).not.toBeNull();
      e.selectOrder(id!);
      e.refresh();
      work(e);
      const cam = (e as unknown as { cam: Camera }).cam;
      cam.snap();
      const p = e.hopGrips!.ghost, d = e.press({ id: 1, touch: false, x0: p.x, y0: p.y }, 0, () => { throw new Error('pan'); })!;
      const goal = to * 110 * cam.k;
      for (let i = 1; i <= 8; i++) { d.move(p.x + (goal * i) / 8, p.y); e.think(performance.now() + 1e6); }
      const wish = (e as unknown as { wishes: Map<number, { x: number }> }).wishes.get(id!)!.x;
      d.up(0, 0);
      work(e);
      const o = e.model.get(id!)!.o as Extract<ReturnType<Editor['plan']>['orders'][number], { t: 'hop' }>, j = e.track.jump(o.at)!, at = j.lands === null ? null : e.track.place(null, j.lands);
      all++;
      const half = (e as unknown as { body(): { wide: number } }).body().wide;
      if (at && Math.abs(at.x - wish) <= half) near++;
      if (at && Math.abs(at.tilt) <= 12) level++;
      list.push(`${map} ${seat} ${to}: ${at ? `${Math.round(at.x - wish)} of ${Math.round(half)}, tilt ${at.tilt}` : j.why ?? 'no hop'} (${o.angle}° ${o.power}% ${o.spin ?? 0})`);
    }
    expect(near / all, list.join('\n')).toBeGreaterThanOrEqual(0.9);
    expect(level / all).toBeGreaterThanOrEqual(0.8);
  }, 120_000);
});

describe('a new hop', () => {
  it('lands clearly beside the rig, on ground that stays, and leaves fuel for another', () => {
    const list: string[] = [];
    let beside = 0, safe = 0, two = 0, all = 0;
    for (const map of ['terraces', 'quarry', 'longgorge', 'shelf'] as const) for (const seed of [2, 5]) for (const seat of [0, 1]) {
      const s = createMatch({ map, seed, seats: 4 }), e = deskEditor(s, seat);
      work(e);
      e.selectOrder(e.addOrder('hop', 'hop', 30)!);
      e.refresh();
      work(e);
      const q = e as unknown as { ghostOf(i: unknown): { x: number; y: number }; body(): { wide: number } }, g = q.ghostOf(e.item), widths = Math.abs(g.x - e.rig.x) / (2 * q.body().wide), n = s.ruin.next;
      all++;
      if (widths > 1.2) beside++;
      if (g.x > n.left && g.x < n.right) safe++;
      if (e.fuel() >= e.liftFuel) two++;
      list.push(`${map} ${seed} ${seat}: ${widths.toFixed(2)} widths, ${JSON.stringify(e.item!.o)}, ${e.fuel()} of ${fuelTank(e.rig)} left`);
    }
    expect([beside >= all - 1, safe >= all - 1, two >= all - 1], list.join('\n')).toEqual([true, true, true]);
  }, 120_000);
});

describe('hops and the jump fuel', () => {
  it('playing the plan uses nothing up, and there is room for a second hop, but not for a third, and the row knows why', () => {
    const e = deskEditor(createMatch({ map: 'terraces', seed: 5, seats: 2 }));
    work(e);
    const id = e.addOrder('hop', 'hop', 120)!;
    e.selectOrder(id);
    e.refresh();
    work(e);
    const fuel = e.fuel(), before = JSON.stringify(e.plan());
    e.head.play();
    for (let i = 0; i < 600; i++) e.head.advance(1 / 60, e.track.come.ticks, e.track.come.done);
    expect(e.head.at).toBeGreaterThan(200);
    expect([e.fuel(), JSON.stringify(e.plan())]).toEqual([fuel, before]);
    // One hop that leaves too little for another was once taken for a bug.
    expect(fuel).toBeGreaterThanOrEqual(e.liftFuel);
    const second = e.addOrder('hop', 'hop', 700)!;
    expect(second).not.toBeNull();
    work(e);
    expect(e.fuel()).toBeLessThan(e.liftFuel);
    expect(e.addOrder('hop', 'hop', 1000)).toBeNull();
    e.removeOrder(second);
    e.selectOrder(id);
    // It can still be moved and changed, with the playhead where it is.
    expect(e.changeOrder({ at: 300 })).toBe(true);
    e.removeOrder(id);
    expect(e.fuel()).toBe(fuelTank(e.rig));
    const again = e.addOrder('hop', 'hop', 700);
    expect(again).not.toBeNull();
    expect(e.head.at).toBeGreaterThan(200);
  });

  it('thrusters give a third hop, and driving never needs any', () => {
    const s = createMatch({ map: 'terraces', seed: 5, seats: 2, startCredits: 3000 }), e = deskEditor(s);
    expect(e.build({ t: 'part', at: jointKey(-2, 2), kind: 'thruster', facing: 90 }, { t: 'part', at: jointKey(2, 2), kind: 'thruster', facing: 90 })).toBe(true);
    work(e);
    expect(e.addOrder('hop', 'hop', 120)).not.toBeNull();
    expect(e.addOrder('hop', 'hop', 500)).not.toBeNull();
    expect(e.addOrder('hop', 'hop', 900)).not.toBeNull();
    expect(e.addOrder('right', 'move', 120)).not.toBeNull();
  });
});

describe('hops that are being worked out', () => {
  type Inside = { wishHop(i: unknown, to: { tilt: number }, tag: null): void; wishes: Map<number, { tilt: number; tries: number }>; landing(o: unknown): { turned: number } | null };
  const runsUntilDone = (e: Editor, most: number): number => { let n = 0; for (let was = e.track.busy; n < most && e.thinking; was = e.track.busy) { e.think(performance.now() + 1e6); if (was && !e.track.busy) n++; } return n; };
  it('two hops do not set each other going for ever', () => {
    const e = deskEditor(createMatch({ map: 'quarry', seed: 26 * 7919, seats: 4 })), q = e as unknown as Inside;
    work(e);
    for (const [at, tilt] of [[30, 180], [480, 120]] as const) { const id = e.addOrder('hop', 'hop', at)!; e.selectOrder(id); e.refresh(); q.wishHop(e.item, { tilt }, null); }
    const n = runsUntilDone(e, 60);
    expect(n).toBeLessThan(15);
    expect([e.thinking, e.correcting]).toEqual([false, false]);
  }, 60_000);
  it('undo takes back how a hop was turned, and it stays taken back', () => {
    const e = deskEditor(createMatch({ map: 'terraces', seed: 5, seats: 2 })), q = e as unknown as Inside;
    work(e);
    const id = e.addOrder('hop', 'hop', 60)!;
    e.selectOrder(id); e.refresh(); work(e);
    const level = q.landing(e.item!.o)!.turned;
    q.wishHop(e.item, { tilt: 90 }, null);
    work(e);
    expect(Math.abs(q.landing(e.item!.o)!.turned - 90)).toBeLessThan(12);
    e.undo(); work(e);
    e.selectOrder(id);
    expect([Math.abs(q.landing(e.item!.o)!.turned - level) < 2, q.wishes.get(id)!.tilt]).toEqual([true, 0]);
    e.redo(); work(e);
    expect(Math.abs(q.landing(e.model.get(id)!.o)!.turned - 90)).toBeLessThan(12);
  }, 60_000);
});

describe('the picture belongs to the player', () => {
  it('nothing done to orders moves it once they have set it; the buttons still do', () => {
    const e = deskEditor(createMatch({ map: 'terraces', seed: 5, seats: 2 })), cam = (e as unknown as { cam: Camera }).cam;
    const at = (): string => [cam.tx, cam.ty, cam.tk].map(v => v.toFixed(3)).join();
    work(e);
    cam.lookAt(3000, 900, 0.7);
    e.panned();
    const set = at(), gun = e.rig.parts.find(p => p.kind === 'cannon')!.at;
    const steps: [string, () => void][] = [
      ['add a drive', (): void => { e.selectOrder(e.addOrder('right', 'move', 60)!); }], ['make it longer', (): void => { e.changeOrder({ len: 300 }); }], ['add a hop', (): void => { e.selectOrder(e.addOrder('hop', 'hop', 500)!); }],
      ['a hop elsewhere', (): void => { e.nudgeHop(1, 0); }], ['brace', (): void => { e.selectOrder(e.addOrder('brace', 'brace', 100)!); }], ['a shot', (): void => { e.selectOrder(e.addOrder('fire', `p${gun}`, 60)!); }], ['aim it', (): void => { e.changeOrder({ angle: 50 }); }],
      ['all guns', (): void => { e.fireAll(600); }], ['the playhead', (): void => { e.head.put(600); }], ['play', (): void => { e.head.play(); e.head.advance(0.1, 1200, false); }], ['a gun', (): void => { e.pickPart(gun); }],
      ['let go', (): void => { e.clear(); }], ['remove', (): void => { e.removeOrder(e.model.items[0]!.id); }], ['undo', (): void => { e.undo(); }],
    ];
    for (const [name, act] of steps) { act(); e.refresh(); work(e); expect(at(), name).toBe(set); }
    e.showRig();
    expect(at()).not.toBe(set);
  });
  it('a new round looks at the rig as near as the player had it', () => {
    const e = deskEditor(createMatch({ map: 'terraces', seed: 5, seats: 2 })), cam = (e as unknown as { cam: Camera }).cam;
    e.greet(0.7);
    expect(cam.tk).toBeCloseTo(0.7);
    expect(Math.abs(cam.tx - (cam.padR - cam.padL) / 2 / 0.7 - e.rig.x)).toBeLessThan(1);
  });
});
