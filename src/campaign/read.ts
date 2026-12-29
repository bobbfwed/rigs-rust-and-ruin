// Small helpers for data from outside: what is stored on the device, and files that can come from anywhere.

import { isGear, isJointKey, isMaterial, isPart } from '../sim/build';
import { BUILD_OPS_MAX } from '../sim/constants';
import { wholeAngle } from '../sim/plan';
import type { BuildOp } from '../sim/types';

export type Obj = Record<string, unknown>;
export const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
/** A whole number from 0 to `most`. */
export const isCount = (x: unknown, most = 1e7): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= most;

function readOp(x: unknown): BuildOp | null {
  if (!isObj(x)) return null;
  const { a, b, at } = x;
  switch (x.t) {
    case 'beam': return isJointKey(a) && isJointKey(b) && isMaterial(x.mat) ? { t: 'beam', a, b, mat: x.mat } : null;
    case 'cut': return isJointKey(a) && isJointKey(b) ? { t: 'cut', a, b } : null;
    case 'split': return isJointKey(a) && isJointKey(b) && isJointKey(at) ? { t: 'split', a, b, at } : null;
    case 'part': return isJointKey(at) && isPart(x.kind) && isFacing(x.facing) ? { t: 'part', at, kind: x.kind, facing: wholeAngle(x.facing) } : null;
    case 'unpart': return isJointKey(at) ? { t: 'unpart', at } : null;
    case 'mend':
      if (!isJointKey(a)) return null;
      if (b === undefined) return { t: 'mend', a };
      return isJointKey(b) ? { t: 'mend', a, b } : null;
    case 'mendCore': return { t: 'mendCore' };
    case 'tune': return x.what === 'engine' || x.what === 'tread' ? { t: 'tune', what: x.what } : null;
    case 'gear': return isGear(x.to) ? { t: 'gear', to: x.to } : null;
    default: return null;
  }
}
export const isFacing = (x: unknown): x is number => typeof x === 'number' && Math.abs(x) < 1e6;

/**
 * The steps of a build, rebuilt from known fields only; whether they are allowed is for `applyBuild` to say. Null if a single one
 * is not understood: the steps rest on each other, and half a build would be another rig.
 */
export function readBuild(x: unknown): BuildOp[] | null {
  if (!Array.isArray(x) || x.length > BUILD_OPS_MAX) return null;
  const out: BuildOp[] = [];
  for (const raw of x as unknown[]) {
    const op = readOp(raw);
    if (!op) return null;
    out.push(op);
  }
  return out;
}
