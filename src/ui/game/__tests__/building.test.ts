// Building by hand: where a hand is meant to go, beams joined in the middle of others, the price at the hand, the
// rig on its crane.
import { describe, expect, it } from 'vitest';
import { Camera } from '../../../render/camera';
import { installFakeDom } from '../../../render/__tests__/fakeCanvas';
import { MATERIALS, liesOn, applyBuild, beamPrice, createMatch, createMission, jointKey as k, partPrice, splitOps, splitPoints, standing } from '../../../sim/index';
import type { BuildOp, MatchState, MaterialId, Rig } from '../../../sim/index';
import { beamOps, braced, legsOf, metres, mirrorOf, mirrorOps, partOps, partTag, pickSpot, placesOf, sits, strengthText } from '../building';
import { Editor, HIGH_MOST, HIGH_STEP } from '../editor';
import type { EditorHost } from '../editor';
import type { Box } from '../labels';
import { PlanModel } from '../planModel';
import type { Drag, Pointers } from '../pointer';
import { placeTag } from '../priceTag';
import { repairOps } from '../rebuild';

installFakeDom();

it('the tile of a part shows its price, and in a mission that given ones which were taken off are free', () => {
  const s = createMission('s1m05'), first = s.rigs[0]!, off = (n: number): Rig => ({ ...first, parts: first.parts.filter(p => p.kind !== 'wheel').concat(first.parts.filter(p => p.kind === 'wheel').slice(n)) });
  expect([0, 1, 2].map(n => partTag(s, 0, off(n), 'wheel'))).toEqual([{ text: String(partPrice('wheel')), cost: partPrice('wheel') }, { text: 'free', cost: 0 }, { text: '2 free', cost: 0 }]);
  expect(partTag(s, 0, first, 'howitzer')).toBeNull();
  const m = createMatch({ map: 'terraces', seed: 5, seats: 2 });
  expect(partTag(m, 0, { ...m.rigs[0]!, parts: [] }, 'wheel')).toEqual({ text: String(partPrice('wheel')), cost: partPrice('wheel') });
});

/** The parts of the editor that only show what it does. */
interface Inside { cam: Camera; tag: { tag: { main: string; sub: string; share: number | null; tone: string; warn?: string }; at: number } | null; hover?: never; ghost: { a: number; b: number; ok: boolean } | null; high: number; highTo: number; first: number; ground: { x: number; y: number }; armed: number | null }
interface Desk { e: Editor; in: Inside; said: string[]; at(gx: number, gy: number): [number, number]; pull(from: [number, number], to: [number, number], button?: number): void; tap(p: [number, number]): void; run(ms: number): void; allow: { edit: boolean }; walls: Box[] }

function desk(touch = false, round = 1, credits = 3000, edit: (s: MatchState) => void = () => undefined, had: Rig | null = null, map = 'terraces', seed = 5, seats = 2, seat = 0): Desk {
  const state: MatchState = createMatch({ map, seed, seats, startCredits: credits });
  state.round = round;
  edit(state);
  const cam = new Camera(), said: string[] = [], allow = { edit: true }, walls: Box[] = [];
  cam.setView(1600, 900);
  cam.setBounds(0, -2000, 20000, 6000, 9);
  const none = (): void => undefined;
  const host: EditorHost = {
    touch, small: (): boolean => false, view: (): { l: number; t: number; r: number; b: number } => ({ l: 280, t: 80, r: 8, b: 270 }), size: (): { w: number; h: number } => ({ w: 1600, h: 900 }),
    say: (t): void => { said.push(t); }, sound: none, changed: none, mayEdit: (): boolean => allow.edit, walls: (): readonly Box[] => walls, nameOf: (): string => '', colorOf: (): number => 0, had: (): Rig | null => had, shots: (): readonly [] => [],
  };
  const ptr = { drag: null as Drag | null, swap(d: Drag): void { this.drag = d; }, cancel(): void { const q = this.drag; this.drag = null; q?.cancel(); } };
  const e = new Editor(new PlanModel(state, seat), { camera: cam } as never, ptr as unknown as Pointers, host);
  // (As the page does it.)
  cam.padL = 280; cam.padT = 80; cam.padR = 8; cam.padB = 270;
  e.showRig();
  cam.snap();
  let now = performance.now() + 1000;
  const at = (gx: number, gy: number): [number, number] => [cam.toScreenX(e.rig.x + gx * 10), cam.toScreenY(e.rig.y + gy * 10)];
  const pan = (): Drag => ({ move: none, up: none, cancel: none, pans: true });
  const d: Desk = {
    e, in: e as unknown as Inside, said, at, allow, walls,
    pull([x0, y0], [x1, y1], button = 0): void {
      ptr.drag = e.press({ id: 1, touch, x0, y0 }, button, pan);
      const lift = touch ? 58 : 0;
      for (let i = 1; i <= 6; i++) ptr.drag?.move(x0 + ((x1 - x0) * i) / 6, y0 + ((y1 + lift - y0) * i) / 6);
    },
    tap([x, y]): void { ptr.drag = null; const q = e.press({ id: 1, touch, x0: x, y0: y }, 0, pan); q?.up(x, y); },
    run(ms): void { for (let t = 0; t < ms; t += 16) { now += 16; e.think(now); cam.update(0.016); } },
  };
  Object.assign(d, { up: (): void => { const q = ptr.drag; ptr.drag = null; q?.up(0, 0); } });
  return d;
}
const drop = (d: Desk): void => (d as Desk & { up(): void }).up();
const has = (rig: Rig, a: number, b: number): boolean => rig.beams.some(q => (q.a === a && q.b === b) || (q.a === b && q.b === a));

describe('where the hand is meant to go', () => {
  const d = desk();
  const pick = (gx: number, gy: number, free = true): string => { const s = pickSpot(d.e.rig, d.in.cam, placesOf(d.e.rig), ...d.at(gx, gy), false, free); return s ? `${s.t} ${(s.k % 256) - 128},${Math.floor(s.k / 256) - 128}` : 'none'; };
  it('to a joint first, then to a point on a beam, then to any point', () => {
    // The plate from 4,-1 to 4,3 has points at 0, 1 and 2.
    expect(pick(4, -1)).toBe('joint 4,-1');
    expect(pick(4.2, 1.1)).toBe('beam 4,1');
    expect(pick(4.55, 1)).toBe('beam 4,1');
    expect(pick(4.9, 1)).toBe('free 5,1');
    expect(pick(4.1, -0.45)).toBe('joint 4,-1');
    expect(pick(9.4, -7.4)).toBe('free 9,-7');
    // Never onto the Core itself.
    expect(pick(0.1, 0.1)).not.toBe('free 0,0');
  });
  it('knows the words for a length', () => {
    expect(metres(124)).toBe('12.4 m');
    expect(strengthText('timber', k(0, 0), k(8, 0))).toBe('full strength');
    expect(strengthText('timber', k(0, 0), k(16, 0))).toBe('holds 25%');
    expect(strengthText('cable', k(0, 0), k(60, 0))).toBe('full strength');
  });
});

describe('a beam pulled by hand', () => {
  it('says its price, its length and what is left of its strength; red with the reason if it cannot be', () => {
    const d = desk(false, 1, 300);
    d.in.cam.lookAt(d.e.rig.x, d.e.rig.y - 100, 2); d.in.cam.snap();
    d.pull(d.at(0, -5), d.at(0, -11));
    expect(d.in.tag?.tag).toMatchObject({ main: '18', sub: '6 m, full strength', share: 1, tone: 'ok' });
    d.pull(d.at(0, -5), d.at(0, -21));
    expect(d.in.tag?.tag).toMatchObject({ main: String(beamPrice('timber', k(0, -5), k(0, -21))), sub: '16 m, holds 25%', tone: 'dear' });
    d.pull(d.at(0, -5), d.at(0, -28));
    expect(d.in.tag?.tag).toMatchObject({ main: String(beamPrice('timber', k(0, -5), k(0, -28))), sub: '23 m, but you have 300', tone: 'no' });
    d.pull(d.at(0, -5), d.at(0, -31));
    expect(d.in.tag?.tag).toMatchObject({ main: 'Too long', sub: '26 m, timber goes to 24 m', tone: 'no' });
    expect(d.in.ghost?.ok).toBe(false);
    drop(d);
    expect(d.in.tag).toBeNull();
    expect(d.said.at(-1)).toMatch(/too long for timber/);
  });

  it('that starts on another beam makes a joint there: one step, and one step back', () => {
    const d = desk(), before = d.e.model.rig.beams.length, money = d.e.model.rig.credits;
    d.pull(d.at(4.1, 1.1), d.at(8, 1));
    expect(d.in.tag?.tag.sub).toBe('4 m, full strength, new joint');
    drop(d);
    const rig = d.e.model.rig;
    expect(rig.beams).toHaveLength(before + 2);
    expect([has(rig, k(4, -1), k(4, 1)), has(rig, k(4, 1), k(4, 3)), has(rig, k(4, 1), k(8, 1)), has(rig, k(4, -1), k(4, 3))]).toEqual([true, true, true, false]);
    expect(rig.credits).toBe(money - 12);
    d.e.undo();
    expect(d.e.model.rig.beams).toHaveLength(before);
    expect(has(d.e.model.rig, k(4, -1), k(4, 3))).toBe(true);
    expect(d.e.model.canUndo).toBe(false);
    d.e.redo();
    expect(d.e.model.rig.beams).toHaveLength(before + 2);
  });

  it('that ends on another beam does so, too; both work with a finger', () => {
    for (const touch of [false, true]) {
      const d = desk(touch);
      d.pull(d.at(2, -4), d.at(4.1, 0.9));
      drop(d);
      expect(has(d.e.model.rig, k(2, -4), k(4, 1)), String(touch)).toBe(true);
      expect(has(d.e.model.rig, k(4, 1), k(4, 3))).toBe(true);
      d.pull(d.at(-4, 1), d.at(-9, 1));
      drop(d);
      expect(has(d.e.model.rig, k(-4, 1), k(-9, 1)), String(touch)).toBe(true);
    }
  });

  it('may go into the ground: the rig is lifted onto it', () => {
    const d = desk(), y = d.e.rig.y;
    d.pull(d.at(2, 2), d.at(2, 9));
    drop(d);
    expect(has(d.e.model.rig, k(2, 2), k(2, 9))).toBe(true);
    expect(d.e.rig.y).toBeLessThan(y - 40);
  });

  it('by taps goes on from its end, until something else is tapped', () => {
    const d = desk(), n = d.e.model.rig.beams.length;
    for (const [x, y] of [[4, -1], [8, -3], [8, -7], [4, -8]] as const) d.tap(d.at(x, y));
    expect(d.e.model.rig.beams).toHaveLength(n + 3);
    expect(has(d.e.model.rig, k(8, -7), k(4, -8))).toBe(true);
    // A beam that is there already: its bar, no new beam.
    d.tap(d.at(6, -2));
    expect(d.e.model.rig.beams).toHaveLength(n + 3);
    expect(d.e.sel?.t).toBe('beam');
    d.tap(d.at(12, -12));
    expect(d.e.model.rig.beams).toHaveLength(n + 3);
  });

  it('appears on the other side as well, if that is wanted: one step', () => {
    const d = desk(), money = d.e.model.rig.credits;
    d.e.mirror = true;
    d.pull(d.at(4, 1), d.at(8, 1));
    expect(d.in.tag?.tag).toMatchObject({ main: '24', sub: '4 m, full strength, new joint, both sides' });
    drop(d);
    expect(has(d.e.model.rig, k(-4, 1), k(-8, 1)) && has(d.e.model.rig, k(4, 1), k(8, 1))).toBe(true);
    expect(d.e.model.rig.credits).toBe(money - 24);
    // In the middle there is only one side.
    d.pull(d.at(0, -5), d.at(0, -9)); drop(d);
    expect(d.e.model.rig.credits).toBe(money - 36);
    d.pull(d.at(8, 1), d.at(8, 1), 2);
    d.e.undo(); d.e.undo();
    expect(d.e.model.canUndo).toBe(false);
  });

  it('moves the picture along at its edge', () => {
    const d = desk();
    d.in.cam.lookAt(d.e.rig.x, d.e.rig.y, 3); d.in.cam.snap();
    const x = d.in.cam.x;
    d.pull(d.at(4, -1), [1590, d.at(4, -1)[1]]);
    const first = d.in.tag!.at;
    d.run(200);
    // (While it moves, what is in the hand stays what it was: that is what would be built.)
    expect(d.in.tag!.at).toBe(first);
    d.run(500);
    expect(d.in.cam.x).toBeGreaterThan(x + 20);
    expect(d.in.tag!.at).not.toBe(first);
  });
});

describe('a part', () => {
  it('goes onto a beam, which gets a joint: one step', () => {
    const d = desk(), n = d.e.model.rig.beams.length;
    d.e.pickTool('scatter');
    d.in.cam.snap();
    d.tap(d.at(-4, 1));
    expect(d.e.model.rig.parts.at(-1)).toMatchObject({ at: k(-4, 1), kind: 'scatter' });
    expect(d.e.model.rig.beams).toHaveLength(n + 1);
    d.e.undo();
    expect(d.e.model.rig.beams).toHaveLength(n);
    expect(d.e.model.canUndo).toBe(false);
  });
  it('takes the place of another wheel in one step, and only of a wheel', () => {
    const d = desk(), money = d.e.model.rig.credits, parts = d.e.model.rig.parts.length;
    d.e.pickTool('bigwheel');
    d.in.cam.snap();
    d.tap(d.at(4, 3));
    expect(d.e.model.rig.parts.find(p => p.at === k(4, 3))?.kind).toBe('bigwheel');
    expect(d.e.model.rig.parts).toHaveLength(parts);
    expect(d.e.model.rig.credits).toBe(money - partPrice('bigwheel') + partPrice('wheel') / 2);
    d.e.undo();
    expect(d.e.model.rig.parts.find(p => p.at === k(4, 3))?.kind).toBe('wheel');
    expect(d.e.model.canUndo).toBe(false);
    d.tap(d.at(0, -5));
    expect(d.e.model.rig.parts.find(p => p.at === k(0, -5))?.kind).toBe('cannon');
    expect(d.e.sel).toEqual({ t: 'part', at: k(0, -5) });
  });
});

it('a new gun points at the nearest foe, never at a friend who stands nearer', () => {
  const to = (team: number): number => desk(false, 1, 3000, (s) => { const [me, near, far] = s.rigs; near!.x = me!.x - 200; far!.x = me!.x + 400; s.teams = [0, team, 1]; }, null, 'terraces', 5, 3).e.facingFor('cannon');
  expect([to(1), to(0)]).toEqual([140, 40]);
});

describe('the rig on its crane', () => {
  it('is only a picture: nothing of it is in the plan, and building goes on up there', () => {
    const d = desk(), y = d.e.rig.y;
    d.e.toggleLift();
    d.run(1500);
    expect(d.e.rig.y).toBeCloseTo(y - HIGH_STEP, 0);
    expect(d.e.model.plan()).toEqual({ build: [], orders: [] });
    // Something under the Core, that does not reach the ground: it stays where it hangs.
    const up = d.e.rig.y;
    d.pull(d.at(2, 2), d.at(2, 8)); drop(d);
    expect(has(d.e.model.rig, k(2, 2), k(2, 8))).toBe(true);
    expect(d.e.rig.y).toBeCloseTo(up, 6);
    expect(d.e.buildView()).toMatchObject({ jacks: [] });
    d.e.toggleLift();
    d.run(1500);
    expect(d.in.high).toBe(0);
    // It stands on what was built under it.
    expect(d.e.rig.y).toBeLessThan(y - 30);
  });
  it('hangs still while things are built that would be set down a little to the side', () => {
    // On a slope one leg alone would stand elsewhere than both.
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const d = desk(false, 5, 9000, () => undefined, null, 'terraces', seed, 8, seed);
      d.e.toggleLift();
      d.run(1500);
      const y = d.e.rig.y;
      for (const [a, b] of [[-2, -5], [2, -5], [2, 5], [-2, 5]] as const) { d.e.build({ t: 'beam', a: k(a, 2), b: k(b, 10), mat: 'steel' }); expect(d.e.rig.y, `${seed}`).toBeCloseTo(y, 6); }
    }
  });
  it('goes up to its limit and no further', () => {
    const d = desk(), y = d.e.rig.y;
    for (let i = 0; i < 5; i++) d.e.lift(HIGH_STEP);
    d.run(2000);
    expect(y - d.e.rig.y).toBeCloseTo(HIGH_MOST, 0);
    expect(d.e.highest).toBe(true);
  });
  it('is set down by itself when it is aimed, rehearsed, or ready', () => {
    for (const how of ['order', 'head', 'ready'] as const) {
      const d = desk();
      d.e.toggleLift();
      d.run(1500);
      expect(d.in.high).toBeGreaterThan(100);
      if (how === 'order') { const id = d.e.addOrder('fire', `p${k(0, -5)}`, 120); d.e.selectOrder(id!); expect(d.in.high).toBe(0); }
      else if (how === 'head') { d.e.head.put(60); d.run(16); expect(d.in.high).toBe(0); }
      else { d.allow.edit = false; d.run(1500); }
      expect(d.in.high, how).toBe(0);
      expect(d.e.rig.y).toBe(d.in.ground.y);
    }
  });
  it('keeps the rig in its place on the screen while it goes up', () => {
    const d = desk();
    d.e.owned = true;
    const at = d.at(0, 0);
    d.e.toggleLift();
    for (let i = 0; i < 40; i++) { d.run(16); expect(Math.hypot(d.at(0, 0)[0] - at[0], d.at(0, 0)[1] - at[1])).toBeLessThan(1); }
  });
  it('is pulled up by its grip', () => {
    const d = desk(), g = d.e.liftGrip!, y = d.e.rig.y, k0 = d.in.cam.k;
    d.pull([g.x, g.y], [g.x, g.y - 60]);
    expect(d.in.high).toBeCloseTo(60 / k0, 3);
    drop(d);
    expect(y - d.e.rig.y).toBeCloseTo(60 / k0, 3);
    expect(d.e.model.canUndo).toBe(false);
    // A tap on it: down again, and up.
    for (const to of [0, HIGH_STEP]) { d.run(1500); const q = d.e.liftGrip!; d.tap([q.x, q.y]); d.run(1500); expect(d.in.high).toBe(to); }
  });
});

describe('the steps of a change', () => {
  const { rig } = desk().e.model;
  it('a beam between two others makes both joints, and one along a single beam is refused for the right reason', () => {
    expect(beamOps(rig, k(4, 1), k(-4, 1), 'steel').map(o => o.t)).toEqual(['split', 'split', 'beam']);
    const m = new PlanModel(createMatch({ map: 'terraces', seed: 5, seats: 2 }), 0), r = m.quote(...beamOps(rig, k(4, 0), k(4, 2), 'steel'));
    expect(r.ok ? 'ok' : r.code).toBe('ALONG');
  });
  it('the mirror image: other side, other way, and nothing for what is its own', () => {
    expect(mirrorOps(rig, { t: 'part', at: k(6, -3), kind: 'scatter', facing: 40 })).toEqual([{ t: 'part', at: k(-6, -3), kind: 'scatter', facing: 140 }]);
    expect(mirrorOps(rig, { t: 'beam', a: k(-4, -1), b: k(4, -1), mat: 'steel' })).toEqual([]);
    expect(mirrorOps(rig, { t: 'cut', a: k(4, -1), b: k(4, 3) })).toEqual([{ t: 'cut', a: k(-4, -1), b: k(-4, 3) }]);
    expect(mirrorOps(rig, { t: 'cut', a: k(4, -1), b: k(9, 3) })).toEqual([]);
    expect(mirrorOf(rig, { t: 'part', at: k(4, 3), kind: 'track', facing: 0 }, rig).ops.map(o => o.t)).toEqual(['unpart', 'part']);
    expect(partOps(rig, k(-4, 1), 'scatter', 40)[0]).toEqual(splitOps(rig, k(-4, 1))[0] satisfies BuildOp | undefined);
  });
});

describe('the box with the price', () => {
  const view: Box = { left: 100, right: 800, top: 50, bottom: 380 };
  const clear = (b: Box, x: number, y: number): boolean => x < b.left || x > b.right || y < b.top || y > b.bottom;
  it('is always in the picture, never on the end of the beam, and with a finger never below it', () => {
    for (const touch of [false, true]) for (let x = 102; x < 800; x += 60) for (let y = 60; y < 372; y += 24) for (const [dx, dy] of [[0, 100], [0, -100], [100, 5], [-100, 5], [60, -60]] as const) {
      const b = placeTag(x, y, dx, dy, 150, 54, view, touch), say = `${touch} ${x},${y} ${dx},${dy} ${JSON.stringify(b)}`;
      expect(b.left >= 100 && b.right <= 800 && b.top >= 50 && b.bottom <= 380, say).toBe(true);
      expect(clear(b, x, y), say).toBe(true);
      if (touch) expect(b.top, say).toBeLessThan(y);
    }
  });
});

describe('both sides at once', () => {
  const paid = (d: Desk, fn: () => void): number => { const m = d.e.model.rig.credits; fn(); return m - d.e.model.rig.credits; };
  it('another material costs what the card says, on both sides', () => {
    const d = desk(), op: BuildOp = { t: 'beam', a: k(4, -1), b: k(4, 3), mat: 'reactive' }, one = d.e.priceOf(op)!;
    expect(one.both).toBe(false);
    d.e.mirror = true;
    const two = d.e.priceOf(op)!;
    expect(two).toEqual({ cost: one.cost * 2, both: true, only: false });
    expect(paid(d, () => d.e.alter(op))).toBe(two.cost);
    expect(d.e.model.rig.beams.filter(b => b.mat === 'reactive')).toHaveLength(2);
    d.e.undo();
    expect(d.e.model.canUndo).toBe(false);
    // The same by a key or a tile, with the beam chosen.
    d.e.sel = { t: 'beam', a: k(4, -1), b: k(4, 3) }; d.e.card = true;
    expect(paid(d, () => d.e.pickTool('reactive'))).toBe(two.cost);
  });
  it('changes only what is the same on the other side, and says so', () => {
    const d = desk(false, 1, 3000, (s) => { s.rigs[0]!.beams.find(b => has({ beams: [b] } as unknown as Rig, k(-4, -1), k(-4, 3)))!.mat = 'steel'; });
    d.e.mirror = true;
    const op: BuildOp = { t: 'beam', a: k(4, -1), b: k(4, 3), mat: 'reactive' };
    expect(d.e.priceOf(op)).toMatchObject({ both: false, only: true });
    d.e.alter(op);
    expect(d.said.at(-1)).toMatch(/^This side only/);
    expect(d.e.beam(k(-4, -1), k(-4, 3))?.mat).toBe('steel');
    d.e.sel = { t: 'beam', a: k(4, -1), b: k(4, 3) };
    d.e.removeSelected();
    expect(d.e.beam(k(-4, -1), k(-4, 3))?.mat).toBe('steel');
    expect(d.e.beam(k(4, -1), k(4, 3))).toBeUndefined();
  });
  it('never sells another part over there, when one is placed or taken off; a wheel gives way to a wheel', () => {
    const d = desk(false, 5, 3000, (s) => { s.rigs[0]!.parts.push({ at: k(-4, -1), kind: 'railgun', facing: 170, wear: 0 }); });
    d.e.mirror = true;
    d.e.pickTool('cannon');
    d.in.cam.snap();
    d.tap(d.at(4, -1));
    expect([d.e.part(k(4, -1))?.kind, d.e.part(k(-4, -1))?.kind]).toEqual(['cannon', 'railgun']);
    expect(d.said.at(-1)).toMatch(/^This side only/);
    d.e.sel = { t: 'part', at: k(4, -1) };
    d.e.removeSelected();
    expect([d.e.part(k(4, -1))?.kind, d.e.part(k(-4, -1))?.kind]).toEqual([undefined, 'railgun']);
    d.e.pickTool('bigwheel');
    d.tap(d.at(4, 3));
    expect([d.e.part(k(4, 3))?.kind, d.e.part(k(-4, 3))?.kind]).toEqual(['bigwheel', 'bigwheel']);
    d.e.sel = { t: 'part', at: k(4, 3) };
    d.e.removeSelected();
    expect([d.e.part(k(4, 3)), d.e.part(k(-4, 3))]).toEqual([undefined, undefined]);
  });
  it('Rebuild puts back what was there, and nothing else, for its price', () => {
    const extra = { a: k(9, -3), b: k(4, -1), mat: 'steel' as const, wear: 0 }, bare = createMatch({ map: 'terraces', seed: 5, seats: 2 }).rigs[0]!;
    const d = desk(false, 2, 3000, () => undefined, { ...bare, beams: [...bare.beams, extra] }), n = d.e.model.rig.beams.length;
    d.e.mirror = true;
    const r = d.e.repair();
    expect(r.ops).toHaveLength(1);
    expect(paid(d, () => d.e.repairAll())).toBe(r.mend + r.rebuild);
    expect(d.e.model.rig.beams).toHaveLength(n + 1);
  });
  it('and the wheels first, of whatever kind', () => {
    const now = createMatch({ map: 'terraces', seed: 5, seats: 2 }).rigs[0]!;
    const had: Rig = { ...now, parts: [...now.parts.filter(p => p.kind !== 'wheel'), { at: k(2, -4), kind: 'cannon', facing: 40, wear: 0 }, { at: k(4, 3), kind: 'track', facing: 0, wear: 0 }] };
    const r = repairOps(had, { ...now, parts: [], credits: partPrice('cannon') + 5 }, 3);
    expect(r.ops).toEqual([{ t: 'part', at: k(4, 3), kind: 'track', facing: 0 }]);
  });
});

describe('from one place on a beam to another on the same one', () => {
  it('nothing is built, in either direction, from its end as well, and the tag says why', () => {
    for (const touch of [false, true]) {
      const d = desk(touch);
      d.pull(d.at(4, -1), d.at(14, -4)); drop(d);
      d.in.cam.snap();
      const n = d.e.model.rig.beams.length;
      d.e.mat = 'steel';
      for (const [a, b] of [[[7, -2], [11, -3]], [[11, -3], [7, -2]], [[4, -1], [11, -3]]] as const) {
        d.pull(d.at(a[0], a[1]), d.at(b[0], b[1]));
        expect(d.in.tag?.tag, `${a.join()} ${b.join()}`).toMatchObject({ main: 'Along a beam', tone: 'no' });
        drop(d);
        expect(d.e.model.rig.beams).toHaveLength(n);
        expect(d.said.at(-1)).toBe('Both ends would be on the same beam.');
      }
    }
  });
});

describe('a long beam with many joints', () => {
  it('is offered them only where the whole one went', () => {
    const d = desk(false, 5, 9000);
    d.e.mat = 'steel';
    d.in.cam.lookAt(d.e.rig.x + 100, d.e.rig.y - 60, 2); d.in.cam.snap();
    d.pull(d.at(4, -1), d.at(29, -9)); drop(d);
    const whole = splitPoints(k(4, -1), k(29, -9));
    const mine = (): number[] => d.e.model.rig.beams.filter(b => b.line).flatMap(b => splitPoints(b.a, b.b, b.line));
    for (let i = 0; i < 6; i++) {
      // (Well away from the joints that are there: those would be meant.)
      const at = (i ? mine() : whole).find(q => d.e.model.rig.beams.every(b => [b.a, b.b].every(j => Math.hypot((q % 256) - (j % 256), Math.floor(q / 256) - Math.floor(j / 256)) > 2.5)))!, x = (at % 256) - 128, y = Math.floor(at / 256) - 128;
      if (at === undefined) break;
      d.pull(d.at(x, y), d.at(x, y - 6)); drop(d);
      expect(has(d.e.model.rig, at, k(x, y - 6)), `${x},${y} ${d.said.at(-1)}`).toBe(true);
      expect(mine().every(q => whole.includes(q))).toBe(true);
    }
    expect(d.e.model.rig.beams.filter(b => b.line).length).toBeGreaterThan(4);
  });
});

describe('no room for it', () => {
  /** A place where something long under the Core does not fit. */
  const tight = (): { map: string; seed: number; seat: number; dx: number } => {
    for (const seed of [1, 2, 3, 4]) {
      const s = createMatch({ map: 'gorge', seed, seats: 8, startCredits: 9000 });
      for (const r of s.rigs) { const b = applyBuild(s, r.seat, [{ t: 'beam', a: k(0, 2), b: k(0, 26), mat: 'cable' }]); if (!b.ok) continue; const dx = standing(s, b.value).x - standing(s, r).x; if (Math.abs(dx) > 200) return { map: 'gorge', seed, seat: r.seat, dx }; }
    }
    throw new Error('every place has room');
  };
  it('is said before the hand lets go, and at the rig afterwards, and the picture glides there', () => {
    const t = tight(), d = desk(false, 1, 9000, () => undefined, null, t.map, t.seed, 8, t.seat);
    d.e.mat = 'cable';
    d.in.cam.lookAt(d.e.rig.x, d.e.rig.y + 200, 1.2); d.in.cam.snap();
    d.pull(d.at(0, 2), d.at(0, 26));
    const words = `${metres(Math.abs(t.dx))} to the ${t.dx > 0 ? 'right' : 'left'}`;
    // (Not while the hand is still on its way.)
    expect(d.in.tag?.tag.warn).toBeUndefined();
    d.run(200);
    expect(d.in.tag?.tag.warn).toBe(`No room here: it will stand ${words}`);
    const x = d.in.cam.x;
    drop(d);
    expect(d.e.rig.x - d.in.first).toBe(t.dx);
    // Not at once.
    expect(Math.abs(d.in.cam.x - x)).toBeLessThan(5);
    d.run(2500);
    expect(d.in.cam.x - x).toBeCloseTo(t.dx, -1);
    const g = document.createElement('canvas').getContext('2d')!;
    d.e.drawOver(g);
    expect(d.e.labels.placed.map(l => l.text)).toContain(`No room where it was: it stands ${words}`);
    // A small beam there has no more to say.
    d.pull(d.at(0, -5), d.at(0, -7));
    d.run(200);
    expect(d.in.tag?.tag.main).not.toBe('');
    expect(d.in.tag?.tag.warn).toBeUndefined();
  });
});

describe('building by taps', () => {
  it('shows the beam and its price under the mouse while a joint waits', () => {
    const d = desk();
    d.tap(d.at(4, -1));
    d.e.hover(...d.at(8, -3));
    expect(d.in.tag?.tag).toMatchObject({ sub: '4.5 m, full strength', tone: 'ok' });
    expect(d.in.ghost).toMatchObject({ ok: true });
    d.e.hover(...d.at(4, -1));
    expect(d.in.tag).toBeNull();
    d.e.hover(...d.at(8, -3));
    d.e.armed = null;
    expect(d.in.tag).toBeNull();
    expect(d.in.ghost).toBeNull();
  });
  it('with a finger the price is there as long as it is down; letting go builds', () => {
    const d = desk(true), n = d.e.model.rig.beams.length, none = (): void => undefined, pan = (): Drag => ({ move: none, up: none, cancel: none });
    d.tap(d.at(4, -1));
    const [x0, y0] = d.at(8, -3), q = d.e.press({ id: 1, touch: true, x0, y0 }, 0, pan)!;
    expect(d.in.tag?.at).toBe(k(8, -3));
    q.up(x0, y0);
    expect(d.in.tag).toBeNull();
    expect(d.e.model.rig.beams).toHaveLength(n + 1);
    expect(d.in.armed).toBe(k(8, -3));
  });
  it('a refused one says why, and the joint goes on waiting', () => {
    const d = desk(false, 1, 100), n = d.e.model.rig.beams.length;
    d.in.cam.lookAt(d.e.rig.x, d.e.rig.y - 100, 2); d.in.cam.snap();
    d.tap(d.at(2, -4));
    for (const [y, why] of [[-33, /too long for timber/], [-24, /That costs \d+, and there are 100/]] as const) {
      d.tap(d.at(2, y));
      expect(d.said.at(-1)).toMatch(why);
      expect(d.in.armed).toBe(k(2, -4));
    }
    expect(d.e.model.rig.beams).toHaveLength(n);
    d.tap(d.at(2, -8));
    expect(d.e.model.rig.beams).toHaveLength(n + 1);
    // The joint that waits, once more: it no longer does.
    d.tap(d.at(2, -8));
    expect(d.in.armed).toBeNull();
  });
});

describe('something in the hand', () => {
  it('that comes too late is not built, and that is said', () => {
    const d = desk();
    d.pull(d.at(4, -1), d.at(8, -3));
    d.allow.edit = false;
    drop(d);
    expect(d.said).toEqual(['Too late: this beam was not built']);
    expect(d.e.model.build).toHaveLength(0);
  });
  it('goes away with Undo, which takes nothing else back', () => {
    const d = desk();
    d.pull(d.at(4, -1), d.at(8, -3)); drop(d);
    d.pull(d.at(8, -3), d.at(12, -3));
    expect(d.e.placing).toBe(true);
    d.e.undo();
    expect(d.e.placing).toBe(false);
    expect(d.in.ghost).toBeNull();
    expect(d.e.model.build).toHaveLength(1);
    d.e.undo();
    expect(d.e.model.build).toHaveLength(0);
  });
  it('that is too dear in the place of something else: the number of the rules', () => {
    const d = desk(false, 1, 30);
    const swap = applyBuild(d.e.model.state, 0, [{ t: 'unpart', at: k(4, 3) }, { t: 'part', at: k(4, 3), kind: 'bigwheel', facing: 0 }]);
    expect(swap).toMatchObject({ code: 'MONEY', cost: 90, left: 50 });
    const [x0, y0] = d.at(0, -20), g = d.e.partDrag({ id: 1, touch: false, x0, y0 }, 'bigwheel');
    d.in.cam.snap();
    g.move(...d.at(4, 3));
    expect(d.in.tag?.tag).toMatchObject({ main: '90', sub: 'you have 50', tone: 'no' });
    g.up(0, 0);
    expect(d.said.at(-1)).toBe('That costs 90, and there are 50 credits left.');
    expect(MATERIALS.length).toBe(7);
  });
});

/** A cradle with one beam on it, from its upper right corner, and nothing in the way. */
const single = (x: number, y: number, mat: 'steel' | 'timber') => (s: MatchState): void => { const a = k(2, -2), b = k(x, y); s.rigs[0]!.beams = [{ a: Math.min(a, b), b: Math.max(a, b), mat, wear: 0 }]; s.rigs[0]!.parts = []; };

describe('anywhere on a beam', () => {
  const ways: [number, number][] = [];
  for (const [x, y] of [[1, 0], [3, 0], [0, -4], [2, -1], [3, -1], [3, -2], [5, -1], [5, -3], [7, -2], [6, -4], [6, -3], [10, -1], [9, -4], [8, -7], [10, -3], [4, -11], [12, -7], [1, -13], [17, -5], [15, -16], [20, -3], [-5, -9], [-8, -13], [-3, -20], [6, -22]] as const) ways.push([x, y]);
  const lies = (x: number, y: number, at: number): boolean => liesOn({ a: Math.min(k(2, -2), k(x, y)), b: Math.max(k(2, -2), k(x, y)) }, at);
  it('a pull that starts there makes a joint there: many slopes and lengths, all along it, both ways off, mouse and finger, near and far', () => {
    for (const touch of [false, true]) for (const zoom of [1.4, 3, 6]) for (const [dx, dy] of ways) for (const u of [0.12, 0.35, 0.5, 0.65, 0.88]) for (const side of [-1, 1]) {
      const x = 2 + dx, y = -2 + dy, d = desk(touch, 5, 9000, single(x, y, 'steel')), len = Math.hypot(dx, dy), say = `${dx},${dy} at ${u} side ${side} zoom ${zoom} ${touch ? 'touch' : 'mouse'}`;
      const mx = 2 + dx * u, my = -2 + dy * u, ex = mx + (-dy / len) * side * 5, ey = my + (dx / len) * side * 5;
      // (Off into the cradle would be another matter.)
      if (Math.abs(ex) < 4 && ey > -5) continue;
      d.in.cam.lookAt(d.e.rig.x + mx * 10, d.e.rig.y + my * 10, zoom); d.in.cam.snap();
      let panned = false;
      const none = (): void => undefined;
      const [x0, y0] = d.at(mx, my), drag = d.e.press({ id: 1, touch, x0, y0 }, 0, () => { panned = true; return { move: none, up: none, cancel: none }; })!;
      const [x1, y1] = d.at(ex, ey);
      const ptr = (d.e as unknown as { ptr: { drag: Drag | null } }).ptr;
      ptr.drag = drag;
      for (let i = 1; i <= 6; i++) ptr.drag!.move(x0 + ((x1 - x0) * i) / 6, y0 + ((y1 + (touch ? 58 : 0) - y0) * i) / 6);
      expect(panned, say).toBe(false);
      const from = (d.e as unknown as { reachFrom: number }).reachFrom;
      expect(lies(x, y, from), say).toBe(true);
      // The nearest place, or a joint at an end that is close.
      const off = Math.hypot((from % 256) - 128 - mx, Math.floor(from / 256) - 128 - my);
      expect(off, say).toBeLessThan(from === k(2, -2) || from === k(x, y) ? Math.max(1.6, 32 / (zoom * 10)) : 0.75);
      drop(d);
      expect(d.e.model.rig.beams.length, `${say} ${d.said.join()}`).toBeGreaterThan(1);
      expect(d.e.model.rig.beams.filter(b => b.a === from || b.b === from).length, say).toBeGreaterThanOrEqual(from === k(2, -2) || from === k(x, y) ? 1 : 3);
    }
  }, 60_000);
  it('a pull or a tap that ends there is joined to it, never beside it', () => {
    let tried = 0, refused = 0;
    for (const touch of [false, true]) for (const zoom of [1.4, 3]) for (const [dx, dy] of ways) for (const u of [0.3, 0.5, 0.7]) for (const beside of [-0.5, 0, 0.5]) for (const tap of [false, true]) {
      const x = 2 + dx, y = -2 + dy, len = Math.hypot(dx, dy);
      if (len < 3) continue;
      const d = desk(touch, 5, 9000, single(x, y, 'steel')), say = `${dx},${dy} at ${u} beside ${beside} zoom ${zoom} ${touch ? 'touch' : 'mouse'} ${tap ? 'tap' : 'pull'}`;
      const mx = 2 + dx * u + (-dy / len) * beside * 0.6, my = -2 + dy * u + (dx / len) * beside * 0.6;
      // From the other corner of the cradle, or from below if that lies along it.
      const f = Math.abs(dy) * 2 <= Math.abs(dx) ? k(2, 2) : k(-2, -2), fx = (f % 256) - 128, fy = Math.floor(f / 256) - 128;
      d.e.mat = 'steel';
      d.in.cam.lookAt(d.e.rig.x + mx * 5, d.e.rig.y + my * 5, zoom); d.in.cam.snap();
      const go = d.at(fx, fy), to = d.at(mx, my);
      // (A finger that has hardly moved does not lift what it holds yet.)
      if (touch && !tap && Math.hypot(to[0] - go[0], to[1] + 58 - go[1]) < 40) continue;
      if (tap) { d.tap(go); d.tap(to); } else { d.pull(d.at(fx, fy), d.at(mx, my)); expect(d.in.tag?.tag.sub, say).toMatch(/new joint|^$|strength$|holds \d+%$/); drop(d); }
      const made = d.e.model.rig.beams.find(b => b.a === f || b.b === f);
      // (A place that can only be reached along the cradle.)
      if (!made && /along the cradle/.test(d.said.at(-1) ?? '')) { refused++; continue; }
      tried++;
      expect(made, `${say} ${d.said.join()}`).toBeDefined();
      const end = made!.a === f ? made!.b : made!.a;
      expect(lies(x, y, end), `${say}: ${(end % 256) - 128},${Math.floor(end / 256) - 128}`).toBe(true);
      expect(d.e.model.rig.beams.filter(b => b.a === end || b.b === end).length, say).toBeGreaterThanOrEqual(end === k(x, y) || end === k(2, -2) ? 2 : 3);
    }
    expect(tried).toBeGreaterThan(1200);
    expect(refused).toBeLessThan(tried / 50);
  }, 60_000);
  it('only what is empty moves the picture', () => {
    const d = desk(), none = (): void => undefined;
    let panned = 0;
    const [x0, y0] = d.at(9, -12), q = d.e.press({ id: 1, touch: false, x0, y0 }, 0, () => { panned++; return { move: none, up: none, cancel: none }; })!;
    (d.e as unknown as { ptr: { drag: Drag | null } }).ptr.drag = q;
    q.move(x0 + 40, y0);
    expect(panned).toBe(1);
  });
});

describe('what will happen as soon as the battle starts', () => {
  const settled = (edit: (s: MatchState) => void, live = false): ReturnType<Editor['settling']> => { const d = desk(false, 5, 9000, (s): void => { edit(s); if (live) s.live = true; }); for (let i = 0; i < 400 && (d.e as unknown as { restBuilt: number }).restBuilt !== d.e.model.built; i++) d.run(16); d.run(3000); return d.e.settling(); };
  const legs = (mat: 'timber' | 'cable', braced: boolean) => (s: MatchState): void => {
    const add = (ax: number, ay: number, bx: number, by: number): void => { const a = k(ax, ay), b = k(bx, by); s.rigs[0]!.beams.push({ a: Math.min(a, b), b: Math.max(a, b), mat, wear: 0 }); };
    for (const x of [-2, 2]) add(x, 2, x, 9);
    if (mat === 'timber') for (const x of [-2, 2]) s.rigs[0]!.parts.push({ at: k(x, 9), kind: 'wheel', facing: 0, wear: 0 });
    if (braced) { add(-2, 2, 2, 9); add(2, 2, -2, 9); add(-2, 9, 2, 9); }
  };
  it('legs without a brace: amber, with the way out; braced they are fine', () => {
    for (const live of [false, true]) expect(settled(legs('timber', false), live)).toMatchObject({ bad: true, text: 'The legs will fold: brace them crosswise' });
    expect(settled(legs('timber', true))?.text ?? '').not.toMatch(/fold/);
  });
  it('cables are no legs', () => { expect(settled(legs('cable', false))).toMatchObject({ bad: true, text: 'Cables cannot carry it: stand it on timber or steel' }); });
  /** Beams and wheels on the bare cradle, as they were built in play. */
  const made = (beams: [number, number, number, number, MaterialId][], wheels: [number, number][]) => (s: MatchState): void => {
    const r = s.rigs[0]!;
    r.beams = beams.map(([ax, ay, bx, by, mat]) => { const a = k(ax, ay), b = k(bx, by); return { a: Math.min(a, b), b: Math.max(a, b), mat, wear: 0 }; });
    r.parts = wheels.map(([x, y]) => ({ at: k(x, y), kind: 'wheel', facing: 0, wear: 0 }));
  };
  /** An arm with a mast that two cables stay: each of them is held only by the other. */
  const ARM: [number, number, number, number, MaterialId][] = [[-2, 2, -10, 3, 'steel'], [-2, -2, -10, 3, 'steel'], [-10, 3, -19, 4, 'steel'], [-19, 4, -19, -8, 'steel'], [-19, 4, -30, 4, 'steel'], [-19, -8, -30, 4, 'steel']];
  const STAYS: [number, number, number, number, MaterialId][] = [[-19, -8, -2, -2, 'cable'], [-19, -8, -10, 3, 'cable']];
  it('an arm that cables stay over a mast is braced; without them, or hung up on a single joint, it is not', () => {
    const fine = (beams: typeof ARM): boolean => { const s = createMatch({ map: 'terraces', seed: 5, seats: 2 }); made(beams, [[-19, 4], [-30, 4]])(s); const r = s.rigs[0]!, { feet } = legsOf(r); expect(feet.length).toBe(2); return braced(r, feet); };
    expect(fine([...ARM, ...STAYS])).toBe(true);
    expect(fine(ARM)).toBe(false);
    expect(fine([...ARM, STAYS[1]!])).toBe(false);
    for (const live of [false, true]) {
      expect(settled(made([...ARM, ...STAYS], [[-19, 4], [-30, 4]]), live)?.text ?? '').not.toMatch(/fold/);
      expect(settled(made(ARM, [[-19, 4], [-30, 4]]), live)).toMatchObject({ bad: true, text: 'The legs will fold: brace them crosswise' });
    }
  });
  it('a joint in the middle of a straight beam between two feet does not count, unless a wheel is on it', () => {
    const feet = (wheels: [number, number][]): boolean => { const s = createMatch({ map: 'terraces', seed: 5, seats: 2 }); made([[-2, 2, -6, 9, 'steel'], [2, 2, -6, 9, 'steel'], [2, 2, 6, 9, 'steel'], [-2, 2, 6, 9, 'steel'], [-6, 9, 0, 9, 'steel'], [0, 9, 6, 9, 'steel']], wheels)(s); const r = s.rigs[0]!; return braced(r, legsOf(r).feet); };
    expect(feet([])).toBe(true);
    expect(feet([[-6, 9], [0, 9], [6, 9]])).toBe(false);
  });
  it('beside a cradle that sits on the ground nothing is a leg, and it has to sit there on both sides', () => {
    const ditch = (x: number, y: number): boolean => y >= 658 && x < 1130;
    expect(sits(ditch, 1100, 635)).toBe(true);
    expect(sits(ditch, 1120, 635)).toBe(false);
    expect(sits(ditch, 1100, 620)).toBe(false);
  });
  it('a stiff rig that sits down on its cradle leans, and does not fold up', () => {
    // (A tail on wheels and nothing on the other side: the cradle comes down by more than a third of its height.)
    const tail: typeof ARM = [[-2, -2, -10, -2, 'steel'], [-2, 2, -10, 2, 'steel'], [-10, -2, -10, 2, 'steel'], [-2, -2, -10, 2, 'steel'], [-10, -2, -18, -2, 'steel'], [-10, 2, -18, 2, 'steel'], [-18, -2, -18, 2, 'steel'], [-10, -2, -18, 2, 'steel'], [-10, 2, -12, 5, 'steel'], [-18, 2, -12, 5, 'steel'], [-18, 2, -20, 5, 'steel'], [-18, -2, -20, 5, 'steel']];
    const got = settled(made(tail, [[-12, 5], [-20, 5]]));
    expect(got?.text).toMatch(/^settles like this, leaning \d+°$/);
    expect(got?.bad).toBe(false);
  });
  it('says nothing bad of the rig everybody starts with', () => { expect(settled(() => undefined)?.bad ?? false).toBe(false); });
  it('an end that nothing holds is shown at its place, and something that folds in amber', () => {
    const words = (edit: (s: MatchState) => void): string[] => { const d = desk(false, 5, 9000, edit); d.run(200); d.e.drawOver(document.createElement('canvas').getContext('2d')!); return d.e.labels.placed.map(l => l.text); };
    const add = (s: MatchState, ax: number, ay: number, bx: number, by: number): void => { const a = k(ax, ay), b = k(bx, by); s.rigs[0]!.beams.push({ a: Math.min(a, b), b: Math.max(a, b), mat: 'steel', wear: 0 }); };
    expect(words(s => add(s, 4, -1, 11, -3))).toContain('This end will swing: hold it with a second beam');
    expect(words(s => { add(s, -2, -4, -1, -12); add(s, 2, -4, 3, -12); add(s, -1, -12, 3, -12); })).toContain('Something on it will fold: brace it crosswise');
    expect(words(() => undefined).join()).not.toMatch(/swing|fold/);
  });
});

describe('where the picture is', () => {
  it('goes back to where it was after a drag along its edge, unless the new piece would be out of sight', () => {
    for (const touch of [false, true]) {
      const d = desk(touch, 5, 9000);
      d.e.owned = true;
      d.in.cam.lookAt(d.e.rig.x - 30, d.e.rig.y, 3); d.in.cam.snap();
      const x = d.in.cam.x, off = x - d.e.rig.x;
      // To the edge, and back again a good way.
      d.pull(d.at(4, -1), [1588, d.at(4, -4)[1]]);
      d.run(1500);
      expect(d.in.cam.x, String(touch)).toBeGreaterThan(x + 25);
      const near = d.at(12, -5);
      (d.e as unknown as { held: { again(a: number, b: number): void } }).held.again(near[0], near[1] + (touch ? 58 : 0));
      drop(d);
      d.run(2500);
      // (The rig may have been set down a little to the side with it: the picture goes along.)
      expect(d.in.cam.x - d.e.rig.x, String(touch)).toBeCloseTo(off, 0);
      // Far out, and let go there: there it stays.
      d.e.mat = 'steel';
      d.pull(d.at(4, -1), [1588, d.at(4, -4)[1]]);
      d.run(touch ? 1000 : 600);
      const there = d.in.cam.x - d.e.rig.x, at = d.in.tag!;
      drop(d);
      d.run(2500);
      const sx = d.in.cam.toScreenX(d.e.rig.x + ((at.at % 256) - 128) * 10);
      expect(d.e.model.build.length, `${d.said.join(' | ')} ${JSON.stringify(at.tag)}`).toBeGreaterThan(1);
      expect(sx > 280 && sx < 1592, `${sx}`).toBe(true);
      expect(d.in.cam.x - d.e.rig.x).toBeCloseTo(there, 0);
    }
  });
  it('a short rest at the edge does nothing with a finger, nor does passing under the bar at the top', () => {
    const d = desk(true);
    d.in.cam.lookAt(d.e.rig.x, d.e.rig.y - 40, 3); d.in.cam.snap();
    const y = d.in.cam.y, x = d.in.cam.x;
    d.pull(d.at(4, -1), [900, 86]);
    d.run(300);
    expect(d.in.cam.y).toBe(y);
    (d.e as unknown as { held: { again(a: number, b: number): void } }).held.again(900, 60 + 58);
    d.run(3000);
    expect([d.in.cam.x, d.in.cam.y]).toEqual([x, y]);
  });
  it('what has been shown is what is built and paid, whatever the picture does and however the finger trembles', () => {
    for (const touch of [false, true]) for (let ms = 100; ms < 2600; ms += 170) {
      const d = desk(touch, 5, 9000), g = document.createElement('canvas').getContext('2d')!, money = d.e.model.rig.credits;
      d.in.cam.lookAt(d.e.rig.x, d.e.rig.y, 3); d.in.cam.snap();
      d.pull(d.at(4, -1), [1588, d.at(4, -4)[1]]);
      for (let t = 0; t < ms; t += 16) { d.run(16); d.e.drawOver(g); }
      const shown = d.in.tag!, held = (d.e as unknown as { held: { x: number; y: number; again(a: number, b: number): void } }).held;
      // (A last little jump, that no picture has shown.)
      held.again(held.x - 9, held.y + 9);
      drop(d);
      if (shown.tag.tone === 'no') { expect(d.e.model.rig.credits).toBe(money); continue; }
      expect(money - d.e.model.rig.credits, `${touch} ${ms}`).toBe(Number(shown.tag.main));
    }
  });
  it('after it has been set down shows the rig and what it stands on, also if the player has moved it', () => {
    for (const owned of [false, true]) {
      const d = desk(false, 5, 9000);
      d.e.toggleLift(); d.run(1500);
      for (const x of [-2, 2]) for (const to of [-3, 3]) d.e.build({ t: 'beam', a: k(x, 2), b: k(to, 11), mat: 'steel' });
      if (owned) { d.e.owned = true; d.in.cam.lookAt(d.e.rig.x + 200, d.e.rig.y - 150, 3); }
      d.run(1500);
      d.e.toggleLift(); d.run(3000);
      const low = d.in.cam.toScreenY(d.e.rig.y + 113), [x, y] = d.at(0, -5);
      expect(low, String(owned)).toBeLessThan(900 - 270);
      expect(y).toBeGreaterThan(80);
      expect(x > 280 && x < 1592).toBe(true);
    }
  });
});

describe('the box with the price and the panels', () => {
  it('never lies on one of them', () => {
    const view: Box = { left: 72, right: 720, top: 50, bottom: 382 }, walls: Box[] = [{ left: 490, right: 670, top: 6, bottom: 94 }, { left: 74, right: 420, top: 336, bottom: 380 }];
    const over = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    for (const touch of [false, true]) for (let x = 80; x < 720; x += 40) for (let y = 40; y < 380; y += 20) for (const [dx, dy] of [[0, 100], [0, -100], [90, 60], [-90, 60]] as const) {
      const b = placeTag(x, y, dx, dy, 150, 54, view, touch, walls);
      expect(walls.some(w => over(b, w)), `${touch} ${x},${y} ${dx},${dy}`).toBe(false);
    }
  });
});
