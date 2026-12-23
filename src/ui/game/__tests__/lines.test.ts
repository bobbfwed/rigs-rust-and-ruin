import { describe, expect, it } from 'vitest';
import { HINTS, LINES, line } from '../../lines';
import type { LineKind } from '../../lines';

describe('the dry lines', () => {
  it('has at least five of each kind, all different, short, and with every name filled in', () => {
    for (const [kind, list] of Object.entries(LINES)) {
      expect(new Set(list).size, kind).toBe(list.length);
      expect(list.length, kind).toBeGreaterThanOrEqual(5);
      for (let i = 0; i < list.length; i++) {
        const text = line(kind as LineKind, i, { a: 'Ann', b: 'Bea', n: 75 });
        expect(text).not.toMatch(/[{}]|undefined/);
        expect(text.length, text).toBeLessThanOrEqual(70);
      }
    }
    for (const h of Object.values(HINTS)) expect(h.text.length, h.title).toBeLessThanOrEqual(150);
  });
  it('gives everybody the same line for the same pick, whatever number that is', () => {
    expect(line('won', 7, { a: 'Ann' })).toBe(line('won', 2, { a: 'Ann' }));
    expect(line('won', -1, { a: 'Ann' })).toBe(line('won', 4, { a: 'Ann' }));
    expect(line('won', 2.7, { a: 'Ann' })).toBe(line('won', 2, { a: 'Ann' }));
  });
});
