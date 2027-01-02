import { applyBuild, startingRig } from '../../sim/build';
import type { MissionResult } from '../../sim/missions/types';
import type { BuildOp, MatchState, MaterialId, Rig } from '../../sim/types';
import { jointKey as k } from '../../sim/types';

/** So many made-up missions of a section. */
export const some = (section: number, n: number): string[] => Array.from({ length: n }, (_, i) => `s${section}m${String(i + 1).padStart(2, '0')}`);
export const ALL = [...some(1, 15), ...some(2, 15), ...some(3, 15), ...some(4, 15)];

export function result(cogs: string, more: Partial<MissionResult> = {}): MissionResult {
  const on = (i: number): boolean => cogs[i] === 'x';
  return { won: on(0), ticks: 900, spent: 300, cogs: [on(0), on(1), on(2), on(3)], got: [], ...more };
}

export const bareRig = (credits: number): Rig => ({ ...startingRig(0, 0), beams: [], parts: [], credits });
export function stateWith(rig: Rig, round = 1): MatchState {
  const area = { left: 0, right: 4000, floor: 2000 };
  return { v: 1, map: 'proving', seed: 7, round, over: false, winner: -1, live: true, wind: 0, rigs: [rig], carves: [], ruin: { kind: 'none', ...area, next: area } };
}
export function built(state: MatchState, ops: readonly BuildOp[]): Rig {
  const got = applyBuild(state, 0, ops);
  if (!got.ok) throw new Error(`${got.code}: ${got.message}`);
  return got.value;
}
export const beam = (ax: number, ay: number, bx: number, by: number, mat: MaterialId = 'steel'): BuildOp => ({ t: 'beam', a: k(ax, ay), b: k(bx, by), mat });
export const split = (ax: number, ay: number, bx: number, by: number, x: number, y: number): BuildOp => ({ t: 'split', a: k(ax, ay), b: k(bx, by), at: k(x, y) });
