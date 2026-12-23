// The game screen: planning with its playhead, battle and the summary after it, all over one picture. It follows
// the room, owns the panels, and draws a frame when something moves. Lives as long as the match is shown.

import './game.css';
import type { AppController } from '../../app/controller';
import { clockText, listNames } from '../../app/lobby';
import { planningWaitsFor, stillIn } from '../../session/room';
import type { Room } from '../../session/room';
import type { BattleRunner } from '../../session/battleRun';
import { CELL, CORE_MEND_MAX, FLAK_SHOTS, MATERIALS, PARTS, SHELLS, WHEEL_R, allied, combatTicks, coreMendCost, incomeForecast, materialIndex, partIndex, seesNow, shellIndex, shellPath, teamOf, whereabouts } from '../../sim/index';
import type { BuildOp, Combat, MatchState, MaterialId, Order, PartId, Rig, Ruin } from '../../sim/index';
import { chatSlot } from '../chat/chatDock';
import { connectionBanner, messageStrip } from '../common';
import { askConfirm } from '../confirmDialog';
import { actionButton, append, h, morph, on } from '../dom';
import type { Child } from '../dom';
import { COLORS, emblem } from '../icons';
import { PLAYER_COLOR_IDS } from '../../session/playerColors';
import { EV, EV_STRIDE, LOST, rigMass, rigTilt } from '../../sim/physics';
import { HINTS, line } from '../lines';
import type { LineKind } from '../lines';
import { BattleCam } from './battleCam';
import { Dock, KIND_NAME, artOf, nameOf } from './dock';
import { Editor, MATS, NOBODY, MAT_NAME, MOVES, kindOf } from './editor';
import type { OrderKind, Tool } from './editor';
import { FilmStage, filmWords } from './film';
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
import { bodyOf, fly } from './hopAim';
import { Pilot, gunNow, kindOf as gunKind } from './pilot';
import type { Hold } from './pilot';
import { PilotPanel, gunPicture } from './pilotPanel';
import { PlanModel } from './planModel';
import { Playhead } from './playhead';
import { Pointers } from './pointer';
import type { Drag, Press } from './pointer';
import type { Box } from './labels';
import { ShotLog, shotTitle } from './shotLog';
import type { ShotReport } from './shotLog';
import { pauseAfter, sendsNow } from './sending';
import { heardText, incomeText, listOf, outText, summarize } from './report';
import type { SeatReport } from './report';
import { sound } from './sound';
import { teamBadge } from '../seatParts';
import { soundRow } from '../soundRow';
import { isMaterial, tilePicture } from './tileArt';
import { PART_NAME, ROUND_TICKS, STEP, isGuard, isWeapon, laneOf, lanesOf, leanText, salvoTime, seconds } from './timelineMath';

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

/** The button that a key holds down in a battle. */
function holdKey(code: string): Hold | null {
  switch (code) {
    case 'KeyA': case 'ArrowLeft': return 'left';
    case 'KeyD': case 'ArrowRight': return 'right';
    case 'Space': case 'KeyW': case 'ArrowUp': return 'jump';
    case 'KeyS': case 'ArrowDown': return 'brace';
    case 'KeyQ': return 'leanl';
    case 'KeyE': return 'leanr';
    default: return null;
  }
}

export class GameScreen {
  readonly el: HTMLElement;
  readonly pic: Picture;
  ed: Editor | null = null;
  summary: Summary | null = null;
  /** The world in which the playhead shows the plan; null while the picture is that of building. */
  private stage: FilmStage | null = null;
  private shownAt = '';
  /** How near the player likes to look, from round to round, once they have set it. */
  private zoom: number | null = null;

  private readonly ptr: Pointers;
  private readonly dock: Dock;
  private readonly spare = new Playhead();
  private readonly cam: BattleCam;
  private readonly hints: Hints;
  private readonly mini: MiniMap;
  /** The player's hands during the battle: the Core, or in live rounds everything. */
  readonly pilot: Pilot;
  private readonly panelOf: PilotPanel;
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
      pinch: (dx, dy, f, x, y): void => { if (this.nearer(f)) return; this.pan(dx, dy); this.pic.r.camera.zoomAt(f, x, y); this.pic.r.camera.snap(); },
      wheel: (x, y, f): void => { if (this.nearer(f)) return; this.moved(); this.pic.r.camera.zoomAt(f, x, y); },
      changed: (): void => { this.lastTouch = performance.now(); this.dirty = true; },
    });
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.dock = new Dock(this.ptr, () => this.changed(), () => this.small(), () => this.shift, {
      get head(): Playhead { return self.ed?.head ?? self.spare; },
      toggle: (): void => this.togglePlay(), toStart: (): void => { this.ed?.head.toStart(); }, faster: (): void => { this.ed?.head.faster(); }, put: (t): void => { this.ed?.head.put(t); this.changed(); },
    });
    this.cam = new BattleCam(this.pic.r.camera, () => this.small());
    this.cam.eyes = this.pic.r.eyes;
    this.hints = new Hints(id => this.hintAt(id));
    this.mini = new MiniMap(this.ptr, (x, y) => { this.moved(); const c = this.pic.r.camera; c.lookAt(x + (c.padR - c.padL) / 2 / c.tk, y + (c.padB - c.padT) / 2 / c.tk); }, () => this.small());
    this.pilot = new Pilot(act => this.ctrl.live(act), () => performance.now());
    this.panelOf = new PilotPanel(this.pilot, {
      touch: this.touch, seat: (): number => this.ctrl.mySeat ?? -1, battle: (): Combat | null => (this.battleRuns() ? this.battle : null), changed: (): void => { this.lastTouch = performance.now(); },
      eject: (): void => this.eject(), surge: (): void => { this.pilot.twice('surge', Math.round(this.pilot.aim.angle)); }, danger: (): ReturnType<GameScreen['fleeing']> => this.fleeing(), lesson: (): string | null => this.lessonText(), back: (): void => { if (this.cam.follow !== 'me') { this.cam.follow = 'me'; this.dirty = true; } },
    });
    const turn = h('div', { class: 'turn' }, h('p', { text: 'Turn your phone sideways to play.' }));
    this.el.append(this.pic.canvas, this.shade, this.left, this.right, this.more, this.row, this.mini.el, this.dock.el, this.strip, this.panelOf.el, this.top, this.stray, this.cardHost, this.hints.el, this.notes, this.feed, this.sheet, this.toast, turn);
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
    if (!o || seat === null || !this.ed || this.summary || this.ctrl.paused || o.status === 'closed') return false;
    const s = this.room.seats[seat];
    return o.client.mayPlan && !s?.autopilot && !s?.ready && this.readyBy === 0;
  }

  private wire(): void {
    const listen = (t: EventTarget, type: string, fn: (e: Event) => void): void => { t.addEventListener(type, fn); this.off.push(() => t.removeEventListener(type, fn)); };
    listen(this.right, 'scroll', () => this.moreParts());
    listen(window, 'resize', () => { this.sizeDirty = true; });
    listen(window, 'keydown', e => this.key(e as KeyboardEvent));
    listen(window, 'keyup', (e) => { const k = e as KeyboardEvent; if (k.key === 'Shift') this.shift = false; const held = holdKey(k.code); if (held) this.pilot.hold(held, false); });
    listen(window, 'blur', () => { this.shift = false; this.pilot.release(); });
    listen(this.pic.canvas, 'pointermove', (e) => { const p = e as PointerEvent; if (p.pointerType === 'mouse') this.aimAt(p.clientX, p.clientY); });
    listen(this.el, 'pointerdown', e => { this.shift = (e as PointerEvent).shiftKey; });
    listen(document, 'visibilitychange', () => { if (document.hidden) { this.send(true); this.pilot.release(); } });
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    sound.ambience(false);
    this.send(true);
    if (this.runner) this.runner.onTick = null;
    for (const f of this.off) f();
    this.ptr.dispose();
    this.panelOf.dispose();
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
    this.readyBy = 0;
    this.onOver = null;
    if (state.round === 1) { this.rush = false; if (this.summary?.after.seed !== state.seed) this.summary = null; }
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
    // (Closed while the next battle was just beginning: it must not come back, or the end of the match would wait for it.)
    if (this.closed === `${state.seed}:${state.round}`) return false;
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
    // The runner begins the same battle again after a lost connection: the player's hands and picture stay as they are.
    const key = `${c.before.seed}:${c.before.round}`, again = key === this.battleKey && this.battle !== null;
    this.battleKey = key;
    this.readyBy = 0;
    this.el.classList.remove('stale');
    if (!again) this.ptr.cancel();
    // Where only bots are left, one battle follows the next, with no planning between them to end the editor.
    if (this.ed?.owned) this.zoom = this.pic.r.camera.tk;
    this.stage = null;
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
    if (!again) {
      this.look0();
      this.cam.begin(this.ctrl.mySeat !== null && (c.rigOf[this.ctrl.mySeat] ?? -1) >= 0);
      this.told = c.lostAt.map(() => 0);
      this.feed.hidden = true;
    }
    this.hints.el.replaceChildren();
    this.sizeDirty = true;
    this.pic.r.camera.speed = 2.2;
    this.pilot.begin(c, this.ctrl.mySeat ?? -1);
    if (!again) this.cam.hands = null;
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

  /** Ready was pressed while a hop was still being worked out: it is said when that is done, or at this moment at the latest. 0: no. */
  private readyBy = 0;

  private ready(): void {
    if (!this.ed || this.readyBy > 0) return;
    const on = this.room.seats[this.ed.seat]?.ready;
    if (!on) {
      this.ptr.cancel();
      const left = this.ctrl.msLeft(this.room.deadline) ?? Infinity;
      if (this.ed.correcting && left > 1500) { this.readyBy = performance.now() + 1200; this.ed.head.toStart(); this.changed(); return; }
    }
    this.sayReady(on === true);
  }

  /** Every frame while Ready waits: the hops get most of the page's time until they are right. */
  private finishHops(ed: Editor): void {
    const until = performance.now() + 24;
    while (ed.correcting && performance.now() < until) ed.think(performance.now());
    if (ed.correcting && performance.now() < this.readyBy) return;
    this.readyBy = 0;
    if (this.room.phase === 'planning' && this.mayEdit()) this.sayReady(false);
    else this.changed();
  }

  private sayReady(on: boolean): void {
    if (!this.ed) return;
    if (!on) {
      this.ed.head.toStart();
      this.sentVersion = this.ed.model.version;
      this.ed.clear();
      this.ed.armed = null;
      this.hints.did('ready');
      sound.ui('ready');
    }
    void this.ctrl.setReady(!on, this.ed.model.plan());
    this.changed();
  }

  // --- the playhead: the plan as it will go -------------------------------------------------------------

  private togglePlay(): void {
    const ed = this.ed;
    if (!ed || ed.live || this.summary) return;
    if (ed.head.playing) ed.head.pause(); else ed.head.play(ed.track.come.done ? ed.film?.film.ticks : undefined);
    this.changed();
  }

  /** One picture of the planned battle, at the moment of the playhead. */
  private playFilm(ed: Editor, now: number, dt: number, news: boolean): void {
    const state = ed.state, head = ed.head, f = ed.film;
    if (!f) return;
    if (!this.stage?.takes(f.film)) {
      const me = this.ctrl.mySeat ?? -1;
      this.stage = new FilmStage(state, f.film, state.rigs.filter(r => r.alive && r.seat !== ed.seat && seesNow(state, me, r.seat)));
      this.pic.loadFilm(this.stage.world, state, this.who());
      this.shownAt = '';
      this.dirty = true;
    }
    const w = this.stage.world, c = this.pic.r.camera, known = Math.min(ROUND_TICKS, f.film.ticks), end = !f.old && (ed.track.come.done || known === ROUND_TICKS), was = head.playing;
    const from = head.at, n = head.advance(dt, known, end);
    for (let i = 1; i <= n; i++) {
      if (this.stage.show(f.film, from + i, true)) this.pic.jumpFilm(w, state, true); else this.pic.r.tick(w);
      if (head.speed === 1) sound.onEvents(w, c, state.ruin, null);
    }
    if (was !== head.playing) this.dirty = true;
    if (n > 0 || this.ptr.drag) ed.follow();
    const at = Math.min(head.at, known), key = `${at}|${f.film.ticks > at ? 1 : 0}|${f.old}|${this.filmId(f.film)}`;
    if (n === 0 && key !== this.shownAt) this.pic.jumpFilm(w, state, this.stage.show(f.film, at, false));
    const same = key === this.shownAt && n === 0;
    this.shownAt = key;
    this.el.classList.toggle('stale', f.old);
    this.dock.showHead(ed);
    const moving = Math.abs(c.tk / c.k - 1) > 0.001 || Math.hypot(c.tx - c.x, c.ty - c.y) * c.k > 0.3;
    if (same && !moving && !news && !this.ptr.drag && !head.playing && now - this.lastTouch > 500 && now - this.lastDraw < 98) return;
    this.lastDraw = now;
    this.pic.r.drawBattle({ alpha: 1, dt: head.playing ? dt : Math.min(dt, 1 / 60), ruin: state.ruin, next: nextText(state.ruin) });
    this.drawOverPlan(ed, now);
  }
  private readonly filmIds = new WeakMap<object, number>();
  private filmId(f: object): number { let n = this.filmIds.get(f); if (!n) this.filmIds.set(f, n = ++this.films); return n; }
  private films = 0;

  private drawOverPlan(ed: Editor | null, now: number): void {
    const state = this.room.match!, c = this.pic.r.camera, g = this.pic.overlay();
    drawCrates(g, c, state.crates ?? [], now / 1000);
    drawLastSeen(g, c, this.found, s => this.colorOf(s));
    if (ed) ed.drawOver(g);
    this.drawMini(null);
    this.placeCard();
    this.placeStray(ed);
    if (this.hints.current) this.hints.place();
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
    // (Reading the whole ground afresh afterwards would take so long that the next ticks are missed as well, and so on for ever.)
    if (this.runner!.behind > 30) { this.missed = true; if (this.pic.world === c.world) this.pic.r.unseen(c.world); return; }
    this.show(c);
  }
  private hurry = false;
  private waits = false;
  /** Ticks went by that the picture has not taken in. */
  private missed = false;

  private show(c: Combat): void {
    const w = c.world;
    // First of all what may be seen after this tick; everything below asks for it.
    this.pic.r.look(c, this.ctrl.mySeat ?? -1);
    const hidden = this.pic.r.eyes.hidden;
    // Guns turn a moment before they fire.
    for (const run of c.runs) for (let i = run.next; i < run.orders.length && run.orders[i]!.at <= c.tick + 30; i++) { const o = run.orders[i]!; if (o.t !== 'fire' || o.at !== c.tick + 30) continue; const r = c.rigOf[run.seat]!; this.pic.r.aimGun(r, o.part, o.angle, 0.7); if (!hidden[r]) sound.aim(w, r, o.part); }
    if (this.pic.world === w) this.pic.r.tick(w);
    this.cam.take(w);
    sound.onEvents(w, this.pic.r.camera, c.ruin, this.pic.r.eyes);
    this.tell(c);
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
    sound.ambience(room.phase === 'planning' && !this.ed?.head.playing && !this.ctrl.paused);
    // (The page does not redraw while a finger is down; a battle begun again must not wait for that.)
    if (this.room.phase === 'battle' && this.runner?.battle && this.battle && this.runner.battle !== (this.battle as unknown)) this.followBattle(this.room);
    if (this.sizeDirty) this.measure();
    if (this.dirty) { this.dirty = false; this.hud(); }
    // (No planKey: the next round is here, but `update` has not seen it yet. The battle stays in the picture.)
    if (this.battle && (this.room.phase === 'battle' || this.summary || this.planKey === '')) this.playBattle(dt);
    else this.playPlan(now, dt);
    this.send();
  };

  // --- by hand, during the battle ---------------------------------------------------------------------

  private battleRuns(): boolean { return this.battle !== null && this.runner?.battle === (this.battle as unknown) && !this.ctrl.paused && this.runner?.hurrying === false && this.gaveUp !== this.battleKey; }
  /** The battle that is shown (it stays the same when the runner begins it again), and the one in which the player gave up steering by Skip. */
  private battleKey = '';
  private gaveUp = '';
  /** The battle in which the hands have been given to the player. */
  private handsIn = '';

  /** To the end of the battle. While the player steers, that means giving it up: asked first. */
  private skip(): void {
    const go = (): void => { this.gaveUp = this.battleKey; this.pilot.release(); this.ctrl.skipBattle(); this.changed(); };
    if (!this.flying) { go(); return; }
    this.pilot.release();
    const key = this.battleKey;
    askConfirm({ question: 'Give up steering this round?', confirmLabel: 'Give up and skip', stillValid: () => this.flying && this.battleKey === key, onConfirm: go });
  }
  private get flying(): boolean { return this.battleRuns() && (this.pilot.mode === 'rig' || this.pilot.mode === 'core'); }

  /** Every frame: who steers what, and where the camera looks. */
  private steer(c: Combat): void {
    const seat = this.ctrl.mySeat ?? -1, w = c.world, p = this.pilot, was = p.mode;
    if (!this.battleRuns()) { if (p.mode !== 'none') { p.pause(); this.dirty = true; } this.cam.hands = null; this.panelOf.render(this.small()); return; }
    const armed = p.guns.length > 0;
    if (p.look(c, seat)) { this.remark('Your Core is loose: steer it!'); this.cam.follow = 'me'; this.near = null; }
    if (p.mode !== was) { this.dirty = true; this.sizeDirty = true; if (was === 'none' && p.mode === 'rig' && this.handsIn !== this.battleKey) { this.handsIn = this.battleKey; this.cam.follow = 'me'; this.near = null; this.teachHands(); } }
    if (armed && p.mode === 'rig' && !p.guns.length) this.remark('No gun is left');
    if (p.mode === 'rig' || p.mode === 'core') {
      const a = (p.aim.angle * Math.PI) / 180, far = p.mode === 'rig' ? (this.small() ? 70 : 130) + p.aim.power * 1.6 : 0;
      this.cam.hands = { loose: p.mode === 'core', near: this.near, x: Math.cos(a) * far + p.side * 40, y: -Math.sin(a) * far * 0.35 };
      this.pic.r.camera.speed = 4;
    } else this.cam.hands = null;
    this.panelOf.render(this.small());
    void w;
  }
  /** The edge of the ruin is near, or one is in it: which way to go. */
  private fleeing(): { text: string; dir: -1 | 0 | 1 } | null {
    const c = this.battle, r = c?.rigOf[this.ctrl.mySeat ?? -1] ?? -1;
    if (!c || r < 0) return null;
    const j = c.world.rigCore[r]!, x = c.world.jx[j]!, y = c.world.jy[j]!, q = c.ruin, name = q.kind === 'flood' ? 'Water' : q.kind === 'crumble' ? 'The edge breaks' : 'Storm', wide = (c.world.terrain?.w ?? 1e6) * CELL;
    const l = q.left > 0 ? x - q.left : Infinity, e = q.right < wide ? q.right - x : Infinity, w = q.floor - y;
    if (Math.min(l, e) < 0) return { text: q.kind === 'crumble' ? 'Get off here!' : `In the ${name.toLowerCase()}!`, dir: l < e ? 1 : -1 };
    if (w < 160) return { text: `${name} below`, dir: 0 };
    return Math.min(l, e) < 380 ? { text: `${name} ${Math.ceil(Math.min(l, e) / 50) * 50} away`, dir: l < e ? 1 : -1 } : null;
  }

  /** How near the player wants to be while steering. */
  private near: number | null = null;
  private nearer(f: number): boolean {
    if (!this.flying || !this.cam.hands) return false;
    const c = this.pic.r.camera;
    this.near = Math.max(0.3, Math.min(4, (this.near ?? c.tk) * f));
    return true;
  }

  private picturesReady = false;
  /**
   * The pictures on the gun buttons of a live battle, made one by one while the rig is being built. Making one waits
   * for the graphics chip: in the first moment of a battle, when that is busiest, it cost a phone a third of a second.
   */
  private readyPictures(ed: Editor): void {
    if (this.picturesReady) return;
    this.picturesReady = true;
    const own = new Set<PartId>(ed.rig.parts.map(p => p.kind)), kinds = PARTS.map(p => p.id).filter(isWeapon).sort((a, b) => Number(own.has(b)) - Number(own.has(a)));
    const next = (): void => { const k = kinds.shift(); if (!k || !this.el.isConnected) return; gunPicture(k); setTimeout(next, 80); };
    setTimeout(next, 300);
  }

  private teachHands(): void {
    try { if (localStorage.getItem('rrr.hands')) return; } catch { return; }
    this.lesson = { shown: 0, last: performance.now(), drove: false, fired: false };
    this.sizeDirty = true;
  }
  /** How the hands work, above their buttons in the first live battle: no other message comes there. */
  private lesson: { shown: number; last: number; drove: boolean; fired: boolean } | null = null;
  /** Every frame. It goes when it has been read: after 14 seconds, or after 7 once the player drives and fires. */
  private lessonText(): string | null {
    const l = this.lesson;
    if (!l) return null;
    const now = performance.now(), p = this.pilot;
    l.shown += Math.min(100, now - l.last); l.last = now;
    l.drove ||= p.side !== 0; l.fired ||= p.held.has('fire');
    if (l.shown > (l.drove && l.fired ? 7000 : 14000)) {
      this.lesson = null;
      this.sizeDirty = true;
      try { localStorage.setItem('rrr.hands', '1'); } catch { /* then it comes again next time */ }
      return null;
    }
    return this.touch ? 'Left thumb: drive and hop. Right thumb: aim and fire.' : 'A and D drive, hold Space to hop. The mouse aims and fires.';
  }

  /** Out of its cradle, up and a little toward where it will be safe. */
  private eject(): void {
    const c = this.battle, seat = this.ctrl.mySeat ?? -1;
    if (!c || !this.battleRuns()) return;
    const core = c.world.rigCore[c.rigOf[seat] ?? -1], n = c.ruin.next;
    const to = core === undefined ? 0 : (n.left + n.right) / 2 - c.world.jx[core]!;
    this.pilot.twice('eject', Math.round(90 - Math.max(-22, Math.min(22, to / 30))));
  }

  /** The mouse aims from the chosen gun; the further away, the more power. */
  private aimAt(x: number, y: number): void {
    const c = this.battle, p = this.pilot;
    if (!c || p.mode !== 'rig' || !this.battleRuns()) return;
    const seat = this.ctrl.mySeat ?? -1, g = p.guns.length ? gunNow(c, seat, p.guns[0]!, p.aim.angle) : null, cam = this.pic.r.camera;
    if (!g) return;
    const dx = x - cam.toScreenX(g.x), dy = y - cam.toScreenY(g.y), d = Math.hypot(dx, dy);
    if (d > 8) p.aim = { angle: ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360, power: Math.max(10, Math.min(100, ((d - 30) / 330) * 100)) };
  }

  /** Where the shells would go now, and the hop that is being charged. */
  private drawHands(g: CanvasRenderingContext2D, c: Combat): void {
    const p = this.pilot, seat = this.ctrl.mySeat ?? -1, cam = this.pic.r.camera, w = c.world, r = c.rigOf[seat] ?? -1;
    if (p.mode !== 'rig' || r < 0 || !w.terrain) return;
    const dots = (path: readonly number[], color: string, every: number): void => {
      g.fillStyle = color;
      g.beginPath();
      for (let i = 0; i < path.length; i += every * 2) { const x = cam.toScreenX(path[i]!), y = cam.toScreenY(path[i + 1]!); g.moveTo(x + 1.7, y); g.arc(x, y, 1.7, 0, 7); }
      g.fill();
    };
    p.guns.slice(0, 4).forEach((k, i) => {
      const q = gunNow(c, seat, k, p.aim.angle), shell = q && PARTS[partIndex(gunKind(c, seat, k)!)]!.shell;
      if (!q || !shell) return;
      const a = (q.angle * Math.PI) / 180, kind = shellIndex(shell), path = shellPath(w.terrain!, w.wind, kind, q.x + Math.cos(a) * (q.r + 3), q.y - Math.sin(a) * (q.r + 3), q.angle, Math.round(p.aim.power), SHELLS[kind]!.split > 0 ? 70 : 0).points;
      dots(path, i ? 'rgba(255,226,180,.35)' : 'rgba(255,226,180,.85)', SHELLS[kind]!.speed > 2000 ? 1 : 2);
      this.pic.r.aimGun(r, k, q.angle, 0.3);
      if (i) return;
      const x = cam.toScreenX(path[path.length - 2]!), y = cam.toScreenY(path[path.length - 1]!);
      g.strokeStyle = '#ffd9a0'; g.lineWidth = 1.8;
      g.beginPath(); g.arc(x, y, 7, 0, 7); g.moveTo(x - 11, y); g.lineTo(x + 11, y); g.moveTo(x, y - 11); g.lineTo(x, y + 11); g.stroke();
    });
    const h = p.charge;
    if (h) {
      const j = w.rigCore[r]!, path: number[] = [w.jx[j]!, w.jy[j]!];
      fly(w.terrain, bodyOf(c.rigs[seat]!, rigMass(w, r), WHEEL_R), { x: w.jx[j]!, y: w.jy[j]!, vx: w.jvx[j]!, vy: 0, tilt: rigTilt(w, r) }, h.angle, h.power, path);
      dots(path, 'rgba(190,240,150,.95)', 1);
    }
  }

  /** Which button a key stands for right now, or null. (Letting go counts always: holdKey.) */
  private holdOf(e: KeyboardEvent): Hold | null {
    if (e.ctrlKey || e.metaKey || e.altKey || !this.flying) return null;
    const k = holdKey(e.code);
    return this.pilot.mode === 'rig' || k === 'left' || k === 'right' || k === 'jump' ? k : null;
  }
  /** Keys of the battle. True if it was one. */
  private handKey(e: KeyboardEvent): boolean {
    const held = this.holdOf(e), p = this.pilot, c = this.battle, seat = this.ctrl.mySeat ?? -1;
    if (held) { if (!e.repeat) { this.cam.follow = 'me'; p.hold(held, true); } return true; }
    if (!c || !this.battleRuns() || e.repeat || e.ctrlKey || e.metaKey) return false;
    if ((p.mode === 'eject' && e.code === 'KeyE') || (p.mode === 'rig' && e.code === 'KeyX')) { this.eject(); return true; }
    if (p.mode !== 'rig') return false;
    if (e.code === 'KeyF') { p.setGuards(c, seat, !p.guards); return true; }
    if (e.code === 'KeyR') { p.twice('surge', Math.round(p.aim.angle)); return true; }
    if (e.code === 'KeyT') { p.setUpright(!p.upright); return true; }
    const n = /^Digit(\d)$/.exec(e.code)?.[1];
    if (n === undefined) return false;
    const guns = c.rigs[seat]!.parts.filter(q => isWeapon(q.kind)), g = guns[Number(n) - 1];
    // The same number again: all guns of that kind.
    if (n === '0') p.pick(c, seat, null); else if (g) p.pick(c, seat, g.at, p.guns.length === 1 && p.guns[0] === g.at);
    return true;
  }

  private playBattle(dt: number): void {
    const c = this.battle!;
    const run = this.runner!;
    const live = run.battle === (c as unknown);
    if (live) run.pump();
    const late = live && run.behind > 30;
    if (late !== this.late) { this.late = late; this.dirty = true; }
    // Faster than it happens only when nobody steers any more; else Skip waits for the others.
    const hurry = live && run.mayHurry, waits = live && run.hurrying && !hurry;
    if (hurry !== this.hurry || waits !== this.waits) { this.hurry = hurry; this.waits = waits; this.dirty = true; }
    if (late) return; // catching up: the picture waits
    if (this.missed) { this.missed = false; this.pic.r.catchUp(c.world); }
    const seat = this.ctrl.mySeat ?? -1;
    this.pic.r.look(c, seat);
    const w = c.world, hidden = this.pic.r.eyes.hidden;
    if (!this.ptr.drag?.pans) this.cam.update(w, c.rigOf[seat] ?? -1, typeof this.cam.follow === 'number' ? c.rigOf[this.cam.follow] ?? -1 : -1, i => hidden[i] === 0);
    this.pic.drawFight(c, live ? Math.min(1, run.behind) : 1, dt, nextText(c.before.ruin));
    drawCrates(this.pic.overlay(), this.pic.r.camera, c.crates, this.lastFrame / 1000);
    this.steer(c);
    this.drawHands(this.pic.overlay(), c);
    this.drawMini(c);
    this.moveStrip(c, live ? Math.min(1, run.behind) : 0);
  }

  private playPlan(now: number, dt: number): void {
    const state = this.room.match!;
    const ed = this.ed;
    const without = ed ? ed.seat : -1;
    if (ed && this.readyBy > 0) this.finishHops(ed);
    const news = ed?.think(now) ?? false;
    if (news) this.dirty = true; // what the run says stands in the order's bar and in the warning too
    if (ed?.head.shown && ed.film) { this.playFilm(ed, now, dt, news); return; }
    if (this.stage) { this.stage = null; this.sceneKey = ''; this.el.classList.remove('stale'); this.dirty = true; if (ed && !ed.owned && !ed.item) ed.showRig(); }
    if (ed) this.dock.showHead(ed);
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
        setTimeout(() => { if (this.el.isConnected && this.ed && this.room.match?.round === 1 && this.panel === 'none' && !this.ed.card && !this.ptr.drag && !this.ed.head.shown) this.say(`A poor start: ${extra} extra to spend`); }, 5000);
      }
      if (!back) { if (ed) ed.greet(this.zoom); else this.overview(state); this.pic.r.camera.snap(); }
    }
    const c = this.pic.r.camera;
    const moving = Math.abs(c.tk / c.k - 1) > 0.001 || Math.hypot(c.tx - c.x, c.ty - c.y) * c.k > 0.3;
    // Nothing moves: ten pictures a second are enough for the lamps, and spare the battery.
    if (!moving && !news && !this.ptr.drag && now - this.lastTouch > 500 && now - this.lastDraw < 98) return;
    const step = Math.min(0.1, (now - this.lastDraw) / 1000);
    this.lastDraw = now;
    this.pic.drawPlan(Math.max(dt, step), ed?.buildView() ?? null, state.ruin, nextText(state.ruin));
    this.drawOverPlan(ed, now);
  }
  private planSeen = '';

  private overview(state: MatchState): void {
    const up = whereabouts(state, this.ctrl.mySeat ?? -1);
    if (up.length) this.pic.r.camera.fit(up.map(r => r.x), up.map(r => r.y), up.length, 220);
  }

  /** What is known of the other rigs while planning. */
  private found: ReturnType<typeof whereabouts> = [];
  private colorOf(seat: number): number { return Math.max(0, PLAYER_COLOR_IDS.indexOf(this.room.seats[seat]?.color ?? 'blue')); }
  private who(): Who { return { names: this.room.seats.map(s => s.name), colors: this.room.seats.map((_, i) => this.colorOf(i)), you: this.ctrl.mySeat ?? -1, mates: this.room.seats.map((_, i) => this.mate(i)) }; }
  /** Of the own team, and not oneself. */
  private mate(seat: number): boolean { const m = this.room.match, me = this.ctrl.mySeat; return !!m?.teams && me !== null && seat !== me && allied(m, me, seat); }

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
      for (const k of this.found) spots.push({ x: k.x, y: k.y, color: this.colorOf(k.seat), me: false, now: k.now, mate: this.mate(k.seat) });
      if (this.ed) spots.push({ ...this.ed.placeOf(null), color: this.colorOf(me), me: true, now: true });
    }
    const state = this.room.match!;
    this.mini.draw({ world: this.pic.world, cam: this.pic.r.camera, ruin: c?.ruin ?? state.ruin, spots, crates: c?.crates ?? state.crates ?? [], pad: this.pads, middle: !c && this.ed !== null && spots.length < 2 && !state.heard?.[me]?.length, heard: c ? (c.heard[me] ?? []).filter(k => k !== null) : state.heard?.[me] ?? [] }, this.small() ? 230 : 340, this.small() ? 74 : 120, c?.tick ?? 0);
  }

  // --- the game's own remarks -----------------------------------------------------------------------------

  /** By seat: 1 once it was told that its Core is bare, 2 once it was told that it is out. */
  private told: number[] = [];
  private feedTimer = 0;

  private remark(text: string, ms = 4200): void {
    this.feed.textContent = text;
    this.feed.hidden = false;
    clearTimeout(this.feedTimer);
    this.feedTimer = window.setTimeout(() => { this.feed.hidden = true; }, ms);
  }

  private tell(c: Combat): void {
    const w = c.world;
    const me = this.ctrl.mySeat ?? -1;
    const name = (s: number): string => this.room.seats[s]?.name ?? '';
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE;
      if (w.events[o] === EV.CRATE && w.rigSeat[w.events[o + 3]!] === me) this.remark(line('crate', c.before.round + c.tick, { n: w.events[o + 4]! }));
    }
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
    const names = (c.known[me] ?? []).flatMap((k, s) => (s !== me && !allied(c.before, me, s) && k?.round === c.before.round ? [this.room.seats[s]?.name ?? ''] : []));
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
      return { move: (x, y): void => { this.pan(x - x0, y - y0); x0 = x; y0 = y; }, up: () => undefined, cancel: () => undefined, pans: true };
    };
    this.lastTouch = performance.now();
    if (this.ed && !this.battleShown()) return this.ed.press(p, button, pan);
    if (this.flying && this.pilot.mode === 'rig') {
      // In a live battle the left button fires for as long as it is down; a finger on the picture does nothing (two zoom).
      if (p.touch || button === 2) return null;
      this.aimAt(p.x0, p.y0);
      this.pilot.hold('fire', true);
      return { move: (x, y): void => this.aimAt(x, y), up: (): void => this.pilot.hold('fire', false), cancel: (): void => this.pilot.hold('fire', false) };
    }
    return button === 2 ? null : pan();
  }
  private battleShown(): boolean { return this.battle !== null && (this.room.phase === 'battle' || this.summary !== null); }

  private pan(dx: number, dy: number): void { this.moved(); this.pic.r.camera.panBy(dx, dy); }
  private moved(): void {
    this.lastTouch = performance.now();
    if (this.battleShown()) { if (this.cam.follow !== 'free') { this.cam.follow = 'free'; this.dirty = true; } }
    else if (this.ed && (this.ed.view !== 'free' || !this.ed.owned)) { this.ed.panned(); this.dirty = true; }
  }

  private toggleView(): void {
    if (this.battleShown()) this.cam.follow = this.cam.follow === 'me' ? 'action' : 'me';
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
    if (this.battleShown() && this.handKey(e)) { e.preventDefault(); this.changed(); return; }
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
      case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown':
        if (ed && !this.battleShown() && ed.nudgeHop(e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0)) { done(); return; }
    }
    switch (e.key) {
      case 'ArrowLeft': this.moved(); c.lookAt(c.tx - by / c.k, c.ty); done(); return;
      case 'ArrowRight': this.moved(); c.lookAt(c.tx + by / c.k, c.ty); done(); return;
      case 'ArrowUp': this.moved(); c.lookAt(c.tx, c.ty - by / c.k); done(); return;
      case 'ArrowDown': this.moved(); c.lookAt(c.tx, c.ty + by / c.k); done(); return;
      case ' ': if (t?.closest?.('button') && t.matches(':focus-visible')) return; if (ed && this.room.phase === 'planning' && !this.summary) this.togglePlay(); done(); return;
      case 'Delete': case 'Backspace': ed?.removeSelected(); done(); return;
      case '+': case '=': this.moved(); c.zoomAt(1.25, this.W / 2, this.H / 2); done(); return;
      case '-': this.moved(); c.zoomAt(0.8, this.W / 2, this.H / 2); done(); return;
      case '?': this.panel = this.panel === 'help' ? 'none' : 'help'; done(); return;
      case 'Escape':
        if (this.panel !== 'none') this.panel = 'none';
        else if (this.summary) this.closeSummary();
        else if (this.ptr.drag) this.ptr.cancel();
        else if (ed?.head.shown && !ed.item) ed.head.toStart();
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
    if (room.phase === 'battle') { const c = this.battle, all = c ? combatTicks(c.before) : 0; text = c ? clockText((Math.max(0, c.before.live ? all - c.tick : Math.min(all, c.tick)) * 1000) / 60) : ''; }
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
    const low = this.flying ? (small ? 84 : 100) + (this.lesson ? 50 : 0) : 0;
    this.pads = {
      l: l ? l.right + 6 : 8,
      r: r && small ? w - r.left + 6 : 8,
      t: small ? 6 : (t?.bottom ?? 0) + 6,
      b: d ? hh - d.top + 6 : s ? hh - s.top + 6 : low || 8,
    };
    const c = this.pic.r.camera;
    this.el.style.setProperty('--dockh', `${hh - (d ?? s ?? { top: hh }).top + 20}px`);
    c.padL = this.pads.l; c.padR = this.pads.r; c.padT = small ? 50 : this.pads.t; c.padB = this.pads.b + this.cardPad;
    if ((changed || (!small && !this.ptr.drag && Math.abs(this.pads.b - wasB) + Math.abs(this.pads.l - wasL) > 2)) && this.ed && !this.ed.owned && !this.battleShown()) { if (this.ed.view === 'aim') this.ed.showAim(); else if (this.ed.view === 'rig') this.ed.showRig(); }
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
    // (Live rounds have no orders: the picture has that room.)
    this.dock.el.hidden = !ed || ed.live;
    if (ed && !ed.live) this.dock.render(ed, !editing);
    if (ed?.live) this.readyPictures(ed);
    this.hints.skip = ed?.live ? ['aim', 'line'] : [];
    this.el.classList.toggle('flying', this.flying);
    // (Once the Core is out, the rest of the rig is scrap and does nothing of what was planned.)
    this.strip.hidden = !(room.phase === 'battle' && this.battle && this.pilot.mode !== 'core' && this.battle.runs.some(r => r.seat === this.ctrl.mySeat && r.orders.length > 0));
    if (!this.strip.hidden) this.renderStrip();
    if (wasDock !== this.dock.el.hidden || wasStrip !== this.strip.hidden) this.sizeDirty = true;
    // (Another weapon is another line: the timeline has grown.)
    else if (ed && Math.abs(this.dock.el.getBoundingClientRect().top - this.dockTop) > 1 && !this.el.classList.contains('aiming') && !this.small()) this.sizeDirty = true;

    this.renderRow(room, ed, editing, put);
    this.renderCard(ed, editing, put);
    // The bar of an order stands over the timeline: the rig moves up a little.
    const bar = ed?.item && ed.card ? this.cardHost.firstElementChild as HTMLElement | null : null;
    const pad = bar ? Math.round(this.small() ? bar.offsetHeight + 4 : Math.max(0, (this.dock.el.hidden ? this.H : this.dock.el.getBoundingClientRect().top) - bar.getBoundingClientRect().top)) : 0;
    if (ed && !this.ptr.drag && pad !== this.cardPad) {
      this.cardPad = pad;
      this.pic.r.camera.padB = this.pads.b + pad;
      if (ed.owned) { /* The player has set the picture: it stays. */ } else if (ed.view === 'aim') ed.showAim(); else if (ed.view === 'rig') ed.showRig();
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
        [
          this.button('undo', 'Undo', () => ed.undo(), { text: null, id: 'undo', off: !editing || !ed.model.canUndo }),
          this.button('redo', 'Redo', () => ed.redo(), { text: null, id: 'redo', off: !editing || !ed.model.canRedo })],
        h('button', { class: `btn ${ready ? 'btn-quiet' : 'btn-warm'} ready`, disabled: !editing && !ready, attrs: { 'data-do': 'ready' }, onclick: () => this.ready() }, ready ? 'Not ready' : this.readyBy > 0 ? 'Working it out' : 'Ready', ready && waits.length && !small ? h('small', { text: `waiting for ${waits.length}` }) : null),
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
      room.phase === 'battle' && this.runner?.running && !this.rush ? this.button('skip', 'Skip to the end', () => this.skip(), { text: small ? null : 'Skip', id: 'skip' }) : null,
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
      this.rush || !(run.mayHurry || room.phase !== 'battle') ? null : this.button('play', fast ? 'Watch at normal speed' : 'Watch at double speed', () => { run.setRate(fast ? 1 : 2); this.changed(); }, { id: 'double', text: '2x', pressed: fast, cls: fast ? 'btn-on' : 'btn-quiet' }),
      alone ? this.button('skip', this.rush ? 'Stop running to the end' : 'Run the rest of the match to its end', () => { this.rush = !this.rush; if (this.rush) { if (this.summary) this.closeSummary(); this.ctrl.skipBattle(); } this.changed(); }, { id: 'rush', text: this.small() ? 'End' : 'To the result', pressed: this.rush, cls: this.rush ? 'btn-on' : 'btn-quiet' }) : null,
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
    if (this.battleShown()) {
      if (!this.summary) {
        const go = (to: 'me' | 'action') => (): void => { this.cam.follow = to; this.changed(); };
        const f = this.cam.follow, mine = (this.battle!.rigOf[this.ctrl.mySeat ?? -1] ?? -1) >= 0;
        if (mine) items.push(this.button('rig', 'My rig', go('me'), { id: 'me', pressed: f === 'me', cls: f === 'me' ? 'btn-on' : 'btn-quiet', text: small ? 'Me' : 'My rig' }));
        items.push(this.button('fire', 'The action', go('action'), { id: 'action', pressed: f === 'action', cls: f === 'action' ? 'btn-on' : 'btn-quiet', text: small ? 'Action' : 'The action' }));
      }
    } else if (ed) {
      if (ed.view !== 'rig') items.push(this.button('rig', 'My rig', () => { ed.clear(); ed.showRig(); this.changed(); }, { id: 'view', cls: 'btn-cool' }));
      if (ed.owned && (ed.item || ed.sel?.t === 'part')) items.push(this.button('fire', 'Bring what is chosen into the picture', () => { ed.showAim(); this.changed(); }, { id: 'aim-view', text: small ? null : 'Aim', cls: 'btn-cool' }));
      const fix = editing ? ed.repair() : null;
      if (fix && (fix.ops.length || fix.missing)) {
        const text = fix.mend && fix.rebuild ? (small ? `${fix.mend} + rebuild ${fix.rebuild}` : `Mend ${fix.mend}, rebuild ${fix.rebuild}`) : fix.rebuild ? `Rebuild, ${fix.rebuild}` : fix.mend ? (small ? `Mend ${fix.mend}` : `Mend all, ${fix.mend}`) : 'Rebuild: no money';
        items.push(this.button('mend', `Mend what is worn for ${fix.mend} and put back what was lost for ${fix.rebuild}${fix.missing ? `; ${fix.missing} more cannot be paid` : ''}`, () => ed.repairAll(), { id: 'mend-all', text, off: !fix.ops.length }));
      }
      if (editing && !ed.live && ed.rig.parts.filter(p => isWeapon(p.kind)).length > 1) {
        items.push(this.button('fire', 'Fire all: a shot for every loaded weapon, each with its own aim', () => {
          // At the playhead, or as soon as they are loaded.
          const at = salvoTime(ed.model.items, ed.rig, Math.max(STEP * 2, ed.head.at));
          if (at === null) this.say('No weapon has room for another shot'); else ed.fireAll(at);
          this.changed();
        }, { id: 'fire-all', text: 'Fire all' }));
      }
      if (this.hadFor(ed.state) && this.shots.some(s => s.path.length > 3)) items.push(this.button('trace', 'Show the paths of last round\'s shots', () => { ed.allShots = !ed.allShots; this.changed(); }, { id: 'shots', text: small ? null : 'Last shots', pressed: ed.allShots, cls: ed.allShots ? 'btn-on' : 'btn-quiet' }));
      const last = editing && !ed.live && !ed.model.items.length ? this.lastOrders() : [];
      if (last.length) items.push(this.button('copy', 'Copy last round\'s orders', () => { const n = ed.model.takeOrders(last); this.say(n === last.length ? 'Last round\'s orders are back' : n ? `${n} of ${last.length} orders still fit` : 'None of them fits any more'); ed.refresh(); this.changed(); }, { id: 'copy', text: small ? 'Last orders' : 'Copy last round\'s orders' }));
    }
    // What the plan does to the rig, to be read without playing it.
    const words = ed && !this.battleShown() && ed.model.items.length ? filmWords(ed.track.film(0)?.film.marks ?? []) : null;
    if (words && ed) items.push(h('button', { class: `btn plan-word${words.bad ? ' bad' : ''}`, attrs: { 'data-do': 'plan-word' }, onclick: () => { ed.head.put(words.at); this.changed(); } }, h('span', { text: words.text })));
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

  /** What is being worked on lies outside the picture: a button at that edge brings it in. The picture itself stays. */
  private placeStray(ed: Editor | null): void {
    const a = ed && !this.ptr.drag && !this.summary ? ed.astray() : null, key = a ? a.text : '';
    if (key !== this.strayKey) {
      this.strayKey = key;
      this.stray.replaceChildren(...(a ? [this.button('right', a.text, () => { this.ed?.showAim(); this.changed(); }, { id: 'show-it', cls: 'btn-cool' })] : []));
    }
    const el = this.stray.firstElementChild as HTMLElement | null;
    if (!a || !el) return;
    const v = this.pads, w = el.offsetWidth, hh = el.offsetHeight, top = this.small() ? 54 : a.x > this.W / 2 && !this.mini.el.hidden ? this.mini.el.getBoundingClientRect().bottom + 8 : v.t + 4, low = this.H - v.b - this.cardPad - hh - 6;
    el.style.left = `${Math.round(Math.max(v.l + 4, Math.min(this.W - v.r - w - 4, a.x - w / 2)))}px`;
    el.style.top = `${Math.round(Math.max(top, Math.min(low, a.y - hh / 2)))}px`;
    el.classList.toggle('to-left', a.x < this.W / 2);
  }
  private readonly stray = h('div', { class: 'stray' });
  private strayKey = '';

  // --- the bar beside what is selected ---

  private renderCard(ed: Editor | null, editing: boolean, put: (el: HTMLElement, ...c: Child[]) => void): void {
    const card = ed && editing && !this.ptr.drag ? (ed.card ? (ed.item ? this.orderCard(ed) : this.thingCard(ed)) : null) : null;
    put(this.cardHost, card);
    this.placeCard();
    // On a phone the bar of an order lies over the row of buttons: no slivers of them beside it.
    this.row.style.visibility = card && ed && this.small() && ed.item ? 'hidden' : '';
  }

  private placeCard(): void {
    const el = this.cardHost.firstElementChild as HTMLElement | null;
    const ed = this.ed;
    if (!el || !ed) return;
    const w = el.offsetWidth, hh = el.offsetHeight, v = this.pads;
    const dock = this.dock.el.hidden ? { top: this.H - 8 } : this.dock.el.getBoundingClientRect();
    const o = ed.item?.o;
    if (o) {
      const x = this.dock.placeOf(o.at + ('len' in o ? o.len / 2 : 0), ed.lane);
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
    const kinds: readonly ('left' | 'right')[] = ed.lane === 'move' ? MOVES : [];
    const change = (patch: Parameters<Editor['changeOrder']>[0]): void => { ed.changeOrder(patch); };
    const v = ed.verdict();
    return h('div', { class: 'card panel order', attrs: { 'data-panel': 'card', 'data-card': 'order' } },
      h('p', { class: `card-note${v?.bad ? ' warn' : ''}`, attrs: { 'data-verdict': '' }, text: v?.text ?? (ed.thinking ? 'Working it out…' : ' ') }),
      kinds.length ? h('span', { class: 'kinds' }, kinds.map(k => this.button(k, KIND_NAME[k], () => { ed.changeKind(k); this.changed(); }, { text: SHORT_KIND[k] ?? KIND_NAME[k], id: `kind-${k}`, pressed: k === kind, cls: k === kind ? 'btn-on' : 'btn-quiet' }))) : null,
      o.t === 'tilt' ? [
        this.button('upright', 'Stay upright', () => { ed.changeOrder({ to: 0 }); this.changed(); }, { id: 'upright', pressed: o.to === 0, cls: o.to === 0 ? 'btn-on' : 'btn-quiet', text: 'Upright' }),
        this.stepper('Lean', leanText(o.to), n => change({ to: Math.max(-90, Math.min(90, o.to + n)) }), 'to', 5)] : null,
      'len' in o ? this.stepper('Length', `${seconds(o.len)} s`, n => change({ len: Math.max(6, o.len + n) }), 'len', 6) : this.stepper('Time', `${seconds(o.at)} s`, n => change({ at: Math.max(0, Math.min(ROUND_TICKS - 6, o.at + n)) }), 'at', 6),
      // (A hop is set in the picture alone.)
      'angle' in o && o.t !== 'hop' ? this.stepper('Angle', `${o.angle}°`, n => change({ angle: (o.angle + n + 360) % 360 }), 'angle') : null,
      'power' in o && o.t !== 'hop' ? this.stepper('Power', `${o.power}%`, n => change({ power: Math.max(1, Math.min(100, o.power + n)) }), 'power') : null,
      o.t === 'hop' ? this.button('upright', 'Land upright', () => { ed.levelHop(); this.changed(); }, { id: 'level', text: 'Land upright' }) : null,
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
        isWeapon(p.kind) && !ed.live && !ed.targets().length ? h('p', { class: 'card-note', text: NOBODY }) : null,
        h('div', { class: 'card-row' },
          isWeapon(p.kind) && !ed.live ? this.button('fire', 'Add a shot', () => { const id = ed.addOrder('fire', `p${s.at}`, 60); if (id !== null) { ed.selectOrder(id); ed.refresh(); } this.changed(); }, { id: 'add-shot' }) : null,
          isGuard(p.kind) && !ed.live ? this.button('guard', 'Switch on', () => { const id = ed.addOrder('guard', `p${s.at}`, 60); if (id !== null) { ed.selectOrder(id); ed.changeOrder({ len: 240 }); ed.refresh(); } this.changed(); }, { id: 'add-guard' }) : null,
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
      if (this.waits) line = 'Others are still playing: it goes on with them.';
      else if (this.rush) line = 'Running to the end of the match…';
      else if (this.late) line = 'Catching up with the battle…';
      else if (!this.runner?.running) line = 'The battle is over here. Waiting for the other players.';
    } else if (!this.summary && (out || seat === null)) line = `${out ? 'You are out, and can watch and chat.' : 'You are watching.'}${waits.length ? ` Waiting for ${listNames(waits.map(name))}.` : ''}`;
    else if (!this.summary && seat !== null && room.seats[seat]?.ready && !bot) line = waits.length ? `Ready. Waiting for ${listNames(waits.map(name))}.` : 'Everyone is ready.';
    // (Not while something with a handle is being set: it would lie on it, and the bar of the order says it too.)
    const held = this.ed?.item?.o.t;
    const danger = this.ed && !this.summary && !this.ed.aiming && held !== 'hop' && held !== 'tilt' && held !== 'fire' && room.phase === 'planning' ? this.ed.warning() : null;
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

  /** The summary the player closed last. */
  private closed = '';
  private closeSummary(): void {
    if (this.summary) this.closed = `${this.summary.after.seed}:${this.summary.after.round}`;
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
      ['Tap a line of the timeline', 'A shot or a hop at that second. Pull on Move to drive, on Brace to stand fast, also over a drive.'],
      ['Pull along the seconds', 'Shows your rig at that moment of the plan: where it is, what has broken. Play runs from there, up to four times as fast. Nothing is used up by it.'],
      ['Fire all', 'A shot for every loaded weapon at once, from the playhead on. Guns of one kind are then aimed together; "All" in the bar of a shot switches that on and off.'],
      ['Repeat, in the bar of a shot', 'The same shot again and again until the battle ends, as fast as the gun loads.'],
      ['Tap a hop, pull the pale rig', 'To where you want to land. Pull the top of the arc up to get over a wall, and the turning grip to land at an angle, or after a somersault. Longer hops take more jump fuel.'],
      ['Pull on the Balance line', 'Keeps the rig from falling over on hills, when it brakes or lands, and stands it up if it fell. On a slope it leans along a little. Pull its handle to lean it over instead. Uses jump fuel, like hops; driving needs none.'],
      ['Arrows on the overview', 'Shots were heard from that side, by somebody you cannot see. Three arrows are near, one is very far.'],
      ['Eject, during the battle', 'Throws your Core out of a rig that is lost: press it twice. A Core that is out, also one that was torn out, is steered by you: left, right, and small jumps. Roll it to where it is safe.'],
      ['Live rounds', 'No plan: you drive, hop, aim and fire yourself while the battle runs. Hold Hop for a longer jump. Fire goes on for as long as it is held. The guns, the jump fuel and the shields have the same limits as in planned rounds.'],
      ['Drag beside the rig, two fingers', 'Move and zoom the view. It stays where you put it; Aim and My rig bring things back into the picture.'],
    ];
    const keys: [string, string][] = [
      ['Space', 'Play the plan, and pause'], ['Arrows', 'Move a chosen hop; else the view'], ['1 to 6', 'Material'], ['Ctrl Z, Ctrl Y', 'Undo, redo'], ['Delete', 'Remove what is selected'], ['Right click', 'Remove a beam or part'],
      ['Shift while dragging', 'Tenths of a second on the timeline'], ['+ and −', 'Zoom the view'], ['M', 'My rig, wide view'], ['Esc', 'Let go, close'], ['?', 'This list'],
      ['E, in a battle', 'Eject the Core (twice)'], ['A, D, Space', 'Steer a loose Core, or a rig in live rounds'], ['Q, E, S, T', 'Live: lean, brace, stay upright'], ['Mouse, 1 to 9, 0', 'Live: aim and fire, choose guns, all guns'], ['F, R, X', 'Live: shields, overcharge, eject'],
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
          h('tbody', null, (s.before.teams ? [...s.rows].sort((a, b) => Number(allied(s.before, this.ctrl.mySeat ?? -1, b.seat)) - Number(allied(s.before, this.ctrl.mySeat ?? -1, a.seat)) || teamOf(s.before, a.seat) - teamOf(s.before, b.seat)) : s.rows).map((r) => {
            const seat = room.seats[r.seat]!;
            return h('tr', { class: `${r.seat === this.ctrl.mySeat ? 'mine' : ''}${r.out ? ' out' : ''}`, style: `--seat:${COLORS[seat.color]}` },
              h('td', null, h('span', { class: 'cell' }, emblem(seat.color), s.before.teams ? teamBadge(s.before.teams[r.seat] === 1 ? 1 : 0) : null, h('b', { text: seat.name }))),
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
