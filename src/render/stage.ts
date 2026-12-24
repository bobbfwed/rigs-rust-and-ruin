// A development page that shows the renderer at work. Not part of the game.
//
//   stage.html?scene=battle      a scripted battle with a bit of everything (default)
//             ?scene=eight       eight rigs of about 200 beams each: the test of speed
//             ?scene=rolling     wheels of every size, belts, and the three devices at work
//             ?scene=rollers     eight big rigs on wheels, tracks and devices of all kinds: the same test with those
//             ?scene=flying      rigs in the air with thrusters, tanks and side jets; &x=, &y=, &rig=n one alone, &high=units, &burn=0 off, &jets=-1..1, &full=share,
//                                &from=, &until= seconds of burning, &free=1 lets them fly by themselves, &hit=seconds a shell strikes their tanks
//             ?scene=flyers      eight big rigs that all burn: what fire costs (&burn=0: the same without; &calm=1: nobody shoots, so all thrusters stay)
//             ?scene=tanks       fuel tanks from empty to full go up one after the other, &gap=seconds
//             ?scene=build       the planning screen's drawing
//             ?scene=parts       every material, part and state side by side
//   &t=seconds     runs to that moment and stops there, for pictures
//   &view=wide | mid | close, or &cam=x,y,k      where the camera stands; &follow=rig
//   &ruin=storm | crumble | flood | none          what closes in
//   &quality=0..2, &saver=1, &debug=1, &map=id, &seed=n, &hold=1 (keeps the last picture's world still)
//
// Drag to move, wheel to zoom, space to pause.

import { GEAR_JETS, PARTS, SHELLS, TANK_BLAST, isWheel, partIndex, shellIndex } from '../sim/constants';
import { cosDeg, sinDeg } from '../sim/fixed';
import { mapById } from '../sim/maps';
import { EV, addDome, addRig, breakAway, burn, leanTo, createWorld, eject, explodeAt, fire, holdLevel, hop, jointOf, launch, levelOnce, noteSurge, restLoads, setControls, step } from '../sim/physics';
import type { World } from '../sim/physics';
import { RigDraft } from '../sim/presets';
import { battle } from '../sim/scenarios';
import { surfaceBelow } from '../sim/terrain';
import { jointKey, jointX, jointY } from '../sim/types';
import type { GearId, MaterialId, PartId, Rig, Ruin, RuinKind } from '../sim/types';
import { Renderer, handleDistance } from './index';
import type { BuildView } from './index';

const q = new URLSearchParams(location.search);
const num = (name: string, or: number): number => (q.has(name) ? Number(q.get(name)) : or);
const canvas = document.getElementById('view') as HTMLCanvasElement;
const touch = matchMedia('(pointer: coarse)').matches;
const scene = q.get('scene') ?? 'battle';
const NAMES = ['Wren', 'Hobb', 'Tallow', 'Quill', 'Sedge', 'Marrow', 'Fennimore Oak', 'Ash'];

const renderer = new Renderer(canvas, { touch, saver: q.get('saver') === '1', ...(q.has('quality') ? { quality: num('quality', 2) } : {}) });
const cam = renderer.camera;

type Line = [number, number, number, number, MaterialId, number?];
type Bolt = [number, number, PartId, number];

function rigFrom(seat: number, lines: Line[], parts: Bolt[], more?: (d: RigDraft) => void): (x: number, y: number) => Rig {
  return (x, y) => {
    const d = new RigDraft(seat, x, y);
    for (const [ax, ay, bx, by, mat, wear] of lines) d.beam(ax, ay, bx, by, mat, wear ?? 0);
    for (const [px, py, kind, facing] of parts) d.part(px, py, kind, facing);
    more?.(d);
    return d.rig;
  };
}

/** Lopsided, on three wheels, with all its armour and its guns on one side. */
const LOPSIDED: Line[] = [
  [-7, 4, 0, 4, 'steel'], [0, 4, 7, 4, 'steel'], [-2, 2, -7, 4, 'steel'], [2, 2, 7, 4, 'steel'], [-2, 2, 0, 4, 'steel'], [2, 2, 0, 4, 'steel'],
  [-2, -2, -7, -1, 'timber'], [-7, -1, -8, 1.0 as number, 'stone'], [-8, 1, -7, 4, 'stone', 0.45], [-7, -1, -2, 2, 'timber', 0.3], [-8, 1, -2, 0, 'timber'],
  [-2, -2, 1, -7, 'steel'], [2, -2, 1, -7, 'steel'], [2, -2, 7, -4, 'steel'], [1, -7, 7, -4, 'steel'], [2, 0, 7, -1, 'steel'], [2, 2, 7, -1, 'steel'],
  [7, -1, 7, -4, 'plate'], [2, -2, 7, -1, 'steel'], [7, -1, 8, 2, 'reactive'], [8, 2, 7, 4, 'plate'], [2, 2, 8, 2, 'timber', 0.5],
  [1, -7, -7, -1, 'cable'], [1, -7, 3, -11, 'timber', 0.7], [3, -11, 7, -4, 'timber'], [1, -7, -2, -4, 'timber'], [-2, -4, -2, -2, 'timber'], [-2, -4, -7, -1, 'steel'],
  [3, -11, 8, -8, 'steel'], [8, -8, 7, -4, 'plate'],
];
/** A tall tower on a wide foot. */
const TOWER: Line[] = [
  [-2, 2, -5, 4, 'steel'], [2, 2, 5, 4, 'steel'], [-2, 0, -5, 4, 'steel'], [2, 0, 5, 4, 'steel'], [-5, 4, -2, 4, 'steel'], [-2, 4, 2, 4, 'steel'], [2, 4, 5, 4, 'steel'], [-2, 2, -2, 4, 'steel'], [2, 2, 2, 4, 'steel'],
  [-2, -2, -2, -6, 'steel'], [2, -2, 2, -6, 'steel'], [-2, -2, 2, -6, 'timber'], [-2, -6, 2, -6, 'timber'], [-2, -6, -2, -10, 'steel'], [2, -6, 2, -10, 'plate'], [2, -6, -2, -10, 'timber'],
  [-2, -10, 2, -10, 'timber'], [-2, -10, -1, -14, 'steel'], [2, -10, 1, -14, 'steel'], [-2, -10, 1, -14, 'timber'], [-1, -14, 1, -14, 'steel'], [-1, -14, 0, -17, 'steel'], [1, -14, 0, -17, 'steel'],
  [-2, -10, -7, -12, 'timber'], [-1, -14, -7, -12, 'timber'], [-2, -6, -7, -12, 'cable'], [2, -10, 7, -12, 'steel'], [1, -14, 7, -12, 'steel'], [2, -6, 7, -12, 'steel'], [0, -17, -7, -12, 'cable'], [0, -17, 7, -12, 'cable'],
];
/** Long and low, on five wheels. */
const CRAWLER: Line[] = [
  [-10, 4, -5, 4, 'steel'], [-5, 4, 0, 4, 'steel'], [0, 4, 5, 4, 'steel'], [5, 4, 10, 4, 'steel'], [-2, 2, -5, 4, 'steel'], [-2, 2, 0, 4, 'steel'], [2, 2, 0, 4, 'steel'], [2, 2, 5, 4, 'steel'],
  [-2, 0, -7, 0, 'steel'], [-7, 0, -5, 4, 'timber'], [-7, 0, -10, 4, 'timber'], [2, 0, 7, 0, 'steel'], [7, 0, 5, 4, 'timber'], [7, 0, 10, 4, 'timber'], [-2, 2, -7, 0, 'timber'], [2, 2, 7, 0, 'timber'],
  [-2, -2, -7, 0, 'steel'], [2, -2, 7, 0, 'steel'], [-2, -2, 0, -5, 'steel'], [2, -2, 0, -5, 'steel'], [7, 0, 11, 1, 'plate'], [11, 1, 10, 4, 'plate'], [-7, 0, -11, 1, 'plate'], [-11, 1, -10, 4, 'plate'],
];
/** Light, with thrusters on its legs. */
const JUMPER: Line[] = [
  [-2, 2, -5, 5, 'steel'], [2, 2, 5, 5, 'steel'], [-2, 0, -5, 5, 'steel'], [2, 0, 5, 5, 'plate', 0], [-2, -2, -6, -3, 'steel'], [-6, -3, -2, 0, 'timber'], [2, -2, 6, -3, 'steel'], [6, -3, 2, 0, 'timber'],
  [-2, -2, 0, -6, 'steel'], [2, -2, 0, -6, 'steel'], [0, -6, -6, -3, 'timber'], [0, -6, 6, -3, 'timber'], [-6, -3, -5, 1, 'timber'], [-5, 1, -5, 5, 'steel'], [-5, 1, -2, 0, 'timber'], [6, -3, 5, 1, 'timber'], [5, 1, 5, 5, 'steel'], [5, 1, 2, 0, 'timber'],
];
/** A square keep of stone. */
const KEEP: Line[] = [
  [-2, 2, -5, 3, 'stone'], [2, 2, 5, 3, 'stone'], [-5, 3, -2, 0, 'steel'], [5, 3, 2, 0, 'steel'], [-5, 3, -5, 0, 'stone'], [5, 3, 5, 0, 'stone'], [-5, 0, -2, 0, 'stone'], [5, 0, 2, 0, 'stone'], [-5, 0, -5, -3, 'stone'], [5, 0, 5, -3, 'stone'],
  [-5, 0, -2, -2, 'timber'], [5, 0, 2, -2, 'timber'], [-5, -3, -2, -2, 'stone'], [5, -3, 2, -2, 'stone'], [-5, -3, -2, -5, 'stone'], [5, -3, 2, -5, 'stone'], [-2, -5, -2, -2, 'stone'], [2, -5, 2, -2, 'stone'], [-2, -5, 0, -4, 'stone'], [0, -4, 2, -5, 'stone'],
  [-2, -2, 0, -4, 'timber'], [2, -2, 0, -4, 'timber'], [-5, -3, -5, -6, 'reactive'], [5, -3, 5, -6, 'reactive'], [-5, -6, -2, -5, 'plate'], [5, -6, 2, -5, 'plate'], [-2, -5, -2, -8, 'timber'], [2, -5, 2, -8, 'timber'], [-2, -8, 2, -8, 'plate'], [-2, -5, 2, -8, 'steel'], [2, -5, -2, -8, 'steel'],
  [-5, -6, -2, -8, 'timber'], [5, -6, 2, -8, 'timber'],
];
/** Top-heavy timber, held by cables. */
const SPIRE: Line[] = [
  [-2, 2, -6, 3, 'timber'], [2, 2, 6, 3, 'timber'], [-6, 3, -2, 0, 'timber'], [6, 3, 2, 0, 'timber'], [-2, -2, 0, -6, 'timber'], [2, -2, 0, -6, 'timber'], [-2, -2, -4, -6, 'timber'], [2, -2, 4, -6, 'timber'], [-4, -6, 0, -6, 'timber'], [0, -6, 4, -6, 'timber'],
  [-4, -6, -2, -11, 'timber'], [0, -6, -2, -11, 'timber'], [0, -6, 2, -11, 'timber'], [4, -6, 2, -11, 'timber'], [-2, -11, 2, -11, 'timber'], [-2, -11, 0, -16, 'timber'], [2, -11, 0, -16, 'timber'], [0, -16, -6, 3, 'cable'], [0, -16, 6, 3, 'cable'],
  [-2, -11, -6, -13, 'timber'], [0, -16, -6, -13, 'timber'], [-4, -6, -6, -13, 'timber'],
];

const MAKERS: ((x: number, y: number) => Rig)[] = [
  rigFrom(0, LOPSIDED, [[-7, 4, 'wheel', 0], [0, 4, 'wheel', 0], [7, 4, 'wheel', 0], [7, -1, 'railgun', 0], [3, -11, 'mortar', 110]]),
  rigFrom(1, TOWER, [[7, -12, 'cannon', 20], [0, -17, 'dome', 90], [-7, -12, 'flak', 140]]),
  rigFrom(2, CRAWLER, [[-10, 4, 'wheel', 0], [-5, 4, 'wheel', 0], [0, 4, 'wheel', 0], [5, 4, 'wheel', 0], [10, 4, 'wheel', 0], [0, -5, 'cannon', 170]]),
  rigFrom(3, KEEP, [[-2, -8, 'cluster', 130], [2, -8, 'scatter', 20], [5, -6, 'repair', 40]]),
  rigFrom(4, JUMPER, [[-5, 5, 'thruster', 90], [5, 5, 'thruster', 90], [0, -6, 'cannon', 200], [-6, -3, 'scatter', 180]]),
  rigFrom(5, SPIRE, [[0, -16, 'emp', 60], [-6, -13, 'cannon', 180]]),
  rigFrom(6, LOPSIDED.map(([a, b, c, d, m, w]) => [-a, b, -c, d, m, w ?? 0] as Line), [[-7, 4, 'wheel', 0], [0, 4, 'wheel', 0], [7, 4, 'wheel', 0], [-7, -1, 'howitzer', 160], [-3, -11, 'drill', 120]]),
  rigFrom(7, KEEP, [[-2, -8, 'howitzer', 150], [2, -8, 'cannon', 30], [-5, -6, 'flak', 120]]),
];

interface Extras { gear?: GearId; engine?: number; tread?: number }
const withExtras = (o: Extras) => (d: RigDraft): void => { Object.assign(d.rig, o); };
/** A simple frame on two legs, for whatever it rolls on. */
const FRAME: Line[] = [
  [-2, 2, -6, 4, 'steel'], [-2, 0, -6, 4, 'steel'], [2, 2, 6, 4, 'steel'], [2, 0, 6, 4, 'steel'], [-2, 0, -7, 0, 'steel'], [-7, 0, -6, 4, 'steel'], [2, 0, 7, 0, 'steel'], [7, 0, 6, 4, 'steel'], [-2, -2, -7, 0, 'timber'], [2, -2, 7, 0, 'timber'],
  [-2, -2, 0, -6, 'timber'], [2, -2, 0, -6, 'timber'],
];
const LONG: Line[] = [...FRAME.slice(4), [-2, 2, -6, 4, 'steel'], [2, 2, 6, 4, 'steel'], [-6, 4, -2, 5, 'steel'], [-2, 5, 2, 5, 'steel'], [2, 5, 6, 4, 'steel'], [-2, 2, -2, 5, 'steel'], [2, 2, 2, 5, 'steel'], [-2, 5, 2, 2, 'steel'], [-7, 0, -11, 2, 'steel'], [-11, 2, -6, 4, 'steel'], [7, 0, 11, 2, 'steel'], [11, 2, 6, 4, 'steel']];
const both = (kind: PartId, at: readonly (readonly [number, number])[]): Bolt[] => at.flatMap(([x, y]) => (x === 0 ? [[x, y, kind, 0] as Bolt] : [[-x, y, kind, 0] as Bolt, [x, y, kind, 0] as Bolt]));
const GUN: Bolt = [0, -6, 'cannon', 20];
/** On wheels of three sizes, on two tracks, on a long belt, on two short ones, on a belt that will be cut. */
const ROLLERS: ((x: number, y: number) => Rig)[] = [
  rigFrom(0, FRAME, [...both('wheel', [[6, 4]]), GUN], withExtras({ engine: num('engine', 0), tread: num('tread', 0) })),
  rigFrom(1, FRAME, [...both('bigwheel', [[6, 4]]), GUN], withExtras({ gear: 'jets', engine: num('engine', 1), tread: num('tread', 0) })),
  rigFrom(2, FRAME, [...both('giantwheel', [[6, 4]]), GUN], withExtras({ gear: 'legs', engine: num('engine', 2), tread: num('tread', 0) })),
  rigFrom(3, [...FRAME, [-6, 4, 0, 4, 'steel'], [0, 4, 6, 4, 'steel'], [-2, 2, 0, 4, 'steel'], [2, 2, 0, 4, 'steel']], [...both('track', [[6, 4], [0, 4]]), GUN], withExtras({ gear: 'legs', engine: num('engine', 0), tread: num('tread', 0) })),
  rigFrom(4, LONG, [...both('track', [[11, 2], [6, 4], [2, 5]]), GUN], withExtras({ gear: 'jets', engine: num('engine', 3), tread: num('tread', 2) })),
  rigFrom(5, FRAME, [...both('track', [[6, 4]]), GUN], withExtras({ engine: num('engine', 0), tread: num('tread', 0) })),
  rigFrom(6, [...FRAME, [-6, 4, 6, 4, 'steel']], [...both('track', [[6, 4]]), GUN], withExtras({ tread: num('tread', 1) })),
];

/** Long thin beams and cables, for the build screen with the rig up on the crane. */
const SPREAD = rigFrom(3, [...FRAME, [-6, 4, 6, 4, 'steel'], [0, -6, 24, -14, 'timber'], [24, -14, 7, 0, 'timber'], [0, -6, -30, -10, 'steel'], [-30, -10, -7, 0, 'steel'], [0, -6, 0, -26, 'steel'], [0, -26, 24, -14, 'cable'], [0, -26, -30, -10, 'cable'], [-6, 4, 0, 14, 'stone'], [6, 4, 0, 14, 'plate']], [...both('bigwheel', [[6, 4]]), [24, -14, 'cannon', 10]], withExtras({ gear: 'legs', engine: 2 }));

/** Turns a rig that has just been added around its Core, in degrees. */
function lay(world: World, r: number, degrees: number, lift: number): void {
  const c = world.rigCore[r]!;
  const cx = world.jx[c]!, cy = world.jy[c]!;
  const co = cosDeg(degrees), si = sinDeg(degrees);
  for (let j = world.rigJ0[r]!; j < world.rigJ1[r]!; j++) {
    const dx = world.jx[j]! - cx, dy = world.jy[j]! - cy;
    const x = cx + dx * co - dy * si, y = cy - lift + dx * si + dy * co;
    world.jx[j] = x; world.jpx[j] = x; world.jsx[j] = x;
    world.jy[j] = y; world.jpy[j] = y; world.jsy[j] = y;
  }
}

/** Sets a rig down on the ground below (x, y). */
function stand(world: World, make: (x: number, y: number) => Rig, x: number, y: number): Rig {
  const probe = make(0, 0);
  let low = 2;
  let foot = 3;
  for (const b of probe.beams) low = Math.max(low, jointY(b.a), jointY(b.b));
  for (const p of probe.parts) if (isWheel(p.kind) && jointY(p.at) === low) foot = Math.max(foot, PARTS[partIndex(p.kind)]!.r);
  const ground = surfaceBelow(world.terrain!, x, y);
  const rig = make(x, Math.round(ground) - low * 10 - foot);
  addRig(world, rig);
  return rig;
}

// --- scenes ------------------------------------------------------------------------------------

interface Scene {
  world: World;
  map: string;
  seed: number;
  tick: () => void;
  ruin: Ruin;
  build?: BuildView;
}

const seed = num('seed', 7);

function ruinFor(mapId: string, kind: RuinKind): Ruin {
  const m = mapById(mapId);
  return { kind, left: num('left', m.w * 0.035), right: m.w * 0.965, floor: kind === 'flood' ? m.h * 0.9 : m.h + 100, next: { left: m.w * 0.13, right: m.w * 0.87, floor: kind === 'flood' ? m.h * 0.78 : m.h + 100 } };
}

function battleScene(): Scene {
  const mapId = q.get('map') ?? 'terraces';
  const map = mapById(mapId);
  // A few old holes, so that the ground has a history.
  const carves = [
    { shape: 'blast' as const, x: 1010, y: 855, r: 22, x2: 1010, y2: 855, n: 5 },
    { shape: 'blast' as const, x: 4180, y: 985, r: 34, x2: 4180, y2: 985, n: 9 },
  ];
  const world = createWorld({ map, seed, wind: 30, carves });
  const places: [number, number][] = mapId === 'terraces'
    ? [[2330, 600], [1280, 800], [1130, 1200], [3440, 540], [2800, 270], [2120, 600], [4790, 740], [2840, 1020]]
    : MAKERS.map((_, i) => [map.starts[i * 2]!, map.starts[i * 2 + 1]!]);
  places.forEach(([x, y], i) => stand(world, MAKERS[i]!, x, y));
  world.rigSealed[1] = 1;
  world.rigHp[1] = 1;
  world.rigHp[2] = 0.62;
  world.rigHp[3] = 0.3;
  const key = jointKey;
  const at = (rig: number): [number, number] => [world.jx[world.rigCore[rig]!]!, world.jy[world.rigCore[rig]!]!];
  /** A shell straight at a point or rig from a direction, so that things are sure to happen on time. */
  const drop = (kind: string, x: number, y: number, vx: number, vy: number, ticks: number, owner: number, fuse = 0): void => {
    const row = SHELLS[shellIndex(kind)]!;
    const t = ticks / 60;
    launch(world, shellIndex(kind), x - vx * t, y - vy * t - 0.5 * 360 * row.drop * t * t, vx, vy, owner, fuse);
  };
  const plan: [number, () => unknown][] = [
    [10, (): unknown => setControls(world, 0, 1, false)],
    [70, (): unknown => setControls(world, 0, 0, true)],
    [20, (): unknown => fire(world, 2, key(0, -5), 6, 70)],
    [55, (): unknown => fire(world, 3, key(2, -8), 178, 90)],
    [80, (): unknown => fire(world, 0, key(3, -11), 118, 74)],
    [96, (): unknown => fire(world, 6, key(-7, -1), 151, 88)],
    [100, (): unknown => hop(world, 4, 75, 100)],
    [130, (): unknown => fire(world, 4, key(0, -6), 200, 80)],
    [140, (): void => { const [x, y] = at(5); drop('mortar', x - 30, y - 60, 60, 240, 40, 0); }],
    [150, (): void => { const [x, y] = at(1); drop('cannon', x + 74, y - 242, -420, 240, 34, 5); }],
    [165, (): unknown => fire(world, 0, key(7, -1), -24, 100)],
    [186, (): void => { const [x, y] = at(5); drop('cannon', x + 20, y - 40, 260, 180, 30, 1); }],
    [178, (): unknown => drop('howitzer', 1930, 1418, -300, 500, 44, 6)],
    [205, (): unknown => fire(world, 2, key(0, -5), 8, 78)],
    [214, (): unknown => drop('drill', 700, 772, 190, 520, 34, 3)],
    [226, (): unknown => fire(world, 3, key(-2, -8), 116, 60, 58)],
    [236, (): unknown => explodeAt(world, 4060, 1062, shellIndex('mortar'), 0)],
    [246, (): void => { const [x, y] = at(7); drop('emp', x + 40, y - 70, -160, 260, 30, 5); }],
    [262, (): unknown => fire(world, 6, key(-3, -11), 125, 80)],
    [290, (): unknown => eject(world, 5, 70)],
    [300, (): unknown => fire(world, 1, key(7, -12), 30, 90)],
    [330, (): unknown => drop('cluster', 2640, 1040, 260, 120, 60, 3, 40)],
    [352, (): void => { const [x, y] = at(5); explodeAt(world, x, y, shellIndex('howitzer'), 1); }],
    [354, (): void => { const [x, y] = at(5); explodeAt(world, x, y, shellIndex('howitzer'), 1); }],
    [356, (): void => { const [x, y] = at(5); explodeAt(world, x, y, shellIndex('howitzer'), 1); }],
    [370, (): unknown => setControls(world, 6, -1, false)],
    [380, (): unknown => hop(world, 4, 110, 90)],
    [420, (): unknown => fire(world, 6, key(-7, -1), 157, 78)],
    [440, (): unknown => fire(world, 0, key(3, -11), 112, 90)],
    [450, (): unknown => fire(world, 2, key(0, -5), 12, 90)],
    [500, (): unknown => fire(world, 0, key(7, -1), -10, 100)],
  ];
  const ruin = ruinFor(mapId, (q.get('ruin') as RuinKind | null) ?? 'storm');
  const dome = addDome(world, 1, jointOf(world, 1, key(0, -17)));
  world.dFace[dome] = 48;
  const tick = (): void => {
    const now = world.tick;
    for (const [when, what] of plan) if (when === now) what();
    // The shield of rig 1 and the overcharged Core of rig 3, as the rules will switch them.
    world.dOn[dome] = now > 60 && now < 420 && world.dLeft[dome]! > 0 ? 1 : 0;
    if (now === 200) {
      const row = shellIndex('surge');
      const [x, y] = at(3);
      const v = SHELLS[row]!.speed;
      noteSurge(world, 3, 158);
      launch(world, row, x, y, cosDeg(158) * v, -sinDeg(158) * v, 3, 0);
    }
    step(world);
    const f = Math.min(1, world.tick / 1200);
    if (ruin.kind !== 'flood') {
      ruin.left += (ruin.next.left - map.w * 0.035) / 1200;
      ruin.right += (ruin.next.right - map.w * 0.965) / 1200;
    } else ruin.floor = map.h * (0.9 - 0.12 * f);
  };
  return { world, map: mapId, seed, tick, ruin };
}

function eightScene(): Scene {
  const mapId = q.get('map') ?? 'gorge';
  const b = battle(mapId, 20261222);
  const ruin = ruinFor(mapId, (q.get('ruin') as RuinKind | null) ?? 'storm');
  const wide = mapById(mapId).w;
  const inward = (ruin.next.left - ruin.left) / 2400;
  const tick = (): void => {
    if (ruin.kind === 'crumble' && b.world.tick % 90 === 60) {
      breakAway(b.world, 0, ruin.left, 77);
      breakAway(b.world, wide, ruin.right, 79);
    }
    b.tick();
    ruin.left += inward;
    ruin.right -= inward;
  };
  return { world: b.world, map: mapId, seed: 20261222, tick, ruin };
}

/**
 * One rig after another from left to right. `&drive=1` they all drive, `&at=2` seconds: the devices go to work (rigs lie
 * on their side then, with `&lay=degrees`) and the beam of the last one's belt is cut.
 */
function rollingScene(): Scene {
  const mapId = q.get('map') ?? 'terraces';
  const world = createWorld({ map: mapId, seed, wind: 20 });
  const only = q.has('rig') ? [num('rig', 0)] : ROLLERS.map((_, i) => i);
  const x0 = num('x', 1000);
  only.forEach((n, i) => {
    stand(world, ROLLERS[n]!, x0 + i * num('gap', 260), num('y', 300));
    if (q.has('lay')) lay(world, i, num('lay', 90), num('lift', 60));
  });
  const at = Math.round(num('at', 1) * 60);
  const drive = num('drive', 0);
  const tick = (): void => {
    if (drive !== 0) for (let r = 0; r < world.nr; r++) setControls(world, r, drive > 0 ? 1 : -1, false);
    if (world.tick === at) {
      for (let r = 0; r < world.nr; r++) if (q.get('go') !== '0' && !levelOnce(world, r)) holdLevel(world, r, true);
      for (let r = 0; r < world.nr; r++) {
        if (only[r] !== 6 || q.get('cut') === '0') continue;
        const a = jointOf(world, r, jointKey(-6, 4)), b = jointOf(world, r, jointKey(6, 4));
        for (let k = world.rigB0[r]!; k < world.rigB1[r]!; k++) if (Math.min(world.bA[k]!, world.bB[k]!) === Math.min(a, b) && Math.max(world.bA[k]!, world.bB[k]!) === Math.max(a, b)) world.bBroken[k] = 1;
      }
    }
    step(world);
  };
  return { world, map: mapId, seed, tick, ruin: ruinFor(mapId, 'none') };
}

/** The battle of eight big rigs, each on something else, with every device and step of tuning. */
function rollersScene(): Scene {
  const s = eightScene();
  const kinds: PartId[] = ['bigwheel', 'giantwheel', 'track', 'track', 'bigwheel', 'track', 'giantwheel', 'track'];
  const w = s.world;
  for (let r = 0; r < w.nr; r++) {
    const kind = partIndex(kinds[r % kinds.length]!);
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
      // (Only for the picture: where a rig has a wheel, or could have had one, it gets the new kind.)
      const old = w.jPart[j]!;
      if (old >= 0 ? !PARTS[old]!.rolls : jointY(w.jKey[j]!) < 4 || jointX(w.jKey[j]!) % 4 !== 0) continue;
      const row = PARTS[kind]!;
      w.jPart[j] = kind;
      w.jSpeed[j] = row.rolls!.speed * (1 + 0.15 * (r % 4));
      w.jPull[j] = row.rolls!.pull;
      w.jGrip[j] = row.rolls!.grip * (1 + 0.25 * ((r + 1) % 4));
      w.jr[j] = row.r;
      w.jFlags[j] = w.jFlags[j]! | 2;
    }
    w.rigGear[r] = r % 3;
  }
  const { tick } = s;
  return { ...s, tick: (): void => {
    if (w.tick % 200 === 60) for (let r = 0; r < w.nr; r++) if (!levelOnce(w, r)) holdLevel(w, r, w.tick % 400 < 200);
    tick();
  } };
}

/** Light, with a tank above its Core. */
const FLYER: Line[] = [...JUMPER, [-6, -3, -5, -7, 'steel'], [-5, -7, 0, -6, 'steel'], [6, -3, 5, -7, 'steel'], [5, -7, 0, -6, 'steel']];
/** Wide: thrusters on two arms, tanks along the back, side jets at the ends. */
const WINGS: Line[] = [
  [-2, 0, -7, -1, 'steel'], [-2, 2, -7, -1, 'steel'], [-7, -1, -12, 1, 'steel'], [-2, 2, -12, 1, 'steel'], [2, 0, 7, -1, 'steel'], [2, 2, 7, -1, 'steel'], [7, -1, 12, 1, 'steel'], [2, 2, 12, 1, 'steel'],
  [-2, -2, -4, -6, 'steel'], [-4, -6, 0, -6, 'steel'], [0, -6, 4, -6, 'steel'], [4, -6, 2, -2, 'steel'], [-2, -2, 0, -6, 'steel'], [2, -2, 0, -6, 'steel'], [-4, -6, -7, -1, 'steel'], [4, -6, 7, -1, 'steel'], [-12, 1, -16, 0, 'timber'], [-7, -1, -16, 0, 'timber'], [12, 1, 16, 0, 'timber'], [7, -1, 16, 0, 'timber'],
  [-2, 2, -3, 5, 'steel'], [-3, 5, 0, 2, 'steel'], [2, 2, 3, 5, 'steel'], [3, 5, 0, 2, 'steel'],
];
const FLYERS: ((x: number, y: number) => Rig)[] = [
  rigFrom(0, FLYER, [[-5, 5, 'thruster', 90], [5, 5, 'thruster', 90], [0, -6, 'cannon', 20], [-5, -7, 'tank', 0], [5, -7, 'tank', 0]]),
  rigFrom(3, WINGS, [[-12, 1, 'thruster', 0], [12, 1, 'thruster', 0], [-7, -1, 'thruster', 0], [7, -1, 'thruster', 0], [-4, -6, 'tank', 0], [0, -6, 'tank', 0], [4, -6, 'tank', 0], [-3, 5, 'wheel', 0], [3, 5, 'wheel', 0]], withExtras({ gear: 'jets' })),
  rigFrom(1, FRAME, [...both('wheel', [[6, 4]]), [-7, 0, 'thruster', 90], [7, 0, 'thruster', 90], [0, -6, 'tank', 0]]),
];

/** Whether thrusters burn. A measuring script switches it while the page runs (`__stage.flames.on`), to compare within one battle. */
const flames = { on: q.get('burn') !== '0' };
/** Holds a rig in the air in the pose `x`, `y` (by joint), so much higher and leaning by so many degrees: for pictures, not for how it flies. */
function hold(world: World, r: number, x: Float64Array, y: Float64Array, high: number, lean: number): void {
  const c = world.rigCore[r]!, co = cosDeg(lean), si = sinDeg(lean);
  for (let j = world.rigJ0[r]!; j < world.rigJ1[r]!; j++) {
    const dx = x[j]! - x[c]!, dy = y[j]! - y[c]!;
    world.jpx[j] = world.jx[j] = world.jsx[j] = x[c]! + dx * co - dy * si;
    world.jpy[j] = world.jy[j] = world.jsy[j] = y[c]! - high + dx * si + dy * co;
    world.jvx[j] = world.jvy[j] = 0;
  }
}
function flyingScene(): Scene {
  const mapId = q.get('map') ?? 'terraces';
  const world = createWorld({ map: mapId, seed, wind: 20 });
  const only = q.has('rig') ? [num('rig', 0)] : FLYERS.map((_, i) => i);
  only.forEach((n, i) => { stand(world, FLYERS[n]!, num('x', 1000) + i * num('gap', 420), num('y', 300)); });
  const x0 = world.jx.slice(), y0 = world.jy.slice();
  const tick = (): void => {
    if (q.has('free')) {
      // Up to a height, and there as steady as short burns keep it.
      for (let r = 0; r < world.nr; r++) {
        const c = world.rigCore[r]!;
        burn(world, r, flames.on && world.tick > 30 && (world.jy[c]! > y0[c]! - num('high', 60) ? world.jvy[c]! > -60 : world.jvy[c]! > 30));
        leanTo(world, r, num('lean', 0));
        world.rigFull[r] = num('full', 0.7);
      }
      if (q.has('hit') && world.tick === Math.round(num('hit', 2) * 60)) {
        for (let j = 0; j < world.nj; j++) if (world.jPart[j] === partIndex('tank')) explodeAt(world, world.jx[j]!, world.jy[j]! - 6, shellIndex('mortar'), -1);
      }
      step(world);
      return;
    }
    for (let r = 0; r < world.nr; r++) { const now = world.tick / 60; burn(world, r, flames.on && now > num('from', 0.2) && now < num('until', 1e9)); }
    step(world);
    const t = world.tick / 60;
    for (let r = 0; r < world.nr; r++) {
      world.rigFull[r] = num('full', 0.7);
      world.rigDry[r] = num('full', 0.7) === 0 ? 1 : 0;
      hold(world, r, x0, y0, num('high', 60) + 5 * Math.sin(t * 2 + r), num('lean', 0) + 2 * Math.sin(t * 1.3 + r));
      if (world.rigGear[r] === GEAR_JETS && q.get('jets') !== '0') { world.rigWork[r] = 1; world.rigLevelT[r] = 1; world.rigLevelDir[r] = num('jets', 1); }
    }
  };
  return { world, map: mapId, seed, tick, ruin: ruinFor(mapId, 'none') };
}

/** The battle of eight big rigs, each with six thrusters where it has free joints below. */
function flyersScene(): Scene {
  const s = eightScene(), w = s.world;
  for (let r = 0; r < w.nr; r++) {
    let n = 0;
    for (let j = w.rigJ0[r]!; j < w.rigJ1[r]! && n < 6; j++) if (w.jPart[j]! < 0 && (w.jFlags[j]! & 1) === 0 && Math.abs(jointX(w.jKey[j]!)) >= 4 && jointY(w.jKey[j]!) <= 0) { w.jPart[j] = partIndex('thruster'); w.jPartFacing[j] = 90; n++; }
    for (let j = w.rigJ0[r]!, m = 0; j < w.rigJ1[r]! && m < 3; j++) if (w.jPart[j]! < 0 && jointY(w.jKey[j]!) < -8) { w.jPart[j] = partIndex('tank'); m++; }
    if (r % 2) w.rigGear[r] = GEAR_JETS;
  }
  const { tick } = s;
  return { ...s, tick: (): void => {
    w.jThrust.fill(0);
    if (q.has('calm')) step(w); else tick();
    // (Only the picture burns: a battle in which they really flew would not be the same with and without fire.)
    for (let r = 0; r < w.nr; r++) {
      w.rigBurn[r] = flames.on ? 1 : 0;
      for (let j = w.rigJ0[r]!; flames.on && j < w.rigJ1[r]!; j++) if (w.jPart[j] === partIndex('thruster')) w.jThrust[j] = 1;
      if (flames.on && r % 2) { w.rigWork[r] = 1; w.rigLevelT[r] = 1; w.rigLevelDir[r] = w.tick % 80 < 40 ? 1 : -1; }
    }
  } };
}

function tanksScene(): Scene {
  const mapId = q.get('map') ?? 'terraces';
  const world = createWorld({ map: mapId, seed, wind: 20 });
  const x = num('x', 1000), y = surfaceBelow(world.terrain!, x, num('y', 300));
  const gap = Math.round(num('gap', 0.7) * 60);
  return { world, map: mapId, seed, ruin: ruinFor(mapId, 'none'), tick: (): void => {
    step(world);
    const n = Math.floor(world.tick / gap) - 1;
    if (world.tick % gap !== 0 || n < 0 || n > 4) return;
    world.events.set([EV.TANK, x + n * 130, y - 24, -1, n / 4, TANK_BLAST.empty.r + ((TANK_BLAST.full.r - TANK_BLAST.empty.r) * n) / 4, -1, 0], world.nev++ * 8);
  } };
}

function buildScene(): Scene {
  const mapId = q.get('map') ?? 'terraces';
  const carves = [{ shape: 'blast' as const, x: 2190, y: 700, r: 17, x2: 2190, y2: 700, n: 5 }];
  const world = createWorld({ map: mapId, seed, carves });
  const make = q.has('spread') ? SPREAD : q.has('flyer') ? FLYERS[num('flyer', 0)]! : q.has('roller') ? ROLLERS[num('roller', 3)]! : MAKERS[num('rig', 0)]!;
  const probe = make(0, 0);
  const lowest = Math.max(2, ...probe.beams.map((b) => Math.max(jointY(b.a), jointY(b.b))));
  const x = num('x', 2300);
  const foot = Math.max(3, ...probe.parts.filter((p) => isWheel(p.kind) && jointY(p.at) === lowest).map((p) => PARTS[partIndex(p.kind)]!.r));
  const rig = make(x, Math.round(surfaceBelow(world.terrain!, x, 560)) - lowest * 10 - foot - num('hoist', 0));
  const loads = restLoads(rig).load;
  // This rig is far from its limit at rest. For the picture the loads are scaled up to it.
  let top = 0;
  for (const v of loads) top = Math.max(top, Math.abs(v));
  const shown = Array.from(loads, (v) => (Math.pow(Math.abs(v) / top, 0.55)) * 0.98);
  const gun = rig.parts.find((p) => p.kind === 'railgun' || p.kind === 'cannon' || p.kind === 'howitzer');
  const angle = 26;
  const power = 72;
  const path: number[] = [];
  if (gun) {
    const row = SHELLS[shellIndex('cannon')]!;
    let px = rig.x + ((gun.at % 256) - 128) * 10 + cosDeg(angle) * 26;
    let py = rig.y + jointY(gun.at) * 10 - sinDeg(angle) * 26;
    let vx = cosDeg(angle) * row.speed * 0.72;
    let vy = -sinDeg(angle) * row.speed * 0.72;
    for (let i = 0; i < 900; i++) {
      path.push(px, py);
      vx += 30 / 60;
      vy += 360 / 60;
      px += vx / 60;
      py += vy / 60;
      if (surfaceBelow(world.terrain!, px, py) === py) break;
    }
    path.push(px, py);
  }
  const from = jointKey(-7, -1);
  const mode = q.get('mode') ?? 'all';
  const build: BuildView = {
    rig,
    loads: mode === 'plain' ? null : shown,
    reach: mode === 'aim' || mode === 'plain' ? null : { from, radius: 80 },
    ghost: mode === 'aim' || mode === 'plain' ? null : { a: from, b: jointKey(-3, -8), mat: 'timber', ok: mode !== 'bad', label: mode === 'bad' ? 'too long' : '34' },
    joint: mode === 'aim' || mode === 'plain' ? null : from,
    strainLabel: touch ? '98%' : '98%  about to snap',
    aim: gun && mode !== 'plain' && mode !== 'bad' ? { at: gun.at, angle, power, path, label: `${angle}\u00b0  \u00b7  ${power}%`, handle: touch ? 22 : 13 } : null,
    ...(q.has('ghost') ? { ghost: null, reach: null, ghostPart: { at: jointKey(num('gx', 6), num('gy', 4)), kind: q.get('ghost') as PartId, facing: 0, ok: q.get('ok') !== '0', label: '110' } } : {}),
    ...(q.has('beam') ? { beam: num('beam', 0) } : {}),
    ...(q.has('hoist') ? { hoist: num('hoist', 0) } : {}),
    finger: touch && mode === 'all' ? { x: 236, y: 170 } : null,
  };
  void handleDistance;
  return { world, map: mapId, seed, tick: () => undefined, ruin: ruinFor(mapId, 'none'), build };
}

/** Materials in rows (new, worn, broken) and all parts, on a rig that never moves. */
function partsScene(): Scene {
  const world = createWorld({ map: 'proving', seed });
  const mats: MaterialId[] = ['timber', 'steel', 'stone', 'cable', 'plate', 'reactive'];
  const kinds: PartId[] = ['wheel', 'thruster', 'cannon', 'scatter', 'mortar', 'drill', 'railgun', 'cluster', 'howitzer', 'emp', 'flak', 'dome', 'repair', 'bigwheel', 'giantwheel', 'track', 'tank'];
  const seat = num('seat', 0);
  const d = new RigDraft(seat, 1000, 420);
  mats.forEach((m, i) => [0, 0.35, 0.55, 0.8].forEach((w, n) => d.beam(-26 + n * 5, -10 + i * 3, -22 + n * 5, -10 + i * 3 - (n % 2), m, w)));
  kinds.forEach((p, i) => d.part(6 + (i % 4) * 7, -11 + Math.floor(i / 4) * 5, p, i % 2 ? 0 : 20));
  kinds.forEach((_, i) => d.beam(6 + (i % 4) * 7, -11 + Math.floor(i / 4) * 5, 6 + (i % 4) * 7, -8 + Math.floor(i / 4) * 5, 'steel'));
  return { world, map: 'proving', seed, tick: () => undefined, ruin: ruinFor('proving', 'none'), build: { rig: { ...d.rig, sealed: true }, loads: null } };
}

// --- running it ------------------------------------------------------------------------------------

const s: Scene = scene === 'eight' ? eightScene() : scene === 'rolling' ? rollingScene() : scene === 'rollers' ? rollersScene() : scene === 'flying' ? flyingScene() : scene === 'flyers' ? flyersScene() : scene === 'tanks' ? tanksScene() : scene === 'build' ? buildScene() : scene === 'parts' ? partsScene() : battleScene();

function size(): void {
  renderer.resize(innerWidth, innerHeight, devicePixelRatio || 1);
}
size();
const t0 = performance.now();
renderer.load(s.world, { map: s.map, seed: s.seed, carves: scene === 'battle' ? [] : [], names: NAMES, you: 0 });
const loadMs = performance.now() - t0;

function aimCamera(): void {
  const m = mapById(s.map);
  const view = q.get('view') ?? 'wide';
  if (q.has('cam')) {
    const [x, y, k] = q.get('cam')!.split(',').map(Number);
    cam.lookAt(x!, y!, k!);
  } else if (s.build) {
    const compact = innerHeight < 520;
    cam.padL = compact ? 60 : 206;
    cam.padB = compact ? 60 : 160;
    cam.padT = compact ? 44 : 60;
    if (scene === 'parts') { cam.padL = cam.padB = cam.padT = 0; cam.fitBox(730, 280, 1290, 520, 10); } else cam.fitBox(s.build.rig.x - 95, s.build.rig.y - 140, s.build.rig.x + 105, s.build.rig.y + 60, 8);
  } else if (view === 'wide') cam.fitBox(0, 0, m.w, m.h, 0);
  else if (view === 'mid') cam.lookAt(num('x', 2300), num('y', 760), 1.15);
  else cam.lookAt(num('x', 1700), num('y', 700), 2.6);
  cam.snap();
}
aimCamera();
addEventListener('resize', () => { size(); aimCamera(); });

const freeze = q.has('t') ? Math.round(num('t', 0) * 60) : -1;
function tick(): void {
  s.tick();
  renderer.tick(s.world);
}
if (freeze >= 0) {
  for (let i = 0; i < freeze; i++) {
    tick();
    if (i > 0) renderer.advance(1 / 60);
  }
  cam.shake = 0;
  if (q.has('on')) {
    const j = s.world.rigCore[num('on', 0)]!;
    cam.lookAt(s.world.jx[j]! + num('dx', 0), s.world.jy[j]! + num('dy', 0), num('k', 3));
    cam.snap();
  }
}

const debug = document.getElementById('debug')!;
debug.hidden = q.get('debug') !== '1';
/** Times of every frame, for tools/realshot.mjs --eval and the measuring script. */
const record = { gap: [] as number[], draw: [] as number[], sim: [] as number[], patch: [] as number[], loadMs };
(window as unknown as Record<string, unknown>)['__stage'] = { renderer, scene: s, record, flames };

let paused = freeze >= 0 && q.get('hold') !== '0';
let last = performance.now();
let owed = 0;
let shown = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!renderer.due(now)) return;
  const dt = Math.min(0.25, (now - last) / 1000);
  record.gap.push(now - last);
  last = now;
  const a = performance.now();
  if (!paused && !s.build) {
    owed = Math.min(owed + dt * 60, 6);
    while (owed >= 1) {
      tick();
      owed--;
    }
  }
  const b = performance.now();
  const still = paused ? (s.build ? dt : 0) : dt;
  if (s.build) renderer.drawBuild({ dt: still, build: s.build, ruin: s.ruin, next: null });
  else renderer.drawBattle({ alpha: paused ? 1 : owed, dt: still, ruin: s.ruin, next: q.get('next') ?? 'STORM NEXT ROUND' });
  const c = performance.now();
  record.sim.push(b - a);
  record.draw.push(c - b);
  if (q.has('follow')) {
    const j = s.world.rigCore[num('follow', 0)]!;
    cam.lookAt(s.world.jx[j]!, s.world.jy[j]! - 20, cam.tk);
  }
  if (!debug.hidden && shown++ % 15 === 0) {
    const v = renderer.stats();
    debug.textContent = `${(1000 / (v.frameMs || 16.7)).toFixed(0)} fps  draw ${v.drawMs.toFixed(1)} ms  quality ${v.level}\nbeams ${v.beams}  particles ${v.particles}  lights ${v.lights}\ntiles ${v.tiles}  patch ${v.patchMs.toFixed(1)} (worst ${v.worstPatchMs.toFixed(1)}) ms\nload ${loadMs.toFixed(0)} ms  t ${(s.world.tick / 60).toFixed(1)} s`;
  }
}
requestAnimationFrame(frame);

let held: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { held = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!held) return;
  cam.panBy(e.clientX - held.x, e.clientY - held.y);
  held = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', () => { held = null; });
canvas.addEventListener('wheel', (e) => { cam.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); e.preventDefault(); }, { passive: false });
addEventListener('keydown', (e) => { if (e.key === ' ') paused = !paused; });
