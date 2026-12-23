// A simple computer player: keeps a sound rig, adds braced beams and guns from a fixed drawing, stays
// out of the ruin, and shoots at whoever is easiest to reach, with some error. It uses only what a
// player can see and do: `whereabouts` for the others, `Draft` for building, rehearsals for driving, shell
// paths for aiming. If it knows of nobody, it goes for crates and the middle of the map until it does.
// The same state gives the same plan.

import {
  COMBAT_TICKS, Draft, GRAVITY, GRID, PARTS, SHELLS, WHEEL_SPEED, WINCH_STUCK, WINCH_TICKS, checkPlan, coreMendCost, fuelLeft, groundOf, jointKey, jointX, jointY, mendOps, partIndex,
  rehearseSteps, runSteps, shellIndex, shellPath, standUpSteps, turnBetween, whereabouts, wholeAngle,
} from '../sim/index';
import type { BuildOp, MatchState, MaterialId, Order, Part, PartId, Plan, Rehearsal, Rig } from '../sim/index';
import { atan2Deg, cosDeg, hash3, makeRng, rngFloat, rngRange, sinDeg } from '../sim/fixed';
import type { Rng } from '../sim/fixed';

export type SimpleLevel = 'easy' | 'medium' | 'hard';

interface Skill {
  /** Largest error of an aim: degrees, and hundredths of the power. */
  angle: number;
  power: number;
  /** Guns it wants at most. */
  guns: number;
}
const SKILLS: Readonly<Record<SimpleLevel, Skill>> = {
  easy: { angle: 4, power: 6, guns: 6 },
  medium: { angle: 2, power: 3, guns: 10 },
  hard: { angle: 1, power: 1, guns: 14 },
};

// --- the drawing ------------------------------------------------------------------------------
// What the rig should grow into, most important first: beams for both sides (x is mirrored), and
// places for guns. Whatever is missing is built (again) as money allows.
type Wish = { beam: readonly [number, number, number, number, MaterialId] } | { wheel: readonly [number, number] } | { gun: readonly [number, number] } | { extra: readonly [number, number, PartId] };
const beam = (ax: number, ay: number, bx: number, by: number, mat: MaterialId = 'steel'): Wish => ({ beam: [ax, ay, bx, by, mat] });

const DRAWING: readonly Wish[] = [
  // The starting rig.
  beam(2, 2, 4, 3), beam(2, 0, 4, 3), beam(2, 0, 4, -1), beam(2, -2, 4, -1), { wheel: [4, 3] },
  beam(2, -2, 2, -4), beam(0, -2, 2, -4), beam(0, -2, 0, -5), beam(2, -4, 0, -5, 'plate'), { gun: [0, -5] },
  beam(4, -1, 4, 3, 'plate'), beam(4, -1, 2, -4, 'plate'),
  // A platform above the roof.
  beam(2, -4, 3, -8), beam(0, -5, 3, -8), beam(-3, -8, 3, -8), { gun: [3, -8] },
  // A wide stance, with guns on its shoulders.
  beam(4, 3, 8, 3), beam(4, -1, 8, 3), { wheel: [8, 3] }, { gun: [-3, -8] },
  beam(4, -1, 7, -4), beam(2, -4, 7, -4), beam(7, -4, 8, 3), { gun: [7, -4] }, { gun: [-7, -4] },
  { extra: [0, -2, 'flak'] },
  // More cover on the outside.
  beam(4, -1, 8, 0), beam(8, 0, 8, 3, 'plate'), beam(8, 0, 7, -4, 'plate'),
  beam(7, -4, 5, -6), beam(5, -6, 2, -4), beam(5, -6, 3, -8, 'plate'),
  // One storey more.
  beam(3, -8, 3, -12), beam(-3, -8, 3, -12), beam(-3, -12, 3, -12), { gun: [3, -12] }, { gun: [-3, -12] },
  beam(3, -8, 7, -9), beam(7, -4, 7, -9), beam(3, -12, 7, -9), { gun: [7, -9] }, { gun: [-7, -9] },
  // An outer wall.
  beam(8, 3, 11, 0), beam(8, 0, 11, 0), beam(11, 0, 10, -4, 'plate'), beam(7, -4, 10, -4), beam(8, 0, 10, -4), beam(10, -4, 7, -9), { gun: [10, -4] }, { gun: [-10, -4] },
  // A third storey and a wider roof.
  beam(3, -12, 3, -16), beam(-3, -12, 3, -16), beam(-3, -16, 3, -16), beam(7, -9, 8, -13), beam(3, -12, 8, -13), beam(3, -16, 8, -13), { gun: [3, -16] }, { gun: [-3, -16] },
  beam(10, -4, 12, -8), beam(7, -9, 12, -8), beam(8, -13, 12, -8), { gun: [8, -13] }, { gun: [-8, -13] },
  // Plate over whatever faces outward.
  beam(11, 0, 14, -2, 'plate'), beam(10, -4, 14, -2), beam(14, -2, 13, -5, 'plate'), beam(10, -4, 13, -5), beam(13, -5, 12, -8, 'plate'), beam(8, 3, 11, 3), beam(11, 0, 11, 3, 'plate'), { wheel: [11, 3] },
  beam(12, -8, 10, -10, 'plate'), beam(10, -10, 8, -13, 'plate'), beam(8, -13, 5, -15, 'plate'), beam(5, -15, 3, -16, 'plate'),
];

const WEAPONS: readonly PartId[] = ['cannon', 'scatter', 'mortar', 'drill', 'cluster', 'railgun', 'howitzer', 'emp'];

function build(state: MatchState, seat: number, skill: Skill, rng: Rng): { draft: Draft; ops: BuildOp[] } {
  const draft = new Draft(state.rigs[seat]!, state.round);
  const ops: BuildOp[] = [];
  const add = (op: BuildOp): string => {
    const no = draft.try(op);
    if (!no) ops.push(op);
    return no ? no.code : '';
  };
  const core = coreMendCost(draft.rig);
  if (draft.rig.core < 0.75 && core > 0) add({ t: 'mendCore' });
  for (const op of mendOps(draft.rig, 0.15)) add(op);

  const middle = turnToEnemies(state, seat);
  for (const wish of DRAWING) {
    let short = false;
    if ('beam' in wish) {
      const [ax, ay, bx, by, mat] = wish.beam;
      for (const s of ax === 0 && bx === 0 ? [1] : ax === -bx && ay === by ? [1] : [1, -1]) {
        if (add({ t: 'beam', a: jointKey(ax * s, ay), b: jointKey(bx * s, by), mat }) === 'MONEY') short = true;
      }
    } else if ('wheel' in wish) {
      for (const s of [1, -1]) if (add({ t: 'part', at: jointKey(wish.wheel[0] * s, wish.wheel[1]), kind: 'wheel', facing: 0 }) === 'MONEY') short = true;
    } else if ('gun' in wish) {
      const at = jointKey(wish.gun[0], wish.gun[1]);
      if (draft.partAt(at) || guns(draft.rig).length >= skill.guns) continue;
      const kind = choose(state, rng, draft.rig.credits);
      if (!kind) break;
      if (add({ t: 'part', at, kind, facing: facingFor(kind, middle) }) === 'MONEY') short = true;
    } else {
      const [x, y, kind] = wish.extra;
      if (rngFloat(rng) < 0.5 && !draft.partAt(jointKey(x, y))) add({ t: 'part', at: jointKey(x, y), kind, facing: 90 });
    }
    if (short) break;
  }
  return { draft, ops };
}

const guns = (rig: Rig): Rig['parts'] => rig.parts.filter((p) => PARTS[partIndex(p.kind)]!.shell !== undefined);

/** A weapon it can pay for, the newer ones more often. */
function choose(state: MatchState, rng: Rng, credits: number): PartId | null {
  const can = WEAPONS.filter((k) => PARTS[partIndex(k)]!.from <= state.round && PARTS[partIndex(k)]!.price <= credits);
  if (can.length === 0) return null;
  let sum = 0;
  const weight = (k: PartId): number => (k === 'emp' ? 0.4 : k === 'scatter' ? 0.7 : 1);
  for (const k of can) sum += weight(k);
  let at = rngFloat(rng) * sum;
  for (const k of can) {
    at -= weight(k);
    if (at < 0) return k;
  }
  return can[can.length - 1]!;
}

/** 1 if the enemies are mostly to the right, -1 to the left. */
function turnToEnemies(state: MatchState, seat: number): 1 | -1 {
  const me = state.rigs[seat]!;
  const x = nearestFoes(state, seat)[0]?.x ?? (state.ruin.next.left + state.ruin.next.right) / 2;
  return x >= me.x ? 1 : -1;
}
function facingFor(kind: PartId, side: 1 | -1): number {
  const up = kind === 'mortar' ? 60 : kind === 'railgun' ? 10 : 40;
  return side > 0 ? up : 180 - up;
}

interface Foe {
  seat: number;
  x: number;
  y: number;
  /** Its Core, if the bot sees it. */
  core: number;
  now: boolean;
}

/** The others it knows of, those it sees first, then the nearest. */
function nearestFoes(state: MatchState, seat: number): Foe[] {
  const me = state.rigs[seat]!;
  const far = (r: { x: number; y: number }): number => (r.x - me.x) * (r.x - me.x) + (r.y - me.y) * (r.y - me.y);
  return whereabouts(state, seat)
    .map((k) => ({ seat: k.seat, x: k.x, y: k.y, now: k.now, core: k.now ? state.rigs[k.seat]!.core : 1 }))
    .sort((a, b) => Number(b.now) - Number(a.now) || far(a) - far(b) || a.seat - b.seat);
}

/** Where to look if it knows of nobody, best first: a crate close by, the middle, then up and down the map. */
function explore(state: MatchState, rig: Rig): number[] {
  const { left, right } = state.ruin.next;
  const goals: number[] = [];
  for (const k of state.crates ?? []) {
    const far = Math.abs(k.x - rig.x);
    if (far > 40 && far < 900 && Math.abs(k.y - rig.y) < 250 && k.x > left + MARGIN && k.x < right - MARGIN) goals.push(k.x);
  }
  goals.sort((p, q) => Math.abs(p - rig.x) - Math.abs(q - rig.x));
  const middle = (left + right) / 2;
  // In the first rounds it waits there; later it goes looking.
  if (state.round <= 3 || Math.abs(rig.x - middle) > (right - left) / 8) goals.push(middle);
  const first = hash3(state.seed, rig.seat, 300 + (state.round >> 1)) % 2 === 0 ? 0.2 : 0.8;
  goals.push(left + (right - left) * first, left + (right - left) * (1 - first));
  return goals;
}

// --- moving -----------------------------------------------------------------------------------

interface Move {
  orders: Order[];
  /** The tick from which the rig stands still again, and where. */
  still: number;
  x: number;
  y: number;
}

const MARGIN = 130;

/** How badly a place is outside the coming safe area: 0 inside it, more the further out. */
function outside(state: MatchState, x: number, y: number): number {
  const n = state.ruin.next;
  const side = Math.max(0, n.left + MARGIN - x, x - (n.right - MARGIN));
  return side + Math.max(0, y - (n.floor - MARGIN)) * 2;
}

/** Tries a few ways to go in a rehearsal and takes the one that gets furthest for the least harm. */
function* move(state: MatchState, seat: number, ops: BuildOp[], rig: Rig, rng: Rng, inRange: boolean): Generator<void, Move> {
  const stay: Move = { orders: [], still: 0, x: rig.x, y: rig.y };
  const bad = outside(state, rig.x, rig.y);
  const foe = nearestFoes(state, seat)[0];
  if (bad === 0 && inRange && rngFloat(rng) < 0.75) return stay;
  const middle = (state.ruin.next.left + state.ruin.next.right) / 2;
  // If there is no way to the first goal, it tries the next one.
  let goals = [middle];
  if (bad === 0 && !foe) goals = explore(state, rig);
  else if (bad === 0 && foe) {
    // Right above or below somebody and no shot at them: to one side, for another angle or another way down.
    const side = middle >= rig.x ? 800 : -800;
    goals = inRange || Math.abs(foe.x - rig.x) > 450 ? [foe.x, middle] : [rig.x + side, rig.x - side];
  }
  for (const goal of goals) {
    if (Math.abs(goal - rig.x) < 50) continue;
    const found = yield* go(state, seat, ops, rig, rng, inRange, goal, stay);
    if (found !== stay) return found;
    if (inRange && bad === 0) break;
  }
  return stay;
}

/** One way to go: drive this long, and on the way perhaps hop and turn the rig back onto its wheels. */
interface Way { len: number; extra: Order[]; depth: number }



/** What goes wrong first on a way: it lies on its side, falls over an edge, or stands before a wall. */
function trouble(run: Rehearsal, from: number, len: number): { kind: 'side' | 'edge' | 'wall'; at: number } | null {
  const end = Math.min(run.ticks, len + 240);
  for (let t = Math.max(60, from); t + 30 <= end; t += 10) {
    if (Math.abs(run.tilt[t]!) > 60 && Math.abs(run.tilt[t + 30]!) > 60) return { kind: 'side', at: t + 30 };
    if (run.y[t + 30]! - run.y[t]! > 90) return { kind: 'edge', at: t };
    if (t > 110 && t + 60 < len && Math.abs(run.x[t + 60]! - run.x[t]!) < 12) return { kind: 'wall', at: t };
  }
  return null;
}

/**
 * The best way toward `goal` (an x), or `stay` if every way is worse than that. It starts by simply
 * driving there, looks at what goes wrong in the rehearsal, and tries again with an order against that.
 */
function* go(state: MatchState, seat: number, ops: BuildOp[], rig: Rig, rng: Rng, inRange: boolean, goal: number, stay: Move): Generator<void, Move> {
  const bad = outside(state, rig.x, rig.y);
  const dir: -1 | 1 = goal >= rig.x ? 1 : -1;
  // Far from everybody it drives nearly the whole battle; with somebody in reach it only shifts a little.
  const away = Math.abs(goal - rig.x);
  const time = Math.round((away / WHEEL_SPEED) * 60) + 60;
  const most = inRange && bad === 0 ? rngRange(rng, 60, 240) : Math.max(120, Math.min(time, 1000));
  let best = stay;
  // The later the round, the more it risks to get at somebody.
  const dare = Math.max(3, 12 - state.round);
  let bestScore = bad * 3 + (bad === 0 && inRange ? 0 : 30 + 20 * state.round);
  const ways: Way[] = [{ len: most, extra: [], depth: 0 }];
  for (let i = 0; i < ways.length && i < 6; i++) {
    const { len, extra, depth } = ways[i]!;
    const orders: Order[] = [{ t: 'drive', at: 40, len, dir }, ...extra];
    // Until it lies still, however long it rolls.
    const run = yield* rehearseSteps(state, seat, { build: ops, orders: [...orders, { t: 'brace', at: len + 60, len: 60 }] }, Math.min(COMBAT_TICKS, len + 420));
    if (!run) continue;
    const end = run.ticks;
    const x = run.x[end]!;
    const y = run.y[end]!;
    const rolls = Math.abs(x - run.x[Math.max(0, end - 1)]!) + Math.abs(y - run.y[Math.max(0, end - 1)]!) > 1;
    const deep = y - rig.y;
    if (run.alive && !run.coreOut && !rolls && deep <= 700) {
      const harm = run.broken * dare + Math.max(0, deep - 250) * 0.3 + (Math.abs(run.tilt[end]!) > 45 ? 60 : 0);
      const way = away - Math.abs(goal - x);
      // Before a wall that nothing gets over the winch helps, which is better than nothing.
      const gain = way < WINCH_STUCK && len >= WINCH_TICKS && away > 300 ? 200 : way;
      const score = outside(state, x, y) * 3 + harm - (inRange && bad === 0 ? 0 : 0.2 * gain);
      if (score < bestScore) {
        best = { orders, still: Math.min(COMBAT_TICKS - 60, Math.max(len + 60, end - 60)), x, y };
        bestScore = score;
      }
      // Good enough: most of the way, in one piece.
      if (harm < 15 && way > Math.min(away, (most * WHEEL_SPEED) / 60) * 0.7) break;
    }
    if (depth >= 3) continue;
    const last = extra.at(-1);
    const what = trouble(run, last ? last.at + ('len' in last ? last.len : 60) : 0, len);
    if (!what) continue;
    const add = (o: Order): void => {
      const list = [...extra, o];
      if (fuelLeft(run.rig, list) >= 0) ways.push({ len, extra: list, depth: depth + 1 });
    };
    const hopped = extra.some((o) => o.t === 'hop');
    if (what.kind === 'side') {
      const stand = yield* standUpSteps(state, seat, { build: ops, orders }, what.at, run);
      if (stand) add(stand);
    } else if (!hopped) {
      // Over a gap it leaps flat, at a wall steeply; it leaves a little fuel to right itself.
      for (const steep of what.kind === 'edge' ? [50, 65] : [75, 60]) add({ t: 'hop', at: Math.max(50, what.at - 20), angle: dir > 0 ? steep : 180 - steep, power: 70 });
    }
    // Or it stops before that.
    if (what.kind === 'edge' && what.at > 240) ways.push({ len: what.at - 100, extra: extra.filter((o) => o.at < what.at - 100), depth: 3 });
  }
  return best;
}

// --- shooting ---------------------------------------------------------------------------------

interface Shot { angle: number; power: number; ticks: number; miss: number }

/**
 * The angle and power that bring a shell nearest to a point. For every few degrees the power follows
 * from the flight under steady gravity and wind; then the real path is flown against the ground.
 */
function solve(state: MatchState, kind: PartId, x: number, y: number, facing: number, tx: number, ty: number): Shot | null {
  const row = PARTS[partIndex(kind)]!;
  const shell = shellIndex(row.shell!);
  const s = SHELLS[shell]!;
  const ground = groundOf(state);
  const dx = tx - x;
  const dy = ty - y;
  let best: Shot | null = null;
  let bestScore = Infinity;
  const consider = (angle: number, power: number): void => {
    const path = shellPath(ground, state.wind, shell, x + cosDeg(angle) * (row.r + 3), y - sinDeg(angle) * (row.r + 3), angle, power);
    let miss = Infinity;
    let at = 0;
    for (let i = 0; i < path.points.length; i += 2) {
      const d = (path.points[i]! - tx) * (path.points[i]! - tx) + (path.points[i + 1]! - ty) * (path.points[i + 1]! - ty);
      if (d < miss) { miss = d; at = i / 2; }
    }
    miss = Math.sqrt(miss);
    const score = miss + at * 0.15;
    if (score < bestScore) { bestScore = score; best = { angle, power, ticks: at, miss }; }
  };
  if (s.drop < 0.1) {
    const straight = atan2Deg(-dy, dx);
    if (Math.abs(turnBetween(facing, straight)) <= row.arc) consider(straight, 100);
    return best;
  }
  const ax = state.wind * s.drift;
  const ay = GRAVITY * s.drop;
  for (let turn = -row.arc; turn <= row.arc; turn += 6) {
    const angle = wholeAngle(facing + turn);
    const ux = cosDeg(angle);
    const uy = -sinDeg(angle);
    const t2 = (2 * (dx * uy - dy * ux)) / (ax * uy - ay * ux);
    if (!(t2 > 0)) continue;
    const time = Math.sqrt(t2);
    const power = ((((dx - (ax * t2) / 2) * ux + (dy - (ay * t2) / 2) * uy) / time) / s.speed) * 100;
    // A pellet does not fly for long.
    if (!(power >= 8 && power <= 100.5) || time * 60 > s.life) continue;
    consider(angle, Math.min(100, Math.round(power)));
  }
  return best;
}

interface Target { gun: Part; facing: number; shot: Shot }

/** For every gun that can reach someone from a place: the shot, and which way the gun has to face. */
function* targets(state: MatchState, seat: number, rig: Rig, x: number, y: number): Generator<void, Target[]> {
  const foes = nearestFoes(state, seat).slice(0, 3);
  const out: Target[] = [];
  for (const gun of guns(rig)) {
    const gx = x + jointX(gun.at) * GRID;
    const gy = y + jointY(gun.at) * GRID + 3;
    let best: Target | null = null;
    let bestScore = Infinity;
    for (const foe of foes) {
      const facing = gun.kind === 'railgun' ? atan2Deg(gy - foe.y, foe.x - gx) : facingFor(gun.kind, foe.x >= gx ? 1 : -1);
      yield;
      const shot = solve(state, gun.kind, gx, gy, facing, foe.x, foe.y - 10);
      // Rather someone whose Core is nearly gone, if the shot is as good.
      // and rather someone it sees than a place where someone was.
      const score = shot ? shot.miss + foe.core * 90 + (foe.now ? 0 : 200) : Infinity;
      if (!shot || score >= bestScore) continue;
      best = { gun, facing, shot };
      bestScore = score;
    }
    // A heavy shell that falls short still digs its way toward them.
    if (best && best.shot.miss <= (gun.kind === 'scatter' || gun.kind === 'emp' ? 120 : 900)) out.push(best);
  }
  return out;
}

/** Turns the guns and fires them as often as they load, each time a little off. */
function shoot(list: readonly Target[], draft: Draft, ops: BuildOp[], from: number, skill: Skill, rng: Rng): Order[] {
  const orders: Order[] = [];
  for (const { gun, facing, shot } of list) {
    const op: BuildOp = { t: 'part', at: gun.at, kind: gun.kind, facing };
    if (facing !== gun.facing && !draft.try(op)) ops.push(op);
    for (let t = from + rngRange(rng, 10, 70); t < COMBAT_TICKS - 60; t += PARTS[partIndex(gun.kind)]!.reload + rngRange(rng, 0, 30)) {
      const angle = wholeAngle(shot.angle + Math.round((rngFloat(rng) * 2 - 1) * skill.angle));
      const power = Math.max(1, Math.min(100, shot.power + Math.round((rngFloat(rng) * 2 - 1) * skill.power)));
      orders.push({ t: 'fire', at: t, part: gun.at, angle, power, ...(gun.kind === 'cluster' ? { fuse: Math.max(12, Math.round(shot.ticks * 0.75)) } : {}) });
    }
  }
  return orders;
}

/** A plan for the coming battle. Always legal; empty for a rig that is out. */
export function botPlan(state: MatchState, seat: number, level: SimpleLevel): Plan {
  return runSteps(planSteps(state, seat, level));
}

/** The same plan, worked out in steps of a few milliseconds, so that a page can do other things in between. */
export function* planSteps(state: MatchState, seat: number, level: SimpleLevel): Generator<void, Plan> {
  if (!state.rigs[seat]?.alive || state.over) return { build: [], orders: [] };
  const skill = SKILLS[level];
  const rng = makeRng(hash3(state.seed, state.round * 16 + seat, 1201));
  const { draft, ops } = build(state, seat, skill, rng);
  const rig = draft.rig;
  // Whether anyone can be hit from here decides if it stays.
  yield;
  let aims = yield* targets(state, seat, rig, rig.x, rig.y);
  const way = yield* move(state, seat, ops, rig, rng, aims.some((a) => a.shot.miss < 80));
  if (way.orders.length > 0) aims = yield* targets(state, seat, rig, way.x, way.y);
  yield;
  const orders = shoot(aims, draft, ops, way.still, skill, rng);
  const all: Order[] = [...way.orders, ...orders, { t: 'brace', at: way.still, len: COMBAT_TICKS }];
  for (const p of rig.parts) if (p.kind === 'flak') all.push({ t: 'guard', at: 60, len: 720, part: p.at });
  const checked = checkPlan(state, seat, { build: ops, orders: all });
  // Should the plan be refused after all (it never is in the tests), the rig at least stands there.
  return checked.ok ? checked.value : { build: [], orders: [] };
}

