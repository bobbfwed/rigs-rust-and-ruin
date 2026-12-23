import { describe, expect, it } from 'vitest';
import { PARTS, jointKey, partIndex } from '../../../sim/index';
import type { Order, Rig } from '../../../sim/index';
import { FINE, ROUND_TICKS, STEP, blocksOf, busyOf, dragLength, fitStart, groupOf, heldParts, laneOf, lanesOf, leanOf, leanText, roomFrom, seconds, snap, loadedAt, salvoTime } from '../timelineMath';
import { testMatch } from './helpers';

const none = { parts: [] } as unknown as Rig;

describe('the timeline', () => {
  it('snaps to half seconds, or tenths with the modifier', () => {
    expect(snap(44, STEP)).toBe(30);
    expect(snap(46, STEP)).toBe(60);
    expect(snap(46, FINE)).toBe(48);
    expect(seconds(75)).toBe('1.3');
  });

  it('has a lane for moving, each weapon and defence, and the Core; twins get numbers', () => {
    const at = (x: number): number => jointKey(x, 0);
    const parts = (['wheel', 'dome', 'cannon', 'cannon', 'mortar'] as const).map((kind, i) => ({ at: at(i), kind, facing: 0, wear: 0 }));
    const lanes = lanesOf({ parts } as unknown as Rig);
    expect(lanes.map(l => l.name)).toEqual(['Move', 'Hop', 'Brace', 'Balance', 'Cannon 1', 'Cannon 2', 'Mortar', 'Dome', 'Core']);
    expect(laneOf({ t: 'fire', at: 0, part: at(2), angle: 0, power: 1 })).toBe(lanes[4]!.id);
    expect(laneOf({ t: 'tilt', at: 0, len: 9, to: 0 })).toBe('lean');
    expect(groupOf({ t: 'tilt', at: 0, len: 9, to: 0 })).not.toBe(groupOf({ t: 'drive', at: 0, len: 9, dir: 1 }));
    expect(laneOf({ t: 'hop', at: 0, angle: 0, power: 1 })).toBe('hop');
    expect(laneOf({ t: 'brace', at: 0, len: 9 })).toBe('brace');
    expect(laneOf({ t: 'overcharge', at: 0, angle: 0 })).toBe('core');
  });

  it('turns the direction of the handle into a lean, and snaps to upright', () => {
    expect([90, 85, 97, 60, 120, 0, 180, 300, 230].map(leanOf)).toEqual([0, 0, 0, 30, -30, 90, -90, 90, -90]);
    expect([leanText(0), leanText(30), leanText(-5)]).toEqual(['upright', '30° right', '5° left']);
  });

  it('knows what gets in whose way', () => {
    const rig = { parts: [{ at: 5, kind: 'cannon', facing: 0, wear: 0 }] } as unknown as Rig;
    // Moving, hopping, bracing and balancing may all go on at once.
    expect(new Set([{ t: 'drive', at: 0, len: 9, dir: 1 }, { t: 'brace', at: 0, len: 9 }, { t: 'hop', at: 0, angle: 0, power: 1 }, { t: 'tilt', at: 0, len: 9, to: 0 }].map(o => groupOf(o as Order))).size).toBe(4);
    expect(busyOf({ t: 'fire', at: 0, part: 5, angle: 0, power: 1 }, rig)).toBe(PARTS[partIndex('cannon')]!.reload);
    expect(busyOf({ t: 'brace', at: 0, len: 42 }, rig)).toBe(42);
  });

  it('puts a shot at the nearest time the gun is loaded', () => {
    const blocks = [{ from: 120, to: 300 }];
    expect(fitStart(blocks, 400, 180, STEP, false)).toBe(390);
    expect(fitStart(blocks, 250, 180, STEP, false)).toBe(300);
    // Nothing fits before the block: it starts too early for a whole reload.
    expect(fitStart(blocks, 60, 180, STEP, false)).toBe(300);
    expect(fitStart([], 5000, 180, STEP, false)).toBe(ROUND_TICKS - STEP);
  });

  it('lets a shot follow a reload that does not end on a step', () => {
    expect(fitStart([{ from: 0, to: 200 }], 190, 100, STEP, false)).toBe(200);
  });

  it('keeps bars inside the 20 seconds, and says when there is no room', () => {
    expect(fitStart([], 1190, 120, STEP, true)).toBe(ROUND_TICKS - 120);
    expect(fitStart([{ from: 0, to: 1190 }], 600, 60, STEP, true)).toBeNull();
  });

  it('stops a bar being pulled longer at the next one', () => {
    const items: { id: number; o: Order }[] = [
      { id: 1, o: { t: 'drive', at: 0, len: 60, dir: 1 } },
      { id: 2, o: { t: 'drive', at: 300, len: 60, dir: -1 } },
      { id: 3, o: { t: 'brace', at: 30, len: 60 } },
    ];
    // (A brace is in nobody's way: the rig stands still for that part of the drive.)
    expect(heldParts(items, { at: 0, len: 60 })).toEqual([{ from: 30, to: 60 }]);
    expect(heldParts(items, { at: 300, len: 60 })).toEqual([]);
    const others = blocksOf(items, 'drive', none, 1);
    expect(roomFrom(others, 0)).toBe(300);
    expect(dragLength(others, 0, 700, STEP, 1200)).toBe(300);
    expect(dragLength(others, 0, 700, STEP, 150)).toBe(150);
    expect(dragLength(others, 0, -50, STEP, 1200)).toBe(STEP);
  });
});

describe('everything at once', () => {
  const rig = { ...testMatch(2).rigs[0]! };
  rig.parts = [...rig.parts, { ...rig.parts.find(p => p.kind === 'cannon')!, at: 1, kind: 'howitzer' }];
  const cannon = rig.parts.find(p => p.kind === 'cannon')!.at;
  const shot = (id: number, part: number, at: number): { id: number; o: Order } => ({ id, o: { t: 'fire', at, part, angle: 0, power: 50 } });
  it('finds the guns that are loaded, before and after their other shots', () => {
    expect(loadedAt([], rig, 0)).toEqual([cannon, 1]);
    const items = [shot(1, cannon, 300)];
    expect(loadedAt(items, rig, 330)).toEqual([1]);
    expect(loadedAt(items, rig, 270)).toEqual([1]); // it would still be reloading for the shot at 300
    expect(loadedAt(items, rig, 720)).toEqual([cannon, 1]);
  });
  it('picks the first moment at which the most are loaded', () => {
    expect(salvoTime([], rig, 60)).toBe(60);
    const items = [shot(1, cannon, 60), shot(2, 1, 60)];
    const t = salvoTime(items, rig, 60)!;
    expect(loadedAt(items, rig, t)).toHaveLength(2);
    expect(loadedAt(items, rig, t - STEP).length).toBeLessThan(2);
  });
});
