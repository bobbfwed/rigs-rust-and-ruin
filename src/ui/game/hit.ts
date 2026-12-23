// What lies under a finger or the mouse. Works in CSS pixels; `cam` turns world points into them.

import { cradleKeys } from '../../sim/physics';
import { GRID, jointKey, jointX, jointY } from '../../sim/types';
import type { Beam, JointKey, PartId, Rig } from '../../sim/types';

export interface Projector { toScreenX(x: number): number; toScreenY(y: number): number; readonly k: number }

export type Hit =
  | { t: 'joint'; k: JointKey }
  /** The body or the barrel of a part, away from its joint. */
  | { t: 'part'; k: JointKey }
  /** `near`: the joint beside the finger, where a drag starts from. */
  | { t: 'beam'; a: JointKey; b: JointKey; near: JointKey | null }
  | { t: 'core' }
  | { t: 'rig' }
  | { t: 'empty' };

/** Every joint of a rig, the cradle's first. The Core's own point is not one: nothing can start there. */
export function jointsOf(rig: Rig): JointKey[] {
  const set = new Set<JointKey>(cradleKeys());
  for (const b of rig.beams) { set.add(b.a); set.add(b.b); }
  set.delete(jointKey(0, 0));
  return [...set];
}

export const worldX = (rig: Rig, k: JointKey): number => rig.x + jointX(k) * GRID;
export const worldY = (rig: Rig, k: JointKey): number => rig.y + jointY(k) * GRID;

function nearest(rig: Rig, cam: Projector, keys: readonly JointKey[], x: number, y: number, r: number): JointKey | null {
  let best: JointKey | null = null;
  let d = r;
  for (const k of keys) {
    const q = Math.hypot(cam.toScreenX(worldX(rig, k)) - x, cam.toScreenY(worldY(rig, k)) - y);
    if (q < d) { d = q; best = k; }
  }
  return best;
}

/** The nearest beam within `r`; `ends`: share of its length at each end that does not count. */
export function beamAt(rig: Rig, cam: Projector, x: number, y: number, r: number, ends: number): Beam | null {
  let best: Beam | null = null;
  let d = r;
  for (const b of rig.beams) {
    const ax = cam.toScreenX(worldX(rig, b.a)), ay = cam.toScreenY(worldY(rig, b.a));
    const dx = cam.toScreenX(worldX(rig, b.b)) - ax, dy = cam.toScreenY(worldY(rig, b.b)) - ay;
    const u = Math.max(ends, Math.min(1 - ends, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    const q = Math.hypot(ax + dx * u - x, ay + dy * u - y);
    if (q < d) { d = q; best = b; }
  }
  return best;
}

/** How far each weapon's barrel reaches from its joint, and how large the body of a part is, in units. */
const BARREL: Partial<Record<PartId, number>> = { cannon: 28, scatter: 20, mortar: 19, drill: 26, railgun: 40, cluster: 18, howitzer: 44, emp: 20, flak: 22, repair: 16, thruster: 14 };
const BODY = 7, WHEEL = 9;

/** The part whose body or barrel is under a point, if it is nearer than `r` pixels to it. */
export function partAt(rig: Rig, cam: Projector, x: number, y: number, r: number): JointKey | null {
  let best: JointKey | null = null;
  let d = r;
  for (const p of rig.parts) {
    const px = cam.toScreenX(worldX(rig, p.at)), py = cam.toScreenY(worldY(rig, p.at));
    const a = (-p.facing * Math.PI) / 180, l = (BARREL[p.kind] ?? 0) * cam.k;
    const u = Math.max(0, Math.min(l, (x - px) * Math.cos(a) + (y - py) * Math.sin(a)));
    // From the outline of the part, not from its middle line.
    const thick = (p.kind === 'wheel' ? WHEEL : u > BODY * cam.k ? 4 : BODY) * cam.k;
    const q = Math.max(0, Math.hypot(px + Math.cos(a) * u - x, py + Math.sin(a) * u - y) - thick);
    if (q < d) { d = q; best = p.at; }
  }
  return best;
}

/**
 * `build`: close enough to build, so joints and beams count one by one. Seen from afar only the parts
 * and the rig as a whole do.
 */
export function hitTest(rig: Rig, cam: Projector, x: number, y: number, touch: boolean, build: boolean): Hit {
  const partR = Math.max(touch ? 26 : 15, 10 * cam.k);
  // A part is drawn over the beams behind it, so it comes first; but a joint right under the finger stays a joint.
  const body = partAt(rig, cam, x, y, touch ? 9 : 4);
  if (body !== null) {
    const own = Math.hypot(cam.toScreenX(worldX(rig, body)) - x, cam.toScreenY(worldY(rig, body)) - y);
    const other = build ? nearest(rig, cam, jointsOf(rig).filter(k => k !== body), x, y, touch ? 14 : 9) : null;
    if (other === null && own > (build ? (touch ? 20 : 12) : partR)) return { t: 'part', k: body };
  }
  const j = nearest(rig, cam, build ? jointsOf(rig) : rig.parts.map(p => p.at), x, y, build ? (touch ? 26 : 15) : partR);
  if (j !== null) {
    // On a small rig the joints' areas cover short beams completely, so a tap on the middle of a beam
    // counts for the beam. A drag from there still starts at the joint next to it.
    const off = Math.hypot(cam.toScreenX(worldX(rig, j)) - x, cam.toScreenY(worldY(rig, j)) - y);
    const mid = build && off > (touch ? 13 : 8) ? beamAt(rig, cam, x, y, touch ? 9 : 5, 0.3) : null;
    return mid ? { t: 'beam', a: mid.a, b: mid.b, near: j } : { t: 'joint', k: j };
  }
  const coreR = Math.max(touch ? 24 : 14, 13 * cam.k);
  if (Math.hypot(cam.toScreenX(rig.x) - x, cam.toScreenY(rig.y) - y) < coreR) return { t: 'core' };
  const b = beamAt(rig, cam, x, y, touch ? 18 : 8, 0);
  if (!b) return { t: 'empty' };
  return build ? { t: 'beam', a: b.a, b: b.b, near: null } : { t: 'rig' };
}

export interface GridPoint { k: JointKey; joint: boolean }

/** The grid points within a radius (units) of a joint, without the Core's own. `free`: is there room? */
export function pointsAround(rig: Rig, from: JointKey, radius: number, free: (x: number, y: number) => boolean): GridPoint[] {
  const own = new Set(jointsOf(rig));
  const out: GridPoint[] = [];
  const n = Math.floor(radius / GRID);
  const fx = jointX(from), fy = jointY(from);
  for (let gy = Math.max(-127, fy - n); gy <= Math.min(127, fy + n); gy++) {
    for (let gx = Math.max(-127, fx - n); gx <= Math.min(127, fx + n); gx++) {
      const d = Math.hypot(gx - fx, gy - fy) * GRID;
      if (d > radius + 0.01 || d === 0 || (gx === 0 && gy === 0)) continue;
      const k = jointKey(gx, gy);
      const joint = own.has(k);
      if (joint || free(rig.x + gx * GRID, rig.y + gy * GRID)) out.push({ k, joint });
    }
  }
  return out;
}

/** The point of a list nearest to a screen point; joints already there pull a little harder. */
export function pickPoint(rig: Rig, cam: Projector, points: readonly GridPoint[], x: number, y: number, most: number): JointKey | null {
  let best: JointKey | null = null;
  let d = most;
  for (const p of points) {
    const q = Math.hypot(cam.toScreenX(worldX(rig, p.k)) - x, cam.toScreenY(worldY(rig, p.k)) - y) - (p.joint ? 0.6 * GRID * cam.k : 0);
    if (q < d) { d = q; best = p.k; }
  }
  return best;
}
