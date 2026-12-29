// The aiming ring that also fires at its rim: thumbs as they really move, picture by picture.
import { beforeEach, describe, expect, it } from 'vitest';
import { RIM_MS, RIM_OFF, RIM_ON, RingThumb, ringPower, ringRadius } from '../ring';
import type { RingHands } from '../ring';
import { RING_KEY, loadRing, saveRing } from '../ringPref';

let now = 0, on = true, d = 0, a = 0, holders: Set<string>, hands: RingHands, t: RingThumb, log: string[];
const FRAME = 16;
beforeEach(() => {
  now = 1000; on = true; d = 0; a = 0; log = []; holders = new Set();
  hands = { aim: { angle: 45, power: 60 }, holds: (_, by): boolean => holders.has(by), hold: (_, down, by): void => { if (down) holders.add(by); else holders.delete(by); log.push(`${down ? 'on' : 'off'} ${Math.round(hands.aim.angle)} ${Math.round(hands.aim.power)}`); } };
  t = new RingThumb(hands, 'finger1', () => on);
});
const put = (r: number, deg = a): void => { d = r; a = deg; const q = (deg * Math.PI) / 180; t.move(Math.cos(q) * r, -Math.sin(q) * r, now); };
/** The thumb goes there in a straight line, in so many milliseconds. */
const go = (r: number, ms: number, deg = a): void => { const n = Math.max(1, Math.round(ms / FRAME)), d0 = d, a0 = a; for (let i = 1; i <= n; i++) { now += FRAME; put(d0 + ((r - d0) * i) / n, a0 + ((deg - a0) * i) / n); t.look(now); } };
/** It stays, trembling by so many pixels, or quite still: then no event comes, only pictures are drawn. */
const stay = (ms: number, shake = 0): void => { const at = d; for (let i = 0; i < ms / FRAME; i++) { now += FRAME; if (shake) put(at + Math.sin(i * 1.7) * shake); t.look(now); } d = at; };

describe('the aiming ring', () => {
  it('has full power before the rim, and shows each power where it is set', () => {
    expect([ringPower(5), ringPower(54), ringPower(RIM_OFF), ringPower(70)]).toEqual([10, 100, 100, 100]);
    for (const p of [20, 50, 100]) expect(ringPower(ringRadius(p))).toBeCloseTo(p);
  });
  it('fires once the thumb is out at the rim for a moment, also if it keeps quite still, and stops when it is lifted', () => {
    put(0); go(70, 100);
    expect(log).toEqual([]);
    stay(RIM_MS + FRAME);
    expect(log).toEqual(['on 0 100']);
    stay(1000);
    t.up();
    expect([log.length, t.fires, holders.size]).toEqual([2, false, 0]);
  });
  it('a tap at the rim, or a flick across it and back, only aims', () => {
    put(65, 30); stay(90); t.up();
    expect(hands.aim.angle).toBeCloseTo(30);
    t = new RingThumb(hands, 'finger2', () => on);
    put(0); go(72, 90); go(40, 60); stay(300); t.up();
    expect(log).toEqual([]);
  });
  it('a thumb that trembles at the rim goes on firing, and one that is let back stops once', () => {
    put(0); go(RIM_ON + 1, 100); stay(2000, 4);
    expect(log).toEqual(['on 0 100']);
    go(RIM_OFF, 60); stay(1000, 3);
    expect(log.length).toBe(2);
  });
  it('fires with the power it rested at, and turning along the rim corrects only the direction', () => {
    put(0); go(35, 150, 40); stay(300, 2);
    const rested = hands.aim.power;
    expect(rested).toBeGreaterThan(50); expect(rested).toBeLessThan(65);
    expect(Math.abs(t.mark! - rested)).toBeLessThan(6);
    go(68, 120); stay(200);
    expect(t.fires).toBe(true);
    const power = hands.aim.power;
    expect(Math.abs(power - rested)).toBeLessThan(8);
    go(67, 900, 75);
    expect([Math.round(hands.aim.angle), hands.aim.power, t.fires]).toEqual([75, power, true]);
    // Let back a little and out again: the same power. In the middle it begins anew.
    go(56, 60); stay(500);
    expect(t.fires).toBe(false);
    go(68, 60); stay(200);
    expect([hands.aim.power, t.fires]).toEqual([power, true]);
    go(5, 100); go(68, 100); stay(200);
    expect([hands.aim.power, t.fires, t.mark]).toEqual([100, true, null]);
  });
  it('the push outward changes the chosen power little, however fast it is', () => {
    for (const ms of [50, 120, 250, 400, 600]) {
      t.up(); t = new RingThumb(hands, 'finger1', () => on);
      put(0); go(32, 120); stay(400, 1); go(68, ms); stay(200);
      expect(t.fires).toBe(true);
      expect(Math.abs(hands.aim.power - ringPower(32))).toBeLessThan(10);
    }
  });
  it('a thumb that lands beside the middle and pulls out has full power; one that stays there means it', () => {
    put(30); stay(200); go(68, 120); stay(200);
    expect([t.fires, hands.aim.power]).toEqual([true, 100]);
    t.up(); t = new RingThumb(hands, 'finger1', () => on);
    // Just out of the middle, and there it stays.
    put(4); go(24, 200); stay(300, 1); go(68, 120); stay(200);
    expect(Math.abs(hands.aim.power - ringPower(24))).toBeLessThan(6);
    t.up(); t = new RingThumb(hands, 'finger1', () => on);
    put(30); stay(600); go(68, 120); stay(200);
    expect(Math.abs(hands.aim.power - ringPower(30))).toBeLessThan(6);
  });
  it('switched off it only aims, also in the middle of firing, and full power is at the rim again', () => {
    put(0); go(35, 150); stay(300); go(68, 100); stay(200);
    expect(t.fires).toBe(true);
    on = false; stay(32);
    expect([t.fires, holders.size, hands.aim.power, t.mark]).toEqual([false, 0, 100, null]);
    stay(1000);
    expect(log.length).toBe(2);
    on = true; stay(32);
    expect(t.fires).toBe(true);
  });
  it('fires on when the page had let go of everything while the thumb stayed on it', () => {
    put(0); go(68, 100); stay(200);
    holders.clear();
    put(69);
    expect([...holders]).toEqual(['finger1']);
  });
});

describe('the switch for the rim', () => {
  it('is on at first, kept on this device, and does without storage', () => {
    const kept = new Map<string, string>(), store = { getItem: (k: string): string | null => kept.get(k) ?? null, setItem: (k: string, v: string): void => { kept.set(k, v); } };
    expect(loadRing(store)).toBe(true);
    saveRing(store, false);
    expect([loadRing(store), [...kept.keys()]]).toEqual([false, [RING_KEY]]);
    saveRing(store, true);
    expect(loadRing(store)).toBe(true);
    const broken = { getItem: (): string | null => { throw new Error('no'); }, setItem: (): void => { throw new Error('no'); } };
    expect([loadRing(null), loadRing(broken)]).toEqual([true, true]);
    expect(() => saveRing(broken, false)).not.toThrow();
  });
});
