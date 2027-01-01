// Takes the picture of a moment with the game's own renderer, close by and without any sign, and writes down what the drawing over it needs: the
// way of the shell, the beams, and how everything moves, all in pixels of the picture.

import { Renderer } from '../../src/render/index';
import { SEAT_COLOR, setSeatColors } from '../../src/render/palette';
import { PLAYER_COLORS } from '../../src/session/playerColors';
import { PARTS, SHELLS } from '../../src/sim/constants';
import { mapById } from '../../src/sim/maps';
import { EV, EV_STRIDE, F_DEAD, F_DEBRIS } from '../../src/sim/physics';
import { FLAME, NOZZLE } from '../../src/render/rigs';
import { density } from '../../src/sim/terrain';
import type { Moment } from './hunt';
import { replay } from './hunt';

export interface Line { ax: number; ay: number; bx: number; by: number; mat: number; rig: number; broken: boolean; loose: boolean; vx: number; vy: number; wide: number }
export interface Shot {
  name: string; w: number; h: number;
  /** Pixels for one unit of the world. */
  k: number;
  /** Where it strikes, and the direction the shell came in, as a unit vector. */
  hit: { x: number; y: number; dx: number; dy: number; r: number; shell: string; why: string };
  /** The way of the shell up to the hit, oldest first. */
  path: [number, number][];
  /** Other shells in the air, with their last way. */
  others: [number, number][][];
  beams: Line[];
  /** Loose pieces: where, how fast (pixels a tick). */
  bits: { x: number; y: number; vx: number; vy: number; part: boolean }[];
  cores: { x: number; y: number; r: number; color: string; victim: boolean; vx: number; vy: number }[];
  /** Wheels, guns and the like: where, how large, which (`id` in PARTS), whose, and how fast (pixels a tick). */
  parts: { x: number; y: number; r: number; kind: string; rig: number; vx: number; vy: number }[];
  /** Thrusters that burn: the mouth, which way the flame goes (a unit vector), how long it is. */
  flames: { x: number; y: number; dx: number; dy: number; long: number }[];
  /** The rig that is struck and the one that shot, as numbers of `beams[].rig` (-1: nobody). */
  victim: number; by: number;
  color: { victim: string; by: string };
}

export interface View { w: number; h: number; k: number; /** Ticks after the hit. */ after?: number; dx?: number; dy?: number; night?: number; ruin?: boolean; /** Which of the eight colours each seat has, as players choose them in the lobby. */ colors?: number[] }

let renderer: Renderer | null = null;
/** The same picture twice: with the rigs, and only the place. Neither has an explosion, a shell or smoke in it: those are drawn by hand (art.ts). */
export interface Plates { full: HTMLCanvasElement; back: HTMLCanvasElement; /** The same twice as large (SHARP), for edges that are to be smooth in the end. */ full2: HTMLCanvasElement; back2: HTMLCanvasElement }
export const SHARP = 2;
export let plates: Plates | null = null;
/** The last shot, and how deep a pixel of it is in the ground (0 air to 1 deep inside, a half at the surface). */
export let last: { shot: Shot; ground: (x: number, y: number) => number } | null = null;

export function shoot(canvas: HTMLCanvasElement, m: Moment, v: View): Shot {
  setSeatColors(v.colors);
  // (One pixel of the page is one of the picture, and the renderer draws SHARP times as fine.)
  const ratio = 1, cssW = v.w, cssH = v.h, until = m.tick + (v.after ?? 2), from = Math.max(1, m.tick - 90);
  canvas.style.width = `${cssW}px`; canvas.style.height = `${cssH}px`;
  renderer?.destroy();
  const r = renderer = new Renderer(canvas, { quality: 2, calm: true });
  r.resize(cssW, cssH, SHARP);
  const map = mapById(m.map), cam = r.camera, trails = new Map<number, { at: [number, number][]; kind: number; slot: number }>();
  let strikes: { x: number; y: number; r: number; id: number } | null = null, loaded = false;
  const c = replay(m, until, (c) => {
    const w = c.world;
    for (let i = 0; i < w.ns; i++) if (w.shLive[i]) { const t = trails.get(w.shId[i]!) ?? { at: [], kind: w.shKind[i]!, slot: i }; t.at.push([w.shX[i]!, w.shY[i]!]); if (t.at.length > 80) t.at.shift(); trails.set(w.shId[i]!, t); }
    for (let n = 0; n < w.nev; n++) { const o = n * EV_STRIDE; if ((w.events[o] === EV.EXPLOSION || w.events[o] === EV.TANK) && Math.abs(c.tick - m.tick) <= 2 && Math.hypot(w.events[o + 1]! - m.x, w.events[o + 2]! - m.y) < 160) strikes = { x: w.events[o + 1]!, y: w.events[o + 2]!, r: w.events[o] === EV.TANK ? w.events[o + 5]! : w.events[o + 3]!, id: -1 }; }
    if (c.tick < from) return;
    if (!loaded) { loaded = true; r.load(w, { map, seed: m.before.seed, carves: m.before.carves, night: v.night ?? 0.15, ...(v.colors ? { colors: v.colors } : {}) }); cam.lookAt(m.x + (v.dx ?? 0), m.y + (v.dy ?? 0), v.k / ratio); cam.snap(); } else { r.unseen(w); r.rigs.tick(w, 1 / 60); }
  });
  cam.shake = 0; cam.setBounds(-1e5, -1e5, 2e5, 2e5, 20); cam.lookAt(m.x + (v.dx ?? 0), m.y + (v.dy ?? 0), v.k / ratio); cam.snap();
  // (The ground is made a few tiles each frame.)
  const shrink = (from: HTMLCanvasElement): HTMLCanvasElement => { const q = document.createElement('canvas'), g = q.getContext('2d')!; q.width = v.w; q.height = v.h; g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, v.w, v.h); return q; };
  // (For the first of the two; then it is there.)
  let frames = 90;
  const copy = (): HTMLCanvasElement => { for (; frames > 0; frames--) r.drawBattle({ alpha: 1, dt: 0, ruin: v.ruin ? c.ruin : null, next: null, signs: false }); const q = document.createElement('canvas'); q.width = v.w * SHARP; q.height = v.h * SHARP; q.getContext('2d')!.drawImage(canvas, 0, 0, q.width, q.height); return q; };
  r.effects.attach(c.world, r.ground);
  // No shell in the plates: the drawing has its own. (The count is put back, the world goes on being read below.)
  // Nor a flame of a thruster, for the same reason: they are put out for the plates and written down for the drawing.
  const shells = c.world.ns, burn = c.world.jThrust.slice(); c.world.ns = 0; c.world.jThrust.fill(0);
  // (The renderer keeps how strongly each flame burns from tick to tick: a tick of no time makes it look again.)
  r.rigs.tick(c.world, 0);
  // (Rigs fade in and out over time, and no time passes here: `settle` makes it at once.)
  const back2 = ((): HTMLCanvasElement => { r.rigs.hidden.fill(1); r.rigs.settle(); const q = copy(); r.rigs.hidden.fill(0); r.rigs.settle(); return q; })();
  frames = 6;
  const full2 = copy();
  plates = { back: shrink(back2), full: shrink(full2), back2, full2 };
  c.world.ns = shells; c.world.jThrust.set(burn);
  const w = c.world, sx = (x: number): number => cam.toScreenX(x) * ratio, sy = (y: number): number => cam.toScreenY(y) * ratio, k = cam.k * ratio, at = strikes as { x: number; y: number; r: number } | null ?? { x: m.x, y: m.y, r: 40 };
  const color = (rig: number): string => PLAYER_COLORS[SEAT_COLOR[w.rigSeat[rig]! & 7]!]!.hex;
  let best: [number, number][] = [], least = 90, shell = m.kind;
  for (const t of trails.values()) { const e = t.at[t.at.length - 1]!, d = Math.hypot(e[0] - at.x, e[1] - at.y); if (d < least && t.at.length > 3) { least = d; best = t.at; shell = t.kind; } }
  const path = [...best.map(([x, y]): [number, number] => [sx(x), sy(y)]), [sx(at.x), sy(at.y)] as [number, number]], p = path[Math.max(0, path.length - 5)]!, e = path[path.length - 1]!, l = Math.hypot(e[0] - p[0], e[1] - p[1]) || 1;
  const beams: Line[] = [], bits: Shot['bits'] = [];
  const inside = (x: number, y: number): boolean => x > -200 && y > -200 && x < v.w + 200 && y < v.h + 200;
  for (let b = 0; b < w.nb; b++) {
    const i = w.bA[b]!, j = w.bB[b]!, ax = sx(w.jx[i]!), ay = sy(w.jy[i]!), bx = sx(w.jx[j]!), by = sy(w.jy[j]!);
    if (!inside((ax + bx) / 2, (ay + by) / 2) || w.bBroken[b]) continue;
    beams.push({ ax, ay, bx, by, mat: w.bMat[b]!, rig: w.bRig[b]!, broken: false, loose: ((w.jFlags[i]! | w.jFlags[j]!) & F_DEBRIS) !== 0, vx: ((w.jvx[i]! + w.jvx[j]!) / 120) * k, vy: ((w.jvy[i]! + w.jvy[j]!) / 120) * k, wide: k * 3 });
  }
  for (let j = 0; j < w.nj; j++) { const x = sx(w.jx[j]!), y = sy(w.jy[j]!); if ((w.jFlags[j]! & F_DEBRIS) && !(w.jFlags[j]! & F_DEAD) && inside(x, y)) bits.push({ x, y, vx: (w.jvx[j]! / 60) * k, vy: (w.jvy[j]! / 60) * k, part: w.jPart[j]! >= 0 }); }
  const cores = [...Array(w.nr).keys()].filter((i) => w.rigAlive[i]).map((i) => { const j = w.rigCore[i]!; return { x: sx(w.jx[j]!), y: sy(w.jy[j]!), r: 12 * k, color: color(i), victim: i === m.victim, vx: (w.jvx[j]! / 60) * k, vy: (w.jvy[j]! / 60) * k }; }).filter((q) => inside(q.x, q.y));
  const parts = [...Array(w.nj).keys()].filter((j) => w.jPart[j]! >= 0 && !(w.jFlags[j]! & F_DEAD) && inside(sx(w.jx[j]!), sy(w.jy[j]!))).map((j) => ({ x: sx(w.jx[j]!), y: sy(w.jy[j]!), r: PARTS[w.jPart[j]!]!.r * k, kind: PARTS[w.jPart[j]!]!.id, rig: w.jRig[j]!, vx: (w.jvx[j]! / 60) * k, vy: (w.jvy[j]! / 60) * k }));
  // (A flame dies down more slowly than the push that feeds it, and a picture wants them all: every thruster of a rig that burns at all gets one.)
  const lit = new Set([...Array(w.nj).keys()].filter((j) => burn[j]! > 0.01).map((j) => w.jRig[j]!));
  const flames = [...Array(w.nj).keys()].filter((j) => lit.has(w.jRig[j]!) && r.rigs.burns(w, j) && inside(sx(w.jx[j]!), sy(w.jy[j]!))).map((j) => { const dx = -r.rigs.sin[w.jRig[j]!]!, dy = r.rigs.cos[w.jRig[j]!]!; return { x: sx(w.jx[j]!) + dx * NOZZLE * k, y: sy(w.jy[j]!) + dy * NOZZLE * k, dx, dy, long: FLAME * Math.max(0.7, burn[j]!) * k }; });
  const shot: Shot = { name: m.name, w: v.w, h: v.h, k, hit: { x: e[0], y: e[1], dx: (e[0] - p[0]) / l, dy: (e[1] - p[1]) / l, r: at.r * k, shell: SHELLS[shell]?.id ?? '', why: m.why }, path, others: [...trails.values()].filter((t) => t.at !== best && w.shLive[t.slot] !== 0 && w.shId[t.slot] !== undefined && t.at.some(([x, y]) => inside(sx(x), sy(y)))).map((t) => t.at.slice(-30).map(([x, y]) => [sx(x), sy(y)])), beams, bits, cores, color: { victim: color(m.victim), by: m.by >= 0 ? color(m.by) : '#ffffff' }, parts, flames, victim: m.victim, by: m.by };
  const t = w.terrain, x0 = sx(0), y0 = sy(0);
  last = { shot, ground: (x, y) => (t ? Math.min(1, density(t, (x - x0) / k, (y - y0) / k) / 25) : 0) };
  return shot;
}
