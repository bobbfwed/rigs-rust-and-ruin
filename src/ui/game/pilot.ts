// The player's hands during a battle. In planned rounds only the Core is live: thrown out with two presses, then
// steered. In live rounds the whole rig is: driving, hopping, leaning, aiming, firing. Keys, mouse and buttons all
// end here as the same wishes; this turns them into live acts, and sends each only when something changes.

import { GRAVITY, HOP_FULL_MASS, HOP_SPEED, PARTS, TICK_RATE, WHEEL_R, coreState, fuelNow, fuelTank, guardLeft, inArc, jumpReady, loaded, partIndex } from '../../sim/index';
import type { Combat, JointKey, LiveAct, PartId } from '../../sim/index';
import { F_DEAD, F_DEBRIS, jointOf, rigTilt } from '../../sim/physics';
import { bodyOf, fly, levelSpin } from './hopAim';
import { isGuard, isWeapon } from './timelineMath';

/** A second press within this time does it. */
export const ARM_MS = 2500;
/** A hop goes from the least to full power while its button is held this long. */
const CHARGE_MS = 900;
export const HOP_LEAST = 45;
/** After a shot has been asked for, how long to wait for it before asking again. */
const PATIENCE_MS = 450;
export const LEAN = 35;
/** Turned further than this for this many ticks, and not flying (this slow up or down): it lies there and does not drive. */
const LIES = 60;
const LIES_TICKS = 30;
const LIES_STILL = 60;
/** The wheels hold on to the ground while the jets push to the side: that turns every rig about this fast, degrees per second. */
const SHOVE = 65;

export type Mode = 'none' | 'eject' | 'core' | 'rig';
export type Hold = 'left' | 'right' | 'jump' | 'fire' | 'leanl' | 'leanr' | 'brace';

export class Pilot {
  mode: Mode = 'none';
  /** What is being held down now, by a finger, the mouse or a key. */
  readonly held = new Set<Hold>();
  upright = false;
  guards = false;
  /** The rig has fallen over and lies there. */
  lying = false;
  private lyingFrom = -1;
  private c: Combat | null = null;
  private seat = -1;
  /** The guns that fire, and where they point: as an order says it, angle and power. */
  guns: JointKey[] = [];
  aim = { angle: 45, power: 60 };
  private armedAt: Partial<Record<'eject' | 'surge', number>> = {};
  private chargeFrom: number | null = null;
  private readonly asked = new Map<JointKey, number>();
  /** What the rules were told last; null: not known, so it is said again. */
  private sent: { steer: number | null; drive: number | null; brace: boolean | null; lean: number | null | undefined } = { steer: 0, drive: 0, brace: false, lean: null };
  private battle = '';

  constructor(private readonly send: (act: LiveAct) => void, private readonly now: () => number) {}

  /**
   * A battle begins: nothing is held, and nothing has been said yet. The same battle begun once more (the page had
   * lost its connection) goes on as it was; what is held is said again, because the last words may have been lost.
   */
  begin(c: Combat, seat: number): void {
    const battle = `${c.before.seed}:${c.before.round}:${seat}`;
    this.c = c; this.seat = seat;
    if (battle === this.battle) { this.sent = { steer: null, drive: null, brace: null, lean: undefined }; this.asked.clear(); this.chargeFrom = null; return; }
    this.battle = battle;
    this.held.clear();
    this.sent = { steer: 0, drive: 0, brace: false, lean: null };
    this.armedAt = {};
    this.chargeFrom = null;
    this.asked.clear();
    this.guards = false;
    this.lying = false;
    this.lyingFrom = -1;
    const rig = c.rigs[seat], old = this.guns;
    const all = rig?.parts.filter(p => isWeapon(p.kind)) ?? [];
    this.guns = old.filter(g => all.some(p => p.at === g));
    if (!this.guns.length && all[0]) { this.guns = all.filter(p => p.kind === all[0]!.kind).map(p => p.at); if (!old.length) this.aim = { angle: all[0].facing, power: 60 }; }
    this.mode = 'none';
  }

  /** Every frame. True the moment the own Core has come loose. */
  look(c: Combat, seat: number): boolean {
    const s = seat >= 0 ? coreState(c, seat) : 'gone', was = this.mode;
    this.c = c; this.seat = seat;
    this.mode = s === 'gone' ? 'none' : s === 'loose' ? 'core' : c.before.live ? 'rig' : 'eject';
    if (was !== this.mode && was !== 'none') { this.chargeFrom = null; this.sent.steer = 0; }
    if (this.mode === 'rig') this.keepGuns(c, seat);
    if (this.mode === 'none') this.held.clear();
    const r = this.mode === 'rig' ? c.rigOf[seat]! : -1, w = c.world;
    const root = r >= 0 ? w.jBody[w.rigCore[r]!]! : 0;
    const over = r >= 0 && Math.abs(rigTilt(w, r)) > LIES && Math.abs(w.bodyVy[root]!) < LIES_STILL;
    if (!over) this.lyingFrom = -1; else if (this.lyingFrom < 0) this.lyingFrom = c.tick;
    // (Once it is seen to lie, a little rocking does not take the word back; standing does.)
    this.lying = r >= 0 && (this.lying ? Math.abs(rigTilt(w, r)) > LIES / 2 : over && c.tick - this.lyingFrom >= LIES_TICKS);
    // Without fuel the rules let go of it.
    if (r >= 0 && this.upright && fuelNow(c, seat) <= 0) { this.upright = false; if (this.leaning === null) this.sent.lean = null; }
    this.tell();
    if (this.mode === 'rig' && this.held.has('fire')) this.fire(c, seat);
    return this.mode === 'core' && was !== 'core' && was !== 'none';
  }

  hold(what: Hold, on: boolean): void {
    if (on === this.held.has(what)) return;
    if (on) this.held.add(what); else this.held.delete(what);
    if (what === 'jump') {
      if (on && this.mode === 'core') this.send({ t: 'jump', angle: 90 - this.side * 30, power: 100 });
      else if (on && this.mode === 'rig') this.chargeFrom = this.now();
      else if (!on && this.chargeFrom !== null) { const h = this.charge; this.chargeFrom = null; if (h && this.mode === 'rig') { const spin = this.level(h.angle, h.power); this.send({ t: 'hop', angle: h.angle, power: h.power, ...(spin ? { spin } : {}) }); } }
    }
    this.tell();
  }

  /** Lets go of everything: the page lost the keyboard, or is hidden. */
  release(): void { this.held.clear(); this.chargeFrom = null; this.tell(); }

  /** The battle stands still for a moment: what is held stays held, but nothing is charged. */
  pause(): void { this.mode = 'none'; this.chargeFrom = null; }

  /** Guns that were shot off are no longer chosen; if none is left of the choice, the next one is. */
  private keepGuns(c: Combat, seat: number): void {
    if (this.guns.every(g => hasGun(c, seat, g))) return;
    const lost = this.guns[0], kind = lost === undefined ? null : kindOf(c, seat, lost);
    this.guns = this.guns.filter(g => hasGun(c, seat, g));
    if (this.guns.length) return;
    const left = gunsLeft(c, seat), next = left.find(p => p.kind === kind) ?? left[0];
    if (next) this.guns = [next.at];
  }

  /** The spin that sets the rig down level, or as it is told to lean. Only reads the battle, never changes it. */
  private level(angle: number, power: number): number {
    const c = this.c, w = c?.world, r = c?.rigOf[this.seat] ?? -1, rig = c?.rigs[this.seat];
    if (!c || !w || r < 0 || !rig) return 0;
    const j = w.rigCore[r]!, root = w.jBody[j]!, mass = w.bodyMass[root]!, b = bodyOf(rig, mass, WHEEL_R), tilt = rigTilt(w, r);
    const at = { x: w.jx[j]!, y: w.jy[j]!, vx: w.bodyVx[root]!, vy: w.bodyVy[root]!, tilt };
    // (Where the simple flight finds no way: as over level ground.)
    const up = (Math.sin((angle * Math.PI) / 180) * HOP_SPEED * power * Math.min(1, HOP_FULL_MASS / mass)) / 100;
    const ticks = (w.terrain ? fly(w.terrain, b, at, angle, power)?.ticks : undefined) ?? Math.max(20, ((2 * up) / GRAVITY) * TICK_RATE);
    const stands = Math.abs(tilt) < LIES && Math.abs(at.vy) < LIES_STILL, shove = stands ? -SHOVE * Math.cos((angle * Math.PI) / 180) : 0;
    return levelSpin(b, { power, ticks }, tilt, (-w.bodySpin[root]! * 180) / Math.PI + shove, -(this.leaning ?? 0));
  }

  /** Of left and right the one pressed last counts; when it is let go, the other one again. */
  get side(): -1 | 0 | 1 {
    let side: -1 | 0 | 1 = 0;
    for (const h of this.held) if (h === 'left') side = -1; else if (h === 'right') side = 1;
    return side;
  }
  /** Degrees to lean, 0 to stay upright, null for neither. */
  private get leaning(): number | null { return this.held.has('leanl') ? -LEAN : this.held.has('leanr') ? LEAN : this.upright ? 0 : null; }

  /** The hop that would come if its button were let go now. */
  get charge(): { angle: number; power: number } | null {
    if (this.chargeFrom === null) return null;
    return { angle: 90 - this.side * 35, power: Math.round(HOP_LEAST + (100 - HOP_LEAST) * Math.min(1, (this.now() - this.chargeFrom) / CHARGE_MS)) };
  }

  /** What holds until the next act of its kind: sent when it has changed. */
  private tell(): void {
    if (this.mode === 'core') {
      const x = this.side * 100;
      if (x !== this.sent.steer) { this.sent.steer = x; this.send({ t: 'steer', x }); }
    } else if (this.mode === 'rig') {
      if (this.side !== this.sent.drive) { this.sent.drive = this.side; this.send({ t: 'drive', dir: this.side }); }
      const brace = this.held.has('brace'), lean = this.leaning;
      if (brace !== this.sent.brace) { this.sent.brace = brace; this.send({ t: 'brace', on: brace }); }
      if (lean !== this.sent.lean) { this.sent.lean = lean; this.send({ t: 'lean', to: lean }); }
    }
  }

  setUpright(on: boolean): void { this.upright = on; this.tell(); }

  setGuards(c: Combat, seat: number, on: boolean): void {
    if (this.mode !== 'rig') return;
    this.guards = on;
    for (const p of c.rigs[seat]?.parts ?? []) if (isGuard(p.kind)) this.send({ t: 'guard', part: p.at, on });
  }

  /** Two presses for what cannot be taken back. True when it is done. */
  twice(what: 'eject' | 'surge', angle: number): boolean {
    if (this.mode !== 'rig' && !(what === 'eject' && this.mode === 'eject')) return false;
    if (!this.armed(what)) { this.armedAt[what] = this.now(); return false; }
    delete this.armedAt[what];
    this.send({ t: what, angle });
    return true;
  }
  armed(what: 'eject' | 'surge'): boolean { const t = this.armedAt[what]; return t !== undefined && this.now() - t < ARM_MS; }

  /** One gun, all of its kind (`kin`), or all there are. */
  pick(c: Combat, seat: number, gun: JointKey | null, kin = false): void {
    const all = gunsLeft(c, seat), one = all.find(p => p.at === gun);
    if (gun !== null && !one) return;
    this.guns = one ? (kin ? all.filter(p => p.kind === one.kind).map(p => p.at) : [one.at]) : all.map(p => p.at);
  }

  private fire(c: Combat, seat: number): void {
    const t = this.now();
    for (const g of this.guns) {
      if (loaded(c, seat, g) < 1) { this.asked.delete(g); continue; }
      if (t - (this.asked.get(g) ?? -1e9) < PATIENCE_MS) continue;
      this.asked.set(g, t);
      const kind = kindOf(c, seat, g), fuse = kind === 'cluster' ? 70 : 0;
      this.send({ t: 'fire', part: g, angle: Math.round(this.aim.angle), power: Math.round(this.aim.power), ...(fuse ? { fuse } : {}) });
    }
  }
}

export const kindOf = (c: Combat, seat: number, part: JointKey): PartId | null => c.rigs[seat]?.parts.find(p => p.at === part)?.kind ?? null;

/** Whether a gun is still on the rig. */
export function hasGun(c: Combat, seat: number, part: JointKey): boolean {
  const w = c.world, r = c.rigOf[seat] ?? -1, j = r < 0 ? -1 : jointOf(w, r, part);
  return j >= 0 && w.jPart[j]! >= 0 && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0;
}
const gunsLeft = (c: Combat, seat: number): { at: JointKey; kind: PartId }[] => (c.rigs[seat]?.parts ?? []).filter(p => isWeapon(p.kind) && hasGun(c, seat, p.at));

/** Where a gun stands in the running battle, and which way it really points if it is told to. Null: it is gone. */
export function gunNow(c: Combat, seat: number, part: JointKey, angle: number): { x: number; y: number; angle: number; r: number } | null {
  const r = c.rigOf[seat] ?? -1, kind = kindOf(c, seat, part);
  if (r < 0 || !kind) return null;
  const w = c.world, j = jointOf(w, r, part);
  if (j < 0 || w.jPart[j]! < 0) return null;
  const row = PARTS[partIndex(kind)]!;
  return { x: w.jx[j]!, y: w.jy[j]!, angle: inArc(Math.round(angle), w.jPartFacing[j]! + rigTilt(w, r), row.arc), r: row.r };
}

/** The state of everything the buttons show. */
export function gauges(c: Combat, seat: number): { fuel: number; tank: number; core: number; jump: number; guard: number } {
  const r = c.rigOf[seat] ?? -1;
  let guard = 0;
  for (const p of c.rigs[seat]?.parts ?? []) if (isGuard(p.kind)) guard = Math.max(guard, guardLeft(c, seat, p.at));
  return { fuel: Math.round(fuelNow(c, seat)), tank: fuelTank(c.rigs[seat] ?? { parts: [] }), core: r >= 0 ? c.world.rigHp[r]! : 0, jump: jumpReady(c, seat), guard };
}
