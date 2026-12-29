// Listens to a battle: reads what happened in a tick and the state of the world, and decides what is to be
// heard. Only reads the simulation. Creates nothing while it runs: wishes are collected in lists by number
// of the sound, so equal sounds of one tick become a single, slightly louder one.

import { GEAR_GYRO, GEAR_JETS, MATERIALS, PARTS, PART_TANK, PART_THRUSTER, PART_TRACK, SHELLS } from '../sim/constants';
import { EV, EV_STRIDE, F_DEAD, F_DEBRIS, F_RUBBLE } from '../sim/physics';
import type { World } from '../sim/physics';
import { CELL } from '../sim/types';
import type { Heard as Noise, RuinKind } from '../sim/types';
import { hear, heard, reachOf } from './place';
import type { Ear } from './place';
import { SOUND, SOUNDS } from './sounds';
import type { SoundId } from './sounds';
import { scoreOf } from './voices';

/** Where the edges of the ruin are; `Combat.ruin` fits. */
export interface Edges { readonly kind: RuinKind; readonly left: number; readonly right: number; readonly floor: number }

/** What the listener sees (`Eyes` of the renderer fits). What is not seen is heard only from its side, and roughly how far off. */
export interface Sight {
  readonly hidden: ArrayLike<number>;
  spot: (x: number, y: number) => boolean;
  from: (x: number, y: number) => Noise;
}
/** Where a noise from the dark is played, in units beyond the edge of the picture: near, far, very far. */
const BEYOND: readonly number[] = [0, 900, 2600, 4800];

/** What is played on. The real one is player.ts, the tests have one that takes notes. */
export interface Output {
  play: (sound: number, gain: number, cutoff: number, pan: number, delay: number, rate: number, score: number) => void;
  /** Sets one of the endless sounds; gain 0 lets it fade out. */
  level: (sound: number, gain: number, cutoff: number, pan: number, rate: number) => void;
}

/** Sounds started in one tick, at most; the important ones left over follow in the next. */
export const PER_TICK = 4;
const PATIENCE = 3;
/** Broken beams of one rig in quick succession that make a collapse. */
const COLLAPSE = 5;
const COLLAPSE_FADE = 0.94;
/** Share of its strength at which a beam starts to complain. */
export const CREAK_FROM = 0.72;
const HEAVY = 350;
/** More ticks than this missed: the page was asleep or caught up. Then nothing old is played. */
const GAP = 4;
const RAIL = SHELLS.findIndex((s) => s.id === 'rail');
const PELLET = SHELLS.findIndex((s) => s.id === 'pellet');
const REACTIVE = 5;

const SHOT: Partial<Record<string, SoundId>> = { cannon: 'cannon', pellet: 'scatter', mortar: 'mortar', drill: 'drill', cluster: 'cluster', emp: 'emp', rail: 'rail', howitzer: 'howitzer' };
/** By row of SHELLS: the sound of its gun, or -1. */
export const SHOT_OF: readonly number[] = SHELLS.map((s) => { const id = SHOT[s.id]; return id ? SOUND[id] : -1; });
type MatName = (typeof MATERIALS)[number]['id'];
const byMaterial = (names: Record<MatName, SoundId>): readonly number[] => MATERIALS.map((m) => SOUND[names[m.id]]);
export const HIT_OF = byMaterial({ timber: 'hitTimber', steel: 'hitSteel', stone: 'hitStone', cable: 'hitCable', plate: 'hitPlate', reactive: 'hitReactive', cradle: 'hitSteel' });
export const SNAP_OF = byMaterial({ timber: 'snapTimber', steel: 'snapSteel', stone: 'snapStone', cable: 'snapCable', plate: 'snapPlate', reactive: 'snapPlate', cradle: 'snapSteel' });
export const CREAK_OF = byMaterial({ timber: 'creakTimber', steel: 'creakSteel', stone: 'creakStone', cable: 'creakCable', plate: 'creakSteel', reactive: 'creakSteel', cradle: 'creakSteel' });

/** The sound of an explosion by its radius. */
export const boomOf = (r: number): number => (r <= 38 ? SOUND.boomSmall : r <= 80 ? SOUND.boomMid : SOUND.boomBig);
const BOOM_R = (r: number): number => (r <= 38 ? 34 : r <= 80 ? 58 : 110);

const LOOPS: readonly number[] = [SOUND.engine, SOUND.wheels, SOUND.tilt, SOUND.dome, SOUND.storm, SOUND.flood, SOUND.wind, SOUND.tracks, SOUND.burn, SOUND.hiss];
const ENGINE = 0, WHEELS = 1, TILT = 2, DOME = 3, STORM = 4, FLOOD = 5, WIND = 6, TRACKS = 7, BURN = 8, HISS = 9;
/** Ticks between two looks at what a rig rolls on. */
const LOOK = 60;
/** How far a go of the legs has got when they fold away again. */
const LEGS_BACK = 0.88;

export class BattleSound {
  private world: World | null = null;
  private tick = 0;
  private serial = 0;
  private readonly h = heard();
  // Wishes, by number of the sound.
  private readonly wish = new Uint8Array(SOUNDS.length);
  private readonly wGain = new Float32Array(SOUNDS.length);
  /** The loudest of several equal ones, and the power of the others. */
  private readonly wBest = new Float32Array(SOUNDS.length);
  private readonly wMore = new Float32Array(SOUNDS.length);
  private readonly wCut = new Float32Array(SOUNDS.length);
  private readonly wPan = new Float32Array(SOUNDS.length);
  private readonly wDelay = new Float32Array(SOUNDS.length);
  private readonly wRate = new Float32Array(SOUNDS.length);
  private readonly wSince = new Int32Array(SOUNDS.length);
  /** Tick at which a sound was last played. */
  private readonly lastAt = new Int32Array(SOUNDS.length).fill(-9999);
  // Endless sounds: strength summed over all sources, the rest from the strongest.
  private readonly lGain = new Float32Array(LOOPS.length);
  private readonly lBest = new Float32Array(LOOPS.length);
  private readonly lCut = new Float32Array(LOOPS.length);
  private readonly lPan = new Float32Array(LOOPS.length);
  private readonly lRate = new Float32Array(LOOPS.length);
  // By rig.
  private readonly hop = new Int32Array(32);
  private readonly fuel = new Int32Array(32);
  private readonly snaps = new Float32Array(32);
  private readonly creakAt = new Int32Array(32);
  /** What it rolls on: pitch of its wheels (larger ones are lower), and the share of them that are tracks. */
  private readonly deep = new Float32Array(32).fill(1);
  private readonly belts = new Float32Array(32);
  private readonly level = new Float32Array(32);
  /** Its thrusters: how many, whether they burn, since when, and when they last did. */
  private readonly jets = new Uint8Array(32);
  private readonly lit = new Uint8Array(32);
  private readonly litAt = new Int32Array(32);
  private readonly outAt = new Int32Array(32);
  /** When its side jets last pushed. */
  private readonly sideAt = new Int32Array(32);
  private moved = new Float32Array(0);
  private spent = new Uint8Array(0);
  private thunderAt = 0;
  private sight: Sight | null = null;

  constructor(private readonly out: Output, private readonly rnd: () => number = Math.random) {}

  /** After every tick. With `sight`: what a rig in the dark does by itself is not heard, and its shots only from their side. */
  take(w: World, ear: Ear, ruin: Edges | null, sight: Sight | null): void {
    this.sight = sight;
    const unseen = sight?.hidden ?? null;
    if (w !== this.world || w.tick < this.tick || w.tick - this.tick > GAP) this.begin(w);
    this.tick = w.tick;
    this.shots(w, ear);
    this.events(w, ear, unseen);
    this.moves(w, ear, unseen);
    if (w.tick % 6 === 2) this.loads(w, ear, unseen);
    if (w.tick % 4 === 1) this.endless(w, ear, ruin, unseen);
    this.flush();
  }

  /** Everything endless fades; for the end of a battle. */
  hush(): void {
    for (let i = 0; i < LOOPS.length; i++) this.out.level(LOOPS[i]!, 0, 1000, 0, 1);
    this.world = null;
  }

  private begin(w: World): void {
    this.world = w;
    // What is in the air already was fired before we listened. A world that has only just begun has everything still to tell.
    this.serial = w.tick <= 1 ? 0 : w.shSerial;
    this.wish.fill(0);
    this.lastAt.fill(-9999);
    this.snaps.fill(0);
    this.creakAt.fill(w.tick + 20);
    for (let r = 0; r < w.nr; r++) { this.hop[r] = w.tick <= 1 ? 0 : w.rigHop[r]!; this.fuel[r] = w.rigFuel[r]!; this.level[r] = w.tick <= 1 ? 0 : w.rigLevelT[r]!; }
    this.lit.set(w.rigBurn.subarray(0, 32));
    this.litAt.fill(w.tick);
    this.outAt.fill(w.tick - 999);
    this.sideAt.fill(w.tick - 999);
    this.rolling(w);
    this.moved = new Float32Array(w.jx.length);
    this.spent = new Uint8Array(w.bA.length);
    for (let b = 0; b < w.nb; b++) this.spent[b] = w.bFlags[b]! & 2;
    this.thunderAt = w.tick + 90;
  }

  private rolling(w: World): void {
    for (let r = 0; r < w.nr; r++) {
      let n = 0, sum = 0, tracks = 0, jets = 0;
      for (let j = w.rigJ0[r]!; j < w.rigJ1[r]!; j++) {
        const p = w.jPart[j]!;
        if (p === PART_THRUSTER && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0) jets++;
        if (p < 0 || !PARTS[p]!.rolls || (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) !== 0) continue;
        n++;
        sum += w.jr[j]!;
        if (p === PART_TRACK) tracks++;
      }
      this.jets[r] = jets;
      this.belts[r] = n > 0 ? tracks / n : 0;
      this.deep[r] = n > 0 ? Math.pow((8 * n) / sum, 0.45) : 1;
    }
  }

  /** A sound at a place in the world. If that is in the dark, it comes from its side and one of three distances, whatever the camera looks at. */
  private ask(ear: Ear, sound: number, x: number, y: number, gain: number, rate = 1, least = 0): void {
    if (!this.sight || this.sight.spot(x, y)) { this.wants(ear, sound, x, y, gain, rate, least); return; }
    const { dir, far } = this.sight.from(x, y);
    this.wants(ear, sound, ear.x + dir * (reachOf(ear) + BEYOND[far]!), ear.y, gain, rate, least);
  }

  private wants(ear: Ear, sound: number, x: number, y: number, gain: number, rate = 1, least = 0): void {
    const h = hear(ear, x, y, this.h);
    const g = Math.max(h.gain, least) * gain;
    if (g < 0.012) return;
    if (this.wish[sound] !== 0) {
      // Already wanted: the louder one counts, the other adds a little.
      const old = this.wBest[sound]!;
      this.wMore[sound] = this.wMore[sound]! + Math.min(old, g) * Math.min(old, g);
      const best = Math.max(old, g);
      this.wGain[sound] = best * Math.min(1.5, Math.sqrt(1 + (0.5 * this.wMore[sound]!) / (best * best)));
      if (g <= old) return;
    } else {
      this.wish[sound] = 1;
      this.wSince[sound] = this.tick;
      this.wGain[sound] = g;
      this.wMore[sound] = 0;
    }
    this.wBest[sound] = g;
    this.wCut[sound] = Math.max(h.cutoff, least > 0 ? 700 : 0);
    this.wPan[sound] = h.pan;
    this.wDelay[sound] = h.delay;
    this.wRate[sound] = rate;
  }

  private flush(): void {
    for (let n = 0; n < PER_TICK; n++) {
      let best = -1, high = -Infinity;
      for (let s = 0; s < SOUNDS.length; s++) {
        if (this.wish[s] === 0) continue;
        const r = SOUNDS[s]!;
        if (this.tick - this.lastAt[s]! < r.gap) { this.wish[s] = 0; continue; }
        const v = scoreOf(r.rank, r.db, this.wGain[s]!);
        if (v > high) { high = v; best = s; }
      }
      if (best < 0) return;
      this.wish[best] = 0;
      this.lastAt[best] = this.tick;
      this.out.play(best, this.wGain[best]!, this.wCut[best]!, this.wPan[best]!, this.wDelay[best]!, this.wRate[best]! * (0.95 + 0.1 * this.rnd()), high);
    }
    for (let s = 0; s < SOUNDS.length; s++) if (this.wish[s] !== 0 && (SOUNDS[s]!.rank < 2 || this.tick - this.wSince[s]! >= PATIENCE)) this.wish[s] = 0;
  }

  /** Shells that were not there a tick ago: a gun has fired. */
  private shots(w: World, ear: Ear): void {
    const fresh = w.shSerial - this.serial;
    if (fresh <= 0) return;
    const n = Math.min(w.shId.length, w.ns + fresh);
    let pellets = -2;
    for (let i = 0; i < n; i++) {
      if (w.shId[i]! < this.serial) continue;
      const kind = w.shKind[i]!;
      const sound = SHOT_OF[kind]!;
      if (sound < 0 || (w.shLive[i] === 0 && w.shLife[i] === 0 && w.shId[i] === 0)) continue;
      // Seven pellets are one shot.
      if (kind === PELLET) { if (pellets === w.shOwner[i]) continue; pellets = w.shOwner[i]!; }
      this.ask(ear, sound, w.shPX[i]!, w.shPY[i]!, 1, 1, kind === RAIL ? 0.12 : 0);
    }
    this.serial = w.shSerial;
  }

  private pitch(w: World, b: number): number {
    return b < 0 ? 1 : Math.min(1.3, Math.max(0.78, Math.pow(50 / Math.max(5, w.bLen[b]!), 0.28)));
  }

  private events(w: World, ear: Ear, unseen: ArrayLike<number> | null): void {
    const ev = w.events;
    let struck = false, blasts = false, fell = false;
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE;
      const x = ev[o + 1]!, y = ev[o + 2]!, a = ev[o + 3]!, b = ev[o + 4]!, c = ev[o + 5]!, d = ev[o + 6]!;
      switch (ev[o]!) {
        case EV.HIT: {
          const crash = ev[o + 7] === 1;
          if (!crash) struck = true;
          if (c < 0.01) break;
          this.ask(ear, b < 0 ? SOUND.hitSteel : HIT_OF[w.bMat[b]!]!, x, y, crash ? Math.min(1, 0.25 + c * 2.5) : Math.min(1.25, 0.7 + c * 0.6), this.pitch(w, b));
          break;
        }
        case EV.EXPLOSION:
          if (a > 0) { blasts = true; this.ask(ear, boomOf(a), x, y, 1, Math.pow(BOOM_R(a) / a, 0.35)); } else if (!struck) this.ask(ear, SOUND.spat, x, y, 1);
          break;
        case EV.SNAP: {
          if (unseen && a >= 0 && unseen[a] !== 0) break;
          const ruined = c === 4;
          this.ask(ear, SNAP_OF[d]!, x, y, ruined ? 0.5 : 1, this.pitch(w, b));
          this.snap(w, ear, a, ruined ? 0.4 : 1, x, y);
          break;
        }
        case EV.CARVE: {
          const hole = w.newCarves[ev[o + 7]!];
          if (!hole) break;
          if (hole.shape === 'fall') { fell = true; this.wants(ear, SOUND.crumble, hole.x2, ear.y, 0.45 + 0.55 * Math.min(1, Math.abs(hole.x2 - hole.x) / 150), 1, 0.1); }
          else if (hole.shape === 'slot') this.ask(ear, SOUND.stones, x, y, 1.2, 0.8);
          else if (hole.r >= 10) this.ask(ear, SOUND.dirt, x, y, Math.min(1.5, 0.55 + hole.r / 60), Math.pow(20 / hole.r, 0.2));
          break;
        }
        case EV.LANDING: {
          if (unseen && unseen[a] !== 0) break;
          const mass = w.bodyMass[w.jBody[w.rigCore[a]!]!]!;
          this.ask(ear, mass >= HEAVY ? SOUND.landHeavy : SOUND.landLight, x, y, Math.min(1.15, 0.3 + (b - 100) / 320), Math.min(1.25, Math.max(0.8, Math.pow((mass >= HEAVY ? 800 : 200) / Math.max(20, mass), 0.16))));
          break;
        }
        case EV.CORE_HIT:
          if (b < 0.012) this.ask(ear, SOUND.coreBurn, x, y, 0.8);
          else this.ask(ear, SOUND.coreHit, x, y, Math.min(1.2, 0.55 + b * 2), 1.12 - 0.2 * Math.max(0, c));
          break;
        case EV.CORE_OUT: this.ask(ear, SOUND.coreOut, x, y, 1); break;
        // Wherever it happens, everybody hears it.
        case EV.CORE_LOST: this.ask(ear, SOUND.coreLost, x, y, 1, 1, 0.4); break;
        case EV.TANK: blasts = true; this.ask(ear, SOUND.tankBlast, x, y, 0.6 + 0.5 * b, 1.16 - 0.24 * b); break;
        // (A tank says it itself, and louder.)
        case EV.PART_LOST: if (c !== PART_TANK && !(unseen && a >= 0 && unseen[a] !== 0)) this.ask(ear, SOUND.snapSteel, x, y, 0.85, 1.2); break;
        case EV.GROUND_FALL: if (!fell) this.ask(ear, SOUND.groundFall, x, y, Math.min(1.15, 0.3 + Math.sqrt(a) / 60), a > 2500 ? 0.88 : 1.05); break;
        case EV.EMP: this.ask(ear, SOUND.pulse, x, y, 1); break;
        case EV.SPLIT: this.ask(ear, SOUND.split, x, y, 1); break;
        case EV.SHIELD:
          if (c <= 0) { this.ask(ear, SOUND.domeOut, x, y, 1); break; }
          this.ask(ear, SOUND.domeHit, x, y, Math.min(1.2, 0.5 + b / 90));
          // (Nothing went off: a shell has ended there.)
          if (!this.blast(w)) this.ask(ear, SOUND.airburst, x, y, 1);
          break;
        case EV.FLAK: this.ask(ear, SOUND.flak, b, c, 1); this.ask(ear, SOUND.airburst, x, y, 1); break;
        case EV.SURGE: this.ask(ear, SOUND.surge, x, y, 1, 1, 0.12); break;
        case EV.CRATE: this.ask(ear, SOUND.crate, x, y, 1); break;
        case EV.COG: this.ask(ear, SOUND.cog, x, y, 1); break;
        case EV.LAMP_HIT: this.ask(ear, SOUND.lampHit, x, y, 1); break;
        case EV.LAMP_OUT: this.ask(ear, SOUND.lampOut, x, y, 1); break;
        case EV.MINE: this.ask(ear, SOUND.mine, x, y, 1); break;
        case EV.CAN: this.ask(ear, SOUND.can, x, y, 1); break;
      }
    }
    if (blasts) this.reactive(w, ear);
  }

  /** Whether anything went off in this tick. */
  private blast(w: World): boolean { for (let n = 0; n < w.nev; n++) if (w.events[n * EV_STRIDE] === EV.EXPLOSION) return true; return false; }

  /** Counts what breaks on a rig; many at once is not many snaps but one collapse. */
  private snap(w: World, ear: Ear, rig: number, by: number, x: number, y: number): void {
    if (rig < 0 || rig >= this.snaps.length) return;
    this.snaps[rig] = this.snaps[rig]! + by;
    if (this.snaps[rig]! < COLLAPSE) return;
    this.snaps[rig] = -COLLAPSE;
    const mass = w.bodyMass[w.jBody[w.rigCore[rig]!]!]!;
    this.ask(ear, SOUND.collapse, x, y, 1, mass > 600 ? 0.9 : 1.06);
  }

  private reactive(w: World, ear: Ear): void {
    if (this.spent.length < w.nb) { const s = new Uint8Array(w.bA.length); s.set(this.spent); this.spent = s; }
    for (let b = 0; b < w.nb; b++) {
      if (w.bMat[b] !== REACTIVE || (w.bFlags[b]! & 2) === 0 || this.spent[b] !== 0) continue;
      this.spent[b] = 1;
      this.ask(ear, SOUND.reactiveSpent, (w.jx[w.bA[b]!]! + w.jx[w.bB[b]!]!) / 2, (w.jy[w.bA[b]!]! + w.jy[w.bB[b]!]!) / 2, 1);
    }
  }

  /** Jets, and loose pieces that come down hard. */
  private moves(w: World, ear: Ear, unseen: ArrayLike<number> | null): void {
    for (let r = 0; r < w.nr; r++) {
      const core = w.rigCore[r]!;
      const now = w.rigHop[r]!;
      if (now > this.hop[r]!) this.ask(ear, SOUND.jet, w.jx[core]!, w.jy[core]!, 0.6 + 0.4 * w.rigHopPower[r]!, 1.12 - 0.22 * w.rigHopPower[r]!);
      this.hop[r] = now;
      const fuel = w.rigFuel[r]!;
      if (fuel < this.fuel[r]! && !(unseen && unseen[r] !== 0)) this.ask(ear, SOUND.jet, w.jx[core]!, w.jy[core]!, 0.45, 1.5);
      this.fuel[r] = fuel;
      this.gear(w, ear, r, unseen);
      this.thrust(w, ear, r, unseen);
      if (this.snaps[r] !== 0) this.snaps[r] = Math.abs(this.snaps[r]!) < 0.05 ? 0 : this.snaps[r]! * COLLAPSE_FADE;
    }
    if (this.moved.length < w.jx.length) { const m = new Float32Array(w.jx.length); m.set(this.moved); this.moved = m; }
    const was = this.moved;
    for (let i = 0; i < w.nroot; i++) {
      const j = w.roots[i]!;
      const v = w.bodyMoved[j]!;
      const drop = was[j]! - v;
      was[j] = v;
      if (drop < 65) continue;
      const f = w.jFlags[j]!;
      if ((f & F_DEAD) !== 0) continue;
      if ((f & F_RUBBLE) !== 0) this.ask(ear, SOUND.stones, w.jx[j]!, w.jy[j]!, Math.min(1, drop / 260));
      else if ((f & F_DEBRIS) !== 0 && !(unseen && w.jRig[j]! >= 0 && unseen[w.jRig[j]!] !== 0)) this.ask(ear, SOUND.clatter, w.jx[j]!, w.jy[j]!, Math.min(1.1, (drop / 300) * Math.sqrt(w.bodyMass[j]! / 40)));
    }
  }

  /** Thrusters catch (heard from the dark too, like a hop), go out, or cough because they are dry. The roar between is in `endless`. */
  private thrust(w: World, ear: Ear, r: number, unseen: ArrayLike<number> | null): void {
    const on = w.rigBurn[r]!;
    if (on === this.lit[r]) return;
    this.lit[r] = on;
    const x = w.jx[w.rigCore[r]!]!, y = w.jy[w.rigCore[r]!]!;
    if (on !== 0) {
      this.litAt[r] = w.tick;
      // Who flies by short burns is not to hear a thump each time.
      const fresh = Math.min(1, (w.tick - this.outAt[r]!) / 50);
      this.ask(ear, SOUND.burnOn, x, y, 0.35 + 0.65 * fresh, 1.1 - 0.03 * Math.min(6, this.jets[r]!));
      return;
    }
    this.outAt[r] = w.tick;
    if (w.rigAlive[r] === 0 || (unseen && unseen[r] !== 0)) return;
    if (w.rigDry[r] !== 0) this.ask(ear, SOUND.sputter, x, y, 1);
    else if (w.tick - this.litAt[r]! > 20) this.ask(ear, SOUND.burnOff, x, y, 1);
  }

  /** Side jets open, legs shoot out and fold away. */
  private gear(w: World, ear: Ear, r: number, unseen: ArrayLike<number> | null): void {
    const t = w.rigOut[r] === 0 ? w.rigLevelT[r]! : 0;
    const was = this.level[r]!;
    this.level[r] = t;
    const kind = w.rigGear[r]!;
    const x = w.jx[w.rigCore[r]!]!, y = w.jy[w.rigCore[r]!]!;
    if (kind === GEAR_JETS) {
      if (w.rigWork[r] === 0) return;
      if (w.tick - this.sideAt[r]! > 20 && !(unseen && unseen[r] !== 0)) this.ask(ear, SOUND.sideOn, x, y, 1);
      this.sideAt[r] = w.tick;
      return;
    }
    if (kind === GEAR_GYRO || t === was || (unseen && unseen[r] !== 0)) return;
    if (t > 0 && (was <= 0 || t < was)) this.ask(ear, SOUND.legsOut, x, y, 1);
    else if (was > 0 && was < LEGS_BACK && (t >= LEGS_BACK || t <= 0)) this.ask(ear, SOUND.legsIn, x, y, 1);
  }

  /** Beams near their limit creak; the closer, the more often. */
  private loads(w: World, ear: Ear, unseen: ArrayLike<number> | null): void {
    for (let r = 0; r < w.nr; r++) {
      if (w.tick < this.creakAt[r]! || (unseen && unseen[r] !== 0)) continue;
      const core = w.rigCore[r]!;
      if (w.bodyAwake[w.jBody[core]!] === 0 || hear(ear, w.jx[core]!, w.jy[core]!, this.h).gain < 0.15) continue;
      let most = CREAK_FROM, at = -1, many = 0;
      for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) {
        if (w.bBroken[b] !== 0) continue;
        const l = Math.abs(w.bLoad[b]!);
        if (l > most) { most = l; at = b; }
        if (l > 0.88) many++;
      }
      if (at < 0) continue;
      const strain = Math.min(1, (most - CREAK_FROM) / 0.4);
      if (this.rnd() > 0.12 + 0.6 * strain) continue;
      this.creakAt[r] = w.tick + 12 + Math.round((this.rnd() * 60) / (0.4 + 2 * strain));
      const x = (w.jx[w.bA[at]!]! + w.jx[w.bB[at]!]!) / 2;
      const y = (w.jy[w.bA[at]!]! + w.jy[w.bB[at]!]!) / 2;
      if (many >= 5) this.ask(ear, SOUND.groan, x, y, 0.7 + 0.3 * strain);
      else this.ask(ear, CREAK_OF[w.bMat[at]!]!, x, y, 0.55 + 0.6 * strain, this.pitch(w, at) * (0.9 + 0.2 * strain));
    }
  }

  private add(ear: Ear, i: number, x: number, y: number, gain: number, rate: number): void {
    const h = hear(ear, x, y, this.h);
    const g = h.gain * gain;
    if (g < 0.01) return;
    this.lGain[i] = Math.sqrt(this.lGain[i]! * this.lGain[i]! + g * g);
    if (g > this.lBest[i]!) { this.lBest[i] = g; this.lCut[i] = h.cutoff; this.lPan[i] = h.pan; this.lRate[i] = rate; }
  }

  private endless(w: World, ear: Ear, ruin: Edges | null, unseen: ArrayLike<number> | null): void {
    if (w.tick % LOOK === 1) this.rolling(w);
    this.lGain.fill(0);
    this.lBest.fill(0);
    for (let r = 0; r < w.nr; r++) {
      if (w.rigAlive[r] === 0 || (unseen && unseen[r] !== 0)) continue;
      const core = w.rigCore[r]!;
      const x = w.jx[core]!, y = w.jy[core]!;
      const pull = Math.abs(w.rigThrottle[r]!);
      const speed = Math.sqrt(w.jvx[core]! * w.jvx[core]! + w.jvy[core]! * w.jvy[core]!);
      if (pull > 0.05) this.add(ear, ENGINE, x, y, 0.45 + 0.55 * pull, 0.78 + 0.25 * pull + Math.min(0.45, speed / 330));
      if (speed > 14 && w.bodyTouch[w.jBody[core]!] !== 0) {
        const belts = w.rigOut[r] === 0 ? this.belts[r]! : 0, deep = w.rigOut[r] === 0 ? this.deep[r]! : 1;
        if (belts < 1) this.add(ear, WHEELS, x, y, Math.min(1.2, speed / 130) * Math.sqrt(1 - belts), (0.75 + Math.min(0.6, speed / 260)) * deep);
        if (belts > 0) this.add(ear, TRACKS, x, y, Math.min(1.1, speed / 75) * Math.sqrt(belts), 0.55 + Math.min(0.75, speed / 150));
      }
      if (w.rigBurn[r] !== 0) {
        // Full at first, then it steps back a little: it may go on for the whole battle. Near the last drop it stutters.
        const n = this.jets[r]!, long = (w.tick - this.litAt[r]!) / 60;
        const g = Math.min(1, 0.5 + 0.12 * n) * (0.7 + 0.3 * Math.exp(-long / 2.5)) * (w.rigFull[r]! < 0.1 && this.rnd() < 0.35 ? 0.5 : 1);
        this.add(ear, BURN, x, y, g, 1.12 - 0.035 * Math.min(8, n));
      }
      // (A few ticks longer than they push: they do so in short strokes.)
      if (w.tick - this.sideAt[r]! < 8 && w.rigOut[r] === 0) this.add(ear, HISS, x, y, w.rigLevelDir[r] !== 0 ? 1 : 0.45, 1);
      // In the air every rig has the gyro of its cradle, and there it only whispers.
      else if (w.rigTilting[r] !== 0 && w.rigOut[r] === 0) this.add(ear, TILT, x, y, w.bodyTouch[w.jBody[core]!] !== 0 ? 1 : w.rigGear[r] === GEAR_GYRO ? 0.45 : 0.25, w.rigTilting[r]! > 0 ? 1 : 0.94);
      // The gyro hums on softly while it only holds the rig.
      else if (w.rigGear[r] === GEAR_GYRO && w.rigLevelT[r]! > 0 && w.rigOut[r] === 0) this.add(ear, TILT, x, y, 0.4, 0.88);
    }
    for (let d = 0; d < w.nd; d++) if (w.dOn[d] !== 0 && !(unseen && unseen[w.dRig[d]!] !== 0)) this.add(ear, DOME, w.jx[w.dJoint[d]!]!, w.jy[w.dJoint[d]!]!, 1, 1);
    if (ruin && ruin.kind === 'storm') this.storm(w, ear, ruin);
    if (ruin && ruin.kind === 'flood' && w.terrain && ruin.floor < w.terrain.h * CELL) this.add(ear, FLOOD, ear.x, Math.max(ear.y, ruin.floor), 1, 1);
    // The open air is always there, a little more of it when the wind is strong.
    this.lGain[WIND] = 0.45 + Math.min(0.6, Math.abs(w.wind) / 130);
    this.lCut[WIND] = 2600;
    this.lPan[WIND] = 0;
    this.lRate[WIND] = 0.92 + Math.min(0.3, Math.abs(w.wind) / 400);
    for (let i = 0; i < LOOPS.length; i++) {
      if (this.lGain[i] === 0) this.out.level(LOOPS[i]!, 0, 1000, 0, 1);
      else this.out.level(LOOPS[i]!, Math.min(1.4, this.lGain[i]!), this.lCut[i]!, this.lPan[i]!, this.lRate[i]!);
    }
  }

  private storm(w: World, ear: Ear, ruin: Edges): void {
    const wide = w.terrain ? w.terrain.w * CELL : Infinity;
    const onLeft = ear.x - ruin.left < ruin.right - ear.x;
    const wall = onLeft ? ruin.left : ruin.right;
    // Inside the storm it is all around.
    const within = onLeft ? ear.x < wall : ear.x > wall;
    if (ruin.left > 0 || ruin.right < wide) this.add(ear, STORM, within ? ear.x : wall, ear.y, within ? 1.2 : 0.9, 1);
    if (w.tick < this.thunderAt) return;
    this.thunderAt = w.tick + 200 + Math.round(this.rnd() * 380);
    this.wants(ear, SOUND.thunder, wall + (onLeft ? -1 : 1) * 500 * this.rnd(), ear.y - 300, 0.7 + 0.5 * this.rnd(), 0.85 + 0.3 * this.rnd(), 0.22);
  }
}

