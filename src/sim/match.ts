// A match from round to round: how it starts, what everybody earns, and what a battle leaves behind.

import { rigWorth, startingRig } from './build';
import { crumbleTo } from './combat';
import type { Combat } from './combat';
import {
  CARRY_ROUNDS, CRATES, CRATE_WORTH, DAMAGE_PAY, DAMAGE_PAY_MAX, EXTRA_ROUNDS, HAUL_COST, GRAVITIES, HAUL_ROUNDS, INCOME_START, INCOME_STEP, LAST_ROUND, PAYOUTS, REACTIVE_SPENT, REPAIR_R, REPAIR_WEAR, SALVAGE,
  START_CREDITS, UNDERDOG, UPKEEP, WINCH_FAR, WINCH_STUCK, WINCH_TICKS, WINCH_UP, WIND_MAX, WIND_START, WIND_STEP,
} from './constants';
import { hash3, hashArray, hashHex, hashInt, makeHasher, makeRng, rngRange } from './fixed';
import type { Hasher } from './fixed';
import { groundOf, keepGround } from './ground';
import { extraFor, mapById, startsFor } from './maps';
import { missionResult } from './mission';
import { LOST, rigOutcome } from './physics';
import type { RigOutcome } from './physics';
import { findPlace, shapeOf } from './place';
import type { Placed, Shape } from './place';
import { inside, ruinFor } from './ruin';
import { heardAfter, knownAfter } from './sight';
import { teamOf } from './teams';
import { solidAt, surfaceBelow } from './terrain';
import type { Terrain } from './terrain';
import { GRID, MAX_SEATS, jointX, jointY } from './types';
import type { Crate, JointKey, MatchSetup, MatchState, Rig, Ruin } from './types';

// (Adding 0 turns a -0 into 0: the two are equal but do not hash alike, and JSON loses the difference.)
const whole = (x: number): number => Math.round(x) + 0;
const milli = (x: number): number => whole(x * 1000) / 1000;

function windFor(seed: number, round: number): number {
  const most = Math.min(WIND_MAX, WIND_START + WIND_STEP * (round - 1));
  return whole((hash3(seed, round, 77) / 4294967295) * 2 * most - most);
}

export function createMatch(setup: MatchSetup): MatchState {
  const { seats } = setup;
  if (!Number.isInteger(seats) || seats < 2 || seats > MAX_SEATS) throw new Error('A match has 2 to 8 seats.');
  const seed = setup.seed >>> 0;
  const map = mapById(setup.map);
  const state: MatchState = {
    v: 1, map: map.id, seed, round: 1, over: false, winner: -1, wind: windFor(seed, 1), rigs: [], carves: [], ruin: ruinFor(map, 1),
  };
  if (setup.live) state.live = true;
  // (Stored only if it is not the usual: every other match stays as it always was, to the last bit.)
  if (setup.gravity !== undefined && setup.gravity !== 'normal') {
    if (!GRAVITIES.some((g) => g.id === setup.gravity)) throw new Error('No such gravity.');
    state.gravity = setup.gravity;
  }
  if (setup.payout !== undefined && setup.payout !== 1) {
    if (!PAYOUTS.includes(setup.payout)) throw new Error('No such payout.');
    state.payout = setup.payout;
  }
  if (setup.teams) {
    if (setup.teams.length !== seats || setup.teams.some((t) => t !== 0 && t !== 1) || !setup.teams.includes(0) || !setup.teams.includes(1)) throw new Error('Two teams, each with at least one player.');
    state.teams = [...setup.teams];
  }
  // One team on each side of the map; which one is drawn from the seed.
  const west = hash3(seed, 3, 10) % 2;
  const starts = startsFor(map, seats, state.teams !== undefined);
  const extra = extraFor(map, seats, state.teams?.filter((t) => t === west).length, state.live);
  // Who starts where is drawn from the seed.
  const order = Array.from({ length: seats }, (_, i) => i);
  const rng = makeRng(hash3(seed, 3, 9));
  for (let i = seats - 1; i > 0; i--) {
    const k = rngRange(rng, 0, i);
    [order[i], order[k]] = [order[k]!, order[i]!];
  }
  if (state.teams) {
    // Within a team it stays as drawn.
    const drawn = [...order];
    Array.from({ length: seats }, (_, seat) => seat)
      .sort((a, b) => Number(state.teams![a] !== west) - Number(state.teams![b] !== west) || drawn[a]! - drawn[b]!)
      .forEach((seat, i) => { order[seat] = i; });
  }
  const ground = groundOf(state);
  const placed: Placed[] = [];
  for (let seat = 0; seat < seats; seat++) {
    const sx = starts[order[seat]! * 2]!;
    const sy = starts[order[seat]! * 2 + 1]!;
    // The first gun looks up and toward the middle, from where it can turn to the level and to straight up.
    const rig = startingRig(seat, sx < map.w / 2 ? 40 : 140);
    rig.credits = setup.startCredits === undefined ? START_CREDITS + extra[order[seat]!]! : Math.max(0, Math.round(setup.startCredits));
    if (setup.startCredits === undefined && extra[order[seat]!]! > 0) rig.extra = extra[order[seat]!]!;
    const shape = shapeOf(rig);
    const floor = surfaceBelow(ground, sx, sy);
    const at = findPlace(ground, shape, sx, (floor < 0 ? sy : floor) - shape.bottom, placed);
    rig.x = at?.x ?? Math.round(sx);
    rig.y = at?.y ?? Math.round(sy);
    placed.push({ x: rig.x, y: rig.y, shape });
    state.rigs.push(rig);
  }
  state.known = state.rigs.map(() => state.rigs.map(() => null));
  state.crates = dropCrates(state);
  return state;
}

/** Crates lie spread over the map where a rig can stand, not beside anybody's start. */
function dropCrates(state: MatchState): Crate[] {
  const map = mapById(state.map);
  const ground = groundOf(state);
  const rng = makeRng(hash3(state.seed, 29, 4));
  const crate = shapeOf({ ...startingRig(0, 0), beams: [], parts: [] });
  const out: Crate[] = [];
  const most = CRATES + state.rigs.length;
  for (let i = 0; i < most; i++) {
    // One in each of as many strips of the map, so they do not all lie together.
    for (let k = 0; k < 12; k++) {
      const x = Math.round((map.w * (i + 0.1 + 0.8 * (rngRange(rng, 0, 1000) / 1000))) / most);
      const top = surfaceBelow(ground, x, rngRange(rng, 0, Math.round(map.h * 0.7)));
      const at = top < 0 ? null : findPlace(ground, crate, x, top - crate.bottom, []);
      if (!at || Math.abs(at.x - x) > 150 || state.rigs.some((r) => Math.abs(r.x - at.x) < 400 && Math.abs(r.y - at.y) < 300)) continue;
      out.push({ x: at.x, y: at.y, worth: whole(CRATE_WORTH * (state.payout ?? 1)) });
      break;
    }
  }
  return out;
}

/** Crates fall with the ground under them; those that find none, or lie outside the coming safe area, are gone. */
function settleCrates(next: MatchState, crates: readonly Crate[]): Crate[] {
  const ground = groundOf(next);
  const out: Crate[] = [];
  for (const k of crates) {
    const top = surfaceBelow(ground, k.x, k.y);
    if (top >= 0 && inside(next.ruin.next, k.x, top - 20)) out.push({ ...k, y: Math.round(Math.max(k.y, top - 24)) + 0 });
  }
  return out;
}

/** How much of its savings a rig keeps after a round. Extra money of a poor start does not count toward the limit until the end of round 3. */
function carryOf(rig: Rig, round: number, base: number): number {
  return CARRY_ROUNDS * base + (round <= EXTRA_ROUNDS ? rig.extra ?? 0 : 0);
}

/** What everybody gets after a round. The pay for damage, the extra for the weak, the upkeep and the limit of the savings are shares of it. */
export function roundPay(state: Pick<MatchState, 'round' | 'payout'>): number {
  return whole((INCOME_START + INCOME_STEP * (state.round - 1)) * (state.payout ?? 1));
}

export interface Income {
  /** Everybody gets this after the round. */
  base: number;
  /** Extra for a rig that is worth little beside the others (above 0), or the upkeep of the heaviest (below 0). */
  balance: number;
  /** At most this much of the unspent money is kept. */
  carry: number;
}

/** What a seat earns after the coming battle if every rig stays as it is; damage done and scrap come on top. */
export function incomeForecast(state: MatchState, seat: number): Income {
  const base = roundPay(state);
  const up = state.rigs.filter((r) => r.alive);
  const mine = state.rigs[seat]!;
  let sum = 0;
  for (const r of up) sum += rigWorth(r);
  const mean = sum / Math.max(1, up.length);
  const share = mean > 0 ? rigWorth(mine) / mean : 1;
  let balance = 0;
  if (share < 1) balance = Math.round(base * UNDERDOG * Math.min(1, (1 - share) / 0.8));
  else if (share > 1.15) balance = whole(-base * UPKEEP * Math.min(1, (share - 1.15) / 1));
  return { base, balance, carry: carryOf(mine, state.round, base) };
}

const HOW = { [LOST.SHOT]: 'shot', [LOST.CRASH]: 'crash', [LOST.RUIN]: 'ruin', [LOST.FALL]: 'fall' } as const;

/** Repair bays that came through mend what is near them. */
function repairBays(rig: Rig): void {
  const bays = rig.parts.filter((p) => p.kind === 'repair');
  const near = (at: JointKey, x: number, y: number): boolean => {
    const dx = jointX(at) * GRID - x;
    const dy = jointY(at) * GRID - y;
    return dx * dx + dy * dy <= REPAIR_R * REPAIR_R;
  };
  for (const bay of bays) {
    for (const b of rig.beams) {
      const x = ((jointX(b.a) + jointX(b.b)) * GRID) / 2;
      const y = ((jointY(b.a) + jointY(b.b)) * GRID) / 2;
      // (New charges for reactive plate have to be paid for.)
      const least = b.mat === 'reactive' && b.wear >= REACTIVE_SPENT ? REACTIVE_SPENT : 0;
      if (b.wear > 0 && near(bay.at, x, y)) b.wear = milli(Math.max(least, b.wear - REPAIR_WEAR));
    }
    for (const p of rig.parts) if (p.wear > 0 && near(bay.at, jointX(p.at) * GRID, jointY(p.at) * GRID)) p.wear = milli(Math.max(0, p.wear - REPAIR_WEAR));
  }
}

/** Higher is better; compared in this order when the last round is over: Core, rig, damage. */
function standingOf(r: Rig): [number, number, number] {
  return [r.core, rigWorth(r), r.damageDealt];
}
function compare(a: Rig, b: Rig): number {
  const x = standingOf(a);
  const y = standingOf(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i]! - x[i]!;
  return 0;
}

/** Clean-up after a battle, money, the next safe area, the winner: the planning phase of the next round. */
export function finishCombat(c: Combat): MatchState {
  const { before, world: w } = c;
  if (before.mission !== undefined) return finishTry(c);
  const map = mapById(before.map);
  const round = before.round;
  // Whatever the ruin still had to do in this round is done now, also if the battle was over early.
  if (before.ruin.kind === 'crumble') crumbleTo(c, before.ruin.next.left, before.ruin.next.right);

  const next = JSON.parse(JSON.stringify(before)) as MatchState;
  next.round = round + 1;
  next.wind = windFor(before.seed, round + 1);
  next.ruin = ruinFor(map, round + 1);
  next.carves = before.carves.concat(w.newCarves.map((h) => ({ ...h })));
  keepGround(next, w.terrain!);

  const base = roundPay(before);
  const times = before.payout ?? 1;
  const outcomes: (RigOutcome | null)[] = [];
  next.rigs = before.rigs.map((old, seat) => {
    const built = c.rigs[seat];
    if (!built) { outcomes.push(null); return next.rigs[seat]!; }
    const o = rigOutcome(w, c.rigOf[seat]!, built);
    outcomes.push(o);
    const rig: Rig = { ...built, x: whole(o.x), y: whole(o.y), damageDealt: whole(old.damageDealt + o.dealt) };
    if (!o.alive) {
      const r = c.rigOf[seat]!;
      if (w.rigLost[r] === LOST.FALL && round <= HAUL_ROUNDS && built.core > HAUL_COST) {
        // Nobody is out this early for one wrong turn: back up it goes, as it was built.
        Object.assign(rig, { x: built.x, y: built.y, core: milli(built.core - HAUL_COST), winched: true });
        // What it earned before it fell is its own.
        pay(rig, built.credits, carryOf(built, round, base), base, o.dealt * times, 0, c.found[seat]!);
        return rig;
      }
      const by = w.rigLostBy[r]!;
      knockOut(rig, round, HOW[w.rigLost[r] as 1 | 2 | 3 | 4], by < 0 ? -1 : w.rigSeat[by]!);
      return rig;
    }
    delete rig.winched;
    rig.core = Math.max(0.001, milli(o.core));
    rig.beams = o.beams;
    rig.parts = o.parts;
    // Scrap for what was lost, pay for damage done, and only so much of the savings is kept.
    const lost = Math.max(0, rigWorth({ ...rig, beams: built.beams, parts: built.parts }) - rigWorth(rig));
    pay(rig, built.credits, carryOf(built, round, base), base, o.dealt * times, whole(lost * SALVAGE), c.found[seat]!);
    repairBays(rig);
    return rig;
  });
  jackUp(next, c);
  const alive = next.rigs.filter((r) => r.alive);
  const extra = alive.map((r) => {
    const f = incomeForecast({ ...next, round }, r.seat);
    return f.balance;
  });
  alive.forEach((r, i) => {
    r.credits = Math.max(0, r.credits + extra[i]!);
    if (r.earned) r.earned.balance = extra[i]!;
  });
  next.crates = settleCrates(next, c.crates);
  next.known = knownAfter(next, c.known);
  next.heard = heardAfter(next, c);
  decide(next, c);
  return next;
}

/** After a try at a mission everything is as it was before, but for the count of tries and what came of this one. */
function finishTry(c: Combat): MatchState {
  const next = JSON.parse(JSON.stringify(c.before)) as MatchState;
  next.round = c.before.round + 1;
  // (A rehearsal of the rig alone is no try.)
  if (c.mission) next.last = missionResult(c);
  return next;
}

/** What a rig gets after a battle, and what it keeps of its savings. `dealt`: the damage it did, times the payout of the match. */
function pay(rig: Rig, saved: number, carry: number, base: number, dealt: number, scrap: number, crates: number): void {
  const damage = whole(Math.min(DAMAGE_PAY_MAX * base, DAMAGE_PAY * dealt));
  rig.earned = { base, balance: 0, damage, scrap, crates };
  rig.credits = Math.min(saved, carry) + base + damage + scrap + crates;
}

function knockOut(rig: Rig, round: number, how: NonNullable<Rig['out']>['how'], by: number): void {
  rig.alive = false;
  rig.core = 0;
  rig.beams = [];
  rig.parts = [];
  rig.outRound = round;
  rig.out = { how, by };
  delete rig.earned;
  delete rig.winched;
}

/** Stands every rig upright near where its Core came to rest. The lowest goes first; the rest make room. */
function jackUp(next: MatchState, c: Combat): void {
  const ground = groundOf(next);
  const ruin: Ruin = next.ruin;
  const order = next.rigs.filter((r) => r.alive).sort((a, b) => b.y - a.y || a.seat - b.seat);
  const placed: Placed[] = [];
  for (const rig of order) {
    const shape = shapeOf(rig);
    const pulled = c.lostAt[rig.seat]! >= 0 ? null : winch(next, ground, rig, shape, placed, c);
    if (pulled) {
      rig.x = pulled.x;
      rig.y = pulled.y;
      rig.winched = true;
      placed.push({ x: rig.x, y: rig.y, shape });
      continue;
    }
    // Nobody is carried into the safe area, or out of it.
    const now = inside(ruin, rig.x, rig.y);
    const then = inside(ruin.next, rig.x, rig.y);
    const at = findPlace(ground, shape, rig.x, rig.y, placed, (x, y) => inside(ruin, x, y) === now && inside(ruin.next, x, y) === then)
      ?? (now ? findPlace(ground, shape, rig.x, rig.y, placed) : null);
    if (!at) {
      // Outside, over nothing: the ground there is gone, and so is the rig.
      knockOut(rig, next.round - 1, 'fall', -1);
      continue;
    }
    rig.x = at.x;
    rig.y = at.y;
    placed.push({ x: rig.x, y: rig.y, shape });
  }
}

/** For a rig that drove and got nowhere: a place a little further on the way it drove, over the edge that held it. */
function winch(next: MatchState, ground: Terrain, rig: Rig, shape: Shape, placed: readonly Placed[], c: Combat): { x: number; y: number } | null {
  const from = c.rigs[rig.seat]!;
  const run = c.runs.find((r) => r.seat === rig.seat);
  if (!run) return null;
  let way = 0;
  let dir = 0;
  if (next.live) { way = run.drove; dir = run.droveTo; }
  else for (const o of run.orders) if (o.t === 'drive') { way += o.len; dir += o.len * o.dir; }
  if (way < WINCH_TICKS || dir === 0 || Math.abs(rig.y - from.y) > WINCH_UP) return null;
  const bothWays = Math.abs(dir) < way;
  dir = dir > 0 ? 1 : -1;
  const got = (rig.x - from.x) * dir;
  // Whoever drove both ways went out and came back, unless it was never far from its start.
  if ((bothWays ? run.furthest : got) >= WINCH_STUCK) return null;
  // Whoever drove one way only and is behind its start has slid back into its hole: on from the start, or it
  // would slide back the same way every round. Everybody else goes on from where they stand.
  const { x: x0, y: y0 } = !bothWays && got < 0 ? from : rig;
  // Rather a good bit than a step; the smaller steps last.
  for (const [near, far] of [[120, WINCH_FAR], [60, 120]] as const) {
    for (let dx = near; dx <= far; dx += 20) {
      const x = x0 + dir * dx;
      for (let y = y0 - WINCH_UP; y <= y0; y += 40) {
        if (solidAt(ground, x, y)) continue;
        const top = surfaceBelow(ground, x, y);
        if (top < 0 || top > y0 + 120) break;
        const at = findPlace(ground, shape, x, top - shape.bottom, placed);
        if (at && Math.abs(at.x - x) < 60 && at.y > y0 - WINCH_UP - 60 && at.y < y0 + 60) return at;
      }
    }
  }
  return null;
}

/** Whether it is over, and who has won: the last side with a Core. Without teams everybody is a side. */
function decide(next: MatchState, c: Combat): void {
  const alive = next.rigs.filter((r) => r.alive);
  const sides = [...new Set(alive.map((r) => teamOf(next, r.seat)))];
  /** The better placed of a side first; those who are out last. */
  const placed = (l: readonly Rig[]): Rig[] => [...l].sort((a, b) => Number(b.alive) - Number(a.alive) || compare(a, b) || a.seat - b.seat);
  const win = (side: number): void => {
    next.over = true;
    if (next.teams) next.winnerTeam = side;
    next.winner = side < 0 ? -1 : placed(next.rigs.filter((r) => teamOf(next, r.seat) === side))[0]!.seat;
  };
  if (sides.length === 1) win(sides[0]!);
  else if (sides.length === 0) {
    // All went in the same battle: the last Core standing was the last one to fall.
    const when = c.lostAt.map((t, seat) => (c.rigs[seat] ? (t < 0 ? c.tick + 1 : t) : -1));
    const last = Math.max(...when);
    const by = [...new Set(when.flatMap((t, seat) => (t === last ? [teamOf(next, seat)] : [])))];
    win(by.length === 1 ? by[0]! : -1);
    // (Of a team the one who fell last, not the one who did best.)
    if (next.winner >= 0) next.winner = when.indexOf(last);
  } else if (next.round > LAST_ROUND) {
    const sums = sides.map((side) => {
      const own = alive.filter((r) => teamOf(next, r.seat) === side).map(standingOf);
      return { side, of: [0, 1, 2].map((i) => own.reduce((n, x) => n + x[i]!, 0)) };
    });
    // (A Core is a number of thousandths: added up as such, so the order of adding does not matter.)
    for (const s of sums) s.of[0] = whole(s.of[0]! * 1000);
    sums.sort((p, q) => q.of[0]! - p.of[0]! || q.of[1]! - p.of[1]! || q.of[2]! - p.of[2]! || p.side - q.side);
    const [p, q] = [sums[0]!, sums[1]!];
    win(p.of.every((x, i) => x === q.of[i]) ? -1 : p.side);
  }
}

// ---------------------------------------------------------------------------------------------

const box = new Float64Array(1);
function num(h: Hasher, x: number): void {
  box[0] = x;
  hashArray(h, box, 8);
}
function text(h: Hasher, s: string): void {
  hashInt(h, s.length);
  for (let i = 0; i < s.length; i++) hashInt(h, s.charCodeAt(i));
}

/** A hash of every field, in a fixed order (never the order in which an object happens to hold them). */
export function hashState(s: MatchState): string {
  const h = makeHasher();
  text(h, s.map);
  text(h, s.ruin.kind);
  for (const x of [s.seed, s.round, s.over ? 1 : 0, s.winner, s.wind]) num(h, x);
  for (const x of [s.ruin.left, s.ruin.right, s.ruin.floor, s.ruin.next.left, s.ruin.next.right, s.ruin.next.floor]) num(h, x);
  num(h, s.rigs.length);
  for (const r of s.rigs) {
    for (const x of [r.seat, r.alive ? 1 : 0, r.x, r.y, r.core, r.credits, r.outRound, r.damageDealt, r.winched ? 1 : 0, r.out ? r.out.by : -2, r.extra ?? 0]) num(h, x);
    if (r.out) text(h, r.out.how);
    for (const x of r.earned ? [r.earned.base, r.earned.balance, r.earned.damage, r.earned.scrap, r.earned.crates] : [-1]) num(h, x);
    // (Only if there: a rig without them has the hash it always had.)
    if (r.gear) text(h, r.gear);
    if (r.engine) { text(h, 'engine'); num(h, r.engine); }
    if (r.tread) { text(h, 'tread'); num(h, r.tread); }
    if (r.ballast) { text(h, 'ballast'); num(h, r.ballast); }
    num(h, r.beams.length);
    for (const b of r.beams) { num(h, b.a); num(h, b.b); text(h, b.mat); num(h, b.wear); if (b.line) { text(h, 'line'); num(h, b.line[0]); num(h, b.line[1]); } }
    num(h, r.parts.length);
    for (const p of r.parts) { num(h, p.at); text(h, p.kind); num(h, p.facing); num(h, p.wear); }
  }
  for (const row of s.known ?? []) for (const k of row) for (const x of k ? [k.x, k.y, k.round] : [-1]) num(h, x);
  for (const row of s.heard ?? []) { num(h, row.length); for (const k of row) { num(h, k.dir); num(h, k.up); num(h, k.far); } }
  num(h, s.crates?.length ?? -1);
  for (const k of s.crates ?? []) { num(h, k.x); num(h, k.y); num(h, k.worth); }
  // (Only if there: a match without them has the hash it always had.)
  if (s.teams) { for (const t of s.teams) num(h, t); num(h, s.winnerTeam ?? -2); }
  if (s.live) num(h, 1);
  if (s.gravity) { text(h, 'gravity'); text(h, s.gravity); }
  if (s.payout !== undefined) { text(h, 'payout'); num(h, s.payout); }
  if (s.mission !== undefined) {
    text(h, s.mission);
    const { last } = s;
    if (last) {
      text(h, last.why ?? '');
      for (const x of [last.won ? 1 : 0, last.ticks, last.spent, ...last.cogs.map(Number), last.got.length]) num(h, x);
      for (const id of last.got) text(h, id);
    }
  }
  num(h, s.carves.length);
  for (const c of s.carves) { text(h, c.shape); for (const x of [c.x, c.y, c.r, c.x2, c.y2, c.n]) num(h, x); }
  return hashHex(h);
}
