// The steps of a build add up over all tries of a mission, and the rules take only so many. Here everything is left out of them that
// came to nothing: what was bought and taken off again, and all turns of a gun but the last. Nothing may change by it: not the rig, not
// the order of its beams, not a single credit. (A given part that was taken off and bought again has been paid for, so both steps stay.)
// So each shorter list is built, and only one that gives exactly the same rig is taken.

import { Draft, applyBuild, buildRules } from '../sim/build';
import type { BuildOp, MatchState } from '../sim/types';

/** Something on the rig from the moment it is there until it is gone: a part, or a beam with all the pieces it was split into. */
interface Life { given: boolean; ops: number[]; left: number; /** The last step that only turned it, or made it of something else; and the place. */ last: { op: number; key: string } | null }

const beamKey = (a: number, b: number): string => `${Math.min(a, b)}:${Math.max(a, b)}`;
const partKey = (at: number): string => `p${at}`;

/**
 * Steps that may be of no use, the last ones first. `dead`: all that was done with something that was bought and is gone. `stale`: a change
 * of a place, and the next change of the same place after it.
 */
function useless(state: MatchState, seat: number, ops: readonly BuildOp[]): { dead: number[][]; stale: [number, number][] } {
  const draft = new Draft(state.rigs[seat]!, buildRules(state));
  const lives = new Map<string, Life>(), dead: number[][] = [], stale: [number, number][] = [];
  const born = (key: string, given: boolean, ops: number[]): void => { lives.set(key, { given, ops, left: 1, last: null }); };
  for (const b of draft.rig.beams) born(beamKey(b.a, b.b), true, []);
  for (const p of draft.rig.parts) born(partKey(p.at), true, []);
  /** The same place is changed once more: what the step before it did to it is gone. */
  const change = (key: string, i: number): void => {
    const life = lives.get(key);
    if (!life) { born(key, false, [i]); return; }
    if (life.last?.key === key) stale.push([life.last.op, i]);
    life.ops.push(i);
    life.last = { op: i, key };
  };
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    if (draft.try(op)) break; // (never: they were all built just now)
    if (op.t === 'beam') change(beamKey(op.a, op.b), i);
    else if (op.t === 'part') change(partKey(op.at), i);
    else if (op.t === 'split') {
      const life = lives.get(beamKey(op.a, op.b))!;
      lives.delete(beamKey(op.a, op.b));
      life.ops.push(i);
      life.left++;
      life.last = null;
      lives.set(beamKey(op.a, op.at), life);
      lives.set(beamKey(op.at, op.b), life);
    } else if (op.t === 'cut' || op.t === 'unpart') {
      lives.get(op.t === 'cut' ? beamKey(op.a, op.b) : partKey(op.at))!.ops.push(i);
      const there = new Set([...draft.rig.beams.map(b => beamKey(b.a, b.b)), ...draft.rig.parts.map(p => partKey(p.at))]);
      for (const [key, life] of [...lives]) {
        if (there.has(key)) continue;
        lives.delete(key);
        if (--life.left === 0 && !life.given) dead.push(life.ops);
      }
    }
  }
  return { dead: dead.reverse(), stale: stale.reverse() };
}

/** The same rig for the same money in as few steps as can be found; `ops` itself if there is nothing to leave out, or if they are not allowed. */
export function shorten(state: MatchState, seat: number, ops: readonly BuildOp[]): readonly BuildOp[] {
  const form = (list: readonly BuildOp[]): string | null => { const r = applyBuild(state, seat, list); return r.ok ? JSON.stringify(r.value) : null; };
  const goal = form(ops);
  if (goal === null) return ops;
  for (let best = ops; ;) {
    const { dead, stale } = useless(state, seat, best), from = best;
    const without = (gone: ReadonlySet<number>): BuildOp[] => from.filter((_, i) => !gone.has(i));
    let gone: ReadonlySet<number> = new Set();
    // All at once, as a rule; where that is not the same rig any more, one half and then the other, down to single ones.
    const drop = (sets: readonly (readonly number[])[]): void => {
      const more = new Set([...gone, ...sets.flat()]);
      if (more.size === gone.size) return;
      if (form(without(more)) === goal) { gone = more; return; }
      if (sets.length < 2) return;
      drop(sets.slice(0, sets.length >> 1));
      drop(sets.slice(sets.length >> 1));
    };
    drop([...dead, ...stale.map(s => [s[0]])]);
    // (Turned to and fro: both steps are of no use.)
    if (gone.size === 0) drop(stale);
    if (gone.size === 0) return best;
    best = without(gone);
  }
}
