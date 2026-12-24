// The computer players. Each seat has a character for the whole match (drawings.ts), builds by its drawing
// (builder.ts), looks for a good place and a way there (ways.ts), drives it in a rehearsal (pilot.ts) and shoots
// at whom it knows of (gunner.ts). It uses only what a player can see and do, and the same state gives the same plan.

import {
  COMBAT_TICKS, DOME_TICKS, FLAK_TICKS, GRID, HOP_FULL_MASS, MATERIALS, PARTS, checkPlan, cradleKeys, fuelLeft, groundOf, jointX, jointY, mapById, materialIndex, partIndex, allied,
  SHELLS, safeArea, shellIndex, shellPath, standing, whereabouts,
} from '../sim/index';
import type { BuildOp, MatchState, Order, Plan, Rig } from '../sim/index';
import { cosDeg, hash3, makeRng, rngFloat, rngRange, sinDeg } from '../sim/fixed';
import type { Rng } from '../sim/fixed';
import { shapeOf } from '../sim/place';
import type { Shape } from '../sim/place';
import { buildRig, isGun, restFacing } from './builder';
import type { Thrift } from './builder';
import { CHARACTERS, drawing } from './drawings';
import type { Character, Drawing } from './drawings';
import { meets, openLine, volley } from './gunner';
import type { Aimer, Foe, Pose } from './gunner';
import { RUN_UP, hopTo, ride } from './pilot';
import type { Ride } from './pilot';
import { HOP, floorsOf, nodeUnder, outlineOf, reachFrom, wayTo } from './ways';
import type { Legs, Reach, Way } from './ways';

export type BotLevel = 'easy' | 'medium' | 'hard';

interface Skill {
  thrift: Thrift;
  aim: Aimer;
  /** Work of the rehearsals: ticks times beams. */
  work: number;
  /** Ways it tries when the first turns out badly. */
  rides: number;
  balance: boolean;
  /** How likely it is to change its place although it could stay, and how much its choice of place is off. */
  dodge: number;
  whim: number;
  /** For how many rounds ahead it minds the ruin. */
  ahead: number;
}

const SKILLS: Readonly<Record<BotLevel, Skill>> = {
  easy: {
    thrift: { guns: 0.55, spend: 0.65, cheap: true, tests: 1, under: 0.2 },
    aim: { angle: 14, power: 15, fires: 0.42, clever: false, leads: 0, tries: 160 },
    work: 45000, rides: 1, balance: false, dodge: 0.15, whim: 260, ahead: 3,
  },
  medium: {
    thrift: { guns: 0.85, spend: 0.8, cheap: false, tests: 2, under: 0.35 },
    aim: { angle: 8, power: 9, fires: 0.6, clever: false, leads: 0.2, tries: 240 },
    work: 60000, rides: 2, balance: true, dodge: 0.4, whim: 90, ahead: 6,
  },
  hard: {
    thrift: { guns: 1.2, spend: 1, cheap: false, tests: 4, under: 0.4 },
    aim: { angle: 1.2, power: 1.2, fires: 1, clever: true, leads: 0.25, tries: 600 },
    work: 130000, rides: 4, balance: true, dodge: 0.85, whim: 25, ahead: 8,
  },
};

/** The character of a seat: drawn from the seed, all different as long as there are enough. */
export function characterOf(seed: number, seat: number): Character {
  const n = CHARACTERS.length;
  const order = CHARACTERS.map((_, i) => i);
  const rng = makeRng(hash3(seed, 17, 1202));
  for (let i = n - 1; i > 0; i--) {
    const k = rngRange(rng, 0, i);
    [order[i], order[k]] = [order[k]!, order[i]!];
  }
  return CHARACTERS[order[(seat + (seat >= n ? 3 : 0)) % n]!]!;
}

export function drawingOf(seed: number, seat: number): Drawing {
  return drawing(characterOf(seed, seat), makeRng(hash3(seed, seat, 1203)));
}

const MARGIN = 120;

/** How far a place is outside an area. */
function outside(a: { left: number; right: number; floor: number }, x: number, y: number, margin: number): number {
  return Math.max(0, a.left + margin - x, x - (a.right - margin)) + Math.max(0, y - (a.floor - margin)) * 2;
}

// --- who is about ------------------------------------------------------------------------------

/** Everybody a seat knows of: the others, and those of its own team. */
function foesOf(state: MatchState, seat: number): { foes: Foe[]; mates: Foe[] } {
  const me = state.rigs[seat]!;
  const ground = groundOf(state);
  const floors = floorsOf(ground);
  const far = (f: Foe): number => (f.x - me.x) * (f.x - me.x) + (f.y - me.y) * (f.y - me.y);
  const out = whereabouts(state, seat).map((k): Foe => {
    const foe: Foe = { seat: k.seat, x: k.x, y: k.y, round: k.round, now: k.now, core: 1, low: 38, top: 60, half: 45, armed: 1, thick: 400, edge: 0, frame: [] };
    if (k.now) {
      const rig = state.rigs[k.seat]!;
      foe.core = rig.core;
      foe.armed = rig.parts.filter((p) => isGun(p.kind)).length;
      for (const b of rig.beams) for (const j of [b.a, b.b]) {
        foe.top = Math.max(foe.top, -jointY(j) * GRID);
        foe.half = Math.max(foe.half, Math.abs(jointX(j)) * GRID);
      }
      const ring = cradleKeys();
      const lines = [...rig.beams.filter((b) => b.mat !== 'cable').map((b) => [b.a, b.b] as const), ...ring.map((k, i) => [k, ring[(i + 1) % ring.length]!] as const)];
      for (const [a, b] of lines) foe.frame.push(jointX(a) * GRID, jointY(a) * GRID, jointX(b) * GRID, jointY(b) * GRID);
    }
    // The ground under it, and on which side it ends.
    const under = (x: number): { y: number; thick: number } | null => {
      const c = Math.max(0, Math.min(floors.cols - 1, Math.floor(x / 20)));
      for (let n = floors.first[c]!; n < floors.first[c + 1]!; n++) if (floors.y[n]! > k.y - 20 && floors.y[n]! < k.y + 200) return { y: floors.y[n]!, thick: floors.thick[n]! };
      return null;
    };
    const here = under(k.x);
    if (here) {
      foe.thick = here.thick;
      foe.low = Math.max(20, Math.min(70, here.y - k.y));
      for (const s of [1, -1]) {
        const beside = under(k.x + s * (foe.half + 40));
        if (!beside || beside.y > here.y + 110) foe.edge = s;
      }
    }
    return foe;
  });
  // Old news last.
  out.sort((a, b) => Number(b.now) - Number(a.now) || far(a) - far(b) || a.seat - b.seat);
  return { foes: out.filter((f) => !allied(state, seat, f.seat)), mates: out.filter((f) => allied(state, seat, f.seat)) };
}

// --- where to go ---------------------------------------------------------------------------------

interface Spot { node: number; score: number }

/** How far away it takes a noise to be: near, far, very far. */
const NOISE = [0, 2900, 4600, 7000];

/** Where to look for others while it knows of nobody: where shots were heard, else the middle first, then up and down the map. */
function searchX(state: MatchState, seat: number): number {
  const n = state.ruin.next;
  const area = safeArea(mapById(state.map), state.round + 2);
  const middle = (Math.max(n.left, area.left) + Math.min(n.right, area.right)) / 2;
  const me = state.rigs[seat]!;
  const shots = state.heard?.[seat]?.[0];
  if (shots) return Math.max(n.left + 200, Math.min(n.right - 200, me.x + shots.dir * NOISE[shots.far]!));
  if (state.round <= 4 || Math.abs(me.x - middle) > (n.right - n.left) * 0.16) return middle;
  const side = hash3(state.seed, seat, 300 + (state.round >> 1)) % 2 === 0 ? 0.22 : 0.78;
  return n.left + (n.right - n.left) * side;
}

/** The best places to be, best first. */
function spots(state: MatchState, seat: number, rig: Rig, reach: Reach, legs: Legs, foes: readonly Foe[], mates: readonly Foe[], plan: Drawing, skill: Skill, rng: Rng, fight: boolean, pace: number): Spot[] {
  const map = mapById(state.map);
  const f = reach.floors;
  const next = state.ruin.next;
  const margin = MARGIN + legs.half;
  const areas = Array.from({ length: Math.max(1, skill.ahead) }, (_, k) => safeArea(map, state.round + 1 + k));
  // For every coming round the nearest place that is still dry then: if time is short, off it goes.
  let urgent = -1;
  let slack = Infinity;
  areas.forEach((a, k) => {
    let best = -1;
    for (let n = 0; n < f.x.length; n++) {
      if (reach.cost[n]! === Infinity || f.brink[n]! < 60 || f.room[n]! < Math.min(440, legs.tall + 10) || outside(a, f.x[n]!, f.y[n]! - legs.tall * 0.3, margin) > 0) continue;
      if (best < 0 || reach.cost[n]! < reach.cost[best]!) best = n;
    }
    if (best < 0) return;
    const left = k + 1 - reach.cost[best]! / pace;
    if (reach.cost[best]! > 0 && left < slack) { slack = left; urgent = best; }
  });
  const foe = foes[0];
  const goal = searchX(state, seat);
  const out: Spot[] = [];
  const crates = state.crates ?? [];
  const wantsMove = fight && rngFloat(rng) < skill.dodge;
  for (let n = 0; n < f.x.length; n += 1) {
    const cost = reach.cost[n]!;
    if (cost === Infinity || (n !== reach.start && (n % 2 === 1 || reach.fits[n] === 2))) continue;
    const x = f.x[n]!;
    const y = f.y[n]! - legs.tall * 0.3;
    const bad = outside(next, x, y, margin);
    let score = bad > 0 ? -400 - 4 * bad : 0;
    if (areas[1]) score -= Math.min(900, outside(areas[1], x, y, margin));
    if (areas[2]) score -= Math.min(500, outside(areas[2], x, y, margin) * 0.4);
    // The longer a place lasts, the better.
    let lasts = 0;
    while (lasts < areas.length && outside(areas[lasts]!, x, y, margin) === 0) lasts++;
    score += lasts * 40;
    if (foe) {
      const d = Math.sqrt((foe.x - x) * (foe.x - x) + (foe.y - y) * (foe.y - y));
      if (d < plan.near) score -= (plan.near - d) * 0.8;
      if (d > plan.far) score -= (d - plan.far) * 0.7;
      // Storeys apart, or right above and below each other, nobody hits anybody.
      const high = Math.abs(foe.y - y);
      if (high > 280) score -= Math.min(700, (high - 280) * 0.9);
      if (high > 150 && Math.abs(foe.x - x) < high * 0.6) score -= 160;
      score += Math.max(-70, Math.min(110, (foe.y - y) * 0.25));
      for (let k = 1; k < Math.min(4, foes.length); k++) {
        const o = foes[k]!;
        if ((o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < 700 * 700) score -= 45;
      }
    } else score -= Math.abs(goal - x) * (state.round > 1 ? 0.9 : 0.45);
    // A team that stands on one spot is one target.
    for (const m of mates) {
      const d = Math.sqrt((m.x - x) * (m.x - x) + (m.y - y) * (m.y - y));
      if (d < 520) score -= (520 - d) * 0.6;
    }
    for (const k of crates) if (Math.abs(k.x - x) < 40 && Math.abs(k.y - y) < 110 && cost < 1700) score += 330 * plan.crates;
    // Not on a thin slab, not beside an abyss, and not where it does not fit when it is set upright again.
    if (f.thick[n]! < 50) score -= 60;
    if (f.brink[n]! < 100) score -= (100 - f.brink[n]!) * 1.6;
    if (f.room[n]! < Math.min(440, legs.tall + 30)) score -= 260;
    score -= cost * (fight ? 0.2 : 0.12);
    if (wantsMove && cost > 110 && cost < 520) score += 150;
    if (skill.whim > 0) score += ((hash3(state.seed + seat, n >> 2, state.round) & 1023) / 1023) * skill.whim;
    out.push({ node: n, score });
  }
  out.sort((a, b) => b.score - a.score || a.node - b.node);
  // A few that are really different.
  const picked: Spot[] = [];
  if (urgent >= 0 && slack < 1.05) picked.push({ node: urgent, score: Infinity });
  for (const s of out) {
    if (picked.length >= 6) break;
    if (picked.every((p) => Math.abs(f.x[p.node]! - f.x[s.node]!) > 110 || Math.abs(f.y[p.node]! - f.y[s.node]!) > 110)) picked.push(s);
  }
  if (skill.aim.clever && fight && foe && picked.length > 2 && slack >= 1.05) {
    // Somewhere the big flat guns do not reach.
    for (const s of picked) if (!openLine(state, f.x[s.node]!, f.y[s.node]! - 30, foe)) s.score += plan.near >= 450 ? 70 : 20;
    picked.sort((a, b) => b.score - a.score || a.node - b.node);
  }
  return picked;
}

// --- the plan --------------------------------------------------------------------------------------

function massOf(rig: Rig): number {
  let m = 70;
  for (const b of rig.beams) {
    const dx = (jointX(b.a) - jointX(b.b)) * GRID;
    const dy = (jointY(b.a) - jointY(b.b)) * GRID;
    m += Math.sqrt(dx * dx + dy * dy) * MATERIALS[materialIndex(b.mat)]!.mass + 0.5;
  }
  for (const p of rig.parts) m += PARTS[partIndex(p.kind)]!.mass;
  return m;
}

/** `whole`: with its outline, for a way that nobody tries out before it is driven. */
export function legsOf(rig: Rig, shape: Shape, whole = false): Legs {
  const mass = massOf(rig);
  const jets = { mass, facing: rig.parts.filter((p) => p.kind === 'thruster').map((p) => p.facing) };
  const known = new Map<number, boolean>();
  const hop = (dx: number, up: number): boolean => {
    const key = dx * 64 + Math.floor(up / 8);
    let can = known.get(key);
    if (can === undefined) {
      can = hopTo(dx, -(Math.floor(up / 8) + 1) * 8, 1, RUN_UP, jets, 100) !== null;
      known.set(key, can);
    }
    return can;
  };
  return { tall: shape.bottom - shape.top, half: Math.max(shape.right, -shape.left), hop, drop: mass > 900 ? 170 : 260, ...(whole ? { outline: outlineOf(shape) } : {}) };
}

/** Whether the way to where the last rounds will be fought leads over gaps. */
function needsHops(state: MatchState, me: Rig, skill: Skill): boolean {
  if (skill.ahead < 4) return false;
  const shape = shapeOf(me);
  const last = safeArea(mapById(state.map), state.round + 6);
  if (outside(last, me.x, me.y, MARGIN) === 0) return false;
  const reach = reachFrom(groundOf(state), me.x, me.y + shape.bottom - 6, legsOf(me, shape));
  let best = -1;
  for (let n = 0; n < reach.cost.length; n++) {
    if (reach.cost[n]! < Infinity && outside(last, reach.floors.x[n]!, reach.floors.y[n]!, MARGIN) === 0 && (best < 0 || reach.cost[n]! < reach.cost[best]!)) best = n;
  }
  const way = wayTo(reach, best);
  return way !== null && way.how.includes(HOP);
}

/** A shot into the dark, when it knows of nobody: whoever is not too far away sees the flash, and so they find each other. */
function calling(state: MatchState, rig: Rig, at: Pose, still: number, mates: readonly Foe[]): Order[] {
  for (const p of rig.parts) {
    const row = PARTS[partIndex(p.kind)]!;
    if (row.shell === undefined || p.kind === 'emp') continue;
    const x = at.x + jointX(p.at) * GRID;
    const y = at.y + jointY(p.at) * GRID;
    const { points } = shellPath(groundOf(state), state.wind, shellIndex(row.shell), x + cosDeg(p.facing) * (row.r + 3), y - sinDeg(p.facing) * (row.r + 3), p.facing, 90);
    if (meets(points, mates, SHELLS[shellIndex(row.shell)]!.blastR)) continue;
    const dx = points.at(-2)! - at.x;
    const dy = points.at(-1)! - at.y;
    // Not into the roof over its own head.
    if (dx * dx + dy * dy > 350 * 350) return [{ t: 'fire', at: Math.min(COMBAT_TICKS - 90, still + 60), part: p.at, angle: p.facing, power: 90 }];
  }
  return [];
}

const EMPTY: Plan = { build: [], orders: [] };

/**
 * A plan for the coming battle, worked out in steps of a few milliseconds: call `next` until it is done, for
 * example one step per frame, so that a page with eight bots does not stand still. Always legal; empty
 * for a rig that is out.
 */
export function* planSteps(state: MatchState, seat: number, level: BotLevel): Generator<void, Plan> {
  if (!state.rigs[seat]?.alive || state.over) return EMPTY;
  const skill = SKILLS[level];
  const rng = makeRng(hash3(state.seed, state.round * 16 + seat, 1201));
  const plan = drawingOf(state.seed, seat);
  const me = state.rigs[seat]!;
  const { foes, mates } = foesOf(state, seat);
  const middle = (state.ruin.next.left + state.ruin.next.right) / 2;
  const side: 1 | -1 = (foes[0]?.x ?? middle) >= me.x ? 1 : -1;
  const light = needsHops(state, me, skill);
  // The lowest roof over the place where it stands.
  const floors = floorsOf(groundOf(state));
  let roof = Infinity;
  for (let x = me.x - 60; x <= me.x + 60; x += 20) {
    const n = nodeUnder(floors, x, me.y);
    if (n >= 0 && floors.room[n]! < 440) roof = Math.min(roof, floors.room[n]! - 12);
  }
  yield;
  const { draft, ops } = yield* buildRig(state, seat, plan, skill.thrift, side, rng, (r) => {
    // As long as there are gaps to leap on the way to the last safe area it stays light enough for that.
    if (light && massOf(r) > HOP_FULL_MASS) return false;
    const shape = shapeOf(r);
    return shape.bottom - shape.top < roof;
  });
  yield;
  // In a live match the rest is done during the battle (live.ts).
  if (state.live) {
    const built = checkPlan(state, seat, { build: ops, orders: [] });
    return built.ok ? built.value : EMPTY;
  }

  const rig = draft.rig;
  const at = standing(state, rig);
  yield;
  const shape = shapeOf(rig);
  const legs = legsOf(rig, shape);
  let reach = reachFrom(groundOf(state), at.x, at.y + shape.bottom - 6, legs);
  const foe = foes[0];
  const away = foe ? Math.sqrt((foe.x - at.x) * (foe.x - at.x) + (foe.y - at.y) * (foe.y - at.y)) : Infinity;
  const fight = foe !== undefined && foe.now && away < plan.far + 150 && Math.abs(foe.y - at.y) < 380;
  // What a rig gets done in a battle, in units of cost: the big ones are slow, and dear to think about.
  const size = rig.beams.length + 20;
  const pace = Math.min(1100, (skill.work / size) * 1.5);
  let list = spots(state, seat, { ...rig, ...at }, reach, legs, foes, mates, plan, skill, rng, fight, pace);
  let urgent = list[0]?.score === Infinity;
  yield;

  let best: Ride | null = null;
  let worst: Ride | null = null;
  let work = skill.work * (urgent ? 1.5 : 1);
  const inRuin = outside(state.ruin.next, at.x, at.y, legs.half) > 0;
  let cut = 0;
  const shut = new Set<number>();
  for (let i = 0, tried = 0; i < list.length && tried < skill.rides && work > size * 150; i++) {
    const way: Way | null = wayTo(reach, list[i]!.node);
    if (!way || way.x.length < 3) {
      // Right here is best.
      if (i === 0 || tried > 0) break;
      continue;
    }
    tried++;
    const most = Math.min(COMBAT_TICKS - 40, Math.floor(work / size));
    const drive = Math.min(fight && !urgent ? 420 : 940, most - 90, cut > 0 ? cut : Infinity);
    if (drive < 60) break;
    const run: Ride = yield* ride(state, seat, ops, way, { drive, most, balance: skill.balance, runUp: skill.balance && reach.start >= 0 && reach.floors.brink[reach.start]! >= 0, low: shape.bottom, half: legs.half, again: (x, y) => wayTo(reachFrom(groundOf(state), x, y - 6, legs, shut), way.nodes.at(-1)!) });
    work -= run.x.length * size;
    // Some knocks on the way are part of it; a rig that shakes itself to pieces should rather stay.
    if (!run.bad && (run.broken <= 2 + size * 0.05 || inRuin || urgent)) { best = run; break; }
    // Not that way: stop before it goes wrong, or go somewhere else.
    if (run.leapt < 0 || run.alive) worst = run;
    if (run.bad && run.leapt >= 0 && tried < skill.rides) {
      // The leap failed: is there a way without it?
      shut.add(way.nodes[run.leapt]!);
      reach = reachFrom(groundOf(state), at.x, at.y + shape.bottom - 6, legs, shut);
      list = spots(state, seat, { ...rig, ...at }, reach, legs, foes, mates, plan, skill, rng, fight, pace);
      urgent = list[0]?.score === Infinity;
      i = -1;
    } else if (run.bad && run.badAt > 260 && cut === 0) { cut = run.badAt - 170; i--; } else {
      cut = 0;
      if (!run.bad && run.broken <= size * 0.15 && (!best || run.broken < best.broken)) best = run;
    }
  }

  const stay: Pose = { x: at.x, y: at.y, tilt: 0, air: false };
  // Staying in the ruin is the end as well: then rather a bad way out than none.
  if (!best && inRuin && worst) best = worst;
  const drove = best;
  const pose = (t: number): Pose => {
    if (!drove) return stay;
    const i = Math.min(drove.x.length - 1, t);
    return { x: drove.x[i]!, y: drove.y[i]!, tilt: drove.tilt[i]!, air: drove.air[i]! };
  };
  const still = drove ? drove.still : 0;
  // Whoever was seen long ago is worth a shell only when nobody else is.
  const near = foes.filter((k) => k.now || state.round - k.round <= 2);
  const end = pose(COMBAT_TICKS);
  const inReach = near.filter((k) => (k.x - end.x) * (k.x - end.x) + (k.y - end.y) * (k.y - end.y) < 2100 * 2100).sort((a, b) => Number(b.now) - Number(a.now)).slice(0, level === 'easy' ? 1 : 3);
  const fire = yield* volley(state, { ...rig, parts: rig.parts.map((p) => ({ ...p })) }, draft, ops, inReach, mates, pose, still, skill.aim, rng);

  const orders: Order[] = [];
  let braced = 0;
  if (drove) for (const o of drove.orders) {
    if (o.t === 'brace') continue;
    orders.push(o);
    if (o.t === 'drive') braced = Math.max(braced, o.at + o.len);
    if (o.t === 'hop') braced = Math.max(braced, o.at + 80);
  }
  // A part that broke off in the rehearsal, or a hop that did not catch: the sum of the plan has to be right all the same.
  while (fuelLeft(rig, orders) < 0) {
    let k = orders.length - 1;
    while (orders[k]!.t !== 'tilt' && orders[k]!.t !== 'hop') k--;
    orders.splice(k, 1);
  }
  braced = Math.max(braced, still);
  if (foes.length === 0 && state.round > 1) orders.push(...calling(state, draft.rig, end, still, mates));
  orders.push(...fire, { t: 'brace', at: braced, len: COMBAT_TICKS - braced });
  // Defences: while the shells are most likely to come.
  if (foes.length > 0) for (const p of rig.parts) {
    if (p.kind === 'flak') orders.push({ t: 'guard', at: 50, len: FLAK_TICKS, part: p.at });
    if (p.kind === 'dome') {
      const op: BuildOp = { t: 'part', at: p.at, kind: 'dome', facing: restFacing('dome', side) };
      if (p.facing !== op.facing && !draft.try(op)) ops.push(op);
      orders.push({ t: 'guard', at: 60, len: DOME_TICKS, part: p.at });
    }
  }
  const checked = checkPlan(state, seat, { build: ops, orders });
  // Should the plan be refused after all (it never is in the tests), the rig at least stands there.
  return checked.ok ? checked.value : EMPTY;
}

/** The whole plan at once. */
export function botPlan(state: MatchState, seat: number, level: BotLevel): Plan {
  const steps = planSteps(state, seat, level);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}
