// Random plans, sensible and senseless, through whole matches: for the tests and tools/match.mjs. Every
// state on the way is checked. Not part of the game.

import { applyBuild, beamLength, connectedJoints, splitOps, splitPoints } from './build';
import { combatDone, combatTicks, giveLive, startCombat, stepCombat } from './combat';
import { BEAMS_MAX, GEARS, MATERIALS, PARTS, PARTS_MAX, SPLIT_OFF, TUNE_MOST } from './constants';
import { hash3, makeRng, rngFloat, rngRange } from './fixed';
import type { Rng } from './fixed';
import { createMatch, finishCombat, hashState } from './match';
import { checkPlan } from './plan';
import { jointKey, jointX, jointY } from './types';
import type { BuildOp, GearId, LiveAct, LiveInput, MatchSetup, MatchState, MaterialId, Order, PartId, Plan, Rig } from './types';

const pick = <T>(rng: Rng, l: readonly T[]): T => l[rngRange(rng, 0, l.length - 1)]!;

/** One random change, usually near something the rig has. */
function randomOp(rng: Rng, rig: Rig): BuildOp {
  const joints = [jointKey(-2, -2), jointKey(2, -2), jointKey(0, 2), jointKey(2, 2), ...rig.beams.map((b) => (rngFloat(rng) < 0.5 ? b.a : b.b))];
  const from = pick(rng, joints);
  const near = rngFloat(rng) < 0.95 ? jointKey(jointX(from) + rngRange(rng, -6, 6) * (rngFloat(rng) < 0.1 ? 4 : 1), jointY(from) + rngRange(rng, -6, 4)) : rngRange(rng, 0, 65535);
  const some = rig.beams.length > 0 ? pick(rng, rig.beams) : { a: from, b: near };
  switch (rngRange(rng, 0, 13)) {
    case 12: { const l = splitPoints(some.a, some.b, 'line' in some ? some.line : undefined); return { t: 'split', a: some.a, b: some.b, at: l.length > 0 && rngFloat(rng) < 0.95 ? pick(rng, l) : near }; }
    case 13: return splitOps(rig, near)[0] ?? { t: 'split', a: some.b, b: some.a, at: from };
    case 10: return { t: 'tune', what: rngFloat(rng) < 0.5 ? 'engine' : 'tread' };
    case 11: return { t: 'gear', to: pick(rng, GEARS).id as GearId };
    case 0: return { t: 'cut', a: some.a, b: some.b };
    case 1: case 2: return { t: 'part', at: from, kind: pick(rng, PARTS).id as PartId, facing: rngRange(rng, -400, 400) };
    case 3: return { t: 'unpart', at: rig.parts.length > 0 ? pick(rng, rig.parts).at : from };
    case 4: return rngFloat(rng) < 0.5 ? { t: 'mend', a: some.a, b: some.b } : { t: 'mend', a: from };
    case 5: return { t: 'mendCore' };
    default: return { t: 'beam', a: from, b: rngFloat(rng) < 0.3 ? pick(rng, joints) : near, mat: pick(rng, MATERIALS).id as MaterialId };
  }
}

function randomOrder(rng: Rng, rig: Rig): Order {
  const at = rngRange(rng, 0, 1199);
  const angle = rngRange(rng, 0, 359);
  const power = rngRange(rng, 1, 100);
  const len = rngRange(rng, 6, 300);
  const part = rig.parts.length > 0 ? pick(rng, rig.parts).at : jointKey(0, -5);
  switch (rngRange(rng, 0, 14)) {
    case 12: return { t: 'level', at };
    case 13: case 14: return { t: 'burn', at, len };
    case 0: case 1: return { t: 'drive', at, len, dir: rngFloat(rng) < 0.5 ? -1 : 1 };
    case 2: return { t: 'hop', at, angle, power, ...(rngFloat(rng) < 0.5 ? { spin: rngRange(rng, -120, 120) } : {}) };
    case 3: return { t: 'brace', at, len };
    case 4: case 5: return { t: 'guard', at, len, part };
    case 6: return { t: 'overcharge', at, angle };
    case 7: return { t: 'tilt', at, len, to: rngRange(rng, -100, 100) };
    default: return { t: 'fire', at, part, angle, power, ...(rngFloat(rng) < 0.4 ? { fuse: rngRange(rng, 1, 200) } : {}) };
  }
}

/** One random live act for a rig: the Core and, for live matches, everything else. */
export function randomAct(rng: Rng, rig: Rig): LiveAct {
  const angle = rngRange(rng, 0, 359);
  const power = rngRange(rng, 1, 100);
  const part = rig.parts.length > 0 ? pick(rng, rig.parts).at : jointKey(0, -5);
  switch (rngRange(rng, 0, 17)) {
    case 17: return { t: 'auto', on: rngFloat(rng) < 0.6 };
    case 15: case 16: return { t: 'burn', on: rngFloat(rng) < 0.6 };
    case 14: return { t: 'level', on: rngFloat(rng) < 0.75 };
    case 0: return { t: 'steer', x: rngRange(rng, -100, 100) };
    case 1: return { t: 'jump', angle, power };
    case 2: case 3: return { t: 'drive', dir: pick(rng, [-1, 0, 1] as const) };
    case 4: return { t: 'brace', on: rngFloat(rng) < 0.4 };
    case 5: return { t: 'lean', to: rngFloat(rng) < 0.3 ? null : rngRange(rng, -90, 90) };
    case 6: return { t: 'hop', angle, power, ...(rngFloat(rng) < 0.5 ? { spin: rngRange(rng, -100, 100) } : {}) };
    case 7: case 8: return { t: 'guard', part, on: rngFloat(rng) < 0.7 };
    case 9: return rngFloat(rng) < 0.15 ? { t: 'eject', angle } : rngFloat(rng) < 0.3 ? { t: 'surge', angle } : { t: 'steer', x: 0 };
    default: return { t: 'fire', part, angle, power, ...(rngFloat(rng) < 0.4 ? { fuse: rngRange(rng, 1, 200) } : {}) };
  }
}

/** Things no honest player sends. */
function junk(rng: Rng): unknown {
  return pick<unknown>(rng, [
    null, 7, 'plan', [], {}, { build: 3, orders: [] }, { build: [], orders: [null] }, { build: [{ t: 'beam' }], orders: [] },
    { build: [{ t: 'beam', a: NaN, b: -4, mat: 'steel' }], orders: [] }, { build: [{ t: 'beam', a: 1, b: 2, mat: 'cradle' }], orders: [] },
    { build: [{ t: 'part', at: 1e99, kind: '__proto__', facing: 1 }], orders: [] }, { build: [], orders: [{ t: 'fire', at: Infinity }] },
    { build: [], orders: [{ t: 'drive', at: -5, len: 1e9, dir: 2 }] }, { build: [], orders: Array(500).fill({ t: 'hop', at: 1, angle: 1, power: 1 }) },
    { build: Array(5000).fill({ t: 'mendCore' }), orders: [] },
    { build: [{ t: 'gear', to: 'wings' }], orders: [] }, { build: [{ t: 'split', a: 1, b: 2 }], orders: [] }, { build: [{ t: 'split', a: 32898, b: 32896, at: 32897.5 }], orders: [] }, { build: [{ t: 'tune', what: 'constructor' }], orders: [] }, { build: [], orders: [{ t: 'level' }] }, { build: [], orders: [{ t: 'burn', at: 5 }] },
    { build: [], orders: [], auto: 'no' }, { build: [], orders: [], stops: 3 }, { build: [], orders: [], stops: [{ x: 1, y: NaN, wait: 0 }] },
  ]);
}

/** A plan built up step by step: a random step that would be refused is mostly dropped, sometimes kept. */
export function randomPlan(rng: Rng, state: MatchState, seat: number): unknown {
  if (rngFloat(rng) < 0.04) return junk(rng);
  const plan: Plan = { build: [], orders: [] };
  let rig = state.rigs[seat]!;
  for (let i = rngRange(rng, 0, 40); i > 0; i--) {
    const op = randomOp(rng, rig);
    const got = applyBuild(state, seat, [...plan.build, op]);
    if (got.ok) {
      rig = got.value;
      checkRig(rig, state.round);
    }
    if (got.ok || rngFloat(rng) < 0.002) plan.build.push(op);
  }
  for (let i = rngRange(rng, 0, 16); i > 0; i--) {
    const order = randomOrder(rng, rig);
    if (checkPlan(state, seat, { build: plan.build, orders: [...plan.orders, order] }).ok || rngFloat(rng) < 0.005) plan.orders.push(order);
  }
  if (rngFloat(rng) < 0.3) plan.stops = Array.from({ length: rngRange(rng, 0, 11) }, () => ({ x: rngFloat(rng) * 9000, y: rngRange(rng, -50, 3000), wait: rngRange(rng, -5, 2000) }));
  if (rngFloat(rng) < 0.25) plan.auto = false;
  return plan;
}

function fail(what: string): never {
  throw new Error(`fuzz: ${what}`);
}

/** How far a grid point is from a line, in grid steps. */
function offLine([a, b]: readonly [number, number], k: number): number {
  const x = jointX(b) - jointX(a), y = jointY(b) - jointY(a);
  return Math.abs(x * (jointY(k) - jointY(a)) - y * (jointX(k) - jointX(a))) / Math.sqrt(x * x + y * y);
}

function checkRig(rig: Rig, round: number): void {
  if (!Number.isInteger(rig.credits) || rig.credits < 0) fail(`credits ${rig.credits}`);
  if (rig.beams.length > BEAMS_MAX || rig.parts.length > PARTS_MAX) fail('too much on a rig');
  if ((rig.engine ?? 0) > TUNE_MOST || (rig.tread ?? 0) > TUNE_MOST) fail('tuned too far');
  const held = connectedJoints(rig.beams);
  const seen = new Set<number>();
  for (const b of rig.beams) {
    if (!(b.a < b.b) || seen.has(b.a * 65536 + b.b)) fail('a beam twice, or the wrong way round');
    seen.add(b.a * 65536 + b.b);
    if (!held.has(b.a) || !held.has(b.b)) fail('a loose beam');
    if (beamLength(b.a, b.b) > MATERIALS.find((row) => row.id === b.mat)!.reach) fail('a beam longer than its material allows');
    if (!(b.wear >= 0 && b.wear < 1)) fail(`wear ${b.wear}`);
    if (b.line) for (const k of [b.a, b.b]) if (offLine(b.line, k) > SPLIT_OFF + 1e-9) fail('a beam bent too far');
  }
  const taken = new Set<number>();
  for (const p of rig.parts) {
    if (taken.has(p.at) || !held.has(p.at)) fail('a loose part, or two on a joint');
    taken.add(p.at);
    if (PARTS.find((row) => row.id === p.kind)!.from > round) fail(`a ${p.kind} in round ${round}`);
  }
}

export function checkState(s: MatchState): void {
  const text = JSON.stringify(s);
  // JSON writes null for NaN and Infinity; only a rig never seen may be null.
  if (JSON.stringify({ ...s, known: s.known?.map((row) => row.filter((k) => k)) }).includes('null')) fail('a number went wrong');
  const back = JSON.parse(text) as MatchState;
  if (hashState(back) !== hashState(s) || JSON.stringify(back) !== text) fail('the state does not survive JSON');
  for (const r of s.rigs) {
    if (!(r.core >= 0 && r.core <= 1) || r.alive !== r.core > 0) fail(`core ${r.core}, alive ${r.alive}`);
    if (r.alive === r.outRound > 0) fail('out without a round');
    checkRig(r, s.round);
  }
}

/** Plays a match of random plans for up to `rounds` rounds. Every battle is run twice and must end the same. */
export function fuzzMatch(seed: number, map: string, seats: number, rounds: number, ticks = Infinity, rules: Pick<MatchSetup, 'gravity' | 'payout'> = {}): { battles: number; refused: number; hash: string } {
  const rng = makeRng(hash3(seed, 17, 3));
  const startCredits = 600 + rngRange(rng, 0, 3) * 1500;
  // Some matches are live, some are played in teams.
  const kind = hash3(seed, 17, 4) % 6;
  const teams = kind % 3 === 1 ? Array.from({ length: seats }, (_, i) => (i === 0 ? 0 : i === 1 ? 1 : hash3(seed, i, 5) % 2)) : undefined;
  let s = createMatch({ map, seed, seats, startCredits, ...(teams ? { teams } : {}), ...(kind < 2 ? { live: true } : {}), ...rules });
  // Start later now and then, so that every weapon turns up.
  if (rngFloat(rng) < 0.6) s = { ...s, round: rngRange(rng, 2, 7) };
  let battles = 0;
  let refused = 0;
  for (let k = 0; k < rounds && !s.over; k++) {
    checkState(s);
    const before = JSON.stringify(s);
    const plans = s.rigs.map((r) => {
      if (!r.alive) return null;
      const checked = checkPlan(s, r.seat, randomPlan(rng, s, r.seat));
      if (!checked.ok) { refused++; return null; }
      const again = checkPlan(s, r.seat, JSON.parse(JSON.stringify(checked.value)));
      if (!again.ok || JSON.stringify(again.value) !== JSON.stringify(checked.value)) fail('a checked plan is not accepted again');
      return checked.value;
    });
    const acts: LiveInput[] = [];
    for (let t = rngRange(rng, 0, 40); t < combatTicks(s) + 200; t += rngRange(rng, 1, s.live ? 9 : 60)) { const seat = rngRange(rng, 0, seats - 1); acts.push({ tick: t, seat, act: randomAct(rng, s.rigs[seat]!) }); }
    /** The second time all acts are there from the start. */
    const run = (state: MatchState, early: boolean): MatchState => {
      const c = startCombat(state, plans);
      let n = 0;
      if (early) for (const a of acts) giveLive(c, a);
      while (!combatDone(c) && c.tick < ticks) {
        while (!early && n < acts.length && acts[n]!.tick <= c.tick) giveLive(c, acts[n++]!);
        stepCombat(c);
      }
      return finishCombat(c);
    };
    const next = run(s, false);
    if (JSON.stringify(s) !== before) fail('a battle changed the state it started from');
    if (hashState(run(JSON.parse(before) as MatchState, true)) !== hashState(next)) fail('the same battle ended differently');
    battles++;
    s = next;
  }
  checkState(s);
  return { battles, refused, hash: hashState(s) };
}
