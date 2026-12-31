// The planned battle of the own rig, kept tick by tick, so that the playhead can show any moment of it at once,
// forwards and backwards. The background run (track.ts) records it; `FilmStage` puts one moment of it into a world
// of its own, which the renderer draws like any other. The ground is not copied: the holes are made again.

import { gravityOf, groundOf } from '../../sim/index';
import type { Combat, MatchState, Rig } from '../../sim/index';
import { carveTerrain } from '../../sim/terrain';
import { copyGround, fallAway } from '../../sim/ground';
import { EV, EV_STRIDE, F_RUBBLE, addDome, addRig, createWorld, rigTilt } from '../../sim/physics';
import type { World } from '../../sim/physics';
import { PART_THRUSTER } from '../../sim/constants';
import type { Carve } from '../../sim/types';

/** Tipped this far, in degrees, a rig is lying down. */
const OVER = 75;
/** Numbers kept of each shell in every tick. */
const SHELL = 10;

interface Shot { joints: Float32Array; flags: Uint8Array; load: Int8Array; broken: Uint8Array; rig: Float32Array; rubble: Float32Array; shells: Float32Array; domes: Float32Array; events: Float64Array | null; carves: number; parts: Int8Array; /** By thruster (see `jets`), how strongly it burns, 0 to 255. */ thrust: Uint8Array }

export type MarkKind = 'breaks' | 'over' | 'loose' | 'lost';
/** Something the player should know of, at a moment of the battle. `n`: how many beams broke there. */
export interface Mark { at: number; kind: MarkKind; n: number }

export class Film {
  private readonly shots: Shot[] = [];
  private carves: readonly Carve[] = [];
  private readonly list: Mark[] = [];
  private lying = false;
  private outBefore = false;
  readonly rig: Rig;
  /** The joints with a thruster. */
  readonly jets: readonly number[];

  constructor(private readonly c: Combat, private readonly seat: number) {
    const w = c.world, r = c.rigOf[seat]!;
    this.rig = c.rigs[seat]!;
    this.jets = Array.from({ length: w.rigJ1[r]! - w.rigJ0[r]! }, (_, i) => w.rigJ0[r]! + i).filter(j => w.jPart[j] === PART_THRUSTER);
    this.take();
  }

  /** The last tick there is a picture of. */
  get ticks(): number { return this.shots.length - 1; }
  get marks(): readonly Mark[] { return this.list; }

  /** After every tick of the run. */
  take(): void {
    const { c } = this, w = c.world, r = c.rigOf[this.seat]!, j1 = w.rigJ1[r]!, b1 = w.rigB1[r]!, tick = this.shots.length;
    const last = this.shots[tick - 1];
    const joints = new Float32Array(j1 * 2);
    for (let j = 0; j < j1; j++) { joints[j * 2] = w.jx[j]!; joints[j * 2 + 1] = w.jy[j]!; }
    // (Most ticks nothing breaks: then the list of the tick before does.)
    let flags: Uint8Array = w.jFlags.slice(0, j1), broken: Uint8Array = w.bBroken.slice(0, b1), parts: Int8Array = w.jPart.slice(0, j1);
    if (last && same(parts, last.parts)) parts = last.parts;
    // (Most of the time none burns, or all of them do at full strength.)
    let thrust: Uint8Array = NO_FIRE;
    if (this.jets.some(j => w.jThrust[j]! > 0)) { thrust = Uint8Array.from(this.jets, j => Math.min(255, Math.ceil(w.jThrust[j]! * 255))); if (last && same(thrust, last.thrust)) thrust = last.thrust; }
    if (last && same(flags, last.flags)) flags = last.flags;
    if (last && same(broken, last.broken)) broken = last.broken;
    const load = new Int8Array(b1);
    for (let b = 0; b < b1; b++) load[b] = Math.max(-127, Math.min(127, w.bLoad[b]! * 100));
    let rubble = NONE;
    if (w.nj > j1) {
      const list: number[] = [];
      for (let j = j1; j < w.nj; j++) if ((w.jFlags[j]! & (F_RUBBLE | 1)) !== 0 && w.jLife[j]! > 0) list.push(w.jx[j]!, w.jy[j]!, w.jr[j]!, w.jFlags[j]!);
      if (list.length) rubble = Float32Array.from(list);
    }
    let shells = NONE;
    if (w.ns > 0) {
      const list: number[] = [];
      for (let i = 0; i < w.ns; i++) list.push(w.shLive[i]!, w.shId[i]!, w.shKind[i]!, w.shX[i]!, w.shY[i]!, w.shPX[i]!, w.shPY[i]!, w.shVX[i]!, w.shVY[i]!, w.shOwner[i]!);
      shells = Float32Array.from(list);
    }
    let domes = NONE;
    if (w.nd > 0) { domes = new Float32Array(w.nd * 3); for (let d = 0; d < w.nd; d++) { domes[d * 3] = w.dOn[d]!; domes[d * 3 + 1] = w.dFace[d]!; domes[d * 3 + 2] = w.dLeft[d]!; } }
    const core = w.rigCore[r]!, root = w.jBody[core]!, tilt = rigTilt(w, r);
    const rig = Float32Array.of(w.rigAlive[r]!, w.rigOut[r]!, w.rigHp[r]!, w.rigThrottle[r]!, w.rigHop[r]!, w.rigHopX[r]!, w.rigHopY[r]!, w.rigHopPower[r]!, w.rigTilting[r]!, w.bodyTouch[root]!, w.shSerial, w.rigX0[r]!, w.rigY0[r]!, w.rigX1[r]!, w.rigY1[r]!, w.rigLevelT[r]!, w.rigLevelDir[r]!, w.rigBurn[r]!, w.rigFull[r]!, w.rigDry[r]!, w.rigWork[r]!);
    const events = tick > 0 && w.nev > 0 ? w.events.slice(0, w.nev * EV_STRIDE) : null;
    this.carves = w.newCarves;
    this.shots.push({ joints, flags, load, broken, rig, rubble, shells, domes, events, carves: w.newCarves.length, parts, thrust });
    this.note(tick, w, r, Math.abs(tilt));
  }

  private note(tick: number, w: World, r: number, tilt: number): void {
    let n = 0;
    for (let i = 0; tick > 0 && i < w.nev; i++) if (w.events[i * EV_STRIDE] === EV.SNAP && w.events[i * EV_STRIDE + 3] === r) n++;
    if (n) {
      const old = this.list.filter(m => m.kind === 'breaks').at(-1);
      if (old && tick - old.at < 20) old.n += n; else this.list.push({ at: tick, kind: 'breaks', n });
    }
    const over = tilt >= OVER && w.rigOut[r] === 0;
    // (A rig that rolls down a hill goes over again and again: once is enough.)
    if (over && !this.lying && !this.list.some(m => m.kind === 'over' && tick - m.at < 300)) this.list.push({ at: tick, kind: 'over', n: 0 });
    this.lying = over || (this.lying && tilt > 40);
    if (w.rigOut[r] !== 0 && !this.outBefore) { this.outBefore = true; this.list.push({ at: tick, kind: 'loose', n: 0 }); }
    if (w.rigAlive[r] === 0 && this.list.at(-1)?.kind !== 'lost') this.list.push({ at: tick, kind: 'lost', n: 0 });
  }

  /** Bytes it takes, for the measuring. */
  get size(): number { return this.shots.reduce((n, s) => n + s.joints.byteLength + s.load.byteLength + s.rubble.byteLength + s.shells.byteLength + s.rig.byteLength + (s.events?.byteLength ?? 0) + 200, 0); }

  shot(tick: number): Shot { return this.shots[Math.max(0, Math.min(this.ticks, Math.round(tick)))]!; }
  holes(tick: number): readonly Carve[] { return this.carves.slice(0, this.shot(tick).carves); }
}

const NONE = new Float32Array(0), NO_FIRE = new Uint8Array(0);
const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

/** What the plan does to the rig, in one line. Null: nothing to speak of. */
export function filmWords(marks: readonly Mark[]): { text: string; bad: boolean; at: number } | null {
  const s = (t: number): string => `${(t / 60).toFixed(1)} s`;
  const lost = marks.find(m => m.kind === 'lost'), loose = marks.find(m => m.kind === 'loose'), over = marks.find(m => m.kind === 'over');
  if (lost) return { text: `Your Core would not survive this plan: lost at ${s(lost.at)}`, bad: true, at: lost.at };
  if (loose) return { text: `Your Core comes out of its cradle at ${s(loose.at)}`, bad: true, at: loose.at };
  const n = marks.reduce((m, k) => m + k.n, 0), first = marks.find(m => m.kind === 'breaks');
  if (over && !first) return { text: `Falls over at ${s(over.at)}`, bad: true, at: over.at };
  if (first) return { text: `${n === 1 ? 'A beam breaks at' : `${n} beams break, the first at`} ${s(first.at)}${over ? `; falls over at ${s(over.at)}` : ''}`, bad: true, at: first.at };
  return null;
}

/** A world to draw one moment of a film in: the own rig from the film, the others that are in sight standing. */
export class FilmStage {
  readonly world: World;
  private readonly own: number;
  private readonly first: number;
  private at = -1;
  private film: Film;

  constructor(private readonly state: MatchState, film: Film, others: readonly Rig[]) {
    this.film = film;
    const w = this.world = createWorld({ terrain: copyGround(groundOf(state)), seed: state.seed, wind: state.wind, gravity: gravityOf(state) });
    addRig(w, film.rig);
    this.own = w.nj;
    for (const p of film.rig.parts) if (p.kind === 'dome') addDome(w, 0, w.rigKeys[0]!.get(p.at)!);
    for (const o of others) addRig(w, o);
    this.first = w.nj;
  }

  /** Whether another film can go on in this world: the same rig in the same place. */
  takes(f: Film): boolean { return f.rig === this.film.rig || (f.shot(0).joints.length === this.film.shot(0).joints.length && f.shot(0).broken.length === this.film.shot(0).broken.length && JSON.stringify(f.rig) === JSON.stringify(this.film.rig)); }

  /** `step`: the next tick while playing, with its events and its holes one by one; else a jump. True if the ground must be read again. */
  show(film: Film, tick: number, step: boolean): boolean {
    const w = this.world, s = film.shot(tick), jump = !step || film !== this.film || tick !== this.at + 1;
    const holes = film.holes(tick);
    this.film = film;
    this.at = Math.round(tick);
    // Backwards, or another plan with other holes: the ground from the start. (A new one each time: the picture compares the two.)
    const back = w.newCarves.length > holes.length || w.newCarves.some((c, i) => !sameHole(c, holes[i]!)), dug = back || (jump && holes.length > w.newCarves.length);
    if (dug) w.terrain = copyGround(back ? groundOf(this.state) : w.terrain!);
    if (back) w.newCarves = [];
    for (const c of holes.slice(w.newCarves.length)) {
      if (c.shape === 'fall') fallAway(w.terrain!, c); else carveTerrain(w.terrain!, c);
      w.newCarves.push(c);
    }
    for (let j = 0; j < this.own; j++) {
      const x = s.joints[j * 2]!, y = s.joints[j * 2 + 1]!;
      w.jpx[j] = jump ? x : w.jx[j]!; w.jpy[j] = jump ? y : w.jy[j]!;
      w.jx[j] = x; w.jy[j] = y;
      w.jvx[j] = (x - w.jpx[j]!) * 60; w.jvy[j] = (y - w.jpy[j]!) * 60;
      w.jFlags[j] = s.flags[j]!;
      w.jPart[j] = s.parts[j]!;
    }
    film.jets.forEach((j, i) => { w.jThrust[j] = (s.thrust[i] ?? 0) / 255; });
    for (let b = 0; b < s.broken.length; b++) { w.bBroken[b] = s.broken[b]!; w.bLoad[b] = s.load[b]! / 100; }
    const n = Math.min(s.rubble.length / 4, w.jx.length - this.first);
    for (let i = 0; i < n; i++) {
      const j = this.first + i, x = s.rubble[i * 4]!, y = s.rubble[i * 4 + 1]!;
      w.jx[j] = w.jpx[j] = x; w.jy[j] = w.jpy[j] = y; w.jr[j] = s.rubble[i * 4 + 2]!; w.jFlags[j] = s.rubble[i * 4 + 3]!; w.jRig[j] = -1; w.jPart[j] = -1; w.jBody[j] = j; w.jLife[j] = 1;
    }
    w.nj = this.first + n;
    const q = s.rig;
    w.rigAlive[0] = q[0]!; w.rigOut[0] = q[1]!; w.rigHp[0] = q[2]!; w.rigThrottle[0] = q[3]!; w.rigHop[0] = q[4]!; w.rigHopX[0] = q[5]!; w.rigHopY[0] = q[6]!; w.rigHopPower[0] = q[7]!; w.rigTilting[0] = q[8]!;
    w.bodyTouch[w.jBody[w.rigCore[0]!]!] = q[9]!;
    w.rigX0[0] = q[11]!; w.rigY0[0] = q[12]!; w.rigX1[0] = q[13]!; w.rigY1[0] = q[14]!;
    w.rigLevelT[0] = q[15]!; w.rigLevelDir[0] = q[16]!;
    w.rigBurn[0] = q[17]!; w.rigFull[0] = q[18]!; w.rigDry[0] = q[19]!; w.rigWork[0] = q[20]!;
    w.shSerial = q[10]!;
    w.ns = s.shells.length / SHELL;
    for (let i = 0; i < w.ns; i++) {
      const o = i * SHELL, v = s.shells;
      w.shLive[i] = v[o]!; w.shId[i] = v[o + 1]!; w.shKind[i] = v[o + 2]!; w.shX[i] = v[o + 3]!; w.shY[i] = v[o + 4]!; w.shPX[i] = v[o + 5]!; w.shPY[i] = v[o + 6]!; w.shVX[i] = v[o + 7]!; w.shVY[i] = v[o + 8]!; w.shOwner[i] = v[o + 9]!; w.shLife[i] = 1;
    }
    for (let d = 0; d < w.nd; d++) { w.dOn[d] = s.domes[d * 3] ?? 0; w.dFace[d] = s.domes[d * 3 + 1] ?? 0; w.dLeft[d] = s.domes[d * 3 + 2] ?? 0; }
    w.nev = 0;
    if (!jump && s.events) { w.events.set(s.events); w.nev = s.events.length / EV_STRIDE; }
    w.tick = this.at;
    return dug;
  }
}
const sameHole = (a: Carve, b: Carve): boolean => a.shape === b.shape && a.x === b.x && a.y === b.y && a.r === b.r && a.x2 === b.x2 && a.y2 === b.y2 && a.n === b.n;
