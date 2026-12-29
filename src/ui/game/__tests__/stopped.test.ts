import { describe, expect, it } from 'vitest';
import { shellIndex } from '../../../sim/index';
import { EV, EV_STRIDE, addDome, addRig, createWorld, explodeAt, jointOf, launch, step } from '../../../sim/physics';
import type { World } from '../../../sim/physics';
import { RigDraft } from '../../../sim/presets';
import { jointKey } from '../../../sim/types';
import { stops } from '../stopped';

const world = (): World => {
  const w = createWorld({ seed: 1, wind: 0 }), d = new RigDraft(0, 500, 500);
  d.beam(2, -2, 0, -5, 'steel'); d.beam(-2, -2, 0, -5, 'steel'); d.part(0, -5, 'dome', 90);
  addRig(w, d.rig);
  w.dOn[addDome(w, 0, jointOf(w, 0, jointKey(0, -5)))] = 1;
  return w;
};
/** How often in these ticks the own shield says that it has stopped a shell, and that it was struck at all. */
const count = (w: World, ticks: number): [number, number] => { let a = 0, b = 0; for (let i = 0; i < ticks; i++) { step(w); for (let n = 0; n < w.nev; n++) { if (stops(w, n, 0)) a++; if (w.events[n * EV_STRIDE] === EV.SHIELD) b++; } } return [a, b]; };

describe('what a shield has stopped', () => {
  it('a shell that flies into it counts, and for its own rig only', () => {
    const w = world();
    launch(w, shellIndex('cannon'), 500, 250, 0, 400, -1, 0);
    expect(count(w, 60)).toEqual([1, 1]);
    const v = world();
    launch(v, shellIndex('cannon'), 500, 250, 0, 400, -1, 0);
    let other = 0;
    for (let i = 0; i < 60; i++) { step(v); for (let n = 0; n < v.nev; n++) if (stops(v, n, 1) || stops(v, n, -1)) other++; }
    expect(other).toBe(0);
  });
  it('a blast that it holds off does not', () => {
    const w = world();
    explodeAt(w, 500, 330, shellIndex('mortar'), -1);
    const [stopped, struck] = count(w, 3);
    expect(stopped).toBe(0);
    expect(struck).toBeLessThanOrEqual(1);
  });
});
