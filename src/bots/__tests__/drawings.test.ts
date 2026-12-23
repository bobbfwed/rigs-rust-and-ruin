import { describe, expect, it } from 'vitest';
import { Draft, GRID, jointX, jointY, restLoads } from '../../sim/index';
import type { PartId, Rig } from '../../sim/index';
import { cradleKeys } from '../../sim/index';
import { startingRig } from '../../sim/build';
import { hash3, makeRng } from '../../sim/fixed';
import { CHARACTERS, drawing } from '../drawings';
import type { Drawing } from '../drawings';

const STAND_IN: Readonly<Record<string, PartId>> = { light: 'cannon', arc: 'mortar', heavy: 'howitzer', emp: 'emp' };

/** The rig after so many bays, money no object. Fails on a beam that may not be built. */
function built(d: Drawing, bays: number): Rig {
  const rig = startingRig(0, 40);
  rig.credits = 1e6;
  const draft = new Draft(rig, 10);
  for (const bay of d.bays.slice(0, bays)) {
    for (const l of bay.beams) {
      const no = draft.try({ t: 'beam', a: l.a, b: l.b, mat: l.mat });
      expect(no === null || no.code === 'SAME' || no.code === 'ALONG' ? '' : `${d.character}: ${no.code} ${jointX(l.a)},${jointY(l.a)} to ${jointX(l.b)},${jointY(l.b)}`).toBe('');
    }
    for (const f of bay.fittings) draft.try({ t: 'part', at: f.at, kind: 'kind' in f ? f.kind : STAND_IN[f.slot]!, facing: 40 });
  }
  return draft.rig;
}

describe('the drawings of the bots', () => {
  it('stand by themselves at every size, and hold every joint from two sides', () => {
    const firm = new Set(cradleKeys());
    for (const character of CHARACTERS) {
      const d = drawing(character, makeRng(hash3(5, 1, 2)));
      for (let bays = 1; bays <= d.bays.length; bays += 2) {
        const rig = built(d, bays);
        const ends = new Map<number, [number, number][]>();
        for (const b of rig.beams) for (const [p, q] of [[b.a, b.b], [b.b, b.a]] as const) {
          const list = ends.get(p) ?? [];
          list.push([(jointX(q) - jointX(p)) * GRID, (jointY(q) - jointY(p)) * GRID]);
          ends.set(p, list);
        }
        for (const [key, list] of ends) {
          const held = firm.has(key) || list.some(([x, y]) => list.some(([u, v]) => x * v !== y * u));
          expect(held ? '' : `${character}, ${bays} bays: the joint at ${jointX(key)},${jointY(key)} swings`).toBe('');
        }
        const rest = restLoads(rig);
        expect(rest.moved, `${character}, ${bays} bays`).toBeLessThan(14);
      }
    }
  });

  it('grow large, and look different from each other', () => {
    const shapes = CHARACTERS.map((character) => {
      const rig = built(drawing(character, makeRng(3)), 99);
      expect(rig.beams.length, character).toBeGreaterThanOrEqual(100);
      expect(rig.beams.length, character).toBeLessThanOrEqual(200);
      const ys = rig.beams.map((b) => -Math.min(jointY(b.a), jointY(b.b)));
      const xs = rig.beams.map((b) => Math.max(Math.abs(jointX(b.a)), Math.abs(jointX(b.b))));
      return `${Math.max(...ys)} high, ${Math.max(...xs)} to each side`;
    });
    expect(new Set(shapes).size).toBe(CHARACTERS.length);
  });
});
