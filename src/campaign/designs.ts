// Saved designs: a rig without its wear and its money, under a name. Loading one means finding the steps of building that turn
// the rig that stands there into it. The rules of building are never repeated here: every step is tried on a `Draft` with
// plenty of money first, which gives the order, and `applyBuild` judges the whole at the end.

import { CORE_KEY, Draft, GEAR_NAMES, TUNE_NAMES, applyBuild, connectedJoints, gearOf, insideReach, isGear, isJointKey, isMaterial, isPart, partName, tuned } from '../sim/build';
import { BEAMS_MAX, PARTS_MAX, TUNE_MOST } from '../sim/constants';
import type { MissionDef } from '../sim/missions/types';
import { wholeAngle } from '../sim/plan';
import type { Beam, BuildOp, GearId, JointKey, MatchState, MaterialId, PartId, Refusal, Rig, TuneId } from '../sim/types';
import { cleanName, sameName } from '../session/room';
import { isCount, isFacing, isObj } from './read';

export const DESIGNS_MAX = 24;
export const DESIGN_NAME_MAX = 20;

/** `line`: only on what is left of a beam that got joints, as in `Beam`. */
export interface DesignBeam { a: JointKey; b: JointKey; mat: MaterialId; line?: readonly [JointKey, JointKey] }
export interface DesignPart { at: JointKey; kind: PartId; facing: number }
export interface Design {
  name: string;
  beams: DesignBeam[];
  parts: DesignPart[];
  /** Missing: the gyro, and no steps. */
  gear?: GearId;
  engine?: number;
  tread?: number;
}

/** What the shop has, and whether the first rig's parts have to stay: a mission can be handed in as it is. */
export type DesignLimits = Pick<MissionDef, 'mats' | 'parts' | 'gears' | 'tunes' | 'keep'>;
export type Ware = MaterialId | PartId | GearId | TuneId;
/**
 * MONEY: `missing` credits. SHOP: `lacks` is not for sale. KEEP: a part that has to stay is in the way. Any other code comes
 * from the rules of building.
 */
export type DesignRefusal = { ok: false; code: string; message: string; missing?: number; lacks?: Ware[] };
export type DesignSteps = { ok: true; ops: BuildOp[]; cost: number } | DesignRefusal;

/** Cleaned and cut to length; may be empty. */
export function cleanDesignName(raw: unknown): string {
  return Array.from(cleanName(raw)).slice(0, DESIGN_NAME_MAX).join('').trim();
}

export function designOf(rig: Rig, name: string): Design {
  return {
    name: cleanDesignName(name) || 'Rig',
    beams: rig.beams.map(({ a, b, mat, line }) => ({ a, b, mat, ...(line ? { line: [line[0], line[1]] as const } : {}) })),
    parts: rig.parts.map(({ at, kind, facing }) => ({ at, kind, facing })),
    ...(rig.gear && rig.gear !== 'gyro' ? { gear: rig.gear } : {}), ...(rig.engine ? { engine: rig.engine } : {}), ...(rig.tread ? { tread: rig.tread } : {}),
  };
}

const pairId = (a: JointKey, b: JointKey): number => a * 65536 + b;
const lineOf = (b: Pick<Beam, 'a' | 'b' | 'line'>): readonly [JointKey, JointKey] => b.line ?? [b.a, b.b];

/** The beams of a design that were one before they got joints. */
interface Whole { line: readonly [JointKey, JointKey]; points: JointKey[]; mats: MaterialId[]; pieces: DesignBeam[]; done: boolean }

function wholesOf(design: Design, done: boolean): Map<DesignBeam, Whole> {
  const byLine = new Map<number, Whole>();
  const out = new Map<DesignBeam, Whole>();
  for (const b of design.beams) {
    if (!b.line) continue;
    const id = pairId(b.line[0], b.line[1]);
    let w = byLine.get(id);
    if (!w) byLine.set(id, w = { line: b.line, points: [], mats: [], pieces: [], done });
    for (const k of [b.a, b.b]) if (k !== b.line[0] && k !== b.line[1] && !w.points.includes(k)) w.points.push(k);
    if (!w.mats.includes(b.mat)) w.mats.push(b.mat);
    w.pieces.push(b);
    out.set(b, w);
  }
  return out;
}

/** Enough for any rig; and a round in which everything is for sale: what this match allows is judged at the end. */
const PLENTY = 1e9;
const LATE = 99;
const UNBUILDABLE: DesignRefusal = { ok: false, code: 'FORM', message: 'This design cannot be built here.' };

/** How to go about it. `gentle`: a beam that is in the way stays until nothing hangs on it any more. `whole`: beams with joints are built whole and then split. */
interface Way { gentle: boolean; whole: boolean }

function stepsTo(from: Rig, design: Design, keep: boolean, { gentle, whole }: Way): { ok: true; ops: BuildOp[]; bought: Set<Ware> } | DesignRefusal {
  const draft = new Draft({ ...from, credits: PLENTY }, LATE);
  const ops: BuildOp[] = [];
  const bought = new Set<Ware>();
  const go = (op: BuildOp): boolean => {
    if (draft.try(op)) return false;
    ops.push(op);
    return true;
  };
  const wanted = new Set(design.beams.map(b => pairId(b.a, b.b)));
  const isWanted = (b: Beam): boolean => wanted.has(pairId(b.a, b.b));
  const parts = new Map(design.parts.map(p => [p.at, p]));

  if (keep) {
    const joints = connectedJoints(design.beams.map(b => ({ ...b, wear: 0 })));
    for (const p of from.parts) {
      const there = parts.get(p.at);
      if (there ? there.kind !== p.kind : !joints.has(p.at)) {
        return { ok: false, code: 'KEEP', message: `The ${partName(p.kind)} has to stay, and this design has no place for it.` };
      }
      if (!there) parts.set(p.at, { at: p.at, kind: p.kind, facing: p.facing });
    }
  }

  const wholes = wholesOf(design, !whole);
  const split = (w: Whole): void => {
    for (const at of w.points) {
      const piece = draft.rig.beams.find(b => {
        const [p, q] = lineOf(b);
        return p === w.line[0] && q === w.line[1] && draft.judgeSplit(b.a, b.b, at) === null;
      });
      if (piece) go({ t: 'split', a: piece.a, b: piece.b, at });
    }
  };
  // What stands there already gets its joints first, so that its pieces can stay.
  for (const w of new Set(wholes.values())) if (!wanted.has(pairId(w.line[0], w.line[1]))) split(w);
  for (const p of [...draft.rig.parts]) if (parts.get(p.at)?.kind !== p.kind) go({ t: 'unpart', at: p.at });

  /** Nothing that is wanted hangs on this beam alone. */
  const harmless = (beam: Beam): boolean => {
    const held = connectedJoints(draft.rig.beams.filter(b => b !== beam));
    return draft.rig.beams.every(b => b === beam || !isWanted(b) || held.has(b.a)) && draft.rig.parts.every(p => held.has(p.at));
  };
  const clear = (all: boolean): boolean => {
    let cut = false;
    for (const b of [...draft.rig.beams]) if (!isWanted(b) && (all || harmless(b)) && go({ t: 'cut', a: b.a, b: b.b })) cut = true;
    return cut;
  };
  const build = (a: JointKey, b: JointKey, mat: MaterialId): boolean => {
    if (!go({ t: 'beam', a, b, mat })) return false;
    bought.add(mat);
    return true;
  };
  // Round after round whatever can be done now, since a beam has to start from the rig. Each beam is built, split and cut only
  // so often, so this ends by itself; the limit is there for rigs from strange files.
  for (let round = 0; ; round++) {
    if (round > 4 * BEAMS_MAX) return UNBUILDABLE;
    let moved = clear(!gentle);
    let missing = 0;
    for (const w of design.beams) {
      const old = draft.beamAt(w.a, w.b);
      if (old?.mat === w.mat) continue;
      missing++;
      const of = wholes.get(w);
      if (old || !of || of.done) {
        if (build(w.a, w.b, w.mat)) moved = true;
      } else if (of.mats.some(mat => build(of.line[0], of.line[1], mat))) {
        of.done = true;
        split(of);
        moved = true;
      }
    }
    if (moved) continue;
    if (missing === 0 && draft.rig.beams.every(isWanted)) break;
    // Stuck. A beam that cannot stand there whole is built in its pieces; then what is in the way goes, whatever hangs on it.
    const stuck = [...wholes.values()].find(w => !w.done && w.pieces.some(p => !draft.beamAt(p.a, p.b)));
    if (stuck) stuck.done = true;
    else if (!clear(true)) return UNBUILDABLE;
  }

  for (const p of parts.values()) {
    const old = draft.partAt(p.at);
    if (old?.facing === p.facing) continue;
    if (!go({ t: 'part', at: p.at, kind: p.kind, facing: p.facing })) return UNBUILDABLE;
  }
  // (Those that were given are not bought, wherever they are now.)
  const many = (rig: Rig, kind: PartId): number => rig.parts.filter(p => p.kind === kind).length;
  for (const { kind } of draft.rig.parts) if (many(draft.rig, kind) > many(from, kind)) bought.add(kind);
  // (Going back to the gyro costs nothing, and a rig that is tuned better than the design stays so.)
  const gear = design.gear ?? 'gyro';
  if (gearOf(draft.rig).id !== gear && go({ t: 'gear', to: gear })) bought.add(gear);
  for (const what of ['engine', 'tread'] as const) {
    while (tuned(draft.rig, what) < (design[what] ?? 0) && go({ t: 'tune', what })) bought.add(what);
  }
  return { ok: true, ops, bought };
}

function wareName(x: Ware): string {
  if (isPart(x)) return partName(x);
  if (isGear(x)) return GEAR_NAMES[x];
  if (x === 'engine' || x === 'tread') return `${TUNE_NAMES[x]} tuning`;
  return x === 'reactive' ? 'reactive plate' : x;
}
function lacking(bought: ReadonlySet<Ware>, limits: DesignLimits): Ware[] {
  return [...bought].filter(x => (isMaterial(x) ? !limits.mats.includes(x) : isPart(x) ? !limits.parts.includes(x) : isGear(x) ? !limits.gears || (x !== 'gyro' && !limits.gears.includes(x)) : !limits.tunes));
}

/**
 * The steps that turn the rig of this seat, as it stands in the state (in a mission: its first rig), into the design; they are a
 * whole build, not an addition to one. What is there already in the same place stays and costs nothing. Or why it cannot be done.
 * `limits`: the mission, if it is one.
 */
export function designOps(state: MatchState, seat: number, design: Design, limits?: DesignLimits): DesignSteps {
  const start = applyBuild(state, seat, []);
  if (!start.ok) return start;
  const money = start.value.credits;
  // A device that is given stays where the shop has none at all. (Where it has some, the gyro is there for nothing.)
  const own = gearOf(start.value).id;
  const goal: Design = limits && !design.gear && own !== 'gyro' && !limits.gears ? { ...design, gear: own } : design;
  let no: DesignRefusal | null = null;
  // The later ways are for the rare rig where the first one is not possible, or takes more money on the way than there is.
  const ways: Way[] = [true, false].flatMap(whole => [true, false].map(gentle => ({ gentle, whole })));
  for (const way of goal.beams.some(b => b.line) ? ways : ways.slice(0, 2)) {
    const steps = stepsTo(start.value, goal, limits?.keep === true, way);
    if (!steps.ok) { no ??= steps; continue; }
    const lacks = limits ? lacking(steps.bought, limits) : [];
    if (lacks.length > 0) { no ??= { ok: false, code: 'SHOP', message: `Not in this shop: ${lacks.map(wareName).join(', ')}.`, lacks }; continue; }
    const got = applyBuild(state, seat, steps.ops);
    if (got.ok) return { ok: true, ops: steps.ops, cost: money - got.value.credits };
    if (got.code !== 'MONEY') { no ??= got; continue; }
    const missing = missingFor(state, seat, steps.ops, money, got);
    if (!no || (no.missing !== undefined && missing < no.missing)) no = { ok: false, code: 'MONEY', message: `Too dear: ${missing} credits are missing.`, missing };
  }
  return no ?? UNBUILDABLE;
}

/** How much more money these steps need: tried with plenty of it. */
function missingFor(state: MatchState, seat: number, ops: readonly BuildOp[], money: number, no: Refusal): number {
  const rich: MatchState = { ...state, rigs: state.rigs.map((r, i) => (i === seat ? { ...r, credits: r.credits + PLENTY } : r)) };
  const got = applyBuild(rich, seat, ops);
  const short = got.ok ? PLENTY - got.value.credits : 0;
  // (Where the money would be enough in the end, but not on the way there, at least that step is too dear.)
  return Math.max(1, short > 0 ? short : (no.cost ?? money + 1) - (no.left ?? money));
}

/** A design from outside, rebuilt from known fields; null if any of it is not understood. */
export function readDesign(x: unknown): Design | null {
  if (!isObj(x) || !Array.isArray(x.beams) || !Array.isArray(x.parts) || x.beams.length > BEAMS_MAX || x.parts.length > PARTS_MAX) return null;
  const name = cleanDesignName(x.name);
  if (name === '') return null;
  const isPlace = (k: unknown): k is JointKey => isJointKey(k) && k !== CORE_KEY && insideReach(k);
  const pairs = new Set<number>();
  const beams: DesignBeam[] = [];
  for (const b of x.beams as unknown[]) {
    if (!isObj(b) || !isPlace(b.a) || !isPlace(b.b) || b.a >= b.b || !isMaterial(b.mat) || pairs.has(pairId(b.a, b.b))) return null;
    pairs.add(pairId(b.a, b.b));
    const beam: DesignBeam = { a: b.a, b: b.b, mat: b.mat };
    if (b.line !== undefined) {
      const [p, q, more] = Array.isArray(b.line) ? (b.line as unknown[]) : [];
      if (!isPlace(p) || !isPlace(q) || p >= q || more !== undefined) return null;
      beam.line = [p, q];
    }
    beams.push(beam);
  }
  const places = new Set<number>();
  const parts: DesignPart[] = [];
  for (const p of x.parts as unknown[]) {
    if (!isObj(p) || !isPlace(p.at) || !isPart(p.kind) || !isFacing(p.facing) || places.has(p.at)) return null;
    places.add(p.at);
    parts.push({ at: p.at, kind: p.kind, facing: wholeAngle(p.facing) });
  }
  const step = (n: unknown): number => (isCount(n, TUNE_MOST) ? n : 0);
  if (x.gear !== undefined && !isGear(x.gear)) return null;
  return {
    name, beams, parts, ...(x.gear && x.gear !== 'gyro' ? { gear: x.gear } : {}),
    ...(step(x.engine) ? { engine: step(x.engine) } : {}), ...(step(x.tread) ? { tread: step(x.tread) } : {}),
  };
}

/**
 * Designs from outside: those that are understood, each name once. `unread`: the others as they are, as far as they look like designs:
 * a newer version may know their parts, so whoever writes back to the same place puts them back, too.
 */
export function readDesigns(x: unknown): { designs: Design[]; dropped: number; unread: { name: string }[] } {
  const designs: Design[] = [], unread: { name: string }[] = [];
  const all = Array.isArray(x) ? (x as unknown[]) : [];
  for (const raw of all.slice(0, 4 * DESIGNS_MAX)) {
    const d = designs.length < DESIGNS_MAX ? readDesign(raw) : null;
    const name = d && freeName(designs, d);
    if (d && name !== null) designs.push({ ...d, name });
    else if (!d && isObj(raw) && typeof raw.name === 'string') unread.push(raw as { name: string });
  }
  return { designs, dropped: all.length - designs.length, unread };
}

/** With this design; one of the same name is replaced. */
export function addDesign(designs: readonly Design[], design: Design): { ok: true; designs: Design[]; replaced: boolean } | Refusal {
  const at = designs.findIndex(d => sameName(d.name, design.name));
  if (at >= 0) return { ok: true, designs: designs.map((d, i) => (i === at ? design : d)), replaced: true };
  if (designs.length >= DESIGNS_MAX) return { ok: false, code: 'FULL', message: `There is room for ${DESIGNS_MAX} designs. Delete one first.` };
  return { ok: true, designs: [...designs, design], replaced: false };
}
export function withoutDesign(designs: readonly Design[], name: string): Design[] {
  return designs.filter(d => !sameName(d.name, name));
}

/** The same rig, whatever its name and in whatever order it was built. */
export function sameRig(x: Design, y: Design): boolean {
  const form = (d: Design): string => JSON.stringify([
    d.beams.map(b => `${pairId(b.a, b.b)} ${b.mat}`).sort(), d.parts.map(p => `${p.at} ${p.kind} ${p.facing}`).sort(), d.gear ?? 'gyro', d.engine ?? 0, d.tread ?? 0,
  ]);
  return form(x) === form(y);
}
/** "Tower" and 2: "Tower 2". */
export function numbered(name: string, n: number): string {
  const end = ` ${n}`;
  return Array.from(name).slice(0, DESIGN_NAME_MAX - end.length).join('').trim() + end;
}

/**
 * Where a design has its place among others: under its own name, or with a number if another rig has that. `there`: the same rig is there
 * already under that name. `taken`: names of rigs that this version cannot read, so that they are never the same.
 */
export function placeFor(designs: readonly Design[], d: Design, taken: readonly string[] = []): { name: string; there: boolean } {
  let name = d.name;
  for (let n = 2; ; n++) {
    const there = designs.find(o => sameName(o.name, name));
    if (there && sameRig(there, d)) return { name: there.name, there: true };
    if (!there && !taken.some(o => sameName(o, name))) return { name, there: false };
    name = numbered(d.name, n);
  }
}
/** The name under which a design can be added. Null: it is there already. */
function freeName(designs: readonly Design[], d: Design): string | null {
  const place = placeFor(designs, d);
  return place.there ? null : place.name;
}

/**
 * All of `own`, and those of `more` that are not there yet; one whose name is taken by another rig gets a number. `left`: how many
 * found no room.
 */
export function mergeDesigns(own: readonly Design[], more: readonly Design[]): { designs: Design[]; added: number; left: number } {
  const designs = [...own];
  let left = 0;
  for (const d of more) {
    const name = freeName(designs, d);
    if (name === null) continue;
    if (designs.length >= DESIGNS_MAX) left++;
    else designs.push({ ...d, name });
  }
  return { designs, added: designs.length - own.length, left };
}
