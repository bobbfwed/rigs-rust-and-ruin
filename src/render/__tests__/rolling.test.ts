// Wheels, belts, the devices on the cradle, the crane, long beams.
import { beforeAll, describe, expect, it } from 'vitest';
import { PARTS, isWheel, partIndex } from '../../sim/constants';
import { CRADLE_BEAMS, addRig, createWorld, hashWorld, holdLevel, levelOnce, setControls, step } from '../../sim/physics';
import type { World } from '../../sim/physics';
import { RigDraft } from '../../sim/presets';
import type { GearId, PartId } from '../../sim/types';
import { jointKey } from '../../sim/types';
import { Chains } from '../belts';
import { groundUnder, legsOut } from '../devices';
import { drawHoist } from '../hoist';
import { Renderer } from '../index';
import { STRIP, RigSheet, rowOf } from '../rigArt';
import { cableSag, wheelScale } from '../rigs';
import { WHEEL_KIND } from '../wheelArt';
import { calls, fakeCanvas, installFakeDom } from './fakeCanvas';

beforeAll(installFakeDom);

function rows(joints: number[], links: [number, number][], cut: number[] = []): { row: number[]; loose: [number, number] }[] {
  const c = new Chains();
  c.find(joints, joints.length, links.map((l) => l[0]), links.map((l) => l[1]), links.map((_, i) => (cut.includes(i) ? 1 : 0)), links.length);
  return Array.from({ length: c.n }, (_, i) => ({ row: Array.from(c.seq.slice(c.start[i], c.start[i + 1])), loose: [c.loose0[i]!, c.loose1[i]!] }));
}

describe('which tracks share a belt', () => {
  it('one alone, two, and a long row in whatever order they were built', () => {
    expect(rows([5], [])).toEqual([{ row: [5], loose: [-1, -1] }]);
    expect(rows([5, 9], [[5, 9]]).map((r) => r.row)).toEqual([[5, 9]]);
    expect(rows([1, 2, 3, 4], [[3, 1], [4, 2], [1, 4]]).map((r) => r.row)).toEqual([[2, 4, 1, 3]]);
  });

  it('a cut beam leaves two loose ends, and the rest of a row whole', () => {
    expect(rows([1, 2], [[1, 2]], [0])).toEqual([{ row: [1], loose: [2, 2] }, { row: [2], loose: [1, 1] }]);
    expect(rows([1, 2, 3], [[1, 2], [2, 3]], [1])).toEqual([{ row: [1, 2], loose: [-1, 3] }, { row: [3], loose: [2, 2] }]);
  });

  it('every beam between two tracks lies under exactly one belt, also in rings and branches', () => {
    for (const links of [[[1, 2], [2, 3], [3, 1]], [[1, 2], [1, 3], [1, 4]], [[1, 2], [2, 3], [3, 4], [4, 1], [1, 3]]] as [number, number][][]) {
      const joints = [...new Set(links.flat())];
      const seen: string[] = [];
      for (const { row } of rows(joints, links)) {
        expect(new Set(row).size).toBe(row.length);
        for (let i = 1; i < row.length; i++) seen.push([row[i - 1]!, row[i]!].sort().join('-'));
      }
      expect(seen.sort()).toEqual(links.map((l) => [...l].sort().join('-')).sort());
    }
  });
});

function rig(kind: PartId, gear: GearId, tuned = 0): { w: World; r: number } {
  const w = createWorld({ floorY: 500 });
  const d = new RigDraft(0, 0, 440);
  d.beam(-2, 2, -6, 3, 'steel').beam(-2, 0, -6, 3, 'steel').beam(2, 2, 6, 3, 'steel').beam(2, 0, 6, 3, 'steel').beam(-6, 3, 6, 3, 'steel');
  d.part(-6, 3, kind).part(6, 3, kind);
  d.rig.gear = gear;
  d.rig.engine = tuned;
  d.rig.tread = tuned;
  return { w, r: addRig(w, d.rig) };
}
function shown(w: World): Renderer {
  const v = new Renderer(fakeCanvas(), { quality: 2 });
  v.resize(1600, 900, 1);
  v.load(w, {});
  return v;
}

describe('what a rig rolls on', () => {
  it('every kind of wheel has a picture, and nothing else does', () => {
    PARTS.forEach((p, i) => expect(WHEEL_KIND[i]! >= 0, p.id).toBe(isWheel(p.id)));
  });

  it('turns by the ground it covers, large wheels more slowly', () => {
    const turned = (kind: PartId): { angle: number; way: number } => {
      const { w, r } = rig(kind, 'gyro');
      const v = shown(w);
      const j = w.rigKeys[r]!.get(jointKey(-6, 3))!;
      for (let i = 0; i < 60; i++) { step(w); v.tick(w); }
      const x = w.jx[j]!;
      const spin = (v.rigs as unknown as { spin: Float32Array }).spin;
      const a = spin[j]!;
      for (let i = 0; i < 90; i++) { setControls(w, r, 1, false); step(w); v.tick(w); }
      return { angle: spin[j]! - a, way: w.jx[j]! - x };
    };
    for (const kind of ['wheel', 'bigwheel', 'track'] as const) {
      const { angle, way } = turned(kind);
      expect(way, kind).toBeGreaterThan(20);
      expect(angle * PARTS[partIndex(kind)]!.r, kind).toBeGreaterThan(way * 0.85);
      // (A wheel spins a little as it sets off.)
      expect(angle * PARTS[partIndex(kind)]!.r, kind).toBeLessThan(way * 1.6);
    }
  });

  it('knows the steps of engine and tread, and draws large wheels hardly any larger from afar', () => {
    const { w, r } = rig('bigwheel', 'gyro', 2);
    const v = shown(w);
    expect([v.rigs.engine[r], v.rigs.tread[r]]).toEqual([2, 2]);
    expect(wheelScale(0, 2)).toBe(2);
    expect(wheelScale(2, 2)).toBeLessThan(1.3);
    expect(wheelScale(2, 1)).toBe(1);
  });
});

describe('the devices', () => {
  it('drawing them changes nothing, at work or cut to pieces', () => {
    for (const gear of ['gyro', 'jets', 'legs'] as const) {
      const a = rig('track', gear, 1), b = rig('track', gear, 1);
      const v = shown(b.w);
      const before = calls.drawImage;
      for (let i = 0; i < 160; i++) {
        for (const { w, r } of [a, b]) {
          if (i === 30 && !levelOnce(w, r)) holdLevel(w, r, true);
          if (i === 90) w.bBroken[w.rigB0[r]! + CRADLE_BEAMS + 4] = 1;
          setControls(w, r, 1, false);
          step(w);
        }
        v.tick(b.w);
        v.camera.lookAt(0, 440, i % 2 ? 0.4 : 3);
        v.camera.snap();
        v.drawBattle({ alpha: 0.5, dt: 1 / 60 });
      }
      expect(hashWorld(b.w), gear).toBe(hashWorld(a.w));
      expect(calls.drawImage).toBeGreaterThan(before + 1000);
    }
  });

  it('legs stand on the ground while they push, and are folded away before and after', () => {
    expect([legsOut(0), legsOut(0.5), legsOut(1)]).toEqual([0, 1, 0]);
    const { w, r } = rig('wheel', 'legs');
    const v = shown(w);
    for (let i = 0; i < 60; i++) { step(w); v.tick(w); }
    levelOnce(w, r);
    for (let i = 0; i < 25; i++) { step(w); v.tick(w); }
    for (const k of [0, 1]) expect(v.rigs.footY[r * 2 + k]).toBeCloseTo(500, 0);
    expect(v.rigs.footX[r * 2]!).toBeLessThan(v.rigs.footX[r * 2 + 1]!);
    expect(groundUnder(w, 0, 100, 50)).toBe(150);
  });

  it('side jets blow down at the end that goes up and up at the other, and only while they really push', () => {
    const { w, r } = rig('wheel', 'jets');
    const v = shown(w);
    w.rigLevelT[r] = 1;
    w.rigLevelDir[r] = 1;
    expect([v.rigs.blows(w, r, 0), v.rigs.blows(w, r, 1)]).toEqual([0, 0]);
    w.rigWork[r] = 1;
    expect([v.rigs.blows(w, r, 0), v.rigs.blows(w, r, 1)]).toEqual([1, -1]);
    w.rigLevelDir[r] = -1;
    expect([v.rigs.blows(w, r, 0), v.rigs.blows(w, r, 1)]).toEqual([-1, 1]);
  });
});

describe('long beams and the crane', () => {
  it('a long beam repeats its material instead of stretching it', () => {
    const art = new RigSheet(1);
    const taken: number[][] = [];
    const g = { drawImage: (...a: number[]): void => { taken.push(a); } } as unknown as CanvasRenderingContext2D;
    for (const [from, len] of [[0, 60], [40, 128], [10, 360]] as const) {
      taken.length = 0;
      art.beam(g, rowOf(1, true), from, len, 1);
      let end = 0;
      for (const a of taken) {
        // Source and target are equally long, no piece leaves the strip, and no gap opens.
        expect(a[3]! / art.q).toBeCloseTo(a[7]!, 5);
        expect((a[1]! + a[3]!) / art.q).toBeLessThanOrEqual(STRIP + 1e-6);
        expect(a[5]!).toBeLessThanOrEqual(end + 1e-6);
        end = a[5]! + a[7]!;
      }
      expect(end).toBeCloseTo(len, 5);
    }
  });

  it('a cable sags by its own weight, more when it is loose, not when it is pulled tight', () => {
    expect(cableSag(80, 0)).toBeLessThan(1);
    expect(cableSag(500, 0)).toBeGreaterThan(8);
    expect(cableSag(500, 0.5)).toBe(0);
    expect(cableSag(200, 0, 10)).toBeGreaterThan(cableSag(200, 0) * 3);
    for (const len of [100, 300, 600]) expect(cableSag(len, 0, len)).toBeLessThanOrEqual(len * 0.16);
  });

  it('there is no crane while the rig stands on the ground', () => {
    let strokes = 0;
    const g = new Proxy({}, { get: (_t, k): (() => void) => (k === 'stroke' ? (): void => { strokes++; } : (): void => undefined), set: (): boolean => true }) as CanvasRenderingContext2D;
    drawHoist(g, 0, 0, 0);
    expect(strokes).toBe(0);
    drawHoist(g, 0, 0, 1);
    expect(strokes).toBeGreaterThan(8);
  });
});
