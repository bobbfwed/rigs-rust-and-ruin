// How a map closes in: the safe area of every round, and where its edges are during a battle.

import { COMBAT_TICKS, SUDDEN_ROUND } from './constants';
import type { MapDef } from './terrain';
import type { Ruin } from './types';

/** The safe area at the start of a round. */
export interface Area {
  left: number;
  right: number;
  floor: number;
}
/** For a map without a plan of its own: share of the way from the whole map to its last area, for rounds 1, 2, 3 ... */
const PACE = [0, 0.04, 0.1, 0.2, 0.32, 0.46, 0.61, 0.76, 0.9, 1];
const LAST_WIDTH = 800;
/** Share of its height that a flood takes by default. */
const LAST_FLOOD = 0.5;
/** Sudden death: what is left of the width after each round. */
const SUDDEN = [0.7, 0.48, 0.32, 0.2, 0.12];
/** No edge moves further than this in one battle: a rig on wheels can always keep ahead of it. */
export const EDGE_MOST = 1400;
/** ... and how much of the map's height the water rises with each round. */
const SUDDEN_RISE = 0.12;

/** The safe area at the start of `round`; during that round's battle it moves to that of the next round. */
export function safeArea(map: MapDef, round: number): Area {
  const early = Math.min(round, SUDDEN_ROUND);
  const plan = map.ruinPlan;
  let area: Area;
  if (plan && plan.length > 0) {
    const p = plan[Math.min(early, plan.length) - 1]!;
    area = { left: p.left, right: p.right, floor: p.floor };
  } else {
    const f = PACE[Math.min(early, PACE.length) - 1]!;
    area = { left: 0, right: map.w, floor: map.h };
    if (map.ruin === 'storm' || map.ruin === 'crumble') {
      const spare = Math.max(0, map.w - LAST_WIDTH) / 2;
      area.left = Math.round(f * spare);
      area.right = Math.round(map.w - f * spare);
    } else if (map.ruin === 'flood') area.floor = Math.round(map.h * (1 - f * LAST_FLOOD));
  }
  const k = Math.min(round - SUDDEN_ROUND, SUDDEN.length);
  if (k <= 0) return area;
  if (map.ruin === 'flood') area.floor = Math.round(area.floor - k * SUDDEN_RISE * map.h);
  else {
    const mid = (area.left + area.right) / 2;
    const half = ((area.right - area.left) / 2) * SUDDEN[k - 1]!;
    area.left = Math.min(area.left + k * EDGE_MOST, Math.round(mid - half));
    area.right = Math.max(area.right - k * EDGE_MOST, Math.round(mid + half));
  }
  return area;
}

/** Where to go on a map while one knows of nobody: where it all ends. */
export function middleX(map: MapDef, area: { left: number; right: number }): number {
  return map.middle ?? (area.left + area.right) / 2;
}

/** The ruin as it stands while a round is planned. An open map turns stormy in sudden death. */
export function ruinFor(map: MapDef, round: number): Ruin {
  return { kind: map.ruin === 'none' && round >= SUDDEN_ROUND ? 'storm' : map.ruin, ...safeArea(map, round), next: safeArea(map, round + 1) };
}

/** Moves the edges of `out` to where they are at a tick of the battle that started from `from`. */
export function moveRuin(from: Ruin, tick: number, out: Ruin, time = COMBAT_TICKS): void {
  const f = Math.min(1, tick / time);
  out.left = from.left + (from.next.left - from.left) * f;
  out.right = from.right + (from.next.right - from.right) * f;
  out.floor = from.floor + (from.next.floor - from.floor) * f;
}

export function inside(a: Area, x: number, y: number): boolean {
  return x >= a.left && x <= a.right && y <= a.floor;
}
