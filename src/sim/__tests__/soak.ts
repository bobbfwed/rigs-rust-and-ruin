// The soak run shared by the four files soak-a to soak-d (so they run side by side):
// random rigs thrown onto random ground, driven about, blasted and shot at, with every number
// checked after every tick.
import { expect } from 'vitest';
import { SHELLS, shellIndex } from '../constants';
import { cosDeg, makeRng, rngFloat, rngRange, sinDeg } from '../fixed';
import { MAPS } from '../maps';
import { PARTS } from '../constants';
import { addRig, autoBalance, createWorld, eject, explodeAt, fire, hop, launch, setControls, step } from '../physics';
import { randomRig } from '../presets';
import { buildTerrain, solidAt, surfaceBelow } from '../terrain';
import type { Rig } from '../types';
import { allFinite } from './helpers';

const KINDS = ['cannon', 'pellet', 'mortar', 'drill', 'cluster', 'emp', 'rail', 'howitzer'];

/** Runs `worlds` worlds of eight random rigs each. Returns how many rigs, beams, snaps and holes there were. */
export function soak(seed: number, worlds: number): { rigs: number; beams: number; broken: number; holes: number; lost: number } {
  const rng = makeRng(seed);
  // The same grounds are used again and again, so they fill up with craters as the run goes on.
  const grounds = MAPS.map((m) => buildTerrain(m, seed, []));
  const total = { rigs: 0, beams: 0, broken: 0, holes: 0, lost: 0 };
  for (let n = 0; n < worlds; n++) {
    const map = MAPS[n % MAPS.length]!;
    const t = grounds[n % MAPS.length]!;
    const w = createWorld({ terrain: t, wind: rngRange(rng, -80, 80) });
    const rigs: Rig[] = [];
    // Eight rigs in a cluster, so that they also fall on each other.
    const centre = rngRange(rng, 400, map.w - 400);
    for (let seat = 0; seat < 8; seat++) {
      const x = centre + rngRange(rng, -330, 330);
      let y = rngRange(rng, 0, map.h - 300);
      while (solidAt(t, x, y) && y > 0) y -= 30;
      const ground = surfaceBelow(t, x, y);
      const rig = randomRig(seat, x, (ground < 0 ? y : ground) - rngRange(rng, 60, 320), rngRange(rng, 1, 1 << 30), rngRange(rng, 8, 70));
      // Some come with little left of their Core, or none would be lost in so short a time.
      if (seat % 3 === 0) rig.core = 0.15;
      rigs.push(rig);
      w.rigAuto[addRig(w, rig)] = 1;
      total.beams += rig.beams.length;
    }
    total.rigs += 8;
    for (let tick = 0; tick < 150; tick++) {
      if (tick % 15 === 0) {
        for (let r = 0; r < 8; r++) setControls(w, r, rngRange(rng, -1, 1), rngFloat(rng) < 0.2);
      }
      if (tick % 9 === 4) {
        const r = rngRange(rng, 0, 7);
        const core = w.rigCore[r]!;
        const what = rngRange(rng, 0, 5);
        if (what === 0) {
          explodeAt(w, w.jx[core]! + rngRange(rng, -90, 90), w.jy[core]! + rngRange(rng, -90, 90), shellIndex(KINDS[rngRange(rng, 0, 7)]!), rngRange(rng, -1, 7));
        } else if (what === 1) {
          hop(w, r, rngRange(rng, 0, 359), rngRange(rng, 1, 100));
        } else if (what === 2 && rngFloat(rng) < 0.15) {
          eject(w, r, rngRange(rng, 0, 359));
        } else if (what === 3) {
          for (const part of rigs[r]!.parts) {
            if (PARTS.find((p) => p.id === part.kind)?.shell) fire(w, r, part.at, rngRange(rng, 0, 359), rngRange(rng, 1, 100), rngRange(rng, 0, 60));
          }
        } else {
          // A shell of any kind from somewhere around, aimed roughly at the rig.
          const kind = shellIndex(KINDS[rngRange(rng, 0, 7)]!);
          const angle = rngRange(rng, 0, 359);
          const far = rngRange(rng, 60, 500);
          const speed = SHELLS[kind]!.speed * (rngRange(rng, 20, 100) / 100);
          launch(w, kind, w.jx[core]! - cosDeg(angle) * far, w.jy[core]! + sinDeg(angle) * far, cosDeg(angle) * speed, -sinDeg(angle) * speed, rngRange(rng, -1, 7), rngRange(rng, 0, 40));
        }
      }
      for (let r = 0; r < 8; r++) autoBalance(w, r, true, r % 2 === 0);
      step(w);
      if (!allFinite(w)) throw new Error(`a number went wrong in world ${n} of seed ${seed} at tick ${tick}`);
    }
    for (let b = 0; b < w.nb; b++) {
      if (w.bBroken[b] !== 0) total.broken++;
      expect(w.bWear[b]!).toBeGreaterThanOrEqual(0);
      expect(w.bWear[b]!).toBeLessThanOrEqual(1);
    }
    for (let r = 0; r < 8; r++) {
      expect(w.rigHp[r]!).toBeGreaterThanOrEqual(0);
      expect(w.rigHp[r]!).toBeLessThanOrEqual(1);
      if (w.rigAlive[r] === 0) total.lost++;
    }
    total.holes += w.newCarves.length;
  }
  return total;
}
