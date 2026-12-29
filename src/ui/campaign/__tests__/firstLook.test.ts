// The first look at a mission: the whole map stands still, then the picture goes to the rig. Any touch ends it.
import { describe, expect, it, vi } from 'vitest';
import { missionById } from '../../../sim/index';
import type { MissionDef } from '../../../sim/index';
import { Camera } from '../../../render/index';
import { heightsOf } from '../goals';
import type { Editor } from '../../game/editor';
import { MissionSide } from '../missionSide';
import type { SideHost } from '../missionSide';

vi.mock('../campaign.css', () => ({}));

const def = missionById('s1m02')!;

/** Opens a mission as the screen does. `run` lets time pass, a picture every `ms`. */
function open(o: { tries?: number; shake?: number; def?: MissionDef } = {}): { cam: Camera; side: MissionSide; run: (secs: number, ready: boolean, ms?: number) => void } {
  const cam = new Camera(), d = o.def ?? def;
  cam.shakeScale = o.shake ?? 1;
  cam.setView(1258, 1117);
  cam.setBounds(0, -400, d.map.w, d.map.h, 9);
  const target = (): void => cam.lookAt(d.start.x, d.start.y, 2.8), ed = { owned: false, showRig: target } as unknown as Editor;
  const side = new MissionSide({ ctrl: { book: { mission: () => ({ tries: o.tries ?? 0, cogs: 0 }) } }, camera: () => cam, changed: () => undefined } as unknown as SideHost);
  let now = 5000;
  side.greet(d, now); target(); cam.snap();
  return { cam, side, run: (secs, ready, ms = 1000 / 60): void => { for (let t = 0; t < secs * 1000; t += ms) { now += ms; side.look(d, ed, now); cam.update(ms / 1000); cam.ready = ready; } } };
}

describe('the first look at a mission', () => {
  it('shows the whole map long enough, and then the rig, all in four to five seconds', () => {
    const { cam, side, run } = open(), wide = cam.k;
    expect([cam.toScreenX(0) >= -0.01, cam.toScreenX(def.map.w) <= 1258.01]).toEqual([true, true]);
    run(2.4, true);
    expect([side.looking, cam.k]).toEqual([true, wide]);
    run(1, true);
    expect(cam.k).toBeGreaterThan(wide);
    run(1.6, true);
    expect(side.looking).toBe(false);
    expect([cam.x, cam.y, cam.k]).toEqual([cam.tx, cam.ty, cam.tk]);
  });

  it('waits a little for the ground, but not for ever', () => {
    const { cam, side, run } = open(), wide = cam.k;
    run(3.5, false);
    expect(cam.k).toBe(wide);
    run(3, false);
    expect(side.looking).toBe(false);
  });

  it('a picture that comes late takes nothing away from it', () => {
    const { cam, run } = open(), wide = cam.k;
    run(1.5, true, 500);
    run(2, true);
    expect(cam.k).toBe(wide);
  });

  it('ends at a touch, and the picture goes to the rig', () => {
    const { cam, side, run } = open();
    run(1, true);
    side.endLook(null);
    expect([side.looking, cam.held]).toEqual([false, false]);
    run(2, true);
    expect(cam.k).toBeCloseTo(2.8, 2);
  });

  it('is only for the first time, and not for somebody who wants little motion', () => {
    for (const { cam, side } of [open({ tries: 1 }), open({ shake: 0 })]) expect([side.looking, cam.k]).toEqual([false, 2.8]);
  });

  it('has everything that lies about between top and bottom', () => {
    const y = heightsOf(def);
    for (const v of [def.start.y, ...def.things.map(t => t.y)]) expect(v > y.y0 && v < y.y1).toBe(true);
  });
});
