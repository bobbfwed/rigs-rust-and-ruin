// The game screen: planning, rehearsal, battle and the summary after it, all over one picture. It follows
// the room, owns the panels, and draws a frame when something moves. Lives as long as the match is shown.

import './game.css';
import type { AppController } from '../../app/controller';
import { clockText, listNames } from '../../app/lobby';
import { planningWaitsFor, stillIn } from '../../session/room';
import type { Room } from '../../session/room';
import type { BattleRunner } from '../../session/battleRun';
import { CORE_MEND_MAX, FLAK_SHOTS, MATERIALS, PARTS, combatDone, coreMendCost, incomeForecast, materialIndex, partIndex, seesNow, startRehearsal, stepCombat, whereabouts } from '../../sim/index';
import type { BuildOp, Combat, MatchState, MaterialId, Order, PartId, Rig, Ruin } from '../../sim/index';
import { chatSlot } from '../chat/chatDock';
import { connectionBanner, messageStrip } from '../common';
import { askConfirm } from '../confirmDialog';
import { actionButton, append, h, morph, on } from '../dom';
import type { Child } from '../dom';
import { COLORS, emblem } from '../icons';
import { PLAYER_COLOR_IDS } from '../../session/playerColors';
import { EV, EV_STRIDE, LOST } from '../../sim/physics';
import { HINTS, line } from '../lines';
import type { LineKind } from '../lines';
import { BattleCam } from './battleCam';
import { Dock, KIND_NAME, artOf, nameOf } from './dock';
import { Editor, MATS, NOBODY, MAT_NAME, MOVES, kindOf } from './editor';
import type { OrderKind, Tool } from './editor';
import { Hints } from './hints';
import type { HintId } from './hints';
import { worldX, worldY } from './hit';
import { drawCrates, drawLastSeen } from './marks';
import { MiniMap } from './miniMap';
import { spotsOf } from './miniMap';
import type { Spot } from './miniMap';
import { playerRow, playerStrip, saveRecord, waitingRows } from './people';
import { Picture } from './picture';
import type { Who } from './picture';
import { art } from './pictures';
import type { Art } from './pictures';
import { PlanModel } from './planModel';
import { Pointers } from './pointer';
import type { Drag, Press } from './pointer';
import type { Box } from './labels';
import { ShotLog, shotTitle } from './shotLog';
import type { ShotReport } from './shotLog';
import { pauseAfter, sendsNow } from './sending';
import { heardText, incomeText, listOf, outText, summarize } from './report';
import type { SeatReport } from './report';
import { sound } from './sound';
import { soundRow } from '../soundRow';
import { isMaterial, tilePicture } from './tileArt';
import { PART_NAME, ROUND_TICKS, STEP, isGuard, isWeapon, laneOf, lanesOf, leanText, loadedAt, salvoTime, seconds } from './timelineMath';

const SHOP: readonly PartId[] = ['wheel', 'cannon', 'scatter', 'thruster', 'mortar', 'flak', 'repair', 'drill', 'cluster', 'emp', 'dome', 'railgun', 'howitzer'];
const TIP: Record<MaterialId | PartId, string> = {
  timber: 'Light and cheap, but weak.', steel: 'Long and strong both ways. Heavy.', stone: 'Very strong when squeezed, weak when pulled.',
  cable: 'Very long. Only holds when pulled.', plate: 'Armour: soaks up hits, poor as a frame.', reactive: 'Swallows one explosion.',
  wheel: 'Rolls. More wheels pull harder.', thruster: 'Makes hops higher.', cannon: 'A good arc and a round crater.', scatter: 'Short range, seven pellets.',
  mortar: 'High over walls, wide crater.', flak: 'Shoots down shells while it is on, but never a railgun\'s.', repair: 'Mends what is near it after each battle.',
  drill: 'Bores in and goes off deep down.', cluster: 'Splits above the target.', emp: 'Switches off guns and shields.', dome: 'A shield toward one side while it is on. EMP goes through.',
  railgun: 'Straight through a ridge. Kicks hard.', howitzer: 'Very far, a huge crater.',
};
/** Names that fit under a small picture. */
const SHORT: Partial<Record<Tool, string>> = { repair: 'Repair', reactive: 'React.', cut: 'Remove' };
const SHORT_KIND: Partial<Record<OrderKind, string>> = { left: 'Left', right: 'Right' };
const NEXT: Record<Ruin['kind'], string> = { storm: 'STORM NEXT ROUND', crumble: 'BREAKS OFF NEXT ROUND', flood: 'WATER NEXT ROUND', none: 'STORM NEXT ROUND' };
const nextText = (r: Ruin): string | null => (r.next.left === r.left && r.next.right === r.right && r.next.floor === r.floor ? null : NEXT[r.kind]);

type PanelId = 'none' | 'people' | 'help';
interface Summary { before: MatchState; after: MatchState; rows: SeatReport[]; words: string; saw: string; heard: string; shots: readonly ShotReport[]; losses: readonly string[] }
interface Rehearsal { c: Combat; time: number; cam: { x: number; y: number; k: number }; beams: number }

export class GameScreen {
  readonly el: HTMLElement;
  readonly pic: Picture;
  ed: Editor | null = null;
  summary: Summary | null = null;
  rehearsal: Rehearsal | null = null;

  private readonly ptr: Pointers;
  private readonly dock: Dock;
  private readonly cam: BattleCam;
  private readonly hints: Hints;
  private readonly mini: MiniMap;
  /** A line of the running battle: who was knocked out, what was found. */
  private readonly feed = h('div', { class: 'feed', attrs: { 'aria-live': 'polite', 'data-panel': 'feed' }, hidden: true });
  private readonly top = h('div', { class: 'hud-top' });
  private readonly left = h('div', { class: 'side side-left panel', attrs: { 'data-panel': 'left' } });
  private readonly right = h('div', { class: 'side side-right panel scrolls', attrs: { 'data-panel': 'right' } });
  private readonly more = h('span', { class: 'more', attrs: { 'aria-hidden': 'true' }, hidden: true }, art('down'));
  private readonly row = h('div', { class: 'float-row' });
  private readonly strip = h('div', { class: 'strip panel', attrs: { 'data-panel': 'strip' }, hidden: true });
  private readonly cardHost = h('div', { class: 'card-host' });
  private readonly notes = h('div', { class: 'notes' });
  private readonly sheet = h('div', { class: 'sheet-host' });
  private readonly toast = h('div', { class: 'say', attrs: { role: 'status', 'aria-live': 'polite' }, hidden: true });
  private readonly shade = h('div', { class: 'hurry', attrs: { 'aria-hidden': 'true' } });
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  private readonly off: (() => void)[] = [];

  private raf = 0;
  private lastFrame = 0;
  private lastDraw = 0;
  private lastTouch = 0;
  private gone = 0;
  private dirty = true;
  private sizeDirty = true;
  private planKey = '';
  /** Key of the ground and rigs the picture shows while planning. */
  private sceneKey = '';
  private battle: Combat | null = null;
  private battleBefore: MatchState | null = null;
  private runner: BattleRunner | null = null;
  private orders: { key: string; list: Order[] } = { key: '', list: [] };
  private panel: PanelId = 'none';
  private clockShown = '';
  private toastTimer = 0;
  private sentVersion = 0;
  private sendAt = 0;
  private refusedText = '';
  private W = 0;
  private H = 0;
  private shift = false;
  /** The match is over and its last battle is being summed up; called when that has been read. */
  private onOver: (() => void) | null = null;
  /** Out, and nobody left to wait for: every battle runs to its end at once. */
  private rush = false;
  /** Seed of the match in which the extra money for a poor start has been mentioned. */
  private extraTold = -1;
  private dockTop = 0;
  private dense = false;
  /** The material stays chosen from round to round. */
  private lastTool: MaterialId | null = null;
  private stripFor: Combat | null = null;
  private pads = { l: 0, t: 0, r: 0, b: 0 };
  private cardPad = 0;
  private late = false;

  constructor(private readonly ctrl: AppController) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.pic = new Picture(this.touch, calm, false);
    this.el = h('div', { class: 'game-live', attrs: { 'data-picture': '' } });
    this.ptr = new Pointers(this.pic.canvas, this.el, {
      press: (p, b): Drag | null => this.press(p, b),
      pinch: (dx, dy, f, x, y): void => { this.pan(dx, dy); this.pic.r.camera.zoomAt(f, x, y); this.pic.r.camera.snap(); },
      wheel: (x, y, f): void => { this.moved(); this.pic.r.camera.zoomAt(f, x, y); },
      changed: (): void => { this.lastTouch = performance.now(); this.dirty = true; },
    });
    this.dock = new Dock(this.ptr, () => this.changed(), () => this.small(), () => this.shift);
    this.cam = new BattleCam(this.pic.r.camera, () => this.small());
    this.cam.eyes = this.pic.r.eyes;
    this.hints = new Hints(id => this.hintAt(id));
    this.mini = new MiniMap(this.ptr, (x, y) => { this.moved(); const c = this.pic.r.camera; c.lookAt(x + (c.padR - c.padL) / 2 / c.tk, y + (c.padB - c.padT) / 2 / c.tk); }, () => this.small());
    const turn = h('div', { class: 'turn' }, h('p', { text: 'Turn your phone sideways to play.' }));
    this.el.append(this.pic.canvas, this.shade, this.left, this.right, this.more, this.row, this.mini.el, this.dock.el, this.strip, this.top, this.cardHost, this.hints.el, this.notes, this.feed, this.sheet, this.toast, turn);
    this.wire();
    this.raf = requestAnimationFrame(this.frame);
  }

  // --- small helpers --------------------------------------------------------------------------------

  small(): boolean { return window.innerHeight < 520; }
  private get room(): Room { return this.ctrl.room!; }
  private changed(): void { this.dirty = true; this.lastTouch = performance.now(); }

  say(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toast.hidden = true; }, 1600 + text.length * 32);
  }

  private mayEdit(): boolean {
    const o = this.ctrl.state.online;
    const seat = this.ctrl.mySeat;
    if (!o || seat === null || !this.ed || this.rehearsal || this.summary || this.ctrl.paused || o.status === 'closed') return false;
    const s = this.room.seats[seat];
    return o.client.mayPlan && !s?.autopilot && !s?.ready;
  }

  private wire(): void {
    const listen = (t: EventTarget, type: string, fn: (e: Event) => void): void => { t.addEventListener(type, fn); this.off.push(() => t.removeEventListener(type, fn)); };
    listen(this.right, 'scroll', () => this.moreParts());
    listen(window, 'resize', () => { this.sizeDirty = true; });
    listen(window, 'keydown', e => this.key(e as KeyboardEvent));
    listen(window, 'keyup', e => { if ((e as KeyboardEvent).key === 'Shift') this.shift = false; });
    listen(window, 'blur', () => { this.shift = false; });
    listen(this.el, 'pointerdown', e => { this.shift = (e as PointerEvent).shiftKey; });
    listen(document, 'visibilitychange', () => { if (document.hidden) this.send(true); });
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    sound.ambience(false);
    this.send(true);
    if (this.runner) this.runner.onTick = null;
    for (const f of this.off) f();
    this.ptr.dispose();
    this.pic.destroy();
    clearTimeout(this.toastTimer);
    if (current === this) current = null;
  }

  // --- following the room -----------------------------------------------------------------------------

  /** The room or the connection changed. */
  update(): void {
    const room = this.ctrl.room;
    const online = this.ctrl.state.online;
    if (!room?.match || !online) return;
    this.dirty = true;
    // Somebody with a rig in play sees every battle as it happens (the runner sees to its own speed).
    if (this.ctrl.mySeat !== null && stillIn(room, this.ctrl.mySeat)) this.rush = false;
    if (this.runner !== online.runner) {
      if (this.runner) this.runner.onTick = null;
      this.runner = online.runner;
      this.runner.onTick = (): void => this.tick();
    }
    if (room.phase === 'battle') this.followBattle(room);
    if (room.phase === 'planning') this.followPlanning(room, room.match);
    const bad = online.client.draftState === 'refused' ? online.client.draftError?.message ?? '' : '';
    if (bad && bad !== this.refusedText) this.say(bad);
    this.refusedText = bad;
  }

  /**
   * The match is over. Somebody who saw its last battle reads the summary first, as after any round.
   * True as long as that is shown; `done` is called when it is closed.
   */
  finish(done: () => void): boolean {
    const room = this.ctrl.room;
    if (!room?.match) return false;
    if (!this.onOver) {
      this.stopRehearsal(false);
      this.ptr.cancel();
      this.ed = null;
      this.panel = 'none';
      // (The news of having been knocked out, if it is still being read, stays.)
      if (!this.summary?.rows.some(r => r.seat === this.ctrl.mySeat && r.out)) { this.summary = null; if (!this.rush) this.sumUp(room, room.match); }
      this.cam.follow = 'free';
      const me = this.summary && this.ctrl.mySeat !== null ? room.match.rigs[this.ctrl.mySeat] : undefined;
      if (me?.alive) this.pic.r.camera.lookAt(me.x + (this.small() ? 0 : 310), me.y, this.small() ? 0.7 : 1.1);
      this.sizeDirty = true;
    }
    this.onOver = done;
    this.dirty = true;
    return this.summary !== null;
  }

  private followPlanning(room: Room, state: MatchState): void {
    const seat = this.ctrl.mySeat;
    const key = `${state.seed}:${state.round}:${seat}:${seat !== null && stillIn(room, seat)}`;
    const client = this.ctrl.state.online!.client;
    if (key === this.planKey) {
      // The plan kept by the host may arrive a moment after the room (a page opened again).
      const d = client.draft;
      if (this.ed && this.ed.model.version === 0 && this.ed.model.empty && d && d.build.length + d.orders.length > 0) this.startEditor(state, seat!);
      return;
    }
    this.planKey = key;
    this.onOver = null;
    if (state.round === 1) { this.rush = false; if (this.summary?.after.seed !== state.seed) this.summary = null; }
    this.stopRehearsal(false);
    this.ptr.cancel();
    const b = this.battle;
    if (b && this.sumUp(room, state)) {
      const mine = seat === null ? undefined : b.runs.find(r => r.seat === seat);
      this.cam.follow = 'free';
      const me = seat === null ? undefined : state.rigs[seat];
      // On a large screen the summary stands at the right, and one's rig beside it.
      if (me?.alive) this.pic.r.camera.lookAt(me.x + (this.small() ? 0 : 310), me.y, this.small() ? 0.7 : 1.1);
      if (mine) this.keepOrders(`${state.seed}:${state.round}`, mine.orders);
    }
    this.ed = null;
    if (seat !== null && stillIn(room, seat)) { this.startEditor(state, seat); sound.ui('round'); }
    if (!this.summary) this.battle = null;
    this.sceneKey = '';
  }

  /**
   * Somebody whose page saw the battle before `state` gets its summary. (Where only bots are left to plan,
   * the next battle may already be on.) False if this page did not see that battle.
   */
  private sumUp(room: Room, state: MatchState): boolean {
    const b = this.battle, before = this.battleBefore, seat = this.ctrl.mySeat;
    if (!b || !before || before.seed !== state.seed || (before.round !== state.round - 1 && !(state.over && before.round === state.round))) return false;
    if (this.summary?.after.round === state.round) return true;
    const rows = summarize(before, b.rigs, state);
    this.had = seat === null ? null : b.rigs[seat] ?? null;
    this.shots = this.logOf === b ? this.log!.reports() : [];
    const own = rows.find(r => r.seat === seat);
    // Somebody who was out before only gets it if the others still have to plan.
    if (own || room.phase === 'finished' || (room.phase === 'planning' && (seat === null || planningWaitsFor(room).length))) this.summary = { before, after: state, rows, words: this.words(rows, own ?? null, state), saw: own && seat !== null ? this.saw(b, seat, state) : '', heard: own && seat !== null ? heardText(state.heard?.[seat] ?? []) : '', shots: own ? this.shots : [], losses: own && this.logOf === b ? this.log!.losses() : [] };
    return true;
  }

  /** The own rig as it went into the last battle, what its shots did, and the log that is being written. */
  private had: Rig | null = null;
  private shots: readonly ShotReport[] = [];
  private log: ShotLog | null = null;
  private logOf: Combat | null = null;

  private startEditor(state: MatchState, seat: number): void {
    const old = this.lastTool;
    const model = new PlanModel(state, seat, this.ctrl.state.online!.client.draft);
    this.sentVersion = 0;
    this.ed = new Editor(model, this.pic.r, this.ptr, {
      touch: this.touch, small: (): boolean => this.small(), view: (): { b: number; l: number; t: number; r: number; } => ({ ...this.pads, b: this.pads.b + this.cardPad }), size: (): { w: number; h: number; } => ({ w: this.W, h: this.H }),
      say: (t): void => this.say(t), sound: (n): void => sound.ui(n), changed: (): void => this.changed(), mayEdit: (): boolean => this.mayEdit(),
      walls: (lasting): readonly Box[] => { const r = this.cardHost.firstElementChild?.getBoundingClientRect(), w = this.walls(lasting); return r?.width ? [...w, { left: r.left, top: r.top, right: r.right, bottom: r.bottom }] : w; }, nameOf: (s): string => this.room.seats[s]?.name ?? '', colorOf: (s): number => this.colorOf(s), had: (): Rig | null => (this.hadFor(state) ? this.had : null), shots: (): readonly ShotReport[] => (this.hadFor(state) ? this.shots : []),
    });
    if (old) { this.ed.tool = old; this.ed.mat = old; }
    this.sceneKey = '';
  }

  /** Whether what is kept is of the battle just before this state. */
  private hadFor(state: MatchState): boolean { return this.battleBefore?.seed === state.seed && this.battleBefore.round === state.round - 1; }

  /** Where the panels are, without the bar of what is selected (it finds its place among them): read a few times a second.
   *  `lasting`: without the messages that are gone in a moment. */
  private walls(lasting = false): readonly Box[] {
    const now = performance.now();
    if (now - this.wallsAt < 150) return lasting ? this.wallList.filter(b => !b.passing) : this.wallList;
    this.wallsAt = now;
    this.wallList = [...this.el.querySelectorAll('.side, .dock, .hud-top > *:not(.gap), .float-row > *, .mini, .note-line, .say, .hint-box, .feed')].flatMap((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom, passing: el.matches('.say, .feed') }] : [];
    });
    return lasting ? this.wallList.filter(b => !b.passing) : this.wallList;
  }
  private wallsAt = 0;
  private wallList: (Box & { passing: boolean })[] = [];

  private followBattle(room: Room): void {
    const c = this.runner!.battle as Combat | null;
    if (!c?.world || c === this.battle) return;
    this.stopRehearsal(false);
    this.ptr.cancel();
    // Where only bots are left, one battle follows the next, with no planning between them to end the editor.
    const seat = this.ctrl.mySeat;
    if (seat === null || !stillIn(room, seat)) this.ed = null;
    // The news that one is out may still be read while the others go on.
    if (room.match) this.sumUp(room, room.match);
    if (this.summary && !this.summary.rows.some(r => r.seat === this.ctrl.mySeat && r.out)) this.summary = null;
    this.panel = 'none';
    this.battle = c;
    this.battleBefore = room.match;
    this.planKey = '';
    this.sceneKey = '';
    this.pic.loadFight(c, room.match!, this.who());
    this.pic.r.look(c, this.ctrl.mySeat ?? -1, true);
    this.look0();
    this.cam.begin(this.ctrl.mySeat !== null && (c.rigOf[this.ctrl.mySeat] ?? -1) >= 0);
    this.told = c.lostAt.map(() => 0);
    this.feed.hidden = true;
    this.hints.el.replaceChildren();
    this.sizeDirty = true;
    this.pic.r.camera.speed = 2.2;
    if (this.rush) this.ctrl.skipBattle();
  }

  // --- last round's orders, for "copy" ------------------------------------------------------------------

  private keepOrders(key: string, list: readonly Order[]): void {
    this.orders = { key, list: list.map(o => ({ ...o })) };
    try { sessionStorage.setItem('rrr.orders', JSON.stringify(this.orders)); } catch { /* only for a page opened again */ }
  }
  private lastOrders(): Order[] {
    const m = this.ed?.state;
    if (!m) return [];
    const key = `${m.seed}:${m.round}`;
    if (this.orders.key !== key) {
      try {
        const o = JSON.parse(sessionStorage.getItem('rrr.orders') ?? 'null') as { key?: string; list?: Order[] } | null;
        if (o?.key === key && Array.isArray(o.list)) this.orders = { key, list: o.list };
      } catch { /* none */ }
    }
    return this.orders.key === key ? this.orders.list : [];
  }

  // --- the plan goes to the host ------------------------------------------------------------------------

  private send(now = false): void {
    const m = this.ed?.model;
    if (!m || m.version === this.sentVersion || !this.ctrl.room || !this.ctrl.state.online?.client.mayPlan) return;
    const left = this.ctrl.msLeft(this.ctrl.room.deadline), at = performance.now();
    if (!now && !sendsNow({ left, drag: this.ptr.drag !== null, now: at, notBefore: this.sendAt })) return;
    this.sentVersion = m.version;
    this.sendAt = at + pauseAfter(left);
    this.ctrl.setDraft(m.plan());
  }

  private ready(): void {
    if (!this.ed) return;
    const on = this.room.seats[this.ed.seat]?.ready;
    if (!on) {
      this.stopRehearsal(true);
      this.ptr.cancel();
      this.sentVersion = this.ed.model.version;
      this.ed.clear();
      this.ed.armed = null;
      this.hints.did('ready');
      sound.ui('ready');
    }
    void this.ctrl.setReady(!on, this.ed.model.plan());
    this.changed();
  }

  // --- rehearsal ----------------------------------------------------------------------------------------

  private rehearse(): void {
    if (this.rehearsal) { this.stopRehearsal(true); return; }
    const ed = this.ed;
    if (!ed || !this.mayEdit()) return;
    this.ptr.cancel();
    ed.armed = null;
    ed.card = false;
    const c = startRehearsal(ed.state, ed.seat, ed.model.plan());
    const k = this.pic.r.camera;
    this.rehearsal = { c, time: 0, cam: { x: k.tx, y: k.ty, k: k.tk }, beams: this.beamsOf(c) };
    this.pic.loadFight(c, ed.state, this.who());
    this.sceneKey = 'rehearsal';
    this.cam.begin(true);
    k.speed = 2.2;
    this.changed();
  }

  private beamsOf(c: Combat): number {
    const w = c.world, r = c.rigOf[this.ed!.seat]!;
    let n = 0;
    for (let b = w.rigB0[r]!; b < w.rigB1[r]!; b++) if (w.bBroken[b] === 0) n++;
    return n;
  }

  private stopRehearsal(tell: boolean): void {
    const r = this.rehearsal;
    if (!r) return;
    this.rehearsal = null;
    if (tell) {
      const lost = r.beams - this.beamsOf(r.c);
      const w = r.c.world, i = r.c.rigOf[this.ed!.seat]!;
      this.say(w.rigAlive[i] === 0 ? 'Your Core would not survive this plan' : w.rigOut[i] !== 0 ? 'Your Core came out of its cradle' : lost > 0 ? `${lost} ${lost === 1 ? 'beam' : 'beams'} broke` : line('held', r.c.tick + this.ed!.model.version));
    }
    const c = this.pic.r.camera;
    c.lookAt(r.cam.x, r.cam.y, r.cam.k);
    this.sceneKey = '';
    this.dock.setNow(null);
    this.changed();
  }

  // --- the clockwork --------------------------------------------------------------------------------------

  /** After every tick of the real battle, also when nobody sees it. */
  private tick(): void {
    const c = this.runner?.battle as Combat | null | undefined;
    if (!c?.world) return;
    // The log sees every tick, also those that are skipped.
    if (this.logOf !== c) { this.logOf = c; const s = this.ctrl.mySeat; this.log = s === null ? null : new ShotLog(c, s, i => this.room.seats[i]?.name ?? ''); }
    this.log?.take();
    if (c !== this.battle) return;
    if (this.runner!.behind > 30) { this.missed = true; return; }
    this.show(c, false);
  }
  /** Ticks went by that the picture has not taken in. */
  private missed = false;

  private show(c: Combat, rehearsal: boolean): void {
    const w = c.world;
    // First of all what may be seen after this tick; everything below asks for it. (A rehearsal has nothing to hide.)
    if (!rehearsal) this.pic.r.look(c, this.ctrl.mySeat ?? -1);
    const hidden = this.pic.r.eyes.hidden;
    // Guns turn a moment before they fire.
    for (const run of c.runs) for (let i = run.next; i < run.orders.length && run.orders[i]!.at <= c.tick + 30; i++) { const o = run.orders[i]!; if (o.t !== 'fire' || o.at !== c.tick + 30) continue; const r = c.rigOf[run.seat]!; this.pic.r.aimGun(r, o.part, o.angle, 0.7); if (rehearsal || !hidden[r]) sound.aim(w, r, o.part); }
    if (this.pic.world === w) this.pic.r.tick(w);
    this.cam.take(w);
    sound.onEvents(w, this.pic.r.camera, c.ruin, rehearsal ? null : this.pic.r.eyes);
    this.tell(c, rehearsal);
  }

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    if (!this.el.isConnected) { if (++this.gone > 120) this.dispose(); return; }
    this.gone = 0;
    const room = this.ctrl.room;
    if (!room?.match) return;
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.clock();
    sound.ambience(room.phase === 'planning' && !this.rehearsal && !this.ctrl.paused);
    if (this.sizeDirty) this.measure();
    if (this.dirty) { this.dirty = false; this.hud(); }
    if (this.rehearsal) this.playRehearsal(dt);
    // (No planKey: the next round is here, but `update` has not seen it yet. The battle stays in the picture.)
    else if (this.battle && (this.room.phase === 'battle' || this.summary || this.planKey === '')) this.playBattle(dt);
    else this.playPlan(now, dt);
    this.send();
  };

  private playBattle(dt: number): void {
    const c = this.battle!;
    const run = this.runner!;
    const live = run.battle === (c as unknown);
    if (live) run.pump();
    const late = live && run.behind > 30;
    if (late !== this.late) { this.late = late; this.dirty = true; }
    if (late) return; // catching up: the picture waits
    if (this.missed) { this.missed = false; this.pic.r.catchUp(c.world); }
    const seat = this.ctrl.mySeat ?? -1;
    this.pic.r.look(c, seat);
    const w = c.world, hidden = this.pic.r.eyes.hidden;
    if (!this.ptr.drag) this.cam.update(w, c.rigOf[seat] ?? -1, typeof this.cam.follow === 'number' ? c.rigOf[this.cam.follow] ?? -1 : -1, i => hidden[i] === 0);
    this.pic.drawFight(c, live ? Math.min(1, run.behind) : 1, dt, nextText(c.before.ruin));
    drawCrates(this.pic.overlay(), this.pic.r.camera, c.crates, this.lastFrame / 1000);
    this.drawMini(c);
    this.moveStrip(c, live ? Math.min(1, run.behind) : 0);
  }

  private playRehearsal(dt: number): void {
    const r = this.rehearsal!;
    r.time += dt * 60;
    let n = 0;
    while (r.time >= 1 && !combatDone(r.c) && n++ < 6) { stepCombat(r.c); r.time -= 1; this.show(r.c, true); }
    if (n >= 6) r.time = 0;
    if (!this.ptr.drag) this.cam.update(r.c.world, r.c.rigOf[this.ed!.seat] ?? -1, -1, () => true);
    this.pic.drawFight(r.c, Math.min(1, r.time), dt, null);
    drawCrates(this.pic.overlay(), this.pic.r.camera, r.c.crates, this.lastFrame / 1000);
    this.drawMini(r.c);
    this.dock.setNow(r.c.tick);
    if (combatDone(r.c)) this.stopRehearsal(true);
  }

  private playPlan(now: number, dt: number): void {
    const state = this.room.match!;
    const ed = this.ed;
    const without = ed ? ed.seat : -1;
    const key = `${state.seed}:${state.round}:${without}`;
    if (key !== this.sceneKey) {
      const back = this.sceneKey === '' && this.pic.scene === 'fight' && !!ed && this.planSeen === key;
      this.sceneKey = key;
      this.planSeen = key;
      const viewer = this.ctrl.mySeat ?? -1;
      this.pic.loadPlan(state, s => s !== without && seesNow(state, viewer, s), this.who());
      this.found = whereabouts(state, viewer);
      this.pic.r.camera.speed = 7;
      this.measure();
      const extra = ed && state.round === 1 ? state.rigs[ed.seat]!.extra : undefined;
      // (After the page's own word that the match begins, and not over something the player is busy with: the money field says it too.)
      if (extra && this.extraTold !== state.seed) {
        this.extraTold = state.seed;
        setTimeout(() => { if (this.el.isConnected && this.ed && this.room.match?.round === 1 && this.panel === 'none' && !this.ed.card && !this.ptr.drag && !this.rehearsal) this.say(`A poor start: ${extra} extra to spend`); }, 5000);
      }
      if (!back) { if (ed) ed.showRig(); else this.overview(state); this.pic.r.camera.snap(); }
    }
    const c = this.pic.r.camera;
    const moving = Math.abs(c.tk / c.k - 1) > 0.001 || Math.hypot(c.tx - c.x, c.ty - c.y) * c.k > 0.3;
    const news = ed?.think(now) ?? false;
    if (news) this.dirty = true; // what the rehearsal says stands in the order's bar and in the warning too
    // Nothing moves: ten pictures a second are enough for the lamps, and spare the battery.
    if (!moving && !news && !this.ptr.drag && now - this.lastTouch > 500 && now - this.lastDraw < 98) return;
    const step = Math.min(0.1, (now - this.lastDraw) / 1000);
    this.lastDraw = now;
    this.pic.drawPlan(Math.max(dt, step), ed?.buildView() ?? null, state.ruin, nextText(state.ruin));
    const g = this.pic.overlay();
    drawCrates(g, c, state.crates ?? [], now / 1000);
    drawLastSeen(g, c, this.found, s => this.colorOf(s));
    if (ed) ed.drawOver(g);
    this.drawMini(null);
    this.placeCard();
    if (this.hints.current) this.hints.place();
  }
  private planSeen = '';

  private overview(state: MatchState): void {
    const up = whereabouts(state, this.ctrl.mySeat ?? -1);
    if (up.length) this.pic.r.camera.fit(up.map(r => r.x), up.map(r => r.y), up.length, 220);
  }

  /** What is known of the other rigs while planning. */
  private found: ReturnType<typeof whereabouts> = [];
  private colorOf(seat: number): number { return Math.max(0, PLAYER_COLOR_IDS.indexOf(this.room.seats[seat]?.color ?? 'blue')); }
  private who(): Who { return { names: this.room.seats.map(s => s.name), colors: this.room.seats.map((_, i) => this.colorOf(i)), you: this.ctrl.mySeat ?? -1 }; }

  /** A battle opens on the own rig, or on the middle of the map for somebody who watches. */
  private look0(): void {
    const c = this.battle!, w = c.world, seat = this.ctrl.mySeat ?? -1, i = c.rigOf[seat] ?? -1, cam = this.pic.r.camera;
    if (i >= 0) cam.lookAt(w.jx[w.rigCore[i]!]!, w.jy[w.rigCore[i]!]! - 40, this.small() ? 0.8 : 1.3);
    else if (this.sceneFresh) this.overview(c.before);
    this.sceneFresh = false;
    cam.snap();
  }
  private sceneFresh = true;

  /** The overview, for a battle or (null) while planning. */
  private drawMini(c: Combat | null): void {
    if (!this.mini.open || this.mini.el.hidden || !this.pic.world) return;
    const me = this.ctrl.mySeat ?? -1;
    const spots: Spot[] = c ? spotsOf(c, me, s => this.colorOf(s)) : [];
    if (!c) {
      for (const k of this.found) spots.push({ x: k.x, y: k.y, color: this.colorOf(k.seat), me: false, now: k.now });
      if (this.ed) spots.push({ x: this.ed.rig.x, y: this.ed.rig.y, color: this.colorOf(me), me: true, now: true });
    }
    const state = this.room.match!;
    this.mini.draw({ world: this.pic.world, cam: this.pic.r.camera, ruin: c?.ruin ?? state.ruin, spots, crates: c?.crates ?? state.crates ?? [], pad: this.pads, middle: !c && this.ed !== null && spots.length < 2 && !state.heard?.[me]?.length, heard: c ? (c.heard[me] ?? []).filter(k => k !== null) : state.heard?.[me] ?? [] }, this.small() ? 230 : 340, this.small() ? 74 : 120, c?.tick ?? 0);
  }

  // --- the game's own remarks -----------------------------------------------------------------------------

  /** By seat: 1 once it was told that its Core is bare, 2 once it was told that it is out. */
  private told: number[] = [];
  private feedTimer = 0;

  private remark(text: string): void {
    this.feed.textContent = text;
    this.feed.hidden = false;
    clearTimeout(this.feedTimer);
    this.feedTimer = window.setTimeout(() => { this.feed.hidden = true; }, 4200);
  }

  private tell(c: Combat, rehearsal: boolean): void {
    const w = c.world;
    const me = this.ctrl.mySeat ?? -1;
    const name = (s: number): string => this.room.seats[s]?.name ?? '';
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE;
      if (w.events[o] === EV.CRATE && w.rigSeat[w.events[o + 3]!] === me) this.remark(line('crate', c.before.round + c.tick, { n: w.events[o + 4]! }));
    }
    if (rehearsal) return;
    for (let i = 0; i < w.nr; i++) {
      const seat = w.rigSeat[i]!;
      if (w.rigAlive[i] === 0 && this.told[seat] !== 2) {
        this.told[seat] = 2;
        if (seat === me) sound.ui('out');
        const by = w.rigLostBy[i]!;
        const kind: LineKind = w.rigLost[i] === LOST.RUIN ? 'ruin' : w.rigLost[i] === LOST.FALL ? 'fall' : w.rigLost[i] === LOST.CRASH ? 'crash' : by >= 0 && by !== i ? 'shot' : 'shotAlone';
        this.remark(line(kind, c.before.seed + c.before.round * 7 + seat, { a: name(seat), b: by >= 0 ? name(w.rigSeat[by]!) : '' }));
      } else if (w.rigOut[i] !== 0 && w.rigAlive[i] !== 0 && !this.told[seat] && seesNow(c, me, seat)) {
        this.told[seat] = 1;
        this.remark(line('bare', c.before.seed + c.before.round * 5 + seat, { a: name(seat) }));
      }
    }
  }

  /** Whom the player saw during the battle. */
  private saw(c: Combat, me: number, state: MatchState): string {
    const names = (c.known[me] ?? []).flatMap((k, s) => (s !== me && k?.round === c.before.round ? [this.room.seats[s]?.name ?? ''] : []));
    return line(names.length ? 'saw' : 'sawNone', state.seed + state.round * 5, { a: listOf(names) });
  }

  /** The dry line above the summary. */
  private words(rows: readonly SeatReport[], own: SeatReport | null, state: MatchState): string {
    const pick = state.seed + state.round * 3;
    if (own?.out) return line('mine', pick);
    if (own && own === rows[0] && own.dealt > 60 && rows.length > 2) return line('best', pick);
    return line(rows.some(r => r.out) || rows.reduce((n, r) => n + r.beamsLost, 0) > rows.length * 2 ? 'rough' : 'quiet', pick);
  }

  // --- the hand on the picture -------------------------------------------------------------------------------

  private press(p: Press, button: number): Drag | null {
    this.toast.hidden = true; // it may lie right where the hand goes
    const pan = (): Drag => {
      let x0 = p.x0, y0 = p.y0;
      return { move: (x, y): void => { this.pan(x - x0, y - y0); x0 = x; y0 = y; }, up: () => undefined, cancel: () => undefined };
    };
    this.lastTouch = performance.now();
    if (this.ed && !this.rehearsal && !this.battleShown()) return this.ed.press(p, button, pan);
    return button === 2 ? null : pan();
  }
  private battleShown(): boolean { return this.battle !== null && (this.room.phase === 'battle' || this.summary !== null); }

  private pan(dx: number, dy: number): void { this.moved(); this.pic.r.camera.panBy(dx, dy); }
  private moved(): void {
    this.lastTouch = performance.now();
    if (this.battleShown() || this.rehearsal) { if (this.cam.follow !== 'free') { this.cam.follow = 'free'; this.dirty = true; } }
    else if (this.ed && this.ed.view !== 'free') { this.ed.panned(); this.dirty = true; }
  }

  private toggleView(): void {
    if (this.battleShown() || this.rehearsal) this.cam.follow = this.cam.follow === 'me' ? 'action' : 'me';
    else if (this.ed) { if (this.ed.view === 'rig') this.ed.showMap(); else { this.ed.clear(); this.ed.showRig(); } }
    else this.overview(this.room.match!);
    this.changed();
  }

  private look(seat: number): void {
    const cam = this.pic.r.camera;
    const name = this.room.seats[seat]?.name ?? '';
    const me = this.ctrl.mySeat ?? -1;
    if (this.battleShown()) {
      const c = this.battle!, k = c.known[me]?.[seat];
      if (seat === me) this.cam.follow = 'me';
      else if (seesNow(c, me, seat)) this.cam.follow = this.cam.follow === seat ? 'me' : seat;
      else if (k) { this.cam.follow = 'free'; cam.lookAt(k.x, k.y); this.say(`${name} is out of sight. Last seen here.`); }
      else this.say(`${name} is somewhere in the dark`);
      this.changed();
      return;
    }
    if (this.rehearsal) return;
    const k = this.found.find(x => x.seat === seat);
    if (this.ed && seat === this.ed.seat) this.ed.showRig();
    else if (k) { this.ed?.panned(); cam.lookAt(k.x, k.y - 20, this.small() ? 1.3 : 2); }
    else this.say(`${name} is somewhere in the dark`);
    this.panel = 'none';
    this.changed();
  }

  // --- keys ----------------------------------------------------------------------------------------------------

  private key(e: KeyboardEvent): void {
    if (e.key === 'Shift') this.shift = true;
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('input, textarea, select, [contenteditable], .confirm-veil, .chat-panel')) return;
    const ed = this.ed;
    const k = e.key.toLowerCase();
    const done = (): void => { e.preventDefault(); this.changed(); };
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') { if (e.shiftKey) ed?.redo(); else ed?.undo(); done(); }
      else if (k === 'y') { ed?.redo(); done(); }
      return;
    }
    if (e.altKey) return;
    const c = this.pic.r.camera;
    const by = 90;
    switch (e.key) {
      case 'ArrowLeft': this.moved(); c.lookAt(c.tx - by / c.k, c.ty); done(); return;
      case 'ArrowRight': this.moved(); c.lookAt(c.tx + by / c.k, c.ty); done(); return;
      case 'ArrowUp': this.moved(); c.lookAt(c.tx, c.ty - by / c.k); done(); return;
      case 'ArrowDown': this.moved(); c.lookAt(c.tx, c.ty + by / c.k); done(); return;
      case ' ': if (t?.closest?.('button') && t.matches(':focus-visible')) return; if (ed && this.room.phase === 'planning' && !this.summary) this.rehearse(); done(); return;
      case 'Delete': case 'Backspace': ed?.removeSelected(); done(); return;
      case '+': case '=': this.moved(); c.zoomAt(1.25, this.W / 2, this.H / 2); done(); return;
      case '-': this.moved(); c.zoomAt(0.8, this.W / 2, this.H / 2); done(); return;
      case '?': this.panel = this.panel === 'help' ? 'none' : 'help'; done(); return;
      case 'Escape':
        if (this.panel !== 'none') this.panel = 'none';
        else if (this.summary) this.closeSummary();
        else if (this.rehearsal) this.stopRehearsal(true);
        else if (this.ptr.drag) this.ptr.cancel();
        else if (ed) { ed.armed = null; ed.clear(); }
        done();
        return;
      default:
    }
    if (k === 'm') { this.toggleView(); done(); }
    else if (k >= '1' && k <= '6' && ed && this.mayEdit()) { this.lastTool = MATS[Number(k) - 1]!; ed.pickTool(this.lastTool); done(); }
  }

  // --- the panels --------------------------------------------------------------------------------------------------

  private clock(): void {
    const room = this.room;
    let text = '';
    let low = false;
    if (room.phase === 'battle') text = this.battle ? `${clockText(Math.min(20_000, (this.battle.tick * 1000) / 60))}` : '';
    else if (room.phase === 'planning') {
      const left = this.ctrl.msLeft(room.deadline);
      text = this.ctrl.paused ? 'Paused' : left === null ? 'No limit' : clockText(left);
      low = left !== null && left <= 10_000 && !this.ctrl.paused && !!this.ed && !room.seats[this.ed.seat]?.ready;
    }
    else text = 'Over';
    this.shade.classList.toggle('on', low);
    this.el.classList.toggle('is-low', low);
    if (low && text !== this.clockShown) sound.ui('tick');
    if (text !== this.clockShown) { this.clockShown = text; for (const c of this.el.querySelectorAll('[data-clock]')) c.textContent = text; }
  }

  private measure(): void {
    this.sizeDirty = false;
    const w = window.innerWidth, hh = window.innerHeight;
    const changed = w !== this.W || hh !== this.H;
    this.W = w;
    this.H = hh;
    this.pic.resize(w, hh, window.devicePixelRatio || 1);
    // With little height beside the timeline the parts stand closer together, so that all of them stay in view.
    this.dockTop = this.dock.el.hidden ? hh : this.dock.el.getBoundingClientRect().top;
    this.dense = !this.small() && this.dockTop - 96 < 610;
    this.el.classList.toggle('dense', this.dense);
    const wasB = this.pads.b, wasL = this.pads.l;
    this.hud();
    const box = (el: HTMLElement): DOMRect | null => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
    const small = this.small();
    const l = box(this.left), r = box(this.right), d = box(this.dock.el), s = box(this.strip), t = box(this.top);
    this.pads = {
      l: l ? l.right + 6 : 8,
      r: r && small ? w - r.left + 6 : 8,
      t: small ? 6 : (t?.bottom ?? 0) + 6,
      b: d ? hh - d.top + 6 : s ? hh - s.top + 6 : 8,
    };
    const c = this.pic.r.camera;
    this.el.style.setProperty('--dockh', `${hh - (d ?? s ?? { top: hh }).top + 20}px`);
    c.padL = this.pads.l; c.padR = this.pads.r; c.padT = small ? 50 : this.pads.t; c.padB = this.pads.b + this.cardPad;
    if ((changed || (!small && !this.ptr.drag && Math.abs(this.pads.b - wasB) + Math.abs(this.pads.l - wasL) > 2)) && this.ed && !this.battleShown() && !this.rehearsal) { if (this.ed.view === 'aim') this.ed.showAim(); else if (this.ed.view === 'rig') this.ed.showRig(); }
  }

  private hud(): void {
    const room = this.room;
    const planning = room.phase === 'planning' && !this.summary;
    const ed = planning ? this.ed : null;
    const me = this.ctrl.mySeat === null ? undefined : room.seats[this.ctrl.mySeat];
    const editing = this.mayEdit();
    const aim = !!ed?.aiming && this.small();
    this.el.classList.toggle('aiming', aim);
    this.el.classList.toggle('planning', ed !== null);
    this.el.classList.toggle('summing', this.summary !== null);
    this.el.classList.toggle('few', room.seats.length <= 4);
    this.el.classList.toggle('editing', editing);
    this.el.classList.toggle('dragging', this.ptr.drag !== null);
    const put = (el: HTMLElement, ...c: Child[]): void => { const n = el.cloneNode(false) as HTMLElement; append(n, c); morph(el, n); };

    this.renderTop(room, ed, editing, me?.ready === true, put);
    this.left.hidden = !ed;
    this.right.hidden = !ed;
    if (!ed) this.more.hidden = true;
    if (ed) this.renderShop(ed, editing);
    const wasDock = this.dock.el.hidden, wasStrip = this.strip.hidden;
    this.dock.el.hidden = !ed;
    if (ed) this.dock.render(ed, !editing);
    this.strip.hidden = !(room.phase === 'battle' && this.battle && this.battle.runs.some(r => r.seat === this.ctrl.mySeat && r.orders.length > 0));
    if (!this.strip.hidden) this.renderStrip();
    if (wasDock !== this.dock.el.hidden || wasStrip !== this.strip.hidden) this.sizeDirty = true;
    // (Another weapon is another line: the timeline has grown.)
    else if (ed && Math.abs(this.dock.el.getBoundingClientRect().top - this.dockTop) > 1 && !this.el.classList.contains('aiming') && !this.small()) this.sizeDirty = true;

    this.renderRow(room, ed, editing, put);
    this.renderCard(ed, editing, put);
    // The bar of an order stands over the timeline: the rig moves up a little.
    const bar = ed?.item && ed.card ? this.cardHost.firstElementChild as HTMLElement | null : null;
    const pad = bar ? Math.round(this.small() ? bar.offsetHeight + 4 : Math.max(0, this.dock.el.getBoundingClientRect().top - bar.getBoundingClientRect().top)) : 0;
    if (ed && !this.ptr.drag && pad !== this.cardPad) {
      this.cardPad = pad;
      this.pic.r.camera.padB = this.pads.b + pad;
      if (ed.view === 'aim') ed.showAim(); else if (ed.view === 'rig') ed.showRig();
    }
    this.renderNotes(room, me?.autopilot === true, put);
    this.renderSheet(room, put);
    this.hints.render(editing && this.panel === 'none' && !this.ptr.drag && !ed?.card && this.ed?.armed === null);
    if (editing) this.teach();
  }

  private button(a: Art, label: string, run: () => void, o: { cls?: string; text?: string | null; id?: string; off?: boolean; pressed?: boolean } = {}): HTMLElement {
    const text = o.text === undefined ? label : o.text;
    return h('button', { class: `btn ${o.cls ?? 'btn-quiet'}${text === null ? ' only' : ''}`, disabled: !!o.off, attrs: { 'aria-label': label, ...(o.id ? { 'data-do': o.id } : {}), ...(o.pressed !== undefined ? { 'aria-pressed': String(o.pressed) } : {}) }, onclick: run }, art(a), text === null ? null : h('span', { text }));
  }

  private renderTop(room: Room, ed: Editor | null, editing: boolean, ready: boolean, put: (el: HTMLElement, ...c: Child[]) => void): void {
    const m = room.match!;
    const small = this.small();
    const planning = room.phase === 'planning';
    const wind = h('span', { class: 'pill panel wind', attrs: { 'data-panel': 'wind', 'aria-label': m.wind === 0 ? 'No wind' : `Wind ${Math.abs(m.wind)} to the ${m.wind > 0 ? 'right' : 'left'}` } },
      h('small', { text: 'Wind' }), h('b', null, m.wind === 0 ? '0' : [art(m.wind > 0 ? 'right' : 'left'), String(Math.abs(m.wind))]));
    const clock = h('span', { class: 'pill panel clock-pill', attrs: { 'data-panel': 'clock', role: 'timer' } },
      h('small', { text: planning ? `Round ${m.round}` : `Battle ${room.phase === 'finished' ? this.battleBefore?.round ?? m.round : m.round}` }), h('b', { attrs: { 'data-clock': '' }, text: this.clockShown }));
    const chat = this.ctrl.chatAvailable ? chatSlot('game') : null;
    const menu = this.button('menu', 'Menu', () => { this.panel = this.panel === 'none' ? 'people' : 'none'; this.changed(); }, { text: null, id: 'menu' });
    if (ed) {
      const f = incomeForecast(ed.state, ed.seat);
      const over = ed.model.rig.credits > f.carry; // what is above that is lost after the round
      const waits = planningWaitsFor(room).filter(s => s !== ed.seat);
      const extra = m.round === 1 ? m.rigs[ed.seat]!.extra ?? 0 : 0;
      put(this.top,
        h('button', { class: 'pill panel money', attrs: { 'data-panel': 'money', 'data-do': 'money', 'aria-label': `Money: ${ed.model.rig.credits}` }, onclick: () => this.say(extra ? `${extra} of this is extra for a poor start. The players' list shows who else got some. At most ${f.carry} can be saved.` : `At most two rounds' pay can be saved: ${f.carry} now. Whatever is above that is gone after the round.`) }, extra ? h('small', { text: small ? `${extra} extra` : `Money, ${extra} extra for a poor start` }) : over ? h('small', { class: 'over-carry', text: small ? `Saves ${f.carry}` : `Savings limit ${f.carry}: spend the rest` }) : h('small', { text: small ? 'Money' : `Money, +${f.base + f.balance} after this round` }), h('b', { attrs: { 'data-money': '' }, text: String(ed.model.rig.credits) })),
        clock, wind,
        small ? null : h('span', { class: 'pill panel legend', attrs: { 'data-panel': 'legend' } }, h('small', { text: ed.stable ? 'Load on the beams' : 'This rig does not stand still' }), h('i', { class: 'scale' }), h('span', { class: 'ends' }, h('small', { text: 'calm' }), h('small', { text: 'snaps' }))),
        h('span', { class: 'gap' }),
        small ? null : playerStrip(room, this.ctrl.mySeat, m.rigs.map(r => (r.alive ? r.core : -1)), [], null, this.W - 1070, s => this.look(s)),
        this.rehearsal ? null : [
          this.button('undo', 'Undo', () => ed.undo(), { text: null, id: 'undo', off: !editing || !ed.model.canUndo }),
          this.button('redo', 'Redo', () => ed.redo(), { text: null, id: 'redo', off: !editing || !ed.model.canRedo })],
        this.rehearsal ? this.button('stop', 'Stop', () => this.stopRehearsal(true), { cls: 'btn-cool', id: 'rehearse' })
          : this.button('play', 'Rehearse', () => this.rehearse(), { text: small ? null : 'Rehearse', id: 'rehearse', off: !editing }),
        h('button', { class: `btn ${ready ? 'btn-quiet' : 'btn-warm'} ready`, disabled: !editing && !ready, attrs: { 'data-do': 'ready' }, onclick: () => this.ready() }, ready ? 'Not ready' : 'Ready', ready && waits.length && !small ? h('small', { text: `waiting for ${waits.length}` }) : null),
        chat, menu);
      return;
    }
    const c = this.battle;
    const fight = room.phase === 'battle' && c;
    const w = fight ? c.world : null;
    const core = m.rigs.map((r, s) => { const i = w ? c!.rigOf[s] ?? -1 : -1; return w ? (i >= 0 && w.rigAlive[i] !== 0 ? w.rigHp[i]! : -1) : r.alive ? r.core : -1; });
    const bare = m.rigs.map((_, s) => { const i = w ? c!.rigOf[s] ?? -1 : -1; return i >= 0 && w!.rigOut[i] !== 0 && w!.rigAlive[i] !== 0; });
    put(this.top, clock, wind, h('span', { class: 'gap' }),
      this.summary ? null : playerStrip(room, this.ctrl.mySeat, core, bare, typeof this.cam.follow === 'number' ? this.cam.follow : null, small ? 9999 : this.W - 430, s => this.look(s)),
      h('span', { class: 'gap' }),
      this.outTools(room),
      room.phase === 'battle' && this.runner?.running && !this.rush ? this.button('skip', 'Skip to the end', () => this.ctrl.skipBattle(), { text: small ? null : 'Skip', id: 'skip' }) : null,
      chat, menu);
    if (fight) this.coreShown = core.map(x => Math.ceil(x * 100)).join() + bare.join();
  }
  private coreShown = '';

  /** For somebody who is out: twice as fast, and to the end of the match if only bots still play. */
  private outTools(room: Room): Child {
    const seat = this.ctrl.mySeat, run = this.runner;
    if (!run || room.phase === 'finished' || (seat !== null && stillIn(room, seat)) || this.ctrl.paused) return null;
    const alone = !room.seats.some(s => s.kind === 'human' && stillIn(room, s.index)), fast = run.rate > 1;
    return [
      this.rush ? null : this.button('play', fast ? 'Watch at normal speed' : 'Watch at double speed', () => { run.setRate(fast ? 1 : 2); this.changed(); }, { id: 'double', text: '2x', pressed: fast, cls: fast ? 'btn-on' : 'btn-quiet' }),
      alone ? this.button('skip', this.rush ? 'Stop running to the end' : 'Run the rest of the match to its end', () => { this.rush = !this.rush; if (this.rush) this.ctrl.skipBattle(); this.changed(); }, { id: 'rush', text: this.small() ? 'End' : 'To the result', pressed: this.rush, cls: this.rush ? 'btn-on' : 'btn-quiet' }) : null,
    ];
  }

  private renderShop(ed: Editor, editing: boolean): void {
    const small = this.small(), tight = small || this.dense;
    const round = ed.state.round;
    const money = ed.model.rig.credits;
    const tile = (kind: Tool, price: string, dear: boolean, from: number): HTMLElement => {
      const name = kind === 'cut' ? 'Remove' : isMaterial(kind) ? MAT_NAME[kind] : PART_NAME[kind];
      const locked = from > round;
      const w = small ? 42 : this.dense ? 56 : 76, hh = small ? 24 : this.dense ? 20 : isMaterial(kind) ? 20 : 27;
      const b = h('button', {
        class: `tile${ed.tool === kind ? ' on' : ''}${dear ? ' dear' : ''}${locked ? ' locked' : ''}`, disabled: !editing,
        attrs: { 'data-tool': kind, 'aria-label': `${name}, ${locked ? `from round ${from}` : price}`, 'aria-pressed': String(ed.tool === kind) },
        onclick: () => {
          if (locked) { this.say(`${name}: for sale from round ${from}. ${TIP[kind as PartId]}`); return; }
          if (small && kind !== 'cut') this.say(`${name}. ${TIP[kind]}`);
          else if (small) this.say('Tap what should go');
          ed.pickTool(kind);
          if (isMaterial(kind)) this.lastTool = kind;
        },
      }, kind === 'cut' ? art('bin', 'ic binic') : h('i', { class: 'pic', style: `width:${w}px;height:${hh}px;background-image:url(${tilePicture(kind, w, hh)})` }),
      h('span', { class: 'nm', text: tight ? SHORT[kind] ?? name : name }), h('span', { class: 'pr' }, locked ? [art('lock'), `R${from}`] : price));
      if (kind !== 'cut' && !isMaterial(kind) && !locked) on(b, 'pointerdown', e => this.tileDown(e as PointerEvent, kind));
      return b;
    };
    const mats = this.left.cloneNode(false) as HTMLElement;
    append(mats, [tight ? null : h('h2', null, 'Beams', h('small', { text: 'per metre' })),
      h('div', { class: 'tiles' }, MATS.map(k => { const row = MATERIALS[materialIndex(k)]!; return tile(k, String(Math.round(row.price * 100) / 10), false, 1); })),
      small ? null : [this.dense ? null : h('h2', null, 'Parts'), h('div', { class: 'tiles parts' }, this.partTiles(tile, money)), h('p', { class: 'tip' }, ed.tool === 'cut' ? [h('b', { text: 'Remove' }), 'Tap a beam or a part. What is new gives all its money back, the rest half.'] : [h('b', { text: isMaterial(ed.tool) ? MAT_NAME[ed.tool] : PART_NAME[ed.tool] }), TIP[ed.tool]])]]);
    morph(this.left, mats);
    const parts = this.right.cloneNode(false) as HTMLElement;
    if (small) append(parts, [h('div', { class: 'tiles parts' }, this.partTiles(tile, money))]);
    const top = this.right.scrollTop;
    morph(this.right, parts);
    this.right.scrollTop = top;
    this.moreParts();
  }

  /** The arrow at the foot of the list of parts: there is more below. */
  private moreParts(): void {
    const r = this.right;
    this.more.hidden = r.hidden || !this.small() || r.scrollHeight - r.clientHeight - r.scrollTop < 8;
  }

  private partTiles(tile: (kind: Tool, price: string, dear: boolean, from: number) => HTMLElement, money: number): HTMLElement[] {
    return [...SHOP.map(k => { const row = PARTS[partIndex(k)]!; return tile(k, String(row.price), row.price > money, row.from); }), tile('cut', '', false, 1)];
  }

  /** Pulled sideways a part comes along; pulled up or down the list scrolls. */
  private tileDown(e: PointerEvent, kind: PartId): void {
    const ed = this.ed;
    if (!ed || !this.mayEdit() || this.ptr.drag || e.button === 2) return;
    this.ptr.begin(e, (p) => {
      const list = this.right;
      const from = list.scrollTop;
      let scroll = false;
      return {
        move: (x, y): void => {
          const dx = x - p.x0, dy = y - p.y0;
          if (scroll) { list.scrollTop = from - dy; return; }
          if (Math.hypot(dx, dy) < 9) return;
          if (p.touch && list.scrollHeight > list.clientHeight + 2 && Math.abs(dy) > Math.abs(dx) * 1.2) { scroll = true; return; }
          const d = ed.partDrag(p, kind);
          this.ptr.swap(d);
          d.move(x, y);
        },
        up: (): undefined => undefined, cancel: (): undefined => undefined,
      };
    });
  }

  private renderRow(room: Room, ed: Editor | null, editing: boolean, put: (el: HTMLElement, ...c: Child[]) => void): void {
    const items: Child[] = [];
    const small = this.small();
    if (this.battleShown() || this.rehearsal) {
      if (!this.summary) {
        const go = (to: 'me' | 'action') => (): void => { this.cam.follow = to; this.changed(); };
        const f = this.cam.follow, mine = this.rehearsal !== null || (this.battle!.rigOf[this.ctrl.mySeat ?? -1] ?? -1) >= 0;
        if (mine) items.push(this.button('rig', 'My rig', go('me'), { id: 'me', pressed: f === 'me', cls: f === 'me' ? 'btn-on' : 'btn-quiet', text: small ? 'Me' : 'My rig' }));
        items.push(this.button('fire', 'The action', go('action'), { id: 'action', pressed: f === 'action', cls: f === 'action' ? 'btn-on' : 'btn-quiet', text: small ? 'Action' : 'The action' }));
      }
    } else if (ed) {
      if (ed.view !== 'rig') items.push(this.button('rig', 'My rig', () => { ed.clear(); ed.showRig(); this.changed(); }, { id: 'view', cls: 'btn-cool' }));
      const fix = editing ? ed.repair() : null;
      if (fix && (fix.ops.length || fix.missing)) {
        const text = fix.mend && fix.rebuild ? (small ? `${fix.mend} + rebuild ${fix.rebuild}` : `Mend ${fix.mend}, rebuild ${fix.rebuild}`) : fix.rebuild ? `Rebuild, ${fix.rebuild}` : fix.mend ? (small ? `Mend ${fix.mend}` : `Mend all, ${fix.mend}`) : 'Rebuild: no money';
        items.push(this.button('mend', `Mend what is worn for ${fix.mend} and put back what was lost for ${fix.rebuild}${fix.missing ? `; ${fix.missing} more cannot be paid` : ''}`, () => ed.repairAll(), { id: 'mend-all', text, off: !fix.ops.length }));
      }
      if (editing && ed.rig.parts.filter(p => isWeapon(p.kind)).length > 1) {
        items.push(this.button('fire', 'Fire all: a shot for every loaded weapon, each with its own aim', () => {
          const at = salvoTime(ed.model.items, ed.rig, STEP * 2);
          if (at === null) this.say('No weapon has room for another shot'); else ed.fireAll(at);
          this.changed();
        }, { id: 'fire-all', text: 'Fire all' }));
      }
      if (this.hadFor(ed.state) && this.shots.some(s => s.path.length > 3)) items.push(this.button('trace', 'Show the paths of last round\'s shots', () => { ed.allShots = !ed.allShots; this.changed(); }, { id: 'shots', text: small ? null : 'Last shots', pressed: ed.allShots, cls: ed.allShots ? 'btn-on' : 'btn-quiet' }));
      const last = editing && !ed.model.items.length ? this.lastOrders() : [];
      if (last.length) items.push(this.button('copy', 'Copy last round\'s orders', () => { const n = ed.model.takeOrders(last); this.say(n === last.length ? 'Last round\'s orders are back' : n ? `${n} of ${last.length} orders still fit` : 'None of them fits any more'); ed.refresh(); this.changed(); }, { id: 'copy', text: small ? 'Last orders' : 'Copy last round\'s orders' }));
    }
    if (!this.summary) items.unshift(this.button('map', this.mini.open ? 'Hide the overview' : 'Show the overview', () => { this.mini.toggle(); this.changed(); }, { id: 'mini', text: null, pressed: this.mini.open, cls: this.mini.open ? 'btn-on' : 'btn-quiet' }));
    // (On a phone the window with the far end of a shot takes its place while that is being aimed.)
    const gun = small && ed !== null && (ed.item ? ed.item.o.t === 'fire' : ed.sel?.t === 'part' && isWeapon(ed.part(ed.sel.at)?.kind ?? 'wheel'));
    this.mini.el.hidden = !this.mini.open || this.summary !== null || gun;
    this.el.classList.toggle('mapped', !this.mini.el.hidden);
    put(this.row, ...items);
    this.row.style.bottom = `${this.dock.el.hidden ? (this.strip.hidden ? 10 : this.strip.offsetHeight + 12) : this.dock.el.offsetHeight + (small ? 5 : 20)}px`;
    this.row.style.left = `${this.left.hidden ? 10 : this.left.getBoundingClientRect().right + 8}px`;
    void room;
  }

  // --- the bar beside what is selected ---

  private renderCard(ed: Editor | null, editing: boolean, put: (el: HTMLElement, ...c: Child[]) => void): void {
    const card = ed && editing && !this.ptr.drag ? (ed.coreAsk !== null ? this.askCore(ed) : ed.allAt !== null ? this.askAll(ed) : ed.card ? (ed.item ? this.orderCard(ed) : this.thingCard(ed)) : null) : null;
    put(this.cardHost, card);
    this.placeCard();
    // On a phone the bar of an order lies over the row of buttons: no slivers of them beside it.
    this.row.style.visibility = card && ed && this.small() && (ed.item || ed.coreAsk !== null || ed.allAt !== null) ? 'hidden' : '';
  }

  private placeCard(): void {
    const el = this.cardHost.firstElementChild as HTMLElement | null;
    const ed = this.ed;
    if (!el || !ed) return;
    const w = el.offsetWidth, hh = el.offsetHeight, v = this.pads;
    const dock = this.dock.el.getBoundingClientRect();
    const o = ed.item?.o;
    if (ed.allAt !== null) {
      el.style.left = `${Math.round(Math.max(v.l, Math.min(this.W - v.r - w, this.dock.secondAt(ed.allAt) - w / 2)))}px`;
      el.style.top = `${Math.round((this.small() ? dock.top : Math.min(dock.top, this.row.childElementCount ? this.row.getBoundingClientRect().top : dock.top)) - hh - 6)}px`;
      return;
    }
    if (o || ed.coreAsk !== null) {
      const x = this.dock.placeOf(o ? o.at + ('len' in o ? o.len / 2 : 0) : ed.coreAsk!, ed.lane);
      // The row of buttons stays free (on a phone it goes away meanwhile): beside it if there is room, else over it.
      const row = this.small() || !this.row.childElementCount ? null : this.row.getBoundingClientRect();
      const beside = !!row && row.right + 8 + w <= this.W - v.r;
      el.style.left = `${Math.round(Math.max(beside ? row.right + 8 : v.l, Math.min(this.W - v.r - w, x - w / 2)))}px`;
      el.style.top = `${Math.round((row && !beside ? row.top : dock.top) - hh - 6)}px`;
      return;
    }
    const at = this.besideThing(ed, w, hh, dock.top);
    el.style.left = `${Math.round(at.x)}px`;
    el.style.top = `${Math.round(at.y)}px`;
  }

  /**
   * The bar of a beam, a part or the Core: beside the rig if there is room, else beside the thing itself, never on
   * it, on its handle or on a panel. Out of view, or with no room at all, over the timeline like that of an order.
   */
  private besideThing(ed: Editor, w: number, hh: number, dockTop: number): { x: number; y: number } {
    const v = this.pads, top = (this.small() ? 50 : v.t) + 2, p = ed.anchor();
    const low = { x: Math.max(v.l, Math.min(this.W - v.r - w, (v.l + this.W - v.r - w) / 2)), y: dockTop - hh - 6 };
    if (!p || p.x < v.l || p.x > this.W - v.r || p.y < top || p.y > dockTop) return low;
    const g = this.touch ? 30 : 20, r = ed.onScreen(), k = ed.handle, dot = (q: { x: number; y: number }, n: number): Box => ({ left: q.x - n, right: q.x + n, top: q.y - n, bottom: q.y + n });
    const c = this.pic.r.camera;
    const taken = [...this.walls(), ...this.found.map(q => dot({ x: c.toScreenX(q.x), y: c.toScreenY(q.y) }, Math.max(24, 45 * c.k))), dot(p, g - 4), ...(k ? [dot(k, this.touch ? 30 : 20)] : [])];
    const y = Math.max(top, Math.min(dockTop - hh - 6, p.y - hh / 2)), x = Math.max(v.l, Math.min(this.W - v.r - w, p.x - w / 2));
    const tries = [[r.right + 14, y], [r.left - 14 - w, y], [p.x + g, y], [p.x - g - w, y], [x, p.y + g], [x, p.y - g - hh], [r.right + 14, top], [r.left - 14 - w, top], [r.right + 14, dockTop - hh - 6], [r.left - 14 - w, dockTop - hh - 6]] as const;
    for (const [a, b] of tries) {
      const q = { left: a, right: a + w, top: b, bottom: b + hh };
      if (q.left >= v.l && q.right <= this.W - v.r && q.top >= top && q.bottom <= dockTop && taken.every(t => q.left >= t.right || q.right <= t.left || q.top >= t.bottom || q.bottom <= t.top)) return { x: a, y: b };
    }
    return low;
  }
  private stepper(name: string, value: string, by: (n: number) => void, id: string, step = 1): HTMLElement {
    const b = (n: number, a: Art, word: string): HTMLElement => h('button', { class: 'btn only', attrs: { 'aria-label': `${name} ${word}`, 'data-do': `${id}${n > 0 ? '+' : '-'}` }, onclick: () => { by(n); this.changed(); } }, art(a));
    return h('span', { class: 'step' }, b(-step, 'minus', 'less'), h('span', { class: 'val' }, h('small', { text: name }), h('b', { text: value })), b(step, 'plus', 'more'));
  }

  private orderCard(ed: Editor): HTMLElement {
    const it = ed.item!;
    const o = it.o;
    const kind = kindOf(o);
    const kinds: readonly Exclude<OrderKind, 'tilt'>[] = ed.lane === 'move' ? MOVES : ed.lane === 'core' ? ['overcharge', 'eject'] : [];
    const change = (patch: Parameters<Editor['changeOrder']>[0]): void => { ed.changeOrder(patch); };
    const v = ed.verdict() ?? (o.t === 'hop' && !o.spin ? { text: 'Spin turns the rig in the air, to the left or to the right.', bad: false } : null);
    return h('div', { class: 'card panel order', attrs: { 'data-panel': 'card', 'data-card': 'order' } },
      h('p', { class: `card-note${v?.bad ? ' warn' : ''}`, attrs: { 'data-verdict': '' }, text: v?.text ?? (ed.thinking ? 'Working it out…' : ' ') }),
      kinds.length ? h('span', { class: 'kinds' }, kinds.map(k => this.button(k, KIND_NAME[k], () => { ed.changeKind(k); this.changed(); }, { text: SHORT_KIND[k] ?? KIND_NAME[k], id: `kind-${k}`, pressed: k === kind, cls: k === kind ? 'btn-on' : ed.notMove(k) ? 'btn-quiet btn-dim' : 'btn-quiet' }))) : null,
      o.t === 'tilt' ? [
        this.button('upright', 'Stay upright', () => { ed.changeOrder({ to: 0 }); this.changed(); }, { id: 'upright', pressed: o.to === 0, cls: o.to === 0 ? 'btn-on' : 'btn-quiet', text: 'Upright' }),
        this.stepper('Lean', leanText(o.to), n => change({ to: Math.max(-90, Math.min(90, o.to + n)) }), 'to', 5)] : null,
      'len' in o ? this.stepper('Length', `${seconds(o.len)} s`, n => change({ len: Math.max(6, o.len + n) }), 'len', 6) : this.stepper('Time', `${seconds(o.at)} s`, n => change({ at: Math.max(0, Math.min(ROUND_TICKS - 6, o.at + n)) }), 'at', 6),
      // (A hop has its own handles on the rig; on a phone there is no room for the steps beside them.)
      'angle' in o && !(o.t === 'hop' && this.small()) ? this.stepper('Angle', `${o.angle}°`, n => change({ angle: (o.angle + n + 360) % 360 }), 'angle') : null,
      'power' in o && !(o.t === 'hop' && this.small()) ? this.stepper('Power', `${o.power}%`, n => change({ power: Math.max(1, Math.min(100, o.power + n)) }), 'power') : null,
      o.t === 'hop' ? this.stepper('Spin', o.spin ? `${Math.abs(o.spin)} ${o.spin > 0 ? 'right' : 'left'}` : 'none', n => change({ spin: Math.max(-100, Math.min(100, (o.spin ?? 0) + n)) }), 'spin', 5) : null,
      o.t === 'fire' && ed.splits(o.part) ? this.stepper('Splits after', o.fuse ? `${seconds(o.fuse)} s` : 'never', n => change({ fuse: Math.max(6, (o.fuse ?? 60) + n) }), 'fuse', 6) : null,
      o.t === 'fire' ? this.shotTools(ed, o.part) : null,
      this.button('bin', 'Remove this order', () => ed.removeOrder(it.id), { text: null, id: 'remove', cls: 'btn-bad' }));
  }

  /** One aim for all guns of a kind, and the same shot again as often as there is time. */
  private shotTools(ed: Editor, gun: number): HTMLElement {
    const all = ed.kin(gun).length, on = ed.together && ed.aimedTogether() > 1, name = PART_NAME[ed.part(gun)!.kind].toLowerCase();
    return h('span', { class: 'kinds' },
      all > 1 ? this.button('salvo', `Aim all ${all} at once (${name})`, () => { ed.setTogether(!on); this.changed(); }, { id: 'together', text: `All ${all}`, pressed: on, cls: on ? 'btn-on' : 'btn-quiet' }) : null,
      this.button('again', 'Repeat this shot until the battle ends', () => { ed.repeatShot(); this.changed(); }, { id: 'repeat', text: 'Repeat' }));
  }

  /** The second chosen on the ruler, and how many weapons are loaded then. */
  private askAll(ed: Editor): HTMLElement {
    const at = ed.allAt!;
    const all = ed.rig.parts.filter(p => isWeapon(p.kind)).length, n = loadedAt(ed.model.items, ed.rig, at).length;
    return h('div', { class: 'card panel', attrs: { 'data-panel': 'card', 'data-card': 'all' } },
      this.button('fire', 'Fire everything that is loaded', () => { if (ed.fireAll(at)) ed.allAt = null; this.changed(); }, { id: 'fire-all-at', off: n === 0, text: `Fire all at ${seconds(at)} s`, cls: 'btn-cool' }),
      h('small', { class: 'note', text: n === all ? 'Every weapon is loaded then.' : n ? `${n} of ${all} are loaded then.` : 'All of them are reloading then.' }));
  }

  private askCore(ed: Editor): HTMLElement {
    const at = ed.coreAsk!;
    const add = (k: OrderKind): void => { ed.coreAsk = null; const id = ed.addOrder(k, 'core', at); if (id !== null) { ed.selectOrder(id); ed.refresh(); } this.changed(); };
    return h('div', { class: 'card panel', attrs: { 'data-panel': 'card', 'data-card': 'core-ask' } },
      this.button('overcharge', 'Overcharge', () => add('overcharge'), { id: 'overcharge' }), this.button('eject', 'Eject Core', () => add('eject'), { id: 'eject' }),
      h('small', { class: 'note', text: 'Overcharge: a strong beam that costs Core. Eject: the Core leaves the rig.' }));
  }

  private thingCard(ed: Editor): HTMLElement | null {
    const s = ed.sel;
    const m = ed.model;
    /** "12" to pay or "+5" back, and whether it can be done. */
    const price = (...ops: BuildOp[]): { text: string; ok: boolean } => { const q = m.quote(...ops); return q.ok ? { text: q.cost > 0 ? String(q.cost) : `+${-q.cost}`, ok: true } : { text: '', ok: false }; };
    const title = (name: string, more: string): HTMLElement => h('div', { class: 'card-title' }, h('b', { text: name }), h('small', { text: more }));
    const frame = (...c: Child[]): HTMLElement => h('div', { class: 'card panel tall', attrs: { 'data-panel': 'card', 'data-card': s!.t } }, c);
    if (s?.t === 'beam') {
      const b = ed.beam(s.a, s.b);
      if (!b) return null;
      const load = Math.abs(ed.loads[ed.rig.beams.indexOf(b)] ?? 0);
      const cut = price({ t: 'cut', a: s.a, b: s.b }), mend = price({ t: 'mend', a: s.a, b: s.b });
      return frame(title(MAT_NAME[b.mat], `load ${Math.round(load * 100)}%${b.wear > 0 ? `, ${Math.round(b.wear * 100)}% worn` : ''}`),
        h('div', { class: 'card-row' },
          h('span', { class: 'swaps' }, MATS.map((k) => {
            const q = k === b.mat ? null : price({ t: 'beam', a: s.a, b: s.b, mat: k });
            return h('button', { class: `tile${k === b.mat ? ' on' : ''}${q && !q.ok ? ' dear' : ''}`, attrs: { 'data-swap': k, 'aria-label': `${MAT_NAME[k]}${q?.ok ? `, ${q.text}` : ''}`, 'aria-pressed': String(k === b.mat) }, onclick: () => { if (k !== b.mat && ed.build({ t: 'beam', a: s.a, b: s.b, mat: k })) { ed.sel = { t: 'beam', a: s.a, b: s.b }; ed.card = true; } } },
              h('i', { class: 'pic', style: `width:40px;height:20px;background-image:url(${tilePicture(k, 40, 20)})` }), h('span', { class: 'pr', text: q ? (q.ok ? q.text : 'no') : 'now' }));
          })),
          mend.ok ? this.button('mend', `Mend for ${mend.text}`, () => ed.build({ t: 'mend', a: s.a, b: s.b }), { text: mend.text, id: 'mend' }) : null,
          this.button('bin', 'Remove', () => ed.removeSelected(), { text: cut.text, id: 'remove', cls: 'btn-bad' })));
    }
    if (s?.t === 'part') {
      const p = ed.part(s.at);
      if (!p) return null;
      const cut = price({ t: 'unpart', at: s.at }), mend = price({ t: 'mend', a: s.at });
      const lane = lanesOf(ed.rig).find(l => l.id === `p${s.at}`);
      return frame(title(lane?.name ?? PART_NAME[p.kind], p.wear > 0 ? `${Math.round(p.wear * 100)}% worn` : TIP[p.kind]),
        isWeapon(p.kind) && !ed.targets().length ? h('p', { class: 'card-note', text: NOBODY }) : null,
        h('div', { class: 'card-row' },
          isWeapon(p.kind) ? this.button('fire', 'Add a shot', () => { const id = ed.addOrder('fire', `p${s.at}`, 60); if (id !== null) { ed.selectOrder(id); ed.refresh(); } this.changed(); }, { id: 'add-shot' }) : null,
          isGuard(p.kind) ? this.button('guard', 'Switch on', () => { const id = ed.addOrder('guard', `p${s.at}`, 60); if (id !== null) { ed.selectOrder(id); ed.changeOrder({ len: 240 }); ed.refresh(); } this.changed(); }, { id: 'add-guard' }) : null,
          mend.ok ? this.button('mend', `Mend for ${mend.text}`, () => ed.build({ t: 'mend', a: s.at }), { text: mend.text, id: 'mend' }) : null,
          this.button('bin', 'Remove', () => ed.removeSelected(), { text: cut.text, id: 'remove', cls: 'btn-bad' })));
    }
    if (s?.t === 'core') {
      const cost = coreMendCost(ed.rig);
      const q = price({ t: 'mendCore' });
      return frame(title(`Core ${Math.round(ed.rig.core * 100)}%`, ed.rig.sealed ? 'Sealed: takes a quarter of the damage' : 'If it is lost, you are out'),
        cost > 0 ? h('div', { class: 'card-row' }, this.button('mend', `Mend up to ${CORE_MEND_MAX} points for ${cost}`, () => ed.build({ t: 'mendCore' }), { id: 'mend-core', off: !q.ok, text: `Mend, ${cost}` })) : null);
    }
    return null;
  }

  // --- lines and sheets over the picture ---

  private renderNotes(room: Room, bot: boolean, put: (el: HTMLElement, ...c: Child[]) => void): void {
    const seat = this.ctrl.mySeat;
    const out = seat !== null && !!room.match && !stillIn(room, seat);
    const name = (i: number): string => room.seats[i]?.name ?? '';
    const waits = planningWaitsFor(room).filter(s => s !== seat);
    let line: string | null = null;
    if (room.phase === 'battle') {
      if (this.rush) line = 'Running to the end of the match…';
      else if (this.late) line = 'Catching up with the battle…';
      else if (!this.runner?.running) line = 'The battle is over here. Waiting for the other players.';
    } else if (!this.summary && (out || seat === null)) line = `${out ? 'You are out, and can watch and chat.' : 'You are watching.'}${waits.length ? ` Waiting for ${listNames(waits.map(name))}.` : ''}`;
    else if (!this.summary && seat !== null && room.seats[seat]?.ready && !bot) line = waits.length ? `Ready. Waiting for ${listNames(waits.map(name))}.` : 'Everyone is ready.';
    if (this.rehearsal) line = 'Rehearsal: only your rig, on the real ground';
    // (Not while something with a handle is being set: it would lie on it, and the bar of the order says it too.)
    const held = this.ed?.item?.o.t;
    const danger = this.ed && !this.summary && !this.rehearsal && !this.ed.aiming && held !== 'hop' && held !== 'tilt' && held !== 'fire' && room.phase === 'planning' ? this.ed.warning() : null;
    put(this.notes,
      connectionBanner(this.ctrl), messageStrip(this.ctrl),
      bot && !this.summary ? h('div', { class: 'note-line panel', attrs: { 'data-panel': 'bot' } }, h('span', { text: 'A bot plays your seat for now.' }), actionButton('Take my seat back', 'btn btn-warm', () => this.ctrl.takeSeatBack())) : null,
      danger && !line ? h('div', { class: `note-line panel danger${danger.bad ? '' : ' fine'}`, attrs: { 'data-panel': 'danger', role: 'status' } }, art(!danger.bad ? 'check' : danger.dir > 0 ? 'right' : danger.dir < 0 ? 'left' : 'upright'), h('span', null, h('b', { text: danger.text }), danger.detail ? h('small', { attrs: { 'data-ways': '' }, text: danger.detail }) : null)) : null,
      line ? h('div', { class: 'note-line panel', attrs: { 'data-panel': 'line', 'aria-live': 'polite' }, text: line }) : null);
  }

  /** A knocked-out player names the winner: one button for each rig still standing. */
  private betRow(room: Room): HTMLElement {
    const on = this.ctrl.myBet, m = room.match!;
    return h('div', { class: `bet-row panel${this.small() && m.rigs.filter(r => r.alive).length > 3 ? ' tight' : ''}`, attrs: { 'data-panel': 'bet', role: 'group', 'aria-label': 'Who will win the match?' } },
      h('span', { class: 'bet-q', text: on === null ? 'Who will win?' : 'Your bet' }),
      m.rigs.filter(r => r.alive).map((r) => {
        const s = room.seats[r.seat]!;
        return h('button', {
          class: `bet${on === s.index ? ' on' : ''}`, style: `--seat:${COLORS[s.color]}`, attrs: { 'data-do': `bet-${s.index}`, 'aria-pressed': String(on === s.index), 'aria-label': `Bet on ${s.name}` },
          onclick: () => { void this.ctrl.bet(s.index).then((ok) => { if (ok) this.say(line('bet', m.round + s.index + m.seed, { a: s.name })); }); },
        }, emblem(s.color), h('b', { text: s.name }));
      }));
  }

  private closeSummary(): void {
    this.summary = null;
    this.sizeDirty = true;
    if (this.room.phase === 'finished') { this.onOver?.(); return; }
    if (this.room.phase === 'battle') { this.changed(); return; }
    this.battle = null;
    this.sceneKey = '';
    this.planSeen = '';
    this.sizeDirty = true;
    this.changed();
  }

  private renderSheet(room: Room, put: (el: HTMLElement, ...c: Child[]) => void): void {
    const close = (): void => { this.panel = 'none'; this.changed(); };
    const x = (label: string, run: () => void): HTMLElement => h('button', { class: 'x', attrs: { 'aria-label': label, 'data-do': 'close' }, onclick: run }, art('cross'));
    let body: Child = null;
    if (this.ctrl.paused) {
      body = h('div', { class: 'veil pause-veil' }, h('div', { class: 'panel pause-box', attrs: { role: 'dialog', 'aria-label': 'Match paused', 'data-panel': 'pause' } },
        h('h2', { text: 'Match paused' }), h('p', { text: 'The page was hidden while your planning time was running. Resume starts the time again in full.' }),
        h('div', { class: 'card-row' }, h('button', { class: 'btn btn-warm btn-xl', attrs: { 'data-game': 'resume' }, onclick: () => this.ctrl.resume() }, art('play'), 'Resume'), this.leaveButton())));
    } else if (this.panel === 'people') {
      body = h('div', { class: 'sheet panel', attrs: { role: 'dialog', 'aria-label': 'Menu', 'data-panel': 'sheet', 'data-sheet': 'people' } },
        h('div', { class: 'sheet-head' }, h('h2', { text: 'Players' }), this.button('help', 'How to play', () => { this.panel = 'help'; this.changed(); }, { id: 'help' }), this.leaveButton(), x('Close', close)),
        h('div', { class: 'scrolls sheet-body' }, soundRow(), h('div', { class: 'players' }, room.seats.map(s => playerRow(this.ctrl, room, s))), waitingRows(this.ctrl, room), saveRecord(this.ctrl)));
    } else if (this.panel === 'help') body = this.helpSheet(x('Close', close));
    else if (this.summary) body = this.summarySheet(room, this.summary);
    else if (this.ctrl.mySeat !== null && !stillIn(room, this.ctrl.mySeat)) body = this.betRow(room);
    put(this.sheet, body);
  }

  private leaveButton(): HTMLElement {
    const ctrl = this.ctrl;
    const online = ctrl.state.online;
    return h('button', {
      class: 'btn btn-quiet', attrs: { 'data-do': 'leave' }, onclick: () => {
        if (online?.status === 'closed') { ctrl.leave(); return; }
        askConfirm({
          question: ctrl.state.solo ? 'Leave the match? It ends.' : 'Leave the match? The others continue, and you can come back with the same room code.', confirmLabel: 'Leave',
          stillValid: () => online !== null && ctrl.state.online === online, onConfirm: () => { if (ctrl.state.online === online) ctrl.leave(); },
        });
      },
    }, 'Leave');
  }

  private helpSheet(x: HTMLElement): HTMLElement {
    const touch: [string, string][] = [
      ['Pull from a joint', 'A new beam. Or tap the joint, then the point it should reach.'],
      ['Tap a beam or part', 'Another material, mend it, or take it off.'],
      ['Pull a part from the side', 'Bolts it onto a joint. Or choose it, then tap the joint.'],
      ['Tap a gun, pull its handle', 'Aims it. The dots are its flight; at their end stands by how much it misses whoever is known there. The broken line is as far as the gun throws at all.'],
      ['"If its flak misses it"', `A flak gun in sight covers that place. Fire several guns at once: it stops one or two of them, and after ${FLAK_SHOTS} shots it is empty. A railgun it cannot stop. An EMP shell that gets through switches it off, and no dome holds EMP.`],
      ['Look at the last shots', 'After a battle the summary says where each one went, and their paths can be shown. Correct, and fire again.'],
      ['Tap a line of the timeline', 'A shot at that second. Pull on the Move line to drive.'],
      ['Tap the seconds, or Fire all', 'A shot for every loaded weapon at once. Guns of one kind are then aimed together; "All" in the bar of a shot switches that on and off.'],
      ['Repeat, in the bar of a shot', 'The same shot again and again until the battle ends, as fast as the gun loads.'],
      ['Tap a hop, pull its handle', 'Where it jumps, and how far. The green slider turns it in the air; the pale rig is how it lands.'],
      ['Pull on the Balance line', 'Keeps the rig from falling over on hills, when it brakes or lands, and stands it up if it fell. On a slope it leans along a little. Pull its handle to lean it over instead. Uses jump fuel, like hops; driving needs none.'],
      ['Arrows on the overview', 'Shots were heard from that side, by somebody you cannot see. Three arrows are near, one is very far.'],
      ['Drag beside the rig, two fingers', 'Move and zoom the view.'],
    ];
    const keys: [string, string][] = [
      ['Space', 'Rehearse, and stop'], ['1 to 6', 'Material'], ['Ctrl Z, Ctrl Y', 'Undo, redo'], ['Delete', 'Remove what is selected'], ['Right click', 'Remove a beam or part'],
      ['Shift while dragging', 'Tenths of a second on the timeline'], ['Arrows, + and −', 'Move and zoom the view'], ['M', 'My rig, wide view'], ['Esc', 'Let go, close'], ['?', 'This list'],
    ];
    const list = (items: [string, string][]): HTMLElement => h('dl', { class: 'help-list' }, items.map(([k, v]) => h('div', null, h('dt', { text: k }), h('dd', { text: v }))));
    return h('div', { class: 'sheet panel', attrs: { role: 'dialog', 'aria-label': 'How to play', 'data-panel': 'sheet', 'data-sheet': 'help' } },
      h('div', { class: 'sheet-head' }, h('h2', { text: 'How to play' }), h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'hints-again' }, onclick: () => { this.hints.again(); this.panel = 'none'; this.changed(); } }, 'Show the first hints again'), x),
      h('div', { class: 'scrolls sheet-body help' }, h('p', { class: 'goal' }, h('b', { text: HINTS.goal.text })), list(touch), list(keys)));
  }

  private summarySheet(room: Room, s: Summary): HTMLElement {
    const name = (i: number): string => (i === this.ctrl.mySeat ? 'you' : room.seats[i]?.name ?? '');
    const mine = s.rows.find(r => r.seat === this.ctrl.mySeat), last = room.phase === 'finished'; // (then money is of no more use)
    const sign = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);
    const lost = (r: SeatReport): string => [r.beamsLost ? `${r.beamsLost} ${r.beamsLost === 1 ? 'beam' : 'beams'}` : '', r.partsLost ? `${r.partsLost} ${r.partsLost === 1 ? 'part' : 'parts'}` : ''].filter(Boolean).join(', ') || 'nothing';
    return h('div', { class: 'sheet panel summary', attrs: { role: 'dialog', 'aria-label': `After round ${s.before.round}`, 'data-panel': 'sheet', 'data-sheet': 'summary' } },
      h('div', { class: 'sheet-head' }, h('h2', { text: `After round ${s.before.round}` }),
        room.deadline !== null ? h('span', { class: 'sheet-clock' }, h('small', { text: 'Planning runs' }), h('b', { attrs: { 'data-clock': '' }, text: this.clockShown })) : null,
        h('button', { class: 'btn btn-warm', attrs: { 'data-do': 'close-summary' }, onclick: () => this.closeSummary() }, room.phase === 'finished' ? 'To the result' : this.ed ? `Plan round ${s.after.round}` : 'Watch on')),
      h('div', { class: 'scrolls sheet-body' },
        mine?.out ? h('p', { class: 'why fell', attrs: { 'data-fell': mine.out.how } }, h('b', { text: `${outText(mine.out, name)}. ` }), s.losses.join(' ')) : null,
        h('p', { class: 'words', text: s.words }),
        s.saw ? h('p', { class: 'saw', text: s.saw }) : null,
        s.heard ? h('p', { class: 'saw', attrs: { 'data-heard': '' }, text: s.heard }) : null,
        s.shots.length ? h('div', { class: 'shots', attrs: { 'data-shots': String(s.shots.length) } }, h('h3', { text: 'Your shots' }), h('ul', null, s.shots.map(q => h('li', { class: q.hit ? 'hit' : '' }, h('b', { text: shotTitle(q) }), h('span', { text: q.text }))))) : null,
        s.losses.length && !mine?.out ? h('p', { class: 'why', attrs: { 'data-losses': '' } }, s.losses.join(' ')) : null,
        h('table', { class: 'sum' }, h('thead', null, h('tr', null, ['Player', 'Core', 'Damage done', 'Lost', ...(last ? [] : ['Money'])].map(t => h('th', { text: t })))),
          h('tbody', null, s.rows.map((r) => {
            const seat = room.seats[r.seat]!;
            return h('tr', { class: `${r.seat === this.ctrl.mySeat ? 'mine' : ''}${r.out ? ' out' : ''}`, style: `--seat:${COLORS[seat.color]}` },
              h('td', null, h('span', { class: 'cell' }, emblem(seat.color), h('b', { text: seat.name }))),
              r.out ? h('td', { class: 'fate', attrs: { colspan: '1' }, text: outText(r.out, name) }) : h('td', null, h('span', { class: 'corebar', style: `--core:${Math.round(r.coreAfter * 100)};--was:${Math.round(r.coreBefore * 100)}` }), `${Math.round(r.coreAfter * 100)}%`, r.coreAfter < r.coreBefore - 0.004 ? h('small', { text: ` was ${Math.round(r.coreBefore * 100)}%` }) : null),
              h('td', { text: String(r.dealt) }), h('td', { text: r.out ? 'everything' : lost(r) }), last ? null : h('td', { text: r.out ? '' : sign(r.income) }));
          }))),
        mine?.winched ? h('p', { class: 'why', attrs: { 'data-winched': mine.winched } }, mine.winched === 'fell' ? 'You fell off the map. This early, the winch still hauls you back up, for a piece of your Core.' : 'Your rig drove and got nowhere, so the winch has pulled it a little way on.') : null,
        mine?.earned && !last ? h('p', { class: 'why' }, h('b', { text: `Your money ${sign(mine.income)}: ` }), incomeText(mine.earned)) : null));
  }

  // --- the own orders passing by during the battle ---

  private renderStrip(): void {
    const c = this.battle!;
    if (this.stripFor === c) return;
    this.stripFor = c;
    const run = c.runs.find(r => r.seat === this.ctrl.mySeat)!;
    const names = new Map(lanesOf(c.rigs[run.seat]!).map(l => [l.id, l.name]));
    const px = this.small() ? 58 : 76;
    const rows: number[] = [];
    const items = run.orders.map((o) => {
      const at = (o.at / 60) * px;
      const long = 'len' in o ? (o.len / 60) * px : 0;
      const text = o.t === 'fire' ? names.get(laneOf(o)) ?? 'Fire' : o.t === 'guard' ? `${names.get(laneOf(o)) ?? ''} on` : nameOf(o);
      const w = Math.max(long, text.length * 7.4 + 34);
      let r = rows.findIndex(end => end <= at);
      if (r < 0) r = rows.length < 2 ? rows.length : 0;
      rows[r] = at + w + 4;
      return h('div', { class: `pass k-${kindOf(o)}`, style: `left:${at}px;top:${r * 23}px;width:${w}px` }, h('span', { class: 'in' }, art(artOf(o)), h('span', { text })));
    });
    this.longBars = run.orders.flatMap((o, i) => { const el = items[i]!.firstElementChild as HTMLElement, w = parseFloat(items[i]!.style.width); return w > 170 ? [{ el, at: (o.at / 60) * px, most: w - (el.textContent ?? '').length * 7.4 - 34 }] : []; });
    this.strip.replaceChildren(h('div', { class: 'pass-list' }, items), h('i', { class: 'pass-now' }));
  }

  private moveStrip(c: Combat, part: number): void {
    const px = this.small() ? 58 : 76;
    const list = this.strip.firstElementChild as HTMLElement | null;
    if (list && !this.strip.hidden) {
      const gone = ((c.tick + part) / 60) * px;
      list.style.transform = `translateX(${(-gone).toFixed(1)}px)`;
      // The name of a long bar stays in view while the bar passes.
      const edge = gone - this.strip.clientWidth * 0.25;
      for (const b of this.longBars) b.el.style.transform = `translateX(${Math.max(0, Math.min(b.most, edge - b.at + 4)).toFixed(1)}px)`;
    }
    // The rings of the players: only when a number changed.
    const w = c.world;
    let key = '';
    for (let s = 0; s < c.rigOf.length; s++) { const i = c.rigOf[s]!; key += i >= 0 && w.rigAlive[i] !== 0 ? Math.ceil(w.rigHp[i]! * 100) : -100; key += s < c.rigOf.length - 1 ? ',' : ''; }
    if (key !== this.coreKey) { this.coreKey = key; this.dirty = true; }
  }
  private coreKey = '';
  private longBars: { el: HTMLElement; at: number; most: number }[] = [];

  // --- hints ---

  private hintAt(id: HintId): { x: number; y: number } | null {
    const ed = this.ed;
    if (!ed) return null;
    const c = this.pic.r.camera;
    const el = (q: string): { x: number; y: number } | null => { const r = this.el.querySelector(q)?.getBoundingClientRect(); return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };
    const rig = ed.rig;
    if (id === 'ready') return el('[data-do="ready"]');
    if (id === 'line') { const r = this.dock.el.getBoundingClientRect(); return { x: r.left + r.width * 0.4, y: r.top + 6 }; }
    if (id === 'aim') { const g = rig.parts.find(p => isWeapon(p.kind)); return g ? { x: c.toScreenX(worldX(rig, g.at)), y: c.toScreenY(worldY(rig, g.at)) } : el('[data-tool="cannon"]'); }
    if (id === 'beam') { const b = rig.beams.reduce((p, q) => (worldX(rig, q.b) > worldX(rig, p) ? q.b : p), rig.beams[0]?.b ?? 0); return b ? { x: c.toScreenX(worldX(rig, b)), y: c.toScreenY(worldY(rig, b)) } : null; }
    return { x: c.toScreenX(rig.x), y: c.toScreenY(rig.y) };
  }

  /** Doing what a hint says is as good as reading it. */
  private teach(): void {
    const m = this.ed!.model;
    if (m.build.some(b => b.t === 'beam')) this.hints.did('beam');
    if (m.items.some(i => i.o.t === 'fire')) this.hints.did('aim');
    if (m.items.length > 1) this.hints.did('line');
  }
}

let current: GameScreen | null = null;
/** The one game screen: a second call gives the first one an end. */
export function openGameScreen(ctrl: AppController): GameScreen {
  current?.dispose();
  current = new GameScreen(ctrl);
  // For scripted checks (tools/controls.mjs), like __app in main.ts.
  if ((window as { __app?: unknown }).__app) (window as { __game?: GameScreen }).__game = current;
  return current;
}
