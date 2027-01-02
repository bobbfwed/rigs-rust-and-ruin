// Planning: what the player's hand does to the plan. Holds the tool, the selection and the running drag,
// turns taps and drags into changes of the plan model, and says what the picture has to show. What is
// allowed and what it costs always comes from the simulation.

import type { Renderer } from '../../render/index';
import type { UiSound } from '../../audio/index';
import type { BuildView } from '../../render/build';
import {
  COMBAT_TICKS, allied, cradleKeys, GRID, MATERIALS, PARTS, SHELLS, aimPath, beamLength, beamPrice, buildRules, dearness, gravityOf, groundOf, inArc, isWheel, materialIndex, partIndex, restLoads, shellIndex, shellPath, standing, turnBetween, whereabouts, wholeAngle,
} from '../../sim/index';
import { solidAt, surfaceBelow } from '../../sim/terrain';
import type { BuildOp, JointKey, MatchState, MaterialId, Order, PartId, Plan, Refusal, Rig } from '../../sim/index';
import type { Guard } from './aimInfo';
import { AimInset } from './aimInset';
import { adviceFor, fateOf, progress, warningOf } from './fate';
import type { Fate, Place, Warning } from './fate';
import type { Film } from './film';
import { bodyOf } from './hopAim';
import type { Body } from './hopAim';
import { Playhead } from './playhead';
import { SIZES, aimOf, drawAim, handleOf } from './aimArt';
import type { AimShape, AimSizes } from './aimArt';
import { BLOCKED, STRIKE, aimShort, aimWords, distanceText, guardsOn, inReach, missOf, outOfReach, reachLine, sameSpot, strikesMate, targetText, threatOf, throwAt, throwOf } from './aimInfo';
import type { Miss, Target, Threat } from './aimInfo';
import { FOLDED, alongOne, beamOps, bodyAt, braced, legsOf, metres, mirrorOf, partOps, pickSpot, placeOn, placesOf, strengthOf, strengthText, sits, swaps } from './building';
import type { Places, Spot } from './building';
import { hitTest, jointsOf, topOf, worldX, worldY } from './hit';
import type { Hit } from './hit';
import { Labels } from './labels';
import type { Box } from './labels';
import { PlanModel } from './planModel';
import type { OrderItem } from './planModel';
import { lifted } from './pointer';
import { drawTag } from './priceTag';
import type { Tag } from './priceTag';
import type { Drag, Pointers, Press } from './pointer';
import { repairOps } from './rebuild';
import type { Repair } from './rebuild';
import type { ShotReport } from './shotLog';
import { Stops } from './stops';
import { isMaterial } from './tileArt';
import { PART_NAME, STEP, blocksOf, busyOf, fitStart, groupOf, isGuard, isWeapon, laneOf, lanesOf, loadedAt, seconds } from './timelineMath';
import type { LaneId } from './timelineMath';
import { MotionTrack } from './track';

export type Tool = MaterialId | PartId | 'cut';
export type Sel = { t: 'beam'; a: JointKey; b: JointKey } | { t: 'part'; at: JointKey } | { t: 'core' } | { t: 'stop'; id: number } | null;
export type OrderKind = 'brace' | 'fire' | 'guard' | 'overcharge';
/** `route`: as much of the ground as it can get to. */
type View = 'rig' | 'aim' | 'map' | 'route' | 'free';

export const MAT_NAME: Record<MaterialId, string> = { timber: 'Timber', steel: 'Steel', stone: 'Stone', cable: 'Cable', plate: 'Plate', reactive: 'Reactive' };
export const MATS: readonly MaterialId[] = ['timber', 'steel', 'stone', 'cable', 'plate', 'reactive'];

/** (What moves the rig is no order of the player's: see way.ts.) */
export const kindOf = (o: Order): OrderKind => o.t as OrderKind;

export interface EditorHost {
  readonly touch: boolean;
  small(): boolean;
  /** Free edges of the picture, in CSS pixels, without the panels. */
  view(): { l: number; t: number; r: number; b: number };
  size(): { w: number; h: number };
  say(text: string): void;
  sound(name: UiSound): void;
  changed(): void;
  /** Something to build with, or a piece of the rig, was chosen. */
  builds?(): void;
  mayEdit(): boolean;
  /** The panels on the screen: no label may lie there. */
  walls(lasting?: boolean): readonly Box[];
  nameOf(seat: number): string;
  colorOf(seat: number): number;
  /** The rig as it went into the last battle, and what became of its shots. */
  had(): Rig | null;
  shots(): readonly ShotReport[];
}

interface AimTarget {
  /** The gun; null: from the Core. */
  part: JointKey | null;
  item: OrderItem | null;
  angle: number;
  power: number;
  /** Turns only, without a power. */
  fixed: boolean;
}

/** Radius of a grip on the screen. */
const GRIP = { mouse: 12, touch: 20 };

/** Ways to move the picture, in pixels, until every flag can be tapped. */
const ASIDE = [[0, 50], [0, 100], [-90, 0], [90, 0], [-90, 60], [90, 60], [-180, 0], [180, 0], [-180, 80], [180, 80], [-270, 0], [270, 0], [0, -60]] as const;
/** Half the side of the cradle around the Core. */
const CRADLE = 2 * GRID;
/** How high the rig can be lifted while it is built, and by one press of the button or the key. */
export const HIGH_MOST = 260;
export const HIGH_STEP = 130;
/**
 * A hand with something in it that rests this near to the edge moves the picture along: after `wait` seconds by so many
 * `steps` of the grid in `go` seconds, then it `rests`, and so on. In between everything stands still, so that the price
 * can be read and is the one that is paid.
 */
const SLIDE = { mouse: { edge: 46, wait: 0.15, steps: 5, go: 0.25, rest: 0.35 }, touch: { edge: 18, wait: 0.5, steps: 3, go: 0.3, rest: 0.7 } };
/** What a hand is about to build, with its price or the reason why not. */
interface Offer { ops: BuildOp[]; cost: number; no: Refusal | null; twin: BuildOp | null; /** Why it stays on this side, although both were wanted. */ only: string | null; /** The rig with it. */ rig: Rig | null }
/** Leaning this far (degrees) as soon as the battle starts is no longer settling. */
const LEANS = 20;
/** Set down so far away from where it stood, the player is told. */
const FAR_OFF = 30;
/** Said once per visit, when the first beam is built that is much weaker for its length. */
let toldLong = false;

export class Editor {
  tool: Tool = 'timber';
  mat: MaterialId = 'timber';
  /** A joint that was tapped: it waits for the other end of a beam. */
  get armed(): JointKey | null { return this.waiting; }
  set armed(k: JointKey | null) { if (k !== this.waiting) this.unpoint(); this.waiting = k; }
  private waiting: JointKey | null = null;
  sel: Sel = null;
  order: number | null = null;
  lane: LaneId = 'route';
  /** Where the rig is sent. */
  readonly stops: Stops;
  /** Which moment of the plan the picture shows. */
  readonly head = new Playhead();
  /** The player has moved or zoomed the picture in this round: from then on only the buttons for it move it. */
  owned = false;
  aiming = false;
  view: View = 'rig';
  /** The rig as it will stand at the start of the battle. */
  rig: Rig;
  loads: Float32Array = new Float32Array(0);
  stable = true;
  /** How far the worst joint of it leaves the shape it was built in, on a flat floor, before it is still, or until it is given up. */
  private bent = 0;
  /** What it stands on, worked out when it is first needed after a change. */
  private footing: { feet: readonly JointKey[]; fault: 'legs' | 'cable' | null } | null = null;
  readonly track = new MotionTrack(true);
  /** Selected with a tap: a bar beside it offers what can be done. */
  card = false;
  readonly labels = new Labels();
  /** Paths of the last battle's shots: of the selected gun by themselves, of all of them on demand. */
  allShots = false;

  /** How the rig settles once it is let down: a short run without orders. */
  private readonly rest = new MotionTrack();
  private restBuilt = -1;
  private jacks: { x: number; y0: number; y1: number }[] = [];
  private fixing: { built: number; r: Repair } | null = null;
  private floatEnd: { x: number; y: number } | null = null;
  private miss: Miss | null = null;
  /** Seconds until the shell comes down, and how far off that may be because the own rig moves before the shot. */
  private arrive = 0;
  private spread = 0;
  /** Flak and domes in sight on its way. */
  private guards: Guard[] = [];
  /** The team-mate it would strike. */
  private friend: string | null = null;
  private readonly inset = new AimInset();
  /** Aiming goes for every gun that fires at the same moment: those of the kind, or all. */
  together: false | 'kind' | 'all' = false;
  /** How the plan as last rehearsed ends. */
  private ending: { fate: Fate; got: number } | null = null;

  /** The plan is with the host: nothing changes any more. */
  set handedIn(on: boolean) { this.stops.way.handedIn = on; }
  private built = -1;
  /** Which battle the background run is of. */
  private ran = -1;
  private ranBuilt = -1;
  private wantRun = 0;
  private ghost: Exclude<BuildView['ghost'], undefined> = null;
  private ghostPart: Exclude<BuildView['ghostPart'], undefined> = null;
  private reachFrom: JointKey | null = null;
  private ghostTwin: Exclude<BuildView['ghost'], undefined> = null;
  private ghostPartTwin: Exclude<BuildView['ghostPart'], undefined> = null;
  private finger: { x: number; y: number } | null = null;
  private shown: Rig | null = null;
  private shownKey = '';
  private pathKey = '';
  private path: number[] | null = null;
  private pathSplit = -1;
  private pathAngle = 0;

  constructor(readonly model: PlanModel, private readonly r: Renderer, private readonly ptr: Pointers, private readonly host: EditorHost) {
    this.rig = model.rig;
    this.ground = { x: this.rig.x, y: this.rig.y };
    this.stops = new Stops(this, r.camera, host);
    this.first = standing(model.state, model.state.rigs[model.seat]!).x;
    this.refresh();
    const gun = this.rig.parts.find(p => isWeapon(p.kind));
    if (gun) this.lane = `p${gun.at}`;
  }

  get state(): MatchState { return this.model.state; }
  /** Live rounds: planning is only building, there are no orders. */
  get live(): boolean { return this.model.state.live === true; }
  get seat(): number { return this.model.seat; }
  private get cam(): Renderer['camera'] { return this.r.camera; }
  get touch(): boolean { return this.host.touch; }
  get sizes(): AimSizes { return !this.host.touch ? SIZES.mouse : this.host.small() ? SIZES.phone : SIZES.touch; }
  get closeUp(): boolean { return this.cam.tk >= (this.host.touch ? 0.9 : 0.7); }

  // --- keeping up with the plan ------------------------------------------------------------------

  /** After every change of the plan. */
  refresh(): void {
    const m = this.model;
    if (this.built !== m.built) {
      const first = this.built < 0;
      this.built = m.built;
      const at = standing(m.state, m.rig), was = this.rig.y;
      // Off the ground it goes on hanging where it hangs, whatever is built under it, until that reaches the ground.
      // (Where it would be set down somewhere else altogether, much higher or lower, it hangs as high over that place as it did.)
      const away = !first && Math.abs(at.x - this.rig.x) >= FAR_OFF, same = at.y - was;
      const high = this.high === 0 || (away && (same < 0 || same > HIGH_MOST)) ? this.high : Math.max(0, same);
      if (this.highTo > 0) this.highTo = Math.max(0, this.highTo + high - this.high);
      this.high = high;
      this.ground = at;
      const dx = at.x - this.rig.x, dy = at.y - high - was;
      this.rig = { ...m.rig, x: at.x, y: at.y - high };
      // A rig that got longer legs is lifted; the picture goes along, so nothing slips from under the hand.
      // (Far away: it glides there, or nobody would know where they are.)
      if (!first && (dx || dy)) { const c = this.cam; c.lookAt(c.tx + dx, c.ty + dy); if (!away) c.snap(); }
      const rest = restLoads(this.rig, gravityOf(this.state));
      this.loads = rest.load;
      this.stable = rest.stable;
      this.bent = rest.bent;
      this.footing = null;
      if (this.armed !== null && !jointsOf(this.rig).includes(this.armed)) this.armed = null;
      const s = this.sel;
      if ((s?.t === 'beam' && !this.beam(s.a, s.b)) || (s?.t === 'part' && !this.part(s.at))) this.clear();
      if (!lanesOf(this.rig).some(l => l.id === this.lane)) this.lane = 'route';
      this.jacks = this.supports();
      this.places = null;
      this.hoverAt = null;
      this.unpoint();
    }
    if (this.order !== null && !this.model.get(this.order)) this.order = null;
    { const s = this.sel; if (s?.t === 'stop' && !m.stops.some(q => q.id === s.id)) { this.sel = null; this.card = false; } }
    this.stops.way.look(this.stops.held === null ? 0 : 220);
    if (this.ran !== m.fight && this.wantRun === 0) this.wantRun = performance.now() + (this.ptr.drag ? 60 : 160);
  }

  /** Once per frame: the rig on its crane, the picture under a drag, and the background run. True if the picture changed. */
  think(now: number): boolean {
    const dt = Math.max(0, Math.min(0.05, (now - this.thought) / 1000));
    this.thought = now;
    // (Where a picture takes long, a few milliseconds of each would take for ever: a third of the time, then.)
    this.share = Math.max(8, Math.min(30, dt * 1000 * 0.35));
    const hung = this.hoist(dt), slid = this.slide(dt), warned = this.lookAhead(now);
    return this.rehearse(now) || hung || slid || warned;
  }
  private thought = 0;
  /** Milliseconds of this picture that the work in the background may take. */
  private share = 8;

  // --- off the ground ---

  /** Where the rig will stand. `rig` hangs `high` units above it: only in this picture, nothing of that travels or counts. */
  private ground: { x: number; y: number };
  private high = 0;
  private highTo = 0;
  private hauling = false;
  /** It hangs, or is on its way up. */
  get hangs(): boolean { return this.highTo > 0; }
  get highest(): boolean { return this.highTo >= HIGH_MOST; }

  private hang(high: number, follow: boolean): void {
    const dy = this.high - high, c = this.cam;
    if (dy === 0) return;
    this.high = high;
    this.rig = { ...this.rig, y: this.ground.y - high };
    // The rig stays where it is on the screen, and the ground moves away.
    if (follow) { c.ty += dy; c.y += dy; }
  }

  /** Up by so many units, or down (below 0). */
  lift(by: number): void {
    if (!this.host.mayEdit() || this.ptr.drag) return;
    const to = Math.max(0, Math.min(HIGH_MOST, this.highTo + by));
    if (by > 0) { if (this.order !== null) this.clear(); this.head.toStart(); }
    if (to === this.highTo) return;
    this.highTo = to;
    this.host.sound('part');
    // (Set down, it has to be seen where and on what it stands, also in a picture the player has moved.)
    if (!this.owned || (to === 0 && !this.standsInView())) this.showRig();
    this.host.changed();
  }
  /** The rig, and a little ground under it, clear of the panels. */
  private standsInView(): boolean {
    const c = this.cam, [x0, y0, x1] = this.box(), { w, h } = this.host.size(), v = this.host.view(), X = (x: number): number => (x - c.tx) * c.tk + w / 2, Y = (y: number): number => (y - c.ty) * c.tk + h / 2;
    return X(x0) > v.l && X(x1) < w - v.r && Y(y0) > (this.host.small() ? 50 : v.t) && Y(this.rig.y + this.body().low + 10) < h - v.b;
  }
  toggleLift(): void { this.lift(this.hangs ? -HIGH_MOST : HIGH_STEP); }

  /** Down at once: it is going to be aimed, rehearsed or driven from where it stands. */
  private land(): void { this.highTo = 0; this.hang(0, true); }

  private hoist(dt: number): boolean {
    if (this.high === 0 && this.highTo === 0) return false;
    if (this.head.shown || this.order !== null) { this.land(); return true; }
    if (!this.host.mayEdit()) this.highTo = 0;
    if (this.hauling || this.high === this.highTo) return false;
    const next = this.high + (this.highTo - this.high) * (1 - Math.exp(-7 * dt));
    this.hang(Math.abs(next - this.highTo) < 0.6 ? this.highTo : next, true);
    return true;
  }

  /** The grip that lifts the rig, over its top, in CSS pixels; null: not now. */
  get liftGrip(): { x: number; y: number } | null {
    if (!this.host.mayEdit() || !this.closeUp || this.head.shown || this.order !== null || (this.ptr.drag && !this.hauling) || this.aimTarget()) return null;
    const c = this.cam, r = GRIP[this.host.touch ? 'touch' : 'mouse'], { w } = this.host.size(), v = this.host.view(), least = (!this.host.small() ? v.t : this.state.mission !== undefined ? this.cam.padT - 2 : 50) + r + 4;
    const x = c.toScreenX(this.rig.x), y = c.toScreenY(topOf(this.rig)) - r - 12;
    if (y >= least || this.hauling) return { x, y: Math.max(least, y) };
    // No room above it, or a mission's title is there: beside it.
    const b = this.onScreen(), left = b.left - r - 14;
    return { x: left > v.l + r ? left : Math.min(w - v.r - r - 4, b.right + r + 14), y: Math.max(least, Math.min(c.toScreenY(this.rig.y), b.top + r)) };
  }

  private liftDrag(p: Press, tap: () => void): Drag {
    const from = this.high, k = this.cam.k;
    let moved = false;
    const end = (): void => { this.hauling = false; if (this.high < 8) this.highTo = 0; if (moved && !this.owned) this.showRig(); this.host.changed(); };
    return {
      move: (x, y): void => {
        if (!moved && Math.hypot(x - p.x0, y - p.y0) < (p.touch ? 7 : 3)) return;
        moved = this.hauling = true;
        this.highTo = Math.max(0, Math.min(HIGH_MOST, from + (p.y0 - y) / k));
        this.hang(this.highTo, false);
      },
      up: (): void => { if (moved) end(); else tap(); },
      cancel: end,
    };
  }

  // --- the picture under a drag ---

  /** What a hand is placing right now. Done once more whenever the picture has moved under it. */
  private held: { x: number; y: number; again: (x: number, y: number) => void; ready: boolean; seen: { l: number; t: number; k: number } } | null = null;
  /** `far`: so many pixels from where it began the picture may move, too, not only once the hand has been well inside it. */
  private hold(p: Press, x: number, y: number, again: (x: number, y: number) => void, far = Infinity): void {
    const c = this.cam;
    this.held = { x, y, again, ready: (this.held?.ready ?? false) || Math.hypot(x - p.x0, y - p.y0) > far, seen: { l: c.left, t: c.top, k: c.k } };
  }
  /** A beam or a part is in the hand: on a phone the timeline makes room for it. */
  get placing(): boolean { return this.held !== null; }
  /** The same, or the rig on its grip: the buttons are out of the way. */
  get busyHand(): boolean { return this.held !== null || this.hauling; }
  /** The free edges of the picture while something is in the hand. */
  private room(): { l: number; t: number; r: number; b: number } { const v = this.host.view(), small = this.host.small(); return { ...v, t: small ? 50 : v.t, b: small && this.placing ? 8 : v.b }; }
  /** The picture on its way (units per second, seconds left), when the next stretch may begin, and since when the hand has rested at the edge. */
  private way = { x: 0, y: 0, left: 0, next: 0, since: -1 };
  /** The picture as the player had it before it went along, and where the rig was. */
  private before: { x: number; y: number; k: number; view: View; rx: number; ry: number } | null = null;
  /** At the edge the picture goes along, stretch by stretch, so that a beam can be longer than the picture is wide. */
  private slide(dt: number): boolean {
    const h = this.held, a = this.floatEnd, m = this.way, now = this.thought / 1000, c = this.cam;
    if (!h || !a) { m.left = 0; m.next = 0; m.since = -1; return false; }
    if (m.left > 0) {
      // (On the way the beam keeps its end: what is in the hand changes only when the picture rests again.)
      const t = Math.min(dt, m.left), x = c.tx, y = c.ty, q = SLIDE[this.host.touch ? 'touch' : 'mouse'];
      c.lookAt(x + m.x * t, y + m.y * t);
      c.x += c.tx - x; c.y += c.ty - y;
      m.left = m.left - t < 1e-6 ? 0 : m.left - t;
      if (m.left === 0) m.next = now + q.rest;
      return true;
    }
    // (Half a pixel is no movement: a picture that comes to rest does so for ever.)
    if (Math.abs(h.seen.l - c.left) * c.k > 0.5 || Math.abs(h.seen.t - c.top) * c.k > 0.5 || Math.abs(h.seen.k / c.k - 1) > 0.001) { h.again(h.x, h.y); return true; }
    const { w, h: tall } = this.host.size(), v = this.room(), touch = this.host.touch, q = SLIDE[touch ? 'touch' : 'mouse'], at = (d: number): number => Number(d < q.edge);
    // (The thing floats above a finger, which cannot go further down than the glass does; and under the bar at the top it only passes.)
    const dx = at(w - v.r - a.x) - at(a.x - v.l), dy = at(tall - v.b - Math.max(a.y, h.y)) - (touch && a.y < v.t ? 0 : at(a.y - v.t));
    if (!dx && !dy) { h.ready = true; m.since = -1; return false; }
    if (!h.ready) return false;
    if (m.since < 0) m.since = now;
    if (now - m.since < q.wait || now < m.next) return false;
    this.before ??= { x: c.tx, y: c.ty, k: c.tk, view: this.view, rx: this.rig.x, ry: this.rig.y };
    m.x = (dx * q.steps * GRID) / q.go; m.y = (dy * q.steps * GRID) / q.go; m.left = q.go;
    if (this.view !== 'free') { this.view = 'free'; this.host.changed(); }
    return true;
  }
  /** Let go: the picture goes back to where the player had it, unless what has just been built would then be out of sight. */
  private slideBack(made: JointKey | null): void {
    const b = this.before, c = this.cam;
    this.before = null;
    // (Zoomed in the meantime: then that is what they want.)
    if (!b || Math.abs(c.tk / b.k - 1) > 0.01) return;
    const x = b.x + this.rig.x - b.rx, y = b.y + this.rig.y - b.ry, { w, h } = this.host.size(), v = this.host.view();
    if (made !== null) {
      const px = (worldX(this.rig, made) - x) * b.k + w / 2, py = (worldY(this.rig, made) - y) * b.k + h / 2;
      if (px < v.l || px > w - v.r || py < (this.host.small() ? 50 : v.t) || py > h - v.b) return;
    }
    this.view = b.view;
    c.lookAt(x, y, b.k);
    this.host.changed();
  }

  /** What is worked out in the background: where the guns will be, the way to the stops, how the rig settles, and what it can reach. True if the picture changed. */
  private rehearse(now: number): boolean {
    const m = this.model, held = this.ptr.drag !== null;
    if (this.live) this.wantRun = 0;
    if (this.wantRun > 0 && now >= this.wantRun && (!this.track.busy || this.ranBuilt !== m.built)) {
      this.wantRun = 0;
      this.ran = m.fight;
      this.track.start(this.state, this.seat, m.plan(), this.ranBuilt !== m.built);
      this.ranBuilt = m.built;
    }
    if (!this.track.busy) {
      // When there is nothing more urgent: what the rig does as soon as it is let down.
      if (this.wantRun === 0 && this.restBuilt !== m.built) { this.restBuilt = m.built; this.rest.start(this.state, this.seat, { ...m.plan(), orders: [], stops: [] }, true, 150); }
      if (this.rest.busy) return this.rest.work(held ? 3 : 6);
      if (this.live) return false;
      // Then the way, unless a hand is aiming or building: it would be another one a moment later. The new way is rehearsed in its turn.
      if (this.finding) { if (held && this.stops.held === null) return false; if (!this.stops.way.work(now, held || this.head.playing ? 5 : this.share)) return false; this.refresh(); return true; }
      if (held || (this.stops.reach.points && this.reachOf === m.built) || (!this.pointing && this.threat() === null)) return false;
      if (!this.stops.reach.work(5)) return false;
      this.reachOf = m.built;
      if (this.view === 'route' && !this.owned && m.stops.length === 0) this.showRoute();
      return true;
    }
    const done = this.track.work(held || this.head.playing ? 5 : this.share);
    if (done) {
      this.pathKey = '';
      if (this.ran !== m.fight && this.wantRun === 0) this.wantRun = now;
      const e = this.track.end(), t = this.threat();
      if (e) this.ending = { fate: this.fateAt(e, e.lost), got: t ? progress(t, this.placeAt(this.ground), this.placeAt(e)) : 0 };
      if (this.reframe && !this.owned && !held && !this.head.shown && this.item) { this.reframe = this.thinking; this.showAim(); }
    }
    return done;
  }
  private reachOf = -1;

  /** Jacks under the wheels (or the feet) that hang in the air while the rig is being worked on. */
  private supports(): { x: number; y0: number; y1: number }[] {
    const t = groundOf(this.state), rig = this.rig;
    const wheels = rig.parts.filter(p => isWheel(p.kind)).map(p => ({ x: worldX(rig, p.at), y: worldY(rig, p.at) + this.high + PARTS[partIndex(p.kind)]!.r }));
    const feet = wheels.length > 1 ? wheels : [...wheels, ...[-2, 2].map(x => ({ x: rig.x + x * GRID, y: this.ground.y + CRADLE + 3 }))];
    return feet.flatMap(({ x, y }) => { const g = surfaceBelow(t, x, y); return g - y > 2.5 && g - y < 260 ? [{ x, y0: y, y1: g }] : []; });
  }

  /** What the rig does by itself when the battle starts: nothing to speak of, or it falls over, folds or rolls away; and what would help. */
  settling(): { x: number; y: number; tilt: number; text: string; bad: boolean; folds?: true } | null {
    const e = this.restBuilt === this.model.built ? this.rest.end() : null;
    if (!e) return null;
    const dx = e.x - this.ground.x, dy = e.y - this.ground.y, lean = Math.abs(e.tilt), low = this.body().low, sinks = dy > low / 3;
    const say = (text: string): { x: number; y: number; tilt: number; text: string; bad: boolean } => ({ ...e, text, bad: true });
    // (What folds up has another shape then: no outline of it can be shown, only where it stands.)
    const folds = (text: string): { x: number; y: number; tilt: number; text: string; bad: boolean; folds: true } => ({ ...this.ground, tilt: 0, text, bad: true, folds: true });
    const { feet, fault } = this.stand();
    // (On level ground a leg may stand still at first: it folds as soon as the rig moves.)
    if (fault === 'legs') return folds('The legs will fold: brace them crosswise');
    // (A rig that sits down or leans over as one piece comes down, too, but nothing folds.)
    const gone = this.rest.bent(feet) > FOLDED || e.lost === 'broken';
    if (gone || lean > LEANS || (sinks && lean <= 6)) {
      if (fault === 'cable') return folds('Cables cannot carry it: stand it on timber or steel');
      if (lean >= 60) return say('Falls over as soon as the battle starts. Give it a wider stand');
      if (lean > LEANS) return say(`Will lean ${lean}° at the start: give it a wider stand, or build it level`);
      return folds(!gone ? 'Will sink down at the start: give it more to stand on' : 'Will fold up at the start: brace it crosswise');
    }
    if (Math.abs(dx) > 70) return say(`Slides ${distanceText(Math.abs(dx))} to the ${dx > 0 ? 'right' : 'left'} at the start. Brace would hold it.`);
    return this.high === 0 && (Math.abs(dx) + Math.abs(dy) > 9 || lean > 6) ? { ...e, text: lean > 6 ? `settles like this, leaning ${lean}°` : 'settles like this', bad: false } : null;
  }
  /** What the rig stands on, and what is wrong with it: beams without a brace, or nothing but cables. Null: all is well, or it stands on its own wheels. */
  private stand(): { feet: readonly JointKey[]; fault: 'legs' | 'cable' | null } {
    if (this.footing) return this.footing;
    const t = groundOf(this.state), { feet, cables } = sits((x, y) => solidAt(t, x, y), this.ground.x, this.ground.y) ? { feet: [], cables: false } : legsOf(this.rig);
    return this.footing = { feet, fault: cables ? 'cable' : braced(this.rig, feet) ? null : 'legs' };
  }
  /** The end of a beam that nothing else holds: it swings down. (A cable hangs anyway.) */
  private loose(): JointKey | null {
    const n = new Map<JointKey, number>(), ring = new Set(cradleKeys());
    for (const b of this.rig.beams) for (const k of [b.a, b.b]) n.set(k, (n.get(k) ?? 0) + 1);
    for (const b of this.rig.beams) if (b.mat !== 'cable') for (const k of [b.a, b.b]) if (n.get(k) === 1 && !ring.has(k)) return k;
    return null;
  }

  /** The others as far as they are known, the nearest first. */
  targets(): Target[] { return this.others(false); }
  /** `mates`: those of the own team, who are no targets. */
  private others(mates: boolean): Target[] {
    return whereabouts(this.state, this.seat).filter(k => allied(this.state, this.seat, k.seat) === mates).map(k => ({ ...k, name: this.host.nameOf(k.seat) }))
      .sort((a, b) => Math.hypot(a.x - this.rig.x, a.y - this.rig.y) - Math.hypot(b.x - this.rig.x, b.y - this.rig.y));
  }

  threat(): Threat | null { const [x0, , x1] = this.box(); return threatOf(this.state.ruin, x0, x1, this.ground.y + this.body().low); }

  private placeAt(p: { x: number; y: number }): Place { const [x0, , x1] = this.box(), dx = p.x - this.rig.x; return { x0: x0 + dx, x1: x1 + dx, bottom: p.y + this.body().low }; }
  private fateAt(p: { x: number; y: number }, lost: 'fell' | 'broken' | null = null): Fate {
    const t = groundOf(this.state);
    return fateOf(this.state.ruin, this.placeAt(p), lost, (x, y) => { const g = surfaceBelow(t, x, y - 12); return g < 0 || g - y > 170; });
  }

  /** The warning over the picture: where the rig stands, what the plan makes of it, and what would help. */
  warning(): Warning | null {
    const t = this.threat(), moves = this.model.moves.length > 0;
    return warningOf(t, moves ? this.ending?.fate ?? null : null, this.ending?.got ?? 0, moves, t && !this.live ? adviceFor(this.state.ruin, t, this.stops.reach.points, this.host.touch ? 'Tap' : 'Click') : '');
  }

  /** A tap on the picture sends the rig there: always so from afar, where nothing can be built, unless something is chosen. */
  get moving(): boolean { return this.tool !== 'cut' && (this.view === 'route' || (!this.closeUp && this.sel === null && this.order === null && this.armed === null)); }
  /** The way to the stops is still being worked out. */
  get finding(): boolean { return !this.live && this.stops.way.stale; }
  get thinking(): boolean { return this.wantRun > 0 || this.track.busy || this.finding; }

  part(at: JointKey): Rig['parts'][number] | undefined { return this.rig.parts.find(p => p.at === at); }
  beam(a: JointKey, b: JointKey): Rig['beams'][number] | undefined { return this.rig.beams.find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a)); }
  get item(): OrderItem | null { return this.model.get(this.order); }

  // --- changes ------------------------------------------------------------------------------------

  /** What is built on one side appears on the other, too. */
  mirror = false;
  /** What a change comes to, with its mirror image if that is wanted and possible. */
  private offer(ops: BuildOp[]): Offer {
    const one = this.model.quote(...ops);
    if (!one.ok) return { ops, cost: 0, no: one, twin: null, only: null, rig: null };
    const last = ops[ops.length - 1]!;
    // (The rules let a computer player do that.)
    if (last.t === 'beam' && alongOne(this.model.rig, last.a, last.b)) return { ops, cost: 0, no: { ok: false, code: 'ALONG', message: 'Both ends would be on the same beam.' }, twin: null, only: null, rig: null };
    const more = this.mirror ? mirrorOf(one.rig, last, this.model.rig) : { ops: [], only: null };
    const both = more.ops.length ? this.model.quote(...ops, ...more.ops) : null;
    if (both?.ok) return { ops: [...ops, ...more.ops], cost: both.cost, no: null, twin: more.ops[more.ops.length - 1]!, only: null, rig: both.rig };
    return { ops, cost: one.cost, no: null, twin: null, only: both && both.code !== 'SAME' ? both.message : more.only, rig: one.rig };
  }
  /** One change of the hand, with everything that belongs to it: one step for undo. */
  private make(ops: BuildOp[]): boolean {
    if (!this.host.mayEdit()) return false;
    const o = this.offer(ops);
    if (o.no) { this.no(o.no.message); return false; }
    if (!this.build(...o.ops)) return false;
    if (o.only) this.host.say(`This side only. ${o.only}`);
    return true;
  }

  /** One step on something that is there: another material, or off with it. On both sides, if that is wanted and both are the same. */
  alter(op: BuildOp): boolean { return this.make([op]); }
  /** What `alter` would cost (below 0: money back), and for how many sides; null: not possible. */
  priceOf(op: BuildOp): { cost: number; both: boolean; only: boolean } | null { const o = this.offer([op]); return o.no ? null : { cost: o.cost, both: o.twin !== null, only: o.only !== null }; }

  /** Exactly these steps. True if it was done; else the player is told why not. */
  build(...ops: BuildOp[]): boolean {
    if (!this.host.mayEdit()) return false;
    const r = this.model.change(...ops);
    if (!r.ok) { this.no(r.message); return false; }
    const op = ops.find(o => o.t !== 'split' && o.t !== 'unpart') ?? ops[0];
    if (op) this.host.sound(op.t === 'beam' ? op.mat : op.t === 'cut' || op.t === 'unpart' ? 'remove' : 'part');
    if (r.dropped) this.host.say(r.dropped === 1 ? 'Its order was removed too' : `Its ${r.dropped} orders were removed too`);
    this.after();
    return true;
  }

  private no(text: string): void { this.host.say(text); this.host.sound('refused'); }
  private after(): void { this.refresh(); this.host.changed(); }

  undo(): void { if (!this.dropped() && this.host.mayEdit() && this.model.undo()) this.travelled(); }
  redo(): void { if (!this.dropped() && this.host.mayEdit() && this.model.redo()) this.travelled(); }
  /** With something in the hand undo and redo only take that away: it was made for the rig as it is. */
  private dropped(): boolean {
    const { version } = this.model, placing = this.placing;
    if (this.ptr.drag) this.ptr.cancel();
    // (A flag, a bar or a wait that was being pulled is back where it was by that alone.)
    const held = placing || this.model.version !== version;
    if (held) this.host.changed();
    return held;
  }
  private travelled(): void {
    this.armed = null;
    this.card = false;
    this.after();
  }

  /** What it takes to mend everything and to put back what the last battle cost. */
  repair(): Repair {
    if (this.fixing?.built !== this.model.built) {
      const had = this.host.had();
      // What the player has taken off since then is not lost.
      const gone = new Set(this.model.build.flatMap(o => (o.t === 'cut' || o.t === 'split' ? [`${Math.min(o.a, o.b)}:${Math.max(o.a, o.b)}`] : o.t === 'unpart' ? [`p${o.at}`] : [])));
      const want = had && { ...had, beams: had.beams.filter(b => !gone.has(`${Math.min(b.a, b.b)}:${Math.max(b.a, b.b)}`)), parts: had.parts.filter(p => !gone.has(`p${p.at}`)) };
      this.fixing = { built: this.model.built, r: repairOps(want, this.rig, buildRules(this.state)) };
    }
    return this.fixing.r;
  }

  /** Mends and rebuilds in one step. */
  repairAll(): void {
    const { ops, missing } = this.repair();
    if (!ops.length || !this.build(...ops)) return;
    const worn = this.rig.beams.some(b => b.wear > 0) || this.rig.parts.some(p => p.wear > 0);
    this.host.say(missing ? `As far as the money goes: ${missing} ${missing === 1 ? 'piece is' : 'pieces are'} still missing` : worn ? 'Mended as far as the money goes' : 'The rig is whole again');
  }

  removeSelected(): void {
    if (this.order !== null) this.removeOrder(this.order);
    else if (this.sel?.t === 'stop') { this.stops.remove(this.sel.id); this.after(); }
    else if (this.sel?.t === 'beam') this.alter({ t: 'cut', a: this.sel.a, b: this.sel.b });
    else if (this.sel?.t === 'part') this.alter({ t: 'unpart', at: this.sel.at });
  }

  pickTool(tool: Tool): void {
    this.host.builds?.();
    this.tool = tool;
    if (tool !== 'cut' && isMaterial(tool)) {
      this.mat = tool;
      // Keys and tiles also swap the beam that is selected.
      const s = this.sel;
      if (s?.t === 'beam' && this.card && this.beam(s.a, s.b)?.mat !== tool) { this.alter({ t: 'beam', a: s.a, b: s.b, mat: tool }); return; }
    } else this.armed = null;
    if (this.armed !== null && this.hoverAt) this.point(this.hoverAt.x, this.hoverAt.y);
    this.clear();
    if (!this.closeUp) this.showRig();
    this.host.changed();
  }

  clear(): void { this.reframe = false; this.sel = null; this.order = null; this.card = false; if (this.view === 'aim' && !this.owned) this.showRig(); }

  /** Which way a new part points: toward the nearest rig that is no friend, by its kind. */
  facingFor(kind: PartId): number {
    let near = Infinity;
    let right = this.rig.x < (this.state.ruin.next.left + this.state.ruin.next.right) / 2;
    for (const o of whereabouts(this.state, this.seat)) {
      if (allied(this.state, this.seat, o.seat)) continue;
      const d = Math.abs(o.x - this.rig.x);
      if (d < near) { near = d; right = o.x > this.rig.x; }
    }
    const up = kind === 'railgun' ? 10 : kind === 'thruster' || kind === 'flak' || kind === 'repair' ? 90 : kind === 'mortar' || kind === 'howitzer' ? 58 : isWheel(kind) ? 0 : 40;
    return right ? up : 180 - up;
  }

  // --- orders -------------------------------------------------------------------------------------

  /** A new order of a kind near a tick; null (and a word to the player) if there is no room. */
  addOrder(kind: OrderKind, lane: LaneId, want: number, tag: string | null = null): number | null {
    if (!this.host.mayEdit()) return null;
    const part = lane.startsWith('p') ? Number(lane.slice(1)) : null;
    this.land();
    const right = Math.abs(turnBetween(0, this.facingFor('cannon'))) < 90;
    const chosen = this.order;
    // (Refused: what was selected stays selected, and its bar where it is.)
    const keep = (): null => { this.order = chosen; this.host.changed(); return null; };
    const last = [...this.model.items].filter(i => laneOf(i.o) === lane && i.o.t === kind).sort((a, b) => a.o.at - b.o.at).at(-1)?.o as { angle?: number } | undefined;
    const make = (at: number): Order => {
      switch (kind) {
        case 'brace': return { t: 'brace', at, len: STEP };
        case 'guard': return { t: 'guard', at, len: STEP, part: part! };
        case 'overcharge': return { t: 'overcharge', at, angle: last?.angle ?? (right ? 10 : 170) };
        case 'fire': return this.shotFor(part!, at);
      }
    };
    const probe = make(0);
    const long = 'len' in probe;
    const blocks = blocksOf(this.model.items, groupOf(probe), this.rig);
    const at = fitStart(blocks, want, long ? STEP : busyOf(probe, this.rig), STEP, long);
    if (at === null) {
      this.host.say(kind === 'fire' ? 'No room: it is still reloading' : kind === 'overcharge' ? 'Only once in a battle' : 'No room here');
      return keep();
    }
    const r = this.model.add(make(at), tag);
    if (!r.ok) { this.no(r.message); return keep(); }
    this.host.sound('order');
    return r.value;
  }

  /** A shot for every gun that is loaded at `at`, each with the aim it had last. One step for undo. */
  fireAll(at: number): number {
    if (!this.host.mayEdit()) return 0;
    const guns = loadedAt(this.model.items, this.rig, at);
    const all = this.rig.parts.filter(p => isWeapon(p.kind)).length;
    if (!guns.length) { this.host.say(`Every weapon is still reloading at ${seconds(at)} s`); return 0; }
    const r = this.model.setItems([...this.model.items, ...guns.map(g => this.model.item(this.shotFor(g, at)))]);
    if (!r.ok) { this.no(r.message); return 0; }
    this.host.say(guns.length === all ? `All ${all} fire at ${seconds(at)} s` : `${guns.length} of ${all} fire at ${seconds(at)} s, the others are reloading`);
    // One drag then aims all of a kind.
    this.together = this.together === 'all' ? 'all' : guns.some(g => this.kin(g).length > 1) ? 'kind' : false;
    this.host.sound('order');
    this.after();
    return guns.length;
  }

  /** The aim of another gun of the same kind, corrected for the other place on the rig. */
  private borrowed(gun: JointKey, at: number): Extract<Order, { t: 'fire' }> | undefined {
    const kind = this.part(gun)!.kind, all = this.model.items.map(i => i.o).filter((o): o is Extract<Order, { t: 'fire' }> => o.t === 'fire' && this.part(o.part)?.kind === kind);
    const o = all.find(q => q === this.item?.o) ?? all.sort((a, b) => a.at - b.at).at(-1);
    return o && { ...o, ...this.alike(o, gun, at) };
  }

  /** Where a shot comes down, or null. */
  private endOf(gun: JointKey, at: number, angle: number, power: number, fuse?: number): number | null {
    const p = aimPath(this.state, this.seat, this.model.plan(), { part: gun, at, angle, power, ...(fuse ? { fuse } : {}) }, this.gunRun(gun, angle, at))?.points;
    return p ? p[p.length - 2]! : null;
  }
  private alike(o: Extract<Order, { t: 'fire' }>, gun: JointKey, at: number): { angle: number; power: number } {
    const spot = this.endOf(o.part, o.at, o.angle, o.power, o.fuse), fuse = this.splits(gun) ? o.fuse ?? 75 : undefined;
    return { angle: o.angle, power: spot === null ? o.power : sameSpot(p => this.endOf(gun, at, o.angle, p, fuse), o.power, spot, worldX(this.rig, gun)) };
  }

  /** Guns of the same kind as this one, itself included. */
  kin(gun: JointKey): JointKey[] { const k = this.part(gun)?.kind; return this.rig.parts.filter(p => p.kind === k).map(p => p.at); }
  private get weapons(): JointKey[] { return this.rig.parts.filter(p => isWeapon(p.kind)).map(p => p.at); }
  /** The shots of the others that go off together with this one. */
  private mates(it: OrderItem): OrderItem[] {
    const o = it.o;
    if (!this.together || o.t !== 'fire') return [];
    const kin = this.together === 'all' ? this.weapons : this.kin(o.part);
    return this.model.items.filter(i => i.id !== it.id && i.o.t === 'fire' && kin.includes(i.o.part) && Math.abs(i.o.at - o.at) < STEP);
  }

  /** How many shots are aimed at once with the selected one, itself included. */
  aimedTogether(): number { return this.item ? this.mates(this.item).length + 1 : 0; }

  /** Every gun of the kind, or every gun there is, fires with this one, at the same spot as near as it can, and is aimed with it from now on. */
  setTogether(on: false | 'kind' | 'all'): void {
    this.together = on;
    const it = this.item, o = it?.o;
    if (!on || !it || o?.t !== 'fire' || !this.host.mayEdit()) { this.host.changed(); return; }
    const have = this.mates(it).map(i => (i.o as { part: JointKey }).part);
    const { fuse, ...bare } = o, those = on === 'all' ? this.weapons : this.kin(o.part);
    const add = those.filter(g => g !== o.part && !have.includes(g) && loadedAt(this.model.items, this.rig, o.at).includes(g));
    this.model.seal();
    const r = this.model.setItems([...this.model.items, ...add.map(g => this.model.item({ ...bare, part: g, angle: this.within(g, o.angle), ...(this.splits(g) ? { fuse: fuse ?? 75 } : {}) }))], 'together');
    if (!r.ok) { this.no(r.message); return; }
    this.align('together');
    this.model.seal();
    const n = this.mates(it).length + 1, all = those.length;
    this.host.say(n === all ? `All ${all} are aimed together` : `${n} of ${all} are aimed together, the others are reloading`);
    this.host.sound('order');
    this.after();
  }

  /** The angle nearest to this one that the gun can take as it is bolted on now. */
  private within(gun: JointKey, angle: number): number { const p = this.part(gun)!; return inArc(angle, p.facing, PARTS[partIndex(p.kind)]!.arc); }

  /** The other guns' shots to the spot of the selected one. */
  private align(tag: string | null): void {
    const it = this.item, o = it?.o;
    if (!it || o?.t !== 'fire') return;
    const list = this.mates(it).map(m => ({ it: m, ...this.alike(o, (m.o as { part: JointKey }).part, m.o.at) }));
    if (list.length) this.aimMany(list, tag, this.model.build);
  }

  /** The same shot again and again until the battle is over, as fast as the gun loads. */
  repeatShot(): void {
    const it = this.item;
    if (it?.o.t !== 'fire' || !this.host.mayEdit()) return;
    const add: OrderItem[] = [];
    for (const m of [it, ...this.mates(it)]) {
      const o = m.o as Extract<Order, { t: 'fire' }>, reload = busyOf(o, this.rig);
      for (let t = Math.ceil((o.at + reload) / STEP) * STEP; t <= COMBAT_TICKS - STEP;) {
        if (!loadedAt([...this.model.items, ...add], this.rig, t).includes(o.part)) { t += STEP; continue; }
        add.push(this.model.item({ ...o, at: t }));
        t += Math.ceil(reload / STEP) * STEP;
      }
    }
    if (!add.length) { this.host.say('No room for another shot after this one'); return; }
    const r = this.model.setItems([...this.model.items, ...add]);
    if (!r.ok) { this.no(r.message); return; }
    this.host.say(`${add.length} more ${add.length === 1 ? 'shot' : 'shots'} like this one`);
    this.host.sound('order');
    this.after();
  }

  /** A shot like this gun's last one before `at`, or else its first, or else the way it points. */
  private shotFor(gun: JointKey, at: number): Order {
    const shots = this.model.items.map(i => i.o).filter((o): o is Extract<Order, { t: 'fire' }> => o.t === 'fire' && o.part === gun).sort((a, b) => a.at - b.at);
    const like = shots.filter(o => o.at <= at).at(-1) ?? shots[0] ?? this.borrowed(gun, at);
    const o = { t: 'fire' as const, at, part: gun, angle: like?.angle ?? this.part(gun)!.facing, power: like?.power ?? 70 };
    const fuse = like?.fuse ?? (this.splits(gun) ? 75 : 0);
    return fuse > 0 ? { ...o, fuse } : o;
  }

  /** Shells of this gun split when their fuse runs out. */
  splits(at: JointKey): boolean {
    const p = this.part(at);
    const shell = p && PARTS[partIndex(p.kind)]!.shell;
    return !!shell && SHELLS[shellIndex(shell)]!.split > 0;
  }

  /** `frame`: it may come into the picture, unless the player has set that. Not while a bar is dragged. */
  selectOrder(id: number, card = true, frame = true): void {
    const it = this.model.get(id);
    if (!it) return;
    this.land();
    this.order = id;
    this.card = card;
    this.armed = null;
    this.lane = laneOf(it.o);
    this.sel = 'part' in it.o ? { t: 'part', at: it.o.part } : { t: 'core' };
    if (frame) this.frame();
  }

  /** Brings what has been chosen into the picture, unless the player has moved or zoomed it in this round. */
  frame(): void { if (this.owned) return; this.showAim(); this.reframe = this.thinking; }
  /** Where it all goes is only known when the run is done: then once more. */
  private reframe = false;

  changeOrder(patch: Partial<Record<'at' | 'len' | 'angle' | 'power' | 'fuse', number>>, tag: string | null = null): boolean {
    const it = this.item;
    if (!it || !this.host.mayEdit()) return false;
    if ((patch.angle !== undefined || patch.power !== undefined) && it.o.t === 'fire') {
      const mates = this.mates(it).length > 0, t = mates ? tag ?? 'all' : tag;
      if (mates) this.model.seal();
      const ok = this.aimMany([{ it, angle: patch.angle ?? it.o.angle, power: patch.power ?? it.o.power }], t, this.model.build);
      if (mates) { this.align(t); this.model.seal(); }
      return ok;
    }
    const r = this.model.replace(it.id, { ...it.o, ...patch } as Order, tag);
    if (!r.ok) { this.no(r.message); return false; }
    this.after();
    return true;
  }

  removeOrder(id: number): void {
    if (!this.host.mayEdit()) return;
    this.model.remove(id);
    this.host.sound('remove');
    this.order = null;
    this.card = false;
    if (this.view === 'aim' && !this.owned) this.showRig();
    this.after();
  }

  /**
   * Aims shots, one or several at once. A gun turns only so far around the way it is bolted on, but turning the
   * mount costs nothing: if all its shots still fit, that is done by itself. `base`: the building before the drag.
   */
  private aimMany(list: readonly { it: OrderItem; angle: number; power: number }[], tag: string | null, base: readonly BuildOp[]): boolean {
    let build = base;
    const next = new Map<number, Order>();
    for (const { it, angle: want, power } of list) {
      const o = it.o as Extract<Order, { t: 'fire' }>;
      const before = this.mountBefore(base, o.part), kind = this.part(o.part)!.kind, arc = PARTS[partIndex(kind)]!.arc;
      const others = this.model.items.filter(i => i.id !== it.id && i.o.t === 'fire' && i.o.part === o.part).map(i => (i.o as { angle: number }).angle);
      let angle = want;
      if (inArc(angle, before, arc) !== angle) {
        // As little further round as it takes.
        const facing = wholeAngle(angle - Math.sign(turnBetween(before, angle)) * arc);
        if (others.every(q => inArc(q, facing, arc) === q)) build = [...build, { t: 'part', at: o.part, kind, facing }];
        else { angle = inArc(angle, before, arc); this.stuck = true; }
      }
      next.set(it.id, { ...o, angle, power });
    }
    const r = this.model.set(build, this.model.items.map(i => (next.has(i.id) ? { id: i.id, o: next.get(i.id)! } : i)), tag);
    if (!r.ok) { this.no(r.message); return false; }
    this.after();
    return true;
  }
  /** The gun is held back by where its other shots go. */
  private stuck = false;
  private mountBefore(base: readonly BuildOp[], at: JointKey): number {
    if (base === this.model.build) return this.part(at)!.facing;
    for (let i = base.length - 1; i >= 0; i--) { const op = base[i]!; if (op.t === 'part' && op.at === at) return op.facing; }
    return this.state.rigs[this.seat]!.parts.find(p => p.at === at)?.facing ?? this.part(at)!.facing;
  }

  // --- aiming -------------------------------------------------------------------------------------

  /** What the handle on the screen turns: the selected order, or the selected gun or dome. */
  aimTarget(): AimTarget | null {
    if (!this.host.mayEdit()) return null;
    const o = this.item?.o;
    if (o && 'angle' in o) return { part: o.t === 'fire' ? o.part : null, item: this.item, angle: o.angle, power: 'power' in o ? o.power : 100, fixed: !('power' in o) };
    if (o) return null;
    if (this.sel?.t !== 'part') return null;
    const p = this.part(this.sel.at);
    // (Off the ground it is not where it will fire from.)
    if (!p || ((this.live || this.high > 0) && isWeapon(p.kind))) return null;
    if (isWeapon(p.kind)) return { part: p.at, item: null, angle: p.facing, power: 70, fixed: false };
    return p.kind === 'dome' ? { part: p.at, item: null, angle: p.facing, power: 100, fixed: true } : null;
  }

  /** Where the handle is on the screen, if something is being aimed. */
  get handle(): { x: number; y: number } | null { const t = this.aimTarget(); return t ? handleOf(this.shape(t), this.sizes) : null; }

  private shape(t: AimTarget): AimShape {
    const k = t.part;
    const p = this.placeOf(k);
    return { x: this.cam.toScreenX(p.x), y: this.cam.toScreenY(p.y), angle: t.angle, power: t.power, fixed: t.fixed };
  }

  /** Where a part (null: the Core) is in the picture: at the moment the playhead shows. */
  placeOf(k: JointKey | null): { x: number; y: number } {
    const at = this.head.shown ? this.track.place(k, this.head.at) : null;
    return at ?? (k === null ? this.rig : { x: worldX(this.rig, k), y: worldY(this.rig, k) });
  }
  get film(): { film: Film; old: boolean } | null { return this.track.film(this.head.at); }

  private computePath(t: AimTarget): void {
    const o = t.item?.o;
    const at = o?.at ?? 0;
    const run = this.track.upTo(at);
    const key = `${this.model.built}|${o ? JSON.stringify(o) : `${t.part}:${t.angle}`}|${run ? `${run.ticks >= at ? 'y' : run.ticks}` : 'n'}|${this.ran}`;
    if (key === this.pathKey) return;
    this.pathKey = key;
    this.path = null;
    this.miss = null;
    this.guards = [];
    this.friend = null;
    this.pathSplit = -1;
    this.pathAngle = t.angle;
    if (t.part !== null && (!o || o.t === 'fire')) {
      const p = this.part(t.part);
      if (!p || !isWeapon(p.kind)) return;
      const fuse = o && 'fuse' in o ? o.fuse : undefined;
      const from = this.gunRun(t.part, p.facing, at), aim = { part: t.part, angle: t.angle, power: t.power, ...(fuse ? { fuse } : {}) };
      const s = aimPath(this.state, this.seat, this.model.plan(), { ...aim, at }, from);
      if (s) {
        // Fired a quarter of a second earlier or later it goes elsewhere if the rig is moving then; and the longer the
        // battle has gone on, the more has happened to it.
        if (from && !this.aiming) {
          const off = [-15, 15].map((d) => { const q = aimPath(this.state, this.seat, null, { ...aim, at: Math.max(0, at + d) }, from)?.points; return q ? Math.hypot(q[q.length - 2]! - s.points[s.points.length - 2]!, q[q.length - 1]! - s.points[s.points.length - 1]!) : 0; });
          this.spread = Math.min(400, Math.max(...off) + (at / 60) * 2.5);
        } else if (!from) this.spread = 0;
        this.arrive = (at + s.points.length / 2) / 60; this.path = s.points; this.pathSplit = s.splitAt; this.pathAngle = s.angle; const a = throwOf(p.kind, this.state.wind, gravityOf(this.state))!; this.miss = missOf(s.points, this.targets(), s.splitAt < 0 ? { ticks: 1, ax: a.ax, ay: a.ay, solid: (x, y): boolean => solidAt(groundOf(this.state), x, y) } : null);
        const m = this.miss, row = SHELLS[shellIndex(PARTS[partIndex(p.kind)]!.shell!)]!;
        this.friend = strikesMate(s.points, this.others(true), row.blastR);
        if (m?.hit && m.now) this.guards = guardsOn(s.points, m.x, m.y, p.kind, this.targets().filter(q => q.now).map(q => ({ seat: q.seat, name: q.name, rig: this.state.rigs[q.seat]! })));
        if (from && !this.aiming && o) this.spread = Math.min(400, this.spread + this.groundLoss(t.part, at, s.points));
      }
    } else if (o?.t === 'overcharge') {
      const c = this.track.place(null, at) ?? this.rig;
      this.path = shellPath(groundOf(this.state), this.state.wind, gravityOf(this.state), shellIndex('surge'), c.x, c.y, t.angle, 100).points;
    }
  }

  /** How much further off a shot may come down because the plan's own shots before it take ground away. */
  private groundLoss(gun: JointKey, at: number, path: readonly number[]): number {
    const m = this.miss, n = path.length, real = this.track.flown(gun, at);
    let off = 0;
    if (real) {
      // If both strike the same rig, it does not matter where they would have gone on to.
      const both = m?.hit && missOf(real, this.targets().filter(q => q.seat === m.seat))?.hit;
      if (!both) off = Math.hypot(real[real.length - 2]! - path[n - 2]!, real[real.length - 1]! - path[n - 1]!);
      if (off < 15) off = 0;
    }
    // The rehearsal has nobody else in it: a hole under somebody lets them sink.
    let sink = 0;
    if (m) for (const { o } of this.model.items) {
      if (o.t !== 'fire' || o.at >= at) continue;
      const q = this.track.flown(o.part, o.at), kind = this.part(o.part)?.kind;
      // (What strikes the rig itself digs no hole under it.)
      if (!q || !kind || missOf(q, this.targets().filter(k => k.seat === m.seat))?.hit) continue;
      const dy = q[q.length - 1]! - m.y;
      if (Math.abs(q[q.length - 2]! - m.x) < STRIKE + 20 && dy > -20 && dy < 160) sink += SHELLS[shellIndex(PARTS[partIndex(kind)]!.shell!)]!.carveR;
    }
    return off + Math.min(120, sink);
  }

  /** The run that says where a gun will be, with the gun mounted this way. */
  private gunRun(gun: JointKey, facing: number, at: number): ReturnType<MotionTrack['upTo']> {
    const run = this.track.upTo(at), kind = this.part(gun)?.kind;
    return run && run.rig.parts.some(q => q.at === gun && q.kind === kind) ? { ...run, rig: { ...run.rig, parts: run.rig.parts.map(q => (q.at === gun ? { ...q, facing } : q)) } } : null;
  }

  /** What the path comes to, in words that promise no more than is known. */
  private words(): string { return this.friend ? `hits your team-mate ${this.friend}!` : this.miss ? aimWords(this.miss, this.arrive, this.spread, this.guards) : ''; }

  /** The cross at the end of the path of a shot, on the screen; null if there is none to pull. */
  crossAt(t: AimTarget): { x: number; y: number } | null {
    const p = this.path;
    return t.fixed || t.part === null || !p || p.length < 4 ? null : { x: this.cam.toScreenX(p[p.length - 2]!), y: this.cam.toScreenY(p[p.length - 1]!) };
  }
  /** The aim that brings the shell to a point of the screen, as near to the aim there is as possible; null: nothing does. */
  private aimAt(t: AimTarget, x: number, y: number): { angle: number; power: number } | null {
    const p = this.path, kind = t.part === null ? undefined : this.part(t.part)?.kind, shot = kind && throwOf(kind, this.state.wind, gravityOf(this.state));
    if (!p || !shot) return null;
    // (The path begins at the muzzle, that far from the middle of the gun.)
    const out = PARTS[partIndex(kind)]!.r + 3, a = (this.pathAngle * Math.PI) / 180;
    return throwAt(shot, this.cam.toWorldX(x) - (p[0]! - Math.cos(a) * out), this.cam.toWorldY(y) - (p[1]! + Math.sin(a) * out), out, t.angle);
  }

  /** `end`: the hand has the cross where the shell comes down, not the handle at the gun. */
  private aimDrag(t: AimTarget, gx: number, gy: number, end = false): Drag {
    const base = this.model.build;
    let id = t.item?.id ?? null;
    const dome = t.fixed && t.part !== null;
    this.aiming = true;
    this.model.seal();
    const free = (): void => { this.aiming = false; this.model.seal(); this.stuck = false; };
    return {
      move: (x, y): void => {
        const now = this.aimTarget() ?? t, s = this.shape(now);
        const a = end ? this.aimAt(now, x - gx, y - gy) : aimOf(x - gx - s.x, y - gy - s.y, this.sizes);
        if (!a) return;
        this.stuck = false;
        if (dome) {
          if (this.part(t.part!)!.facing !== a.angle) { this.model.set([...base, { t: 'part', at: t.part!, kind: 'dome', facing: a.angle }], this.model.items, 'aim'); this.after(); }
          return;
        }
        if (id === null) {
          // Pulling the aim out of a gun without a shot makes one.
          id = this.addOrder('fire', `p${t.part!}`, STEP * 2, 'aim');
          if (id === null) { this.ptr.cancel(); return; }
          this.order = id;
          this.lane = `p${t.part!}`;
        }
        const it = this.model.get(id);
        if (!it) return;
        // (The others follow with the same aim; the exact one is worked out when the hand lets go.)
        if (it.o.t === 'fire') this.aimMany([it, ...this.mates(it)].map(q => ({ it: q, angle: a.angle, power: a.power })), 'aim', base);
        else {
          this.model.replace(id, { ...it.o, angle: a.angle } as Order, 'aim');
          this.after();
        }
        // (A picture that moved now would pull the cross away from under the hand.)
        if (end) { const q = this.aimTarget(); if (q) this.computePath(q); } else this.keepEndInView();
      },
      up: (): void => { if (this.item?.o.t === 'fire') this.align('aim'); free(); this.card = this.order !== null; this.frame(); this.host.changed(); },
      cancel: (): void => { free(); this.host.changed(); },
    };
  }

  private bodyFor: { built: number; mass: number; b: Body } | null = null;
  /** The outline of the rig as built. */
  body(): Body {
    const mass = this.track.mass;
    if (this.bodyFor?.built !== this.model.built || this.bodyFor.mass !== mass) this.bodyFor = { built: this.model.built, mass, b: bodyOf(this.rig, mass) };
    return this.bodyFor.b;
  }

  /** Pulls back when the shell would land outside the picture. The gun keeps its place on the screen. */
  private keepEndInView(): void {
    const t = this.aimTarget();
    if (!t || this.owned) return;
    this.computePath(t);
    const p = this.path;
    // (On a phone the window shows the end.)
    if (!p || p.length < 4 || (this.host.small() && t.part !== null)) return;
    const { w } = this.host.size(), v = this.host.view(), c = this.cam;
    const ex = c.toScreenX(p[p.length - 2]!);
    if (ex < w - v.r - 24 && ex > v.l + 24) return;
    const s = this.shape(t);
    const k = c.tk * 0.965;
    if (k < c.wideK) return;
    const x = this.cam.toWorldX(s.x), y = this.cam.toWorldY(s.y);
    c.lookAt(x - (s.x - w / 2) / k, y - (s.y - this.host.size().h / 2) / k, k);
    c.snap();
  }

  // --- the camera ---------------------------------------------------------------------------------

  private box(): [number, number, number, number] {
    let x0 = this.rig.x - 25, x1 = this.rig.x + 25, y0 = this.rig.y - 25, y1 = this.rig.y + 25;
    for (const b of this.rig.beams) {
      for (const k of [b.a, b.b]) {
        x0 = Math.min(x0, worldX(this.rig, k)); x1 = Math.max(x1, worldX(this.rig, k));
        y0 = Math.min(y0, worldY(this.rig, k)); y1 = Math.max(y1, worldY(this.rig, k));
      }
    }
    return [x0, y0, x1, y1];
  }

  /** The rig's outline on the screen. */
  onScreen(): Box { const [x0, y0, x1, y1] = this.box(), c = this.cam; return { left: c.toScreenX(x0), top: c.toScreenY(y0), right: c.toScreenX(x1), bottom: c.toScreenY(y1) }; }

  showRig(): void {
    this.view = 'rig';
    const [x0, y0, x1, y1] = this.box(), p = this.placeOf(null), dx = p.x - this.rig.x, dy = p.y - this.rig.y;
    // Off the ground: with room under it to build in, as far as it stays near enough for that. (Further down the picture goes along with the hand.)
    const c = this.cam, up = this.hangs ? 24 : 0, room = Math.min(HIGH_STEP, this.highTo, Math.max(0, (c.h - c.padT - c.padB) / (this.host.touch ? 1.3 : 1) - (Math.max(y1, this.rig.y + this.body().low - 20) - y0) - up - 64));
    c.fitBox(x0 + dx, y0 + dy - up, x1 + dx, Math.max(y1, this.rig.y + this.body().low - 20) + dy + room, 32, this.state.mission !== undefined ? (this.host.small() ? 2.7 : 2.8) : this.host.small() ? 3.4 : 5);
  }

  /** A new round: the picture goes to the rig, as near or far as the player had it before. */
  greet(k: number | null): void { this.showRig(); const c = this.cam; if (k !== null) c.lookAt(this.rig.x + (c.padR - c.padL) / 2 / k, this.rig.y - 20 + (c.padB - c.padT) / 2 / k, k); }

  /** While the playhead moves the picture goes along with the rig, unless the player has set it. */
  follow(): void {
    if (this.owned || !this.head.shown || (this.ptr.drag && this.aiming)) return;
    const p = this.placeOf(null), c = this.cam, { w, h } = this.host.size(), v = this.host.view(), x = c.toScreenX(p.x), y = c.toScreenY(p.y);
    const wide = (w - v.l - v.r) * 0.24, tall = (h - v.t - v.b) * 0.26, mx = (v.l + w - v.r) / 2, my = (v.t + h - v.b) / 2;
    if (Math.abs(x - mx) > wide || Math.abs(y - my) > tall) c.lookAt(c.tx + (x - mx - Math.sign(x - mx) * wide * 0.5) / c.k, c.ty + (y - my) / c.k, Math.min(c.tk, this.host.small() ? 1.15 : 1.7));
  }

  /** What is being worked on lies outside the picture: where, and what it is called. */
  astray(): { x: number; y: number; text: string } | null {
    // (While the plan plays, it is the rig that one wants to see.)
    const runs = this.head.playing, o = this.item?.o, gun = runs ? null : this.gun;
    if (!o && !gun && !this.head.shown) return null;
    const p = this.placeOf(gun?.at ?? null), c = this.cam, { w, h } = this.host.size(), v = this.host.view();
    const x = c.toScreenX(p.x), y = c.toScreenY(p.y);
    if (x > v.l - 10 && x < w - v.r + 10 && y > 10 && y < h - v.b + 10) return null;
    return { x, y, text: runs ? 'Follow the rig' : gun ? 'Show the gun' : 'Show the rig' };
  }
  /** The player asks for what is out of the picture. A rig that moves along the plan is then followed until they move the picture themselves. */
  bringIn(): void {
    if (!this.head.playing) { this.showAim(); return; }
    this.owned = false;
    this.showRig();
  }

  showMap(): void {
    this.view = 'map';
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const r of [this.rig, ...whereabouts(this.state, this.seat)]) { x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x); y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y); }
    const n = this.state.ruin.next;
    this.cam.fitBox(Math.min(x0, n.left), y0, Math.max(x1, n.right), y1, 160);
  }

  /** The ground around the rig that it can get to, and its stops: near enough to tell the places apart. */
  showRoute(): void {
    this.view = 'route';
    const small = this.host.small(), b = this.stops.extent(small ? 950 : 1500), fit = (up: number): void => this.cam.fitBox(b.x0, b.y0 - up, b.x1, b.y1, small ? 20 : 60, 1);
    fit(0);
    // (A flag under the overview cannot be pulled, and the overview would move instead: the picture goes down until none lies there.)
    for (let i = 0, up = 0; i < 8; i++) { const d = this.stops.covered(); if (d <= 0) break; up += (2 * d) / this.cam.tk; fit(up); }
    // (Nor can one under a button at the foot of the picture be tapped: then a little to the side, or up.)
    const c = this.cam, x = c.tx, y = c.ty, k = c.tk;
    let least = this.stops.hidden(), at = [x, y] as const;
    for (const [dx, dy] of ASIDE) {
      if (least === 0) break;
      c.lookAt(x + dx / k, y + dy / k, k);
      const n = this.stops.hidden();
      if (n < least) { least = n; at = [c.tx, c.ty]; }
    }
    c.lookAt(at[0], at[1], k);
  }

  /** The gun, the whole path and room for the handle; or the rig if nothing is being aimed. */
  showAim(): void {
    const t = this.aimTarget();
    if (!t) { this.showRig(); return; }
    this.view = 'aim';
    this.computePath(t);
    const [bx0, by0, bx1, by1] = this.box();
    let x0 = bx0, y0 = by0, x1 = bx1, y1 = by1;
    const p = this.path;
    if (t.part !== null && isWeapon(this.part(t.part)?.kind ?? 'wheel')) {
      const reach = throwOf(this.part(t.part)!.kind, this.state.wind, gravityOf(this.state)), gx = worldX(this.rig, t.part), gy = worldY(this.rig, t.part);
      const who = this.targets().find(q => reach && inReach(reach, q.x - gx, q.y - gy));
      if (who) { x0 = Math.min(x0, who.x - 70); x1 = Math.max(x1, who.x + 70); y0 = Math.min(y0, who.y - 90); y1 = Math.max(y1, who.y + 60); }
    }
    if (p) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]!); x1 = Math.max(x1, p[i]!); y0 = Math.min(y0, p[i + 1]!); y1 = Math.max(y1, p[i + 1]!); }
    const c = this.cam;
    const gx = t.part === null ? this.rig.x : worldX(this.rig, t.part), gy = t.part === null ? this.rig.y : worldY(this.rig, t.part);
    const room = this.sizes.far + this.sizes.grip + 14;
    if (this.host.small() && t.part !== null && !t.fixed) {
      // A phone: the rig, its gun and the handle, and beside them the window with the far end.
      const rad = (t.angle * Math.PI) / 180, ux = Math.cos(rad), uy = -Math.sin(rad), side = ux >= 0 ? 1 : -1;
      c.tk = 1;
      for (let i = 0; i < 6; i++) {
        const m = room / c.tk, far = 214 / c.tk;
        c.fitBox(Math.min(bx0, gx + ux * m, gx - 40) - (side < 0 ? far : 0), Math.min(by0, gy + uy * m, gy - 30), Math.max(bx1, gx + ux * m, gx + 40) + (side > 0 ? far : 0), Math.max(gy + 34, Math.min(by1, gy + 64), gy + uy * m), 6, 1.5);
      }
      return;
    }
    // The handle has a size on the screen, so the room it needs in the world depends on the zoom.
    for (let i = 0; i < 4; i++) {
      const m = room / c.tk;
      c.fitBox(Math.min(x0, gx - m), Math.min(y0, gy - m), Math.max(x1, gx + m), Math.max(y1, Math.min(gy + m, by1 + 20)), this.host.small() ? 14 : 34, this.host.small() ? 2.4 : 3.2);
    }
    if (t.part === null || t.fixed) return;
    // The handle must not lie on somebody: closer to the own gun they part (the far window then shows the rest).
    for (let i = 0; i < 5; i++) {
      const at = handleOf({ x: (gx - c.tx) * c.tk, y: (gy - c.ty) * c.tk, angle: t.angle, power: t.power, fixed: false }, this.sizes);
      if (this.targets().every(q => Math.hypot((q.x - c.tx) * c.tk - at.x, (q.y - c.ty) * c.tk - at.y) > 40 * c.tk + this.sizes.grip + 10)) break;
      const k = c.tk * 1.25;
      c.lookAt(gx + ((c.tx - gx) * c.tk) / k, gy + ((c.ty - gy) * c.tk) / k, k);
    }
  }

  panned(): void { this.view = 'free'; this.owned = true; }

  // --- the hand -----------------------------------------------------------------------------------

  private places: Places | null = null;
  /** Everything a beam or a part can be joined to. */
  private get spots(): Places { return this.places ??= placesOf(this.rig); }
  /** The price at the hand, and the place it belongs to. */
  private tag: { tag: Tag; at: JointKey; from: JointKey | null; /** The rig with it, until it has been looked where that will stand. */ rig: Rig | null; since: number } | null = null;

  /** What the price tag says of a beam. */
  private beamTag(a: JointKey, b: JointKey, mat: MaterialId, o: Offer): Tag {
    const long = metres(beamLength(a, b)), row = MATERIALS[materialIndex(mat)]!, left = this.model.rig.credits;
    if (o.no) {
      if (o.no.code === 'MONEY') return { main: String(o.no.cost ?? beamPrice(mat, a, b)), sub: `${long}, but you have ${o.no.left ?? left}`, share: null, tone: 'no' };
      return { main: short(o.no.code), sub: o.no.code === 'REACH' ? `${long}, ${MAT_NAME[mat].toLowerCase()} goes to ${metres(row.reach)}` : '', share: null, tone: 'no' };
    }
    const share = strengthOf(mat, a, b).squeeze, joint = o.ops.some(q => q.t === 'split');
    const dear = dearness(row, beamLength(a, b)) >= 2 || o.cost > Math.max(60, left / 2) || share < 0.45;
    return { main: o.cost < 0 ? `+${-o.cost}` : String(o.cost), sub: `${long}, ${strengthText(mat, a, b)}${joint ? ', new joint' : ''}${sides(o)}`, share, tone: dear ? 'dear' : 'ok' };
  }

  /** Where the rig stood before anything was built in this round. */
  private readonly first: number;
  private static way(dx: number): string { return `${metres(Math.abs(dx))} to the ${dx > 0 ? 'right' : 'left'}`; }
  /** It would be too large for its place and be set down somewhere else: said before the hand lets go. */
  private elsewhere(rig: Rig): string | null {
    const dx = standing(this.state, rig).x - this.ground.x;
    return Math.abs(dx) < FAR_OFF ? null : `No room here: it will stand ${Editor.way(dx)}`;
  }
  /** Looking for that place can take a phone a tenth of a second: once the hand has been still for a moment. */
  private lookAhead(now: number): boolean {
    const t = this.tag;
    if (!t?.rig || now - t.since < 140) return false;
    const warn = this.elsewhere(t.rig);
    this.tag = { ...t, rig: null, tag: warn === null ? t.tag : { ...t.tag, warn } };
    return warn !== null;
  }

  /** The beam between two places as it would be, with its price. */
  private show(from: JointKey, to: JointKey, mat: MaterialId): void {
    const o = this.offer(beamOps(this.model.rig, from, to, mat)), ok = !o.no, twin = o.twin;
    this.ghost = { a: from, b: to, mat, ok };
    this.ghostTwin = twin?.t === 'beam' ? { a: twin.a, b: twin.b, mat, ok } : null;
    this.tag = { tag: this.beamTag(from, to, mat, o), at: to, from, rig: o.rig, since: this.thought };
  }
  private hide(): void { this.ghost = this.ghostTwin = null; this.tag = null; }

  /** Where the price tag is, for the checks; null: none. */
  tagAt: Box | null = null;
  /** What the last picture showed in the hand, and where the hand was. */
  private drawn: { at: JointKey | null; x: number; y: number } | null = null;
  /** What is built when the hand lets go: what it has seen, also if it trembled as it did so. */
  private seenLast(to: JointKey | null): JointKey | null { const d = this.drawn, h = this.held; return d && h && d.at !== to && Math.hypot(h.x - d.x, h.y - d.y) < 14 ? d.at : to; }

  /** What the tag shows while a joint waits; empty: nothing. */
  private pointed = '';
  private unpoint(): void { if (this.pointed) { this.pointed = ''; this.hide(); } }
  /** While a joint waits for its other end: the place meant by the hand, with the beam to it and its price. */
  private point(x: number, y: number): JointKey | null {
    const from = this.armed, on = from === null ? null : bodyAt(this.rig, this.cam, x, y, this.host.touch, from);
    const spot = from === null ? null : on ? placeOn(this.rig, this.cam, this.spots, on, x, y, this.host.touch) : pickSpot(this.rig, this.cam, this.spots, x, y, this.host.touch, true);
    if (from === null || !spot || spot.k === from) { this.unpoint(); return null; }
    const key = `${from}|${spot.k}|${this.mat}|${this.mirror}|${this.model.built}`;
    if (key !== this.pointed) { this.show(from, spot.k, this.mat); this.pointed = key; }
    return spot.k;
  }

  private beamDrag(p: Press, from: JointKey): Drag {
    const mat = this.mat;
    let to: JointKey | null = null;
    this.drawn = null;
    this.armed = null;
    this.card = false;
    this.sel = null;
    this.order = null;
    this.hoverAt = null;
    this.reachFrom = from;
    const end = (): void => { this.reachFrom = null; this.hide(); this.finger = null; this.floatEnd = null; this.held = null; };
    const move = (x: number, y: number): void => {
      const a = lifted(p, x, y);
      this.hold(p, x, y, move, 70);
      this.finger = p.touch ? { x, y } : null;
      this.floatEnd = a;
      const home = Math.hypot(a.x - this.cam.toScreenX(worldX(this.rig, from)), a.y - this.cam.toScreenY(worldY(this.rig, from))), on = bodyAt(this.rig, this.cam, a.x, a.y, p.touch, from);
      // Points in the ground count too: the rig is lifted onto longer legs. And points too far away: the tag says why not.
      const spot = on ? placeOn(this.rig, this.cam, this.spots, on, a.x, a.y, p.touch) : pickSpot(this.rig, this.cam, this.spots, a.x, a.y, p.touch, true, home - 2), next = spot && spot.k !== from ? spot.k : null;
      if (next === to) return;
      to = next;
      if (to === null) this.hide(); else this.show(from, to, mat);
    };
    return {
      move,
      up: (): void => {
        const at = this.seenLast(to);
        end();
        let made = false;
        if (at !== null) { if (this.host.mayEdit()) made = this.makeBeam(from, at, mat); else this.no('Too late: this beam was not built'); }
        this.slideBack(made ? at : null);
        this.host.changed();
      },
      cancel: (): void => { end(); this.slideBack(null); },
    };
  }

  private makeBeam(from: JointKey, to: JointKey, mat: MaterialId): boolean {
    if (!this.make(beamOps(this.model.rig, from, to, mat))) return false;
    if (!toldLong && strengthOf(mat, from, to).squeeze < 0.6) { toldLong = true; this.host.say('Long beams buckle. Pull another beam from the middle of this one, and it holds more.'); }
    return true;
  }

  /** A part pulled from the palette onto a joint, or onto a beam, which gets a joint there. */
  partDrag(p: Press, kind: PartId): Drag {
    const facing = this.facingFor(kind);
    let to: JointKey | null = null;
    this.drawn = null;
    this.armed = null;
    this.clear();
    if (!this.closeUp) this.showRig();
    const end = (): void => { this.ghostPart = this.ghostPartTwin = null; this.finger = null; this.floatEnd = null; this.tag = null; this.floating = null; this.held = null; };
    const move = (x: number, y: number): void => {
      const a = lifted(p, x, y);
      this.hold(p, x, y, move);
      this.finger = p.touch ? { x, y } : null;
      this.floatEnd = a;
      const spot = pickSpot(this.rig, this.cam, this.spots, a.x, a.y, p.touch, false, p.touch ? 40 : 32), next = spot?.k ?? null;
      this.floating = next === null ? { kind, x: a.x, y: a.y } : null;
      if (next === to) return;
      to = next;
      if (to === null) { this.ghostPart = this.ghostPartTwin = null; this.tag = null; return; }
      const o = this.offer(partOps(this.model.rig, to, kind, facing)), ok = !o.no, old = this.part(to), twin = o.twin;
      this.ghostPart = { at: to, kind, facing, ok };
      this.ghostPartTwin = twin?.t === 'part' ? { at: twin.at, kind, facing: twin.facing, ok } : null;
      const sub = o.no ? (o.no.code === 'MONEY' ? `you have ${o.no.left ?? this.model.rig.credits}` : '') : `${PART_NAME[kind]}${old && old.kind !== kind ? ` for the ${PART_NAME[old.kind].toLowerCase()}` : spot!.t === 'beam' ? ', new joint' : ''}${sides(o)}`;
      this.tag = { tag: { main: o.no ? (o.no.code === 'MONEY' ? String(o.no.cost ?? PARTS[partIndex(kind)]!.price) : short(o.no.code)) : o.cost < 0 ? `+${-o.cost}` : String(o.cost), sub, share: null, tone: o.no ? 'no' : 'ok' }, at: to, from: null, rig: o.rig, since: this.thought };
    };
    return {
      move,
      up: (): void => {
        const at = this.seenLast(to), n = this.model.built;
        end();
        if (at !== null) { if (this.host.mayEdit()) this.addPart(at, kind); else this.no(`Too late: the ${PART_NAME[kind].toLowerCase()} was not built`); }
        this.slideBack(this.model.built !== n ? at : null);
        this.host.changed();
      },
      cancel: (): void => { end(); this.slideBack(null); },
    };
  }
  /** A part that hangs on the finger, not over a joint yet. */
  floating: { kind: PartId; x: number; y: number } | null = null;

  private addPart(at: JointKey, kind: PartId): void {
    if (!this.make(partOps(this.model.rig, at, kind, this.facingFor(kind)))) return;
    if (isWeapon(kind) || isGuard(kind)) this.lane = `p${at}`;
  }

  /** A press on the world. Nothing happens until it moves (a drag) or lets go (a tap). */
  press(p: Press, button: number, pan: () => Drag): Drag | null {
    const x = p.x0, y = p.y0;
    const t = this.aimTarget();
    if (t && button !== 2) {
      const h = handleOf(this.shape(t), this.sizes);
      const near = this.sizes.grip + (p.touch ? 12 : 9);
      if (Math.hypot(h.x - x, h.y - y) < near) return this.aimDrag(t, x - h.x, y - h.y);
      // The cross where the shell comes down can be pulled as well.
      const e = this.crossAt(t);
      if (e && Math.hypot(e.x - x, e.y - y) < near) return this.aimDrag(t, x - e.x, y - e.y, true);
    }
    // (Where a flag stands at the rig, a hand on the rig means the rig.)
    const flag = this.live || !this.host.mayEdit() || this.armed !== null || this.onRig(x, y, p.touch) ? null : this.stops.hit(x, y, p.touch);
    if (flag) {
      if (button !== 2) return this.stops.drag(flag, p, () => { if (this.tool === 'cut') { this.stops.remove(flag.id); this.after(); } else this.pickStop(flag.id); });
      this.stops.remove(flag.id); this.after();
      return null;
    }
    if (this.head.shown) {
      // Later in the battle there is nothing to build: a drag moves the picture, a tap on the rig goes back to the start, one on the ground sends it there.
      const at = this.placeOf(null), b = this.body(), c = this.cam, on = Math.abs(c.toScreenX(at.x) - x) < b.wide * c.k + 12 && Math.abs(c.toScreenY(at.y) - y) < b.low * c.k + 12;
      return button === 2 ? null : {
        move: (px, py): void => { if (Math.hypot(px - x, py - y) < (p.touch ? 9 : 4)) return; const next = pan(); this.ptr.swap(next); next.move(px, py); },
        up: (): void => { if (on) { this.head.toStart(); this.host.say('Back at the start: here you can build'); } else this.sendTo(x, y); this.host.changed(); },
        cancel: () => undefined,
      };
    }
    const edit = this.host.mayEdit();
    const build = edit && this.closeUp;
    const what = hitTest(this.rigShown(), this.cam, x, y, p.touch, build);
    const grip = button === 2 || what.t === 'joint' ? null : this.liftGrip;
    if (grip && Math.hypot(grip.x - x, grip.y - y) < GRIP[p.touch ? 'touch' : 'mouse'] + (p.touch ? 6 : 4)) {
      return this.liftDrag(p, () => { if (this.armed === null && what.t === 'empty') this.toggleLift(); else this.tap(what, x, y, build); });
    }
    if (button === 2) {
      if (!edit) return null;
      if (what.t === 'beam') this.alter({ t: 'cut', a: what.a, b: what.b });
      else if ((what.t === 'joint' || what.t === 'part') && this.part(what.k)) this.alter({ t: 'unpart', at: what.k });
      return null;
    }
    // (A joint waits: while the finger or the button is down, the price stands there.)
    if (this.armed !== null && !this.goesElsewhere(what)) this.point(x, y);
    return {
      move: (px, py): void => {
        if (Math.hypot(px - x, py - y) < (p.touch ? 9 : 4)) return;
        this.unpoint();
        const from = build && this.tool !== 'cut' ? this.startOf(what, x, y, p.touch) : null;
        let next: Drag;
        if (from !== null) next = this.beamDrag(p, from);
        else if (this.armed !== null && !this.chained && build && this.reachable(x, y) !== null) next = this.beamDrag(p, this.armed);
        else if ((what.t === 'part' || (what.t === 'joint' && !build)) && edit && !this.live && isWeapon(this.part(what.k)!.kind)) { this.pickPart(what.k); next = this.aimDrag(this.aimTarget()!, 0, 0); }
        else next = pan();
        this.ptr.swap(next);
        next.move(px, py);
      },
      up: () => this.tap(what, x, y, build),
      cancel: () => this.unpoint(),
    };
  }

  /** Where a beam starts that is pulled out from here: a pull that begins a little beside a joint is meant for it; on a beam it makes a joint. */
  private startOf(what: Hit, x: number, y: number, touch: boolean): JointKey | null {
    if (what.t === 'joint') return what.k;
    // (Anywhere on it: the nearest place where it can have a joint.)
    if (what.t === 'beam') return placeOn(this.rig, this.cam, this.spots, this.beam(what.a, what.b)!, x, y, touch).k;
    // (What turns when it is pulled is a gun, in a planned round.)
    if (what.t === 'part') return this.live || !isWeapon(this.part(what.k)!.kind) ? what.k : null;
    return what.t === 'empty' ? this.jointBy(x, y, touch) : null;
  }
  private jointBy(x: number, y: number, touch: boolean): JointKey | null {
    let best: JointKey | null = null, d = touch ? 42 : 24;
    for (const k of this.spots.joints) { const q = Math.hypot(this.cam.toScreenX(worldX(this.rig, k)) - x, this.cam.toScreenY(worldY(this.rig, k)) - y); if (q < d) { d = q; best = k; } }
    return best;
  }

  /** The joint that waits for its other end is the end of the beam just made, not one the player tapped: it goes on from there. */
  private chained = false;
  /** A tap that is not meant for the beam that waits: on the Core; and, going on by itself, on something that is there already. */
  private goesElsewhere(what: Hit): boolean { return what.t === 'core' || (this.chained && (what.t === 'beam' || what.t === 'part')); }
  /** The place under a tap while a joint waits for its other end; null: no beam can go there. */
  private reachable(x: number, y: number): JointKey | null {
    const from = this.armed;
    if (from === null) return null;
    const spot = pickSpot(this.rig, this.cam, this.spots, x, y, this.host.touch, true);
    if (!spot || spot.k === from) return null;
    const { no } = this.offer(beamOps(this.model.rig, from, spot.k, this.mat));
    return !no || no.code === 'MONEY' ? spot.k : null;
  }

  /** The mouse over the picture, without a button: shows where a beam or a part could be joined. True if that changed. */
  hover(x: number, y: number, over = true): boolean {
    if (this.ptr.drag) return false;
    const was = this.hoverAt?.spot;
    this.hoverAt = null;
    if (over && !this.host.touch && this.closeUp && this.tool !== 'cut' && !this.head.shown && this.order === null && this.host.mayEdit()) {
      const what = hitTest(this.rig, this.cam, x, y, false, true), k = this.armed === null ? this.startOf(what, x, y, false) : null;
      if (k !== null) this.hoverAt = { x, y, spot: { k, t: this.spots.points.includes(k) ? 'beam' : 'joint' } };
      else if (this.armed !== null) { this.hoverAt = { x, y, spot: null }; if (this.goesElsewhere(what)) this.unpoint(); else this.point(x, y); }
    } else this.unpoint();
    const free = this.stops.point(over && !this.host.touch && this.hoverAt === null && this.sends(x, y) ? { x, y } : null);
    return free || was?.k !== this.hoverAt?.spot?.k || this.hoverAt !== null;
  }
  private hoverAt: { x: number; y: number; spot: Spot | null } | null = null;

  private tap(what: Hit, x: number, y: number, build: boolean): void {
    if (this.armed !== null) {
      const from = this.armed, to = this.goesElsewhere(what) || (what.t === 'joint' && what.k === from) ? null : this.point(x, y);
      this.unpoint();
      if (to !== null) {
        // The next one goes on from its end, without another tap there. (Refused: it has been said why, and the joint goes on waiting.)
        if (this.makeBeam(from, to, this.mat)) { this.armed = to; this.chained = true; }
        this.host.changed();
        return;
      }
      this.armed = null;
      if (what.t === 'empty' || (what.t === 'joint' && what.k === from)) { this.host.changed(); return; }
    }
    if (build && this.tool === 'cut') {
      if (what.t === 'beam') this.alter({ t: 'cut', a: what.a, b: what.b });
      else if ((what.t === 'joint' || what.t === 'part') && this.part(what.k)) this.alter({ t: 'unpart', at: what.k });
      else if (what.t === 'joint') this.host.say('Tap a beam or a part to remove it');
      this.host.changed();
      return;
    }
    const tool = this.tool, kind = build && tool !== 'cut' && !isMaterial(tool) ? tool : null;
    const at = what.t === 'joint' || what.t === 'part' ? what.k : null, old = at === null ? undefined : this.part(at);
    const on = kind && what.t === 'beam' ? placeOn(this.rig, this.cam, this.spots, this.beam(what.a, what.b)!, x, y, this.host.touch) : null;
    if (at !== null && old) {
      // Another wheel in hand: it takes the place of the old one.
      if (kind && swaps(old.kind, kind)) this.addPart(at, kind); else this.pickPart(at);
    } else if (what.t === 'joint') {
      if (kind) this.addPart(what.k, kind);
      else if (build) { this.host.builds?.(); this.clear(); this.armed = what.k; this.chained = false; }
    } else if (kind && on && !this.part(on.k)) this.addPart(on.k, kind);
    else if (what.t === 'beam') {
      this.host.builds?.();
      this.clear();
      this.sel = { t: 'beam', a: what.a, b: what.b };
      this.card = true;
    } else if (what.t === 'core') {
      this.host.builds?.();
      this.clear();
      this.sel = { t: 'core' };
      this.card = true;
    } else if (what.t === 'rig') { this.host.builds?.(); this.clear(); this.showRig(); }
    // (A tap that just missed a joint is meant for the rig.)
    else if (build && this.byRig(x, y)) { this.host.builds?.(); this.clear(); }
    else this.sendTo(x, y);
    this.host.changed();
  }

  /** The button Move: the ground it can get to, and taps that send it there; pressed again, back to the rig. */
  toggleMove(): void {
    const back = this.view === 'route' && this.moving;
    this.clear();
    this.armed = null;
    // (With Remove in the hand a tap there would do nothing, or take a flag away.)
    if (this.tool === 'cut') this.tool = this.mat;
    if (back) this.showRig(); else this.showRoute();
  }

  /** A tap on the free ground: another stop; or, with something chosen, only that is let go. */
  private sendTo(x: number, y: number): void {
    const busy = this.sel !== null && this.sel.t !== 'stop';
    this.clear();
    if (this.live) { if (this.view === 'map') this.showRig(); return; }
    if (busy || this.tool === 'cut' || !this.host.mayEdit()) return;
    this.land();
    if (this.stops.add(x, y)) this.refresh();
  }
  /** Whether a click there would send the rig there. */
  private sends(x: number, y: number): boolean {
    if (this.live || this.armed !== null || this.sel !== null || this.tool === 'cut' || !this.host.mayEdit() || this.stops.hit(x, y, false)) return false;
    if (this.head.shown) return true;
    return hitTest(this.rigShown(), this.cam, x, y, false, this.closeUp).t === 'empty' && (!this.closeUp || !this.byRig(x, y));
  }
  /** On the rig as the picture shows it: near enough to build, on a joint, a beam or a part; from afar, or later in the plan, anywhere on it. */
  private onRig(x: number, y: number, touch: boolean): boolean {
    if (!this.head.shown && this.closeUp) return hitTest(this.rigShown(), this.cam, x, y, touch, true).t !== 'empty';
    const at = this.placeOf(null), b = this.body(), c = this.cam;
    return Math.abs(c.toScreenX(at.x) - x) < b.wide * c.k && y > c.toScreenY(at.y - b.high) && y < c.toScreenY(at.y + b.low);
  }
  /** So near to the rig that a hand there is building. */
  private byRig(x: number, y: number): boolean {
    const b = this.onScreen(), m = Math.max(this.host.touch ? 42 : 24, 25 * this.cam.k);
    return x > b.left - m && x < b.right + m && y > b.top - m && y < b.bottom + m;
  }
  /** The mouse is over ground the rig could be sent to, or (without a mouse) the player is looking for a place: what it can reach is of use. */
  private get pointing(): boolean { return this.stops.pointing || this.view === 'route' || (this.host.touch && this.model.stops.length === 0 && !this.closeUp); }

  pickStop(id: number): void { this.clear(); this.armed = null; this.sel = { t: 'stop', id }; this.card = true; this.host.changed(); }

  /** A part of the rig, chosen by a tap on it or on its lane. A gun with shots shows its first. */
  pickPart(at: JointKey): void {
    const p = this.part(at);
    if (!p) return;
    this.host.builds?.();
    this.clear();
    this.sel = { t: 'part', at };
    this.card = true;
    if (isWeapon(p.kind) || isGuard(p.kind)) this.lane = `p${at}`;
    const first = isWeapon(p.kind) ? this.model.items.filter(i => i.o.t === 'fire' && i.o.part === at).sort((a, b) => a.o.at - b.o.at)[0] : undefined;
    if (first) this.selectOrder(first.id);
    else if ((isWeapon(p.kind) || p.kind === 'dome') && !this.hangs) this.frame();
  }

  // --- what the picture shows ---------------------------------------------------------------------

  /** Seen from afar (aiming), load colours and the reach only confuse. */
  buildView(): BuildView {
    const s = this.sel;
    const beam = s?.t === 'beam' ? this.rig.beams.findIndex(b => (b.a === s.a && b.b === s.b) || (b.a === s.b && b.b === s.a)) : -1;
    const from = this.reachFrom ?? this.armed, row = MATERIALS[materialIndex(this.mat)]!, hand = this.reachFrom !== null ? this.floatEnd : this.hoverAt;
    return {
      rig: this.rigShown(),
      loads: this.closeUp && this.host.mayEdit() ? this.loads : null,
      reach: from !== null ? { from, radius: row.reach, sound: row.sound, near: hand ? { x: this.cam.toWorldX(hand.x), y: this.cam.toWorldY(hand.y) } : null } : null,
      ghost: this.ghost, ghostTwin: this.ghostTwin,
      ghostPart: this.ghostPart, ghostPartTwin: this.ghostPartTwin,
      hoist: this.high,
      joint: this.armed,
      beam: beam >= 0 ? beam : null,
      strainLabel: '',
      finger: this.finger,
      jacks: this.high > 0 ? [] : this.jacks,
    };
  }

  /** The rig with its guns turned to the shot that is selected. */
  private rigShown(): Rig {
    const t = this.aimTarget();
    const key = `${this.model.built}|${this.rig.y}|${t?.part ?? ''}|${t ? this.pathAngle : ''}`;
    if (key !== this.shownKey || !this.shown) {
      this.shownKey = key;
      this.shown = t?.part != null && t.item ? { ...this.rig, parts: this.rig.parts.map(p => (p.at === t.part ? { ...p, facing: t.angle } : p)) } : this.rig;
    }
    return this.shown;
  }

  /** Aim, path and marks over the picture; `g` works in CSS pixels. */
  drawOver(g: CanvasRenderingContext2D): void {
    const { w, h } = this.host.size();
    this.labels.begin(this.host.walls());
    this.insetAt = null;
    this.drawAll(g);
    this.labels.draw(g, w, h);
    this.drawPrice(g);
  }

  private drawAll(g: CanvasRenderingContext2D): void {
    const c = this.cam;
    const it = this.item?.o;
    this.drawJoins(g);
    this.drawFinger(g);
    if (!this.head.shown) this.drawStart(g);
    if (!this.live) this.stops.draw(g, performance.now(), this.item !== null || this.gun !== null || this.placing, this.pointing && !this.ptr.drag);
    this.drawShots(g);
    this.markGun(g);
    const t = this.aimTarget();
    if (!t) { this.drawTargets(); return; }
    this.computePath(t);
    const s = this.shape(t);
    if (t.part !== null && this.part(t.part) && isWeapon(this.part(t.part)!.kind)) this.drawReach(g, t.part);
    this.drawTargets();
    const at = it?.at ?? 0;
    const place = it ? this.track.place(t.part, at) : null;
    const px = place ? c.toScreenX(place.x) : 0, py = place ? c.toScreenY(place.y) : 0;
    const p = t.part !== null ? this.part(t.part) : undefined;
    const arc = p && isWeapon(p.kind) ? { mid: p.facing, half: PARTS[partIndex(p.kind)]!.arc } : p?.kind === 'dome' ? { mid: p.facing, half: 65 } : null;
    const label = this.stuck ? `${t.angle}°  as far as its other shots allow` : t.item || p?.kind === 'dome' ? `${t.angle}°${t.fixed ? '' : `   ${t.power}%`}` : 'Drag to aim a shot';
    drawAim(g, {
      ...s, sizes: this.sizes, arc, path: this.path, sure: t.part === null ? 1 : Math.max(0, 1 - this.arrive / 26 - this.spread / 260), sx: x => c.toScreenX(x), sy: y => c.toScreenY(y),
      from: place && Math.hypot(px - s.x, py - s.y) > 14 ? { x: px, y: py, text: `at ${seconds(at)} s` } : null,
      label, held: this.aiming && this.host.touch, labels: this.labels,
    });
    if (this.pathSplit > 0 && this.path) {
      const x = c.toScreenX(this.path[this.pathSplit * 2]!), y = c.toScreenY(this.path[this.pathSplit * 2 + 1]!);
      g.strokeStyle = '#ffe7c4';
      g.lineWidth = 1.6;
      g.beginPath();
      for (let i = 0; i < 6; i++) { const e = (i * Math.PI) / 3; g.moveTo(x + Math.cos(e) * 5, y + Math.sin(e) * 5); g.lineTo(x + Math.cos(e) * 11, y + Math.sin(e) * 11); }
      g.stroke();
    }
  }

  /** The places on beams near the hand where they can be joined, the one that is meant, the grip that lifts the rig, and the price. */
  private drawJoins(g: CanvasRenderingContext2D): void {
    const c = this.cam, hand = this.floatEnd && this.held ? this.floatEnd : this.hoverAt, X = (k: JointKey): number => c.toScreenX(worldX(this.rig, k)), Y = (k: JointKey): number => c.toScreenY(worldY(this.rig, k));
    g.setLineDash([]);
    if (hand) {
      const near = this.held ? 74 : 60, r = Math.max(2.6, Math.min(4.4, 1.1 * c.k));
      g.fillStyle = '#d6fff0'; g.strokeStyle = 'rgba(6,14,24,.9)'; g.lineWidth = 1.6;
      g.beginPath();
      for (const k of this.spots.points) {
        const x = X(k), y = Y(k);
        if (Math.hypot(x - hand.x, y - hand.y) > near) continue;
        g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath();
      }
      g.stroke(); g.fill();
      const on = this.tag?.at ?? this.hoverAt?.spot?.k ?? null, from = this.tag?.from ?? null;
      g.strokeStyle = '#b6ffe2'; g.lineWidth = 2;
      for (const k of [on, from]) {
        // (A joint that is there already is marked under the mouse only: the beam being pulled shows its end itself.)
        if (k === null || (this.held && !this.spots.points.includes(k))) continue;
        g.beginPath(); g.arc(X(k), Y(k), 9, 0, Math.PI * 2); g.stroke();
      }
    }
    const lift = this.liftGrip;
    if (lift) {
      const r = GRIP[this.host.touch ? 'touch' : 'mouse'], a = r * 0.55, t = r * 0.3;
      g.fillStyle = 'rgba(14,24,34,.86)'; g.strokeStyle = this.high > 0 ? '#ffce7a' : 'rgba(142,203,224,.75)'; g.lineWidth = 1.8;
      g.beginPath(); g.arc(lift.x, lift.y, r, 0, Math.PI * 2); g.fill(); g.stroke();
      g.strokeStyle = '#dff3fa'; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(lift.x, lift.y - a); g.lineTo(lift.x, lift.y + a);
      for (const d of [-1, 1]) { g.moveTo(lift.x - t, lift.y + d * (a - t)); g.lineTo(lift.x, lift.y + d * a); g.lineTo(lift.x + t, lift.y + d * (a - t)); }
      g.stroke();
      this.labels.round(lift.x, lift.y, r);
    }
  }
  private drawPrice(g: CanvasRenderingContext2D): void {
    const t = this.tag;
    this.tagAt = null;
    this.drawn = this.held && { at: t?.at ?? null, x: this.held.x, y: this.held.y };
    if (!t) return;
    const c = this.cam, { w, h } = this.host.size(), v = this.room(), at = (k: JointKey): [number, number] => [c.toScreenX(worldX(this.rig, k)), c.toScreenY(worldY(this.rig, k))];
    const [x, y] = at(t.at), [x0, y0] = t.from === null ? [x, y] : at(t.from);
    this.tagAt = drawTag(g, t.tag, x, y, x0 - x, y0 - y, { left: v.l, right: w - v.r, top: v.t, bottom: h - v.b }, this.finger !== null || (this.pointed !== '' && this.host.touch), this.host.walls());
  }

  /** From a finger to the end of the beam (or the part) that floats above it. */
  private drawFinger(g: CanvasRenderingContext2D): void {
    const a = this.finger, b = this.floatEnd;
    if (!a || !b) return;
    const gh = this.ghost, end = gh ? { x: this.cam.toScreenX(worldX(this.rig, gh.b)), y: this.cam.toScreenY(worldY(this.rig, gh.b)) } : b;
    const d = Math.hypot(end.x - a.x, end.y - a.y) || 1, ux = (end.x - a.x) / d, uy = (end.y - a.y) / d;
    g.strokeStyle = 'rgba(200,240,244,.85)'; g.lineWidth = 1.5; g.setLineDash([]);
    g.beginPath(); g.moveTo(a.x + ux * 24, a.y + uy * 24); g.lineTo(end.x - ux * 9, end.y - uy * 9); g.stroke();
    g.beginPath(); g.arc(end.x, end.y, 9, 0, Math.PI * 2); g.moveTo(end.x - 13, end.y); g.lineTo(end.x - 5, end.y); g.moveTo(end.x + 5, end.y); g.lineTo(end.x + 13, end.y); g.stroke();
  }

  /** The start of the battle: how the rig settles, the edge of the ruin, and the beam that carries the most. */
  private drawStart(g: CanvasRenderingContext2D): void {
    const c = this.cam;
    const e = this.item || this.ptr.drag ? null : this.settling();
    if (e && this.high > 0) this.labels.put({ x: c.toScreenX(this.rig.x), y: c.toScreenY(this.rig.y + this.body().low) + 6, side: 'below', text: e.text, tone: 'warn', rank: 8 });
    else if (e) {
      if (!e.folds) this.outline(g, e, e.bad ? 'rgba(255,170,130,.6)' : 'rgba(200,225,240,.4)', true);
      if (this.sel === null || e.bad) this.labels.put({ x: c.toScreenX(e.x), y: c.toScreenY(this.ground.y + this.body().low), side: 'below', text: e.text, tone: e.bad ? 'warn' : 'info', rank: e.bad ? 8 : 1 });
    }
    // It does not stand still, though it stays where it is: what moves, and what holds it.
    if (!e?.bad && !this.stable && this.bent > 8 && !this.item && !this.ptr.drag && this.armed === null && this.closeUp && this.host.mayEdit()) {
      const k = this.loose();
      if (k !== null) this.labels.put({ x: c.toScreenX(worldX(this.rig, k)), y: c.toScreenY(worldY(this.rig, k)), gap: 16, side: 'right', text: 'This end will swing: hold it with a second beam', tone: 'info', rank: 4 });
      else this.labels.put({ x: c.toScreenX(this.rig.x), y: c.toScreenY(this.rig.y + this.body().low), side: 'below', text: 'Something on it will fold: brace it crosswise', tone: 'warn', rank: 6 });
    }
    // (In a mission the ruin comes in this very battle, and its line says how far.)
    const t = this.state.mission === undefined ? this.threat() : null;
    if (t) {
      const x = c.toScreenX(t.x), y = c.toScreenY(t.y);
      this.labels.put({ x, y: t.dir ? Math.max(90, Math.min(this.host.size().h - this.host.view().b - 40, y)) : y, text: t.dir ? `safe from here, ${distanceText(t.far)}` : `safe above here, ${distanceText(t.far)} up`, tone: 'warn', rank: 7, far: true, side: t.dir > 0 ? 'right' : t.dir < 0 ? 'left' : 'above' });
    }
    const off = this.ground.x - this.first;
    if (Math.abs(off) >= FAR_OFF && !this.ptr.drag) { const [, , , low] = this.box(); this.labels.put({ x: c.toScreenX(this.rig.x), y: c.toScreenY(low) + 14, side: 'below', text: `No room where it was: it stands ${Editor.way(off)}`, tone: 'warn', rank: 7, far: true }); }
    let worst = -1;
    this.loads.forEach((v, i) => { if (worst < 0 || Math.abs(v) > Math.abs(this.loads[worst]!)) worst = i; });
    const v = worst >= 0 ? Math.abs(this.loads[worst]!) : 0, b = this.rig.beams[worst];
    if (v > 0.85 && b && this.closeUp && !this.ptr.drag && this.host.mayEdit()) this.labels.put({ x: c.toScreenX((worldX(this.rig, b.a) + worldX(this.rig, b.b)) / 2), y: c.toScreenY((worldY(this.rig, b.a) + worldY(this.rig, b.b)) / 2), gap: 26, side: 'right', text: v >= 1 ? (this.loads[worst]! < 0 && strengthOf(b.mat, b.a, b.b).squeeze < 0.75 ? 'Breaks under its own weight: too long, brace its middle' : 'Breaks under its own weight') : `${Math.round(v * 100)}% of what it holds`, tone: 'warn', rank: 6 });
  }

  /** The gun that is being aimed or whose bar is open, or null. */
  private get gun(): Rig['parts'][number] | null {
    const o = this.item?.o, at = o?.t === 'fire' ? o.part : !o && this.sel?.t === 'part' ? this.sel.at : null;
    const p = at === null ? undefined : this.part(at);
    return p && isWeapon(p.kind) ? p : null;
  }

  /** Who is where, as far as it is known; with a gun chosen also those out of view, and whether it throws that far. */
  private drawTargets(): void {
    // (In a mission the sign over each rig is enough: nobody is lost out of sight, and the battle is driven by hand.)
    if (this.state.mission !== undefined) return;
    const c = this.cam, gun = this.gun, { w, h } = this.host.size();
    const reach = gun ? throwOf(gun.kind, this.state.wind, gravityOf(this.state)) : null, from = gun ? { x: worldX(this.rig, gun.at), y: worldY(this.rig, gun.at) } : this.rig;
    // On a small screen only the nearest: more words than that would hide the picture. (Team-mates have their signs.)
    this.targets().slice(0, gun ? (this.host.small() ? 1 : 3) : 8).forEach((t, i) => {
      const x = c.toScreenX(t.x), y = c.toScreenY(t.y), inside = x > 0 && x < w && y > 0 && y < h;
      // (Who is in the far window has their words there.)
      if ((!gun && !inside) || (this.insetAt && (!inside || this.host.small()) && t.seat === this.insetTarget()?.seat)) return;
      const r = Math.max(15, Math.min(34, 34 * c.k));
      if (inside) this.labels.round(x, y, r * 0.7);
      // The sign with its name, over the rig.
      const rig = this.state.rigs[t.seat];
      if (t.now && inside && rig) { const top = c.toScreenY(rig.beams.reduce((m, b) => Math.min(m, worldY(rig, b.a), worldY(rig, b.b)), rig.y - 20)); this.labels.wall({ left: x - 46, right: x + 46, top: top - 46, bottom: top - 8 }); }
      this.labels.put({ x, y, gap: inside ? r + 4 : 0, side: 'below', text: targetText(t, from, reach), rank: gun ? 5 - i : 2, far: true });
    });
  }

  /** How far the gun throws at full power, and what its shell leaves where it comes down. */
  private drawReach(g: CanvasRenderingContext2D, at: JointKey): void {
    const c = this.cam, p = this.part(at)!, t = throwOf(p.kind, this.state.wind, gravityOf(this.state))!;
    const x0 = worldX(this.rig, at), y0 = worldY(this.rig, at), line = reachLine(t, 3000);
    g.strokeStyle = 'rgba(160,228,232,.34)'; g.lineWidth = 1.4; g.setLineDash([10, 8]);
    g.beginPath();
    for (let i = 0; i < line.length; i += 2) g.lineTo(c.toScreenX(x0 + line[i]!), c.toScreenY(y0 + line[i + 1]!));
    g.stroke(); g.setLineDash([]);
    // Named once, where the line goes through the picture on the side the gun points to.
    const { w, h } = this.host.size(), v = this.host.view(), right = Math.abs(turnBetween(0, this.pathAngle)) < 90;
    let mark: { x: number; y: number } | null = null;
    for (let i = 0; i < line.length; i += 2) {
      const x = c.toScreenX(x0 + line[i]!), y = c.toScreenY(y0 + line[i + 1]!);
      if (x > v.l + 30 && x < w - v.r - 30 && y > v.t + 30 && y < h - v.b - 30 && (!mark || (right ? x > mark.x : x < mark.x))) mark = { x, y };
    }
    if (mark && !this.host.small()) this.labels.put({ ...mark, gap: 8, text: `as far as the ${lanesOf(this.rig).find(l => l.id === `p${at}`)?.name ?? 'gun'} throws`, rank: 0 });
    const path = this.path, n = path?.length ?? 0;
    if (!path || n < 4) return;
    const x = c.toScreenX(path[n - 2]!), y = c.toScreenY(path[n - 1]!), s = SHELLS[shellIndex(PARTS[partIndex(p.kind)]!.shell!)]!;
    const row = s.split > 0 ? SHELLS[shellIndex(s.child)]! : s;
    if (row.carve !== 'none' && row.carveR > 0) {
      g.fillStyle = 'rgba(8,10,22,.55)'; g.strokeStyle = 'rgba(255,190,110,.75)'; g.lineWidth = 1.3;
      g.beginPath(); g.arc(x, y, row.carveR * c.k, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (this.drawInset(g, at, row.carveR)) return;
    if (this.spread > 20) { g.strokeStyle = 'rgba(255,190,110,.5)'; g.lineWidth = 1.2; g.setLineDash([6, 6]); g.beginPath(); g.arc(x, y, (row.blastR + this.spread) * c.k, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
    if (row.blastR > row.carveR) { g.strokeStyle = 'rgba(255,170,100,.4)'; g.setLineDash([3, 4]); g.beginPath(); g.arc(x, y, row.blastR * c.k, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
    const q = this.miss?.hit ? { x: c.toScreenX(this.miss.x), y: c.toScreenY(this.miss.y), gap: 30 } : { x, y, gap: Math.max(16, row.carveR * c.k + 8) };
    this.labels.put({ ...q, text: this.miss ? `${this.words()}${this.miss.now ? '' : ` (round ${this.targets().find(q => q.seat === this.miss!.seat)?.round ?? ''})`}${this.miss.blocked ? ', ground in the way' : ''}` : this.friend ? this.words() : 'nobody known near here', tone: this.friend ? 'warn' : this.miss?.hit && !this.guards.length ? 'good' : 'aim', rank: 8, far: true });
  }

  /** Whom the far window shows: the one the shot is measured by, or the nearest. */
  private insetTarget(): Target | null { const all = this.targets(); return all.find(t => t.seat === this.miss?.seat) ?? all[0] ?? null; }

  /** The window with the far end of the shot, if that is not in the picture (on a phone: always). True if it is shown. */
  private drawInset(g: CanvasRenderingContext2D, at: JointKey, hole: number): boolean {
    const path = this.path!, n = path.length, end = { x: path[n - 2]!, y: path[n - 1]! }, t = this.insetTarget();
    const c = this.cam, { w, h } = this.host.size(), v = this.host.view(), small = this.host.small(), top = small ? 52 : v.t;
    const sees = (p: { x: number; y: number }): boolean => { const x = c.toScreenX(p.x), y = c.toScreenY(p.y); return x > v.l + 8 && x < w - v.r - 8 && y > top && y < h - v.b - 8; };
    if (!small && sees(end) && (!t || sees(t) || !this.miss)) return false;
    const W = small ? 204 : 280, H = small ? Math.min(118, h - v.b - top - 4) : 176;
    if (H < 70) return false;
    const right = Math.cos((this.pathAngle * Math.PI) / 180) >= 0, k = this.handle, gx = c.toScreenX(worldX(this.rig, at)), gy = c.toScreenY(worldY(this.rig, at));
    const taken = [...this.host.walls(true), ...(k ? [{ left: k.x - 26, right: k.x + 26, top: k.y - 26, bottom: k.y + 26 }] : []), { left: gx - 24, right: gx + 24, top: gy - 24, bottom: gy + 24 }];
    const xs = right ? [w - v.r - W - 4, v.l + 4] : [v.l + 4, w - v.r - W - 4];
    for (const x of xs) for (let y = top + 2; y + H <= h - v.b - 2; y += 12) {
      const b = { left: x, right: x + W, top: y, bottom: y + H };
      if (!taken.every(q => b.left >= q.right || b.right <= q.left || b.top >= q.bottom || b.bottom <= q.top)) continue;
      const rig = t?.now ? this.state.rigs[t.seat] ?? null : null, blocked = this.miss?.blocked;
      this.inset.draw(g, b, {
        end, hole, spread: this.spread, path, target: t && { x: t.x, y: t.y, name: t.name, color: this.host.colorOf(t.seat), rig },
        title: t ? targetText(t, this.rig, throwOf(this.part(at)!.kind, this.state.wind, gravityOf(this.state))) : 'Nobody is known near here',
        words: this.friend ? this.words() : this.miss ? `${aimShort(this.miss, this.arrive, this.spread, this.guards)}${blocked ? `, ${blocked === 'hill' ? 'ground' : 'rock'} in the way` : ''}` : 'where it comes down', good: this.miss?.hit === true && !this.guards.length && !this.friend, bad: !!blocked || this.friend !== null,
      }, groundOf(this.state));
      this.labels.wall(b);
      this.insetAt = b;
      return true;
    }
    return false;
  }
  /** Where the window is, for the checks; null: none. */
  insetAt: Box | null = null;

  /** Where the own shots of the last battle went, to correct from. */
  private drawShots(g: CanvasRenderingContext2D): void {
    const gun = this.gun, c = this.cam;
    const list = this.host.shots().filter(s => s.path.length > 3 && (this.allShots || (gun && s.part === gun.at)));
    if (this.ptr.drag && !this.aiming) return;
    list.forEach((s, i) => {
      const n = s.path.length;
      g.strokeStyle = s.hit ? 'rgba(165,217,119,.55)' : 'rgba(190,200,225,.42)'; g.lineWidth = 1.3; g.setLineDash([2, 6]); g.lineCap = 'round';
      g.beginPath();
      for (let k = 0; k < n; k += 2) g.lineTo(c.toScreenX(s.path[k]!), c.toScreenY(s.path[k + 1]!));
      g.stroke(); g.setLineDash([]);
      const x = c.toScreenX(s.path[n - 2]!), y = c.toScreenY(s.path[n - 1]!);
      g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + 5, y + 5); g.moveTo(x + 5, y - 5); g.lineTo(x - 5, y + 5); g.stroke();
      if (i < (this.host.small() ? 1 : 3)) this.labels.put({ x, y, gap: 9, side: 'below', text: `last round at ${seconds(s.at)} s: ${s.text}`, tone: s.hit ? 'good' : 'info', rank: 1 });
    });
  }

  /** What the rehearsal says about the selected order: the same words beside the picture and in the order's bar. */
  verdict(): { text: string; bad: boolean } | null {
    const o = this.item?.o;
    if (!o) return null;
    if (o.t === 'fire') {
      const t = this.aimTarget();
      if (t) this.computePath(t);
      if (this.friend) return { text: `Hits your team-mate ${this.friend}!`, bad: true };
      if (!this.targets().length) return { text: NOBODY, bad: false };
      const p = this.part(o.part), reach = p && throwOf(p.kind, this.state.wind, gravityOf(this.state)), near = this.targets()[0]!;
      if (reach && !this.targets().some(q => inReach(reach, q.x - this.rig.x, q.y - this.rig.y))) return { text: outOfReach(reach, near.x - this.rig.x, near.y - this.rig.y) === 'high' ? `${near.name} is too high up for this gun: climb first` : `${near.name} is too far away for this gun: drive closer`, bad: true };
      const say = this.words();
      return this.miss ? { text: `${say.charAt(0).toUpperCase()}${say.slice(1)}${this.miss.blocked ? `: ${BLOCKED[this.miss.blocked]}` : ''}`, bad: this.miss.blocked !== null } : null;
    }
    return null;
  }

  /** The rig at another place, in lines. Returns the height of its lowest part on the screen. */
  outline(g: CanvasRenderingContext2D, at: { x: number; y: number; tilt: number }, color: string, dashed: boolean): number {
    const c = this.cam, a = (-at.tilt * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const X = (k: JointKey): number => c.toScreenX(at.x + (worldX(this.rig, k) - this.rig.x) * cos - (worldY(this.rig, k) - this.rig.y) * sin);
    const Y = (k: JointKey): number => c.toScreenY(at.y + (worldX(this.rig, k) - this.rig.x) * sin + (worldY(this.rig, k) - this.rig.y) * cos);
    g.strokeStyle = color;
    g.lineWidth = Math.max(1.4, Math.min(3, c.k)) * (dashed ? 0.7 : 1);
    g.lineCap = 'round';
    if (dashed) g.setLineDash([5, 5]);
    g.beginPath();
    for (const b of this.rig.beams) { g.moveTo(X(b.a), Y(b.a)); g.lineTo(X(b.b), Y(b.b)); }
    // The cradle and the Core in it are not beams of the plan.
    const cx = c.toScreenX(at.x), cy = c.toScreenY(at.y);
    for (let i = 0; i < 4; i++) { const e = a + Math.PI / 4 + (i * Math.PI) / 2, f = e + Math.PI / 2, d = CRADLE * Math.SQRT2 * c.k; g.moveTo(cx + Math.cos(e) * d, cy + Math.sin(e) * d); g.lineTo(cx + Math.cos(f) * d, cy + Math.sin(f) * d); }
    g.moveTo(cx + CRADLE * 0.7 * c.k, cy); g.arc(cx, cy, CRADLE * 0.7 * c.k, 0, Math.PI * 2);
    g.stroke();
    let low = cy + CRADLE * c.k;
    for (const p of this.rig.parts) {
      const r = isWheel(p.kind) ? PARTS[partIndex(p.kind)]!.r : 0;
      low = Math.max(low, Y(p.at) + r * c.k);
      if (r === 0) continue;
      g.beginPath(); g.arc(X(p.at), Y(p.at), Math.max(2.5, r * c.k), 0, Math.PI * 2); g.stroke();
    }
    g.setLineDash([]);
    return low;
  }

  /** A ring and its name on the gun whose lane is open, so it is plain which one is being aimed. */
  private markGun(g: CanvasRenderingContext2D): void {
    if (!this.lane.startsWith('p') || this.head.shown || this.ghost || this.ghostPart || !this.host.mayEdit()) return;
    const at = Number(this.lane.slice(1));
    if (!this.part(at) || (this.sel && !(this.sel.t === 'part' && this.sel.at === at))) return;
    const c = this.cam, x = c.toScreenX(worldX(this.rig, at)), y = c.toScreenY(worldY(this.rig, at));
    const r = Math.max(11, Math.min(30, 9 * c.k));
    const on = this.sel !== null;
    g.strokeStyle = on ? '#ffd9a0' : 'rgba(255,217,160,.5)';
    g.lineWidth = on ? 2.2 : 1.4;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    // (With a shot chosen the handle and the open line say it already.)
    if (!on || (this.host.small() && this.item)) return;
    // On the side away from the barrel.
    const a = this.aimTarget()?.angle ?? this.part(at)!.facing;
    const left = Math.abs(turnBetween(0, a)) < 90;
    this.labels.round(x, y, r * 0.8);
    this.labels.put({ x, y, gap: r + 6, side: left ? 'left' : 'right', text: lanesOf(this.rig).find(l => l.id === this.lane)!.name, tone: 'aim', rank: 6 });
  }

  /** Middle of a selected thing on the screen, for the bar beside it. */
  anchor(): { x: number; y: number } | null {
    const s = this.sel, c = this.cam;
    if (s?.t === 'beam') return { x: c.toScreenX((worldX(this.rig, s.a) + worldX(this.rig, s.b)) / 2), y: c.toScreenY((worldY(this.rig, s.a) + worldY(this.rig, s.b)) / 2) };
    if (s?.t === 'part') return { x: c.toScreenX(worldX(this.rig, s.at)), y: c.toScreenY(worldY(this.rig, s.at)) };
    if (s?.t === 'stop') { const q = this.model.stops.find(k => k.id === s.id); return q ? { x: c.toScreenX(q.x), y: c.toScreenY(q.y) - 24 } : null; }
    return s ? { x: c.toScreenX(this.rig.x), y: c.toScreenY(this.rig.y) } : null;
  }

  plan(): Plan { return this.model.plan(); }
  tell(text: string): void { this.host.say(text); }
}

/** What is said wherever nobody is known. */
export const NOBODY = 'Nobody in sight. Go toward the middle, or fire to see who answers.';

const sides = (o: Offer): string => (o.twin ? ', both sides' : o.only ? ', this side only' : '');

/** Why a beam or part cannot go there, in a word or two at the finger. The whole sentence follows if it is let go. */
function short(code: string): string {
  switch (code) {
    case 'MONEY': return 'Too dear';
    case 'REACH': return 'Too long';
    case 'SAME': return 'Already there';
    case 'ALONG': return 'Along a beam';
    case 'BEAMS': case 'PARTS': return 'No more allowed';
    case 'ROUND': return 'Not yet for sale';
    case 'GRID': return 'Outside';
    case 'CORE': return 'Not onto the Core';
    case 'TAKEN': return 'Taken';
    default: return 'Not here';
  }
}
