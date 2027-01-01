// The battle as the player at this screen sees it when several people play: the real battle, with the own rig ahead of it
// (session/aheadRun.ts) laid over. It looks like a battle to the renderer, the sound and the camera, which only read it.
//
// - It has ticks of its own: those of the own rig while that is ahead, so a hiccup of the link never makes the own rig stutter.
// - What happens to the own rig by its own doing (landing, a Core thrown out, a beam that breaks under load) is told once: when it is shown,
//   not once more when the real battle gets there. Hits, holes and everything about others comes from the real battle.
// - When the own rig has to be put right, it glides there within a few pictures.
// - An own shell leaves the gun at once. The real one follows a little later, and only that one hits anything. So the one in the picture flies
//   a little slower, just so much that both are at the same place when it gets to where it will probably hit.

import { Overlay, SHELLS, shellWay } from '../../sim/index';
import type { Combat } from '../../sim/index';
import { EV, EV_STRIDE, createWorld } from '../../sim/physics';
import type { World } from '../../sim/physics';

type Row = Float64Array | Float32Array | Int32Array | Int16Array | Int8Array | Uint8Array;
type Bag = Record<string, unknown>;

/** What is left after a tick of the distance by which the own rig is not yet where it belongs. */
const GLIDE = 0.88;
/** An own shell is never slower than this share of its speed; if the target is so near that it still gets there too soon, it is not seen until the real one is there. */
const SLOWEST = 0.4;
/** It has caught up with the real one after so many times the lead, at the latest. */
const MEETS = 3;
/** A shot that the real battle has not fired so many ticks after its time was not fired at all. */
const MISSED = 20;
/** A beam is hit by a shell that comes so near, about. */
const NEAR = 12;

/** Everything in a world that can be drawn or heard, without the physics' scratch paper, its events and its shells. */
const SCRATCH = /^(pair|cell|cand|act|gj|gs|c[DNV]|was|now|sh|events|thr|tk)/;
const ROWS: readonly string[] = ((w: World): string[] => Object.keys(w).filter(k => ArrayBuffer.isView((w as unknown as Bag)[k]) && !SCRATCH.test(k)))(createWorld({ floorY: 0 }));
const NUMBERS = ['floorY', 'killY', 'wind', 'gravity', 'nj', 'nroot', 'nb', 'ns2', 'nr', 'nd', 'nTg', 'widest', 'harm', 'coreHarm'] as const;

interface Shell {
  /** Its number and its place in the picture's list; those of the real one, or -1 while there is none. */
  id: number; slot: number; realId: number; realSlot: number;
  /** An own shot ahead of the real one: when it was fired (ticks of the battle), its way, how fast it goes along it, and for how many ticks it has. */
  ahead: { kind: number; fired: number; way: number[]; ends: boolean; rate: number; age: number; kept: boolean } | null;
  fresh: boolean;
  gone: boolean;
}

export class Shown {
  /** What is drawn. Everything but the world is read from the real battle. */
  readonly view: Combat;
  private readonly w: World;
  private readonly r: number;
  /** The own rig ahead, and with it those who are so close that it could touch them. */
  private over: Overlay[] = [];
  private mine: Combat | null = null;
  /** By joint: how far it is drawn from where it belongs. */
  private readonly ex: Float64Array;
  private readonly ey: Float64Array;
  private off = false;
  /** What has been told already: by beam and by joint of the own rig, the Core out, the beam of the Core. */
  private readonly toldBeam: Uint8Array;
  private readonly toldPart: Uint8Array;
  private toldOut = false;
  private toldSurge = false;
  private readonly shells: Shell[] = [];
  /** What the one that runs ahead once more has fired so far: kind, tick, place, speed, fuse. */
  private refires: number[][] = [];
  private realSerial: number;
  private count = 0;

  constructor(private readonly real: Combat, private readonly seat: number) {
    this.w = createWorld({ floorY: 0 });
    this.w.terrain = real.world.terrain;
    this.w.newCarves = real.world.newCarves;
    this.w.rigKeys = real.world.rigKeys;
    this.r = real.rigOf[seat] ?? -1;
    const o = real.world, n = this.r < 0 ? 0 : o.rigJ1[this.r]! - o.rigJ0[this.r]!, all = o.nr > 0 ? o.rigJ1[o.nr - 1]! : 0;
    this.ex = new Float64Array(all); this.ey = new Float64Array(all); this.toldPart = new Uint8Array(n);
    this.toldBeam = new Uint8Array(this.r < 0 ? 0 : o.rigB1[this.r]! - o.rigB0[this.r]!);
    this.realSerial = o.tick <= 1 ? 0 : o.shSerial;
    this.view = Object.create(real, { world: { value: this.w, enumerable: true } }) as Combat;
    this.copy();
    this.w.jpx.set(o.jpx); this.w.jpy.set(o.jpy);
    if (o.tick > 1) this.allShells();
  }

  /** The own rig is still gliding to where it belongs. */
  get gliding(): boolean { return this.off; }

  // --- the own rig ahead ---------------------------------------------------------------------------

  begin(mine: Combat): void {
    if (this.r < 0) return;
    const was = this.over;
    this.mine = mine;
    this.over = mine.runs.map(run => new Overlay(mine, this.real, run.seat));
    this.glide(was);
  }

  end(): void {
    if (!this.mine) return;
    const was = this.over;
    this.mine = null;
    this.over = [];
    this.glide(was);
    for (const s of this.shells) if (s.ahead && s.realId < 0) s.gone = true;
  }

  /** Beside the one that is shown another one starts from the real battle. Nothing of it is shown before it has taken the place of the first (`again`). */
  back(): void { this.refires = []; }
  refired(m: Combat): void { for (const q of this.shotsOf(m)) this.refires.push(q); }

  /** `m`: another one than before when somebody has come close, or has gone. */
  again(m: Combat): void {
    if (!this.mine) return;
    const was = this.over;
    if (m !== this.mine) { this.mine = m; this.over = m.runs.map(run => new Overlay(m, this.real, run.seat)); }
    // What it has fired again is the same shot; what it has not, was none.
    for (const s of this.shells) if (s.ahead && s.realId < 0) s.ahead.kept = false;
    for (const q of this.refires) {
      const old = this.shells.find(s => s.ahead !== null && s.realId < 0 && !s.gone && !s.ahead.kept && s.ahead.kind === q[0]);
      if (old) { old.ahead!.kept = true; old.ahead!.fired = q[1]!; } else if (q[1]! >= this.real.tick) this.shoot(m, q);
    }
    this.refires = [];
    for (const s of this.shells) if (s.ahead && s.realId < 0 && !s.ahead.kept) s.gone = true;
    const w = m.world, r = m.rigOf[this.seat]!, { mj, mb } = this.over.find(q => q.seat === this.seat)!;
    for (let b = 0; b < this.toldBeam.length; b++) if (w.bBroken[mb + b] === 0) this.toldBeam[b] = 0;
    for (let j = 0; j < this.toldPart.length; j++) if (w.jPart[mj + j]! >= 0) this.toldPart[j] = 0;
    if (w.rigOut[r] === 0) this.toldOut = false;
    if (!m.runs.find(q => q.seat === this.seat)!.surged) this.toldSurge = false;
    this.glide(was);
  }

  /** Every rig that is, or was a moment ago (`was`), drawn ahead: from where it is drawn now to where it belongs now. */
  private glide(was: readonly Overlay[]): void {
    const o = this.real.world, m = this.mine?.world;
    const from = (w: World, j0: number, at: number, n: number): void => { for (let j = 0; j < n; j++) { this.ex[j0 + j] = this.w.jx[j0 + j]! - w.jx[at + j]!; this.ey[j0 + j] = this.w.jy[j0 + j]! - w.jy[at + j]!; } };
    if (m) for (const q of this.over) from(m, q.j0, q.mj, q.nj);
    for (const q of was) if (!this.over.some(x => x.seat === q.seat)) from(o, q.j0, q.j0, q.nj);
    this.off = true;
  }

  /** What the own rig has fired in its last tick is shown. */
  fired(): void { if (this.mine) for (const q of this.shotsOf(this.mine)) this.shoot(this.mine, q); }
  private shotsOf(m: Combat): number[][] {
    const w = m.world, out: number[][] = [];
    for (let i = 0; i < w.ns; i++) if (w.shOwner[i] === m.rigOf[this.seat]) out.push([w.shKind[i]!, m.tick - 1, w.shX[i]!, w.shY[i]!, w.shVX[i]!, w.shVY[i]!, w.shFuse[i]!]);
    return out;
  }
  private shoot(m: Combat, q: readonly number[]): void {
    const [kind, fired, x, y, vx, vy, fuse] = q as [number, number, number, number, number, number, number], lead = Math.max(1, m.tick - this.real.tick);
    const { points, ends } = shellWay(m.world, kind, x, y, vx, vy, Math.min(MEETS * lead, fuse > 0 ? fuse : Infinity), (px, py) => this.meets(px, py)), far = points.length / 2 - 1;
    this.add(-1, -1, { kind, fired, way: points, ends, rate: Math.max(SLOWEST, far / (far + lead)), age: 0, kept: true });
  }

  /** Whether somebody else's rig is there. */
  private meets(x: number, y: number): boolean {
    const w = this.w;
    for (let r = 0; r < w.nr; r++) {
      if (r === this.r || w.rigAlive[r] === 0 || x < w.rigX0[r]! - NEAR || x > w.rigX1[r]! + NEAR || y < w.rigY0[r]! - NEAR || y > w.rigY1[r]! + NEAR) continue;
      for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) {
        if (w.bBroken[b] !== 0) continue;
        const a = w.bA[b]!, c = w.bB[b]!, dx = w.jx[c]! - w.jx[a]!, dy = w.jy[c]! - w.jy[a]!, l = dx * dx + dy * dy, u = l > 0 ? Math.max(0, Math.min(1, ((x - w.jx[a]!) * dx + (y - w.jy[a]!) * dy) / l)) : 0;
        if (Math.hypot(w.jx[a]! + dx * u - x, w.jy[a]! + dy * u - y) < NEAR) return true;
      }
    }
    return false;
  }

  // --- the real battle -----------------------------------------------------------------------------

  /** After every tick of the real battle: what has happened in it is told with the next tick of the picture. */
  take(): void {
    const o = this.real.world, r = this.r, ahead = this.mine !== null, core = r < 0 ? 0 : o.rigCore[r]!;
    const dx = r < 0 ? 0 : this.w.jx[core]! - o.jx[core]!, dy = r < 0 ? 0 : this.w.jy[core]! - o.jy[core]!;
    for (let n = 0; n < o.nev; n++) {
      const e = n * EV_STRIDE, kind = o.events[e]!, a = o.events[e + 3]!, b = o.events[e + 4]!, own = a === r && r >= 0;
      if (own && kind === EV.LANDING && ahead) continue;
      if (own && kind === EV.CORE_OUT && this.toldOut) continue;
      if (own && kind === EV.SURGE && this.toldSurge) continue;
      if (own && kind === EV.SNAP && this.toldBeam[b - o.rigB0[r]!] === 1) continue;
      if (own && kind === EV.PART_LOST && this.toldPart[b - o.rigJ0[r]!] === 1) continue;
      // (What hits the own rig is seen where that is drawn.)
      const on = own && (kind === EV.HIT || kind === EV.CORE_HIT || kind === EV.SNAP || kind === EV.PART_LOST);
      this.tell(o, e, a, b, on ? dx : 0, on ? dy : 0);
    }
    this.newShells();
  }

  private tell(from: World, e: number, a: number, b: number, dx: number, dy: number): void {
    const w = this.w;
    if (w.evDone) { w.evDone = false; w.nev = 0; }
    const at = w.nev * EV_STRIDE;
    if (at + EV_STRIDE > w.events.length) return;
    for (let i = 0; i < EV_STRIDE; i++) w.events[at + i] = from.events[e + i]!;
    w.events[at + 1] = w.events[at + 1]! + dx; w.events[at + 2] = w.events[at + 2]! + dy;
    w.events[at + 3] = a; w.events[at + 4] = b;
    w.nev++;
  }

  /** What the own rig has done to itself in its last tick. */
  private tellOwn(m: World): void {
    const own = this.mine!.rigOf[this.seat]!, { j0, b0, mj, mb } = this.over.find(q => q.seat === this.seat)!, dx = this.ex[j0]!, dy = this.ey[j0]!;
    for (let n = 0; n < m.nev; n++) {
      const e = n * EV_STRIDE, kind = m.events[e]!, b = m.events[e + 4]!;
      if (m.events[e + 3] !== own) continue;
      if (kind === EV.LANDING) this.tell(m, e, this.r, b, dx, dy);
      else if (kind === EV.CORE_OUT) { this.toldOut = true; this.tell(m, e, this.r, b, dx, dy); }
      else if (kind === EV.SURGE) { this.toldSurge = true; this.tell(m, e, this.r, b, dx, dy); }
      else if (kind === EV.SNAP) { this.toldBeam[b - mb] = 1; this.tell(m, e, this.r, b - mb + b0, dx, dy); }
      else if (kind === EV.PART_LOST) { this.toldPart[b - mj] = 1; this.tell(m, e, this.r, b - mj + j0, dx, dy); }
    }
  }

  /** Ticks that the picture leaves out (catching up): nothing of them is told later. */
  skip(): void { this.w.evDone = true; this.w.nev = 0; this.off = false; this.ex.fill(0); this.ey.fill(0); }

  // --- a tick of the picture ---------------------------------------------------------------------------

  tick(): void {
    const w = this.w, o = this.real.world, before = w.nj, m = this.mine;
    if (w.evDone) w.nev = 0;
    w.evDone = false;
    if (m) this.tellOwn(m.world);
    // Everything glides from where it was in the last picture to where it is now.
    const px = w.jpx, py = w.jpy;
    w.jpx = w.jx; w.jpy = w.jy; w.jx = px; w.jy = py;
    this.copy();
    if (this.off) {
      let most = 0;
      for (let j = 0; j < this.ex.length; j++) {
        this.ex[j] = this.ex[j]! * GLIDE; this.ey[j] = this.ey[j]! * GLIDE;
        most = Math.max(most, Math.abs(this.ex[j]!), Math.abs(this.ey[j]!));
        w.jx[j] = w.jx[j]! + this.ex[j]!; w.jy[j] = w.jy[j]! + this.ey[j]!;
      }
      for (let r = 0; r < w.nr; r++) { const dx = this.ex[w.rigCore[r]!]!, dy = this.ey[w.rigCore[r]!]!; w.rigX0[r] = w.rigX0[r]! + dx; w.rigX1[r] = w.rigX1[r]! + dx; w.rigY0[r] = w.rigY0[r]! + dy; w.rigY1[r] = w.rigY1[r]! + dy; }
      this.off = most > 0.05;
    }
    // (New stones, and old ones that lie somewhere else now, do not fly through the picture.)
    for (let j = 0; j < w.nj; j++) if (j >= before || (o.jRig[j]! < 0 && Math.abs(w.jx[j]! - w.jpx[j]!) + Math.abs(w.jy[j]! - w.jpy[j]!) > 60)) { w.jpx[j] = o.jpx[j]!; w.jpy[j] = o.jpy[j]!; }
    this.fly();
    w.tick = ++this.count;
    w.evDone = true;
  }

  private copy(): void {
    const w = this.w as unknown as Bag, o = this.real.world as unknown as Bag;
    for (const k of NUMBERS) w[k] = o[k];
    for (const k of ROWS) {
      const from = o[k] as Row;
      if ((w[k] as Row).length !== from.length) { const old = w[k] as Row, big = new (from.constructor as new (n: number) => Row)(from.length); big.set(old.length > from.length ? old.subarray(0, from.length) : old); w[k] = big; }
      if (k !== 'jpx' && k !== 'jpy') (w[k] as Row).set(from);
    }
    for (const q of this.over) q.lay(this.w);
  }

  // --- shells --------------------------------------------------------------------------------------------

  private add(realId: number, realSlot: number, ahead: Shell['ahead']): void {
    let slot = 0;
    while (this.shells.some(s => s.slot === slot)) slot++;
    if (slot >= this.w.shId.length) return;
    this.shells.push({ id: this.w.shSerial++, slot, realId, realSlot, ahead, fresh: true, gone: false });
  }

  private newShells(): void {
    const o = this.real.world, fresh = o.shSerial - this.realSerial;
    if (fresh <= 0) return;
    const found: { id: number; slot: number }[] = [];
    for (let i = 0; i < Math.min(o.shId.length, o.ns + fresh); i++) if (o.shId[i]! >= this.realSerial && (o.shId[i] !== 0 || o.shLive[i] !== 0 || o.shLife[i] !== 0)) found.push({ id: o.shId[i]!, slot: i });
    found.sort((a, b) => a.id - b.id);
    for (const { id, slot } of found) {
      const kind = o.shKind[slot]!, own = o.shOwner[slot] === this.r && SHELLS[kind]!.speed > 0;
      const mine = own ? this.shells.find(s => s.ahead !== null && s.realId < 0 && !s.gone && s.ahead.kind === kind) : undefined;
      if (mine) { mine.realId = id; mine.realSlot = slot; mine.ahead!.fired = this.real.tick - 1; } else this.add(id, slot, null);
    }
    this.realSerial = o.shSerial;
  }
  private allShells(): void { const o = this.real.world; for (let i = 0; i < o.ns; i++) if (o.shLive[i] !== 0) this.add(o.shId[i]!, i, null); }

  private fly(): void {
    const w = this.w, o = this.real.world;
    for (let k = this.shells.length - 1; k >= 0; k--) {
      const s = this.shells[k]!, i = s.slot, there = s.realId >= 0 && o.shId[s.realSlot] === s.realId, a = s.ahead;
      // (Its last picture was the one before: now its place is free.)
      if (!s.fresh && (s.gone || (s.realId >= 0 && w.shLive[i] === 0 && !(a && there)))) { w.shLive[i] = 0; this.shells.splice(k, 1); continue; }
      const px = w.shX[i]!, py = w.shY[i]!;
      w.shId[i] = s.id;
      let live = there && o.shLive[s.realSlot] !== 0;
      if (a) {
        if (s.realId < 0 && this.real.tick > a.fired + MISSED) s.gone = true;
        const far = a.way.length / 2 - 1, age = Math.min(far, ++a.age * a.rate);
        if (s.realId >= 0 && (!live || this.real.tick - a.fired >= age)) s.ahead = null;
        else {
          const n = Math.min(far - 1, Math.floor(age)) * 2, u = age - n / 2, { way } = a;
          const x0 = way[Math.max(0, n)]!, y0 = way[Math.max(0, n) + 1]!, x1 = way[n + 2] ?? x0, y1 = way[n + 3] ?? y0;
          w.shX[i] = x0 + (x1 - x0) * u; w.shY[i] = y0 + (y1 - y0) * u;
          w.shPX[i] = s.fresh ? way[0]! : px; w.shPY[i] = s.fresh ? way[1]! : py;
          w.shVX[i] = (x1 - x0) * 60; w.shVY[i] = (y1 - y0) * 60;
          w.shKind[i] = a.kind; w.shOwner[i] = this.r; w.shLife[i] = 1;
          // (Where it will probably hit, it waits for the real one without being seen.)
          w.shLive[i] = s.gone || (age >= far && a.ends) ? 0 : 1;
          s.fresh = false;
          continue;
        }
      }
      if (s.gone) live = false;
      if (there) {
        const q = s.realSlot;
        w.shKind[i] = o.shKind[q]!; w.shOwner[i] = o.shOwner[q]!; w.shLife[i] = o.shLife[q]!; w.shVX[i] = o.shVX[q]!; w.shVY[i] = o.shVY[q]!;
        w.shX[i] = o.shX[q]!; w.shY[i] = o.shY[q]!;
        w.shPX[i] = s.fresh || !live ? o.shPX[q]! : px; w.shPY[i] = s.fresh || !live ? o.shPY[q]! : py;
      }
      w.shLive[i] = live ? 1 : 0;
      s.fresh = false;
    }
    w.ns = this.shells.reduce((n, s) => Math.max(n, s.slot + 1), 0);
  }
}
