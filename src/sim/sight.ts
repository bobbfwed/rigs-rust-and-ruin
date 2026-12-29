// Who sees whom. It is dark: everybody sees the ground, but another rig only within the sight range of
// the own Core (further from a tall rig), or from GLOW_SIGHT times as far for a moment when it gives itself
// away by firing, hopping or being hit. From farther away one only hears that, and from which side. A team shares
// its eyes: what one of them sees all of them see, also who is out as long as the team is not. For the picture and
// for fair bots; the state itself holds every rig.

import { GLOW_SIGHT, HEARD_FAR, HEARD_NEAR, SEE_ALL_ROUND, SIGHT, SIGHT_HEIGHT } from './constants';
import type { Combat } from './combat';
import { missionOf } from './missions/index';
import { allied } from './teams';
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

/** Whether everybody sees everybody. */
function seesAll(state: MatchState): boolean {
  if (state.mission !== undefined) return !missionOf(state)!.dark;
  return state.over || state.round >= SEE_ALL_ROUND;
}

/**
 * Whether a seat sees the rig of another seat at this moment: while planning (a state) or in a battle.
 * -1 as viewer is somebody without a rig, who sees everything, as do players who are out (with their whole team).
 */
export function seesNow(at: MatchState | Combat, viewer: number, seat: number): boolean {
  if (viewer === seat) return true;
  if ('world' in at) {
    const other = at.rigOf[seat] ?? -1;
    if (other < 0) return false;
    if (seesAll(at.before)) return true;
    const w = at.world;
    const b = w.rigCore[other]!;
    const far = at.glowUntil[seat]! > at.tick ? GLOW_SIGHT : 1;
    let eyes = false;
    for (let v = 0; v < at.rigOf.length; v++) {
      if (!allied(at.before, viewer, v)) continue;
      const r = at.rigOf[v]!;
      if (r < 0 || w.rigAlive[r] === 0) continue;
      if (v === seat) return true;
      eyes = true;
      const a = w.rigCore[r]!;
      if (near(w.jx[a]!, w.jy[a]!, w.jx[b]!, w.jy[b]!, at.range[v]! * far)) return true;
    }
    return !eyes;
  }
  const other = at.rigs[seat];
  if (!other) return false;
  if (seesAll(at)) return true;
  let eyes = false;
  for (const me of at.rigs) {
    if (!me.alive || !allied(at, viewer, me.seat)) continue;
    if (me.seat === seat || near(me.x, me.y, other.x, other.y, sightRange(me))) return true;
    eyes = true;
  }
  return !eyes;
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
  return next.rigs.map((_, viewer) => next.rigs.map((other, seat) => {
    if (viewer === seat || !other.alive) return null;
    if (seesNow(next, viewer, seat)) return { x: other.x, y: other.y, round: next.round - 1 };
    const k = known[viewer]?.[seat];
    const empty = k && next.rigs.some((e) => e.alive && allied(next, viewer, e.seat) && near(e.x, e.y, k.x, k.y, sightRange(e)));
    return !k || empty ? null : { x: k.x, y: k.y, round: k.round };
  }));
}

/** What everybody has heard in a battle of rigs they did not see in it, the nearest first and nothing twice. */
export function heardAfter(next: MatchState, c: Combat): Heard[][] {
  const all = next.rigs.map((me, viewer) => {
    const out: Heard[] = [];
    if (!me.alive) return out;
    c.heard[viewer]!.forEach((k, seat) => {
      if (!k || !next.rigs[seat]!.alive || c.known[viewer]![seat]?.round === c.before.round) return;
      if (!out.some((o) => o.dir === k.dir && o.up === k.up && o.far === k.far)) out.push(k);
    });
    return out.sort((a, b) => a.far - b.far || a.dir - b.dir || a.up - b.up);
  });
  // Who is out hears what the first of the team that is not hears.
  return all.map((l, viewer) => {
    const mate = next.teams && !next.rigs[viewer]!.alive ? next.rigs.find((r) => r.alive && allied(next, viewer, r.seat)) : undefined;
    return mate ? all[mate.seat]!.map((k) => ({ ...k })) : l;
  });
}
