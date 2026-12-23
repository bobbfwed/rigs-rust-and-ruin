import { describe, expect, it } from 'vitest';
import { SIZES, aimOf, handleOf } from '../aimArt';

describe('aiming', () => {
  it('reads back the angle and power the handle was drawn for', () => {
    for (const s of [SIZES.mouse, SIZES.touch]) {
      for (const angle of [0, 37, 90, 180, 271, 359]) {
        for (const power of [1, 40, 100]) {
          const h = handleOf({ x: 0, y: 0, angle, power, fixed: false }, s);
          expect(aimOf(h.x, h.y, s)).toEqual({ angle, power });
        }
      }
    }
  });
});
