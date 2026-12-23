// Who sees whom. It is dark: everybody sees the ground, but another rig only within the sight range of
// the own Core (further from a tall rig), or from GLOW_SIGHT times as far for a moment when it gives itself
// away by firing, hopping or being hit. From farther away one only hears that, and from which side. For the
// picture and for fair bots; the state itself holds every rig.

import { GLOW_SIGHT, HEARD_FAR, HEARD_NEAR, SIGHT, SIGHT_HEIGHT, SUDDEN_ROUND } from './constants';
import type { Combat } from './combat';
import { GRID, jointY } from './types';
import type { Heard, Known, MatchState, Rig } from './types';

/** How far a rig sees: more, the higher its highest joint stands above its Core. */
export function sightRange(rig: Rig): number {
  let top = 0;
  for (const b of rig.beams) top = Math.max(top, -jointY(b.a), -jointY(b.b));
  return SIGHT + SIGHT_HEIGHT * top * GRID;
}

export function near(ax: number, ay: number, bx: number, by: number, range: number): boolean {
  return (ax - bx) * (ax - bx) + (ay - by) * (ay - by) <= range * range;
}

/** Whether a seat sees every rig: it is no player's, it is out, or sudden death has begun. */
function seesAll(state: MatchState, viewer: number): boolean {
  return state.over || state.round >= SUDDEN_ROUND || !state.rigs[viewer]?.alive;
}

/**
 * Whether a seat sees the rig of another seat at this moment: while planning (a state) or in a battle.
 * -1 as viewer is somebody without a rig, who sees everything, as do players who are out.
 */
export function seesNow(at: MatchState | Combat, viewer: number, seat: number): boolean {
  if (viewer === seat) return true;
  if ('world' in at) {
    const me = at.rigOf[viewer] ?? -1;
    const other = at.rigOf[seat] ?? -1;
    if (other < 0) return false;
    const w = at.world;
    if (me < 0 || w.rigAlive[me] === 0 || seesAll(at.before, viewer)) return true;
    const a = w.rigCore[me]!;
    const b = w.rigCore[other]!;
    return near(w.jx[a]!, w.jy[a]!, w.jx[b]!, w.jy[b]!, at.range[viewer]! * (at.glowUntil[seat]! > at.tick ? GLOW_SIGHT : 1));
  }
  const other = at.rigs[seat];
  if (!other) return false;
  if (seesAll(at, viewer)) return true;
  const me = at.rigs[viewer]!;
  return near(me.x, me.y, other.x, other.y, sightRange(me));
}

export interface Whereabouts {
  seat: number;
  x: number;
  y: number;
  /** Seen at this moment. Otherwise this is where it was last seen, in the round given. */
  now: boolean;
  round: number;
}

/** While planning: where the other rigs still in play are, as far as a seat knows. The rest is left out. */
export function whereabouts(state: MatchState, viewer: number): Whereabouts[] {
  const out: Whereabouts[] = [];
  for (const r of state.rigs) {
    if (!r.alive || r.seat === viewer) continue;
    if (seesNow(state, viewer, r.seat)) {
      out.push({ seat: r.seat, x: r.x, y: r.y, now: true, round: state.round });
      continue;
    }
    const k = state.known?.[viewer]?.[r.seat];
    if (k) out.push({ seat: r.seat, x: k.x, y: k.y, now: false, round: k.round });
  }
  return out;
}

/** What a rig at (x, y) hears of a noise at (tx, ty). */
export function noise(x: number, y: number, tx: number, ty: number): Heard {
  const dx = Math.abs(tx - x);
  const dy = y - ty;
  return {
    dir: tx >= x ? 1 : -1,
    up: Math.abs(dy) < dx * 0.5 ? 0 : dy > 0 ? 1 : -1,
    far: near(x, y, tx, ty, HEARD_NEAR) ? 1 : near(x, y, tx, ty, HEARD_FAR) ? 2 : 3,
  };
}

/** Notes in a running battle where everybody sees or hears everybody at this tick. */
export function noteSightings(c: Combat): void {
  const w = c.world;
  const n = c.before.rigs.length;
  for (let seat = 0; seat < n; seat++) {
    const r = c.rigOf[seat]!;
    if (r < 0 || w.rigAlive[r] === 0) continue;
    const core = w.rigCore[r]!;
    for (let viewer = 0; viewer < n; viewer++) {
      if (viewer === seat) continue;
      if (!seesNow(c, viewer, seat)) {
        const me = w.rigCore[c.rigOf[viewer]!];
        if (me !== undefined && c.glowUntil[seat]! > c.tick) c.heard[viewer]![seat] = noise(w.jx[me]!, w.jy[me]!, w.jx[core]!, w.jy[core]!);
        continue;
      }
      c.known[viewer]![seat] = { x: Math.round(w.jx[core]!) + 0, y: Math.round(w.jy[core]!) + 0, round: c.before.round };
    }
  }
}

/** What everybody knows after a battle: the last place each rig was seen, unless one can see that it has left. */
export function knownAfter(next: MatchState, known: readonly (readonly (Known | null)[])[]): (Known | null)[][] {
  return next.rigs.map((me, viewer) => next.rigs.map((other, seat) => {
    if (viewer === seat || !other.alive) return null;
    if (seesNow(next, viewer, seat)) return { x: other.x, y: other.y, round: next.round - 1 };
    const k = known[viewer]?.[seat];
    return !k || near(me.x, me.y, k.x, k.y, sightRange(me)) ? null : { x: k.x, y: k.y, round: k.round };
  }));
}

/** What everybody has heard in a battle of rigs they did not see in it, the nearest first and nothing twice. */
export function heardAfter(next: MatchState, c: Combat): Heard[][] {
  return next.rigs.map((me, viewer) => {
    const out: Heard[] = [];
    if (!me.alive) return out;
    c.heard[viewer]!.forEach((k, seat) => {
      if (!k || !next.rigs[seat]!.alive || c.known[viewer]![seat]?.round === c.before.round) return;
      if (!out.some((o) => o.dir === k.dir && o.up === k.up && o.far === k.far)) out.push(k);
    });
    return out.sort((a, b) => a.far - b.far || a.dir - b.dir || a.up - b.up);
  });
}
