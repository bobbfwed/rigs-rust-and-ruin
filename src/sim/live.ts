// Live acts: what comes from outside is read here, and a Core that is out of its cradle and whose player does
// nothing looks after itself. The acts themselves are carried out in combat.ts.

import { CORE_R, FUSE_MAX } from './constants';
import type { Combat, SeatRun } from './combat';
import { grounded, rollCore } from './physics';
import { isJointKey } from './build';
import { surfaceBelow } from './terrain';
import type { LiveAct } from './types';

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > -1e6 && x < 1e6;
const angleOf = (a: number): number => ((Math.round(a) % 360) + 360) % 360;
const powerOf = (p: number): number => Math.max(1, Math.min(100, Math.round(p)));
const within = (x: number, most: number): number => Math.max(-most, Math.min(most, Math.round(x))) + 0;

/** A live act from another computer, rebuilt from known fields only; null if it is none. */
export function readLive(raw: unknown): LiveAct | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const x = raw as Record<string, unknown>;
  switch (x.t) {
    case 'eject': case 'surge': return isNum(x.angle) ? { t: x.t, angle: angleOf(x.angle) } : null;
    case 'steer': return isNum(x.x) ? { t: 'steer', x: within(x.x, 100) } : null;
    case 'jump': return isNum(x.angle) && isNum(x.power) ? { t: 'jump', angle: angleOf(x.angle), power: powerOf(x.power) } : null;
    case 'drive': return x.dir === -1 || x.dir === 0 || x.dir === 1 ? { t: 'drive', dir: x.dir === 0 ? 0 : x.dir } : null;
    case 'brace': return typeof x.on === 'boolean' ? { t: 'brace', on: x.on } : null;
    case 'level': return typeof x.on === 'boolean' ? { t: 'level', on: x.on } : null;
    case 'auto': return typeof x.on === 'boolean' ? { t: 'auto', on: x.on } : null;
    case 'burn': return typeof x.on === 'boolean' ? { t: 'burn', on: x.on } : null;
    case 'lean': return x.to === null ? { t: 'lean', to: null } : isNum(x.to) ? { t: 'lean', to: within(x.to, 90) } : null;
    case 'hop': {
      if (!isNum(x.angle) || !isNum(x.power)) return null;
      const spin = isNum(x.spin) ? within(x.spin, 100) : 0;
      return { t: 'hop', angle: angleOf(x.angle), power: powerOf(x.power), ...(spin !== 0 ? { spin } : {}) };
    }
    case 'fire': {
      if (!isNum(x.angle) || !isNum(x.power) || !isJointKey(x.part)) return null;
      const act: LiveAct = { t: 'fire', part: x.part, angle: angleOf(x.angle), power: powerOf(x.power) };
      if (x.fuse === undefined) return act;
      return isNum(x.fuse) ? { ...act, fuse: Math.max(1, Math.min(FUSE_MAX, Math.round(x.fuse))) } : null;
    }
    case 'guard': return typeof x.on === 'boolean' && isJointKey(x.part) ? { t: 'guard', part: x.part, on: x.on } : null;
    default: return null;
  }
}

/** It looks around this often, in ticks. */
const LOOK = 6;
/** It wants to be this far inside the coming safe area, and this far from the edge of a deep drop. */
const INSIDE = 150;
const BRINK = 60;
/** Deeper than this it does not go down of its own will. */
const DEEP = 240;

/** What the autopilot of a Core remembers. */
export interface Pilot {
  dir: number;
  /** Where it was at the last look, for how many looks it has not got on, and how many jumps have not helped. */
  x: number;
  stuck: number;
  tries: number;
  /** Until this tick it goes the other way, to find another one. */
  backUntil: number;
}
export const newPilot = (): Pilot => ({ dir: 0, x: 0, stuck: 0, tries: 0, backUntil: 0 });

/**
 * A Core whose player has done nothing with it yet rolls into the coming safe area by itself, up from the water,
 * and away from deep drops; it jumps over what stops it. `jump` is asked for a jump and says whether there was one.
 */
export function autopilot(c: Combat, run: SeatRun, r: number, jump: (angle: number) => boolean): void {
  if (c.tick % LOOK !== 0) return;
  const w = c.world;
  const t = w.terrain;
  const p = run.pilot;
  if (t === null) return;
  const core = w.rigCore[r]!;
  const x = w.jx[core]!;
  const y = w.jy[core]!;
  const next = c.ruin.next;
  const mid = (next.left + next.right) / 2;
  const left = Math.min(mid, next.left + INSIDE);
  const right = Math.max(mid, next.right - INSIDE);
  /** The ground at a distance, or null if there is none for a long way down. */
  const ground = (dx: number, from: number): number | null => {
    const g = surfaceBelow(t, x + dx, from);
    return g < 0 ? null : g;
  };
  let want = x < left ? 1 : x > right ? -1 : 0;
  if (want === 0 && y > next.floor - 90) want = p.dir !== 0 && c.tick % 60 !== 0 ? p.dir : uphill(ground, y, next.floor - 120);
  else if (want === 0) {
    // Safe here. Only not right beside a drop.
    const low = (dir: number): boolean => { const g = ground(dir * BRINK, y - CORE_R); return g === null || g > y + 150; };
    const l = low(-1), k = low(1);
    if (l !== k) want = l ? 1 : -1;
  }
  if (want !== 0 && c.tick < p.backUntil) want = -want;
  if (want !== p.dir) { p.stuck = 0; p.dir = want; }
  if (want === 0) { rollCore(w, r, 0); p.x = x; return; }

  const on = grounded(w, r);
  const hurt = x < c.ruin.left || x > c.ruin.right || y > c.ruin.floor;
  if (on) {
    const ahead = ground(want * (26 + Math.abs(w.jvx[core]!) * 0.25), y - CORE_R - 20);
    if (ahead === null || ahead > y + DEEP) {
      // A gap or a cliff: over it if there is another side, else not further, unless staying is the end too.
      let over = false;
      for (let d = 80; d <= 220 && !over; d += 20) { const g = ground(want * d, y - 90); over = g !== null && g < y + 110; }
      if (over) { if (jump(want > 0 ? 50 : 130)) p.stuck = 0; } else if (!hurt || ahead === null) { rollCore(w, r, 0); p.x = x; return; }
    }
    p.stuck = Math.abs(x - p.x) < 1.5 ? p.stuck + 1 : 0;
    if (p.stuck > 3 && jump(want > 0 ? 68 : 112)) {
      p.stuck = 0;
      if (++p.tries > 4) { p.tries = 0; p.backUntil = c.tick + 100; }
    }
  }
  p.x = x;
  rollCore(w, r, want);
}

/** The way on which the ground rises above a height soonest, or the one that rises further. */
function uphill(ground: (dx: number, from: number) => number | null, y: number, goal: number): number {
  let best = 0;
  let bestScore = Infinity;
  for (const dir of [1, -1]) {
    let at = y;
    let top = y;
    let far = 1200;
    for (let d = 60; d <= 1200; d += 60) {
      const g = ground(dir * d, at - 90);
      if (g === null || g > at + 300) break;
      at = g - CORE_R;
      if (at < top) top = at;
      if (at < goal) { far = d; break; }
    }
    const score = far + Math.max(0, top - goal) * 4;
    if (score < bestScore) { bestScore = score; best = dir; }
  }
  return best;
}
