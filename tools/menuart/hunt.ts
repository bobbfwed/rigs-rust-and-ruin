// Finds the hardest hits in matches of bots. A battle is the same every time, so a hit is kept as where it happens: the state before the
// battle, the acts made in it, and the tick.

import { LiveBot } from '../../src/bots/live';
import { botPlan } from '../../src/bots/plan';
import { createMatch, finishCombat, giveLive, startCombat, stepCombat } from '../../src/sim/index';
import type { Combat, MatchState, Plan } from '../../src/sim/index';
import type { LiveInput } from '../../src/sim/types';
import { EV, EV_STRIDE } from '../../src/sim/physics';
import { shellIndex } from '../../src/sim/constants';
import { mapById } from '../../src/sim/maps';
import { surfaceBelow } from '../../src/sim/terrain';

/** `near`: how far the Core of the nearest other rig is from the hit (units); `air`: how high the struck rig's Core is above the ground. */
export interface Moment { name: string; map: string; before: MatchState; plans: (Plan | null)[]; live: LiveInput[]; tick: number; x: number; y: number; victim: number; by: number; score: number; near: number; air: number; kind: number; why: string }

const EMP = shellIndex('emp');

/** A hit is worth more as a picture when the other rig is in it too, or when the struck rig is in the air. */
const worth = (h: { v: number; near: number; air: number }): number => h.v * (h.near < 430 ? 1.8 : 1) * (h.air > 90 ? 1.4 : 1);

/** What a battle has to offer: for each stretch of about a second the hardest hit in it. */
function watch(c: Combat, plans: (Plan | null)[], before: MatchState, bots: LiveBot[]): Moment[] {
  const w = c.world, hits: { tick: number; x: number; y: number; victim: number; by: number; v: number; kind: number; why: string; near: number; air: number }[] = [];
  while (!c.done) {
    for (const b of bots) for (const act of b.think(c)) giveLive(c, { tick: c.tick, seat: b.seat, act });
    stepCombat(c);
    let kind = -1;
    for (let n = 0; n < w.nev; n++) { const o = n * EV_STRIDE; if (w.events[o] === EV.EXPLOSION) kind = w.events[o + 4]!; }
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE, e = w.events[o]!, x = w.events[o + 1]!, y = w.events[o + 2]!, r = w.events[o + 3]!, a = w.events[o + 4]!, b = w.events[o + 5]!, d = w.events[o + 6]!;
      const put = (v: number, by: number, why: string): void => {
        let near = 1e6, air = 0;
        for (let o = 0; o < w.nr; o++) if (o !== r && w.rigAlive[o]) near = Math.min(near, Math.hypot(w.jx[w.rigCore[o]!]! - x, w.jy[w.rigCore[o]!]! - y));
        if (r >= 0 && r < w.nr && w.terrain) { const j = w.rigCore[r]!, low = surfaceBelow(w.terrain, w.jx[j]!, w.jy[j]!); air = low < 0 ? 999 : low - w.jy[j]!; }
        hits.push({ tick: c.tick, x, y, victim: r, by, v, kind, why, near, air });
      };
      if (e === EV.HIT && w.events[o + 7] === 0) put(Math.min(1.2, b), d, 'hit');
      // The burst that stops engines does no damage, so it is counted by itself: for the rig whose Core is nearest, if it is inside.
      else if (e === EV.EXPLOSION && a === EMP) {
        let best = -1, least = r * 1.1;
        for (let o2 = 0; o2 < w.nr; o2++) if (w.rigAlive[o2]) { const far = Math.hypot(w.jx[w.rigCore[o2]!]! - x, w.jy[w.rigCore[o2]!]! - y); if (far < least) { least = far; best = o2; } }
        if (best >= 0) hits.push({ tick: c.tick, x, y, victim: best, by: -1, v: 7, kind: a, why: 'emp', near: 1e6, air: 0 });
      }
      else if (e === EV.CORE_HIT && d >= 0) put(a * 14, d, 'core');
      else if (e === EV.SNAP && b > 0 && b < 3) put(0.7, -1, 'snap');
      else if (e === EV.PART_LOST) put(0.9, -1, 'part');
      else if (e === EV.TANK) put(5, d, 'tank');
      else if (e === EV.CORE_LOST && a === 0) put(9, b, 'lost');
    }
  }
  const out: Moment[] = [];
  // Sums of 10 ticks and 130 units around each hit; then the best ones that are at least a second apart.
  const sums = hits.map((h) => { let v = 0, by = h.by; const why = new Set<string>(); for (const q of hits) if (q.victim === h.victim && q.tick >= h.tick && q.tick < h.tick + 10 && Math.hypot(q.x - h.x, q.y - h.y) < 130) { v += q.v; why.add(q.why); if (by < 0) by = q.by; } return { ...h, v, by, why: [...why].join() }; }).sort((a, b) => worth(b) - worth(a));
  for (const s of sums) {
    if (out.length >= 4) break;
    if (s.v < 4) continue;
    if (out.some((m) => Math.abs(m.tick - s.tick) < 60)) continue;
    out.push({ name: '', map: before.map, before, plans, live: [...c.live], tick: s.tick, x: s.x, y: s.y, victim: s.victim, by: s.by, score: s.v, near: s.near, air: s.air, kind: s.kind, why: s.why });
  }
  return out;
}

export function hunt(map: string, seed: number, seats: number, live: boolean, rounds: number): Moment[] {
  let s = createMatch({ map: mapById(map).id, seed, seats, ...(live ? { live: true as const } : {}) });
  const out: Moment[] = [];
  for (let n = 0; n < rounds && !s.over; n++) {
    const plans = s.rigs.map((r) => (r.alive ? botPlan(s, r.seat, 'hard') : null)), before = JSON.parse(JSON.stringify(s)) as MatchState, c = startCombat(s, plans);
    const found = watch(c, plans, before, live ? s.rigs.flatMap((r) => (r.alive ? [new LiveBot(r.seat, 'hard')] : [])) : []);
    found.forEach((m, i) => { m.name = `${map}-${seed}-${live ? 'live' : 'plan'}-r${s.round}-${i}`; });
    out.push(...found);
    s = finishCombat(c);
  }
  return out;
}

/** The battle of a moment again, up to `until` ticks; `each` after every one. */
export function replay(m: Moment, until: number, each: (c: Combat) => void): Combat {
  const c = startCombat(m.before, m.plans);
  let next = 0;
  while (!c.done && c.tick < until) {
    while (next < m.live.length && m.live[next]!.tick <= c.tick) giveLive(c, m.live[next++]!);
    stepCombat(c);
    each(c);
  }
  return c;
}
