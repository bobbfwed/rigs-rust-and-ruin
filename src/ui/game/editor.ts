// Planning: what the player's hand does to the plan. Holds the tool, the selection and the running drag,
// turns taps and drags into changes of the plan model, and says what the picture has to show. What is
// allowed and what it costs always comes from the simulation.

import type { Renderer } from '../../render/index';
import type { UiSound } from '../../audio/index';
import type { BuildView } from '../../render/build';
import { FONT } from '../../render/palette';
import {
  COMBAT_TICKS, FUEL_HOP_MIN, GRID, MATERIALS, PARTS, SHELLS, WHEEL_R, aimPath, beamTargets, canBeam, fuelCost, fuelLeft, fuelTank, groundOf, inArc, materialIndex, partIndex, restLoads, shellIndex, shellPath,
  standing, turnBetween, whereabouts, wholeAngle,
} from '../../sim/index';
import { solidAt, surfaceBelow } from '../../sim/terrain';
import type { BuildOp, JointKey, MatchState, MaterialId, Order, PartId, Plan, Rig } from '../../sim/index';
import type { Guard } from './aimInfo';
import { AimInset } from './aimInset';
import { ENDS, Scout, fateOf, progress, tankOf, warningOf, waysFor, waysText } from './fate';
import type { Fate, Place, Warning } from './fate';
import { SIZES, aimOf, drawAim, handleOf } from './aimArt';
import type { AimShape, AimSizes } from './aimArt';
import { BLOCKED, STRIKE, aimShort, aimWords, distanceText, guardsOn, inReach, missOf, outOfReach, reachLine, sameSpot, targetText, threatOf, throwOf } from './aimInfo';
import type { Miss, Target, Threat } from './aimInfo';
import { hitTest, jointsOf, pickPoint, pointsAround, worldX, worldY } from './hit';
import type { GridPoint, Hit } from './hit';
import { Labels } from './labels';
import type { Box } from './labels';
import { PlanModel } from './planModel';
import type { OrderItem } from './planModel';
import { lifted } from './pointer';
import type { Drag, Pointers, Press } from './pointer';
import { repairOps } from './rebuild';
import type { Repair } from './rebuild';
import type { ShotReport } from './shotLog';
import { isMaterial } from './tileArt';
import { STEP, blocksOf, busyOf, fitStart, fuelLost, groupOf, isGuard, isWeapon, laneOf, lanesOf, leanOf, leanText, loadedAt, roomFrom, seconds } from './timelineMath';
import type { LaneId } from './timelineMath';
import { MotionTrack } from './track';

export type Tool = MaterialId | PartId | 'cut';
export type Sel = { t: 'beam'; a: JointKey; b: JointKey } | { t: 'part'; at: JointKey } | { t: 'core' } | null;
export type MoveKind = 'left' | 'right' | 'hop' | 'brace';
export type OrderKind = MoveKind | 'tilt' | 'fire' | 'guard' | 'overcharge' | 'eject';
type View = 'rig' | 'aim' | 'map' | 'free';

export const MAT_NAME: Record<MaterialId, string> = { timber: 'Timber', steel: 'Steel', stone: 'Stone', cable: 'Cable', plate: 'Plate', reactive: 'Reactive' };
export const MATS: readonly MaterialId[] = ['timber', 'steel', 'stone', 'cable', 'plate', 'reactive'];

export const kindOf = (o: Order): OrderKind => (o.t === 'drive' ? (o.dir < 0 ? 'left' : 'right') : o.t);
export const MOVES: readonly MoveKind[] = ['left', 'right', 'hop', 'brace'];
const isMove = (k: OrderKind): k is MoveKind => (MOVES as readonly string[]).includes(k);

export interface EditorHost {
  readonly touch: boolean;
  small(): boolean;
  /** Free edges of the picture, in CSS pixels, without the panels. */
  view(): { l: number; t: number; r: number; b: number };
  size(): { w: number; h: number };
  say(text: string): void;
  sound(name: UiSound): void;
  changed(): void;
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

/** Half the length of the spin slider, CSS pixels. */
export const SPIN_WIDE = 78;
/** Half the side of the cradle around the Core. */
const CRADLE = 2 * GRID;

export class Editor {
  tool: Tool = 'timber';
  mat: MaterialId = 'timber';
  armed: JointKey | null = null;
  sel: Sel = null;
  order: number | null = null;
  lane: LaneId = 'move';
  /** What a tap on the Move lane makes. */
  moveKind: MoveKind = 'right';
  /** A second chosen on the ruler, to fire everything at. */
  allAt: number | null = null;
  /** A tap on the empty Core lane asks first: overcharge or eject, at this tick. */
  coreAsk: number | null = null;
  aiming = false;
  view: View = 'rig';
  /** The rig as it will stand at the start of the battle. */
  rig: Rig;
  loads: Float32Array = new Float32Array(0);
  stable = true;
  readonly track = new MotionTrack();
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
  private readonly inset = new AimInset();
  /** Aiming goes for every gun of the kind that fires at the same moment. */
  together = false;
  /** What could help a rig that stands in the way of the ruin, and how the plan as last rehearsed ends. */
  private readonly scout = new Scout();
  private scouted = '';
  private ending: { fate: Fate; got: number } | null = null;

  private built = -1;
  private ran = -1;
  private ranBuilt = -1;
  private wantRun = 0;
  private ghost: BuildView['ghost'] = null;
  private ghostPart: BuildView['ghostPart'] = null;
  private reachFrom: JointKey | null = null;
  private finger: { x: number; y: number } | null = null;
  private shown: Rig | null = null;
  private shownKey = '';
  private pathKey = '';
  private path: number[] | null = null;
  private pathSplit = -1;
  private pathAngle = 0;

  constructor(readonly model: PlanModel, private readonly r: Renderer, private readonly ptr: Pointers, private readonly host: EditorHost) {
    this.rig = model.rig;
    this.refresh();
    const gun = this.rig.parts.find(p => isWeapon(p.kind));
    if (gun) this.lane = `p${gun.at}`;
  }

  get state(): MatchState { return this.model.state; }
  get seat(): number { return this.model.seat; }
  private get cam(): Renderer['camera'] { return this.r.camera; }
  get sizes(): AimSizes { return !this.host.touch ? SIZES.mouse : this.host.small() ? SIZES.phone : SIZES.touch; }
  get closeUp(): boolean { return this.cam.tk >= (this.host.touch ? 1.15 : 1); }

  // --- keeping up with the plan ------------------------------------------------------------------

  /** After every change of the plan. */
  refresh(): void {
    const m = this.model;
    if (this.built !== m.built) {
      const first = this.built < 0;
      this.built = m.built;
      const at = standing(m.state, m.rig);
      const dx = at.x - this.rig.x, dy = at.y - this.rig.y;
      this.rig = { ...m.rig, x: at.x, y: at.y };
      // A rig that got longer legs is lifted; the picture goes along, so nothing slips from under the hand.
      if (!first && (dx || dy)) { const c = this.cam; c.lookAt(c.tx + dx, c.ty + dy); c.snap(); }
      const rest = restLoads(this.rig);
      this.loads = rest.load;
      this.stable = rest.stable;
      if (this.armed !== null && !jointsOf(this.rig).includes(this.armed)) this.armed = null;
      const s = this.sel;
      if ((s?.t === 'beam' && !this.beam(s.a, s.b)) || (s?.t === 'part' && !this.part(s.at))) this.clear();
      if (!lanesOf(this.rig).some(l => l.id === this.lane)) this.lane = 'move';
      this.jacks = this.supports();
    }
    if (this.order !== null && !this.model.get(this.order)) this.order = null;
    if (this.ran !== m.version && this.wantRun === 0) this.wantRun = performance.now() + (this.ptr.drag ? 60 : 160);
  }

  /** Once per frame: the background run that tells where the guns will be. True if the picture changed. */
  think(now: number): boolean {
    if (this.wantRun > 0 && now >= this.wantRun && (!this.track.busy || this.ranBuilt !== this.model.built)) {
      this.wantRun = 0;
      this.ran = this.model.version;
      this.track.start(this.state, this.seat, this.model.plan(), this.ranBuilt !== this.model.built);
      this.ranBuilt = this.model.built;
    }
    if (!this.track.busy) {
      // When there is nothing more urgent: what the rig does as soon as it is let down.
      if (this.wantRun === 0 && this.restBuilt !== this.model.built) { this.restBuilt = this.model.built; this.rest.start(this.state, this.seat, { build: this.model.plan().build, orders: [] }, true, 150); }
      if (this.rest.busy) return this.rest.work(this.ptr.drag ? 3 : 6);
      // Then what would bring it out of the way of the ruin.
      const t = this.threat(), key = t ? `${this.model.built}:${t.dir}` : '';
      if (key !== this.scouted) {
        this.scouted = key;
        const mid = (this.state.ruin.next.left + this.state.ruin.next.right) / 2;
        this.scout.start(t ? waysFor(this.state, this.seat, this.model.build, tankOf(this.rig), t.dir || (this.rig.x < mid ? 1 : -1)) : []);
      }
      return !this.ptr.drag && this.scout.busy && t !== null && this.scout.work(4, this.state, this.seat, this.model.build, e => ({ got: progress(t, this.placeAt(this.rig), this.placeAt(e)), fate: this.fateAt(e, e.lost) }));
    }
    const done = this.track.work(this.ptr.drag ? 5 : 8);
    if (done) {
      this.pathKey = '';
      if (this.ran !== this.model.version && this.wantRun === 0) this.wantRun = now;
      const e = this.track.end(), t = this.threat();
      if (e) this.ending = { fate: this.fateAt(e, e.lost), got: t ? progress(t, this.placeAt(this.rig), this.placeAt(e)) : 0 };
      // Only now it is known where a movement ends: that has to be in the picture too.
      const o = this.item?.o;
      if (this.view === 'aim' && !this.ptr.drag && (o?.t === 'hop' || o?.t === 'tilt' || o?.t === 'drive')) this.showAim();
    }
    return done;
  }

  /** Jacks under the wheels (or the feet) that hang in the air while the rig is being worked on. */
  private supports(): { x: number; y0: number; y1: number }[] {
    const t = groundOf(this.state), rig = this.rig;
    const wheels = rig.parts.filter(p => p.kind === 'wheel').map(p => ({ x: worldX(rig, p.at), y: worldY(rig, p.at) + WHEEL_R }));
    const feet = wheels.length > 1 ? wheels : [...wheels, ...[-2, 2].map(x => ({ x: rig.x + x * GRID, y: rig.y + CRADLE + 3 }))];
    return feet.flatMap(({ x, y }) => { const g = surfaceBelow(t, x, y); return g - y > 2.5 && g - y < 260 ? [{ x, y0: y, y1: g }] : []; });
  }

  /** What the rig does by itself when the battle starts: nothing to speak of, or it falls over or rolls away. */
  settling(): { x: number; y: number; tilt: number; text: string; bad: boolean } | null {
    const e = this.restBuilt === this.model.built ? this.rest.end() : null;
    if (!e) return null;
    const dx = e.x - this.rig.x, dy = e.y - this.rig.y;
    if (Math.abs(e.tilt) >= 60) return { ...e, text: 'Falls over as soon as the battle starts. Balance would hold it.', bad: true };
    if (Math.abs(dx) > 70) return { ...e, text: `Slides ${distanceText(Math.abs(dx))} to the ${dx > 0 ? 'right' : 'left'} at the start. Brace would hold it.`, bad: true };
    return Math.abs(dx) + Math.abs(dy) > 9 || Math.abs(e.tilt) > 6 ? { ...e, text: Math.abs(e.tilt) > 6 ? `settles like this, leaning ${Math.abs(e.tilt)}°` : 'settles like this', bad: false } : null;
  }

  /** The others as far as they are known, the nearest first. */
  targets(): Target[] {
    return whereabouts(this.state, this.seat).map(k => ({ ...k, name: this.host.nameOf(k.seat) }))
      .sort((a, b) => Math.hypot(a.x - this.rig.x, a.y - this.rig.y) - Math.hypot(b.x - this.rig.x, b.y - this.rig.y));
  }

  threat(): Threat | null { const [x0, , x1, y1] = this.box(); return threatOf(this.state.ruin, x0, x1, y1 + WHEEL_R); }

  private placeAt(p: { x: number; y: number }): Place { const [x0, , x1, y1] = this.box(), dx = p.x - this.rig.x, dy = p.y - this.rig.y; return { x0: x0 + dx, x1: x1 + dx, bottom: y1 + WHEEL_R + dy }; }
  private fateAt(p: { x: number; y: number }, lost: 'fell' | 'broken' | null = null): Fate {
    const t = groundOf(this.state);
    return fateOf(this.state.ruin, this.placeAt(p), lost, (x, y) => { const g = surfaceBelow(t, x, y - 12); return g < 0 || g - y > 170; });
  }

  /** The warning over the picture: where the rig stands, what the plan makes of it, and what would help. */
  warning(): Warning | null {
    const t = this.threat(), moves = this.model.items.some(i => i.o.t === 'drive' || i.o.t === 'hop' || i.o.t === 'tilt');
    return warningOf(t, moves ? this.ending?.fate ?? null : null, this.ending?.got ?? 0, moves, t ? waysText(this.scout.found, t.far) : '');
  }

  /** ": ends in the storm", if this movement leaves the rig in danger and nothing after it takes it out again. */
  private endsBadly(o: Order, to: number): string {
    const e = this.ending, last = Math.max(...this.model.items.filter(i => i.o.t === 'drive' || i.o.t === 'hop').map(i => i.o.at));
    if (!e || e.fate === 'safe') return '';
    if (e.fate === 'drop' || e.fate === 'fell') return o.at >= last ? `: ${ENDS[e.fate]}` : '';
    const p = this.track.place(null, to);
    return p && this.fateAt(p) === e.fate ? `: ${ENDS[e.fate]}` : '';
  }

  get thinking(): boolean { return this.wantRun > 0 || this.track.busy; }

  part(at: JointKey): Rig['parts'][number] | undefined { return this.rig.parts.find(p => p.at === at); }
  beam(a: JointKey, b: JointKey): Rig['beams'][number] | undefined { return this.rig.beams.find(q => (q.a === a && q.b === b) || (q.a === b && q.b === a)); }
  get item(): OrderItem | null { return this.model.get(this.order); }

  // --- changes ------------------------------------------------------------------------------------

  /** True if it was done; else the player is told why not. */
  build(...ops: BuildOp[]): boolean {
    if (!this.host.mayEdit()) return false;
    const r = this.model.change(...ops);
    if (!r.ok) { this.no(r.message); return false; }
    const op = ops[0];
    if (op) this.host.sound(op.t === 'beam' ? op.mat : op.t === 'cut' || op.t === 'unpart' ? 'remove' : 'part');
    if (r.fuel.length) this.host.say(fuelLost(r.fuel));
    else if (r.dropped) this.host.say(r.dropped === 1 ? 'Its order was removed too' : `Its ${r.dropped} orders were removed too`);
    this.after();
    return true;
  }

  private no(text: string): void { this.host.say(text); this.host.sound('refused'); }
  private after(): void { this.refresh(); this.host.changed(); }

  undo(): void { if (this.host.mayEdit() && this.model.undo()) { this.armed = null; this.card = false; this.after(); } }
  redo(): void { if (this.host.mayEdit() && this.model.redo()) { this.armed = null; this.card = false; this.after(); } }

  /** What it takes to mend everything and to put back what the last battle cost. */
  repair(): Repair {
    if (this.fixing?.built !== this.model.built) {
      const had = this.host.had();
      // What the player has taken off since then is not lost.
      const gone = new Set(this.model.build.flatMap(o => (o.t === 'cut' ? [`${Math.min(o.a, o.b)}:${Math.max(o.a, o.b)}`] : o.t === 'unpart' ? [`p${o.at}`] : [])));
      const want = had && { ...had, beams: had.beams.filter(b => !gone.has(`${Math.min(b.a, b.b)}:${Math.max(b.a, b.b)}`)), parts: had.parts.filter(p => !gone.has(`p${p.at}`)) };
      this.fixing = { built: this.model.built, r: repairOps(want, this.rig, this.state.round) };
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
    else if (this.sel?.t === 'beam') this.build({ t: 'cut', a: this.sel.a, b: this.sel.b });
    else if (this.sel?.t === 'part') this.build({ t: 'unpart', at: this.sel.at });
  }

  pickTool(tool: Tool): void {
    this.tool = tool;
    if (tool !== 'cut' && isMaterial(tool)) {
      this.mat = tool;
      // Keys and tiles also swap the beam that is selected.
      const s = this.sel;
      if (s?.t === 'beam' && this.card && this.beam(s.a, s.b)?.mat !== tool) { this.build({ t: 'beam', a: s.a, b: s.b, mat: tool }); return; }
    } else this.armed = null;
    this.clear();
    if (!this.closeUp) this.showRig();
    this.host.changed();
  }

  clear(): void { this.sel = null; this.order = null; this.card = false; this.coreAsk = null; this.allAt = null; if (this.view === 'aim') this.showRig(); }

  /** Which way a new part points: toward the nearest other rig, by its kind. */
  facingFor(kind: PartId): number {
    let near = Infinity;
    let right = this.rig.x < (this.state.ruin.next.left + this.state.ruin.next.right) / 2;
    for (const o of whereabouts(this.state, this.seat)) {
      const d = Math.abs(o.x - this.rig.x);
      if (d < near) { near = d; right = o.x > this.rig.x; }
    }
    const up = kind === 'railgun' ? 10 : kind === 'thruster' || kind === 'flak' || kind === 'repair' ? 90 : kind === 'mortar' || kind === 'howitzer' ? 58 : kind === 'wheel' ? 0 : 40;
    return right ? up : 180 - up;
  }

  // --- orders -------------------------------------------------------------------------------------

  /** Jump fuel the plan leaves; `without` an order, if one is given. */
  fuel(without: number | null = null): number { return fuelLeft(this.rig, this.model.items.filter(i => i.id !== without).map(i => i.o)); }

  /** Why the selected order cannot become this kind (or a new one be made), or null. */
  notMove(kind: OrderKind): string | null {
    if (kind !== 'hop' && kind !== 'tilt') return null;
    const left = this.fuel(this.order), need = kind === 'hop' ? FUEL_HOP_MIN : 1;
    if (left >= need) return null;
    const tank = fuelTank(this.rig);
    return left <= 0 ? `The jump fuel is used up: ${tank} for one battle` : `A hop needs ${need} fuel, and ${left} of ${tank} is left`;
  }

  /** A new order of a kind near a tick; null (and a word to the player) if there is no room. */
  addOrder(kind: OrderKind, lane: LaneId, want: number, tag: string | null = null): number | null {
    if (!this.host.mayEdit()) return null;
    const part = lane === 'move' || lane === 'lean' || lane === 'core' ? null : Number(lane.slice(1));
    const right = Math.abs(turnBetween(0, this.facingFor('cannon'))) < 90;
    const chosen = this.order;
    if (lane === 'move' || lane === 'lean') this.order = null;
    // (Refused: what was selected stays selected, and its bar where it is.)
    const keep = (): null => { this.order = chosen; this.host.changed(); return null; };
    const last = [...this.model.items].filter(i => laneOf(i.o) === lane && i.o.t === kind).sort((a, b) => a.o.at - b.o.at).at(-1)?.o as { angle?: number; power?: number; fuse?: number } | undefined;
    const make = (at: number): Order => {
      switch (kind) {
        case 'left': case 'right': return { t: 'drive', at, len: STEP, dir: kind === 'left' ? -1 : 1 };
        case 'brace': return { t: 'brace', at, len: STEP };
        case 'tilt': return { t: 'tilt', at, len: STEP, to: 0 };
        case 'hop': return { t: 'hop', at, angle: last?.angle ?? (right ? 60 : 120), power: Math.min(last?.power ?? 80, Math.max(FUEL_HOP_MIN, this.fuel())) };
        case 'guard': return { t: 'guard', at, len: STEP, part: part! };
        case 'overcharge': return { t: 'overcharge', at, angle: right ? 10 : 170 };
        case 'eject': return { t: 'eject', at, angle: right ? 60 : 120 };
        case 'fire': return this.shotFor(part!, at);
      }
    };
    const no = this.notMove(kind);
    if (no) { this.no(no); return keep(); }
    const probe = make(0);
    const long = 'len' in probe;
    const blocks = blocksOf(this.model.items, groupOf(probe), this.rig);
    const at = fitStart(blocks, want, long ? STEP : busyOf(probe, this.rig), STEP, long);
    if (at === null) {
      this.host.say(kind === 'fire' ? 'No room: it is still reloading' : kind === 'overcharge' || kind === 'eject' ? 'Only once in a battle' : 'No room here');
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
    this.together = guns.some(g => this.kin(g).length > 1);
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
    const spot = this.endOf(o.part, o.at, o.angle, o.power, o.fuse);
    return { angle: o.angle, power: spot === null ? o.power : sameSpot(p => this.endOf(gun, at, o.angle, p, o.fuse), o.power, spot, worldX(this.rig, gun)) };
  }

  /** Guns of the same kind as this one, itself included. */
  kin(gun: JointKey): JointKey[] { const k = this.part(gun)?.kind; return this.rig.parts.filter(p => p.kind === k).map(p => p.at); }
  /** The shots of the others that go off together with this one. */
  private mates(it: OrderItem): OrderItem[] {
    const o = it.o;
    if (!this.together || o.t !== 'fire') return [];
    const kin = this.kin(o.part);
    return this.model.items.filter(i => i.id !== it.id && i.o.t === 'fire' && kin.includes(i.o.part) && Math.abs(i.o.at - o.at) < STEP);
  }

  /** How many shots are aimed at once with the selected one, itself included. */
  aimedTogether(): number { return this.item ? this.mates(this.item).length + 1 : 0; }

  /** On: every gun of the kind fires with this one, at the same spot, and is aimed with it from now on. */
  setTogether(on: boolean): void {
    this.together = on;
    const it = this.item, o = it?.o;
    if (!on || !it || o?.t !== 'fire' || !this.host.mayEdit()) { this.host.changed(); return; }
    const have = this.mates(it).map(i => (i.o as { part: JointKey }).part);
    const add = this.kin(o.part).filter(g => g !== o.part && !have.includes(g) && loadedAt(this.model.items, this.rig, o.at).includes(g));
    this.model.seal();
    const r = this.model.setItems([...this.model.items, ...add.map(g => this.model.item({ ...o, part: g }))], 'together');
    if (!r.ok) { this.no(r.message); return; }
    this.align('together');
    this.model.seal();
    const n = this.mates(it).length + 1, all = this.kin(o.part).length;
    this.host.say(n === all ? `All ${all} are aimed together` : `${n} of ${all} are aimed together, the others are reloading`);
    this.host.sound('order');
    this.after();
  }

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

  selectOrder(id: number, card = true): void {
    const it = this.model.get(id);
    if (!it) return;
    this.order = id;
    this.card = card;
    this.coreAsk = null;
    this.allAt = null;
    this.armed = null;
    this.lane = laneOf(it.o);
    this.sel = 'part' in it.o ? { t: 'part', at: it.o.part } : { t: 'core' };
    const k = kindOf(it.o);
    if (isMove(k)) this.moveKind = k;
    this.showAim();
  }

  changeOrder(patch: Partial<Record<'at' | 'len' | 'angle' | 'power' | 'fuse' | 'spin' | 'to', number>>, tag: string | null = null): boolean {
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

  /** Another kind of order at the same time, on the same lane. */
  changeKind(kind: OrderKind): void {
    const it = this.item;
    if (!it || kindOf(it.o) === kind) return;
    const no = this.notMove(kind);
    if (no) { this.no(no); return; }
    const at = it.o.at;
    const len = 'len' in it.o ? it.o.len : STEP * 4;
    const angle = 'angle' in it.o ? it.o.angle : this.facingFor('cannon');
    const o: Order = kind === 'left' || kind === 'right' ? { t: 'drive', at, len, dir: kind === 'left' ? -1 : 1 }
      : kind === 'brace' ? { t: 'brace', at, len } : kind === 'hop' ? { t: 'hop', at, angle, power: Math.min(80, this.fuel(it.id)) }
        : kind === 'overcharge' ? { t: 'overcharge', at, angle } : { t: 'eject', at, angle };
    if ('len' in o) o.len = Math.min(len, roomFrom(blocksOf(this.model.items, groupOf(o), this.rig, it.id), at));
    if (isMove(kind)) this.moveKind = kind;
    const r = this.model.replace(it.id, o);
    if (!r.ok) { this.no(r.message); return; }
    this.showAim();
    this.after();
  }

  removeOrder(id: number): void {
    if (!this.host.mayEdit()) return;
    this.model.remove(id);
    this.host.sound('remove');
    this.order = null;
    this.card = false;
    if (this.view === 'aim') this.showRig();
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
    // The handle points where the top of the rig is to point.
    if (o?.t === 'tilt') return { part: null, item: this.item, angle: (450 - o.to) % 360, power: 100, fixed: true };
    if (o) return null;
    if (this.sel?.t !== 'part') return null;
    const p = this.part(this.sel.at);
    if (!p) return null;
    if (isWeapon(p.kind)) return { part: p.at, item: null, angle: p.facing, power: 70, fixed: false };
    return p.kind === 'dome' ? { part: p.at, item: null, angle: p.facing, power: 100, fixed: true } : null;
  }

  /** Where the handle is on the screen, if something is being aimed. */
  get handle(): { x: number; y: number } | null { const t = this.aimTarget(); return t ? handleOf(this.shape(t), this.sizes) : null; }

  private shape(t: AimTarget): AimShape {
    const k = t.part;
    return { x: this.cam.toScreenX(k === null ? this.rig.x : worldX(this.rig, k)), y: this.cam.toScreenY(k === null ? this.rig.y : worldY(this.rig, k)), angle: t.angle, power: t.power, fixed: t.fixed };
  }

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
        this.arrive = (at + s.points.length / 2) / 60; this.path = s.points; this.pathSplit = s.splitAt; this.pathAngle = s.angle; const a = throwOf(p.kind, this.state.wind)!; this.miss = missOf(s.points, this.targets(), s.splitAt < 0 ? { ticks: 1, ax: a.ax, ay: a.ay, solid: (x, y): boolean => solidAt(groundOf(this.state), x, y) } : null);
        const m = this.miss;
        if (m?.hit && m.now) this.guards = guardsOn(s.points, m.x, m.y, p.kind, this.targets().filter(q => q.now).map(q => ({ seat: q.seat, name: q.name, rig: this.state.rigs[q.seat]! })));
        if (from && !this.aiming && o) this.spread = Math.min(400, this.spread + this.groundLoss(t.part, at, s.points));
      }
    } else if (o?.t === 'overcharge') {
      const c = this.track.place(null, at) ?? this.rig;
      this.path = shellPath(groundOf(this.state), this.state.wind, shellIndex('surge'), c.x, c.y, t.angle, 100).points;
    } else if (o?.t === 'hop') {
      const j = this.track.jump(at);
      this.path = j?.happens ? this.wayOf(at, j.lands ?? at + 240) : null;
    } else if (o && run) this.path = this.wayOf(at, at + 150);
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
  private words(): string { return this.miss ? aimWords(this.miss, this.arrive, this.spread, this.guards) : ''; }

  /** Where the Core goes between two ticks, by the last run. */
  private wayOf(from: number, to: number): number[] | null {
    const run = this.track.upTo(to);
    if (!run) return null;
    const out: number[] = [];
    for (let i = from; i <= Math.min(to, run.ticks); i += 3) out.push(run.x[i]!, run.y[i]!);
    return out.length > 3 ? out : null;
  }

  private aimDrag(t: AimTarget, gx: number, gy: number): Drag {
    const base = this.model.build;
    let id = t.item?.id ?? null;
    const dome = t.fixed && t.part !== null;
    this.holdSpinner();
    this.aiming = true;
    this.model.seal();
    const free = (): void => { this.aiming = false; this.spinHeld = null; this.model.seal(); this.stuck = false; };
    return {
      move: (x, y): void => {
        const s = this.shape(this.aimTarget() ?? t);
        const a = aimOf(x - gx - s.x, y - gy - s.y, this.sizes);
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
        else if (it.o.t === 'tilt') {
          // As far over as there is fuel for.
          let to = leanOf(a.angle);
          while (to !== 0 && fuelCost({ ...it.o, to }) > this.fuel(id)) { to -= Math.sign(to); this.stuck = true; }
          this.model.replace(id, { ...it.o, to }, 'aim');
          this.after();
        }
        else {
          // No more power than there is fuel for.
          const most = it.o.t === 'hop' ? Math.min(100, this.fuel(id)) : 100;
          this.stuck = it.o.t === 'hop' && a.power > most;
          this.model.replace(id, { ...it.o, angle: a.angle, ...('power' in it.o ? { power: Math.min(a.power, most) } : {}) } as Order, 'aim');
          this.after();
        }
        this.keepEndInView();
      },
      up: (): void => { if (this.item?.o.t === 'fire') this.align('aim'); free(); this.card = this.order !== null; this.showAim(); this.host.changed(); },
      cancel: (): void => { free(); this.host.changed(); },
    };
  }

  // --- the spin of a jump: a slider under the rig ---

  /** Its middle on the screen, and where the knob is. Null: no jump is selected. */
  private spinHeld: { x: number; y: number } | null = null;
  private holdSpinner(): void { const s = this.spinner; this.spinHeld = s && { x: s.x, y: s.y }; }
  get spinner(): { x: number; y: number; knob: number } | null {
    const o = this.item?.o;
    if (o?.t !== 'hop' || !this.host.mayEdit()) return null;
    const { w, h } = this.host.size(), v = this.host.view();
    const wide = SPIN_WIDE + 40;
    // Under the rig; on a small screen there is no room there: in the corner away from the rig, or from its jump.
    const small = this.host.small(), mine = this.cam.toScreenX(this.rig.x), mid = v.l + (w - v.l - v.r) / 2;
    const right = Math.abs(mine - mid) < 60 ? turnBetween(90, o.angle) < 0 : mine > mid;
    const y = small ? h - v.b - 26 : Math.min(this.cam.toScreenY(this.box()[3]) + 46, h - (this.aiming ? 34 : v.b + 26));
    const x = small ? (right ? v.l + wide : w - v.r - wide) : this.cam.toScreenX(this.rig.x);
    const at = this.spinHeld ?? { x, y }; // it stays where it is while a finger is down
    return { ...at, knob: at.x + ((o.spin ?? 0) / 100) * SPIN_WIDE };
  }

  private spinDrag(gx: number): Drag {
    const id = this.order!;
    this.holdSpinner();
    this.aiming = true;
    this.model.seal();
    const free = (): void => { this.aiming = false; this.spinHeld = null; this.model.seal(); };
    return {
      move: (x): void => {
        const o = this.model.get(id)?.o, s = this.spinner;
        if (o?.t !== 'hop' || !s) return;
        const raw = Math.max(-100, Math.min(100, Math.round(((x - gx - s.x) / SPIN_WIDE) * 100)));
        const spin = Math.abs(raw) < 7 ? 0 : raw;
        if (spin !== (o.spin ?? 0) && this.model.replace(id, { ...o, spin }, 'spin').ok) this.after();
      },
      up: (): void => { free(); this.card = true; this.host.changed(); },
      cancel: (): void => { free(); this.host.changed(); },
    };
  }

  /** Pulls back when the shell would land outside the picture. The gun keeps its place on the screen. */
  private keepEndInView(): void {
    const t = this.aimTarget();
    if (!t) return;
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
    this.cam.fitBox(...this.box(), 32, this.host.small() ? 3.4 : 5);
  }

  showMap(): void {
    this.view = 'map';
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const r of [this.rig, ...whereabouts(this.state, this.seat)]) { x0 = Math.min(x0, r.x); x1 = Math.max(x1, r.x); y0 = Math.min(y0, r.y); y1 = Math.max(y1, r.y); }
    const n = this.state.ruin.next;
    this.cam.fitBox(Math.min(x0, n.left), y0, Math.max(x1, n.right), y1, 160);
  }

  /** The gun, the whole path and room for the handle; or the rig if nothing is being aimed. */
  showAim(): void {
    const t = this.aimTarget(), o = this.item?.o;
    if (!t && o?.t !== 'drive') { this.showRig(); return; }
    this.view = 'aim';
    if (t) this.computePath(t);
    const [bx0, by0, bx1, by1] = this.box();
    let x0 = bx0, y0 = by0, x1 = bx1, y1 = by1;
    const p = o?.t === 'tilt' || o?.t === 'drive' ? this.wayOf(o.at, this.overAt(o) ?? o.at + o.len + 20) : this.path;
    const jump = o?.t === 'hop', body = jump || o?.t === 'tilt' || o?.t === 'drive';
    // The whole rig has to fit where it lands.
    if (p && body) { const r = (bx1 - bx0) * 0.6, ex = p[p.length - 2]!, ey = p[p.length - 1]!; x0 = Math.min(x0, ex - r); x1 = Math.max(x1, ex + r); y1 = Math.max(y1, ey + r); }
    if (t?.part != null && isWeapon(this.part(t.part)?.kind ?? 'wheel')) {
      const reach = throwOf(this.part(t.part)!.kind, this.state.wind), gx = worldX(this.rig, t.part), gy = worldY(this.rig, t.part);
      const who = this.targets().find(q => reach && inReach(reach, q.x - gx, q.y - gy));
      if (who) { x0 = Math.min(x0, who.x - 70); x1 = Math.max(x1, who.x + 70); y0 = Math.min(y0, who.y - 90); y1 = Math.max(y1, who.y + 60); }
    }
    if (p) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]!); x1 = Math.max(x1, p[i]!); y0 = Math.min(y0, p[i + 1]!); y1 = Math.max(y1, p[i + 1]!); }
    const c = this.cam;
    if (body) {
      // A long way, or a fall from a cliff, must not make the rig a dot and take its handle off the screen.
      const H = by1 - by0, far = this.host.small() ? (t ? 0.3 : 1.5) : 3, wide = this.host.small() ? 7 : 9;
      y1 = Math.min(y1, by1 + far * H); y0 = Math.max(y0, by0 - Math.max(1, far) * H);
      x0 = Math.max(x0, bx0 - wide * H); x1 = Math.min(x1, bx1 + wide * H);
    }
    if (!t) { c.fitBox(x0, y0, x1, y1, 24, this.host.small() ? 2.4 : 3.2); return; }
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
      let m = room / c.tk;
      if (body && this.host.small()) m = Math.min(m, (by1 - by0) * 1.3); // or it would zoom out for ever
      c.fitBox(Math.min(x0, gx - m), Math.min(y0, gy - m), Math.max(x1, gx + m), Math.max(y1, Math.min(gy + m, by1 + 20), jump && !this.host.small() ? by1 + 74 / c.tk : 0), this.host.small() ? 14 : 34, this.host.small() ? 2.4 : 3.2);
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

  panned(): void { this.view = 'free'; }

  // --- the hand -----------------------------------------------------------------------------------

  private beamDrag(p: Press, from: JointKey): Drag {
    const mat = this.mat;
    const radius = MATERIALS[materialIndex(mat)]!.reach;
    const offers = new Map(beamTargets(this.model.rig, this.state.round, from, mat).map(t => [t.key, t.cost]));
    // Points in the ground count too: the rig is lifted onto longer legs.
    const pts: GridPoint[] = pointsAround(this.rig, from, radius, () => true).filter(q => !q.joint || offers.has(q.k) || this.beam(from, q.k) !== undefined);
    let to: JointKey | null = null;
    let ok = false;
    this.armed = null;
    this.card = false;
    this.sel = null;
    this.order = null;
    this.reachFrom = from;
    const end = (): void => { this.reachFrom = null; this.ghost = null; this.finger = null; this.floatEnd = null; };
    return {
      move: (x, y): void => {
        const a = lifted(p, x, y);
        this.finger = p.touch ? { x, y } : null;
        this.floatEnd = a;
        const home = Math.hypot(a.x - this.cam.toScreenX(worldX(this.rig, from)), a.y - this.cam.toScreenY(worldY(this.rig, from)));
        const next = pickPoint(this.rig, this.cam, pts, a.x, a.y, home - 2);
        if (next === to) return;
        to = next;
        if (to === null) { this.ghost = null; return; }
        const cost = offers.get(to);
        ok = cost !== undefined;
        const why = ok ? null : canBeam(this.model.rig, this.state.round, from, to, mat);
        this.ghost = { a: from, b: to, mat, ok, label: ok ? `${cost}` : why && !why.ok ? short(why.code) : '' };
      },
      up: (): void => {
        end();
        if (to !== null) this.build({ t: 'beam', a: from, b: to, mat });
        this.host.changed();
      },
      cancel: end,
    };
  }

  /** A part pulled from the palette onto a joint. */
  partDrag(p: Press, kind: PartId): Drag {
    const free = jointsOf(this.rig).filter(k => !this.part(k));
    const facing = this.facingFor(kind);
    let to: JointKey | null = null;
    this.armed = null;
    this.clear();
    if (!this.closeUp) this.showRig();
    const end = (): void => { this.ghostPart = null; this.finger = null; this.floatEnd = null; };
    return {
      move: (x, y): void => {
        const a = lifted(p, x, y);
        this.finger = p.touch ? { x, y } : null;
        this.floatEnd = a;
        let d = p.touch ? 48 : 38;
        to = null;
        for (const k of free) {
          const q = Math.hypot(this.cam.toScreenX(worldX(this.rig, k)) - a.x, this.cam.toScreenY(worldY(this.rig, k)) - a.y);
          if (q < d) { d = q; to = k; }
        }
        const quote = to === null ? null : this.model.quote({ t: 'part', at: to, kind, facing });
        this.ghostPart = to === null ? null : { at: to, kind, facing, ok: !!quote?.ok, label: quote?.ok ? `${quote.cost}` : quote ? short(quote.code) : '' };
        this.floating = to === null ? { kind, x: a.x, y: a.y } : null;
      },
      up: (): void => { end(); this.floating = null; if (to !== null) this.addPart(to, kind); this.host.changed(); },
      cancel: (): void => { end(); this.floating = null; },
    };
  }
  /** A part that hangs on the finger, not over a joint yet. */
  floating: { kind: PartId; x: number; y: number } | null = null;

  private addPart(at: JointKey, kind: PartId): void {
    if (!this.build({ t: 'part', at, kind, facing: this.facingFor(kind) })) return;
    if (isWeapon(kind) || isGuard(kind)) this.lane = `p${at}`;
  }

  /** A press on the world. Nothing happens until it moves (a drag) or lets go (a tap). */
  press(p: Press, button: number, pan: () => Drag): Drag | null {
    const x = p.x0, y = p.y0;
    const t = this.aimTarget();
    const sp = button !== 2 ? this.spinner : null;
    if (sp && Math.abs(y - sp.y) < (p.touch ? 24 : 15) && Math.abs(x - sp.knob) < (p.touch ? 30 : 16)) return this.spinDrag(x - sp.knob);
    if (t && button !== 2) {
      const h = handleOf(this.shape(t), this.sizes);
      if (Math.hypot(h.x - x, h.y - y) < this.sizes.grip + (p.touch ? 12 : 9)) return this.aimDrag(t, x - h.x, y - h.y);
    }
    const edit = this.host.mayEdit();
    const build = edit && this.closeUp;
    const what = hitTest(this.rigShown(), this.cam, x, y, p.touch, build);
    if (button === 2) {
      if (!edit) return null;
      if (what.t === 'beam') this.build({ t: 'cut', a: what.a, b: what.b });
      else if ((what.t === 'joint' || what.t === 'part') && this.part(what.k)) this.build({ t: 'unpart', at: what.k });
      return null;
    }
    return {
      move: (px, py): void => {
        if (Math.hypot(px - x, py - y) < (p.touch ? 9 : 4)) return;
        // A pull that starts a little beside a joint is meant for it.
        const from = what.t === 'joint' ? what.k : what.t === 'beam' ? what.near ?? this.jointBy(x, y, p.touch) : what.t === 'empty' ? this.jointBy(x, y, p.touch) : null;
        let next: Drag;
        if (from !== null && build && this.tool !== 'cut') next = this.beamDrag(p, from);
        else if (this.armed !== null && build && this.reachable(x, y) !== null) next = this.beamDrag(p, this.armed);
        else if ((what.t === 'part' || (what.t === 'joint' && !build)) && edit && isWeapon(this.part(what.k)!.kind)) { this.pickPart(what.k); next = this.aimDrag(this.aimTarget()!, 0, 0); }
        else next = pan();
        this.ptr.swap(next);
        next.move(px, py);
      },
      up: () => this.tap(what, x, y, build),
      cancel: () => undefined,
    };
  }

  private jointBy(x: number, y: number, touch: boolean): JointKey | null {
    let best: JointKey | null = null, d = touch ? 42 : 24;
    for (const k of jointsOf(this.rig)) { const q = Math.hypot(this.cam.toScreenX(worldX(this.rig, k)) - x, this.cam.toScreenY(worldY(this.rig, k)) - y); if (q < d) { d = q; best = k; } }
    return best;
  }

  private armedPts: { from: JointKey; mat: MaterialId; built: number; pts: GridPoint[] } | null = null;
  /** The point under a tap while a joint waits for its other end. */
  private reachable(x: number, y: number): JointKey | null {
    const from = this.armed;
    if (from === null) return null;
    let a = this.armedPts;
    if (a?.from !== from || a.mat !== this.mat || a.built !== this.model.built) {
      const own = new Set(jointsOf(this.rig));
      a = this.armedPts = { from, mat: this.mat, built: this.model.built, pts: beamTargets(this.model.rig, this.state.round, from, this.mat).map(t => ({ k: t.key, joint: own.has(t.key) })) };
    }
    return pickPoint(this.rig, this.cam, a.pts, x, y, this.host.touch ? 24 : 16);
  }

  private tap(what: Hit, x: number, y: number, build: boolean): void {
    if (this.armed !== null) {
      const from = this.armed;
      const to = what.t === 'joint' && what.k === from ? null : this.reachable(x, y);
      this.armed = null;
      if (to !== null) { this.build({ t: 'beam', a: from, b: to, mat: this.mat }); this.host.changed(); return; }
      if (what.t === 'empty' || (what.t === 'joint' && what.k === from)) { this.host.changed(); return; }
    }
    this.coreAsk = null;
    if (build && this.tool === 'cut') {
      if (what.t === 'beam') this.build({ t: 'cut', a: what.a, b: what.b });
      else if ((what.t === 'joint' || what.t === 'part') && this.part(what.k)) this.build({ t: 'unpart', at: what.k });
      else if (what.t === 'joint') this.host.say('Tap a beam or a part to remove it');
      this.host.changed();
      return;
    }
    if (what.t === 'part') this.pickPart(what.k);
    else if (what.t === 'joint') {
      const tool = this.tool;
      if (this.part(what.k)) this.pickPart(what.k);
      else if (build && tool !== 'cut' && !isMaterial(tool)) this.addPart(what.k, tool);
      else if (build) { this.clear(); this.armed = what.k; }
    } else if (what.t === 'beam') {
      this.clear();
      this.sel = { t: 'beam', a: what.a, b: what.b };
      this.card = true;
    } else if (what.t === 'core') {
      this.clear();
      this.sel = { t: 'core' };
      this.card = true;
      this.lane = 'move';
    } else {
      this.clear();
      if (what.t === 'rig' || this.view === 'map') this.showRig();
    }
    this.host.changed();
  }

  /** A part of the rig, chosen by a tap on it or on its lane. A gun with shots shows its first. */
  pickPart(at: JointKey): void {
    const p = this.part(at);
    if (!p) return;
    this.clear();
    this.sel = { t: 'part', at };
    this.card = true;
    if (isWeapon(p.kind) || isGuard(p.kind)) this.lane = `p${at}`;
    const first = isWeapon(p.kind) ? this.model.items.filter(i => i.o.t === 'fire' && i.o.part === at).sort((a, b) => a.o.at - b.o.at)[0] : undefined;
    if (first) this.selectOrder(first.id);
    else if (isWeapon(p.kind) || p.kind === 'dome') this.showAim();
  }

  // --- what the picture shows ---------------------------------------------------------------------

  /** Seen from afar (aiming), load colours and the reach only confuse. */
  buildView(): BuildView {
    const s = this.sel;
    const beam = s?.t === 'beam' ? this.rig.beams.findIndex(b => (b.a === s.a && b.b === s.b) || (b.a === s.b && b.b === s.a)) : -1;
    const from = this.reachFrom ?? this.armed;
    return {
      rig: this.rigShown(),
      loads: this.closeUp && this.host.mayEdit() ? this.loads : null,
      reach: from !== null ? { from, radius: MATERIALS[materialIndex(this.mat)]!.reach } : null,
      ghost: this.ghost ?? null,
      ghostPart: this.ghostPart ?? null,
      joint: this.armed,
      beam: beam >= 0 ? beam : null,
      strainLabel: '',
      finger: this.finger,
      jacks: this.jacks,
    };
  }

  /** The rig with its guns turned to the shot that is selected. */
  private rigShown(): Rig {
    const t = this.aimTarget();
    const key = `${this.model.built}|${t?.part ?? ''}|${t ? this.pathAngle : ''}`;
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
  }

  private drawAll(g: CanvasRenderingContext2D): void {
    const c = this.cam;
    const it = this.item?.o;
    this.drawFinger(g);
    this.drawStart(g);
    this.drawShots(g);
    if (it && !('angle' in it)) this.drawWay(g, it);
    const lean = it?.t === 'tilt' ? it : null;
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
    const arc = p && isWeapon(p.kind) ? { mid: p.facing, half: PARTS[partIndex(p.kind)]!.arc } : p?.kind === 'dome' ? { mid: p.facing, half: 65 } : lean ? { mid: 90, half: 90 } : null;
    if (it?.t === 'hop') this.drawJump(g, it);
    const label = lean ? `${leanText(lean.to)}   jump fuel ${fuelCost(lean)}${this.stuck ? ', all there is' : ''}` : it?.t === 'hop' ? `${t.angle}°   ${t.power}%   jump fuel ${fuelCost(it)}${this.stuck ? ', all there is' : ''}` : this.stuck ? `${t.angle}°  as far as its other shots allow` : t.item || p?.kind === 'dome' ? `${t.angle}°${t.fixed ? '' : `   ${t.power}%`}` : 'Drag to aim a shot';
    drawAim(g, {
      ...s, sizes: this.sizes, arc, ...(lean ? { zero: 90 } : {}), path: lean ? null : this.path, sure: t.part === null ? 1 : Math.max(0, 1 - this.arrive / 26 - this.spread / 260), sx: x => c.toScreenX(x), sy: y => c.toScreenY(y),
      from: place && Math.hypot(px - s.x, py - s.y) > (it?.t === 'hop' || lean ? 60 : 14) ? { x: px, y: py, text: it?.t === 'hop' ? '' : `at ${seconds(at)} s` } : null,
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
    if (e) {
      this.outline(g, e, e.bad ? 'rgba(255,170,130,.6)' : 'rgba(200,225,240,.4)', true);
      if (this.sel === null || e.bad) this.labels.put({ x: c.toScreenX(e.x), y: c.toScreenY(this.box()[3]) + 12, side: 'below', text: e.text, tone: e.bad ? 'warn' : 'info', rank: e.bad ? 8 : 1 });
    }
    const t = this.threat();
    if (t) {
      const x = c.toScreenX(t.x), y = c.toScreenY(t.y);
      this.labels.put({ x, y: t.dir ? Math.max(90, Math.min(this.host.size().h - this.host.view().b - 40, y)) : y, text: t.dir ? `safe from here, ${distanceText(t.far)}` : `safe above here, ${distanceText(t.far)} up`, tone: 'warn', rank: 7, far: true, side: t.dir > 0 ? 'right' : t.dir < 0 ? 'left' : 'above' });
    }
    let worst = -1;
    this.loads.forEach((v, i) => { if (worst < 0 || Math.abs(v) > Math.abs(this.loads[worst]!)) worst = i; });
    const v = worst >= 0 ? Math.abs(this.loads[worst]!) : 0, b = this.rig.beams[worst];
    if (v > 0.85 && b && this.closeUp && !this.ptr.drag && this.host.mayEdit()) this.labels.put({ x: c.toScreenX((worldX(this.rig, b.a) + worldX(this.rig, b.b)) / 2), y: c.toScreenY((worldY(this.rig, b.a) + worldY(this.rig, b.b)) / 2), gap: 26, side: 'right', text: v >= 1 ? 'Breaks under its own weight' : `${Math.round(v * 100)}% of what it holds`, tone: 'warn', rank: 6 });
  }

  /** The gun that is being aimed or whose bar is open, or null. */
  private get gun(): Rig['parts'][number] | null {
    const o = this.item?.o, at = o?.t === 'fire' ? o.part : !o && this.sel?.t === 'part' ? this.sel.at : null;
    const p = at === null ? undefined : this.part(at);
    return p && isWeapon(p.kind) ? p : null;
  }

  /** Who is where, as far as it is known; with a gun chosen also those out of view, and whether it throws that far. */
  private drawTargets(): void {
    const c = this.cam, gun = this.gun, { w, h } = this.host.size();
    const reach = gun ? throwOf(gun.kind, this.state.wind) : null, from = gun ? { x: worldX(this.rig, gun.at), y: worldY(this.rig, gun.at) } : this.rig;
    // On a small screen only the nearest: more words than that would hide the picture.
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
    const c = this.cam, p = this.part(at)!, t = throwOf(p.kind, this.state.wind)!;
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
    this.labels.put({ ...q, text: this.miss ? `${this.words()}${this.miss.now ? '' : ` (round ${this.targets().find(q => q.seat === this.miss!.seat)?.round ?? ''})`}${this.miss.blocked ? ', ground in the way' : ''}` : 'nobody known near here', tone: this.miss?.hit && !this.guards.length ? 'good' : 'aim', rank: 8, far: true });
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
        title: t ? targetText(t, this.rig, throwOf(this.part(at)!.kind, this.state.wind)) : 'Nobody is known near here',
        words: this.miss ? `${aimShort(this.miss, this.arrive, this.spread, this.guards)}${blocked ? `, ${blocked === 'hill' ? 'ground' : 'rock'} in the way` : ''}` : 'where it comes down', good: this.miss?.hit === true && !this.guards.length, bad: !!blocked,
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
    if (o.t === 'hop') {
      const j = this.track.jump(o.at);
      if (!j) return null;
      if (!j.happens) return { text: 'No jump: it does not stand on the ground then', bad: true };
      if (j.why) return { text: j.why === 'weak' ? 'Too weak: it does not leave the ground' : 'It does not come down again in this battle', bad: true };
      const at = j.lands === null ? null : this.track.place(null, j.lands);
      if (!at) return null;
      const how = this.endsBadly(o, j.lands!);
      return { text: `Lands at ${seconds(j.lands!)} s${lying(at.tilt)}${how}`, bad: Math.abs(at.tilt) > 55 || how !== '' };
    }
    if (o.t === 'drive' || o.t === 'tilt') {
      const over = this.overAt(o);
      if (over !== null) return { text: `Falls over at ${seconds(over)} s${this.endsBadly(o, o.at + o.len) || (o.t === 'drive' ? '. Balance at the same time would hold it' : '')}`, bad: true };
      const to = o.at + o.len, a = this.track.place(null, o.at), b = this.track.place(null, to);
      if (!a || !b || (this.track.upTo(to)?.ticks ?? 0) < to) return null;
      const how = this.endsBadly(o, to);
      if (how) return { text: `${o.t === 'drive' ? `Moves ${distanceText(Math.abs(b.x - a.x))} to the ${b.x > a.x ? 'right' : 'left'}` : `At ${seconds(to)} s${lying(b.tilt) || ' it stands upright'}`}${how}`, bad: true };
      return o.t === 'drive' ? { text: Math.abs(b.x - a.x) < 25 ? 'It gets nowhere: something is in the way' : `Moves ${distanceText(Math.abs(b.x - a.x))} to the ${b.x > a.x ? 'right' : 'left'}`, bad: Math.abs(b.x - a.x) < 25 } : { text: `At ${seconds(to)} s${lying(b.tilt) || ' it stands upright'}`, bad: false };
    }
    if (o.t === 'fire') {
      const t = this.aimTarget();
      if (t) this.computePath(t);
      if (!this.targets().length) return { text: NOBODY, bad: false };
      const p = this.part(o.part), reach = p && throwOf(p.kind, this.state.wind), near = this.targets()[0]!;
      if (reach && !this.targets().some(q => inReach(reach, q.x - this.rig.x, q.y - this.rig.y))) return { text: outOfReach(reach, near.x - this.rig.x, near.y - this.rig.y) === 'high' ? `${near.name} is too high up for this gun: climb first` : `${near.name} is too far away for this gun: drive closer`, bad: true };
      const say = this.words();
      return this.miss ? { text: `${say.charAt(0).toUpperCase()}${say.slice(1)}${this.miss.blocked ? `: ${BLOCKED[this.miss.blocked]}` : ''}`, bad: this.miss.blocked !== null } : null;
    }
    return null;
  }

  /** The slider of the spin, and the rig as it lands. */
  private drawJump(g: CanvasRenderingContext2D, o: Extract<Order, { t: 'hop' }>): void {
    const j = this.track.jump(o.at), from = this.track.place(null, o.at), v = this.verdict();
    // (In a wide view a label would hide the whole rig.)
    if (!this.host.small()) this.labels.wall(this.onScreen());
    if (j?.lands != null) this.drawGhost(g, j.lands, v?.text ?? '', v?.bad ?? false);
    else if (from && v) this.labels.put({ x: this.cam.toScreenX(from.x), y: this.cam.toScreenY(from.y), gap: 30, text: v.text, tone: 'warn', rank: 8, far: true });
    const s = this.spinner;
    if (!s) return;
    this.labels.wall({ left: s.x - SPIN_WIDE - 38, right: s.x + SPIN_WIDE + 38, top: s.y - 20, bottom: s.y + 20 });
    const spin = o.spin ?? 0, grip = this.host.touch ? 17 : 11;
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(165,217,119,.45)'; g.lineWidth = 37;
    g.beginPath(); g.moveTo(s.x - SPIN_WIDE - 18, s.y); g.lineTo(s.x + SPIN_WIDE + 18, s.y); g.stroke();
    g.strokeStyle = 'rgb(10,15,32)'; g.lineWidth = 35; g.stroke();
    g.strokeStyle = 'rgba(165,217,119,.55)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(s.x - SPIN_WIDE, s.y); g.lineTo(s.x + SPIN_WIDE, s.y); g.moveTo(s.x, s.y - 6); g.lineTo(s.x, s.y + 6); g.stroke();
    g.strokeStyle = '#a5d977'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.knob, s.y); g.stroke();
    // Turning arrows at both ends: which way it will go round.
    g.lineWidth = 2;
    for (const d of [-1, 1]) {
      const x = s.x + d * (SPIN_WIDE + 20), a0 = d > 0 ? Math.PI * 0.8 : Math.PI * 0.2, a1 = d > 0 ? Math.PI * 2.05 : -Math.PI * 1.05;
      g.strokeStyle = spin * d > 0 ? '#d4f5b5' : 'rgba(165,217,119,.7)';
      g.beginPath(); g.arc(x, s.y, 8, a0, a1, d < 0); g.stroke();
      const ex = x + d * 8, ey = s.y + 1;
      g.beginPath(); g.moveTo(ex - 4, ey - 4); g.lineTo(ex, ey + 1); g.lineTo(ex + 4, ey - 4); g.stroke();
    }
    g.fillStyle = 'rgba(14,24,30,.95)'; g.strokeStyle = '#a5d977'; g.lineWidth = 2;
    g.beginPath(); g.arc(s.knob, s.y, grip, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#e6fbd4'; g.font = `600 12px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(spin === 0 ? 'spin' : String(Math.abs(spin)), s.knob, s.y + 0.5);
  }

  /** A pale outline of the rig as it will stand (or lie) at a tick of the last run, with its words. */
  private drawGhost(g: CanvasRenderingContext2D, tick: number, text: string, falling = false): void {
    const at = this.track.place(null, tick);
    if (!at) return;
    // On its side or its roof: say so in the colour of a warning.
    const over = falling || Math.abs(at.tilt) > 55;
    const low = this.outline(g, at, over ? 'rgba(255,170,130,.75)' : 'rgba(200,244,170,.7)', false);
    this.labels.put({ x: this.cam.toScreenX(at.x), y: low, gap: 12, side: 'below', text, tone: over ? 'warn' : 'good', rank: 8, far: true });
  }

  /** The rig at another place, in lines. Returns the height of its lowest part on the screen. */
  private outline(g: CanvasRenderingContext2D, at: { x: number; y: number; tilt: number }, color: string, dashed: boolean): number {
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
      low = Math.max(low, Y(p.at) + (p.kind === 'wheel' ? 8 * c.k : 0));
      if (p.kind !== 'wheel') continue;
      g.beginPath(); g.arc(X(p.at), Y(p.at), Math.max(2.5, 8 * c.k), 0, Math.PI * 2); g.stroke();
    }
    g.setLineDash([]);
    return low;
  }

  /** A ring and its name on the gun whose lane is open, so it is plain which one is being aimed. */
  private markGun(g: CanvasRenderingContext2D): void {
    if (this.lane === 'move' || this.lane === 'lean' || this.lane === 'core' || this.ghost || this.ghostPart || !this.host.mayEdit()) return;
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

  /** The tick at which the rig goes over during a bar, or up to two seconds later; null: it does not. */
  private overAt(o: { at: number; len: number }): number | null { return this.track.falls(o.at, o.at + o.len + 120); }

  /** A drive: the way the Core goes, with an end mark. */
  private drawWay(g: CanvasRenderingContext2D, o: Order): void {
    if (o.t === 'tilt' || o.t === 'drive') {
      // How the rig stands at the end of it; or where it goes over.
      const to = o.at + o.len, end = Math.min(to, this.track.upTo(to)?.ticks ?? 0), over = this.overAt(o);
      if (over !== null) this.drawGhost(g, over, `Falls over at ${seconds(over)} s`, true);
      else if (o.t === 'tilt' && end > o.at) { const v = this.verdict(); this.drawGhost(g, end, v?.text ?? '', v?.bad ?? false); }
      if (o.t === 'tilt') return;
    }
    const way = o.t === 'drive' ? this.wayOf(o.at, o.at + o.len + 20) : null;
    if (!way) return;
    const c = this.cam;
    g.strokeStyle = 'rgba(127,208,226,.9)';
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.setLineDash([2, 7]);
    g.beginPath();
    for (let i = 0; i < way.length; i += 2) g.lineTo(c.toScreenX(way[i]!), c.toScreenY(way[i + 1]!));
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    const ex = c.toScreenX(way[way.length - 2]!), ey = c.toScreenY(way[way.length - 1]!);
    g.arc(ex, ey, 9, 0, Math.PI * 2);
    g.stroke();
    const v = this.overAt(o as Extract<Order, { t: 'drive' }>) === null ? this.verdict() : null;
    if (v) this.labels.put({ x: ex, y: ey, gap: 16, text: v.text, tone: v.bad ? 'warn' : 'info', rank: 7, far: true });
  }

  /** Middle of a selected thing on the screen, for the bar beside it. */
  anchor(): { x: number; y: number } | null {
    const s = this.sel, c = this.cam;
    if (s?.t === 'beam') return { x: c.toScreenX((worldX(this.rig, s.a) + worldX(this.rig, s.b)) / 2), y: c.toScreenY((worldY(this.rig, s.a) + worldY(this.rig, s.b)) / 2) };
    if (s?.t === 'part') return { x: c.toScreenX(worldX(this.rig, s.at)), y: c.toScreenY(worldY(this.rig, s.at)) };
    return s ? { x: c.toScreenX(this.rig.x), y: c.toScreenY(this.rig.y) } : null;
  }

  plan(): Plan { return this.model.plan(); }
  tell(text: string): void { this.host.say(text); }
}

/** What is said wherever nobody is known. */
export const NOBODY = 'Nobody in sight. Drive toward the middle, or fire to see who answers.';

/** ", leaning 12°" */
const lying = (tilt: number): string => (Math.abs(tilt) > 125 ? ', on its roof' : Math.abs(tilt) > 55 ? ', on its side' : Math.abs(tilt) >= 4 ? `, leaning ${Math.abs(tilt)}°` : '');

/** Why a beam or part cannot go there, in a word or two at the finger. The whole sentence follows if it is let go. */
function short(code: string): string {
  switch (code) {
    case 'MONEY': return 'Too dear';
    case 'REACH': return 'Too far';
    case 'SAME': return 'Already there';
    case 'ALONG': return 'On another beam';
    case 'BEAMS': case 'PARTS': return 'No more allowed';
    case 'ROUND': return 'Not yet for sale';
    case 'GRID': return 'Outside';
    default: return 'Not here';
  }
}
