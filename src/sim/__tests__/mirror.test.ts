import { describe, expect, it } from 'vitest';
import { ROCK, shellIndex } from '../constants';
import type { World } from '../physics';
import { addRig, createWorld, explodeAt, fire, hop, setControls, step } from '../physics';
import { bigRig, crawlerRig, starterRig } from '../presets';
import { buildTerrain } from '../terrain';
import type { Terrain } from '../terrain';
import { jointKey, jointX, jointY } from '../types';
import type { Rig } from '../types';

// Neither side of a map may be the better one because of the way the simulation counts: the same thing done to
// the left and to the right, by a rig and by its mirror image, has to come out the same but for a hair's breadth.

const flat = (): Terrain => buildTerrain({
  id: 'flat', name: '', w: 6000, h: 1000, ruin: 'none', starts: [],
  pieces: [{ mat: ROCK, top: [0, 700, 6000, 700], bottom: [0, 1000, 6000, 1000], rough: 0, skin: 0 }],
}, 1, []);

const flip = (key: number): number => jointKey(-jointX(key), jointY(key));

function mirrored(rig: Rig): Rig {
  return {
    ...rig,
    beams: rig.beams.map((b) => ({ ...b, a: Math.min(flip(b.a), flip(b.b)), b: Math.max(flip(b.a), flip(b.b)) })),
    parts: rig.parts.map((p) => ({ ...p, at: flip(p.at), facing: (540 - p.facing) % 360 })),
  };
}

const run = (w: World, ticks: number): void => { for (let i = 0; i < ticks; i++) step(w); };

const ACTS: Record<string, (w: World, r: number, dir: 1 | -1, rig: Rig) => void> = {
  'driving': (w, r, dir) => { setControls(w, r, dir, false); run(w, 240); },
  'driving and braking': (w, r, dir) => { setControls(w, r, dir, false); run(w, 150); setControls(w, r, 0, true); run(w, 150); },
  'hopping': (w, r, dir) => { hop(w, r, dir > 0 ? 55 : 125, 90); run(w, 150); },
  'a mortar shell beside it': (w, r, dir) => { explodeAt(w, w.jx[w.rigCore[r]!]! - dir * 70, 680, shellIndex('mortar'), -1); run(w, 200); },
  'the kick of its own gun': (w, r, dir, rig) => { fire(w, r, rig.parts.find((p) => p.kind !== 'wheel')!.at, dir > 0 ? 30 : 150, 100, 0); run(w, 150); },
};

describe('left and right', () => {
  for (const [what, act] of Object.entries(ACTS)) {
    it(`come out the same: ${what}`, () => {
      for (const make of [starterRig, crawlerRig, bigRig]) {
        const [right, left] = ([1, -1] as const).map((dir) => {
          const rig = dir > 0 ? make(0, 3000, 700 - 41) : mirrored(make(0, 3000, 700 - 41));
          const w = createWorld({ terrain: flat() });
          const r = addRig(w, rig);
          run(w, 60);
          const core = w.rigCore[r]!;
          const from = w.jx[core]!;
          act(w, r, dir, rig);
          return (w.jx[core]! - from) * dir;
        });
        expect(Math.abs(right! - left!)).toBeLessThan(3);
        if (what.startsWith('driving') || what === 'hopping') expect(right!).toBeGreaterThan(40);
      }
    });
  }
});
