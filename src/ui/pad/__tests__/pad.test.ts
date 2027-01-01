import { describe, expect, it } from 'vitest';
import { memoryStore } from '../../../session/store';
import { SettingsBook } from '../../../settings';
import { Pilot } from '../../game/pilot';
import { PadHands } from '../hands';
import { labelOf } from '../inUse';
import { nextSpot } from '../jump';
import type { RawPad } from '../state';
import { PadState, stick } from '../state';

const raw = (down: readonly number[] = [], axes: readonly number[] = [0, 0, 0, 0], id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)'): RawPad => ({ id, index: 0, connected: true, axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) });
const settings = new SettingsBook(memoryStore()).now;

describe('a controller', () => {
  it('a stick near the middle is at rest, and reaches full at the rim', () => {
    expect(stick(0.1, -0.12)).toEqual({ x: 0, y: 0 });
    expect(stick(1, 0)).toEqual({ x: 1, y: 0 });
    expect(stick(NaN, 0)).toEqual({ x: 0, y: 0 });
    const s = stick(0.6, 0.6);
    expect(s.x).toBeCloseTo(s.y); expect(Math.hypot(s.x, s.y)).toBeLessThan(1);
  });

  it('a button that was down before counts only once it is pressed again', () => {
    const p = new PadState();
    expect([p.take(raw()), p.take(raw([0]))]).toEqual([false, true]);
    expect([p.pressed(0), p.held(0)]).toEqual([true, true]);
    p.renew();
    p.take(raw([0]));
    expect([p.pressed(0), p.held(0)]).toEqual([false, false]);
    p.take(raw()); p.take(raw([0]));
    expect([p.pressed(0), p.held(0), p.news]).toEqual([true, true, 0]);
  });

  it('a worn stick that never rests in the middle does not take the game from the mouse', () => {
    const p = new PadState(), worn = [0.3, 0, 0, -0.25];
    p.take(raw([], worn)); p.settle();
    expect([p.take(raw([], worn)), p.take(raw([], [0.34, 0.05, 0, -0.2]))]).toEqual([false, false]);
    expect(p.take(raw([], [0.9, 0, 0, -0.25]))).toBe(true);
    p.settle();
    expect([p.take(raw([7], [0.9, 0, 0, 0])), p.take(raw([7], [0.9, 0, 0, 0]))]).toEqual([true, false]);
  });

  it('an axis that rests at its end is no stick until it has been near the middle', () => {
    const p = new PadState();
    p.take(raw([], [0, 0, -1, 0])); expect(p.right).toEqual({ x: 0, y: 0 });
    p.take(raw([], [0, 0, 0.1, 0])); p.take(raw([], [0, 0, -1, 0])); expect(p.right.x).toBe(-1);
  });

  it('knows a controller with shapes', () => {
    const p = new PadState();
    p.take(raw([], [], 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')); expect(p.shapes).toBe(true);
    p.take(raw()); expect(p.shapes).toBe(false);
  });
});

describe('the D-pad', () => {
  const all = [{ x: 100, y: 100 }, { x: 100, y: 200 }, { x: 300, y: 110 }, { x: 130, y: 400 }];
  it('goes to the next button that way', () => {
    expect([nextSpot(all[0]!, all, 'down'), nextSpot(all[0]!, all, 'right'), nextSpot(all[1]!, all, 'down'), nextSpot(all[0]!, all, 'up'), nextSpot(all[0]!, all, 'left')]).toEqual([1, 2, 3, -1, -1]);
  });
});

describe('a battle by controller', () => {
  const make = (mode: 'rig' | 'core'): { pilot: Pilot; hands: PadHands; did: string[]; p: PadState; go: (r: RawPad, ms?: number) => void; moves: () => number } => {
    let moves = 0;
    const pilot = new Pilot(() => undefined, () => 0, () => { moves++; }), did: string[] = [], on = (s: string) => (): void => { did.push(s); };
    pilot.mode = mode;
    const hands = new PadHands(pilot, { eject: on('eject'), surge: on('surge'), auto: on('auto'), guards: on('guards'), nextGun: on('gun'), aims: () => undefined }), p = new PadState();
    p.take(raw());
    return { pilot, hands, did, p, moves: () => moves, go: (r, ms = 16): void => { p.take(r); hands.frame(p, settings.pad, ms); } };
  };

  it('drives, fires and lets go', () => {
    const t = make('rig');
    t.go(raw([7], [1, 0, 0, 0]));
    expect([t.pilot.side, t.pilot.held.has('fire')]).toEqual([1, true]);
    t.go(raw());
    expect([t.pilot.side, t.pilot.held.size]).toEqual([0, 0]);
    t.go(raw([7, 1], [-1, 0, 0, 0]));
    t.hands.drop();
    expect([t.pilot.side, t.pilot.held.size]).toEqual([0, 0]);
  });

  it('the stick upward burns the thrusters of a rig that flies, also together with the trigger', () => {
    const t = make('rig');
    t.pilot.flies = true;
    t.go(raw([], [0, -1, 0, 0])); expect(t.pilot.held.has('jump')).toBe(true);
    t.go(raw([6], [0, 0, 0, 0])); expect(t.pilot.held.has('jump')).toBe(true);
    t.go(raw()); expect(t.pilot.held.has('jump')).toBe(false);
    t.pilot.flies = false;
    t.go(raw([], [0, -1, 0, 0])); expect(t.pilot.held.has('jump')).toBe(false);
  });

  it('aims where the stick points, and keeps the aim when it springs back; aiming is no first move', () => {
    const t = make('rig');
    t.pilot.aim = { angle: 0, power: 60 };
    for (let i = 0; i < 40; i++) t.go(raw([], [0, 0, 0, -1]));
    expect(t.pilot.aim.angle).toBeCloseTo(90, 0);
    for (const y of [-0.5, -0.2, 0.3]) t.go(raw([], [0, 0, 0, y]));
    expect([Math.round(t.pilot.aim.angle), t.pilot.aim.power, t.moves()]).toEqual([90, 60, 0]);
    t.go(raw([5]), 16); const step = t.pilot.aim.power - 60;
    expect(step).toBeGreaterThan(0); expect(step).toBeLessThan(1);
    for (let i = 0; i < 200; i++) t.go(raw([5]));
    expect(t.pilot.aim.power).toBe(100);
  });

  it('what is pressed once happens once', () => {
    const t = make('rig');
    t.go(raw([3, 2, 13, 12, 8])); t.go(raw([3, 2, 13, 12, 8]));
    expect([...t.did].sort()).toEqual(['auto', 'eject', 'guards', 'gun', 'surge']);
  });

  it('a loose Core rolls and jumps, by any of the two buttons', () => {
    const t = make('core');
    for (const b of [7, 6, 0]) { t.go(raw([b], [-1, 0, 0, 0])); expect([t.pilot.side, t.pilot.held.has('jump'), t.pilot.held.has('fire')]).toEqual([-1, true, false]); t.go(raw()); expect(t.pilot.held.has('jump')).toBe(false); }
  });
});

it('buttons say what stands on the key or the controller', () => {
  expect([labelOf(settings, 'fire', false), labelOf(settings, 'fire', true), labelOf(settings, 'surge', false), labelOf(settings, 'surge', false, true), labelOf(settings, 'left', true)]).toEqual(['Space', 'RT', 'R', 'C', '']);
});
