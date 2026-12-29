// Building between two battles: what may be bolted on, what it costs, what comes back when it is taken
// off again. Everything a player changes goes through `Draft`, one BuildOp at a time; each either
// happens completely or is refused with a reason, and leaves nothing hanging loose.

import {
  BEAMS_MAX, BEAMS_START, BEAMS_STEP, BUILD_OPS_MAX, CORE_MEND_MAX, CORE_MEND_PRICE, CRADLE_HALF, GEARS, MATERIALS, MEND_SHARE,
  PARTS, PARTS_MAX, REACH_DOWN, REACH_SIDE, REACH_UP, REFUND, SPLIT_OFF, TUNE_MOST, TUNE_PRICES, dearness, materialIndex, partIndex,
} from './constants';
import type { GearRow } from './constants';
import { missionOf } from './missions/index';
import { cradleKeys } from './physics';
import { GRID, jointKey, jointX, jointY } from './types';
import type { Beam, BuildOp, GearId, JointKey, MatchState, MaterialId, Part, PartId, Refusal, Result, Rig, TuneId } from './types';

export const CORE_KEY = jointKey(0, 0);
const RING = cradleKeys();
const RING_SET: ReadonlySet<number> = new Set(RING);
/** The beams of the cradle as pairs of points: eight around, eight spokes. */
const CRADLE_PAIRS: readonly (readonly [number, number])[] = [
  ...RING.map((k, i) => [k, RING[(i + 1) % 8]!] as const),
  ...RING.map((k) => [CORE_KEY, k] as const),
];

const NAMES: Readonly<Record<MaterialId | PartId, string>> = {
  timber: 'timber', steel: 'steel', stone: 'stone', cable: 'cable', plate: 'plate', reactive: 'reactive plate',
  wheel: 'wheel', bigwheel: 'big wheel', giantwheel: 'giant wheel', track: 'track', thruster: 'thruster', cannon: 'cannon', scatter: 'scattergun', mortar: 'mortar', drill: 'drill gun',
  railgun: 'railgun', cluster: 'cluster gun', howitzer: 'howitzer', emp: 'EMP gun', flak: 'flak gun', dome: 'dome', repair: 'repair bay', tank: 'fuel tank',
};
export function partName(kind: PartId): string {
  return NAMES[kind];
}

export function isMaterial(x: unknown): x is MaterialId {
  return typeof x === 'string' && x !== 'cradle' && MATERIALS.some((m) => m.id === x);
}
export function isPart(x: unknown): x is PartId {
  return typeof x === 'string' && PARTS.some((p) => p.id === x);
}
export function isJointKey(x: unknown): x is JointKey {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < 65536;
}

const refuse = (code: string, message: string): Refusal => ({ ok: false, code, message });
const beamId = (a: JointKey, b: JointKey): number => a * 65536 + b;

export function insideReach(key: JointKey): boolean {
  const x = jointX(key);
  const y = jointY(key);
  return x >= -REACH_SIDE && x <= REACH_SIDE && y >= -REACH_UP && y <= REACH_DOWN;
}
/** Length in grid steps, squared: a whole number, so comparisons are exact. */
function span2(a: JointKey, b: JointKey): number {
  const dx = jointX(a) - jointX(b);
  const dy = jointY(a) - jointY(b);
  return dx * dx + dy * dy;
}
export function beamLength(a: JointKey, b: JointKey): number {
  return Math.sqrt(span2(a, b)) * GRID;
}
/** The plain price per unit up to the sound length of the material, then exponentially more. */
export function beamPrice(mat: MaterialId, a: JointKey, b: JointKey): number {
  const row = MATERIALS[materialIndex(mat)]!;
  const len = beamLength(a, b);
  return Math.max(1, Math.round(len * row.price * dearness(row, len)));
}
export function partPrice(kind: PartId): number {
  return PARTS[partIndex(kind)]!.price;
}

/** What decides, beside the rig and its money, what may be built. In a match that is the round and nothing else. */
export interface BuildRules {
  /** The round of the match; parts are for sale from a round on. In a mission it does not matter. */
  readonly round: number;
  /** Beams a rig may have. */
  readonly beams: number;
  /** In a mission: all that is for sale. `gears`, `tunes`: missing if there are none. */
  readonly shop?: { readonly mats: readonly MaterialId[]; readonly parts: readonly PartId[]; readonly gears?: readonly GearId[]; readonly tunes?: true };
  /** In a mission: the parts that the rig came with have to stay on. */
  readonly keep?: true;
}
/** The rules of building in a state. Whatever takes the bare number of a round instead (`Draft`, `canBeam` ...) takes these, too, and for a mission it needs them. */
export function buildRules(state: MatchState): BuildRules {
  const def = missionOf(state);
  if (!def) return rulesOf(state.round);
  const { mats, parts, gears, tunes, keep } = def;
  return { round: state.round, beams: BEAMS_MAX, shop: { mats, parts, ...(gears ? { gears } : {}), ...(tunes ? { tunes } : {}) }, ...(keep ? { keep } : {}) };
}
function rulesOf(rules: number | BuildRules): BuildRules {
  return typeof rules === 'number' ? { round: rules, beams: Math.min(BEAMS_MAX, BEAMS_START + BEAMS_STEP * (Math.max(1, rules) - 1)) } : rules;
}
export function beamLimit(rules: number | BuildRules): number {
  return rulesOf(rules).beams;
}
/** Null if this is for sale, or why it is not. (A round decides only about parts; the gyro costs nothing and is there wherever there are other devices.) */
export function forSale(rules: number | BuildRules, id: MaterialId | PartId | GearId | TuneId): Refusal | null {
  const { shop, round } = rulesOf(rules);
  if (shop) {
    const { mats, parts, gears, tunes } = shop;
    const there = isMaterial(id) ? mats.includes(id) : isPart(id) ? parts.includes(id) : isGear(id) ? gears !== undefined && (id === 'gyro' || gears.includes(id)) : tunes === true;
    return there ? null : refuse('SHOP', `Not for sale in this mission: ${isMaterial(id) || isPart(id) ? NAMES[id] : isGear(id) ? GEAR_NAMES[id] : TUNE_NAMES[id]}.`);
  }
  const from = isPart(id) ? PARTS[partIndex(id)]!.from : 1;
  return from > round ? refuse('ROUND', `The ${partName(id as PartId)} is for sale from round ${from}.`) : null;
}
const mendPrice = (price: number, wear: number): number => Math.max(1, Math.ceil(price * wear * MEND_SHARE));
const usedValue = (price: number, wear: number): number => Math.floor(price * (1 - wear) * REFUND);

export const GEAR_NAMES: Readonly<Record<GearId, string>> = { gyro: 'gyro', jets: 'side jets', legs: 'push-off legs' };
export const TUNE_NAMES: Readonly<Record<TuneId, string>> = { engine: 'engine', tread: 'tread' };
export function isGear(x: unknown): x is GearId {
  return typeof x === 'string' && GEARS.some((g) => g.id === x);
}
export function gearOf(rig: Pick<Rig, 'gear'>): GearRow {
  return GEARS.find((g) => g.id === rig.gear) ?? GEARS[0]!;
}
/** How many steps of the engine or the tread a rig has. */
export function tuned(rig: Rig, what: TuneId): number {
  return rig[what] ?? 0;
}
/** What the next step costs; 0: there is none. */
export function tuneCost(rig: Rig, what: TuneId): number {
  return TUNE_PRICES[tuned(rig, what)] ?? 0;
}

/** What a rig is worth: the price of everything on it, less wear. */
export function rigWorth(rig: Rig): number {
  let sum = 0;
  for (const b of rig.beams) sum += beamPrice(b.mat, b.a, b.b) * (1 - b.wear);
  for (const p of rig.parts) sum += partPrice(p.kind) * (1 - p.wear);
  sum += gearOf(rig).price;
  for (const what of ['engine', 'tread'] as const) for (let i = 0; i < tuned(rig, what); i++) sum += TUNE_PRICES[i]!;
  return Math.round(sum);
}

/** Cost of making the Core whole again, as far as one round allows. 0: nothing to mend. */
export function coreMendCost(rig: Rig): number {
  return Math.min(CORE_MEND_MAX, Math.round((1 - rig.core) * 100)) * CORE_MEND_PRICE;
}

/** True if two beams run along the same line and share more than a point. */
function overlaps(a: JointKey, b: JointKey, c: JointKey, d: JointKey): boolean {
  const ax = jointX(a), ay = jointY(a);
  const ex = jointX(b) - ax, ey = jointY(b) - ay;
  const cx = jointX(c) - ax, cy = jointY(c) - ay;
  const dx = jointX(d) - ax, dy = jointY(d) - ay;
  if (ex * cy - ey * cx !== 0 || ex * dy - ey * dx !== 0) return false;
  const len = ex * ex + ey * ey;
  const s = cx * ex + cy * ey;
  const t = dx * ex + dy * ey;
  return Math.min(len, Math.max(s, t)) > Math.max(0, Math.min(s, t));
}

type Ends = Pick<Beam, 'a' | 'b' | 'line'>;
/** Whether a grid point lies on a beam between its ends, or so little beside it that the beam can be bent there. 0: right on it; -1: no. */
function besideBeam({ a, b, line }: Ends, at: JointKey): number {
  const [p, q] = line ?? [a, b];
  const ax = jointX(p), ay = jointY(p);
  const ex = jointX(q) - ax, ey = jointY(q) - ay;
  const px = jointX(at) - ax, py = jointY(at) - ay;
  const len2 = ex * ex + ey * ey;
  const along = px * ex + py * ey;
  const off = ex * py - ey * px;
  // (A half ends sooner than the line it came from.)
  const u = (jointX(a) - ax) * ex + (jointY(a) - ay) * ey;
  const v = (jointX(b) - ax) * ex + (jointY(b) - ay) * ey;
  return along > Math.min(u, v) && along < Math.max(u, v) && off * off <= SPLIT_OFF * SPLIT_OFF * len2 ? (off * off) / len2 : -1;
}
/** Whether a grid point is an end of a beam or a place on it where it could have a joint. */
export function liesOn(beam: Ends, at: JointKey): boolean {
  return beam.a === at || beam.b === at || besideBeam(beam, at) >= 0;
}

/** The grid points at which a beam can be given a joint (`split`). `line`: of a beam that has some already. Whether the rules allow each is another matter. */
export function splitPoints(a: JointKey, b: JointKey, line?: Beam['line']): JointKey[] {
  const [p, q] = line ?? [a, b];
  const ends: Ends = line ? { a, b, line } : { a, b };
  const ax = jointX(p), ay = jointY(p);
  const ex = jointX(q) - ax, ey = jointY(q) - ay;
  const n = Math.max(Math.abs(ex), Math.abs(ey));
  const out: JointKey[] = [];
  // (Of each row or column across the beam at most one point is near enough.)
  for (let i = 1; i < n; i++) {
    const at = jointKey(ax + Math.round((ex * i) / n), ay + Math.round((ey * i) / n));
    if (at !== CORE_KEY && at !== a && at !== b && besideBeam(ends, at) >= 0) out.push(at);
  }
  return out;
}

/**
 * What it takes to have a joint at a grid point that lies on beams: one split for each beam right through it, or else
 * for the nearest one beside it. None if there is a joint already, or no beam.
 */
export function splitOps(rig: Rig, at: JointKey): BuildOp[] {
  if (at === CORE_KEY || RING_SET.has(at) || rig.beams.some((b) => b.a === at || b.b === at)) return [];
  const on = rig.beams.map((b) => ({ b, off: besideBeam(b, at) })).filter((q) => q.off >= 0);
  const through = on.filter((q) => q.off === 0);
  let near = on[0];
  for (const q of on) if (q.off < near!.off) near = q;
  return (through.length > 0 ? through : near ? [near] : []).map(({ b }) => ({ t: 'split', a: b.a, b: b.b, at }));
}

/** All joints connected to the cradle through these beams. */
export function connectedJoints(beams: readonly Beam[]): Set<JointKey> {
  const next = new Map<number, number[]>();
  const link = (a: number, b: number): void => {
    const l = next.get(a);
    if (l) l.push(b);
    else next.set(a, [b]);
  };
  for (const b of beams) {
    link(b.a, b.b);
    link(b.b, b.a);
  }
  const seen = new Set<number>(RING);
  const todo = [...RING];
  while (todo.length > 0) {
    const l = next.get(todo.pop()!);
    if (l) for (const k of l) if (!seen.has(k)) { seen.add(k); todo.push(k); }
  }
  return seen;
}

export function copyRig(rig: Rig): Rig {
  return { ...rig, beams: rig.beams.map((b) => ({ ...b })), parts: rig.parts.map((p) => ({ ...p })), ...(rig.out ? { out: { ...rig.out } } : {}), ...(rig.earned ? { earned: { ...rig.earned } } : {}) };
}

function countOf(rig: Rig, kind: PartId): number {
  let n = 0;
  for (const p of rig.parts) if (p.kind === kind) n++;
  return n;
}
/** In a mission: how many given parts of this kind are off the rig at the moment. The next so many are free, also where the shop has none. */
export function inStock(state: MatchState, seat: number, rig: Rig, kind: PartId): number {
  const first = state.rigs[seat];
  return first && missionOf(state) ? Math.max(0, countOf(first, kind) - countOf(rig, kind)) : 0;
}

/** A rig being changed in one planning phase. The rig given in is not touched. */
export class Draft {
  readonly rig: Rig;
  readonly rules: BuildRules;
  /** What was paid for things bought in this plan: taking them off again undoes the cost. */
  private readonly newBeams = new Map<number, number>();
  private readonly newParts = new Map<number, number>();
  /** Beams ending at each joint. */
  private readonly ends = new Map<number, number>();
  private readonly index = new Map<number, Beam>();
  private coreMended = false;

  /** In a mission: how many parts of each kind the rig came with. */
  private readonly given = new Map<PartId, number>();

  /** `rules`: the round of a match, or `buildRules(state)`, which holds for missions, too. */
  constructor(rig: Rig, rules: number | BuildRules) {
    this.rig = copyRig(rig);
    this.rules = rulesOf(rules);
    if (this.rules.shop) for (const p of this.rig.parts) this.given.set(p.kind, (this.given.get(p.kind) ?? 0) + 1);
    for (const b of this.rig.beams) this.count(b, 1);
  }

  private count(b: Beam, by: 1 | -1): void {
    this.ends.set(b.a, (this.ends.get(b.a) ?? 0) + by);
    this.ends.set(b.b, (this.ends.get(b.b) ?? 0) + by);
    if (by > 0) this.index.set(beamId(b.a, b.b), b);
    else this.index.delete(beamId(b.a, b.b));
  }

  /** Whether the rig has this joint (the Core itself does not count: nothing bolts onto it). */
  has(key: JointKey): boolean {
    return RING_SET.has(key) || (this.ends.get(key) ?? 0) > 0;
  }
  beamAt(a: JointKey, b: JointKey): Beam | undefined {
    return this.index.get(a < b ? beamId(a, b) : beamId(b, a));
  }
  partAt(key: JointKey): Part | undefined {
    return this.rig.parts.find((p) => p.at === key);
  }

  private money(cost: number): Refusal | null {
    const left = this.rig.credits;
    return cost > left ? { ...refuse('MONEY', `That costs ${cost}, and there are ${left} credits left.`), cost, left } : null;
  }

  /** What would happen to this beam: its cost (a swap already less what the old one brings), or why not. */
  judgeBeam(a: JointKey, b: JointKey, mat: MaterialId): { ok: true; cost: number } | Refusal {
    if (a === b) return refuse('NO_LENGTH', 'A beam needs two different ends.');
    if (a === CORE_KEY || b === CORE_KEY) return refuse('CORE', 'Beams cannot be bolted onto the Core itself, only onto its cradle.');
    if (!insideReach(a) || !insideReach(b)) return refuse('GRID', 'That is outside the building area.');
    const row = MATERIALS[materialIndex(mat)]!;
    if (span2(a, b) * GRID * GRID > row.reach * row.reach) return refuse('REACH', `That is too long for ${NAMES[mat]}: it reaches ${row.reach / GRID} m.`);
    const old = this.beamAt(a, b);
    const ends = Number(this.has(a)) + Number(this.has(b));
    // From one place on a beam to another on the same one: an end would hang loose beside it. (From an end of a beam that has
    // no joints yet it may be meant so: the computer players build slender triangles that way.)
    if (!old && ends < 2 && this.rig.beams.some((o) => (ends === 0 || o.line !== undefined) && liesOn(o, a) && liesOn(o, b))) return refuse('ALONG', 'Both ends would be on the same beam.');
    if (ends === 0) return refuse('LOOSE', 'A beam has to start from the rig.');
    const none = old?.mat === mat ? null : forSale(this.rules, mat);
    if (none) return none;
    const price = beamPrice(mat, a, b);
    let cost = price;
    if (old) {
      if (old.mat === mat) return refuse('SAME', old.wear > 0 ? 'That beam is already there. It can be mended.' : 'That beam is already there.');
      cost -= this.refundBeam(old);
    } else {
      if (this.rig.beams.length >= this.rules.beams) return refuse('BEAMS', `A rig may have ${this.rules.beams} beams${this.rules.shop ? '' : ' in this round'}.`);
      for (const [c, d] of CRADLE_PAIRS) if (overlaps(a, b, c, d)) return refuse('ALONG', 'That would lie exactly along the cradle.');
      for (const o of this.rig.beams) if (overlaps(a, b, o.a, o.b)) return refuse('ALONG', 'That would lie exactly along another beam.');
    }
    return this.money(cost) ?? { ok: true, cost };
  }

  /** Why this beam cannot have a joint there, or null. */
  judgeSplit(a: JointKey, b: JointKey, at: JointKey): Refusal | null {
    const beam = this.beamAt(a, b);
    if (!beam) return refuse('NO_BEAM', 'There is no beam there.');
    if (at === CORE_KEY) return refuse('CORE', 'Beams cannot be bolted onto the Core itself, only onto its cradle.');
    if (!insideReach(at) || besideBeam(beam, at) < 0) return refuse('OFF', 'That point is not on the beam.');
    if (this.rig.beams.length >= this.rules.beams) return refuse('BEAMS', `A rig may have ${this.rules.beams} beams${this.rules.shop ? '' : ' in this round'}, and a joint makes two out of one.`);
    // Bent a little, a half could come to lie along something else.
    for (const [p, q] of [[beam.a, at], [at, beam.b]] as const) {
      for (const [c, d] of CRADLE_PAIRS) if (overlaps(p, q, c, d)) return refuse('ALONG', 'A half would lie exactly along the cradle.');
      for (const o of this.rig.beams) if (o !== beam && overlaps(p, q, o.a, o.b)) return refuse('ALONG', 'A half would lie exactly along another beam.');
    }
    return null;
  }

  private refundBeam(b: Beam): number {
    const paid = this.newBeams.get(beamId(b.a, b.b));
    // (In a mission all that was not bought in this plan was given.)
    return paid ?? (this.rules.shop ? 0 :  usedValue(beamPrice(b.mat, b.a, b.b), b.wear));
  }
  /**
   * In a mission only the parts beyond the number of that kind which was given are paid for, whichever they are and in whatever order they
   * came: a given one that is taken off lies in stock, and the next of its kind is free.
   */
  private refundPart(p: Part): number {
    if (this.rules.shop) return countOf(this.rig, p.kind) > (this.given.get(p.kind) ?? 0) ? partPrice(p.kind) : 0;
    return this.newParts.get(p.at) ?? usedValue(partPrice(p.kind), p.wear);
  }
  /** Whether this part came with the rig of a mission that wants it to stay on. */
  kept(p: Part): boolean {
    return this.rules.keep === true && !this.newParts.has(p.at);
  }

  private dropPart(p: Part): void {
    this.rig.credits += this.refundPart(p);
    this.newParts.delete(p.at);
    this.rig.parts.splice(this.rig.parts.indexOf(p), 1);
  }
  private dropBeam(b: Beam): void {
    this.rig.credits += this.refundBeam(b);
    this.newBeams.delete(beamId(b.a, b.b));
    this.count(b, -1);
    this.rig.beams.splice(this.rig.beams.indexOf(b), 1);
  }

  /** One change. Returns null if it was made, or why it was not (then nothing has changed). */
  try(op: BuildOp): Refusal | null {
    const rig = this.rig;
    switch (op.t) {
      case 'beam': {
        const a = Math.min(op.a, op.b);
        const b = Math.max(op.a, op.b);
        const judged = this.judgeBeam(a, b, op.mat);
        if (!judged.ok) return judged;
        rig.credits -= judged.cost;
        const old = this.beamAt(a, b);
        if (old) {
          old.mat = op.mat;
          old.wear = 0;
        } else {
          const beam: Beam = { a, b, mat: op.mat, wear: 0 };
          rig.beams.push(beam);
          this.count(beam, 1);
        }
        this.newBeams.set(beamId(a, b), beamPrice(op.mat, a, b));
        return null;
      }
      case 'cut': {
        const beam = this.beamAt(op.a, op.b);
        if (!beam) {
          const cradle = CRADLE_PAIRS.some(([c, d]) => (c === op.a && d === op.b) || (c === op.b && d === op.a));
          return cradle ? refuse('CRADLE', 'The cradle holds the Core and cannot be taken apart.') : refuse('NO_BEAM', 'There is no beam there.');
        }
        if (this.rules.keep) {
          const still = connectedJoints(rig.beams.filter((b) => b !== beam));
          const part = rig.parts.find((p) => this.kept(p) && !still.has(p.at));
          if (part) return refuse('KEPT', `That beam carries the ${NAMES[part.kind]}, which has to stay on in this mission.`);
        }
        this.dropBeam(beam);
        // Whatever hung on it alone goes too, by the same prices.
        const held = connectedJoints(rig.beams);
        for (const b of [...rig.beams]) if (!held.has(b.a)) this.dropBeam(b);
        for (const p of [...rig.parts]) if (!held.has(p.at)) this.dropPart(p);
        return null;
      }
      case 'split': {
        const no = this.judgeSplit(op.a, op.b, op.at);
        if (no) return no;
        const beam = this.beamAt(op.a, op.b)!;
        const paid = this.newBeams.get(beamId(beam.a, beam.b));
        const line = beam.line ?? ([beam.a, beam.b] as const);
        const half = (p: JointKey, q: JointKey): Beam => ({ a: Math.min(p, q), b: Math.max(p, q), mat: beam.mat, wear: beam.wear, line });
        const one = half(beam.a, op.at);
        const two = half(op.at, beam.b);
        this.newBeams.delete(beamId(beam.a, beam.b));
        this.count(beam, -1);
        rig.beams.splice(rig.beams.indexOf(beam), 1, one, two);
        this.count(one, 1);
        this.count(two, 1);
        // Taken off again in the same round, both together bring what the whole one cost.
        if (paid !== undefined) {
          const l1 = beamLength(one.a, one.b);
          const share = Math.round((paid * l1) / (l1 + beamLength(two.a, two.b)));
          this.newBeams.set(beamId(one.a, one.b), share);
          this.newBeams.set(beamId(two.a, two.b), paid - share);
        }
        return null;
      }
      case 'part': {
        const facing = ((Math.round(op.facing) % 360) + 360) % 360;
        const row = PARTS[partIndex(op.kind)]!;
        const stock = countOf(rig, op.kind) < (this.given.get(op.kind) ?? 0), price = stock ? 0 : row.price;
        const none = stock ? null : forSale(this.rules, op.kind);
        const old = this.partAt(op.at);
        // The same part again: it is turned round, for nothing.
        if (old && old.kind === op.kind) {
          if (old.facing === facing) return refuse('SAME', `The ${NAMES[op.kind]} already points that way.`);
          old.facing = facing;
          return null;
        }
        if (old) return refuse('TAKEN', `There is a ${NAMES[old.kind]} on that joint.`);
        if (op.at === CORE_KEY || !this.has(op.at)) return refuse('NO_JOINT', 'A part needs a joint of the rig to sit on.');
        if (none) return none;
        if (rig.parts.length >= PARTS_MAX) return refuse('PARTS', `A rig may have ${PARTS_MAX} parts.`);
        const short = this.money(price);
        if (short) return short;
        rig.credits -= price;
        rig.parts.push({ at: op.at, kind: op.kind, facing, wear: 0 });
        this.newParts.set(op.at, price);
        return null;
      }
      case 'unpart': {
        const part = this.partAt(op.at);
        if (!part) return refuse('NO_PART', 'There is no part on that joint.');
        if (this.kept(part)) return refuse('KEPT', `The ${NAMES[part.kind]} has to stay on in this mission.`);
        this.dropPart(part);
        return null;
      }
      case 'mend': {
        const beam = op.b === undefined ? undefined : this.beamAt(op.a, op.b);
        const part = op.b === undefined ? this.partAt(op.a) : undefined;
        const thing = beam ?? part;
        if (!thing) return op.b === undefined ? refuse('NO_PART', 'There is no part on that joint.') : refuse('NO_BEAM', 'There is no beam there.');
        if (thing.wear <= 0) return refuse('WHOLE', 'There is nothing to mend.');
        const cost = mendPrice(beam ? beamPrice(beam.mat, beam.a, beam.b) : partPrice(part!.kind), thing.wear);
        const short = this.money(cost);
        if (short) return short;
        rig.credits -= cost;
        thing.wear = 0;
        return null;
      }
      case 'mendCore': {
        if (this.coreMended) return refuse('ONCE', 'The Core can be mended once per round.');
        const cost = coreMendCost(rig);
        if (cost <= 0) return refuse('WHOLE', 'The Core is whole.');
        const short = this.money(cost);
        if (short) return short;
        rig.credits -= cost;
        rig.core = Math.min(1, Math.round((rig.core + CORE_MEND_MAX / 100) * 1000) / 1000);
        this.coreMended = true;
        return null;
      }
      case 'tune': {
        if (tuned(rig, op.what) >= TUNE_MOST) return refuse('BEST', `The ${TUNE_NAMES[op.what]} cannot get any better.`);
        const none = forSale(this.rules, op.what);
        if (none) return none;
        const cost = tuneCost(rig, op.what);
        const short = this.money(cost);
        if (short) return short;
        rig.credits -= cost;
        rig[op.what] = tuned(rig, op.what) + 1;
        return null;
      }
      case 'gear': {
        const row = GEARS.find((g) => g.id === op.to);
        if (!row) return refuse('NO_GEAR', 'There is no such device.');
        if (gearOf(rig).id === row.id) return refuse('SAME', `The rig has the ${GEAR_NAMES[row.id]} already.`);
        const none = forSale(this.rules, row.id);
        if (none) return none;
        const short = this.money(row.price);
        if (short) return short;
        rig.credits -= row.price;
        if (row.id === 'gyro') delete rig.gear;
        else rig.gear = row.id;
        return null;
      }
    }
  }
}

/** The rig after these changes, paid for. Refuses the first illegal one. The state is not changed. */
export function applyBuild(state: MatchState, seat: number, ops: readonly BuildOp[]): Result<Rig> {
  const rig = state.rigs[seat];
  if (!rig) return refuse('NO_RIG', 'There is no such rig.');
  if (!rig.alive || state.over) return refuse('OUT', 'This rig is out of the match.');
  if (ops.length > BUILD_OPS_MAX) return refuse('PLAN_TOO_LONG', 'This plan has too many steps.');
  if (state.mission !== undefined && seat !== 0 && ops.length > 0) return refuse('SEAT', 'In a mission only the player builds.');
  const draft = new Draft(rig, buildRules(state));
  for (const op of ops) {
    const no = draft.try(op);
    if (no) return no;
  }
  return { ok: true, value: draft.rig };
}

/** Cost of one beam, or why it cannot be built. `rig` is the rig with the plan's changes so far. */
export function canBeam(rig: Rig, rules: number | BuildRules, a: JointKey, b: JointKey, mat: MaterialId): { ok: true; cost: number } | Refusal {
  return new Draft(rig, rules).judgeBeam(Math.min(a, b), Math.max(a, b), mat);
}

/** The steps that mend everything worn more than `least`, cheapest first, as far as the money goes. */
export function mendOps(rig: Rig, least = 0): BuildOp[] {
  const jobs: { cost: number; op: BuildOp }[] = [];
  for (const b of rig.beams) if (b.wear > least) jobs.push({ cost: mendPrice(beamPrice(b.mat, b.a, b.b), b.wear), op: { t: 'mend', a: b.a, b: b.b } });
  for (const p of rig.parts) if (p.wear > least) jobs.push({ cost: mendPrice(partPrice(p.kind), p.wear), op: { t: 'mend', a: p.at } });
  const order = jobs.map((_, i) => i).sort((i, j) => jobs[i]!.cost - jobs[j]!.cost || i - j);
  let left = rig.credits;
  const out: BuildOp[] = [];
  for (const i of order) {
    if (jobs[i]!.cost > left) break;
    left -= jobs[i]!.cost;
    out.push(jobs[i]!.op);
  }
  return out;
}

/** The rig everybody starts with: wheels, a cannon, and a coat of plate all round the Core. */
export function startingRig(seat: number, facing: number): Rig {
  const rig: Rig = { seat, alive: true, x: 0, y: 0, core: 1, credits: 0, beams: [], parts: [], outRound: 0, damageDealt: 0 };
  const beam = (ax: number, ay: number, bx: number, by: number, mat: MaterialId): void => {
    const p = jointKey(ax, ay);
    const q = jointKey(bx, by);
    rig.beams.push({ a: Math.min(p, q), b: Math.max(p, q), mat, wear: 0 });
  };
  const H = CRADLE_HALF;
  for (const s of [-1, 1]) {
    // Wheel, shoulder and roof on each side, with plate on the outside.
    beam(H * s, H, 4 * s, 3, 'steel');
    beam(H * s, 0, 4 * s, 3, 'steel');
    beam(H * s, 0, 4 * s, -1, 'steel');
    beam(H * s, -H, 4 * s, -1, 'steel');
    beam(4 * s, -1, 4 * s, 3, 'plate');
    beam(H * s, -H, 2 * s, -4, 'steel');
    beam(4 * s, -1, 2 * s, -4, 'plate');
    beam(0, -H, 2 * s, -4, 'steel');
    beam(2 * s, -4, 0, -5, 'plate');
    rig.parts.push({ at: jointKey(4 * s, 3), kind: 'wheel', facing: 0, wear: 0 });
  }
  beam(0, -H, 0, -5, 'steel');
  rig.parts.push({ at: jointKey(0, -5), kind: 'cannon', facing, wear: 0 });
  return rig;
}
