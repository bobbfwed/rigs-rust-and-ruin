// "Rebuild": puts back what a rig had when the last battle began and has lost since, as far as the money
// goes. Prices and what is allowed come from the rules (Draft).

import { Draft, isWheel, jointX, jointY, mendOps } from '../../sim/index';
import type { Beam, BuildOp, BuildRules, Part, Rig } from '../../sim/index';

const beamKey = (b: Pick<Beam, 'a' | 'b'>): string => (b.a < b.b ? `${b.a}:${b.b}` : `${b.b}:${b.a}`);
/** How near a beam is to the Core: by its nearer end. */
const inner = (b: Beam): number => Math.min(Math.max(Math.abs(jointX(b.a)), Math.abs(jointY(b.a))), Math.max(Math.abs(jointX(b.b)), Math.abs(jointY(b.b))));

export function lostOf(had: Rig, now: Rig): { beams: Beam[]; parts: Part[] } {
  const beams = new Set(now.beams.map(beamKey)), parts = new Set(now.parts.map(p => p.at));
  return { beams: had.beams.filter(b => !beams.has(beamKey(b))), parts: had.parts.filter(p => !parts.has(p.at)) };
}

export interface Repair {
  ops: BuildOp[];
  /** Price of mending what is worn, and of putting back what is gone; and what was too dear. */
  mend: number; rebuild: number;
  missing: number;
}

/** The most important first: beams from the Core outward, so that everything hangs on something; wheels; guns; the rest. */
export function repairOps(had: Rig | null, now: Rig, rules: number | BuildRules): Repair {
  const d = new Draft(now, rules);
  const ops: BuildOp[] = [];
  const take = (op: BuildOp): boolean => { if (d.try(op) !== null) return false; ops.push(op); return true; };
  const before = d.rig.credits;
  for (const op of mendOps(now)) take(op);
  const mend = before - d.rig.credits;
  if (!had) return { ops, mend, rebuild: 0, missing: 0 };
  const lost = lostOf(had, now);
  const rank = (p: Part): number => (isWheel(p.kind) ? 0 : p.kind === 'repair' || p.kind === 'thruster' ? 2 : 1);
  const jobs: { rank: number; op: BuildOp }[] = [
    // Armour waits until the guns are back, unless something hangs on it.
    ...lost.beams.map(b => ({ rank: b.mat === 'plate' || b.mat === 'reactive' || b.mat === 'stone' ? 3 : inner(b) <= 4 ? 0 : 2.5, op: { t: 'beam', a: b.a, b: b.b, mat: b.mat } as BuildOp })),
    ...lost.parts.map(p => ({ rank: 1 + rank(p) * 0.5, op: { t: 'part', at: p.at, kind: p.kind, facing: p.facing } as BuildOp })),
  ];
  const order = new Map(lost.beams.map(b => [beamKey(b), inner(b)]));
  jobs.sort((x, y) => x.rank - y.rank || (x.op.t === 'beam' && y.op.t === 'beam' ? order.get(beamKey(x.op))! - order.get(beamKey(y.op))! : 0));
  // What hangs on something that comes later is tried again: always the most important that is possible now.
  for (let more = true; more;) {
    more = false;
    for (let i = 0; i < jobs.length; i++) if (take(jobs[i]!.op)) { jobs.splice(i, 1); more = true; break; }
  }
  return { ops, mend, rebuild: before - mend - d.rig.credits, missing: jobs.length };
}
