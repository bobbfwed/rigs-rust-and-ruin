// Small helpers for data from outside: what is stored on the device, and files that can come from anywhere.

import { BUILD_OPS_MAX } from '../sim/constants';
import { readBuildOp } from '../sim/plan';
import type { BuildOp } from '../sim/types';

export type Obj = Record<string, unknown>;
export const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
/** A whole number from 0 to `most`. */
export const isCount = (x: unknown, most = 1e7): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= most;

export const isFacing = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) < 1e6;

/**
 * The steps of a build, rebuilt from known fields only; whether they are allowed is for `applyBuild` to say. Null if a single one
 * is not understood: the steps rest on each other, and half a build would be another rig.
 */
export function readBuild(x: unknown): BuildOp[] | null {
  if (!Array.isArray(x) || x.length > BUILD_OPS_MAX) return null;
  const out: BuildOp[] = [];
  for (const raw of x as unknown[]) {
    const op = readBuildOp(raw);
    if (!op) return null;
    out.push(op);
  }
  return out;
}
