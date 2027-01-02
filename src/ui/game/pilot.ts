// The player's hands during a battle. In planned rounds only the Core is live: thrown out with two presses, then
// steered. In live rounds the whole rig is: driving, hopping or flying, leaning, aiming, firing. Keys, mouse and buttons
// all end here as the same wishes; this turns them into live acts, and sends each only when something changes.

import { GRAVITY, HOP_FULL_MASS, HOP_RELOAD, HOP_SPEED, PARTS, TICK_RATE, THRUST_FUEL, THRUST_MASS, buildRules, combatTicks, coreState, flies, forSale, fuelMost, fuelNow, fuelTank, gearOf, guardLeft, inArc, jumpReady, levelReady, levelling, loaded, partIndex, swungOver } from '../../sim/index';
import type { Combat, GearId, JointKey, LiveAct, PartId } from '../../sim/index';
import { CORE_TOUGH, SURGE_COST, isWheel } from '../../sim/constants';
import { F_DEAD, F_DEBRIS, jointOf, rigMass, rigTilt } from '../../sim/physics';
import { descent } from './flightSigns';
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
/**
 * In flight it leans at most and at least so far, and in between only as far as full thrust still carries it with this much
 * to spare. A key knows no half pull: at more than 30 degrees one overshoots, and lands on the side (tried with a slow hand).
 */
const LEAN_FAST = 45, LEAN_WEAK = 14, SPARE = 1.08, LEAN_KEY = 30;
/**
 * In flight a key leans the rig little at first and all the way after a moment, and even a short tap counts for so long: it
 * is a nudge then, and not nothing. (At once 30 degrees make 200 units a second before anybody has let go.)
 */
const LEAN_FIRST = 10, GROW_MS = 700, TAP_MS = 250;
/** With thrust alone, and nothing leaning it, the rig takes out its own drift: so many degrees for each unit a second, at most so many. */
const SETTLE = 0.15, SETTLE_MOST = 15;
/**
 * Just before it touches down it leans no more than this, whatever is held: with a light rig three of four landings at 30
 * degrees and some speed ended on the side. So many seconds before, and only while it really sinks (units a second).
 */
const LEAN_DOWN = 12, DOWN_S = 0.5, DOWN_VY = 40;
/** How far a rig that lifts `power` times its own mass may lean in the air without coming down. */
export const steepest = (power: number): number => Math.round(Math.max(LEAN_WEAK, Math.min(LEAN_FAST, (Math.acos(Math.min(1, SPARE / power)) * 180) / Math.PI)));
/** The stick leans the rig in steps of so many degrees: a thumb is never quite still, and every step is a message. */
const LEAN_STEP = 5;
/** Without ground under it for this many ticks the rig is in the air: a wheel that skips over a stone is not. */
const AIR_TICKS = 8;
/** Fuel that has come back within so many ticks is coming back. */
const COMING_TICKS = 12;
/** Turned further than this for this many ticks, and not flying (this slow up or down): it lies there and does not drive. */
const LIES = 60;
const LIES_TICKS = 30;
const LIES_STILL = 60;
/** The wheels hold on to the ground while the jets push to the side: that turns every rig about this fast, degrees per second. */
const SHOVE = 36;
/** Driving for this many ticks without getting this far (units) is being stuck; the word stays a moment after the thumb lets go. */
const STUCK_TICKS = 90, STUCK_FAR = 30, STUCK_STAYS = 120, STUCK_SLOW = 30;
/** Legs are told to go once; this much later the word is taken back, or it would be said again after a lost connection. */
const GO_MS = 300;
/** What is held is compared with what the battle knows of it; if that differs this long after it was said, it is said again (and no more often). */
const AGAIN_MS = 1000;
/** Of several guns the arrow stands at one that can turn that far. It goes over to another only if that one comes so many degrees nearer, and not more often than this. */
const LEAD_BETTER = 4, LEAD_MS = 400;

/** While its button is held a loose Core is told again this often to jump, on its way down and on the ground: so it jumps the moment it lands. */
const JUMP_AGAIN_MS = 200;
/** So many degrees from upright it jumps while it is steered. Its speed carries it far enough by itself, and so it also gets up on something. */
const JUMP_LEAN = 20;

export type Mode = 'none' | 'eject' | 'core' | 'rig';
export type Hold = 'left' | 'right' | 'jump' | 'fire' | 'leanl' | 'leanr' | 'brace';

export class Pilot {
  mode: Mode = 'none';
  /** What is being held down now, by a finger, the mouse or a key. */
  readonly held = new Set<Hold>();
  /** By whom: with two keys for the same thing, letting go of one does not let go of it. */
  private readonly holders = new Map<Hold, Set<string>>();
  /** The rig flies: its thrusters lift it, so the button of the hop burns them. In the air: there is no ground under it. */
  flies = false;
  air = false;
  /** The sideways pull of the stick, -1 to 1: in the air it leans a rig that flies. */
  pull = 0;
  /** It is about to touch down. */
  landing = false;
  /** How far it leans in flight, at full pull. */
  steep = LEAN;
  /** Fuel is coming back. */
  coming = false;
  private touched = 0;
  private drift = 0;
  /** The key that leans it, since when; and one that was let go too soon, and counts until then. */
  private turn: { side: -1 | 0 | 1; from: number } = { side: 0, from: 0 };
  private tap: { side: -1 | 1; until: number } | null = null;
  private fuel = { tick: -1, left: 0, up: -1e9 };
  /** The device that helps to balance the rig. Only the push-off legs have a button of their own. */
  gear: GearId = 'gyro';
  private goUntil = -1;
  /** It drives and gets nowhere. */
  stuck = false;
  private pushed = { from: -1, x: 0, last: -1e9 };
  guards = false;
  /** The rig has fallen over and lies there. */
  lying = false;
  private lyingFrom = -1;
  private c: Combat | null = null;
  private seat = -1;
  /** The guns that fire, and where they point: as an order says it, angle and power. */
  guns: JointKey[] = [];
  /** What the player has chosen, for the whole match: one gun, all of a kind (no `gun`), or null for all there are, also those bought later. */
  private wish: { kind: PartId; gun?: JointKey } | null = null;
  /** The gun that the arrow stands at, and from which the mouse aims: of those that fire one that can turn that far. */
  lead: JointKey | undefined;
  private leadAt = -1e9;
  /** Balancing, as the player has set it. */
  auto = true;
  /** Shells that the own shield and flak have stopped in this battle. */
  stopped = 0;
  aim = { angle: 45, power: 60 };
  private armedAt: Partial<Record<'eject' | 'surge', number>> = {};
  private chargeFrom: number | null = null;
  private readonly asked = new Map<JointKey, number>();
  /** What the rules were told last; null: not known, so it is said again. */
  private sent: { steer: number | null; drive: number | null; brace: boolean | null; level: boolean | null; lean: number | null | undefined; burn: boolean | null } = { steer: 0, drive: 0, brace: false, level: false, lean: null, burn: false };
  /** Balancing as the battle has it: at first as the plan said. */
  private sentAuto = true;
  private battle = '';
  private match = NaN;

  /** `moves`: told before anything that the player does by a key or a button takes effect; a mission begins with the first. Aiming does not count. */
  constructor(private readonly send: (act: LiveAct) => void, private readonly now: () => number, private readonly moves: () => void = (): void => undefined) {}

  /**
   * A battle begins: nothing is held, and nothing has been said yet. The same battle begun once more (the page had
   * lost its connection) goes on as it was; what is held is said again, because the last words may have been lost.
   */
  begin(c: Combat, seat: number): void {
    const battle = `${c.before.seed}:${c.before.round}:${seat}`;
    this.c = c; this.seat = seat;
    this.fuel = { tick: -1, left: 0, up: -1e9 }; this.touched = c.tick; this.air = false;
    if (battle === this.battle) { this.sent = { steer: null, drive: null, brace: null, level: null, lean: undefined, burn: null }; this.asked.clear(); this.chargeFrom = null; return; }
    this.battle = battle;
    this.stopped = 0;
    this.drop();
    this.sent = { steer: 0, drive: 0, brace: false, level: false, lean: null, burn: false };
    this.flies = false;
    this.saidAt.clear();
    this.goUntil = -1; this.stuck = false; this.pushed = { from: -1, x: 0, last: -1e9 };
    this.armedAt = {};
    this.chargeFrom = null;
    this.asked.clear();
    this.guards = false;
    this.lying = false;
    this.lyingFrom = -1;
    this.sentAuto = c.runs.find(q => q.seat === seat)?.auto ?? true;
    const anew = this.match !== c.before.seed, had = this.guns.length > 0;
    this.match = c.before.seed;
    if (anew) this.wish = null;
    this.choose(c, seat);
    this.lead = this.guns[0];
    const first = c.rigs[seat]?.parts.find(p => p.at === this.lead);
    if (first && (anew || !had)) this.aim = { angle: first.facing, power: 60 };
    this.mode = 'none';
  }

  /** Every frame. True the moment the own Core has come loose. */
  look(c: Combat, seat: number): boolean {
    const s = seat >= 0 ? coreState(c, seat) : 'gone', was = this.mode;
    this.c = c; this.seat = seat;
    this.mode = s === 'gone' ? 'none' : s === 'loose' ? 'core' : c.before.live ? 'rig' : 'eject';
    if (was !== this.mode && was !== 'none') { this.chargeFrom = null; this.sent.steer = 0; }
    if (this.mode === 'rig') { this.keepGuns(c, seat); this.findLead(c, seat); this.gear = gearOf(c.rigs[seat]!).id; }
    if (this.mode === 'none') this.drop();
    const r = this.mode === 'rig' ? c.rigOf[seat]! : -1, w = c.world;
    const root = r >= 0 ? w.jBody[w.rigCore[r]!]! : 0;
    // (Balanced, it stands along the ground: on a steep slope that is no lying.)
    const askew = r < 0 ? 0 : Math.abs(rigTilt(w, r) + (c.runs.find(q => q.seat === seat)?.auto ? w.rigSlope[r]! : 0));
    const over = r >= 0 && askew > LIES && Math.abs(w.bodyVy[root]!) < LIES_STILL;
    if (!over) this.lyingFrom = -1; else if (this.lyingFrom < 0) this.lyingFrom = c.tick;
    // (Once it is seen to lie, a little rocking does not take the word back; standing does.)
    this.lying = r >= 0 && (this.lying ? askew > LIES / 2 : over && c.tick - this.lyingFrom >= LIES_TICKS);
    this.push(c, r >= 0 ? w.jx[w.rigCore[r]!]! : null, r >= 0 ? Math.abs(w.jvx[w.rigCore[r]!]!) : 0);
    // It may change in the middle of the battle: a thruster is shot off, or so much of the rig that the rest is light enough.
    this.flies = r >= 0 && flies(c, seat);
    if (this.flies) { this.chargeFrom = null; this.steep = steepest((thrustersLeft(c, seat) * THRUST_MASS) / (rigMass(w, r) * (w.gravity / GRAVITY))); }
    if (r < 0 || w.bodyTouch[root] !== 0 || w.bodyAwake[root] === 0) this.touched = c.tick;
    this.air = c.tick - this.touched > AIR_TICKS;
    this.drift = r >= 0 ? w.bodyVx[root]! : 0;
    const down = this.flies && this.air ? descent(c, seat) : null;
    this.landing = down !== null && down.vy > (this.landing ? 0 : DOWN_VY) && down.h < down.vy * DOWN_S;
    this.tank(c, r >= 0 ? fuelNow(c, seat) : 0);
    this.tell();
    if (this.mode === 'rig' && this.held.has('fire')) this.fire(c, seat);
    if (this.mode === 'core' && this.held.has('jump') && this.now() - (this.saidAt.get('jump') ?? -1e9) >= JUMP_AGAIN_MS && (jumpReady(c, seat) || w.jvy[w.rigCore[c.rigOf[seat]!]!]! > 0)) this.jump();
    return this.mode === 'core' && was !== 'core' && was !== 'none';
  }

  /** The loose Core jumps, the way it is steered. */
  private jump(): void { this.say('jump', { t: 'jump', angle: 90 - this.side * JUMP_LEAN, power: 100 }); }
  /** The button of the hop does something for as long as it is held: thrusters burn, and a loose Core jumps again and again. */
  get jumpGoesOn(): boolean { return this.mode === 'core' || (this.mode === 'rig' && this.flies); }

  /** `by`: the key, finger or mouse that does it. */
  hold(what: Hold, on: boolean, by = ''): void {
    if (on) this.moves();
    const all = this.holders.get(what) ?? new Set<string>();
    this.holders.set(what, all);
    if (on) all.add(by); else all.delete(by);
    on = all.size > 0;
    if (on === this.held.has(what)) return;
    if (on) this.held.add(what); else this.held.delete(what);
    if (what === 'leanl' || what === 'leanr') this.turned();
    if (what === 'jump') {
      if (on && this.mode === 'core') this.jump();
      else if (on && this.mode === 'rig' && !this.flies) this.chargeFrom = this.now();
      else if (!on && this.chargeFrom !== null) { const h = this.charge; this.chargeFrom = null; if (h && this.mode === 'rig') { const spin = this.spinFor(h.angle, h.power); this.send({ t: 'hop', angle: h.angle, power: h.power, ...(spin ? { spin } : {}) }); } }
    }
    this.tell();
  }

  /**
   * A new battle has begun while keys are still down. What goes on for as long as it is held goes on: whoever holds D through "Go" wants to
   * drive. A shot, a hop or a brace has to be meant anew: its key is taken off the list, and counts again once it is pressed again.
   */
  carryOver(keys: Map<string, Hold>, flies: boolean): void {
    for (const [code, what] of [...keys]) if (takesRepeat(what, flies)) this.hold(what, true, code); else keys.delete(code);
  }

  /** Lets go of everything: the page lost the keyboard, or is hidden. */
  release(): void { this.drop(); this.chargeFrom = null; this.tell(); }
  private drop(): void { this.held.clear(); this.holders.clear(); this.pull = 0; this.turn = { side: 0, from: 0 }; this.tap = null; }
  /** A key that leans the rig has gone down or up; of the two the one pressed last counts. */
  private turned(): void {
    let side: -1 | 0 | 1 = 0;
    for (const h of this.held) if (h === 'leanl') side = -1; else if (h === 'leanr') side = 1;
    const { turn: was } = this, now = this.now();
    if (side === was.side) return;
    this.tap = side === 0 && was.side !== 0 && now - was.from < TAP_MS ? { side: was.side, until: was.from + TAP_MS } : null;
    this.turn = { side, from: now };
  }
  /** The player leans the rig: a key, or the stick. */
  get turning(): boolean { return this.turn.side !== 0 || this.pull !== 0; }

  /** The battle stands still for a moment: what is held stays held, but nothing is charged. */
  pause(): void { this.mode = 'none'; this.chargeFrom = null; }

  /** Guns that were shot off are no longer chosen. */
  private keepGuns(c: Combat, seat: number): void { if (!this.guns.every(g => hasGun(c, seat, g))) this.choose(c, seat); }
  /** The guns of the player's choice. If none of them is there (any more): those of the same kind, else all. */
  private choose(c: Combat, seat: number): void {
    const left = gunsLeft(c, seat), { wish } = this, kin = wish ? left.filter(p => p.kind === wish.kind) : left, one = wish?.gun === undefined ? kin : kin.filter(p => p.at === wish.gun);
    this.guns = (one.length ? one : kin.length ? kin : left).map(p => p.at);
  }
  private findLead(c: Combat, seat: number): void {
    const off = (g: JointKey): number => { const q = gunNow(c, seat, g, this.aim.angle); return q ? Math.abs(((q.angle - this.aim.angle + 540) % 360) - 180) : Infinity; };
    if (this.lead === undefined || !this.guns.includes(this.lead)) this.lead = this.guns[0];
    else if (this.guns.length < 2 || this.now() - this.leadAt < LEAD_MS) return;
    if (this.lead === undefined || this.guns.length < 2) return;
    let best = this.lead, least = off(best);
    if (least < 1) return;
    least -= LEAD_BETTER;
    for (const g of this.guns) { const d = off(g); if (d < least) { best = g; least = d; } }
    if (best !== this.lead) { this.lead = best; this.leadAt = this.now(); }
  }

  /** The spin that sets the rig down level, or as it is told to lean. Only reads the battle, never changes it. */
  private spinFor(angle: number, power: number): number {
    const c = this.c, w = c?.world, r = c?.rigOf[this.seat] ?? -1, rig = c?.rigs[this.seat];
    if (!c || !w || r < 0 || !rig) return 0;
    const j = w.rigCore[r]!, root = w.jBody[j]!, mass = w.bodyMass[root]!, b = bodyOf(rig, mass), tilt = rigTilt(w, r);
    const at = { x: w.jx[j]!, y: w.jy[j]!, vx: w.bodyVx[root]!, vy: w.bodyVy[root]!, tilt, g: w.gravity };
    // (Where the simple flight finds no way: as over level ground.)
    const up = (Math.sin((angle * Math.PI) / 180) * HOP_SPEED * power * Math.min(1, HOP_FULL_MASS / mass)) / 100;
    const ticks = (w.terrain ? fly(w.terrain, b, at, angle, power) : null) ?? Math.max(20, ((2 * up) / w.gravity) * TICK_RATE);
    const stands = Math.abs(tilt) < LIES && Math.abs(at.vy) < LIES_STILL, shove = stands ? -SHOVE * Math.cos((angle * Math.PI) / 180) : 0;
    return levelSpin(b, { power, ticks }, tilt, (-w.bodySpin[root]! * 180) / Math.PI + shove, -(this.leaning ?? 0));
  }

  /** Whether the fuel is coming back. */
  private tank(c: Combat, left: number): void {
    const f = this.fuel;
    if (c.tick !== f.tick) { if (f.tick >= 0 && left > f.left + 1e-9) f.up = c.tick; f.tick = c.tick; f.left = left; }
    this.coming = c.tick - f.up < COMING_TICKS;
  }

  /** Whether it is stuck: it is told to drive, and stays where it is. (Not while it runs: who pushes something, and then backs off, is on the way.) */
  private push(c: Combat, x: number | null, speed: number): void {
    const p = this.pushed;
    if (x === null) { p.from = -1; this.stuck = false; return; }
    const on = this.side !== 0 && !this.held.has('brace') && !this.air;
    if (on) p.last = c.tick;
    if (Math.abs(x - p.x) > STUCK_FAR || (!on && !this.stuck) || p.from < 0) { p.from = on ? c.tick : -1; p.x = x; this.stuck = false; }
    this.stuck = on ? c.tick - p.from >= STUCK_TICKS && (this.stuck || speed < STUCK_SLOW) : this.stuck && c.tick - p.last < STUCK_STAYS;
  }

  /** Of left and right the one pressed last counts; when it is let go, the other one again. */
  get side(): -1 | 0 | 1 {
    let side: -1 | 0 | 1 = 0;
    for (const h of this.held) if (h === 'left') side = -1; else if (h === 'right') side = 1;
    return side;
  }
  /** The thrusters are held on. */
  get burning(): boolean { return this.mode === 'rig' && this.flies && this.held.has('jump'); }
  /**
   * Degrees to lean, null for not at all. In the air every rig can, on the ground the rules see to it. The stick leans only what flies: on the ground it drives, until the thrusters burn (then also
   * against the underside of a ledge, or one would hang there).
   */
  get leaning(): number | null {
    const flight = this.flies && (this.air || this.burning), step = (n: number): number => Math.round(n / LEAN_STEP) * LEAN_STEP;
    if (!flight) return this.turn.side === 0 ? null : this.turn.side * LEAN;
    const most = Math.min(LEAN_KEY, this.steep), now = this.now(), { side, from } = this.turn, tap = side === 0 && this.tap && now < this.tap.until ? this.tap.side : 0;
    let to = side !== 0 ? side * Math.min(most, step(LEAN_FIRST + ((LEAN_KEY - LEAN_FIRST) * (now - from)) / GROW_MS)) : tap * most;
    if (to === 0) to = Math.abs(this.pull) === 1 ? this.pull * this.steep : step(this.pull * this.steep);
    if (to === 0 && this.burning && this.air) to = step(Math.max(-SETTLE_MOST, Math.min(SETTLE_MOST, -this.drift * SETTLE)));
    if (this.landing) to = Math.max(-LEAN_DOWN, Math.min(LEAN_DOWN, to));
    return to === 0 ? null : to;
  }

  /** The hop that would come if its button were let go now: never more than there is fuel for, or the rules would refuse it whole. */
  get charge(): { angle: number; power: number } | null {
    if (this.chargeFrom === null) return null;
    const full = Math.round(HOP_LEAST + (100 - HOP_LEAST) * Math.min(1, (this.now() - this.chargeFrom) / CHARGE_MS)), left = this.c ? Math.floor(fuelNow(this.c, this.seat)) : 100;
    return { angle: 90 - this.side * 35, power: left < HOP_LEAST ? full : Math.min(full, left) };
  }

  /** When something of each kind was said last. */
  private readonly saidAt = new Map<string, number>();
  private say(key: string, act: LiveAct): void { this.saidAt.set(key, this.now()); this.send(act); }
  /**
   * Whether the battle holds something else than it was told a while ago: a new host has let go of everything, or
   * the word was lost on the way. `differs`: from what the battle has now.
   */
  private lost(key: string, differs: boolean): boolean {
    return differs && this.c !== null && this.c.tick < combatTicks(this.c.before) && this.now() - (this.saidAt.get(key) ?? -1e9) >= AGAIN_MS;
  }

  /** What holds until the next act of its kind: sent when it has changed, or when the battle has lost it. */
  private tell(): void {
    const run = this.c?.runs.find(q => q.seat === this.seat);
    if (this.mode === 'core') {
      const x = this.side * 100;
      // (Until its player takes it over the Core steers by itself: that is no difference.)
      if (x !== this.sent.steer || this.lost('steer', !!run && run.steer !== x && (run.taken || x !== 0))) { this.sent.steer = x; this.say('steer', { t: 'steer', x }); }
    } else if (this.mode === 'rig') {
      const dir = this.side, brace = this.held.has('brace'), lean = this.leaning, burn = this.burning;
      if (dir !== this.sent.drive || this.lost('drive', !!run && run.dir !== dir)) { this.sent.drive = dir; this.say('drive', { t: 'drive', dir }); }
      if (brace !== this.sent.brace || this.lost('brace', !!run && run.brace !== brace)) { this.sent.brace = brace; this.say('brace', { t: 'brace', on: brace }); }
      const level = this.gear === 'legs' && this.now() < this.goUntil;
      if (level !== this.sent.level) { this.sent.level = level; this.say('level', { t: 'level', on: level }); }
      if (lean !== this.sent.lean || this.lost('lean', !!run && run.lean !== lean)) { this.sent.lean = lean; this.say('lean', { t: 'lean', to: lean }); }
      if (burn !== this.sent.burn || this.lost('burn', !!run && run.burn !== burn)) { this.sent.burn = burn; this.say('burn', { t: 'burn', on: burn }); }
      if (this.auto !== this.sentAuto || this.lost('auto', !!run && run.auto !== this.auto)) { this.sentAuto = this.auto; this.say('auto', { t: 'auto', on: this.auto }); }
      for (const g of this.c?.guards ?? []) if (g.seat === this.seat && this.lost(`guard ${g.key}`, g.held !== this.guards) && guardLeft(this.c!, this.seat, g.key) > 0) this.say(`guard ${g.key}`, { t: 'guard', part: g.key, on: this.guards });
    }
  }
  /** Whether this finger or key holds it. */
  holds(what: Hold, by: string): boolean { return this.holders.get(what)?.has(by) === true; }

  /** The button of the push-off legs: they do it once. (Everything else balances by itself, see `auto`.) */
  level(): void {
    if (this.mode !== 'rig' || this.gear !== 'legs') return;
    this.moves();
    // (Said for every press: one that could not start in time has run out, and whoever lies there presses quickly.)
    this.goUntil = this.now() + GO_MS;
    this.sent.level = true;
    this.say('level', { t: 'level', on: true });
  }
  /** What would help against being stuck is not there, but to be had: nothing but the smallest wheels, and a shop with bigger ones (that of a mission may have none). */
  get smallWheels(): boolean {
    const l = this.c?.rigs[this.seat]?.parts.filter(p => isWheel(p.kind)) ?? [];
    if (!this.c || !l.length || l.some(p => p.kind !== 'wheel')) return false;
    const rules = buildRules(this.c.before);
    return PARTS.some(p => p.rolls !== undefined && p.id !== 'wheel' && forSale(rules, p.id) === null);
  }

  setGuards(c: Combat, seat: number, on: boolean): void {
    if (this.mode !== 'rig') return;
    this.moves();
    this.guards = on;
    for (const p of c.rigs[seat]?.parts ?? []) if (isGuard(p.kind)) this.say(`guard ${p.at}`, { t: 'guard', part: p.at, on });
  }

  /** Two presses for what cannot be taken back. True when it is done. */
  twice(what: 'eject' | 'surge', angle: number): boolean {
    if (this.mode !== 'rig' && !(what === 'eject' && this.mode === 'eject')) return false;
    this.moves();
    if (!this.armed(what)) { this.armedAt[what] = this.now(); return false; }
    delete this.armedAt[what];
    this.send({ t: what, angle });
    return true;
  }
  armed(what: 'eject' | 'surge'): boolean { const t = this.armedAt[what]; return t !== undefined && this.now() - t < ARM_MS; }

  /** One gun, all of its kind (`kin`), or all there are. */
  pick(c: Combat, seat: number, gun: JointKey | null, kin = false): void {
    const one = gunsLeft(c, seat).find(p => p.at === gun), all = c.rigs[seat]?.parts.filter(p => isWeapon(p.kind)) ?? [];
    if (gun !== null && !one) return;
    this.moves();
    this.wish = !one ? null : kin ? { kind: one.kind } : { kind: one.kind, gun: one.at };
    // (Whoever has chosen every gun there is means all, also one bought later.)
    if (one && (kin ? all.every(p => p.kind === one.kind) : all.length === 1)) this.wish = null;
    this.choose(c, seat);
  }
  /** The button or the number of a gun: that one; once more, all of its kind, or every gun if it is the only one of its kind. From its kind back to that one. */
  press(c: Combat, seat: number, gun: JointKey): void {
    const same = this.wish?.gun === gun, kin = same && gunsLeft(c, seat).filter(p => p.kind === this.wish!.kind).length > 1;
    this.pick(c, seat, same && !kin ? null : gun, kin);
  }
  /** Every gun fires, also one bought later. */
  get allGuns(): boolean { return this.wish === null; }

  /** The Auto button. */
  setAuto(on: boolean): void { this.auto = on; this.tell(); }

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

/** Whether a key that was down already when the battle began counts from its next repeat on: for what is held. A plain hop never: it would start by itself. */
export const takesRepeat = (what: Hold, jumps: boolean): boolean => what === 'left' || what === 'right' || what === 'leanl' || what === 'leanr' || (what === 'jump' && jumps);

export const kindOf = (c: Combat, seat: number, part: JointKey): PartId | null => c.rigs[seat]?.parts.find(p => p.at === part)?.kind ?? null;

/** The Core's one beam (Overcharge): there to be fired, fired already, or the Core would not survive its price. */
export function surgeOf(c: Combat, seat: number): 'ready' | 'used' | 'weak' {
  const r = c.rigOf[seat] ?? -1;
  if (r < 0 || c.world.rigAlive[r] === 0 || c.world.rigOut[r] !== 0) return 'used';
  for (let i = 0; i < c.runs.length; i++) if (c.runs[i]!.seat === seat) return c.runs[i]!.surged ? 'used' : c.world.rigHp[r]! * CORE_TOUGH <= SURGE_COST + 1 ? 'weak' : 'ready';
  return 'used';
}
export const surgeReady = (c: Combat, seat: number): boolean => surgeOf(c, seat) === 'ready';

/** Whether there is anything to shoot: always in a match; in a mission foes or lamps. (Where one only drives or flies, the beam's arrow would be in the way.) */
export function targets(c: Combat): boolean {
  const def = c.mission?.def;
  return !def || def.foes.some(f => !f.friend) || def.things.some(t => t.t === 'lamp');
}

/** Whether a gun is still on the rig. */
export function hasGun(c: Combat, seat: number, part: JointKey): boolean {
  const w = c.world, r = c.rigOf[seat] ?? -1, j = r < 0 ? -1 : jointOf(w, r, part);
  return j >= 0 && w.jPart[j]! >= 0 && (w.jFlags[j]! & (F_DEAD | F_DEBRIS)) === 0;
}
const gunsLeft = (c: Combat, seat: number): { at: JointKey; kind: PartId }[] => (c.rigs[seat]?.parts ?? []).filter(p => isWeapon(p.kind) && hasGun(c, seat, p.at));

/** Where a gun stands in the running battle, which way it really points if it is told to, and how far it turns (middle and half width). Null: it is gone. */
export function gunNow(c: Combat, seat: number, part: JointKey, angle: number): { x: number; y: number; angle: number; r: number; mid: number; half: number } | null {
  const r = c.rigOf[seat] ?? -1, kind = kindOf(c, seat, part);
  if (r < 0 || !kind) return null;
  const w = c.world, j = jointOf(w, r, part);
  if (j < 0 || w.jPart[j]! < 0) return null;
  const row = PARTS[partIndex(kind)]!, mid = swungOver(w.jPartFacing[j]!, rigTilt(w, r), Math.round(angle));
  return { x: w.jx[j]!, y: w.jy[j]!, angle: inArc(Math.round(angle), mid, row.arc), r: row.r, mid, half: row.arc };
}

/** Of these guns the one that fires next: how far it has loaded, 0 to 1, and in how many ticks it is ready. 'off': an EMP has switched all of them off. Null: there is none. */
export function nextShot(c: Combat, seat: number, guns: readonly JointKey[]): { ready: number; ticks: number } | 'off' | null {
  let best: { ready: number; ticks: number } | null = null, off = false;
  for (const g of guns) {
    const kind = kindOf(c, seat, g);
    if (!kind) continue;
    // (Nobody knows from here when it fires again: no countdown.)
    if (c.offUntil[jointOf(c.world, c.rigOf[seat]!, g)]! > c.tick) { off = true; continue; }
    const ready = loaded(c, seat, g);
    const ticks = Math.round((1 - ready) * PARTS[partIndex(kind)]!.reload);
    if (!best || ticks < best.ticks) best = { ready, ticks };
  }
  return best ?? (off ? 'off' : null);
}

/** Thrusters that are still on the rig. */
const thrustersLeft = (c: Combat, seat: number): number => (c.rigs[seat]?.parts ?? []).filter(p => p.kind === 'thruster' && hasGun(c, seat, p.at)).length;

export interface Gauges {
  /** Fuel in units: what is there, what there is room for now, and what there was room for before tanks were lost. */
  fuel: number; most: number; tank: number;
  /** It has run dry: thrusters and side jets wait until there is enough again to light them. */
  dry: boolean;
  /** For so many seconds that keeps it in the air, the same number as the building screen gives (climbing takes more, sinking less); null: the rig does not fly. */
  seconds: number | null;
  /** `jump`: a loose Core has something to push off from. */
  core: number; jump: boolean; hop: number; guard: number; level: number; levelling: boolean;
  /** The rig leans far, and balancing is setting it up right now. */
  righting: boolean;
}
/** The state of everything the buttons show. */
export function gauges(c: Combat, seat: number): Gauges {
  const r = c.rigOf[seat] ?? -1, fuel = fuelNow(c, seat), run = c.runs.find(q => q.seat === seat);
  let guard = 0;
  for (const p of c.rigs[seat]?.parts ?? []) if (isGuard(p.kind)) guard = Math.max(guard, guardLeft(c, seat, p.at));
  return {
    fuel: Math.floor(fuel), most: fuelMost(c, seat), tank: fuelTank(c.rigs[seat] ?? { parts: [] }), dry: r >= 0 && c.world.rigDry[r] !== 0, seconds: r >= 0 && flies(c, seat) ? (fuel * THRUST_MASS) / (THRUST_FUEL * rigMass(c.world, r) * (c.world.gravity / GRAVITY)) : null,
    core: r >= 0 ? c.world.rigHp[r]! : 0, jump: jumpReady(c, seat), hop: run ? Math.max(0, Math.min(1, (c.tick - run.hopAt) / HOP_RELOAD)) : 1, guard, level: levelReady(c, seat), levelling: levelling(c, seat),
    righting: r >= 0 && c.world.rigAuto[r] === 2,
  };
}
