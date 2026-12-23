// For the tests and tools: whether a rig gets away from ground that has been shot to pieces around it.
// Not part of the game.

import { startingRig } from './build';
import { standing, startCombat, stepCombat } from './combat';
import { SHELLS } from './constants';
import { makeRng, rngRange } from './fixed';
import { groundOf } from './ground';
import { createMatch, finishCombat } from './match';
import { solidAt, surfaceBelow } from './terrain';
import type { MapDef } from './terrain';
import type { MatchState, Order, Plan } from './types';

const KINDS = ['cannon', 'mortar', 'howitzer', 'drill'];

/** A state with the starting rig (or a bare cradle) at start `start`, without money, and `holes` holes around it. */
export function blastedStart(map: MapDef, start: number, holes: number, bare: boolean): MatchState | null {
  const s = createMatch({ map: map.id, seed: 7, seats: 2, startCredits: 0 });
  const x0 = map.starts[start * 2]!;
  const y0 = map.starts[start * 2 + 1]! - 40;
  const rng = makeRng(start * 77 + map.w);
  for (let i = 0; i < holes; i++) {
    const g = groundOf(s);
    const x = x0 + rngRange(rng, -220, 220);
    const kind = KINDS[rngRange(rng, 0, 3)];
    const row = SHELLS.find((r) => r.id === kind)!;
    const y = solidAt(g, x, y0) ? -1 : Math.round(surfaceBelow(g, x, y0));
    if (y < 0 || row.carve === 'none') continue;
    s.carves.push({ shape: row.carve, x, y, r: row.carveR, x2: x, y2: y + row.carveLen, n: i });
    if (row.chamberR > 0) s.carves.push({ shape: 'blast', x, y: y + row.carveLen, r: row.chamberR, x2: x, y2: y + row.carveLen, n: i + 50 });
  }
  const floor = surfaceBelow(groundOf(s), x0, y0);
  if (floor < 0) return null;
  // Nobody else is about.
  Object.assign(s.rigs[1]!, { alive: false, core: 0, beams: [], parts: [], outRound: 1 });
  const rig = { ...startingRig(0, 40), x: x0, y: floor - 40, credits: 0, sealed: false };
  if (bare) { rig.beams = []; rig.parts = []; }
  s.rigs[0] = rig;
  Object.assign(rig, standing(s, rig));
  return s;
}

/** Always the same way, with one hop at the best of a few moments: rounds until it is `far` away, or -1. */
export function roundsToLeave(start: MatchState, dir: -1 | 1, far: number, most: number): number {
  let s = start;
  const from = s.rigs[0]!;
  for (let round = 1; round <= most; round++) {
    let best: MatchState | null = null;
    let bestWay = -Infinity;
    for (const [angle, at] of [[0, 0], [55, 60], [75, 60], [65, 200], [80, 200]] as const) {
      const orders: Order[] = [{ t: 'drive', at: 10, len: 900, dir }];
      if (angle > 0) orders.push({ t: 'hop', at, angle: dir > 0 ? angle : 180 - angle, power: 100 });
      const plan: Plan = { build: [], orders };
      const c = startCombat(s, [plan, null], { only: 0 });
      while (!c.done) stepCombat(c);
      const next = finishCombat(c);
      const rig = next.rigs[0]!;
      // It fell off the map: also a way out of the hole.
      const way = rig.alive ? (rig.x - from.x) * dir : far;
      if (way > bestWay) { bestWay = way; best = next; }
      if (way >= far) return round;
    }
    s = { ...best!, over: false, round: start.round, ruin: start.ruin };
  }
  return -1;
}
