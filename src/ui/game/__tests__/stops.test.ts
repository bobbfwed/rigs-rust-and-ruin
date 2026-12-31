// Planned rounds by pointing: flags, the way that is worked out behind them, and what must not happen meanwhile.
import { beforeAll, describe, expect, it } from 'vitest';
import { Camera } from '../../../render/camera';
import { checkPlan, combatDone, createMatch, groundOf, jointKey, startCombat, stepCombat } from '../../../sim/index';
import type { MatchState } from '../../../sim/index';
import { surfaceBelow } from '../../../sim/terrain';
import { installFakeDom } from '../../../render/__tests__/fakeCanvas';
import { Editor } from '../editor';
import type { EditorHost } from '../editor';
import { PlanModel } from '../planModel';
import type { Box } from '../labels';
import type { Drag, Pointers } from '../pointer';
import { Way, barsOf, whyText } from '../way';

interface Desk { e: Editor; cam: Camera; said: string[]; ptr: Pointers; tap(x: number, y: number): void; pull(id: number, dx: number): void }

function desk(state: MatchState = createMatch({ map: 'terraces', seed: 5, seats: 2 }), draft: ConstructorParameters<typeof PlanModel>[2] = null, walls: readonly Box[] = []): Desk {
  const cam = new Camera(), said: string[] = [], ptr = { drag: null, cancel(this: { drag: Drag | null }) { const d = this.drag; this.drag = null; d?.cancel(); } } as unknown as Pointers;
  cam.setView(1600, 900);
  cam.setBounds(0, -2000, 20000, 6000, 9);
  const none = (): void => undefined;
  const host: EditorHost = {
    touch: false, small: (): boolean => false, view: (): { l: number; t: number; r: number; b: number } => ({ l: 280, t: 80, r: 8, b: 270 }), size: (): { w: number; h: number } => ({ w: 1600, h: 900 }), say: (t): void => { said.push(t); }, sound: none, changed: none,
    mayEdit: (): boolean => true, walls: (): readonly Box[] => walls, nameOf: (): string => '', colorOf: (): number => 0, had: (): null => null, shots: (): readonly [] => [],
  };
  const e = new Editor(new PlanModel(state, 0, draft), { camera: cam } as never, ptr, host);
  const press = (x: number, y: number): NonNullable<ReturnType<Editor['press']>> => e.press({ id: 1, touch: false, x0: x, y0: y }, 0, () => { throw new Error('the picture moves'); })!;
  return {
    e, cam, said, ptr,
    tap: (x, y): void => { cam.snap(); press(cam.toScreenX(x), cam.toScreenY(y)).up(0, 0); },
    pull: (id, dx): void => { cam.snap(); const s = e.model.stops.find(q => q.id === id)!, f = (e.stops as unknown as { flag(s: { x: number; y: number }): { cx: number; cy: number } }).flag(s), x = f.cx, y = f.cy, d = press(x, y); for (let i = 1; i <= 6; i++) d.move(x + (dx * cam.k * i) / 6, y); d.up(0, 0); },
  };
}
const work = (e: Editor): number => { let n = 0; for (; n < 40000 && (e.thinking || n < 3); n++) e.think(performance.now() + 1e6); return n; };
/** A place on the ground so far to the side of the rig. */
const beside = (e: Editor, dx: number): [number, number] => { const x = e.rig.x + dx; return [x, surfaceBelow(groundOf(e.state), x, e.rig.y - 40) - 20]; };

beforeAll(installFakeDom);

describe('sending the rig somewhere', () => {
  it('a tap on the ground sets a stop on it, the next one another; the battle then really goes there', () => {
    const d = desk(), { e } = d;
    work(e);
    e.showRoute();
    d.tap(...beside(e, 220));
    d.tap(...beside(e, 330));
    expect(e.model.stops).toHaveLength(2);
    for (const s of e.model.stops) expect(Math.abs(surfaceBelow(groundOf(e.state), s.x, s.y - 5) - s.y)).toBeLessThan(3);
    expect(e.finding).toBe(true);
    work(e);
    expect(e.finding).toBe(false);
    const ats = e.model.stops.map(s => e.stops.way.arrival(s.id));
    expect(ats.every(a => typeof a === 'number')).toBe(true);
    const plan = e.model.plan();
    expect(checkPlan(e.state, 0, plan).ok).toBe(true);
    const c = startCombat(e.state, [plan, null]);
    while (!combatDone(c) && c.tick < ats[1]! + 5) stepCombat(c);
    expect(Math.abs(c.world.jx[c.world.rigCore[c.rigOf[0]!]!]! - e.model.stops[1]!.x)).toBeLessThan(40);
  }, 60_000);

  it('Move shows the route so that no flag lies under the overview, where a hand would pull that instead', () => {
    const over: Box = { left: 1240, right: 1586, top: 78, bottom: 204 };
    const lies = (walls: readonly Box[]): number => {
      const { e, cam } = desk(undefined, null, walls);
      Object.assign(cam, { padL: 280, padT: 80, padR: 8, padB: 270 });
      let under = 0;
      for (const [dx, dy] of [[700, -260], [900, -330], [1200, -420], [500, -600]] as const) {
        e.model.setStops([e.model.stop({ x: e.rig.x + 120, y: e.rig.y + 40, wait: 0 }), e.model.stop({ x: e.rig.x + dx, y: e.rig.y + dy, wait: 0 })]);
        e.showRoute(); cam.snap();
        for (const s of e.model.stops) { const f = (e.stops as unknown as { flag(s: { x: number; y: number }): { x: number; y: number; cx: number; cy: number } }).flag(s); if (f.cx > over.left && f.cx < over.right && f.cy > over.top && f.cy < over.bottom) under++; expect([f.x > 0, f.x < 1600, f.y < 900 - 270]).toEqual([true, true, true]); }
      }
      return under;
    };
    // (Without knowing of the overview it does happen.)
    expect(lies([])).toBeGreaterThan(0);
    expect(lies([over])).toBe(0);
  });

  it('nor under the buttons at the foot of the picture, where a tap would press them', () => {
    const row: Box = { left: 290, right: 850, top: 500, bottom: 620 };
    const under = (walls: readonly Box[]): number => {
      const { e, cam } = desk(undefined, null, walls);
      Object.assign(cam, { padL: 280, padT: 80, padR: 8, padB: 270 });
      let n = 0;
      for (const [dx, dy] of [[-300, 420], [-500, 500], [-700, 300]] as const) {
        e.model.setStops([e.model.stop({ x: e.rig.x + 200, y: e.rig.y + 40, wait: 0 }), e.model.stop({ x: e.rig.x + dx, y: e.rig.y + dy, wait: 0 })]);
        e.showRoute(); cam.snap();
        for (const s of e.model.stops) { const f = (e.stops as unknown as { flag(s: { x: number; y: number }): { cx: number; cy: number } }).flag(s); if (f.cx > row.left && f.cx < row.right && f.cy > row.top && f.cy < row.bottom) n++; }
      }
      return n;
    };
    expect(under([])).toBeGreaterThan(0);
    expect(under([row])).toBe(0);
  });

  it('a shot can be aimed by pulling the cross where it comes down, and the picture stays', () => {
    const { e, cam } = desk(), gun = e.rig.parts.find(q => q.kind === 'cannon')!.at;
    work(e);
    e.selectOrder(e.addOrder('fire', `p${gun}`, 60)!);
    const id = e.item!.id, seen = (): { x: number; y: number } => { (e as unknown as { computePath(t: unknown): void }).computePath(e.aimTarget()); return e.crossAt(e.aimTarget()!)!; };
    e.changeOrder({ angle: 60, power: 60 }); work(e);
    e.owned = true; cam.lookAt(e.rig.x + 300, e.rig.y - 100, 0.8); cam.snap();
    const from = seen(), was = [cam.tx, cam.ty, cam.tk].join();
    const d = e.press({ id: 1, touch: false, x0: from.x + 3, y0: from.y }, 0, () => { throw new Error('the picture moves'); })!;
    for (let i = 1; i <= 10; i++) d.move(from.x + 3 - i * 6, from.y);
    const to = seen();
    d.up(0, 0);
    // (By whole degrees and percents, and down to the ground there.)
    expect(Math.abs(to.x - (from.x - 60))).toBeLessThan(25);
    expect([e.item!.id, [cam.tx, cam.ty, cam.tk].join()]).toEqual([id, was]);
    expect(e.item!.o).not.toMatchObject({ angle: 60, power: 60 });
    e.undo();
    expect(e.model.get(id)!.o).toMatchObject({ angle: 60, power: 60 });
  });

  it('the rig is followed along the plan only once the player asks, and until they move the picture', () => {
    const { e, cam } = desk();
    work(e);
    e.model.setStops([e.model.stop({ x: e.rig.x + 260, y: e.rig.y, wait: 0 })]); e.refresh(); work(e);
    e.showRig(); cam.snap(); e.panned(); cam.lookAt(e.rig.x + 5000, e.rig.y, 2); cam.snap();
    const at = [cam.tx, cam.ty].join();
    e.head.play(); e.head.put(60); e.head.play(); e.follow();
    expect([cam.tx, cam.ty].join()).toBe(at);
    expect(e.astray()!.text).toBe('Follow the rig');
    e.bringIn(); cam.snap();
    for (let i = 70; i < 400; i += 10) { e.head.put(i); e.head.play(); e.follow(); cam.snap(); }
    expect(e.astray()).toBeNull();
    e.panned(); const there = [cam.tx, cam.ty].join();
    e.head.put(500); e.head.play(); e.follow();
    expect([cam.tx, cam.ty].join()).toBe(there);
  });

  it('taps near the rig are for building; with something chosen the first tap only lets go of it', () => {
    const d = desk(), { e } = d, gun = e.rig.parts.find(p => p.kind === 'cannon')!.at;
    e.showRig();
    d.tap(e.rig.x + 50, e.rig.y - 20);
    expect(e.model.stops).toHaveLength(0);
    e.showRoute();
    e.pickPart(gun);
    e.showRoute();
    d.tap(...beside(e, 300));
    expect([e.model.stops.length, e.sel]).toEqual([0, null]);
    d.tap(...beside(e, 300));
    expect(e.model.stops).toHaveLength(1);
    // A chosen flag is no such thing: the route goes on.
    e.pickStop(e.model.stops[0]!.id);
    d.tap(...beside(e, 420));
    expect(e.model.stops).toHaveLength(2);
  });

  it('a pulled flag is one step for undo, and undo needs no new thinking', () => {
    const d = desk(), { e } = d;
    e.showRoute();
    d.tap(...beside(e, 200));
    work(e);
    const id = e.model.stops[0]!.id, x = e.model.stops[0]!.x, was = JSON.stringify(e.model.moves);
    d.pull(id, 90);
    expect(e.model.stops[0]!.x).toBeGreaterThan(x + 80);
    expect(e.finding).toBe(true);
    // Until the new way is there, the old one stays in the plan.
    expect(JSON.stringify(e.model.moves)).toBe(was);
    work(e);
    expect(JSON.stringify(e.model.moves)).not.toBe(was);
    e.undo();
    expect(e.model.stops[0]!.x).toBe(x);
    expect(e.finding).toBe(false);
    expect(JSON.stringify(e.model.moves)).toBe(was);
    e.undo();
    expect(e.model.stops).toHaveLength(0);
  }, 60_000);

  it('a way kept from before is that of the flags that stand there now', () => {
    const d = desk(), { e } = d, spot = beside(e, 220), says = (): string[] => e.model.stops.map(s => e.stops.words(s.id).text);
    e.showRoute();
    d.tap(...spot); work(e);
    // The second click of a double click; then the first flag is taken away.
    e.model.setStops([...e.model.stops, e.model.stop(e.model.stops[0]!)]); e.refresh(); work(e);
    e.stops.remove(e.model.stops[0]!.id); e.refresh(); work(e);
    expect(says()).toEqual([expect.stringMatching(/^There at/)]);
    // Cleared, and set there again, with and without a picture in between.
    for (const looks of [true, false]) { e.stops.clear(); if (looks) { e.refresh(); work(e); } d.tap(...spot); work(e); expect(says()).toEqual([expect.stringMatching(/^There at/)]); }
  }, 60_000);

  it('Move leaves the tool Remove behind, so that taps send the rig and take no flag away', () => {
    const d = desk(), { e } = d;
    e.pickTool('cut');
    e.toggleMove();
    expect([e.view, e.moving, e.tool]).toEqual(['route', true, 'timber']);
    d.tap(...beside(e, 300));
    expect(e.model.stops).toHaveLength(1);
    const f = (e.stops as unknown as { flag(s: { x: number; y: number }): { cx: number; cy: number } }).flag(e.model.stops[0]!);
    e.press({ id: 1, touch: false, x0: f.cx, y0: f.cy }, 0, () => { throw new Error('pan'); })!.up(0, 0);
    expect([e.model.stops.length, e.sel?.t]).toEqual([1, 'stop']);
    e.toggleMove();
    expect(e.view).toBe('rig');
  });

  it('undo while a flag is pulled only puts that flag back', () => {
    const d = desk(), { e, cam, ptr } = d;
    e.showRoute();
    d.tap(...beside(e, 200));
    cam.snap();
    const x = e.model.stops[0]!.x, f = (e.stops as unknown as { flag(s: { x: number; y: number }): { cx: number; cy: number } }).flag(e.model.stops[0]!);
    const drag = e.press({ id: 1, touch: false, x0: f.cx, y0: f.cy }, 0, () => { throw new Error('pan'); })!;
    ptr.drag = drag;
    for (let i = 1; i < 7; i++) drag.move(f.cx + 10 * i, f.cy);
    expect(e.model.stops[0]!.x).not.toBe(x);
    e.undo();
    expect(e.model.stops.map(s => s.x)).toEqual([x]);
    e.undo();
    expect(e.model.stops).toHaveLength(0);
  });

  it('where a flag stands at the rig, a hand on the rig means the rig', () => {
    const d = desk(), { e, cam } = d;
    e.showRoute();
    e.model.setStops([e.model.stop({ x: e.rig.x, y: e.rig.y + e.body().low, wait: 0 })]);
    e.refresh();
    for (const near of [false, true]) {
      if (near) e.showRig();
      e.clear();
      d.tap(e.rig.x, e.rig.y);
      expect(e.sel?.t).not.toBe('stop');
      expect(e.model.stops).toHaveLength(1);
      cam.snap();
    }
    // From afar the cloth flies over the rig, and can be tapped.
    e.showRoute(); cam.snap();
    const f = (e.stops as unknown as { flag(s: { x: number; y: number }): { cx: number; cy: number } }).flag(e.model.stops[0]!);
    e.press({ id: 1, touch: true, x0: f.cx, y0: f.cy }, 0, () => { throw new Error('pan'); })!.up(0, 0);
    expect(e.sel?.t).toBe('stop');
  });

  it('says so where there is no ground, and why a stop is not reached', () => {
    const d = desk(), { e } = d;
    e.showRoute();
    d.tap(e.rig.x + 5000, e.rig.y + 9000);
    expect(d.said.at(-1)).toMatch(/no ground/);
    expect(e.model.stops).toHaveLength(0);
    expect(whyText('time', false, 0, 0, true)).toBe('Too far for one battle. It goes as near as it can.');
    expect(whyText('way', false, 0, 200, false)).toBe('No way up there without thrusters. It stays where it is.');
    expect(whyText('way', false, 1, 200, false)).toBe('No way up there without more thrusters. It stays where it is.');
    expect(whyText('way', true, 4, 0, true)).toBe('No way there for this rig. It goes as near as it can.');
    expect(whyText('fuel', true, 4, 0, false, true)).toBe('Not enough fuel to hover there that long. It stays where it is.');
    // One line on a phone.
    for (const why of ['time', 'way', 'fuel', 'fall', 'place'] as const) for (const flies of [true, false]) for (const nearer of [true, false]) expect(whyText(why, flies, 1, -200, nearer).length).toBeLessThan(70);
  });

  it('the flag of a place that it cannot get to says that the rig stays where it is, and it does', () => {
    // (Where there is a long way round it would say that the battle is too short.)
    const d = desk(createMatch({ map: 'shelf', seed: 5, seats: 2 })), { e } = d;
    e.showRoute();
    // High above, for a rig without thrusters, on whatever ground there is.
    const g = groundOf(e.state);
    let far: { x: number; y: number } | null = null;
    for (let dx = 0; dx < 1500 && !far; dx += 20) for (const x of [e.rig.x - dx, e.rig.x + dx]) { const y = surfaceBelow(g, x, 200); if (!far && y > 0 && y < e.rig.y - 350) far = { x, y }; }
    e.model.setStops([e.model.stop({ ...far!, wait: 0 })]);
    e.refresh();
    work(e);
    expect(e.stops.words(e.model.stops[0]!.id)).toEqual({ text: 'No way up there without thrusters. It stays where it is.', bad: true });
    const p = e.stops.way.found!.route.path;
    expect(Math.abs(p[p.length - 2]! - e.rig.x)).toBeLessThan(20);
  }, 60_000);

  it('nor does it lose the place in words when a way is close to the flag', () => {
    expect(whyText('place', false, 0, 0, true)).toBe('It cannot stand there. It goes as near as it can.');
  });
});

describe('the way is worked out in the background', () => {
  it('a shot and a step of building ask for it once more, and then it is quiet', () => {
    const d = desk(), { e } = d, gun = e.rig.parts.find(p => p.kind === 'cannon')!.at;
    e.showRoute();
    d.tap(...beside(e, 260));
    work(e);
    e.selectOrder(e.addOrder('fire', `p${gun}`, 60)!);
    e.refresh();
    expect(e.finding).toBe(true);
    work(e);
    expect(e.build({ t: 'beam', a: jointKey(-2, -4), b: jointKey(-4, -7), mat: 'timber' })).toBe(true);
    // Another rig: the old way is not handed in.
    expect(e.model.moves).toHaveLength(0);
    work(e);
    expect(e.model.moves.length).toBeGreaterThan(0);
    const v = e.model.version;
    expect(work(e)).toBeLessThan(10);
    expect(e.model.version).toBe(v);
  }, 60_000);

  it('a page opened again has its flags and its way', () => {
    const d = desk(), { e } = d;
    e.showRoute();
    d.tap(...beside(e, 260));
    work(e);
    const back = desk(e.state, JSON.parse(JSON.stringify(e.model.plan())) as ReturnType<PlanModel['plan']>).e;
    expect(back.model.stops).toHaveLength(1);
    expect(back.model.moves).toEqual(e.model.moves);
    work(back);
    expect(back.stops.way.arrival(back.model.stops[0]!.id)).toBe(e.stops.way.arrival(e.model.stops[0]!.id));
  }, 60_000);

  it('once handed in the way is worked out for the picture only', () => {
    const d = desk(), { e } = d;
    e.showRoute();
    d.tap(...beside(e, 260));
    work(e);
    const plan = JSON.parse(JSON.stringify(e.model.plan())) as ReturnType<PlanModel['plan']>;
    // The page is opened again while Ready: the same way, drawn, and nothing changes.
    const same = desk(e.state, plan).e, v = same.model.version;
    same.handedIn = true;
    work(same);
    expect([same.finding, same.model.version, same.stops.words(same.model.stops[0]!.id).text]).toEqual([false, v, expect.stringMatching(/^There at/)]);
    // Handed in before the way was there: the picture keeps to what the battle will do, and says so.
    const early = desk(e.state, { ...plan, orders: [] }).e, sent = JSON.stringify(early.model.plan()), id = early.model.stops[0]!.id;
    early.handedIn = true;
    work(early);
    expect([early.finding, JSON.stringify(early.model.plan()) === sent, early.stops.way.bars, early.stops.words(id).text]).toEqual([false, true, [], 'Not worked out in time: the rig stays where it is']);
    // Taken back it counts after all.
    early.handedIn = false;
    work(early);
    expect([early.model.moves, early.stops.words(id).text]).toEqual([e.model.moves, expect.stringMatching(/^There at/)]);
  }, 60_000);

  it('says how long it really hovers', () => {
    const m = new PlanModel(createMatch({ map: 'terraces', seed: 5, seats: 2 }), 0), way = new Way(m);
    m.setStops([m.stop({ x: 1000, y: 500, wait: 300 })]);
    // There at 100, and gone from there at `until`.
    const hangs = (until: number): number => { const path = new Float32Array(2402); for (let t = 0; t <= 1200; t++) { path[t * 2] = 1000; path[t * 2 + 1] = t < 100 ? 500 - (100 - t) * 3 : t < until ? 500 : 500 + (t - until) * 3; } way.found = { key: m.wayKey, stops: m.stops, route: { orders: [], legs: [], path, arrive: [100], why: null, nearer: false } }; way.look(0); return way.waits(m.stops[0]!.id); };
    expect(hangs(400)).toBe(300);
    expect(hangs(1200)).toBe(300);
    expect(hangs(260)).toBeGreaterThan(110);
    expect(hangs(260)).toBeLessThan(180);
    expect(hangs(100)).toBe(0);
    m.setStops([m.stop({ x: 1000, y: 500, wait: 60 })]);
    expect([hangs(100), hangs(160)]).toEqual([0, 60]);
  });

  it('makes bars of orders alone: short burns are one flight', () => {
    expect(barsOf([{ t: 'burn', at: 60, len: 12 }, { t: 'drive', at: 0, len: 50, dir: -1 }, { t: 'tilt', at: 60, len: 90, to: 10 }, { t: 'burn', at: 90, len: 30 }, { t: 'burn', at: 400, len: 30 }]))
      .toEqual([{ how: 'drive', from: 0, to: 50, left: true }, { how: 'fly', from: 60, to: 120 }, { how: 'fly', from: 400, to: 430 }]);
  });
});

describe('several guns at once', () => {
  it('those of a kind, or all there are, fire together and are aimed at one spot as near as each can', () => {
    const s = createMatch({ map: 'terraces', seed: 5, seats: 2 }), rig = s.rigs[0]!, own = rig.parts.find(p => p.kind === 'cannon')!;
    const free = [...new Set(rig.beams.flatMap(b => [b.a, b.b]))].filter(k => !rig.parts.some(p => p.at === k));
    rig.parts.push({ at: free[0]!, kind: 'cannon', facing: own.facing, wear: 0 }, { at: free[1]!, kind: 'scatter', facing: 200, wear: 0 }, { at: free[2]!, kind: 'cluster', facing: own.facing, wear: 0 });
    const { e } = desk(s), at = (): { part: number; angle: number; power: number; fuse?: number }[] => e.model.items.map(i => i.o as never);
    work(e);
    e.selectOrder(e.addOrder('fire', `p${own.at}`, 60)!);
    e.changeOrder({ angle: 50, power: 60 });
    e.setTogether('kind');
    expect([at().length, e.aimedTogether()]).toEqual([2, 2]);
    e.setTogether('all');
    expect([at().length, e.aimedTogether()]).toEqual([4, 4]);
    // Only the shell that splits has a fuse.
    expect(at().filter(o => o.fuse).map(o => o.part)).toEqual([free[2]]);
    e.changeOrder({ angle: 60 });
    work(e);
    expect(at().every(o => Math.abs(o.angle - 60) <= 1)).toBe(true);
    expect(checkPlan(s, 0, e.model.plan()).ok).toBe(true);
    e.setTogether(false);
    e.changeOrder({ angle: 70 });
    expect(at().filter(o => o.angle === 70)).toHaveLength(1);
  }, 60_000);
});

describe('auto-upright in the plan', () => {
  it('goes along with every plan, asks for the way anew, and undo leaves it alone', () => {
    const d = desk(), { e } = d, m = e.model;
    work(e);
    expect('auto' in m.plan()).toBe(false);
    d.tap(...beside(e, 220));
    work(e);
    m.setAuto(false); e.refresh();
    expect([m.plan().auto, e.finding]).toEqual([false, true]);
    work(e);
    expect([e.finding, m.wayless]).toEqual([false, false]);
    const r = checkPlan(e.state, 0, m.plan());
    expect(r.ok && r.value.auto).toBe(false);
    e.undo();
    expect([m.stops.length, m.auto]).toEqual([0, false]);
    // How it was set on the device is no change of the plan: one kept by the host may still come.
    const n = new PlanModel(e.state, 0, null);
    n.beginAuto(false);
    expect([n.version, n.empty, n.plan().auto]).toEqual([0, true, false]);
  }, 60_000);
});

describe('the picture belongs to the player', () => {
  it('nothing done to the plan moves it once they have set it; the buttons still do', () => {
    const d = desk(), { e, cam } = d, at = (): string => [cam.tx, cam.ty, cam.tk].map(v => v.toFixed(3)).join();
    work(e);
    cam.lookAt(e.rig.x + 200, e.rig.y, 0.6);
    e.panned();
    const set = at(), gun = e.rig.parts.find(p => p.kind === 'cannon')!.at;
    const steps: [string, () => void][] = [
      ['a stop', (): void => { d.tap(...beside(e, 260)); }], ['wait there', (): void => { e.stops.setWait(e.model.stops[0]!.id, 120); }], ['choose it', (): void => { e.pickStop(e.model.stops[0]!.id); }],
      ['brace', (): void => { e.selectOrder(e.addOrder('brace', 'brace', 100)!); }], ['a shot', (): void => { e.selectOrder(e.addOrder('fire', `p${gun}`, 60)!); }], ['aim it', (): void => { e.changeOrder({ angle: 50 }); }],
      ['all guns', (): void => { e.fireAll(600); }], ['the playhead', (): void => { e.head.put(600); }], ['play', (): void => { e.head.play(); e.head.advance(0.1, 1200, false); }], ['a gun', (): void => { e.pickPart(gun); }],
      ['let go', (): void => { e.clear(); }], ['remove', (): void => { e.removeOrder(e.model.items[0]!.id); }], ['undo', (): void => { e.undo(); }], ['clear', (): void => { e.stops.clear(); }],
    ];
    for (const [name, act] of steps) { act(); e.refresh(); work(e); expect(at(), name).toBe(set); }
    e.showRig();
    expect(at()).not.toBe(set);
  }, 60_000);
  it('a new round looks at the rig as near as the player had it', () => {
    const { e, cam } = desk();
    e.greet(0.7);
    expect(cam.tk).toBeCloseTo(0.7);
    expect(Math.abs(cam.tx - (cam.padR - cam.padL) / 2 / 0.7 - e.rig.x)).toBeLessThan(1);
  });
});
