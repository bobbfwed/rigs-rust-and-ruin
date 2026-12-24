// What a hand means while it builds: the joint, the point on a beam, or the free point it is nearest to, and the
// steps of the plan that make a beam or a part there. What is allowed and what it costs stays with the rules.

import { MATERIALS, beamLength, cradleKeys, isWheel, liesOn, materialIndex, pullLeft, splitOps, splitPoints, squeezeLeft, wholeAngle } from '../../sim/index';
import { GRID, jointKey, jointX, jointY } from '../../sim/types';
import type { Beam, BuildOp, JointKey, MaterialId, PartId, Rig } from '../../sim/types';
import { beamAt, jointsOf, worldX, worldY } from './hit';
import type { Projector } from './hit';

/** A place to build at. `beam`: on a beam that has no joint there yet, so that one is made. */
export interface Spot { k: JointKey; t: 'joint' | 'beam' | 'free' }

/** Everything of a rig that a beam or a part can be joined to. Made once for a rig. */
export interface Places { joints: JointKey[]; points: JointKey[] }
export function placesOf(rig: Rig): Places {
  const joints = jointsOf(rig), own = new Set(joints), points = new Set<JointKey>();
  for (const b of rig.beams) for (const k of splitPoints(b.a, b.b, b.line)) if (!own.has(k)) points.add(k);
  return { joints, points: [...points] };
}

const CORE = jointKey(0, 0);
/** A joint pulls from further away than a point on a beam, and that from further than a free one: pixels on the screen. */
const PULL = { joint: { mouse: 10, touch: 16 }, beam: { mouse: 5, touch: 8 } };

/**
 * What a hand at a point of the screen is meant for. `free`: also points where there is nothing yet. Null: nothing
 * within `most` pixels (a joint counts as nearer by its pull).
 */
export function pickSpot(rig: Rig, cam: Projector, places: Places, x: number, y: number, touch: boolean, free: boolean, most = Infinity): Spot | null {
  const far = (k: JointKey): number => Math.hypot(cam.toScreenX(worldX(rig, k)) - x, cam.toScreenY(worldY(rig, k)) - y);
  const by = touch ? 'touch' : 'mouse';
  let best: Spot | null = null, d = most;
  const look = (list: readonly JointKey[], t: Spot['t'], pull: number): void => { for (const k of list) { const q = far(k) - pull; if (q < d) { d = q; best = { k, t }; } } };
  look(places.joints, 'joint', Math.max(0.6 * GRID * cam.k, PULL.joint[by]));
  look(places.points, 'beam', Math.max(0.3 * GRID * cam.k, PULL.beam[by]));
  if (free) {
    // The nearest point of the grid, from how two neighbours lie on the screen.
    const x0 = cam.toScreenX(rig.x), y0 = cam.toScreenY(rig.y), s = GRID * cam.k;
    const gx = Math.max(-127, Math.min(127, Math.round((x - x0) / s))), gy = Math.max(-127, Math.min(127, Math.round((y - y0) / s)));
    const k = jointKey(gx, gy);
    if (k !== CORE) look([k], 'free', 0);
  }
  return best;
}

/** From one place on a beam to another on the same one, and not both of them joints: there is nothing to build. */
export function alongOne(rig: Rig, a: JointKey, b: JointKey): boolean {
  const own = new Set(jointsOf(rig));
  return !(own.has(a) && own.has(b)) && rig.beams.some(o => liesOn(o, a) && liesOn(o, b));
}
/**
 * The place on a beam nearest to a point of the screen: one where it can have a joint, or a joint that is there and
 * nearer (it pulls a little). A beam of a single step has only its ends.
 */
export function placeOn(rig: Rig, cam: Projector, places: Places, beam: Beam, x: number, y: number, touch: boolean): Spot {
  const own = new Set(places.joints), points = splitPoints(beam.a, beam.b, beam.line).filter(k => !own.has(k));
  return pickSpot(rig, cam, { joints: places.joints, points }, x, y, touch, false)!;
}
/** The beam whose body is at a point of the screen, or close to it: what is pulled there is meant for it. `from`: where the hand comes from; a beam there does not count. */
export const bodyAt = (rig: Rig, cam: Projector, x: number, y: number, touch: boolean, from: JointKey): Beam | null => beamAt(rig, cam, x, y, Math.max(touch ? 14 : 10, 0.34 * GRID * cam.k), 0, b => liesOn(b, from));

/**
 * Whether what the rig stands on is braced: joint after joint that is held from two sides by what already holds. Without
 * that a leg may stand still for a while on level ground, and folds as soon as the rig moves.
 */
export function braced(rig: Rig, feet: readonly JointKey[]): boolean {
  const firm = new Set<JointKey>(cradleKeys());
  for (let more = true; more;) {
    more = false;
    const holds = new Map<JointKey, { x: number; y: number; hard: boolean }[]>();
    for (const b of rig.beams) for (const [k, o] of [[b.a, b.b], [b.b, b.a]] as const) if (!firm.has(k) && firm.has(o)) holds.set(k, [...(holds.get(k) ?? []), { x: jointX(o) - jointX(k), y: jointY(o) - jointY(k), hard: b.mat !== 'cable' }]);
    for (const [k, l] of holds) if (l.some(p => l.some(q => p.x * q.y !== p.y * q.x && (p.hard || q.hard)))) { firm.add(k); more = true; }
  }
  return feet.every(k => firm.has(k));
}

/** A beam between two places, with the joints that it needs in other beams. */
export function beamOps(rig: Rig, a: JointKey, b: JointKey, mat: MaterialId): BuildOp[] {
  return [...(alongOne(rig, a, b) ? [] : [...splitOps(rig, a), ...splitOps(rig, b)]), { t: 'beam', a, b, mat }];
}

/** A part on a place; what sits there already is sold in the same step. */
export function partOps(rig: Rig, at: JointKey, kind: PartId, facing: number): BuildOp[] {
  const old = rig.parts.find(p => p.at === at);
  return [...splitOps(rig, at), ...(old && old.kind !== kind ? [{ t: 'unpart', at } as const] : []), { t: 'part', at, kind, facing }];
}
/** Tapped with this tool a part is replaced by the new one: only wheels and tracks by each other. */
export const swaps = (old: PartId | undefined, tool: PartId): boolean => old !== undefined && old !== tool && isWheel(old) && isWheel(tool);

/** The other side of the rig. */
export const mirrorKey = (k: JointKey): JointKey => jointKey(-jointX(k), jointY(k));
/** What a change means for the other side. `only`: why it stays on this side, although there is another one; null: it does not, or there is nothing to do. */
export interface Mirrored { ops: BuildOp[]; only: string | null }
/**
 * The same change on the other side, for that side as `rig` has it by then; `before`: the rig without the change. What is
 * different over there stays as it is: only a wheel gives way to another wheel.
 */
export function mirrorOf(rig: Rig, op: BuildOp, before: Rig): Mirrored {
  const none: Mirrored = { ops: [], only: null }, only = (why: string): Mirrored => ({ ops: [], only: why });
  const beam = (r: Rig, a: JointKey, b: JointKey): Rig['beams'][number] | undefined => r.beams.find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a));
  const part = (r: Rig, at: JointKey): PartId | undefined => r.parts.find(p => p.at === at)?.kind;
  if (op.t === 'beam' || op.t === 'cut') {
    const a = mirrorKey(op.a), b = mirrorKey(op.b);
    if ((a === op.a && b === op.b) || (a === op.b && b === op.a)) return none;
    const was = beam(before, op.a, op.b), there = beam(rig, a, b), other = 'The beam on the other side is of another material.';
    if (op.t === 'cut') return !there ? none : there.mat === was?.mat ? { ops: [{ t: 'cut', a, b }], only: null } : only(other);
    if (there) return there.mat === op.mat ? none : was && there.mat === was.mat ? { ops: [{ t: 'beam', a, b, mat: op.mat }], only: null } : only(other);
    return was ? only('There is no such beam on the other side.') : { ops: beamOps(rig, a, b, op.mat), only: null };
  }
  if (op.t === 'part' || op.t === 'unpart') {
    const at = mirrorKey(op.at), there = part(rig, at), other = 'There is another part on the other side.';
    if (at === op.at) return none;
    if (op.t === 'unpart') return !there ? none : there === part(before, op.at) ? { ops: [{ t: 'unpart', at }], only: null } : only(other);
    if (there === op.kind) return none;
    return !there || swaps(there, op.kind) ? { ops: partOps(rig, at, op.kind, wholeAngle(180 - op.facing)), only: null } : only(other);
  }
  return none;
}
export const mirrorOps = (rig: Rig, op: BuildOp, before = rig): BuildOp[] => mirrorOf(rig, op, before).ops;

/** How much of its strength a beam of this length keeps when it is squeezed and when it is pulled: shares of a short one. */
export function strengthOf(mat: MaterialId, a: JointKey, b: JointKey): { squeeze: number; pull: number } {
  const row = MATERIALS[materialIndex(mat)]!, len = beamLength(a, b);
  return { squeeze: squeezeLeft(row, len), pull: pullLeft(row, len) };
}
/** One step of the grid is a metre. */
export const metres = (units: number): string => `${Math.round(units / (GRID / 10)) / 10} m`;
/** "full strength", or "holds 44%". */
export function strengthText(mat: MaterialId, a: JointKey, b: JointKey): string {
  const s = strengthOf(mat, a, b).squeeze;
  return s >= 0.995 ? 'full strength' : `holds ${Math.max(1, Math.round(s * 100))}%`;
}
