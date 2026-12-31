// What a rig can do on its way, worked out from how it is built.

import { CRADLE_SPEED, ENGINE_SPEED, GRAVITY, GRID, MATERIALS, PARTS, isWheel, jointX, jointY, materialIndex, partIndex } from '../sim/index';
import type { Rig } from '../sim/index';
import { DIRT } from '../sim/constants';
import { cosDeg, sinDeg } from '../sim/fixed';
import { addRig, createWorld, holdLevel, setControls, step } from '../sim/physics';
import type { Shape } from '../sim/place';
import { buildTerrain, surfaceBelow } from '../sim/terrain';
import { RUN_UP, hopTo } from './pilot';
import { outlineOf } from './ways';
import type { Legs } from './ways';

/** What a rig weighs, Core and cradle included. */
export function massOf(rig: Rig): number {
  let m = 70 + (rig.ballast ?? 0);
  for (const b of rig.beams) {
    const dx = (jointX(b.a) - jointX(b.b)) * GRID;
    const dy = (jointY(b.a) - jointY(b.b)) * GRID;
    m += Math.sqrt(dx * dx + dy * dy) * MATERIALS[materialIndex(b.mat)]!.mass + 0.5;
  }
  for (const p of rig.parts) m += PARTS[partIndex(p.kind)]!.mass;
  return m;
}

/** `g`: what pulls it down (`gravityOf`). `whole`: with its outline, for a way that nobody tries out before it is driven. `run`: the speed it counts on for a leap. */
export function legsOf(rig: Rig, shape: Shape, g: number, whole = false, run = RUN_UP): Legs {
  const mass = massOf(rig);
  const jets = { mass, facing: rig.parts.filter((p) => p.kind === 'thruster').map(() => 90), g };
  const known = new Map<number, boolean>();
  const hop = (dx: number, up: number): boolean => {
    const key = dx * 64 + Math.floor(up / 8);
    let can = known.get(key);
    if (can === undefined) {
      can = hopTo(dx, -(Math.floor(up / 8) + 1) * 8, 1, run, jets, 100) !== null;
      known.set(key, can);
    }
    return can;
  };
  return { tall: shape.bottom - shape.top, half: Math.max(shape.right, -shape.left), hop, drop: ((mass > 900 ? 170 : 260) * GRAVITY) / g, ...(g < GRAVITY ? { leap: { cols: Math.min(20, Math.round((12 * GRAVITY) / g)), up: Math.min(160, (90 * GRAVITY) / g) } } : {}), ...(whole ? { outline: outlineOf(shape) } : {}) };
}

/** How fast it drives on the flat, units per second: as fast as the slowest of its wheels. */
export function speedOf(rig: Rig): number {
  let v = Infinity;
  for (const p of rig.parts) v = Math.min(v, PARTS[partIndex(p.kind)]!.rolls?.speed ?? Infinity);
  return v === Infinity ? CRADLE_SPEED : v * (1 + ENGINE_SPEED * (rig.engine ?? 0));
}

/** Slopes that are tried, in degrees, and the way up that is taken for granted when none works: over bumps every rig gets somehow. */
const SLOPES = [37, 31, 25, 19];
const LEAST = 14;
/** The slope: so long a run-up, so far up, and by when it has to be there. */
const RUN = 150;
const FAR = 260;
const TEST_TICKS = 260;

const measured: { key: string; up: readonly [number, number] }[] = [];

/**
 * The steepest ground that a rig drives up to the left and to the right, as height per width: tried out on slopes. What its wheels
 * pull is only half of it; the other half is which of them carry the weight when it leans back.
 */
export function* climbSteps(rig: Rig, shape: Shape, g = GRAVITY): Generator<void, readonly [number, number]> {
  const key = JSON.stringify([rig.beams.map((b) => [b.a, b.b, b.mat, b.wear]), rig.parts.map((p) => [p.at, p.kind, p.wear]), rig.gear, rig.engine, rig.tread, g]);
  const old = measured.find((m) => m.key === key);
  if (old) return old.up;
  const out: [number, number] = [LEAST, LEAST];
  const speed = speedOf(rig);
  for (const side of [0, 1] as const) {
    const dir = side === 0 ? -1 : 1;
    for (const deg of SLOPES) {
      // (Symmetrical rigs, which most are, are tried only once.)
      if (side === 1 && mirrored(rig, shape)) { out[1] = out[0]; break; }
      const wide = 2 * (RUN + 300) + 2 * FAR;
      const rise = (sinDeg(deg) / cosDeg(deg)) * (wide / 2 - RUN);
      const mid = wide / 2;
      const base = Math.round(rise + 260 + shape.bottom - shape.top);
      const t = buildTerrain({ id: 'slope', name: '', w: wide, h: base + 80, ruin: 'none', starts: [], pieces: [{ mat: DIRT, top: [0, base - rise, mid - RUN, base, mid + RUN, base, wide, base - rise], bottom: [0, base + 80, wide, base + 80], rough: 0, skin: 0 }] }, 1, []);
      const w = createWorld({ terrain: t, seed: 1, gravity: g });
      const x0 = mid - dir * Math.max(0, RUN - Math.max(shape.right, -shape.left) - 10);
      const r = addRig(w, { ...rig, x: x0, y: surfaceBelow(t, x0, base - 100) - shape.bottom - 1 });
      const core = w.rigCore[r]!;
      const goal = RUN + FAR * cosDeg(deg);
      let there = false;
      for (let n = 0; n < TEST_TICKS * (140 / Math.max(60, speed)) && !there; n++) {
        setControls(w, r, dir, false);
        holdLevel(w, r, rig.gear !== 'legs');
        step(w);
        there = (w.jx[core]! - mid) * dir > goal;
        if (n % 12 === 11) yield;
      }
      if (there) { out[side] = deg; break; }
    }
  }
  const up = [sinDeg(out[0]) / cosDeg(out[0]), sinDeg(out[1]) / cosDeg(out[1])] as const;
  measured.push({ key, up });
  if (measured.length > 6) measured.shift();
  return up;
}

/** Whether what rolls sits the same on both sides, and the weight in the middle. */
function mirrored(rig: Rig, shape: Shape): boolean {
  return Math.abs(shape.centre) < 4 && rig.parts.every((p) => !isWheel(p.kind) || rig.parts.some((q) => q.kind === p.kind && jointX(q.at) === -jointX(p.at) && jointY(q.at) === jointY(p.at)));
}
