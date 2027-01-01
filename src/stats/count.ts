// Counts what every rig does in a battle: shots, hits, Cores. It reads the world after every tick, as the picture does, and never changes anything.
// All browsers compute the same battle, so all of them count the same, for every seat.
//
// A shot is one pull of a trigger: the seven pellets of a scattergun are one, and the bomblets of a cluster shell belong to the shell they came
// from. It is a hit once it has done harm to something of a rig of another side: wear on a beam or a part, harm to the Core, or something switched
// off by a pulse. Own rigs, team-mates, domes and bare ground are none. (A wreck is one: the rules pay for that, too.)

import { EMP_TICKS, SHELLS } from '../sim/constants';
import type { Combat } from '../sim/combat';
import { EV, EV_STRIDE } from '../sim/physics';
import type { World } from '../sim/physics';
import { allied } from '../sim/teams';
import { GRID, TICK_RATE } from '../sim/types';

/** What a rig did in one battle, or in several. Whole numbers; `harm` in hundredths of a Core, distances in metres. */
export interface SeatCount { shots: number; hits: number; harm: number; cores: number; beams: number; lost: number; out: number; metres: number; secs: number; air: number; bestShot: number }
export const noCount = (): SeatCount => ({ shots: 0, hits: 0, harm: 0, cores: 0, beams: 0, lost: 0, out: 0, metres: 0, secs: 0, air: 0, bestShot: 0 });
export function addCount(a: SeatCount, b: SeatCount): SeatCount {
  const out = noCount();
  for (const k of Object.keys(out) as (keyof SeatCount)[]) out[k] = k === 'bestShot' ? Math.max(a[k], b[k]) : a[k] + b[k];
  return out;
}

const DT = 1 / TICK_RATE, FAN = 7;
const PELLET = SHELLS.findIndex(s => s.id === 'pellet');
const CHILD = Int16Array.from(SHELLS, s => (s.split > 0 ? SHELLS.findIndex(c => c.id === s.child) : -1));
/** Shells that the physics can have in the air; as many again can be fired in one tick. */
const FLYING = 512;
/** Where a Core is, is looked at so often (ticks); less than that many units between two looks is trembling. */
const STRIDE = 15, STIR = 2;
/** A rig is in the air once it has not touched the ground for so long: as the rules see it for a hop. */
const ALOFT = 10;
/** A blast without any reach has still gone off on the edge of the part it hit, which is no further than this from its middle. */
const TOUCH = 26;
/** So far from its path, in units, something is still hit by a shell itself. */
const PATH = 6;

export class BattleTally {
  ticks = 0;
  private readonly nr: number;
  private readonly nj: number;
  private readonly nb: number;
  /** foe[a * nr + b]: harm to rig b counts for rig a. */
  private readonly foe: Uint8Array;
  private readonly run: Int16Array;
  // By rig.
  private readonly shots: Int32Array;
  private readonly hits: Int32Array;
  private readonly harm: Float64Array;
  private readonly cores: Int32Array;
  private readonly beams: Int32Array;
  private readonly lost: Uint8Array;
  private readonly out: Uint8Array;
  private readonly way: Float64Array;
  private readonly lived: Int32Array;
  private readonly air: Int32Array;
  private readonly far: Float64Array;
  // As it was after the tick before.
  private readonly alive: Uint8Array;
  private readonly bare: Uint8Array;
  private readonly hp: Float64Array;
  private readonly atX: Float64Array;
  private readonly atY: Float64Array;
  private readonly partWear: World['jPartWear'];
  private readonly beamWear: World['bWear'];
  // Shells in the air: place in the physics, number, shot, and where and how fast they were after the tick before.
  private n = 0;
  private serial: number;
  private readonly slot = new Int16Array(FLYING);
  private readonly id = new Int32Array(FLYING);
  private readonly shotOf = new Int32Array(FLYING);
  private readonly kind = new Int16Array(FLYING);
  private readonly x = new Float64Array(FLYING);
  private readonly y = new Float64Array(FLYING);
  private readonly vx = new Float64Array(FLYING);
  private readonly vy = new Float64Array(FLYING);
  // Shots: whose, where from, whether it has hit.
  private ns = 0;
  private by = new Int16Array(256);
  private x0 = new Float64Array(256);
  private y0 = new Float64Array(256);
  private landed = new Uint8Array(256);

  /** Before the first tick, or right after it. (Later: what has happened by then is not in it.) */
  constructor(private readonly c: Combat) {
    const w = c.world, nr = this.nr = w.nr;
    this.nj = w.nj; this.nb = w.nb;
    this.foe = new Uint8Array(nr * nr);
    // (In a mission foes and friends are two teams.)
    for (let a = 0; a < nr; a++) for (let b = 0; b < nr; b++) this.foe[a * nr + b] = allied(c.before, w.rigSeat[a]!, w.rigSeat[b]!) ? 0 : 1;
    this.run = Int16Array.from({ length: nr }, (_, r) => c.runs.findIndex(q => c.rigOf[q.seat] === r));
    this.shots = new Int32Array(nr); this.hits = new Int32Array(nr); this.harm = new Float64Array(nr); this.cores = new Int32Array(nr); this.beams = new Int32Array(nr);
    this.lost = new Uint8Array(nr); this.out = new Uint8Array(nr); this.way = new Float64Array(nr); this.lived = new Int32Array(nr); this.air = new Int32Array(nr); this.far = new Float64Array(nr);
    this.alive = w.rigAlive.slice(0, nr); this.bare = new Uint8Array(nr); this.hp = w.rigHp.slice(0, nr);
    this.atX = Float64Array.from({ length: nr }, (_, r) => w.jx[w.rigCore[r]!]!); this.atY = Float64Array.from({ length: nr }, (_, r) => w.jy[w.rigCore[r]!]!);
    this.partWear = w.jPartWear.slice(0, this.nj); this.beamWear = w.bWear.slice(0, this.nb);
    // (It may be made just after the first tick, which still counts.)
    if (c.tick > 1) this.bare.set(w.rigOut.subarray(0, nr));
    this.serial = c.tick > 1 ? w.shSerial : 0;
  }

  /** After every tick. */
  take(): void {
    const { c, nr } = this, w = c.world;
    this.ticks++;
    if (w.shSerial !== this.serial) this.launched();
    if (w.nev > 0) this.events();
    for (let r = 0; r < nr; r++) {
      if (this.alive[r] === 0) continue;
      this.lived[r] = this.lived[r]! + 1;
      if (w.rigOut[r] !== 0 && this.bare[r] === 0) { this.bare[r] = 1; this.out[r] = 1; }
      if (w.rigAlive[r] === 0) {
        this.alive[r] = 0; this.lost[r] = 1;
        // (Whom the rules name: for a shot, a crash, or a tank that somebody set off. Ruin and falls are nobody's.)
        const by = w.rigLostBy[r]!;
        if (by >= 0 && by < nr && this.foe[by * nr + r] !== 0) this.cores[by] = this.cores[by]! + 1;
        continue;
      }
      this.hp[r] = w.rigHp[r]!;
      const q = this.run[r]!;
      if (q >= 0 && c.tick - c.runs[q]!.footing > ALOFT) this.air[r] = this.air[r]! + 1;
      if (c.tick % STRIDE === 0) {
        const j = w.rigCore[r]!, dx = w.jx[j]! - this.atX[r]!, dy = w.jy[j]! - this.atY[r]!, d = Math.sqrt(dx * dx + dy * dy);
        if (d >= STIR) { this.way[r] = this.way[r]! + d; this.atX[r] = w.jx[j]!; this.atY[r] = w.jy[j]!; }
      }
    }
    this.follow();
    for (let j = 0; j < this.nj; j++) this.partWear[j] = w.jPartWear[j]!;
    for (let b = 0; b < this.nb; b++) this.beamWear[b] = w.bWear[b]!;
  }

  /** Every new shell belongs to a new shot, to the fan of one, or to the shell that has just split. */
  private launched(): void {
    const w = this.c.world;
    let fan = 0, last = -1;
    for (let id = this.serial; id < w.shSerial; id++) {
      // (Places never used have number 0 too; the first shell of all lies in the first place.)
      let i = 0;
      while (i < w.shId.length && w.shId[i] !== id) i++;
      if (i === w.shId.length || this.n === FLYING) { fan = 0; continue; }
      const owner = w.shOwner[i]!, kind = w.shKind[i]!, x = w.shPX[i]!, y = w.shPY[i]!;
      if (owner < 0 || owner >= this.nr) { fan = 0; continue; }
      let shot = kind === PELLET && fan > 0 && fan < FAN && this.by[last] === owner ? last : -1;
      if (shot < 0) for (let k = 0; k < this.n; k++) if (CHILD[this.kind[k]!] === kind && this.x[k] === x && this.y[k] === y && this.by[this.shotOf[k]!] === owner) shot = this.shotOf[k]!;
      fan = kind !== PELLET ? 0 : shot === last && shot >= 0 ? fan + 1 : 1;
      if (shot < 0) { shot = this.shot(owner, x, y); this.shots[owner] = this.shots[owner]! + 1; }
      last = shot;
      const k = this.n++;
      this.slot[k] = i; this.id[k] = id; this.shotOf[k] = shot; this.kind[k] = kind; this.x[k] = x; this.y[k] = y; this.vx[k] = w.shVX[i]!; this.vy[k] = w.shVY[i]!;
    }
    this.serial = w.shSerial;
  }
  private shot(owner: number, x: number, y: number): number {
    if (this.ns === this.by.length) {
      const twice = <T extends Int16Array | Float64Array | Uint8Array>(a: T, b: T): T => { b.set(a); return b; }, n = this.ns * 2;
      this.by = twice(this.by, new Int16Array(n)); this.x0 = twice(this.x0, new Float64Array(n)); this.y0 = twice(this.y0, new Float64Array(n)); this.landed = twice(this.landed, new Uint8Array(n));
    }
    this.by[this.ns] = owner; this.x0[this.ns] = x; this.y0[this.ns] = y;
    return this.ns++;
  }

  /** Where the shells are now; those that have ended are let go. */
  private follow(): void {
    const w = this.c.world;
    for (let k = this.n - 1; k >= 0; k--) {
      const i = this.slot[k]!;
      if (w.shId[i] === this.id[k] && w.shLive[i] !== 0) { this.x[k] = w.shX[i]!; this.y[k] = w.shY[i]!; this.vx[k] = w.shVX[i]!; this.vy[k] = w.shVY[i]!; continue; }
      const z = --this.n;
      this.slot[k] = this.slot[z]!; this.id[k] = this.id[z]!; this.shotOf[k] = this.shotOf[z]!; this.kind[k] = this.kind[z]!;
      this.x[k] = this.x[z]!; this.y[k] = this.y[z]!; this.vx[k] = this.vx[z]!; this.vy[k] = this.vy[z]!;
    }
  }

  /** The shot of `owner` whose shell has passed nearest to a point in this tick; `kind` -1: any. Further away than `most` none has. */
  private nearest(owner: number, kind: number, x: number, y: number, most: number): number {
    let best = -1, d = most * most;
    for (let k = 0; k < this.n; k++) {
      if (this.by[this.shotOf[k]!] !== owner || (kind >= 0 && this.kind[k] !== kind)) continue;
      const ax = this.x[k]!, ay = this.y[k]!, ex = this.vx[k]! * DT, ey = this.vy[k]! * DT, l = ex * ex + ey * ey;
      const f = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l)) : 0, qx = ax + ex * f - x, qy = ay + ey * f - y, e = qx * qx + qy * qy;
      if (e < d) { d = e; best = this.shotOf[k]!; }
    }
    return best;
  }

  private hit(shot: number, x: number, y: number): void {
    if (shot < 0 || this.landed[shot] !== 0) return;
    this.landed[shot] = 1;
    const r = this.by[shot]!, dx = x - this.x0[shot]!, dy = y - this.y0[shot]!;
    this.hits[r] = this.hits[r]! + 1;
    this.far[r] = Math.max(this.far[r]!, Math.sqrt(dx * dx + dy * dy));
  }

  /**
   * The events stand in the order in which things happened. So a beam that breaks by a blast does so by the last one before it, and one that
   * is shot through by the hit just before.
   */
  private events(): void {
    const { c, nr } = this, w = c.world, ev = w.events;
    let blast = -1, shot = -1, bx = 0, by = 0, reach = 0, hitBeam = -1, hitBy = -1;
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE, kind = ev[o]!, x = ev[o + 1]!, y = ev[o + 2]!, a = ev[o + 3]!;
      if (kind === EV.EXPLOSION) {
        blast = ev[o + 5]!; bx = x; by = y; reach = a;
        // (A drill goes off at the end of its bore, a good way on.)
        shot = blast < 0 ? -1 : this.nearest(blast, ev[o + 4]!, x, y, 200);
        if (shot >= 0 && this.landed[shot] === 0 && this.worn(blast, x, y, reach)) this.hit(shot, x, y);
      } else if (kind === EV.TANK) { blast = ev[o + 6]!; shot = -1; reach = 0; }
      else if (kind === EV.EMP) {
        const owner = ev[o + 4]!;
        if (owner >= 0 && this.pulsed(owner, x, y, a)) this.hit(this.nearest(owner, -1, x, y, PATH), x, y);
      } else if (kind === EV.HIT) {
        const who = ev[o + 6]!;
        hitBeam = ev[o + 4]!; hitBy = who;
        if (who >= 0 && ev[o + 7] === 0 && this.foe[who * nr + a] !== 0) this.hit(this.nearest(who, -1, x, y, PATH), x, y);
      } else if (kind === EV.CORE_HIT) {
        const who = ev[o + 6]!, had = this.hp[a]!;
        this.hp[a] = ev[o + 5]!;
        if (who < 0 || this.foe[who * nr + a] === 0 || this.alive[a] === 0) continue;
        // (The last blow mostly does more than was left.)
        this.harm[who] = this.harm[who]! + Math.min(ev[o + 4]!, Math.max(0, had));
        const dx = x - bx, dy = y - by;
        this.hit(who === blast && shot >= 0 && dx * dx + dy * dy <= reach * reach ? shot : this.nearest(who, -1, x, y, PATH), x, y);
      } else if (kind === EV.SNAP) {
        const cause = ev[o + 5]!, who = cause === 2 ? blast : (cause === 1 || cause === 3) && hitBeam === ev[o + 4] ? hitBy : -1;
        if (who >= 0 && a >= 0 && this.foe[who * nr + a] !== 0) this.beams[who] = this.beams[who]! + 1;
      }
    }
  }

  /** Whether something of a rig of another side has worn in this tick within the reach of this blast. */
  private worn(owner: number, x: number, y: number, reach: number): boolean {
    const w = this.c.world, far = Math.max(reach, TOUCH), far2 = far * far;
    for (let r = 0; r < this.nr; r++) {
      if (this.foe[owner * this.nr + r] === 0) continue;
      for (let j = w.rigJ0[r]!; j < w.rigJ1[r]! && j < this.nj; j++) {
        if (w.jPartWear[j]! <= this.partWear[j]!) continue;
        const dx = w.jx[j]! - x, dy = w.jy[j]! - y;
        if (dx * dx + dy * dy <= far2) return true;
      }
      if (reach > 0) for (let b = w.rigB0[r]!; b < w.rigB1[r]! && b < this.nb; b++) {
        if (w.bWear[b]! <= this.beamWear[b]!) continue;
        const p = w.bA[b]!, q = w.bB[b]!, ax = w.jx[p]!, ay = w.jy[p]!, ex = w.jx[q]! - ax, ey = w.jy[q]! - ay, l = ex * ex + ey * ey;
        const f = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l)) : 0, dx = ax + ex * f - x, dy = ay + ey * f - y;
        if (dx * dx + dy * dy <= far2) return true;
      }
    }
    return false;
  }
  /** Whether a pulse has switched off a part of a rig of another side. */
  private pulsed(owner: number, x: number, y: number, reach: number): boolean {
    const { c } = this, w = c.world;
    for (let r = 0; r < this.nr; r++) {
      if (this.foe[owner * this.nr + r] === 0) continue;
      for (let j = w.rigJ0[r]!; j < w.rigJ1[r]! && j < c.offUntil.length; j++) {
        const dx = w.jx[j]! - x, dy = w.jy[j]! - y;
        if (w.jPart[j]! >= 0 && c.offUntil[j] === c.tick + EMP_TICKS && dx * dx + dy * dy <= reach * reach) return true;
      }
    }
    return false;
  }

  /** What the rig of a seat has done so far; null if it has none in this battle. */
  of(seat: number): SeatCount | null {
    const r = this.c.rigOf[seat] ?? -1;
    if (r < 0) return null;
    return {
      shots: this.shots[r]!, hits: this.hits[r]!, harm: Math.round(this.harm[r]! * 100), cores: this.cores[r]!, beams: this.beams[r]!, lost: this.lost[r]!, out: this.out[r]!,
      metres: Math.round(this.way[r]! / GRID), secs: Math.round(this.lived[r]! / TICK_RATE), air: Math.round(this.air[r]! / TICK_RATE), bestShot: Math.round(this.far[r]! / GRID),
    };
  }
  /** The mission this battle is a try at, or undefined. */
  get mission(): string | undefined { return this.c.before.mission; }
  get seed(): number { return this.c.before.seed; }
  get round(): number { return this.c.before.round; }
}
