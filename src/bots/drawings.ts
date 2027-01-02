// What the computer players want to build. Each character has a drawing of its own that grows out of the
// starting rig, bay by bay, the most important first. A bay is a piece that holds by itself (every new joint
// is tied to the rest by at least two beams that form a triangle), so a rig is sound after each one.

import { beamLength } from '../sim/build';
import { MATERIALS, materialIndex } from '../sim/constants';
import { hash3, makeRng, rngFloat, rngRange } from '../sim/fixed';
import type { Rng } from '../sim/fixed';
import { jointKey } from '../sim/types';
import type { GearId, JointKey, MatchState, MaterialId, PartId, TuneId } from '../sim/types';

/** Those that drive (and hop). Who plays what is drawn in plan.ts; some of them fly instead, see `drawnFor`. */
export type Character = 'crawler' | 'tower' | 'hopper' | 'broadside' | 'scavenger' | 'bastion' | 'gantry' | 'flier';
export const CHARACTERS: readonly Character[] = ['crawler', 'tower', 'hopper', 'broadside', 'scavenger', 'bastion', 'gantry'];

/** What goes on a joint: a part, or a place for a weapon of a kind that is chosen when it is bought. */
export type Slot = 'light' | 'arc' | 'heavy' | 'emp';
export type Fitting = { at: JointKey; side: -1 | 0 | 1 } & ({ slot: Slot } | { kind: PartId });

export interface Line { a: JointKey; b: JointKey; mat: MaterialId }
export interface Bay { beams: Line[]; fittings: Fitting[] }

/** What it gets about on. */
export interface Undercarriage {
  /** Kinds of wheels, the best first: it goes over to the first one that is for sale and that it can afford for all of them. */
  wheels: readonly PartId[];
  /** Steps of engine and tread in the order in which it buys them. */
  tune: readonly TuneId[];
  /** What sets it level (in live rounds; in a plan it counts on the gyro). */
  gear: GearId;
}

export interface Drawing {
  character: Character;
  under: Undercarriage;
  bays: Bay[];
  /** Weapons it likes for each kind of place, with their weight. */
  taste: Readonly<Record<Slot, readonly (readonly [PartId, number])[]>>;
  /** The distance it likes to fight at, and how many weapons and how much of its money it wants for them. */
  near: number;
  far: number;
  guns: number;
  /** How it moves: how gladly it hops, and how far it goes for a crate. */
  hops: number;
  crates: number;
  /** It flies: its bays have places for thrusters and tanks, and it never weighs more than they lift. Everybody else has neither. */
  flies?: true;
}

const MATS: Readonly<Record<string, MaterialId>> = { S: 'steel', T: 'timber', K: 'stone', C: 'cable', P: 'plate', R: 'reactive' };
const PARTS: Readonly<Record<string, Slot | PartId>> = {
  w: 'wheel', j: 'thruster', t: 'tank', f: 'flak', d: 'dome', r: 'repair', l: 'light', a: 'arc', h: 'heavy', e: 'emp',
};
const SLOTS: ReadonlySet<string> = new Set(['light', 'arc', 'heavy', 'emp']);

/** The material, or one that holds over a longer way where it would buckle. */
function fit(mat: MaterialId, a: JointKey, b: JointKey): MaterialId {
  const long = beamLength(a, b);
  const reaches = (m: MaterialId): boolean => MATERIALS[materialIndex(m)]!.sound >= long;
  return reaches(mat) || mat === 'cable' ? mat : reaches('timber') ? 'timber' : 'steel';
}

/**
 * One bay from a line of text. 'S4,3-8,3' is a steel beam between two grid points; 'w8,3' a wheel, 'l0,-5' a
 * light weapon. Everything is built on both sides, unless the word starts with '>' (only as written) or
 * '<' (only mirrored).
 */
function bay(text: string): Bay {
  const out: Bay = { beams: [], fittings: [] };
  const seen = new Set<number>();
  for (const word of text.split(' ')) {
    if (word === '') continue;
    const only = word[0] === '>' ? 1 : word[0] === '<' ? -1 : 0;
    const w = only === 0 ? word : word.slice(1);
    const points = w.slice(1).split(/(?<=\d)-/).map((p) => p.split(',').map(Number));
    for (const s of only === 0 ? [1, -1] : [only]) {
      const [x, y] = points[0]!;
      const p = jointKey(x! * s, y!);
      if (points.length === 1) {
        if (seen.has(p)) continue;
        seen.add(p);
        const what = PARTS[w[0]!]!;
        const side = x === 0 ? 0 : x! * s > 0 ? 1 : -1;
        out.fittings.push(SLOTS.has(what) ? { at: p, side, slot: what as Slot } : { at: p, side, kind: what as PartId });
        continue;
      }
      const q = jointKey(points[1]![0]! * s, points[1]![1]!);
      const a = Math.min(p, q);
      const b = Math.max(p, q);
      if (seen.has(a * 65536 + b)) continue;
      seen.add(a * 65536 + b);
      out.beams.push({ a, b, mat: fit(MATS[w[0]!]!, a, b) });
    }
  }
  return out;
}

/** The rig everybody starts with; what is lost of it is built again first. */
const CAB = bay('S2,2-4,3 S2,0-4,3 S2,0-4,-1 S2,-2-4,-1 P4,-1-4,3 S2,-2-2,-4 P4,-1-2,-4 S0,-2-2,-4 P2,-4-0,-5 S0,-2-0,-5 w4,3');

// --- the characters ---------------------------------------------------------------------------

/** Long and low: a hull on a row of wheels, sloping plate at both ends, a flat gun deck. */
function crawler(rng: Rng): string[] {
  const long = rngRange(rng, 2, 3);
  const bays = [
    'S4,3-8,3 S4,-1-8,3 S4,-1-8,-1 S8,-1-8,3 w8,3',
    'l0,-5 S2,-4-6,-4 S4,-1-6,-4 S6,-4-8,-1 l6,-4',
    'S8,3-12,3 S8,-1-12,3 S8,-1-12,0 S12,0-12,3 w12,3',
    'S0,-5-3,-8 S2,-4-3,-8 S3,-8-6,-4 >S-3,-8-3,-8 >a3,-8 <l3,-8',
    'P8,-1-6,-4 P12,0-9,-3 S9,-3-6,-4 S8,-1-9,-3 l9,-3',
  ];
  // Every further bay is a wheel longer; the deck falls toward the ends.
  let top = 0;
  for (let i = 0; i < long; i++) {
    const x = 12 + i * 4;
    const next = Math.min(2, top + (i % 2));
    if (i > 1) { bays.push(`P${x},${top}-${x},3`); }
    bays.push(`T${x},3-${x + 4},3 S${x},${top}-${x + 4},3 S${x},${top}-${x + 4},${next} T${x + 4},${next}-${x + 4},3 w${x + 4},3${i % 2 === 0 ? ` a${x + 4},${next}` : ` l${x},${top}`}`);
    top = next;
  }
  bays.push(
    // The upper deck.
    'T6,-4-7,-8 T3,-8-7,-8 T9,-3-7,-8 h7,-8 f0,-2',
    'T9,-3-11,-6 T7,-8-11,-6 T12,0-11,-6 S9,-3-13,-3 S12,0-13,-3 T11,-6-13,-3 a11,-6 r2,0',
    'T3,-8-4,-12 T0,-11-4,-12 T0,-11-3,-8 T7,-8-4,-12 e0,-11 l4,-12',
    'P11,-6-13,-3 P13,-3-15,1 T12,0-15,1 T12,3-15,1 T7,-8-9,-11 T11,-6-9,-11 T4,-12-9,-11 l9,-11',
    'P7,-8-9,-6 T6,-4-9,-6 T9,-6-11,-6 P3,-8-6,-10 T6,-10-7,-8 T6,-10-4,-12 P9,-11-11,-8 T11,-8-11,-6 T11,-8-7,-8 P4,-12-7,-13 P7,-13-9,-11',
    'T0,-11-0,-15 T0,-15-4,-12 T0,-15-5,-16 T4,-12-5,-16 T9,-11-5,-16 a5,-16 h0,-15',
  );
  return bays;
}

/** A slim lattice tower on wide feet, held by stays, with its big gun at the very top. */
function tower(rng: Rng): string[] {
  const storeys = rngRange(rng, 5, 6);
  const foot = rngRange(rng, 9, 11);
  const bays = [
    `S4,3-7,3 S4,-1-7,3 w7,3`,
    'S2,-4-2,-8 S0,-5-2,-8 >S-2,-8-2,-8 T0,-5-0,-9 T0,-9-2,-8 l0,-9',
  ];
  let y = -8;
  for (let i = 0; i < storeys; i++) {
    const up = y - 4;
    bays.push(`S2,${y}-2,${up} >T${i % 2 ? '-' : ''}2,${y}-${i % 2 ? '' : '-'}2,${up} >S-2,${up}-2,${up}${i === 0 ? '' : ` >T${i % 2 ? '' : '-'}2,${y}-${i % 2 ? '-' : ''}2,${up}`}${i === 0 ? ' a2,-12' : ''}`);
    if (i === 0) bays.push(`S7,3-${foot},3 S4,-1-${foot},3 T4,-1-7,3 w${foot},3 C${foot},3-2,-12`);
    if (i === 1) bays.push('T2,-12-5,-14 T2,-16-5,-14 T2,-12-4,-11 T4,-11-5,-14 l5,-14', `C${foot},3-2,-16`);
    if (i === 3) bays.push(`T2,${y}-5,${y - 2} T2,${up}-5,${y - 2} l5,${y - 2}`);
    y = up;
  }
  // The crown: wider than the shaft.
  bays.splice(6, 0, 'f0,-2 e2,-8');
  bays.push(
    `S2,${y}-5,${y - 3} T2,${y}-2,${y - 4} >T-2,${y}-2,${y - 4} T2,${y - 4}-5,${y - 3} >T-2,${y - 4}-2,${y - 4} T2,${y + 4}-5,${y - 3} h5,${y - 3}`,
    `T2,${y - 4}-0,${y - 7} T2,${y - 4}-4,${y - 7} T4,${y - 7}-5,${y - 3} T0,${y - 7}-4,${y - 7} a4,${y - 7} h0,${y - 7}`,
    `P5,${y - 3}-4,${y - 7} P2,-4-4,-7 S4,-7-2,-8 T4,-7-4,-1 T4,-11-4,-7 P4,-7-2,-8`,
    // Legs of lattice under it, for the weight.
    `S${foot},3-7,-2 S4,-1-7,-2 S7,3-7,-2 T4,-7-7,-2 l7,-2 P${foot},3-${foot},0 T${foot},0-7,3 T${foot},0-7,-2`,
    'T7,-2-7,-7 T4,-7-7,-7 T4,-11-7,-7 a7,-7 r2,0',
    `T7,-7-5,-14 T7,-7-7,-11 T4,-11-7,-11 T7,-11-5,-14 l7,-11`,
    `T${foot},0-10,-4 T7,-2-10,-4 T7,-7-10,-4 a10,-4`,
    'T10,-4-10,-8 T7,-7-10,-8 T7,-11-10,-8 l10,-8',
  );
  return bays;
}

/** Light, on sprung-out legs, with raised wings: it hops with the jets of its cradle, so it has to stay light. */
function hopper(rng: Rng): string[] {
  const span = rngRange(rng, 9, 11);
  return [
    'S4,-1-8,1 S4,3-8,1 S8,1-9,4 S4,3-9,4 w9,4 l2,-4',
    'T2,-4-6,-4 T4,-1-6,-4 l0,-5',
    `T6,-4-${span},-7 T4,-1-7,-1 T7,-1-6,-4 T7,-1-8,1 T7,-1-${span},-7 l6,-4`,
    `T2,-4-5,-8 T6,-4-5,-8 T5,-8-${span},-7 l${span},-7`,
    'S0,-5-0,-9 T2,-4-0,-9 T5,-8-0,-9 a0,-9',
    `T${span},-7-${span + 4},-9 T7,-1-${span + 1},-4 T${span + 1},-4-${span},-7 T${span + 1},-4-${span + 4},-9 l${span + 4},-9`,
    'S8,1-7,-1 P9,4-11,1 S8,1-11,1 S11,1-7,-1 l7,-1 P7,-1-6,-4',
    'T0,-9-3,-12 T5,-8-3,-12 >T-3,-12-3,-12 a3,-12 e2,-2',
    `T5,-8-8,-11 T3,-12-8,-11 T${span},-7-8,-11 l8,-11`,
    `T${span + 4},-9-${span + 6},-6 T${span + 1},-4-${span + 6},-6 P${span + 1},-4-${span + 1},-1 T${span + 1},-1-11,1 T${span + 1},-1-7,-1 f0,-2`,
    // The wings grow, truss by truss, stayed from a mast.
    `T${span + 4},-9-${span + 9},-12 T${span + 6},-6-${span + 9},-12 T${span + 6},-6-${span + 11},-9 T${span + 9},-12-${span + 11},-9 a${span + 9},-12`,
    'S9,4-13,4 S11,1-13,4 S8,1-13,4 w13,4 r2,0',
    'T3,-12-0,-16 T0,-9-0,-16 h0,-16',
    `S3,-12-0,-21 T0,-16-0,-21 C0,-21-${span + 9},-12 C0,-21-8,-11 l0,-21`,
    `T${span + 9},-12-${span + 14},-14 T${span + 11},-9-${span + 14},-14 T${span + 11},-9-${span + 16},-11 T${span + 14},-14-${span + 16},-11 l${span + 16},-11`,
    `P13,4-14,1 T11,1-14,1 T14,1-${span + 1},-1 P0,-9-3,-8 P5,-8-3,-8 T2,-4-3,-8`,
  ];
}

/** Wide and flat-topped, flaring outward, a row of guns along each side. */
function broadside(rng: Rng): string[] {
  const deck = rngRange(rng, -7, -6);
  const bays = [
    'S4,3-8,3 S4,-1-8,3 w8,3 l0,-5',
    `S4,-1-6,${deck} S2,-4-6,${deck} S8,3-8,-2 S4,-1-8,-2 S8,-2-6,${deck} l6,${deck}`,
    `S8,-2-11,${deck} S6,${deck}-11,${deck} S4,-1-9,-4 S9,-4-8,-2 S9,-4-11,${deck} a11,${deck}`,
    `S8,3-12,3 S8,-2-12,3 S8,-2-12,-2 S12,-2-12,3 w12,3 S12,-2-11,${deck}`,
    `T12,-2-16,${deck} T11,${deck}-16,${deck} T12,-2-15,-3 P15,-3-16,${deck} l16,${deck}`,
    `S0,-5-0,${deck - 3} S6,${deck}-0,${deck - 3} S2,-4-0,${deck - 3} h0,${deck - 3} f0,-2`,
    `T12,3-16,1 T12,-2-16,1 T16,1-15,-3 P12,-2-15,-3 w16,3 T16,1-16,3 T12,3-16,3`,
    `T6,${deck}-8,${deck - 4} T11,${deck}-8,${deck - 4} T0,${deck - 3}-4,${deck - 4} T4,${deck - 4}-6,${deck} T4,${deck - 4}-8,${deck - 4} a8,${deck - 4} l4,${deck - 4}`,
    `T16,${deck}-20,${deck} T15,-3-20,${deck} T15,-3-19,-3 T19,-3-20,${deck} l20,${deck}`,
    `T11,${deck}-13,${deck - 4} T8,${deck - 4}-13,${deck - 4} T16,${deck}-13,${deck - 4} l13,${deck - 4} r2,0`,
    `P19,-3-16,1 T16,1-19,-3 T19,-3-22,-5 T20,${deck}-22,-5 e2,-4`,
    `P20,${deck}-20,${deck - 3} T20,${deck - 3}-16,${deck} T20,${deck - 3}-13,${deck - 4} P16,${deck}-16,${deck - 3} T16,${deck - 3}-13,${deck - 4} T16,${deck - 3}-20,${deck - 3} a16,${deck - 3}`,
    // A bridge in the middle, and a mast on it.
    `T0,${deck - 3}-0,${deck - 8} T4,${deck - 4}-0,${deck - 8} T4,${deck - 4}-4,${deck - 8} T0,${deck - 8}-4,${deck - 8} T8,${deck - 4}-4,${deck - 8} a4,${deck - 8}`,
    `T8,${deck - 4}-9,${deck - 8} T4,${deck - 8}-9,${deck - 8} T13,${deck - 4}-9,${deck - 8} l9,${deck - 8} P11,${deck}-11,${deck - 3} T11,${deck - 3}-8,${deck - 4} T11,${deck - 3}-13,${deck - 4}`,
    `S0,${deck - 8}-0,${deck - 14} S4,${deck - 8}-0,${deck - 14} C0,${deck - 14}-13,${deck - 4} C0,${deck - 14}-20,${deck} h0,${deck - 14}`,
    `P4,${deck - 8}-6,${deck - 11} T6,${deck - 11}-9,${deck - 8} T6,${deck - 11}-0,${deck - 14} P9,${deck - 8}-12,${deck - 7} T12,${deck - 7}-13,${deck - 4}`,
  ];
  return bays;
}

/** Whatever was lying about: a crane on one side, a lump of stone against it on the other, no two rigs alike. */
function scavenger(rng: Rng): string[] {
  const c = rngFloat(rng) < 0.5 ? '>' : '<';
  const o = c === '>' ? '<' : '>';
  // One word list for the crane side, one for the other.
  const put = (side: string, words: string): string => words.split(' ').map((w) => side + w).join(' ');
  const m = (): string => (rngFloat(rng) < 0.7 ? 'T' : 'S');
  const j = (): number => rngRange(rng, -1, 1);
  const a1 = 6 + j(), b1 = 10 + j(), h1 = -8 + j(), h2 = -12 + j(), d1 = 14 + j(), h3 = -15 + j(), e1 = 19 + j(), h4 = -17 + j();
  const o1 = 7 + j(), g1 = -7 + j(), g2 = -13 + j();
  return [
    put(c, `${m()}2,-4-${a1},${h1} ${m()}4,-1-${a1},${h1} ${m()}0,-5-${a1},${h1} l${a1},${h1}`) + ' S4,3-8,3 S4,-1-8,3 w8,3',
    put(o, `K2,-4-5,-4 K4,-1-5,-4 K4,-1-8,0 K8,0-8,3 T5,-4-8,0 a5,-4`),
    put(c, `S4,-1-${b1 - 2},-5 S${a1},${h1}-${b1 - 2},-5 ${m()}${a1},${h1}-${b1},${h2} ${m()}${b1 - 2},-5-${b1},${h2} T8,3-${b1 - 2},-5 l${b1},${h2}`),
    put(o, `T2,-4-${o1 - 3},-9 T0,-5-${o1 - 3},-9 T5,-4-${o1 - 3},-9 l${o1 - 3},-9`) + ' >l0,-5',
    put(c, `S${b1 - 2},-5-${d1},-9 ${m()}${b1},${h2}-${d1},-9 C${d1},-9-8,3 T8,3-12,2 T4,-1-12,2 T12,2-${b1 - 2},-5 w12,2`),
    put(c, `${m()}${b1},${h2}-${d1 + 1},${h3} ${m()}${d1},-9-${d1 + 1},${h3} h${d1 + 1},${h3}`) + ' ' + put(o, `K8,0-11,2 K8,3-11,2 T5,-4-10,-4 T8,0-10,-4 T11,2-10,-4 w11,2 a10,-4`),
    put(o, `T5,-4-${o1},${g1 - 1} T${o1 - 3},-9-${o1},${g1 - 1} T10,-4-${o1},${g1 - 1} l${o1},${g1 - 1} f0,-2`),
    put(c, `${m()}${d1},-9-${e1},-12 ${m()}${d1 + 1},${h3}-${e1},-12 C${e1},-12-12,2 C${e1},-12-${a1},${h1} l${e1},-12`),
    `>S0,-5-0,-10 ` + put(c, `T${a1},${h1}-0,-10 T${a1},${h1}-4,-14 T0,-10-4,-14 T${b1},${h2}-4,-14 a4,-14`) + ' ' + put(o, `T${o1 - 3},-9-0,-10 e${o1 - 3},-13 T${o1 - 3},-9-${o1 - 3},-13 T0,-10-${o1 - 3},-13`),
    put(o, `T${o1},${g1 - 1}-${o1 + 1},${g2} T${o1 - 3},-13-${o1 + 1},${g2} T${o1 - 3},-9-${o1 + 1},${g2} l${o1 + 1},${g2} P10,-4-12,-1 T12,-1-11,2 T12,-1-8,0`),
    put(c, `T${d1 + 1},${h3}-${e1},${h4} T${e1},-12-${e1},${h4} a${e1},${h4} T4,-14-7,-17 T${b1},${h2}-7,-17 C7,-17-${e1},${h4} l7,-17`),
    put(o, `T10,-4-13,-7 T${o1},${g1 - 1}-13,-7 T12,-1-13,-7 a13,-7 T${o1 + 1},${g2}-11,-11 T13,-7-11,-11 T${o1},${g1 - 1}-11,-11 r2,0`),
    put(c, `P${b1 - 2},-5-${b1 + 1},-3 T${b1 + 1},-3-12,2 T${b1 + 1},-3-${d1},-9 T12,2-16,1 T${b1 + 1},-3-16,1 w16,1 l${b1 + 1},-3`),
    put(o, `T11,2-15,1 T12,-1-15,1 T15,1-16,-3 T12,-1-16,-3 T13,-7-16,-3 w15,1 l16,-3`),
    `>T0,-10-0,-17 ` + put(c, `T4,-14-0,-17 T7,-17-3,-20 T0,-17-3,-20 T4,-14-3,-20 h3,-20`) + ' ' + put(o, `T${o1 - 3},-13-0,-17 C3,-20-${o1 + 1},${g2}`.replace(/C3,-20-\S+/, `T${o1 + 1},${g2}-4,-18 T0,-17-4,-18 T${o1 - 3},-13-4,-18 l4,-18`)),
  ];
}

/** A squat pile of stone and plate that means to stay where it is: dome, flak, repair bay. */
function bastion(rng: Rng): string[] {
  const wall = rngRange(rng, 0, 1);
  return [
    'S4,3-8,3 S4,-1-8,3 w8,3 l0,-5',
    'S4,-1-7,-2 K8,3-8,0 K8,0-7,-2 S4,-1-8,0 S2,-4-5,-6 S4,-1-5,-6 S7,-2-5,-6 l5,-6',
    'S0,-5-0,-8 S2,-4-0,-8 S5,-6-0,-8 a0,-8 f2,-2',
    'P7,-2-10,-1 S8,0-10,-1 S8,3-11,2 S8,0-11,2 S10,-1-11,2 w11,2',
    'S0,-8-0,-11 S5,-6-3,-10 S0,-8-3,-10 S0,-11-3,-10 d0,-11 l3,-10',
    `S7,-2-9,-5 S5,-6-9,-5 S10,-1-9,-5 a9,-5 r2,0`,
    `K10,-1-12,-4 S9,-5-12,-4 S12,-4-13,-1 K10,-1-13,-1 K13,-1-14,2 K11,2-14,2 K10,-1-14,2 l12,-4`,
    `T5,-6-7,-9 T9,-5-7,-9 T3,-10-7,-9 h7,-9 >f0,-2`,
    `S14,2-18,3 S13,-1-18,3 S13,-1-17,-1 S17,-1-18,3 w18,3 K12,-4-15,-4 K13,-1-15,-4 K15,-4-17,-1 a15,-4`,
    `T7,-9-11,-9 T9,-5-11,-9 K12,-4-11,-8 K11,-8-11,-9 l11,-9 d0,-2`.replace(' d0,-2', ''),
    `T3,-10-4,-14 T0,-11-4,-14 T7,-9-4,-14 >S-4,-14-0,-15 >S4,-14-0,-15 S0,-11-0,-15 a4,-14 h0,-15`,
    `P11,-9-14,-7 T14,-7-12,-4 T14,-7-15,-4 P15,-4-18,-3 T18,-3-17,-1 P7,-9-9,-12 T9,-12-11,-9 T7,-9-8,-13 T8,-13-4,-14 T8,-13-9,-12 l9,-12`,
    `T4,-14-4,-18 T0,-15-4,-18 T9,-12-4,-18 T0,-15-0,-19 T4,-18-0,-19 l4,-18 e0,-19 r2,-4`,
    `K18,3-18,0 K17,-1-18,0 K18,0-20,1 K18,3-20,1 T18,-3-20,1 P14,-7-15,-10 T15,-10-11,-9 T15,-10-9,-12 l15,-10 T18,-3-18,-7 T14,-7-18,-7 l18,-7`,
    wall === 0 ? 'P4,-14-7,-15 T7,-15-9,-12 T7,-15-4,-18 T9,-12-12,-13 T15,-10-12,-13 T7,-15-12,-13 a12,-13' : 'P9,-12-8,-16 T4,-14-8,-16 T4,-18-8,-16 T9,-12-13,-14 T8,-16-13,-14 T15,-10-13,-14 a13,-14',
  ];
}

/** Two towers on wheels and a bridge between them; the cab hangs below. */
function gantry(rng: Rng): string[] {
  const x = rngRange(rng, 9, 10);
  const top = rngRange(rng, -13, -11);
  const x2 = x + 4;
  const u = top - 4;
  return [
    `S4,3-${x},3 S4,-1-${x},3 w${x},3 l0,-5`,
    `S4,-1-${x},-3 S${x},3-${x},-3 S2,-4-${x},-3 l${x},-3`,
    `S${x},-3-${x - 2},-8 S2,-4-${x - 2},-8 S${x},-3-${x + 2},-8 S${x - 2},-8-${x + 2},-8 l${x + 2},-8`,
    `S${x},3-${x2},3 S${x},-3-${x2},3 S${x},-3-${x2},-2 S${x2},-2-${x2},3 w${x2},3 T${x + 2},-8-${x2},-2`,
    `S${x - 2},-8-${x - 1},${top} S${x + 2},-8-${x - 1},${top} S${x - 2},-8-4,${top} S4,${top}-${x - 1},${top} a${x - 1},${top}`,
    `>S-4,${top}-4,${top} S0,-5-4,${top} S0,-5-0,-9 S0,-9-4,${top} T0,-9-${x - 2},-8 h0,-9 f0,-2`,
    `T4,${top}-2,${top - 4} >T-2,${top - 4}-2,${top - 4} >T-4,${top}-2,${top - 4} T${x - 1},${top}-6,${top - 4} T4,${top}-6,${top - 4} T2,${top - 4}-6,${top - 4} a2,${top - 4}`,
    `T${x2},-2-${x2 + 1},-6 T${x + 2},-8-${x2 + 1},-6 l${x2 + 1},-6 r2,0`,
    // The bridge reaches out past its legs on both sides, and a mast holds its ends.
    `T6,${u}-${x + 1},${u} T${x - 1},${top}-${x + 1},${u} T${x - 1},${top}-${x + 4},${top} S${x + 2},-8-${x + 4},${top} T${x + 1},${u}-${x + 4},${top} h${x + 1},${u} e2,-4`,
    `T${x2},3-${x2 + 4},3 T${x2},-2-${x2 + 4},3 T${x2},-2-${x2 + 4},-1 T${x2 + 4},-1-${x2 + 4},3 w${x2 + 4},3 T${x2 + 1},-6-${x2 + 4},-1 a${x2 + 4},-1`,
    `T${x + 1},${u}-${x + 6},${u} T${x + 4},${top}-${x + 6},${u} T${x + 4},${top}-${x + 9},${top} T${x + 6},${u}-${x + 9},${top} l${x + 9},${top}`,
    `S2,${u}-0,${u - 7} C0,${u - 7}-${x + 6},${u} C0,${u - 7}-${x + 9},${top} S0,${u - 7}-0,${u - 1} T2,${u}-0,${u - 1} a0,${u - 7}`,
    `T0,-9-5,-6 T4,-1-5,-6 T5,-6-${x - 3},-3 T${x},-3-${x - 3},-3 l5,-6`,
    `T${x + 6},${u}-${x + 11},${u} T${x + 9},${top}-${x + 11},${u} T${x + 9},${top}-${x + 13},${top + 1} T${x + 11},${u}-${x + 13},${top + 1} a${x + 11},${u}`,
    `P${x2 + 4},3-${x2 + 6},1 T${x2 + 4},-1-${x2 + 6},1 P${x2 + 1},-6-${x2 + 3},-4 T${x2 + 3},-4-${x2 + 4},-1 T${x2 + 3},-4-${x2},-2`,
  ];
}

/**
 * Compact, or it would not get through anywhere: a hull with its thrusters in pairs close to the middle, so that it lifts off level. The
 * tanks sit so far from the Core that their blast does not reach it, and later behind plate. Mostly of timber: every beam has to be lifted.
 */
function flier(rng: Rng): string[] {
  const top = rngRange(rng, -10, -9);
  return [
    // The cab alone, with as little as it takes: so two thrusters are enough at first.
    'j4,-1 l0,-5 l2,-4',
    'T4,-1-8,-1 T4,3-8,-1 T2,-4-8,-1 T4,3-9,1 T8,-1-9,1 t9,1 j8,-1',
    'T2,-4-6,-5 T0,-5-6,-5 T8,-1-6,-5 a6,-5',
    'T0,-5-0,-10 T6,-5-0,-10 T2,-4-0,-10 a0,-10 f0,-2',
    'T8,-1-10,-4 T6,-5-10,-4 a10,-4',
    'S4,3-8,3 T8,-1-8,3 T9,1-8,3 w8,3',
    `T10,-4-9,${top} T6,-5-9,${top} t9,${top}`,
    'P9,1-11,-1 P10,-4-11,-1 T8,-1-11,-1 l11,-1 j2,2',
    `T6,-5-5,-10 T0,-10-5,-10 T9,${top}-5,-10 l5,-10 r2,0`,
    'T0,-10-0,-14 T5,-10-0,-14 h0,-14 e2,-2',
    `T5,-10-6,-14 T9,${top}-6,-14 T0,-14-6,-14 a6,-14 j5,-10`,
    `P10,-4-12,-7 P9,${top}-12,-7 T6,-5-12,-7 l12,-7`,
    'T0,-14-3,-18 T6,-14-3,-18 >T-3,-18-3,-18 t3,-18',
  ];
}

const MAKE: Readonly<Record<Character, (rng: Rng) => string[]>> = { crawler, tower, hopper, broadside, scavenger, bastion, gantry, flier };

type Taste = Drawing['taste'];
const taste = (light: Taste['light'], arc: Taste['arc'], heavy: Taste['heavy']): Taste => ({ light, arc, heavy, emp: [['emp', 1]] });
const UNDER: Readonly<Record<Character, Undercarriage>> = {
  // Long and low: nothing gets caught under a belt, and the legs are for what even that does not climb.
  crawler: { wheels: ['track'], tune: ['tread', 'engine', 'engine', 'tread'], gear: 'legs' },
  // It would fall as soon as anything let go of it.
  tower: { wheels: ['bigwheel'], tune: ['engine'], gear: 'gyro' },
  hopper: { wheels: ['bigwheel'], tune: ['engine', 'tread', 'engine'], gear: 'gyro' },
  broadside: { wheels: ['giantwheel', 'bigwheel'], tune: ['engine', 'tread', 'engine'], gear: 'gyro' },
  // Whatever was to be had: see `drawing`.
  scavenger: { wheels: ['bigwheel'], tune: ['tread', 'engine'], gear: 'jets' },
  bastion: { wheels: ['track'], tune: ['engine', 'engine'], gear: 'legs' },
  gantry: { wheels: ['giantwheel'], tune: ['engine'], gear: 'gyro' },
  // The wheels are only what it lands on. The jets turn it quickly also when it has grown.
  flier: { wheels: [], tune: [], gear: 'jets' },
};

const WAYS: Readonly<Record<Character, Omit<Drawing, 'character' | 'bays' | 'under'>>> = {
  crawler: { near: 180, far: 520, guns: 9, hops: 0.3, crates: 1, taste: taste([['cannon', 1.5], ['scatter', 3], ['railgun', 0.6]], [['drill', 2], ['cluster', 2], ['mortar', 0.7]], [['railgun', 1]]) },
  tower: { near: 500, far: 950, guns: 8, hops: 0, crates: 0.4, taste: taste([['cannon', 1.6], ['emp', 0.3], ['cluster', 1.2], ['mortar', 0.6]], [['mortar', 3], ['cluster', 1]], [['howitzer', 1]]) },
  hopper: { near: 220, far: 600, guns: 8, hops: 1, crates: 1.4, taste: taste([['cannon', 2.2], ['scatter', 1.5]], [['cluster', 2], ['drill', 1.2], ['mortar', 1.5]], [['railgun', 1]]) },
  broadside: { near: 280, far: 650, guns: 12, hops: 0.1, crates: 0.7, taste: taste([['cannon', 2.2], ['scatter', 1.5], ['railgun', 1.3], ['cluster', 0.7]], [['cluster', 1.5], ['mortar', 1], ['drill', 1]], [['railgun', 1], ['howitzer', 1]]) },
  scavenger: { near: 230, far: 580, guns: 10, hops: 0.6, crates: 2, taste: taste([['scatter', 2], ['cannon', 1.5], ['emp', 0.4], ['drill', 0.6]], [['drill', 1.5], ['mortar', 1], ['cluster', 1.5]], [['howitzer', 1], ['railgun', 1]]) },
  bastion: { near: 350, far: 780, guns: 8, hops: 0, crates: 0.5, taste: taste([['cannon', 1.5], ['scatter', 1.5], ['cluster', 0.8], ['drill', 0.5]], [['mortar', 1.5], ['drill', 2]], [['howitzer', 1]]) },
  gantry: { near: 320, far: 750, guns: 9, hops: 0.2, crates: 0.8, taste: taste([['cannon', 1.5], ['scatter', 1.5], ['railgun', 1.3], ['cluster', 0.6]], [['drill', 2], ['cluster', 2], ['mortar', 0.8]], [['railgun', 2], ['howitzer', 0.7]]) },
  flier: { near: 420, far: 850, guns: 9, hops: 0, crates: 1, flies: true, taste: taste([['cannon', 3], ['scatter', 0.8]], [['mortar', 2], ['cluster', 1.5], ['drill', 0.7]], [['railgun', 1], ['howitzer', 0.7]]) },
};

/** The drawing of a character; `rng` decides what may differ from one rig to the next. */
export function drawing(character: Character, rng: Rng): Drawing {
  const bays = [CAB, ...MAKE[character](rng).map(bay)];
  let under = UNDER[character];
  if (character === 'scavenger') {
    const wheels: PartId[][] = [['bigwheel'], ['track'], ['giantwheel', 'bigwheel']];
    under = { ...under, wheels: wheels[rngRange(rng, 0, 2)]!, gear: rngFloat(rng) < 0.5 ? 'jets' : 'legs' };
  }
  return { character, ...WAYS[character], under, bays };
}

/** One seat in so many is a flier. (All maps have the room: measured, they win on each, on the Hanging Yard and Hollow Flats less than their share. A map without any would have to be left out here.) */
const FLIERS = 5;

/** Whether a computer player in this seat flies. Only in live rounds: a planned one has to know its whole way beforehand. */
export function isFlier(state: Pick<MatchState, 'seed' | 'live'>, seat: number): boolean {
  return state.live === true && (seat + (hash3(state.seed, 31, 1204) % FLIERS)) % FLIERS === 0;
}

/** The drawing a seat builds by and fights with in this match: that of its character, or a flier's. */
export function drawnFor(state: MatchState, seat: number, own: Drawing): Drawing {
  return isFlier(state, seat) ? drawing('flier', makeRng(hash3(state.seed, seat, 1205))) : own;
}
