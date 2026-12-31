// Spending the money of a round: mend, build what was lost again, then grow by the character's drawing, and
// try the result under its own weight before it is handed in.

import {
  Draft, GEARS, GRAVITY, MATERIALS, PARTS, REFUND, THRUST_MASS, beamLength, beamPrice, coreMendCost, flightOf, gearOf, isWheel, jointX, jointY, materialIndex, partIndex, partPrice, pullOf, restLoads, tuneCost,
} from '../sim/index';
import type { Beam, BuildOp, JointKey, MatchState, MaterialId, PartId, Rig } from '../sim/index';
import { rngFloat } from '../sim/fixed';
import type { Rng } from '../sim/fixed';
import type { Drawing, Fitting, Slot } from './drawings';

export interface Thrift {
  /** Share of the weapons in the drawing it aims for, and of its money that it spends. */
  guns: number;
  spend: number;
  /** Builds the new parts of its frame of timber only. */
  cheap: boolean;
  /** How often it tries the rig under load and mends the drawing. */
  tests: number;
  /** Share of the money of a round that it gives at most for wheels, tuning and what sets it level. */
  under: number;
}

export interface Built {
  draft: Draft;
  ops: BuildOp[];
}

export const isGun = (kind: PartId): boolean => PARTS[partIndex(kind)]!.shell !== undefined;
const gunsOf = (rig: Rig): number => rig.parts.filter((p) => isGun(p.kind)).length;

/** Rigs that fly get their thrusters from this round on, all that they need at once: so many times their mass, and never less than the second number later. */
const FLIES_FROM = 2;
const LIFT = 1.36;
const LIFT_LEAST = 1.27;
/** Until they can hover this long, in seconds, they buy tanks: this, and more every round. */
const HOVER = 8;
const HOVER_STEP = 2;

/** A weapon for a place, by the character's taste, that is for sale and affordable; 'later' if one is worth saving for. */
function choose(taste: Drawing['taste'], slot: Slot, round: number, credits: number, rig: Rig, rng: Rng): PartId | 'later' | null {
  const sold = taste[slot].filter(([k]) => PARTS[partIndex(k)]!.from <= round);
  const can = sold.filter(([k]) => partPrice(k) <= credits);
  if (can.length === 0) return sold.length > 0 && slot === 'heavy' ? 'later' : null;
  // A mixture is better than a row of the same.
  const weight = ([k, w]: readonly [PartId, number]): number => w / (1 + 0.7 * rig.parts.filter((p) => p.kind === k).length);
  let sum = 0;
  for (const c of can) sum += weight(c);
  let at = rngFloat(rng) * sum;
  for (const c of can) {
    at -= weight(c);
    if (at < 0) return c[0];
  }
  return can[can.length - 1]![0];
}

/** Which way a weapon points at rest: toward the enemies, as high as suits it. (The gunner turns it once it has a target.) */
export function restFacing(kind: PartId, side: 1 | -1): number {
  const up = kind === 'mortar' ? 60 : kind === 'railgun' ? 10 : kind === 'dome' ? 45 : kind === 'thruster' ? 65 : 40;
  return side > 0 ? up : 180 - up;
}

export function* buildRig(state: MatchState, seat: number, plan: Drawing, thrift: Thrift, side: 1 | -1, rng: Rng, fits: (rig: Rig) => boolean): Generator<void, Built> {
  const old = state.rigs[seat]!;
  const round = state.round;
  let draft = new Draft(old, round);
  const ops: BuildOp[] = [];
  /** What it reckons with when it asks what it can lift and what its frame carries: the coming round and the one after, whichever pulls harder. */
  const pull = Math.max(pullOf(state), pullOf(state, round + 1));
  const purse = old.credits;
  /** What it may not go below: easy ones forget to spend, and a big gun is worth saving for. */
  let keep = Math.round(purse * (1 - thrift.spend));
  const left = (): number => draft.rig.credits - keep;
  const add = (op: BuildOp): boolean => {
    if (draft.try(op) !== null) return false;
    ops.push(op);
    return true;
  };

  // Mending: the Core, what carries it and rolls it, then the rest, the most worn first.
  const core = coreMendCost(old);
  if (core > 0 && (old.core < 0.5 || core < purse * 0.35)) add({ t: 'mendCore' });
  const cab = new Set(plan.bays[0]!.beams.map((l) => l.a * 65536 + l.b));
  const worth = (b: Beam): number => b.wear + (cab.has(b.a * 65536 + b.b) ? 1 : 0);
  const jobs = [
    ...draft.rig.parts.filter((p) => p.wear > 0.3).map((p) => ({ need: p.wear + (isWheel(p.kind) ? 1.5 : 0.8), op: { t: 'mend', a: p.at } as BuildOp })),
    ...draft.rig.beams.filter((b) => b.wear > 0.25).map((b) => ({ need: worth(b), op: { t: 'mend', a: b.a, b: b.b } as BuildOp })),
  ].map((j, i) => ({ ...j, i })).sort((p, q) => q.need - p.need || p.i - q.i);
  for (const j of jobs) {
    if (left() < purse * 0.3 && j.need < 1) break;
    if (left() > 0) add(j.op);
  }

  const material = (mat: MaterialId, a: number, b: number): MaterialId =>
    thrift.cheap && mat === 'steel' && !cab.has(a * 65536 + b) && beamLength(a, b) <= MATERIALS[materialIndex('timber')]!.sound ? 'timber' : mat;
  const most = Math.max(2, Math.round(Math.min(plan.guns * thrift.guns, 1 + round * 1.25 * thrift.guns)));
  // --- what a rig flies by ---
  /** Free places for a part, in pairs from the middle outward: one side alone would turn it over. */
  const pairs = (kind: PartId): JointKey[][] => {
    const out: JointKey[][] = [];
    for (const f of plan.bays.flatMap((b) => b.fittings)) {
      if (!('kind' in f) || f.kind !== kind || !draft.has(f.at)) continue;
      const pair = out.find((p) => jointX(p[0]!) === -jointX(f.at) && jointY(p[0]!) === jointY(f.at));
      if (pair) pair.push(f.at); else out.push([f.at]);
    }
    return out.filter((p) => p.length === 2).map((p) => p.filter((at) => !draft.partAt(at))).filter((p) => p.length > 0);
  };
  /** Whether a flier can carry so much more. Before it has its thrusters: whether the first pair could. */
  const light = (more: number): boolean => {
    if (!plan.flies) return true;
    const { mass, lift } = flightOf(draft.rig, pull);
    return (round < FLIES_FROM ? (2 * THRUST_MASS) / pull : lift) >= (mass + more) * LIFT_LEAST;
  };
  /** Thrusters, all that it needs or none, then tanks. False: it cannot fly like this. */
  const wings = (): boolean => {
    if (!plan.flies) return true;
    if (round < FLIES_FROM) return light(0);
    const buy: JointKey[] = [];
    let { mass, lift } = flightOf(draft.rig, pull);
    for (const p of pairs('thruster')) {
      // (The other one of a pair of which one is lost always: with one side stronger it turns over.)
      if (lift >= mass * LIFT && p.length === 2) continue;
      buy.push(...p);
      lift += (THRUST_MASS * p.length) / pull;
      mass += PARTS[partIndex('thruster')]!.mass * p.length;
    }
    if (lift < mass * LIFT_LEAST || buy.length * partPrice('thruster') > draft.rig.credits) return light(0);
    for (const at of buy) add({ t: 'part', at, kind: 'thruster', facing: 90 });
    // Then what turns it in the air: without side jets it swings past every place it flies to.
    if (round > FLIES_FROM && gearOf(draft.rig).id !== 'jets') {
      if (left() < GEARS.find((g) => g.id === 'jets')!.price) return true;
      add({ t: 'gear', to: 'jets' });
    }
    for (const p of pairs('tank')) {
      if (flightOf(draft.rig, pull).seconds >= HOVER + HOVER_STEP * round || p.length * partPrice('tank') > left() * (gunsOf(draft.rig) < 2 ? 0.5 : 0.8) || !light(24)) break;
      for (const at of p) add({ t: 'part', at, kind: 'tank', facing: 90 });
    }
    return true;
  };
  const fit = (f: Fitting): void => {
    if (draft.partAt(f.at) || !draft.has(f.at)) return;
    // The side away from everybody gets its weapons later.
    if ('kind' in f) {
      if (f.kind === 'thruster' || f.kind === 'tank') return;
      const dear = f.kind !== 'wheel' && gunsOf(draft.rig) < Math.min(3, most);
      // Another wheel is one like those it has, or it would stand crooked.
      const kind = f.kind === 'wheel' ? draft.rig.parts.find((p) => isWheel(p.kind))?.kind ?? 'wheel' : f.kind;
      if (!dear && left() >= partPrice(kind)) add({ t: 'part', at: f.at, kind, facing: restFacing(kind, kind === 'thruster' && f.side !== 0 ? f.side : side) });
      return;
    }
    if (gunsOf(draft.rig) >= most || !light(30)) return;
    const kind = choose(plan.taste, f.slot, round, left(), draft.rig, rng);
    if (kind === 'later') { if (gunsOf(draft.rig) >= 3 && keep < 400) keep += 200; } else if (kind) add({ t: 'part', at: f.at, kind, facing: restFacing(kind, side) });
  };

  // How far it had got: the last bay of which something stands.
  let stage = 0;
  plan.bays.forEach((bay, i) => { if (bay.beams.some((l) => draft.beamAt(l.a, l.b))) stage = i; });
  const before = ops.length;
  const lay = (i: number): boolean => {
    const missing = plan.bays[i]!.beams.filter((l) => !draft.beamAt(l.a, l.b));
    let cost = 0;
    for (const l of missing) cost += beamPrice(material(l.mat, l.a, l.b), l.a, l.b);
    // A new bay whole or not at all; one that was shot to pieces as far as the money goes.
    if (cost > left() && i > stage) return false;
    let whole = true;
    for (const l of missing) {
      const op: BuildOp = { t: 'beam', a: l.a, b: l.b, mat: material(l.mat, l.a, l.b) };
      if (left() <= 0 || !add(op)) whole = false;
    }
    return whole || i <= stage;
  };
  for (let i = 0; i <= stage; i++) lay(i);
  wings();
  const by = (list: readonly Fitting[]): Fitting[] => [...list].sort((p, q) => Number(q.side === side) - Number(p.side === side));
  for (let i = 0; i <= stage; i++) for (const f of by(plan.bays[i]!.fittings)) fit(f);
  // What it gets about on: once it has two weapons, for a share of its money.
  const outfit = (purseUnder: number): void => {
    if (gunsOf(draft.rig) < 2 || round < 2) return;
    const had = ops.length;
    let spent = 0;
    const wheels = draft.rig.parts.filter((p) => isWheel(p.kind));
    const kind = plan.under.wheels.find((k) => PARTS[partIndex(k)]!.from <= round);
    if (kind && wheels.length > 0 && wheels.some((p) => p.kind !== kind)) {
      const swap = wheels.filter((p) => p.kind !== kind);
      const cost = swap.reduce((n, p) => n + partPrice(kind) - Math.floor(partPrice(p.kind) * (1 - p.wear) * REFUND), 0);
      // All of them or none. (They are a big piece of money: it may save for them a little.)
      if (cost <= left() && cost <= purseUnder * 1.6) {
        for (const p of swap) { add({ t: 'unpart', at: p.at }); add({ t: 'part', at: p.at, kind, facing: 0 }); }
        spent += cost;
        if (!fits(draft.rig)) {
          const again = ops.splice(0).slice(0, had);
          draft = new Draft(old, round);
          for (const op of again) add(op);
          spent = 0;
        }
      }
    }
    const gear = GEARS.find((g) => g.id === plan.under.gear)!;
    if (state.live && gearOf(draft.rig).id !== gear.id && spent + gear.price <= purseUnder && gear.price <= left() && add({ t: 'gear', to: gear.id })) spent += gear.price;
    const have = { engine: draft.rig.engine ?? 0, tread: draft.rig.tread ?? 0 };
    for (const what of plan.under.tune) {
      if (have[what] > 0) { have[what]--; continue; }
      const cost = tuneCost(draft.rig, what);
      if (cost === 0 || spent + cost > purseUnder || cost > left() || !add({ t: 'tune', what })) break;
      spent += cost;
    }
  };
  // (In a planned round, where every way is rehearsed first, weapons are worth more: there only what is left over.)
  if (state.live) outfit(purse * thrift.under);
  for (let i = stage + 1; i < plan.bays.length; i++) {
    // One bay in ten rounds would be a poor show: it always builds before it saves for weapons.
    const had = ops.length;
    if (!lay(i)) break;
    // Under a low roof it grows no further, or it would be set down somewhere else. And no heavier than it can fly.
    if (!fits(draft.rig) || !light(0) && !wings()) {
      const again = ops.splice(0).slice(0, had);
      draft = new Draft(old, round);
      for (const op of again) add(op);
      break;
    }
    wings();
    for (const f of by(plan.bays[i]!.fittings)) fit(f);
  }
  // Whatever is left over goes into what it gets about on, and makes the frame stronger.
  if (left() > 200) outfit(left() * 0.7);
  if (left() > 250) {
    for (const b of [...draft.rig.beams]) {
      if (left() < 120) break;
      if (b.mat === 'timber' && light(10)) add({ t: 'beam', a: b.a, b: b.b, mat: 'steel' });
    }
  }

  // Under its own weight: what is overloaded is made of steel; if it still folds, the last things built come off again.
  for (let n = 0; n < thrift.tests && ops.length > before; n++) {
    yield;
    const rest = restLoads(draft.rig, GRAVITY * pull);
    let bad = false;
    draft.rig.beams.forEach((b, i) => {
      if (Math.abs(rest.load[i]!) < 0.72) return;
      bad = true;
      if (b.mat !== 'steel') add({ t: 'beam', a: b.a, b: b.b, mat: 'steel' });
    });
    if (!bad && rest.moved < 14) break;
    if (bad && n < thrift.tests - 1) continue;
    const keepOps = Math.max(before, ops.length - 14);
    ops.length = keepOps;
    draft = new Draft(old, round);
    const again = ops.splice(0);
    for (const op of again) add(op);
  }
  wings();
  return { draft, ops };
}
