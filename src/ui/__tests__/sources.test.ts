// What a piece of the page was made from: only a change of that is worth making it again.

import { describe, expect, it } from 'vitest';
import { Sources } from '../dom';

describe('sources', () => {
  it('are the same only when every one of them is', () => {
    const s = new Sources(), rig = {};
    expect(s.same(rig, 3, 'timber', null)).toBe(false);
    expect(s.same(rig, 3, 'timber', null)).toBe(true);
    expect(s.same(rig, 4, 'timber', null)).toBe(false);
    expect(s.same(rig, 4, 'timber', null)).toBe(true);
    expect(s.same({}, 4, 'timber', null)).toBe(false);
    expect(s.same(rig, 4, 'timber')).toBe(false);
  });
});
