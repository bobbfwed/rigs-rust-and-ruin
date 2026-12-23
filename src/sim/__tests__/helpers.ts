// Shared bits for the physics tests.
import { GRAVITY } from '../constants';
import { EV_STRIDE, F_DEAD, addRig, createWorld, step } from '../physics';
import type { World } from '../physics';
import type { Rig } from '../types';

/** A world with only a flat floor, and the rig standing on it. */
export function onFloor(rig: Rig): World {
  const w = createWorld({ floorY: 1e9 });
  addRig(w, rig);
  let low = -Infinity;
  for (let j = 0; j < w.nj; j++) low = Math.max(low, w.jy[j]! + w.jr[j]!);
  w.floorY = low;
  w.killY = low + 2000;
  return w;
}

export function run(w: World, ticks: number, each?: (tick: number) => void): void {
  for (let i = 0; i < ticks; i++) {
    step(w);
    if (each) each(i);
  }
}

export function countEvents(w: World, kind: number): number {
  let n = 0;
  for (let i = 0; i < w.nev; i++) if (w.events[i * EV_STRIDE] === kind) n++;
  return n;
}

/** True if every live joint has finite position and speed. */
export function allFinite(w: World): boolean {
  for (let j = 0; j < w.nj; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0) continue;
    if (!Number.isFinite(w.jx[j]! + w.jy[j]! + w.jvx[j]! + w.jvy[j]!)) return false;
  }
  for (let b = 0; b < w.nb; b++) if (!Number.isFinite(w.bLoad[b]! + w.bWear[b]!)) return false;
  for (let r = 0; r < w.nr; r++) if (!Number.isFinite(w.rigHp[r]!)) return false;
  for (let i = 0; i < w.ns; i++) if (w.shLive[i] !== 0 && !Number.isFinite(w.shX[i]! + w.shY[i]! + w.shVX[i]! + w.shVY[i]!)) return false;
  return true;
}

/** Energy of motion, of height (against `floorY`) and of stretched beams, together. */
export function energy(w: World, floorY: number): number {
  let e = 0;
  for (let j = 0; j < w.nj; j++) {
    if ((w.jFlags[j]! & F_DEAD) !== 0 || w.jw[j] === 0) continue;
    const m = w.jm[j]!;
    e += 0.5 * m * (w.jvx[j]! * w.jvx[j]! + w.jvy[j]! * w.jvy[j]!) + m * GRAVITY * (floorY - w.jy[j]!);
  }
  const h = 1 / 60 / 16;
  for (let b = 0; b < w.nb; b++) {
    if (w.bBroken[b] !== 0) continue;
    const dx = w.jx[w.bA[b]!]! - w.jx[w.bB[b]!]!;
    const dy = w.jy[w.bA[b]!]! - w.jy[w.bB[b]!]!;
    const stretch = Math.min(Math.abs(Math.sqrt(dx * dx + dy * dy) - w.bLen[b]!), w.bGive[b]!);
    e += (0.5 * stretch * stretch) / (w.bAlpha[b]! * h * h);
  }
  return e;
}
