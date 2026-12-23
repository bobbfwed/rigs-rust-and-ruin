// Planning: what the player's hand does to the plan. Holds the tool, the selection and the running drag,
// turns taps and drags into changes of the plan model, and says what the picture has to show. What is
// allowed and what it costs always comes from the simulation.

import type { Renderer } from '../../render/index';
import type { UiSound } from '../../audio/index';
import type { BuildView } from '../../render/build';
import { FONT } from '../../render/palette';
import {
  FUEL_HOP_MIN, GRID, MATERIALS, PARTS, SHELLS, aimPath, beamTargets, canBeam, fuelCost, fuelLeft, fuelTank, groundOf, inArc, materialIndex, mendOps, partIndex, restLoads, shellIndex, shellPath,
  standing, turnBetween, whereabouts, wholeAngle,
} from '../../sim/index';
import type { BuildOp, JointKey, MatchState, MaterialId, Order, PartId, Plan, Rig } from '../../sim/index';
import { SIZES, aimOf, drawAim, handleOf, tag } from './aimArt';
import type { AimShape, AimSizes } from './aimArt';
import { hitTest, jointsOf, pickPoint, pointsAround, worldX, worldY } from './hit';
import type { GridPoint, Hit } from './hit';
import { PlanModel } from './planModel';
import type { OrderItem } from './planModel';
import { lifted } from './pointer';
import type { Drag, Pointers, Press } from './pointer';
import { isMaterial } from './tileArt';
import { STEP, blocksOf, busyOf, fitStart, groupOf, isGuard, isWeapon, laneOf, lanesOf, loadedAt, roomFrom, seconds } from './timelineMath';
import type { LaneId } from './timelineMath';
import { MotionTrack } from './track';

export type Tool = MaterialId | PartId | 'cut';
export type Sel = { t: 'beam'; a: JointKey; b: JointKey } | { t: 'part'; at: JointKey } | { t: 'core' } | null;
export type MoveKind = 'left' | 'right' | 'hop' | 'brace';
export type LeanKind = 'leanl' | 'leanr';
export type OrderKind = MoveKind | LeanKind | 'fire' | 'guard' | 'overcharge' | 'eject';
type View = 'rig' | 'aim' | 'map' | 'free';

export const MAT_NAME: Record<MaterialId, string> = { timber: 'Timber', steel: 'Steel', stone: 'Stone', cable: 'Cable', plate: 'Plate', reactive: 'Reactive' };
export const MATS: readonly MaterialId[] = ['timber', 'steel', 'stone', 'cable', 'plate', 'reactive'];

export const kindOf = (o: Order): OrderKind => (o.t === 'drive' ? (o.dir < 0 ? 'left' : 'right') : o.t === 'tilt' ? (o.dir < 0 ? 'leanl' : 'leanr') : o.t);
export const MOVES: readonly MoveKind[] = ['left', 'right', 'hop', 'brace'];
export const LEANS: readonly LeanKind[] = ['leanl', 'leanr'];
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
  leanKind: LeanKind = 'leanr';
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
  get sizes(): AimSizes { return this.host.touch ? SIZES.touch : SIZES.mouse; }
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
    if (!this.track.busy) return false;
    const done = this.track.work(this.ptr.drag ? 5 : 8);
    if (done) { this.pathKey = ''; if (this.ran !== this.model.version && this.wantRun === 0) this.wantRun = now; }
    return done;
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
    if (r.dropped) this.host.say(r.dropped === 1 ? 'Its order was removed too' : `Its ${r.dropped} orders were removed too`);
    this.after();
    return true;
  }

  private no(text: string): void { this.host.say(text); this.host.sound('refused'); }
  private after(): void { this.refresh(); this.host.changed(); }

  undo(): void { if (this.host.mayEdit() && this.model.undo()) { this.armed = null; this.card = false; this.after(); } }
  redo(): void { if (this.host.mayEdit() && this.model.redo()) { this.armed = null; this.card = false; this.after(); } }

  mendAll(): void {
    const ops = mendOps(this.rig);
    if (ops.length && this.build(...ops)) this.host.say(this.rig.beams.some(b => b.wear > 0) || this.rig.parts.some(p => p.wear > 0) ? 'Mended as far as the money goes' : 'Everything is mended');
  }

  /** What "mend all" would cost, or 0. */
  mendAllCost(): number {
    const ops = mendOps(this.rig);
    const q = ops.length ? this.model.quote(...ops) : null;
    return q?.ok ? q.cost : 0;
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
    if (kind !== 'hop' && kind !== 'leanl' && kind !== 'leanr') return null;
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
    if (lane === 'move' || lane === 'lean') this.order = null;
    const last = [...this.model.items].filter(i => laneOf(i.o) === lane && i.o.t === kind).sort((a, b) => a.o.at - b.o.at).at(-1)?.o as { angle?: number; power?: number; fuse?: number } | undefined;
    const make = (at: number): Order => {
      switch (kind) {
        case 'left': case 'right': return { t: 'drive', at, len: STEP, dir: kind === 'left' ? -1 : 1 };
        case 'brace': return { t: 'brace', at, len: STEP };
        case 'leanl': case 'leanr': return { t: 'tilt', at, len: STEP, dir: kind === 'leanl' ? -1 : 1 };
        case 'hop': return { t: 'hop', at, angle: last?.angle ?? (right ? 60 : 120), power: Math.min(last?.power ?? 80, Math.max(FUEL_HOP_MIN, this.fuel())) };
        case 'guard': return { t: 'guard', at, len: STEP, part: part! };
        case 'overcharge': return { t: 'overcharge', at, angle: right ? 10 : 170 };
        case 'eject': return { t: 'eject', at, angle: right ? 60 : 120 };
        case 'fire': return this.shotFor(part!, at);
      }
    };
    const no = this.notMove(kind);
    if (no) { this.no(no); return null; }
    const probe = make(0);
    const long = 'len' in probe;
    const blocks = blocksOf(this.model.items, groupOf(probe), this.rig);
    const at = fitStart(blocks, want, long ? STEP : busyOf(probe, this.rig), STEP, long);
    if (at === null) {
      this.host.say(kind === 'fire' ? 'No room: it is still reloading' : kind === 'overcharge' || kind === 'eject' ? 'Only once in a battle' : 'No room here');
      return null;
    }
    const r = this.model.add(make(at), tag);
    if (!r.ok) { this.no(r.message); return null; }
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
    this.host.sound('order');
    this.after();
    return guns.length;
  }

  /** A shot like this gun's last one before `at`, or else its first, or else the way it points. */
  private shotFor(gun: JointKey, at: number): Order {
    const shots = this.model.items.map(i => i.o).filter((o): o is Extract<Order, { t: 'fire' }> => o.t === 'fire' && o.part === gun).sort((a, b) => a.at - b.at);
    const like = shots.filter(o => o.at <= at).at(-1) ?? shots[0];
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
    if (isMove(k)) this.moveKind = k; else if (k === 'leanl' || k === 'leanr') this.leanKind = k;
    this.showAim();
  }

  changeOrder(patch: Partial<Record<'at' | 'len' | 'angle' | 'power' | 'fuse' | 'spin', number>>, tag: string | null = null): boolean {
    const it = this.item;
    if (!it || !this.host.mayEdit()) return false;
    if (patch.angle !== undefined && it.o.t === 'fire') return this.aimGun(it, patch.angle, (patch.power ?? it.o.power), tag);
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
      : kind === 'brace' ? { t: 'brace', at, len } : kind === 'leanl' || kind === 'leanr' ? { t: 'tilt', at, len, dir: kind === 'leanl' ? -1 : 1 } : kind === 'hop' ? { t: 'hop', at, angle, power: Math.min(80, this.fuel(it.id)) }
        : kind === 'overcharge' ? { t: 'overcharge', at, angle } : { t: 'eject', at, angle };
    if ('len' in o) o.len = Math.min(len, roomFrom(blocksOf(this.model.items, groupOf(o), this.rig, it.id), at));
    if (o.t === 'tilt') while (o.len > STEP / 5 && fuelCost(o) > this.fuel(it.id)) o.len -= STEP / 5;
    if (isMove(kind)) this.moveKind = kind; else if (kind === 'leanl' || kind === 'leanr') this.leanKind = kind;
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
   * Aims a shot. A gun turns only so far around the way it is bolted on, but turning the mount costs
   * nothing: if all its shots still fit, that is done by itself. `base`: the building before the drag.
   */
  private aimGun(it: OrderItem, angle: number, power: number, tag: string | null, base: readonly BuildOp[] = this.model.build): boolean {
    const o = it.o as Extract<Order, { t: 'fire' }>;
    const before = this.mountBefore(base, o.part);
    const kind = this.part(o.part)!.kind;
    const arc = PARTS[partIndex(kind)]!.arc;
    const others = this.model.items.filter(i => i.id !== it.id && i.o.t === 'fire' && i.o.part === o.part).map(i => (i.o as { angle: number }).angle);
    let build: readonly BuildOp[] = base;
    if (inArc(angle, before, arc) !== angle) {
      // As little further round as it takes.
      const d = turnBetween(before, angle);
      const facing = wholeAngle(angle - Math.sign(d) * arc);
      if (others.every(a => inArc(a, facing, arc) === a)) build = [...base, { t: 'part', at: o.part, kind, facing }];
      else { angle = inArc(angle, before, arc); this.stuck = true; }
    }
    const items = this.model.items.map(i => (i.id === it.id ? { id: i.id, o: { ...o, angle, power } } : i));
    const r = this.model.set(build === base && base === this.model.build ? this.model.build : build, items, tag);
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
    this.pathSplit = -1;
    this.pathAngle = t.angle;
    if (t.part !== null && (!o || o.t === 'fire')) {
      const p = this.part(t.part);
      if (!p || !isWeapon(p.kind)) return;
      const fuse = o && 'fuse' in o ? o.fuse : undefined;
      const from = run && run.rig.parts.some(q => q.at === t.part && q.kind === p.kind) ? { ...run, rig: { ...run.rig, parts: run.rig.parts.map(q => (q.at === t.part ? { ...q, facing: p.facing } : q)) } } : null;
      const s = aimPath(this.state, this.seat, this.model.plan(), { part: t.part, at, angle: t.angle, power: t.power, ...(fuse ? { fuse } : {}) }, from);
      if (s) { this.path = s.points; this.pathSplit = s.splitAt; this.pathAngle = s.angle; }
    } else if (o?.t === 'overcharge') {
      const c = this.track.place(null, at) ?? this.rig;
      this.path = shellPath(groundOf(this.state), this.state.wind, shellIndex('surge'), c.x, c.y, t.angle, 100).points;
    } else if (o?.t === 'hop') {
      const j = this.track.jump(at);
      this.path = j?.happens ? this.wayOf(at, j.lands ?? at + 240) : null;
    } else if (o && run) this.path = this.wayOf(at, at + 150);
  }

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
        if (it.o.t === 'fire') this.aimGun(it, a.angle, a.power, 'aim', base);
        else {
          // No more power than there is fuel for.
          const most = it.o.t === 'hop' ? Math.min(100, this.fuel(id)) : 100;
          this.stuck = it.o.t === 'hop' && a.power > most;
          this.model.replace(id, { ...it.o, angle: a.angle, ...('power' in it.o ? { power: Math.min(a.power, most) } : {}) } as Order, 'aim');
          this.after();
        }
        this.keepEndInView();
      },
      up: (): void => { free(); this.card = this.order !== null; this.showAim(); this.host.changed(); },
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
    // Under the rig; on a small screen there is no room there, so in the corner that the jump leaves free.
    const small = this.host.small(), right = turnBetween(90, o.angle) < 0;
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
    if (!p || p.length < 4) return;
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
    const t = this.aimTarget();
    if (!t) { this.showRig(); return; }
    this.view = 'aim';
    this.computePath(t);
    const [bx0, by0, bx1, by1] = this.box();
    let x0 = bx0, y0 = by0, x1 = bx1, y1 = by1;
    const p = this.path;
    const jump = t.item?.o.t === 'hop';
    // The whole rig has to fit where it lands.
    if (p && jump) { const r = (bx1 - bx0) * 0.6, ex = p[p.length - 2]!, ey = p[p.length - 1]!; x0 = Math.min(x0, ex - r); x1 = Math.max(x1, ex + r); y1 = Math.max(y1, ey + r); }
    if (p) for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]!); x1 = Math.max(x1, p[i]!); y0 = Math.min(y0, p[i + 1]!); y1 = Math.max(y1, p[i + 1]!); }
    const gx = t.part === null ? this.rig.x : worldX(this.rig, t.part), gy = t.part === null ? this.rig.y : worldY(this.rig, t.part);
    const c = this.cam;
    const room = this.sizes.far + this.sizes.grip + 14;
    // The handle has a size on the screen, so the room it needs in the world depends on the zoom.
    for (let i = 0; i < 4; i++) {
      let m = room / c.tk;
      if (jump && this.host.small()) m = Math.min(m, (by1 - by0) * 1.3); // or it would zoom out for ever
      c.fitBox(Math.min(x0, gx - m), Math.min(y0, gy - m), Math.max(x1, gx + m), Math.max(y1, Math.min(gy + m, by1 + 20), jump && !this.host.small() ? by1 + 74 / c.tk : 0), 14, this.host.small() ? 2.4 : 3.2);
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
    const end = (): void => { this.reachFrom = null; this.ghost = null; this.finger = null; };
    return {
      move: (x, y): void => {
        const a = lifted(p, x, y);
        this.finger = p.touch ? { x, y } : null;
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
    const end = (): void => { this.ghostPart = null; this.finger = null; };
    return {
      move: (x, y): void => {
        const a = lifted(p, x, y);
        this.finger = p.touch ? { x, y } : null;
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
    const what = hitTest(this.rig, this.cam, x, y, p.touch, build);
    if (button === 2) {
      if (!edit) return null;
      if (what.t === 'beam') this.build({ t: 'cut', a: what.a, b: what.b });
      else if (what.t === 'joint' && this.part(what.k)) this.build({ t: 'unpart', at: what.k });
      return null;
    }
    return {
      move: (px, py): void => {
        if (Math.hypot(px - x, py - y) < (p.touch ? 9 : 4)) return;
        const from = what.t === 'joint' ? what.k : what.t === 'beam' ? what.near : null;
        let next: Drag;
        if (from !== null && build && this.tool !== 'cut') next = this.beamDrag(p, from);
        else if (this.armed !== null && build && this.reachable(x, y) !== null) next = this.beamDrag(p, this.armed);
        else if (what.t === 'joint' && edit && !build && isWeapon(this.part(what.k)!.kind)) { this.pickPart(what.k); next = this.aimDrag(this.aimTarget()!, 0, 0); }
        else next = pan();
        this.ptr.swap(next);
        next.move(px, py);
      },
      up: () => this.tap(what, x, y, build),
      cancel: () => undefined,
    };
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
      else if (what.t === 'joint' && this.part(what.k)) this.build({ t: 'unpart', at: what.k });
      else if (what.t === 'joint') this.host.say('Tap a beam or a part to remove it');
      this.host.changed();
      return;
    }
    if (what.t === 'joint') {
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
    let worst = 0;
    for (const v of this.loads) worst = Math.max(worst, Math.abs(v));
    return {
      rig: this.rigShown(),
      loads: this.closeUp && this.host.mayEdit() ? this.loads : null,
      reach: from !== null ? { from, radius: MATERIALS[materialIndex(this.mat)]!.reach } : null,
      ghost: this.ghost ?? null,
      ghostPart: this.ghostPart ?? null,
      joint: this.armed,
      beam: beam >= 0 ? beam : null,
      strainLabel: this.ptr.drag ? '' : worst >= 1 ? 'Breaks under its own weight' : `${Math.round(worst * 100)}% of what it holds`,
      finger: this.finger,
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
    const { w } = this.host.size();
    const c = this.cam;
    const it = this.item?.o;
    if (it && !('angle' in it)) this.drawWay(g, it);
    this.markGun(g);
    const t = this.aimTarget();
    if (!t) return;
    this.computePath(t);
    const s = this.shape(t);
    const at = it?.at ?? 0;
    const place = it ? this.track.place(t.part, at) : null;
    const px = place ? c.toScreenX(place.x) : 0, py = place ? c.toScreenY(place.y) : 0;
    const p = t.part !== null ? this.part(t.part) : undefined;
    const arc = p && isWeapon(p.kind) ? { mid: p.facing, half: PARTS[partIndex(p.kind)]!.arc } : p?.kind === 'dome' ? { mid: p.facing, half: 65 } : null;
    if (it?.t === 'hop') this.drawJump(g, it);
    const label = it?.t === 'hop' ? `${t.angle}°   ${t.power}%   fuel ${fuelCost(it)}${this.stuck ? ', all there is' : ''}` : this.stuck ? `${t.angle}°  as far as its other shots allow` : t.item || p?.kind === 'dome' ? `${t.angle}°${t.fixed ? '' : `   ${t.power}%`}` : 'Drag to aim a shot';
    drawAim(g, {
      ...s, sizes: this.sizes, arc, path: this.path, sx: x => c.toScreenX(x), sy: y => c.toScreenY(y),
      from: place && Math.hypot(px - s.x, py - s.y) > (it?.t === 'hop' ? 60 : 14) ? { x: px, y: py, text: `at ${seconds(at)} s` } : null,
      label, held: this.aiming && this.host.touch, W: w, topPad: Math.max(this.host.view().t, this.host.small() ? 60 : 76),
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

  /** The slider of the spin, and the rig as it lands. */
  private drawJump(g: CanvasRenderingContext2D, o: Extract<Order, { t: 'hop' }>): void {
    const { w } = this.host.size();
    const j = this.track.jump(o.at);
    const from = this.track.place(null, o.at);
    if (j && !j.happens && from) {
      tag(g, this.cam.toScreenX(from.x), this.cam.toScreenY(from.y) - 44, 'No jump: it does not stand on the ground then', 'center', '#ffb4a0', 'rgba(255,130,100,.7)', w);
    } else if (j?.why && from) {
      const text = j.why === 'weak' ? 'Too weak: it does not leave the ground' : 'It does not come down again in this battle';
      // (On a small screen the slider lies at the same height: beside it, then.)
      const p = this.host.small() ? this.spinner : null, x = this.cam.toScreenX(from.x), side = p ? Math.sign(x - p.x) : 0;
      tag(g, p ? p.x + side * (SPIN_WIDE + 48) : x, p ? p.y : this.cam.toScreenY(this.box()[3]) + 16, text, side > 0 ? 'left' : side < 0 ? 'right' : 'center', '#ffcdb4', 'rgba(255,150,110,.7)', w);
    } else if (j?.lands != null) this.drawGhost(g, j.lands, `lands at ${seconds(j.lands)} s`);
    const s = this.spinner;
    if (!s) return;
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

  /** A pale outline of the rig as it will stand (or lie) at a tick of the last run. */
  private drawGhost(g: CanvasRenderingContext2D, tick: number, text: string, falling = false): void {
    const at = this.track.place(null, tick);
    if (!at) return;
    const c = this.cam, a = (-at.tilt * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const X = (k: JointKey): number => c.toScreenX(at.x + (worldX(this.rig, k) - this.rig.x) * cos - (worldY(this.rig, k) - this.rig.y) * sin);
    const Y = (k: JointKey): number => c.toScreenY(at.y + (worldX(this.rig, k) - this.rig.x) * sin + (worldY(this.rig, k) - this.rig.y) * cos);
    // On its side or its roof: say so in the colour of a warning.
    const over = falling || Math.abs(at.tilt) > 55;
    g.strokeStyle = over ? 'rgba(255,170,130,.75)' : 'rgba(200,244,170,.7)';
    g.lineWidth = Math.max(1.4, Math.min(3, c.k));
    g.lineCap = 'round';
    g.beginPath();
    for (const b of this.rig.beams) { g.moveTo(X(b.a), Y(b.a)); g.lineTo(X(b.b), Y(b.b)); }
    // The cradle and the Core in it are not beams of the plan.
    const cx = c.toScreenX(at.x), cy = c.toScreenY(at.y);
    for (let i = 0; i < 4; i++) { const e = a + Math.PI / 4 + (i * Math.PI) / 2, f = e + Math.PI / 2, d = CRADLE * Math.SQRT2 * c.k; g.moveTo(cx + Math.cos(e) * d, cy + Math.sin(e) * d); g.lineTo(cx + Math.cos(f) * d, cy + Math.sin(f) * d); }
    g.moveTo(cx + CRADLE * 0.7 * c.k, cy); g.arc(cx, cy, CRADLE * 0.7 * c.k, 0, Math.PI * 2);
    g.stroke();
    let low = -Infinity;
    for (const p of this.rig.parts) {
      low = Math.max(low, Y(p.at));
      if (p.kind !== 'wheel') continue;
      g.beginPath(); g.arc(X(p.at), Y(p.at), Math.max(2.5, 8 * c.k), 0, Math.PI * 2); g.stroke();
    }
    const lie = falling ? '' : Math.abs(at.tilt) > 125 ? ', on its roof' : over ? ', on its side' : Math.abs(at.tilt) >= 4 ? `, leaning ${Math.abs(at.tilt)}°` : '';
    tag(g, c.toScreenX(at.x), Math.min(low + 24, this.host.size().h - this.host.view().b - 14), text + lie, 'center', over ? '#ffcdb4' : '#dcf7c4', over ? 'rgba(255,150,110,.7)' : 'rgba(165,217,119,.6)', this.host.size().w);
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
    if (!on) return;
    // On the side away from the barrel.
    const a = this.aimTarget()?.angle ?? this.part(at)!.facing;
    const left = Math.abs(turnBetween(0, a)) < 90;
    tag(g, x + (left ? -1 : 1) * (r + 7), y, lanesOf(this.rig).find(l => l.id === this.lane)!.name, left ? 'right' : 'left', '#ffe7c4', 'rgba(255,190,110,.75)', this.host.size().w);
  }

  /** A drive: the way the Core goes, with an end mark. */
  private drawWay(g: CanvasRenderingContext2D, o: Order): void {
    if (o.t === 'tilt' || o.t === 'drive') {
      // How the rig stands at the end of it; or where it goes over, up to two seconds later.
      const to = o.at + o.len, end = Math.min(to, this.track.upTo(to)?.ticks ?? 0), over = this.track.falls(o.at, to + 120);
      if (over !== null) this.drawGhost(g, over, `falls over at ${seconds(over)} s`, true);
      else if (o.t === 'tilt' && end > o.at) this.drawGhost(g, end, `at ${seconds(end)} s`);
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
    g.arc(c.toScreenX(way[way.length - 2]!), c.toScreenY(way[way.length - 1]!), 9, 0, Math.PI * 2);
    g.stroke();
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
