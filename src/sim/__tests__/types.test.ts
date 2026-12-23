import { describe, expect, it } from 'vitest';
import { jointKey, jointX, jointY } from '../types';

describe('joint keys', () => {
  it('give back the grid point they were made from, over the whole grid', () => {
    for (let gx = -128; gx < 128; gx += 5) {
      for (let gy = -128; gy < 128; gy += 5) {
        const k = jointKey(gx, gy);
        expect([jointX(k), jointY(k)]).toEqual([gx, gy]);
      }
    }
  });
});
