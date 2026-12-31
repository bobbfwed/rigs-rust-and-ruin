import { describe, expect, it } from 'vitest';
import { GRAVITY } from '../../sim/index';
import { cosDeg, sinDeg } from '../../sim/fixed';
import { fire, leanMost, setDown, steer, takeOff } from '../autopilot';
import type { Craft, Hands } from '../autopilot';

/** A rig as a point: the thrusters take some ticks to light, and it turns at a certain rate. */
function flying(lift: number, g = GRAVITY): { c: Craft; go: (h: Hands) => void } {
  const c: Craft = { x: 0, y: 0, vx: 0, vy: 0, lift, burning: false, ...(g === GRAVITY ? {} : { g }) };
  let level = 0;
  let lean = 0;
  return {
    c,
    go: (h): void => {
      c.burning = h.burn;
      for (let k = 0; k < 6; k++) {
        level = Math.max(0, Math.min(1, level + (h.burn ? 0.1 : -0.2)));
        lean += Math.max(-1.5, Math.min(1.5, h.lean - lean));
        c.vx += (sinDeg(Math.round(lean)) * lift * level * g) / 60 - (c.vx * 0.35) / 60;
        c.vy += (g - cosDeg(Math.round(lean)) * lift * level * g) / 60;
        c.x += c.vx / 60;
        c.y += c.vy / 60;
      }
    },
  };
}

describe('the autopilot', () => {
  it('climbs, sinks and leans the right way', () => {
    const c: Craft = { x: 0, y: 0, vx: 0, vy: 0, lift: 1.6, burning: false };
    const to = { stops: true, speed: 250, lean: 25 };
    expect(takeOff(c).burn).toBe(true);
    expect(steer(c, { ...to, x: 600, y: 0 }).lean).toBeGreaterThan(10);
    expect(steer(c, { ...to, x: -600, y: 0 }).lean).toBeLessThan(-10);
    expect(steer({ ...c, vx: 240 }, { ...to, x: 150, y: 0 }).lean).toBeLessThan(0);
    expect(steer(c, { ...to, x: 0, y: -300 }).burn).toBe(true);
    expect(steer(c, { ...to, x: 0, y: 300 }).burn).toBe(false);
    expect(fire({ ...c, vy: 200 }, 0, 14)).toBe(true);
    expect(leanMost(1.15, 40)).toBeLessThan(leanMost(2, 40));
  });

  it('brings weak and strong rigs to a place, holds them there, and sets them down softly', () => {
    for (const [lift, pull] of [[1.18, 1], [1.5, 1], [2.6, 1], [1.18, 1.5], [2, 1.5], [1.5, 0.5], [4, 0.5]] as const) for (const [x, y] of [[900, -150], [-700, 260], [60, -90]] as const) {
      const { c, go } = flying(lift, GRAVITY * pull);
      let there = -1;
      for (let k = 0; k < 200 && there < 0; k++) {
        go(steer(c, { x, y, stops: true, speed: 270, lean: 28, from: { x: 0, y: 0 } }));
        if (Math.abs(c.x - x) < 20 && Math.abs(c.y - y) < 20 && Math.abs(c.vx) < 30) there = k;
      }
      expect(there, `${lift} under ${pull} to ${x},${y}`).toBeGreaterThan(0);
      for (let k = 0; k < 40; k++) {
        go(steer(c, { x, y, stops: true, speed: 270, lean: 28 }));
        expect(Math.abs(c.x - x) + Math.abs(c.y - y)).toBeLessThan(60);
      }
      const floor = y + 120;
      let k = 0;
      while (c.y < floor && k++ < 120) go(setDown(c, x, floor - c.y));
      expect(k).toBeLessThan(120);
      // (Heavier, it touches down a little harder; a landing hurts from about 190 on.)
      expect(c.vy).toBeLessThan(pull > 1 ? 110 : 75);
      expect(Math.abs(c.x - x)).toBeLessThan(25);
    }
  });
});
