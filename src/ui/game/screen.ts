// The game screen: planning with its playhead, battle and the summary after it, all over one picture. It follows
// the room, owns the panels, and draws a frame when something moves. Lives as long as the match is shown.

import { ownStorage } from '../../session/store';
import './game.css';
import type { AppController } from '../../app/controller';
import { clockText, listNames } from '../../app/lobby';
import { planningWaitsFor, stillIn } from '../../session/room';
import type { Room } from '../../session/room';
import type { BattleRunner } from '../../session/battleRun';
import { shorten } from '../../campaign';
import { gravityWords } from '../gameText';
import { CELL, CORE_MEND_MAX, MATERIALS, PARTS, SHELLS, allied, buildRules, combatTicks, coreMendCost, flies, forSale, incomeForecast, loaded, mapById, materialIndex, middleX, missionOf, partIndex, pullOf, seesNow, shellIndex, shellPath, teamOf, whereabouts } from '../../sim/index';
import type { BuildOp, Combat, MatchState, MaterialId, MissionDef, Order, PartId, Plan, Rig, Ruin } from '../../sim/index';
import { noShop } from '../campaign/goals';
import { MissionSide } from '../campaign/missionSide';
import { chatSlot } from '../chat/chatDock';
import { connectionBanner, leaveQuestion, messageStrip } from '../common';
import { askConfirm } from '../confirmDialog';
import { Sources, actionButton, append, h, morph, on } from '../dom';
import type { Child } from '../dom';
import { COLORS, emblem } from '../icons';
import { PLAYER_COLOR_IDS } from '../../session/playerColors';
import { EV, EV_STRIDE, LOST, rigMass, rigTilt } from '../../sim/physics';
import { HINTS, line } from '../lines';
import type { LineKind } from '../lines';
import { BattleCam } from './battleCam';
import { Shown } from './shown';
import type { AheadNews } from '../../session/aheadRun';
import { Dock, KIND_NAME, LOW, howSign } from './dock';
import { Editor, HIGH_MOST, HIGH_STEP, MATS, NOBODY, MAT_NAME, kindOf } from './editor';
import type { Tool } from './editor';
import { FilmStage, filmWords } from './film';
import { flightWords, partTag, strengthOf, strengthText } from './building';
import { fitPanel, fitTiles } from './fitPanel';
import { loadAuto, saveAuto } from './autoPref';
import { CoreHits, corePoints } from './coreText';
import type { FitHost, FitId } from './fitPanel';
import { HARD, comesDown, drawFlight, drawLanding, fallsHard, flightArt, shortOf } from './flightSigns';
import { HandHints, handText } from './handHints';
import { helpParts } from './helpText';
import { EmojiOver } from './emojiOver';
import { Hints } from './hints';
import type { HintId, TipId } from './hints';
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
import { LimitWord, beyond, drawLiveAim, drawLoading, drawStretch, mouseAim } from './liveAim';
import { Pilot, gauges, gunNow, hasGun, kindOf as gunKind, surgeReady, takesRepeat, targets } from './pilot';
import type { Hold } from './pilot';
import { PilotPanel, gunPicture } from './pilotPanel';
import type { Tried } from '../../app/missionDesk';
import { PlanModel, ownOrders, stillBuilds } from './planModel';
import { Playhead } from './playhead';
import { Pointers } from './pointer';
import type { Drag, Press } from './pointer';
import type { Box } from './labels';
import { ShotLog, shotTitle } from './shotLog';
import type { ShotReport } from './shotLog';
import { HOW, flagSign } from './stops';
import { stops } from './stopped';
import { barsOf } from './way';
import type { WayBar } from './way';
import { UNSENT, handsOff, hasNews, pauseAfter, sendsNow } from './sending';
import { heardText, incomeText, listOf, outText, summarize } from './report';
import type { SeatReport } from './report';
import { sound } from './sound';
import { teamBadge } from '../seatParts';
import { soundRow } from '../soundRow';
import { reportButton } from '../reportButton';
import { settingsButton } from '../settings/settingsButton';
import { PadHands } from '../pad/hands';
import { roundStrip } from '../statsView';
import { labelOf, padUse } from '../pad/inUse';
import type { PadState } from '../pad/state';
import { buttonName } from '../../settings';
import type { KeyAction } from '../../settings';
import { fullScreenButton } from '../fullScreenButton';
import { isMaterial, tilePicture } from './tileArt';
import { PART_NAME, ROUND_TICKS, STEP, isGuard, isWeapon, laneOf, lanesOf, isMove, salvoTime, seconds } from './timelineMath';

const SHOP: readonly PartId[] = ['wheel', 'bigwheel', 'giantwheel', 'track', 'cannon', 'scatter', 'thruster', 'tank', 'mortar', 'flak', 'repair', 'drill', 'cluster', 'emp', 'dome', 'railgun', 'howitzer'];
const TIP: Record<MaterialId | PartId, string> = {
  timber: 'Light and cheap, but weak.', steel: 'Long and strong both ways. Heavy.', stone: 'Very strong when squeezed, weak when pulled.',
  cable: 'Very long. Only holds when pulled.', plate: 'Armour: soaks up hits, poor as a frame.', reactive: 'Swallows one explosion.',
  wheel: 'Light and quick. Gets over small shell holes only.', bigwheel: 'Rolls through wider holes. Heavier, so hops are shorter.',
  giantwheel: 'Nearly nothing stops it. Very heavy, and a big target.', track: 'Climbs steepest, but is slow. Two that share a beam make one belt.', thruster: 'Pushes the way the rig stands. With one on each side it can fly.', tank: 'More fuel for every battle. Explodes when it is shot.', cannon: 'A good arc and a round crater.', scatter: 'Short range, seven pellets.',
  mortar: 'High over walls, wide crater.', flak: 'Shoots down shells while it is on, but never a railgun\'s.', repair: 'Mends what is near it after each battle.',
  drill: 'Bores in and goes off deep down.', cluster: 'Splits above the target.', emp: 'Switches off guns and shields.', dome: 'A shield toward one side while it is on. EMP goes through.',
  railgun: 'Straight through a ridge. Kicks hard.', howitzer: 'Very far, a huge crater.',
};
/** What this browser keeps for the game; null where it may not. */
/** Names that fit under a small picture. */
const SHORT: Partial<Record<Tool, string>> = { bigwheel: 'Big', giantwheel: 'Giant', tank: 'Tank', repair: 'Repair', reactive: 'React.', cut: 'Remove' };
const NEXT: Record<Ruin['kind'], string> = { storm: 'STORM NEXT ROUND', crumble: 'BREAKS OFF NEXT ROUND', flood: 'WATER NEXT ROUND', none: 'STORM NEXT ROUND' };
/** So long the brief instruction of a mission stands there at the start of the battle. */
const BRIEF_MS = 3000;
/** (In a mission nothing waits for a next round: the ruin comes in this very battle, and a line shows how far.) */
const nextText = (r: Ruin, mission = false): string | null => (mission ? (r.kind === 'none' ? null : `${r.kind === 'flood' ? 'WATER' : 'STORM'} COMES THIS FAR`) : r.next.left === r.left && r.next.right === r.right && r.next.floor === r.floor ? null : NEXT[r.kind]);

type PanelId = 'none' | 'people' | 'help';
interface Summary { before: MatchState; after: MatchState; rows: SeatReport[]; words: string; saw: string; heard: string; shots: readonly ShotReport[]; losses: readonly string[]; /** In a mission: the try that the card is about. */ tried?: Tried }

/** For so long after the card of a try has appeared, ms, no key and no press on it counts, and for a while longer none that comes so soon after the one before: whoever fires or taps in quick succession does it a few times more before seeing the card. */
const CARD_FRESH_MS = 400, SERIES_MS = 300, SERIES_MOST_MS = 1500;

/** What a key can hold down in a battle. */
const HOLD_KEYS: readonly (Hold & KeyAction)[] = ['left', 'right', 'jump', 'brace', 'fire', 'leanl', 'leanr'];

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
  private readonly padHands: PadHands;
  /** Everything that is different in a mission of the campaign. */
  private readonly side: MissionSide;
  /** The plan of the last try at a mission: its steps can still be undone in the next one. */
  private kept: { id: string; model: PlanModel } | null = null;
  /** Pulled to its rim the aiming ring fires as well. */
  private get rim(): boolean { return this.ctrl.settings.now.touch.rim; }
  /** A line of the running battle: who was knocked out, what was found. */
  private readonly feed = h('div', { class: 'feed', attrs: { 'aria-live': 'polite', 'data-panel': 'feed' }, hidden: true });
  private readonly top = h('div', { class: 'hud-top' });
  private readonly left = h('div', { class: 'side side-left panel', attrs: { 'data-panel': 'left' } });
  private readonly right = h('div', { class: 'side side-right panel scrolls', attrs: { 'data-panel': 'right' } });
  private readonly more = h('span', { class: 'more', attrs: { 'aria-hidden': 'true' }, hidden: true }, art('down'));
  private readonly row = h('div', { class: 'float-row' });
  private readonly strip = h('div', { class: 'strip panel', attrs: { 'data-panel': 'strip' }, hidden: true });
  private readonly cardHost = h('div', { class: 'card-host' });
  /** The panel "Drive" or "Level" beside the shop, while it is open. */
  private readonly fitHost = h('div', { class: 'fit-host' });
  private fitOpen: FitId | null = null;
  private readonly notes = h('div', { class: 'notes' });
  private readonly sheet = h('div', { class: 'sheet-host' });
  private readonly toast = h('div', { class: 'say', attrs: { role: 'status', 'aria-live': 'polite' }, hidden: true });
  private readonly shade = h('div', { class: 'hurry', attrs: { 'aria-hidden': 'true' } });
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  private readonly off: (() => void)[] = [];

  private panning = false;
  private readonly shopMade = new Sources();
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
  /** With several people: the same battle with the own rig ahead of it, as it is drawn and heard. Null: the battle is drawn as it is. */
  private shown: Shown | null = null;
  /** The battle as the picture, the sound and the camera have it. */
  private get seen(): Combat | null { return this.battle && (this.shown?.view ?? this.battle); }
  /** The own rig as it is now, with what its player did a moment ago: for the hands and all that they read. */
  private get own(): Combat | null { return this.battle && ((this.shown && (this.runner?.ahead?.mine as Combat | null | undefined)) || this.battle); }
  private runner: BattleRunner | null = null;
  private orders: { key: string; list: Order[] } = { key: '', list: [] };
  private shownPanel: PanelId = 'none';
  /** The menu or the help over the game. Alone, the player need not hurry with it: the match stands still meanwhile. */
  private get panel(): PanelId { return this.shownPanel; }
  private set panel(to: PanelId) {
    // (Let go first: a battle that stands still counts as not being steered, and what was held would go on afterwards.)
    if (to !== 'none' && this.flying) this.letGo();
    this.shownPanel = to;
    this.ctrl.hold('menu', to !== 'none');
  }
  private clockShown = '';
  private toastTimer = 0;
  private sentVersion = UNSENT;
  /** Since when this page has had the plan. */
  private planFrom = 0;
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
  private mirrored = false;
  private stripFor: Combat | null = null;
  private pads = { l: 0, t: 0, r: 0, b: 0 };
  private cardPad = 0;
  /** What players say in a public room, over their rigs. */
  private readonly emoji: EmojiOver;
  private late = false;

  constructor(private readonly ctrl: AppController) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.pic = new Picture(this.touch, calm, false);
    this.el = h('div', { class: 'game-live', attrs: { 'data-picture': '' } });
    this.ptr = new Pointers(this.pic.canvas, this.el, {
      press: (p, b): Drag | null => this.press(p, b),
      pinch: (dx, dy, f, x, y): void => { if (this.nearer(f)) return; this.pan(dx, dy); this.pic.r.camera.zoomAt(f, x, y); this.pic.r.camera.snap(); },
      wheel: (x, y, f): void => { if (this.nearer(f)) return; this.moved(); this.pic.r.camera.zoomAt(f, x, y); },
      fresh: (since): boolean => { const t = performance.now() - this.cardAt; return this.summary?.tried !== undefined && (t < CARD_FRESH_MS || (t < SERIES_MOST_MS && since < SERIES_MS)); },
      // (While the picture is pulled along nothing on the panels changes; what does, `moved` says.)
      changed: (): void => { const pans = this.ptr.drag?.pans === true; this.lastTouch = performance.now(); if (!pans || !this.panning) this.dirty = true; this.panning = pans; },
    });
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.dock = new Dock(this.ptr, () => this.changed(), () => this.small(), () => window.innerHeight < LOW, () => this.shift, {
      get head(): Playhead { return self.ed?.head ?? self.spare; },
      toggle: (): void => this.togglePlay(), toStart: (): void => { this.ed?.head.toStart(); }, faster: (): void => { this.ed?.head.faster(); }, put: (t): void => { this.ed?.head.put(t); this.changed(); },
    });
    this.cam = new BattleCam(this.pic.r.camera, () => this.small());
    this.cam.eyes = this.pic.r.eyes;
    this.hints = new Hints(id => this.hintAt(id));
    this.mini = new MiniMap(this.ptr, (x, y) => { this.moved(); const c = this.pic.r.camera; c.lookAt(x + (c.padR - c.padL) / 2 / c.tk, y + (c.padB - c.padT) / 2 / c.tk); }, () => this.small());
    this.pilot = new Pilot(act => this.ctrl.live(act), () => performance.now(), () => this.ctrl.firstMove());
    this.pilot.auto = loadAuto(ownStorage());
    this.side = new MissionSide({
      ctrl, touch: this.touch, small: (): boolean => this.small(), camera: (): Picture['r']['camera'] => this.pic.r.camera, editing: (): boolean => this.mayEdit(), say: (t): void => this.say(t), changed: (): void => this.changed(),
      button: (a, label, run, o): HTMLElement => this.button(a, label, run, o), clock: (): string => this.clockShown, flush: (): void => this.send(true),
      closeCard: (): void => this.closeSummary(), driveAgain: (): void => this.driveAgain(), closePanel: (): void => { this.panel = 'none'; this.changed(); }, help: (): void => { this.panel = 'help'; this.changed(); },
    });
    this.padHands = new PadHands(this.pilot, {
      eject: (): void => this.eject(), surge: (): void => { this.pilot.twice('surge', Math.round(this.pilot.aim.angle)); }, auto: (): void => this.setAuto(!this.pilot.auto), aims: (): void => { this.mouse = null; },
      guards: (): void => { if (this.own) this.pilot.setGuards(this.own, this.ctrl.mySeat ?? -1, !this.pilot.guards); }, nextGun: (): void => this.nextGun(),
    });
    this.panelOf = new PilotPanel(this.pilot, {
      auto: (): void => this.setAuto(!this.pilot.auto),
      rim: (): boolean => this.rim, setRim: (on): void => this.ctrl.settings.setRim(on),
      get touch(): boolean { return self.touch && !padUse.on; }, label: (a): string => this.label(a), places: () => this.ctrl.settings.now.touch.places, gone: () => this.ctrl.settings.now.touch.gone, seat: (): number => this.ctrl.mySeat ?? -1, battle: (): Combat | null => (this.battleRuns() ? this.own : null), changed: (): void => { this.lastTouch = performance.now(); },
      eject: (): void => this.eject(), surge: (): void => { this.pilot.twice('surge', Math.round(this.pilot.aim.angle)); }, danger: (): ReturnType<GameScreen['fleeing']> => this.fleeing(), lesson: (): string | null => this.lesson, back: (): void => { this.unfocus(); if (this.cam.follow !== 'me') { this.cam.follow = 'me'; this.dirty = true; } },
    });
    this.emoji = new EmojiOver(ctrl, () => {
      const all = this.top.getBoundingClientRect().bottom;
      return { all, right: Math.max(all, this.mini.el.getBoundingClientRect().bottom) };
    });
    this.el.append(this.pic.canvas, this.shade, this.emoji.el, this.left, this.right, this.more, this.row, this.mini.el, this.dock.el, this.strip, this.panelOf.el, this.top, this.stray, this.cardHost, this.fitHost, this.hints.el, this.notes, this.feed, this.sheet, this.toast);
    this.wire();
    this.raf = requestAnimationFrame(this.frame);
  }

  // --- small helpers --------------------------------------------------------------------------------

  small(): boolean { return window.innerHeight < 520; }
  private get room(): Room { return this.ctrl.room!; }
  /** The mission being played, or null in a match. */
  private get mission(): MissionDef | null { const m = this.ctrl.room?.match; return (m && missionOf(m)) ?? null; }
  private changed(): void { this.dirty = true; this.lastTouch = performance.now(); }

  say(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    this.dirty = true; // (a first hint makes room for it: never two at once)
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.unsay(), 1600 + text.length * 32);
  }
  private unsay(): void { clearTimeout(this.toastTimer); if (!this.toast.hidden) { this.toast.hidden = true; this.dirty = true; } }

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
    listen(window, 'keyup', e => this.keyUp(e as KeyboardEvent));
    listen(window, 'blur', () => { this.shift = false; this.letGo(); });
    // (Somebody writes in the chat: the keys are for that now.)
    listen(window, 'focusin', (e) => { if ((e.target as Element | null)?.matches('input, textarea')) this.letGo(); });
    // (Also over the buttons: the mouse aims wherever it is.)
    listen(window, 'pointermove', (e) => { const p = e as PointerEvent; if (p.pointerType !== 'mouse') return; this.mouse = { x: p.clientX, y: p.clientY }; if (this.ed && !this.battleShown() && this.ed.hover(p.clientX, p.clientY, p.target === this.pic.canvas)) this.lastTouch = performance.now(); });
    listen(this.el, 'pointerdown', e => { this.shift = (e as PointerEvent).shiftKey; this.side.endLook(this.ed); });
    listen(this.el, 'wheel', () => this.side.endLook(this.ed));
    // (The panel of a device covers what the timeline is about.)
    listen(this.dock.el, 'pointerdown', () => { if (this.fitOpen) { this.fitOpen = null; this.dirty = true; } });
    listen(document, 'visibilitychange', () => { if (document.hidden) { this.send(true); this.letGo(); } });
  }

  dispose(): void {
    this.ctrl.hold('menu', false);
    cancelAnimationFrame(this.raf);
    this.hush(false);
    sound.ambience(false);
    this.send(true);
    this.leaveRunner();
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
      this.leaveRunner();
      this.runner = online.runner;
      this.runner.onTick = (): void => this.tick();
      if (this.runner.ahead) this.runner.ahead.on = (news): void => this.ahead(news);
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
      // (The hand may be on something already: that was for the rig without it.)
      if (this.ed && this.ed.model.version === 0 && this.ed.model.empty && d && d.build.length + d.orders.length + (d.stops?.length ?? 0) > 0) { this.ptr.cancel(); this.startEditor(state, seat!); }
      return;
    }
    this.planKey = key;
    this.readyBy = 0;
    this.onOver = null;
    if (state.mission !== undefined) { this.followMission(state, seat!); return; }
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

  /** Building for a mission, for the first time or after a try: then with a card about it, and with the same rig. */
  private followMission(state: MatchState, seat: number): void {
    this.ptr.cancel();
    const tried = this.side.triedBefore(state), before = this.battleBefore;
    this.summary = tried && this.battle && before ? { before, after: state, rows: [], words: '', saw: '', heard: '', shots: [], losses: [], tried } : null;
    if (this.summary) { this.side.opened(); this.cam.follow = 'free'; this.cardAt = performance.now(); if (tried?.result.won) sound.ui('win'); } else this.battle = null;
    this.ed = null;
    this.panel = 'none';
    this.sceneKey = '';
    this.sizeDirty = true;
    this.startEditor(state, seat);
  }
  /** Since when the card of a try is there: a key that was still down in the battle must not close it, nor a shot or a tap that was meant for the rig. */
  private cardAt = 0;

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
    const def = missionOf(state), draft = this.ctrl.state.online!.client.draft, had = def ? stillBuilds(state, seat, draft?.build ?? this.ctrl.book.mission(def.id).build ?? []) : null;
    // (The steps of all tries add up: here those go that came to nothing.)
    const model = new PlanModel(state, seat, had ? { build: [...shorten(state, seat, had.build)], orders: [] } satisfies Plan : draft);
    if (def && had?.lost) {
      this.ctrl.patchedBuild(model.build);
      if (this.kept?.id !== def.id) this.say(`This mission has changed: ${had.lost} ${had.lost === 1 ? 'step' : 'steps'} of your rig could not be kept.`);
    }
    if (def) {
      model.remember(this.kept?.id === def.id ? this.kept.model : null);
      this.kept = { id: def.id, model };
    }
    if (def?.id !== this.autoFor) { this.autoFor = def?.id; this.pilot.auto = def ? true : loadAuto(ownStorage()); }
    model.beginAuto(this.pilot.auto);
    this.sentVersion = UNSENT;
    this.planFrom = performance.now();
    this.ed = new Editor(model, this.pic.r, this.ptr, {
      touch: this.touch, small: (): boolean => this.small(), view: (): { b: number; l: number; t: number; r: number; } => ({ ...this.pads, b: this.pads.b + this.cardPad }), size: (): { w: number; h: number; } => ({ w: this.W, h: this.H }),
      say: (t): void => this.say(t), sound: (n): void => sound.ui(n), changed: (): void => this.changed(), builds: (): void => this.dock.fold(), mayEdit: (): boolean => this.mayEdit(),
      walls: (lasting): readonly Box[] => { const r = this.cardHost.firstElementChild?.getBoundingClientRect(), w = this.walls(lasting); return r?.width ? [...w, { left: r.left, top: r.top, right: r.right, bottom: r.bottom }] : w; }, nameOf: (s): string => this.room.seats[s]?.name ?? '', colorOf: (s): number => this.colorOf(s), had: (): Rig | null => (this.hadFor(state) ? this.had : null), shots: (): readonly ShotReport[] => (this.hadFor(state) ? this.shots : []),
    });
    if (old) { this.ed.tool = old; this.ed.mat = old; }
    if (def) {
      // (Whatever was in the hand before: only what this shop has.)
      const mat = old && def.mats.includes(old) ? old : def.mats[0];
      if (mat) this.ed.mat = mat;
      this.ed.tool = mat ?? def.parts[0] ?? (noShop(def) ? this.ed.mat : 'cut');
    }
    this.ed.mirror = this.mirrored;
    this.sceneKey = '';
  }

  /** Whether what is kept is of the battle just before this state. */
  private hadFor(state: MatchState): boolean { return state.mission === undefined && this.battleBefore?.seed === state.seed && this.battleBefore.round === state.round - 1; }

  /** Where the panels are, without the bar of what is selected (it finds its place among them): read a few times a second.
   *  `lasting`: without the messages that are gone in a moment. */
  private walls(lasting = false): readonly Box[] {
    const now = performance.now();
    if (now - this.wallsAt < 150) return lasting ? this.wallList.filter(b => !b.passing) : this.wallList;
    this.wallsAt = now;
    this.wallList = [...this.el.querySelectorAll('.side, .fit, .dock, .hud-top > *:not(.gap), .float-row > *, .mini, .note-line, .say, .hint-box, .feed')].flatMap((el) => {
      // (The row of buttons goes away on a phone while an order is set: what is not seen is in nobody's way.)
      if (el.parentElement === this.row && this.row.style.visibility === 'hidden') return [];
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
    this.shown = this.runner!.ahead && (room.battle?.lag ?? 0) > 1 ? new Shown(c, seat ?? -1) : null;
    const mine = this.shown && (this.runner!.ahead!.mine as Combat | null);
    if (mine) this.shown!.begin(mine);
    this.pic.loadFight(this.seen!, room.match!, this.who());
    this.pic.r.look(this.seen!, this.ctrl.mySeat ?? -1, true);
    const big = c.mission?.def.foes.findIndex(f => f.inView) ?? -1;
    this.cam.guardian = big < 0 ? -1 : c.rigOf[big + 1] ?? -1;
    if (!again) {
      this.look0();
      this.cam.begin(this.ctrl.mySeat !== null && (c.rigOf[this.ctrl.mySeat] ?? -1) >= 0);
      this.told = c.lostAt.map(() => 0);
      this.feed.hidden = true;
      // (While a mission waits for its player, the brief stands with the words that say so: renderNotes.)
      this.waited = this.ctrl.waits;
      if (!this.waited) this.showBrief();
    }
    // (What was said while building is of no use any more, and would lie over the battle.)
    this.hints.el.replaceChildren();
    if (!again) this.unsay();
    this.fast = false;
    this.sizeDirty = true;
    this.pic.r.camera.speed = 2.2;
    this.pilot.begin(this.own!, this.ctrl.mySeat ?? -1);
    if (!again) this.pilot.carryOver(this.keysDown, seat !== null && (c.rigOf[seat] ?? -1) >= 0 && flies(c, seat));
    // (The Ready button may still have the focus, and Space would press whatever stands there now. The mouse aims once it moves.)
    if (!again) { this.cam.hands = null; this.mouse = null; this.unfocus(); }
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
    return this.orders.key === key ? ownOrders(this.orders.list) : [];
  }

  // --- the plan goes to the host ------------------------------------------------------------------------

  private send(now = false): void {
    const m = this.ed?.model, match = this.ctrl.room?.match;
    // (The room may be another one by now: that plan was not for it.)
    if (m && (m.state.mission !== match?.mission || m.state.seed !== match?.seed || m.state.round !== match.round)) return;
    if (!m || m.version === this.sentVersion || !this.ctrl.room || !this.ctrl.state.online?.client.mayPlan) return;
    const left = this.ctrl.msLeft(this.ctrl.room.deadline), at = performance.now();
    if (!hasNews({ version: m.version, sent: this.sentVersion, auto: m.auto, left, age: at - this.planFrom })) return;
    if (!now && !sendsNow({ left, drag: this.ptr.drag !== null, now: at, notBefore: this.sendAt })) return;
    this.sentVersion = m.version;
    this.sendAt = at + pauseAfter(left);
    this.ctrl.setDraft(m.plan());
  }

  /** Ready was pressed while the way was still being worked out: it is said when that is done, or at this moment at the latest. 0: no. */
  private readyBy = 0;

  private ready(): void {
    if (!this.ed || this.readyBy > 0) return;
    const on = this.room.seats[this.ed.seat]?.ready;
    if (!on) {
      // What is in the hand and may be built there is built.
      if (this.ed.placing) this.ptr.finish(); else this.ptr.cancel();
      const left = this.ctrl.msLeft(this.room.deadline) ?? Infinity;
      // (Without any way for this very rig it would just stand there: that is worth a longer wait.)
      if (this.ed.finding && left > 1500) { this.readyBy = performance.now() + Math.min(left - 1000, this.ed.model.wayless ? 8000 : 2500); this.ed.head.toStart(); this.changed(); return; }
    }
    this.sayReady(on === true);
  }

  /** Every frame while Ready waits: the way gets most of the page's time until it is there. */
  private finishWay(ed: Editor): void {
    const until = performance.now() + 24;
    while (ed.finding && performance.now() < until) ed.think(performance.now());
    if (ed.finding && performance.now() < this.readyBy) return;
    if (ed.model.wayless) this.say('The way was not worked out in time: your rig stays where it is.');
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
    if (same && !moving && !news && !ed.finding && !this.ptr.drag && !head.playing && now - this.lastTouch > 500 && now - this.lastDraw < 98) return;
    this.lastDraw = now;
    this.pic.r.drawBattle({ alpha: 1, dt: head.playing ? dt : Math.min(dt, 1 / 60), ruin: state.ruin, next: nextText(state.ruin, state.mission !== undefined) });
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
    this.ctrl.stats.tick(c);
    // The log sees every tick, also those that are skipped.
    if (this.logOf !== c) { this.logOf = c; const s = this.ctrl.mySeat; this.log = s === null ? null : new ShotLog(c, s, i => this.room.seats[i]?.name ?? ''); }
    this.log?.take();
    // (A shell that vanishes in the air needs a word: whose flak or shield it was.)
    const why = this.log?.news ?? null;
    if (why !== null) { this.log!.news = null; if (c === this.battle && performance.now() - this.stoppedAt > 5000) { this.stoppedAt = performance.now(); this.remark(`${why.charAt(0).toUpperCase()}${why.slice(1)}`, 3000); } }
    if (c !== this.battle) return;
    // (Reading the whole ground afresh afterwards would take so long that the next ticks are missed as well, and so on for ever.)
    if (this.runner!.behind > 30) { this.missed = true; this.shown?.skip(); if (this.pic.world === this.seen!.world) this.pic.r.unseen(c.world); return; }
    if (this.shown) { this.shown.take(); if (!this.runner!.ahead!.mine) this.showTick(); } else this.show(c);
  }
  /** The next tick of the picture that has the own rig ahead. */
  private showTick(): void { this.shown!.tick(); this.show(this.shown!.view); }
  private ahead(news: AheadNews): void {
    const q = this.shown, mine = this.runner?.ahead?.mine as Combat | null | undefined;
    if (!q || (this.runner?.battle !== (this.battle as unknown) && news !== 'end')) return;
    switch (news) {
      case 'begin': if (mine) q.begin(mine); break;
      case 'tick': q.fired(); this.showTick(); break;
      case 'back': q.back(); break;
      case 'retick': { const redo = this.runner!.ahead!.redo as Combat | null; if (redo) q.refired(redo); break; }
      case 'again': if (mine) q.again(mine); break;
      case 'end': q.end(); break;
    }
  }
  private leaveRunner(): void {
    if (!this.runner) return;
    this.runner.onTick = null;
    if (this.runner.ahead) this.runner.ahead.on = null;
  }
  private stoppedAt = -1e9;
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
    this.hush(this.ctrl.paused);
    sound.ambience(room.phase === 'planning' && !this.ed?.head.playing && !this.ctrl.paused);
    // (The page does not redraw while a finger is down; a battle begun again must not wait for that.)
    if (this.room.phase === 'battle' && this.runner?.battle && this.battle && this.runner.battle !== (this.battle as unknown)) this.followBattle(this.room);
    if (this.sizeDirty) this.measure();
    if (this.dirty) { this.dirty = false; this.hud(); }
    // (No planKey: the next round is here, but `update` has not seen it yet. The battle stays in the picture.)
    if (this.battle && (this.room.phase === 'battle' || this.summary || this.planKey === '')) this.playBattle(dt);
    else this.playPlan(now, dt);
    this.emoji.frame(this.topOf, this.W, this.H, this.pads);
    // The time is up in a moment: the beam in the hand still counts.
    if (this.ed?.placing && this.room.phase === 'planning' && !this.ctrl.paused && handsOff(this.ctrl.msLeft(this.room.deadline))) this.ptr.finish();
    this.send();
  };

  /** The middle of the upper edge of a player's rig on the screen. */
  private readonly topOf = (seat: number, at: { x: number; y: number }): boolean => {
    const c = this.seen, shown = c !== null && this.battleShown(), rig = this.room.match?.rigs[seat], cam = this.pic.r.camera;
    if (!rig?.alive && !shown) return false;
    const r = shown ? c.rigOf[seat] ?? -1 : -1;
    if (shown && r < 0) return false;
    at.x = cam.toScreenX(shown ? (c.world.rigX0[r]! + c.world.rigX1[r]!) / 2 : rig!.x);
    at.y = cam.toScreenY(shown ? c.world.rigY0[r]! : rig!.y - 60);
    return true;
  };

  /** A match that stands still makes no sound, not even the last one's echo. */
  private hush(on: boolean): void { if (on !== this.hushed) { this.hushed = on; if (on) sound.suspend(); else sound.resume(); } }
  private hushed = false;

  // --- by hand, during the battle ---------------------------------------------------------------------

  private battleRuns(): boolean { return this.battle !== null && this.runner?.battle === (this.battle as unknown) && !this.ctrl.paused && this.runner?.hurrying === false && this.gaveUp !== this.battleKey; }
  /** The battle that is shown (it stays the same when the runner begins it again), and the one in which the player gave up steering by Skip. */
  private battleKey = '';
  private gaveUp = '';
  /** The battle in which the hands have been given to the player. */
  private handsIn = '';

  /** To the end of the battle. While the player steers, that means giving it up: asked first. */
  private skip(): void {
    const go = (): void => { this.gaveUp = this.battleKey; this.letGo(); this.ctrl.skipBattle(); this.changed(); };
    if (!this.flying) { go(); return; }
    this.letGo();
    const key = this.battleKey;
    askConfirm({ question: 'Give up steering this round?', confirmLabel: 'Give up and skip', stillValid: () => this.flying && this.battleKey === key, onConfirm: go });
  }
  private get flying(): boolean { return this.battleRuns() && (this.pilot.mode === 'rig' || this.pilot.mode === 'core'); }

  /** The mission that the switch for balancing stands for right now; undefined: a match. */
  private autoFor: string | undefined;
  /** Balancing on or off, for this battle and for the plans that follow; in a match also kept on this device. */
  private setAuto(on: boolean): void {
    if (this.battleShown()) this.ctrl.firstMove();
    if (this.autoFor === undefined) saveAuto(ownStorage(), on);
    this.pilot.setAuto(on);
    if (this.ed && !this.battleShown()) { this.ed.model.setAuto(on); this.ed.refresh(); } else this.ed?.model.beginAuto(on);
    this.changed();
  }

  /** Every frame: who steers what, and where the camera looks. */
  private steer(c: Combat): void {
    const seat = this.ctrl.mySeat ?? -1, w = c.world, p = this.pilot, was = p.mode;
    // (`c`: as it is drawn.)
    if (!this.battleRuns()) { if (p.mode !== 'none') { p.pause(); this.dirty = true; } if (!this.ctrl.paused) this.cam.hands = null; this.panelOf.render(this.small()); return; }
    const armed = p.guns.length > 0;
    if (p.look(this.own!, seat)) { this.remark(c.mission && this.side.hopeless(c.mission.def, c) ? 'The Core has to arrive in its cradle' : 'Your Core is loose: steer it!'); this.cam.follow = 'me'; this.near = null; }
    if (p.mode !== was) { this.dirty = true; this.sizeDirty = true; if (was === 'none' && p.mode === 'rig' && this.handsIn !== this.battleKey) { this.handsIn = this.battleKey; this.cam.follow = 'me'; this.near = null; } }
    this.aimNow(c);
    this.teachHands();
    if (p.mode === 'rig' && was === 'rig' && this.flew && !p.flies) this.remark('Too weak to fly now: it only hops');
    this.flew = p.mode === 'rig' && p.flies;
    if (armed && p.mode === 'rig' && !p.guns.length) this.remark('No gun is left');
    if (p.stuck && p.smallWheels && this.stuckTold !== c.before.seed) { this.stuckTold = c.before.seed; this.remark('Stuck on small wheels. The shop has bigger ones.', 6000); }
    if (p.mode === 'rig' || p.mode === 'core') {
      // It looks ahead to where the player aims. With the mouse that goes by the place of the mouse, not by the aim:
      // the aim changes when the picture moves, and the two would chase each other.
      const a = (p.aim.angle * Math.PI) / 180, far = p.mode === 'rig' ? (this.small() ? 70 : 130) + p.aim.power * 1.6 : 0, m = p.mode === 'rig' ? this.mouse : null, k = this.pic.r.camera.tk;
      const ahead = m ? { x: ((m.x - this.W / 2) * 0.3) / k, y: ((m.y - this.H / 2) * 0.22) / k } : { x: Math.cos(a) * far, y: -Math.sin(a) * far * 0.35 };
      // In the air one has to see where it goes: ahead of the rig, down when it falls, and from a little further away.
      const air = p.flies && p.air, j = w.rigCore[c.rigOf[seat]!]!, high = air ? { x: Math.max(-160, Math.min(160, w.jvx[j]! * 0.35)), y: Math.max(-60, Math.min(150, w.jvy[j]! * 0.4)) } : { x: 0, y: 0 };
      this.cam.hands = { loose: p.mode === 'core', near: this.near ?? (air ? (this.small() ? 0.66 : 0.95) : null), x: ahead.x + p.side * 40 + high.x, y: ahead.y + high.y, byHand: this.near !== null };
      this.pic.r.camera.speed = 4;
    } else this.cam.hands = null;
    this.panelOf.render(this.small());
  }
  /** The own rig could fly a moment ago. */
  private flew = false;
  /** Seed of the match in which bigger wheels have been mentioned. */
  private stuckTold = -1;
  /** The edge of the ruin is near, or one is in it: which way to go. */
  private fleeing(): { text: string; dir: -1 | 0 | 1 } | null {
    const c = this.seen, r = c?.rigOf[this.ctrl.mySeat ?? -1] ?? -1;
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

  /** How the hands work, above their buttons in the first live battle: no other message comes there. */
  private readonly handHints = new HandHints(ownStorage());
  private lesson: string | null = null;
  /** Until then the brief instruction of a mission stands over the battle. */
  private briefTill = 0;
  private showBrief(): void {
    const brief = this.mission?.brief;
    this.briefTill = brief ? performance.now() + BRIEF_MS : 0;
    if (brief) this.remark(brief, BRIEF_MS);
  }
  /** The mission stood still for its player a moment ago. */
  private waited = false;
  private teachHands(): void {
    // (What the mission is about comes first, and in the same place.)
    const p = this.pilot, l = this.handHints, on = p.mode === 'rig' && performance.now() >= this.briefTill;
    if (on) l.look(performance.now(), { drive: p.side !== 0, fire: p.held.has('fire'), hop: !p.flies && p.held.has('jump'), fly: p.air && p.turning }, p.flies, p.guns.length > 0);
    const text = on && l.step ? handText(padUse.on ? 'pad' : this.touch ? 'touch' : 'keys', l.step, a => (a === 'less' || a === 'more' ? buttonName(this.ctrl.settings.now.pad[a][0] ?? -1, padUse.shapes) : this.label(a))) : null;
    if ((text === null) !== (this.lesson === null)) this.sizeDirty = true;
    this.lesson = text;
  }

  /** Out of its cradle, up and a little toward where it will be safe. */
  private eject(): void {
    const c = this.seen, seat = this.ctrl.mySeat ?? -1;
    if (!c || !this.battleRuns()) return;
    const core = c.world.rigCore[c.rigOf[seat] ?? -1], n = c.ruin.next;
    const to = core === undefined ? 0 : middleX(mapById(c.before.map), n) - c.world.jx[core]!;
    this.pilot.twice('eject', Math.round(90 - Math.max(-22, Math.min(22, to / 30))));
  }

  /** Where the mouse is, once it has moved in this battle. */
  private mouse: { x: number; y: number } | null = null;
  /** Where the mouse was when it last aimed, and whether the aim stays as it is until the mouse moves on. */
  private aimedX = NaN;
  private aimedY = NaN;
  private steady = false;
  /** Every frame: from the chosen gun toward the mouse, also while the rig moves and the mouse does not; the further away, the more power. */
  private aimNow(c: Combat): void {
    const p = this.pilot, m = this.mouse;
    if (!m) { this.aimedX = NaN; return; }
    if (p.mode !== 'rig') return;
    // (The picture makes room for the guardian of a mission: the gun moves on the screen, but nobody has aimed elsewhere. A click where the mouse lies is no move either.)
    if (m.x !== this.aimedX || m.y !== this.aimedY) { this.aimedX = m.x; this.aimedY = m.y; this.steady = false; } else if (this.cam.turning) this.steady = true;
    if (this.steady) return;
    // (Without a gun the Core's own beam is aimed, as long as it is to be had.)
    const seat = this.ctrl.mySeat ?? -1, g = p.lead !== undefined ? gunNow(c, seat, p.lead, p.aim.angle) : surgeReady(this.own!, seat) ? this.coreAt(c, seat) : null, cam = this.pic.r.camera;
    // (Without the shaking of the picture: that must not move the aim.)
    const a = g && mouseAim((g.x - cam.x) * cam.k + this.W / 2, (g.y - cam.y) * cam.k + this.H / 2, m.x, m.y, this.W, this.H);
    if (a) p.aim = a;
  }

  private coreAt(c: Combat, seat: number): { x: number; y: number } { const j = c.world.rigCore[c.rigOf[seat]!]!; return { x: c.world.jx[j]!, y: c.world.jy[j]! }; }

  /** The keys that are down, and what each of them holds: what it was pressed for is what it lets go. */
  private readonly keysDown = new Map<string, Hold>();
  private keyUp(e: KeyboardEvent): void {
    if (e.key === 'Shift') this.shift = false;
    const held = this.keysDown.get(e.code);
    if (!held) return;
    this.keysDown.delete(e.code);
    this.pilot.hold(held, false, e.code);
    e.preventDefault(); // (some browsers press a button with the focus when Space is let go)
  }
  private letGo(): void { this.keysDown.clear(); this.pilot.release(); }
  /** Nothing on the page has the focus: the keys belong to the battle. */
  private unfocus(): void { const a = document.activeElement; if (a instanceof HTMLElement && a !== document.body) a.blur(); }

  private readonly limitWord = new LimitWord();
  /** The arrow of the aim with the first bit of the flight, the hop that is being charged, and what one has to know while flying. */
  private drawHands(g: CanvasRenderingContext2D, c: Combat): void {
    // (`own`: what is loaded and how much fuel there is, as its player has it now.)
    const p = this.pilot, seat = this.ctrl.mySeat ?? -1, cam = this.pic.r.camera, w = c.world, r = c.rigOf[seat] ?? -1, own = this.own!;
    if (p.mode !== 'rig' || r < 0 || !w.terrain) return;
    const dots = (path: readonly number[], color: string, every: number): void => {
      g.fillStyle = color;
      g.beginPath();
      for (let i = 0; i < path.length; i += every * 2) { const x = cam.toScreenX(path[i]!), y = cam.toScreenY(path[i + 1]!); g.moveTo(x + 1.7, y); g.arc(x, y, 1.7, 0, 7); }
      g.fill();
    };
    const first = p.lead;
    let paths = 0;
    // (The first bit of the flight for a few guns only; but every barrel turns, and shows how far it has loaded.)
    for (const k of first === undefined ? [] : [first, ...p.guns.filter(g => g !== first)]) {
      const q = gunNow(c, seat, k, p.aim.angle), shell = q && PARTS[partIndex(gunKind(c, seat, k)!)]!.shell;
      if (!q || !shell) continue;
      this.pic.r.aimGun(r, k, q.angle, 0.3);
      drawLoading(g, cam.toScreenX(q.x), cam.toScreenY(q.y), loaded(own, seat, k), this.small());
      if (paths++ >= 4) continue;
      const a = (q.angle * Math.PI) / 180, kind = shellIndex(shell), path = shellPath(w.terrain!, w.wind, w.gravity, kind, q.x + Math.cos(a) * (q.r + 3), q.y - Math.sin(a) * (q.r + 3), q.angle, Math.round(p.aim.power), SHELLS[kind]!.split > 0 ? 70 : 0).points;
      drawStretch(g, path, x => cam.toScreenX(x), y => cam.toScreenY(y), k === first);
    }
    const q = first === undefined ? null : gunNow(c, seat, first, p.aim.angle), words = this.limitWord.say(performance.now(), q !== null && beyond(p.aim.angle, q.angle));
    if (q) drawLiveAim(g, { x: cam.toScreenX(q.x), y: cam.toScreenY(q.y), angle: q.angle, wanted: p.aim.angle, mid: q.mid, half: q.half, power: p.aim.power, ready: loaded(own, seat, first!), small: this.small(), words, W: this.W, H: this.H });
    if (first === undefined && surgeReady(own, seat) && (p.armed('surge') || targets(c))) {
      // No gun: the arrow is that of the Core's beam, which goes straight and far.
      const at = this.coreAt(c, seat), x = cam.toScreenX(at.x), y = cam.toScreenY(at.y), a = (p.aim.angle * Math.PI) / 180, far = 900 * cam.k;
      g.setLineDash([3, 11]); g.lineCap = 'round'; g.strokeStyle = 'rgba(255,232,196,.6)'; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(x + Math.cos(a) * 130, y - Math.sin(a) * 130); g.lineTo(x + Math.cos(a) * far, y - Math.sin(a) * far); g.stroke(); g.setLineDash([]);
      drawLiveAim(g, { x, y, angle: p.aim.angle, wanted: p.aim.angle, mid: p.aim.angle, half: 360, power: 100, ready: 1, small: this.small(), words: false, beam: p.armed('surge') ? 'Press again' : 'Overcharge', W: this.W, H: this.H });
    }
    if (p.flies && (p.air || p.burning)) {
      const to = p.air ? comesDown(own, seat) : null;
      // (Right above the ground one sees it anyway.)
      if (to && to.y - w.rigY1[r]! > 45) drawLanding(g, cam.toScreenX(to.x), cam.toScreenY(to.y), ((w.rigX1[r]! - w.rigX0[r]!) * cam.k) / 2, to.speed >= HARD);
      const s = gauges(own, seat), part = s.fuel / Math.max(1, s.most);
      drawFlight(g, { x: cam.toScreenX(w.jx[w.rigCore[r]!]!), right: cam.toScreenX(w.rigX1[r]!), low: cam.toScreenY(w.rigY1[r]!), part, seconds: s.seconds ?? 0, short: shortOf(s.seconds, part), hard: fallsHard(own, seat), dry: s.dry, small: this.small(), now: performance.now(), W: this.W, floor: this.H - this.pads.b });
    }
    const h = p.charge;
    if (h) {
      const j = w.rigCore[r]!, path: number[] = [w.jx[j]!, w.jy[j]!];
      fly(w.terrain, bodyOf(c.rigs[seat]!, rigMass(w, r)), { x: w.jx[j]!, y: w.jy[j]!, vx: w.jvx[j]!, vy: 0, tilt: rigTilt(w, r), g: w.gravity }, h.angle, h.power, path);
      dots(path, 'rgba(190,240,150,.95)', 1);
    }
  }

  /** Whether this key is set for that (src/settings). */
  private does(a: KeyAction, e: KeyboardEvent): boolean { return this.ctrl.settings.now.keys[a].includes(e.code); }
  /** What stands on the key for it, or on the button of the controller while that is used. */
  private label(a: KeyAction): string { return labelOf(this.ctrl.settings.now, a, padUse.on, this.mission !== null); }

  // --- a controller (src/ui/pad) ---

  /** Every frame in which one is used. False: nothing is steered now, so it is a pointer. Null: something else has it. */
  padFrame(p: PadState | null, ms: number): boolean {
    if (!p || !this.flying || this.panel !== 'none') { this.padHands.drop(); return false; }
    if (this.cam.follow !== 'me' && (p.left.x !== 0 || p.right.x !== 0)) this.cam.follow = 'me';
    this.padHands.frame(p, this.ctrl.settings.now.pad, ms);
    this.lastTouch = performance.now();
    return true;
  }
  padMenu(): void { this.panel = this.panel === 'none' ? 'people' : 'none'; this.changed(); }
  /** The player has taken it up, or laid it down. */
  padChanged(): void { if (padUse.on) { this.mouse = null; this.letGo(); } this.sizeDirty = true; this.changed(); }
  /** The right stick moves the picture, the triggers zoom. */
  padView(dx: number, dy: number, zoom: number, on: Element | null): boolean {
    if (on !== this.pic.canvas || this.panel !== 'none') return false;
    if (zoom !== 1) { this.moved(); this.pic.r.camera.zoomAt(zoom, this.W / 2, this.H / 2); }
    if (dx !== 0 || dy !== 0) { this.pan(-dx * 0.7, -dy * 0.7); this.pic.r.camera.snap(); }
    return true;
  }
  /** From all guns to the first, the second, and so on, and back to all. */
  private nextGun(): void {
    const c = this.own, seat = this.ctrl.mySeat ?? -1, p = this.pilot;
    if (!c) return;
    const guns = c.rigs[seat]!.parts.filter(q => isWeapon(q.kind) && hasGun(c, seat, q.at));
    if (guns.length < 2) return;
    const now = p.allGuns ? -1 : guns.findIndex(g => g.at === p.guns[0]);
    p.pick(c, seat, guns[now + 1]?.at ?? null);
  }

  /** Which button a key stands for right now, or null. */
  private holdOf(e: KeyboardEvent): Hold | null {
    if (e.ctrlKey || e.metaKey || e.altKey || !this.flying) return null;
    const does = HOLD_KEYS.find(a => this.does(a, e)) ?? null, k = does === 'fire' && this.pilot.mode === 'core' ? 'jump' : does; // (a loose Core has no guns)
    return this.pilot.mode === 'rig' || k === 'left' || k === 'right' || k === 'jump' ? k : null;
  }
  /** Keys of the battle. True if it was one. */
  private handKey(e: KeyboardEvent): boolean {
    const held = this.holdOf(e), p = this.pilot, c = this.own, seat = this.ctrl.mySeat ?? -1;
    if (held) {
      // (It may have been down since before the battle, or since the window lost the keyboard.)
      if (!e.repeat || (!this.keysDown.has(e.code) && takesRepeat(held, p.jumpGoesOn))) { this.cam.follow = 'me'; this.keysDown.set(e.code, held); p.hold(held, true, e.code); }
      return true;
    }
    if (!c || !this.battleRuns() || e.repeat || e.ctrlKey || e.metaKey) return false;
    if ((p.mode === 'eject' || p.mode === 'rig') && this.does('eject', e)) { this.eject(); return true; }
    if (p.mode !== 'rig') return false;
    if (this.does('guards', e)) { p.setGuards(c, seat, !p.guards); return true; }
    if (this.does('surge', e)) { p.twice('surge', Math.round(p.aim.angle)); return true; }
    if (this.does('level', e)) { p.level(); return true; }
    if (this.does('auto', e)) { this.setAuto(!p.auto); return true; }
    const n = /^Digit(\d)$/.exec(e.code)?.[1];
    if (n === undefined) return false;
    const guns = c.rigs[seat]!.parts.filter(q => isWeapon(q.kind)), g = guns[Number(n) - 1];
    // The same number again: all guns of that kind.
    if (n === '0') p.pick(c, seat, null); else if (g) p.press(c, seat, g.at);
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
    // (Offered only once it has been quiet for a moment, so that the button does not come and go.)
    const calm = live && !run.hurrying && this.nothingToCome(c);
    if (!calm || c.tick < this.calmFrom) this.calmFrom = c.tick;
    const idle = calm && c.tick - this.calmFrom >= 40;
    if (idle !== this.idle) { this.idle = idle; this.dirty = true; }
    // (Somebody comes into sight, or a shell: that is worth seeing as it happens.)
    if (this.fast && !calm) { this.fast = false; run.hasten(1); this.dirty = true; }
    if (late) return; // catching up: the picture waits
    // (The battle is over here, and the own rig has still to glide to where it ended.)
    if (this.shown && !live && this.shown.gliding) this.showTick();
    const see = this.seen!;
    if (this.waited && !this.ctrl.waits) { this.waited = false; this.showBrief(); }
    if (this.missed) { this.missed = false; if (this.shown) { this.shown.tick(); this.shown.tick(); } this.pic.r.catchUp(see.world); }
    const seat = this.ctrl.mySeat ?? -1;
    this.pic.r.look(see, seat);
    const w = see.world, hidden = this.pic.r.eyes.hidden;
    if (!this.ptr.drag?.pans) this.cam.update(w, c.rigOf[seat] ?? -1, typeof this.cam.follow === 'number' ? c.rigOf[this.cam.follow] ?? -1 : -1, i => hidden[i] === 0);
    if (c.mission) {
      const { def } = c.mission, p = this.pilot;
      this.side.watch(c, p.side !== 0 || p.held.has('jump'));
      if (this.side.news(def, c)) this.dirty = true;
      this.pic.r.things.dim = def.goal.t === 'reach' && this.side.hopeless(def, c);
    }
    this.pic.drawFight(see, !live ? 1 : this.shown && run.ahead?.mine ? run.ahead.part : Math.min(1, run.behind), this.ctrl.paused ? 0 : dt, nextText(c.before.ruin, c.mission !== null));
    drawCrates(this.pic.overlay(), this.pic.r.camera, c.crates, this.lastFrame / 1000);
    this.steer(see);
    this.drawHands(this.pic.overlay(), see);
    this.drawMini(see);
    this.moveStrip(c, live ? Math.min(1, run.behind) : 0);
  }

  private playPlan(now: number, dt: number): void {
    const state = this.room.match!;
    const ed = this.ed, def = this.mission;
    if (def && ed) this.side.look(def, ed, now);
    if (this.againBy > 0 && ed && this.mayEdit()) { const on = now < this.againBy; this.againBy = 0; if (on) this.sayReady(false); }
    const without = ed ? ed.seat : -1;
    if (ed && this.readyBy > 0) this.finishWay(ed);
    if (ed) ed.handedIn = this.room.seats[ed.seat]?.ready === true;
    if (ed) this.pic.r.expect(ed.rig.x, ed.rig.y - 40, this.openK());
    const news = ed?.think(now) ?? false;
    if (news) this.dirty = true; // what the run says stands in the order's bar and in the warning too
    if (ed?.head.shown && ed.film) { this.playFilm(ed, now, dt, news); return; }
    if (this.stage) { this.stage = null; this.sceneKey = ''; this.el.classList.remove('stale'); this.dirty = true; if (ed && !ed.owned && !ed.item && ed.view !== 'route') ed.showRig(); }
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
        setTimeout(() => { if (this.el.isConnected && this.ed && !this.battleShown() && this.room.match?.round === 1 && this.panel === 'none' && !this.ed.card && !this.ptr.drag && !this.ed.head.shown && !this.hints.current) this.say(`A poor start: ${extra} extra to spend`); }, 5000);
      }
      if (!back) { if (def) this.side.greet(def, now); if (ed) ed.greet(this.zoom); else this.overview(state); this.pic.r.camera.snap(); }
    }
    const c = this.pic.r.camera;
    const moving = Math.abs(c.tk / c.k - 1) > 0.001 || Math.hypot(c.tx - c.x, c.ty - c.y) * c.k > 0.3;
    // Nothing moves: ten pictures a second are enough for the lamps, and spare the battery.
    // (While a way is worked out, the sign of life at the flags turns.)
    // (In a mission cogs turn and lamps swing: a little oftener.)
    if (!moving && !news && !ed?.finding && !this.ptr.drag && now - this.lastTouch > 500 && now - this.lastDraw < (def ? 48 : 98)) return;
    const step = Math.min(0.1, (now - this.lastDraw) / 1000);
    this.lastDraw = now;
    this.pic.drawPlan(Math.max(dt, step), ed?.buildView() ?? null, state.ruin, nextText(state.ruin, def !== null));
    this.drawOverPlan(ed, now);
  }
  private planSeen = '';

  private overview(state: MatchState): void {
    const up = whereabouts(state, this.ctrl.mySeat ?? -1);
    if (up.length) this.pic.r.camera.fit(up.map(r => r.x), up.map(r => r.y), up.length, 220);
  }

  /** What is known of the other rigs while planning. */
  private found: ReturnType<typeof whereabouts> = [];
  private colorOf(seat: number): number {
    // (In a mission by sides: the player blue, friends green, foes red.)
    const m = this.ctrl.room?.match;
    if (m?.mission !== undefined) return PLAYER_COLOR_IDS.indexOf(seat === 0 ? 'blue' : allied(m, 0, seat) ? 'green' : 'red');
    return Math.max(0, PLAYER_COLOR_IDS.indexOf(this.room.seats[seat]?.color ?? 'blue'));
  }
  private who(): Who { return { names: this.room.seats.map(s => s.name), colors: this.room.seats.map((_, i) => this.colorOf(i)), you: this.ctrl.mySeat ?? -1, mates: this.room.seats.map((_, i) => this.mate(i)), wards: this.room.seats.map((_, i) => this.mission?.foes[i - 1]?.ward === true), bystanders: this.room.seats.map((_, i) => this.bystander(i)) }; }
  /** A friend in a mission that is not to be looked after: signs of a team-mate would ask for just that. */
  private bystander(seat: number): boolean { const f = this.mission?.foes[seat - 1]; return f?.friend === true && f.ward !== true; }
  /** Of the own team, and not oneself. */
  private mate(seat: number): boolean { const m = this.room.match, me = this.ctrl.mySeat; return !!m?.teams && me !== null && seat !== me && allied(m, me, seat) && !this.bystander(seat); }

  /** A battle opens on the own rig, or on the middle of the map for somebody who watches. */
  private look0(): void {
    const c = this.battle!, w = c.world, seat = this.ctrl.mySeat ?? -1, i = c.rigOf[seat] ?? -1, cam = this.pic.r.camera;
    if (i >= 0) cam.lookAt(w.jx[w.rigCore[i]!]!, w.jy[w.rigCore[i]!]! - 40, this.openK());
    else if (this.sceneFresh) this.overview(c.before);
    this.sceneFresh = false;
    cam.snap();
  }
  private sceneFresh = true;
  /** How near a battle opens. */
  private openK(): number { return this.small() ? 0.8 : 1.3; }

  /** The overview, for a battle or (null) while planning. */
  private drawMini(c: Combat | null): void {
    if (!this.mini.open || this.mini.el.hidden || !this.pic.world) return;
    const me = this.ctrl.mySeat ?? -1;
    const spots: Spot[] = c ? spotsOf(c, me, s => this.colorOf(s), s => this.mate(s)) : [];
    if (!c) {
      for (const k of this.found) spots.push({ x: k.x, y: k.y, color: this.colorOf(k.seat), me: false, now: k.now, mate: this.mate(k.seat) });
      if (this.ed) spots.push({ ...this.ed.placeOf(null), color: this.colorOf(me), me: true, now: true });
    }
    const state = this.room.match!;
    const def = this.mission;
    this.mini.draw({ ...(def ? { marks: this.side.marks(def, c?.mission ?? null) } : {}), world: this.pic.world, cam: this.pic.r.camera, ruin: c?.ruin ?? state.ruin, spots, crates: c?.crates ?? state.crates ?? [], pad: this.pads, middle: !def && !c && this.ed !== null && spots.length < 2 && !state.heard?.[me]?.length ? middleX(mapById(state.map), state.ruin.next) : null, heard: c ? (c.heard[me] ?? []).filter(k => k !== null) : state.heard?.[me] ?? [] }, this.small() ? 230 : 340, this.small() ? 74 : 120, c?.tick ?? 0);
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
    // (Somebody who has given no name is "You" on the sign over the rig; in a sentence it is their rig.)
    const nameless = c.mission !== null && this.room.seats[me]?.name === 'You', name = (s: number): string => (nameless && s === me ? 'your rig' : this.room.seats[s]?.name ?? ''), say = (text: string): void => this.remark(text.charAt(0).toUpperCase() + text.slice(1));
    for (let n = 0; n < w.nev; n++) {
      const o = n * EV_STRIDE;
      if (stops(w, n, c.rigOf[me] ?? -1)) this.pilot.stopped++;
      // (Won is heard at once, and once more with the card; the loss of the own Core has its own sound.)
      if (w.events[o] === EV.WON) sound.ui('ready');
      if (w.events[o] === EV.FAILED && w.events[o + 4] !== 0) sound.ui('out');
      if (w.events[o] === EV.CRATE && w.rigSeat[w.events[o + 3]!] === me) this.remark(line('crate', c.before.round + c.tick, { n: w.events[o + 4]! }));
    }
    for (let i = 0; i < w.nr; i++) {
      const seat = w.rigSeat[i]!;
      if (w.rigAlive[i] === 0 && this.told[seat] !== 2) {
        this.told[seat] = 2;
        if (seat === me) sound.ui('out');
        const by = w.rigLostBy[i]!;
        const kind: LineKind = w.rigLost[i] === LOST.RUIN ? 'ruin' : w.rigLost[i] === LOST.FALL ? 'fall' : w.rigLost[i] === LOST.CRASH ? 'crash' : by >= 0 && by !== i ? 'shot' : 'shotAlone';
        // (Of the own one the card says it in a moment.)
        if (!c.mission || seat !== me) say(line(kind, c.before.seed + c.before.round * 7 + seat, { a: name(seat), b: by >= 0 ? name(w.rigSeat[by]!) : '' }));
      } else if (w.rigOut[i] !== 0 && w.rigAlive[i] !== 0 && !this.told[seat] && seesNow(c, me, seat)) {
        this.told[seat] = 1;
        if (!c.mission || seat !== me) say(line('bare', c.before.seed + c.before.round * 5 + seat, { a: name(seat) }));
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
    if (this.fitOpen) { this.fitOpen = null; this.dirty = true; }
    if (this.ed && !this.battleShown()) return this.ed.press(p, button, pan);
    if (this.flying && this.pilot.mode === 'rig') {
      // In a live battle the left button fires for as long as it is down; a finger on the picture does nothing (two zoom).
      if (p.touch || button === 2) return null;
      const up = (): void => this.pilot.hold('fire', false, 'mouse');
      this.mouse = { x: p.x0, y: p.y0 };
      this.aimNow(this.seen!);
      this.pilot.hold('fire', true, 'mouse');
      return { move: () => undefined, up, cancel: up };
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
    if (this.missionKeys(e)) { e.preventDefault(); this.changed(); return; }
    this.side.endLook(this.ed);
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
    if (this.does('view', e)) { this.toggleView(); done(); return; }
    if (ed && !this.battleShown() && this.does('lift', e)) { ed.toggleLift(); done(); return; }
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
        else if (this.fitOpen) this.fitOpen = null;
        else if (this.summary) this.closeSummary();
        else if (this.ptr.drag) this.ptr.cancel();
        else if (ed?.head.shown && !ed.item) ed.head.toStart();
        else if (ed) { ed.armed = null; ed.clear(); }
        done();
        return;
      default:
    }
    if (ed && !this.battleShown() && (k === 'pageup' || k === 'pagedown')) { ed.lift(k === 'pageup' ? HIGH_STEP / 2 : -HIGH_STEP / 2); done(); return; }
    if (k >= '1' && k <= '6' && ed && this.mayEdit()) { const mat = this.matsOf(ed)[Number(k) - 1]; if (mat) { this.lastTool = mat; ed.pickTool(mat); done(); } }
  }

  /** Until when, by the page's clock, the rig is sent off as soon as it stands there again: building is passed over. */
  private againBy = 0;
  /** The next try at a mission at once, with the rig as it is. (One that is won already goes to its card instead.) */
  private driveAgain(): void {
    if (this.summary) this.closeSummary(); else if (!this.ctrl.retryMission()) return;
    this.againBy = performance.now() + 2000;
  }

  /** Again or back to building, at any time, with one key; and what the card offers. True if it was one of these. */
  private missionKeys(e: KeyboardEvent): boolean {
    if (!this.mission || e.ctrlKey || e.metaKey || e.altKey || e.repeat || this.ctrl.paused) return false;
    const { summary } = this;
    if (summary?.tried) {
      if (performance.now() - this.cardAt < CARD_FRESH_MS) return this.does('again', e) || this.does('back', e) || e.key === 'Enter';
      if (e.key === 'Enter' && !(e.target as Element | null)?.closest?.('button')) { this.side.goOn(summary.tried); return true; }
      if (this.does('again', e)) this.driveAgain(); else if (this.does('back', e)) this.closeSummary(); else return false;
      return true;
    }
    if (this.room.phase !== 'battle') return false;
    if (this.does('again', e)) this.driveAgain(); else if (this.does('back', e)) this.ctrl.retryMission(); else return false;
    return true;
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
    const changed = w !== this.W || hh !== this.H || this.refit;
    this.refit = false;
    this.W = w;
    this.H = hh;
    this.pic.resize(w, hh, window.devicePixelRatio || 1);
    const css = getComputedStyle(this.el), safe = (side: string): number => parseFloat(css.getPropertyValue(side)) || 0;
    this.safeL = safe('--sl');
    this.safeB = safe('--sb');
    // With little height beside the timeline the parts stand closer together, so that all of them stay in view.
    this.dockTop = this.dock.el.hidden ? hh : this.dock.el.getBoundingClientRect().top;
    this.dense = !this.small() && this.dockTop - 96 < 790;
    this.el.classList.toggle('dense', this.dense);
    const wasB = this.pads.b, wasL = this.pads.l;
    this.hud();
    const box = (el: HTMLElement): DOMRect | null => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
    const small = this.small();
    const l = box(this.left), r = box(this.right), d = box(this.dock.el), s = box(this.strip), t = box(this.top);
    const low = this.flying ? (small ? 84 : 100) + (this.lesson && !small ? 50 : 0) : 0;
    this.pads = {
      l: l ? l.right + 6 : 8,
      r: r && small ? w - r.left + 6 : 8,
      t: small ? 6 : (t?.bottom ?? 0) + 6,
      // (The row of buttons counts, too, but on a phone with a timeline there is no room to spare.)
      b: (d ? hh - d.top + 6 : s ? hh - s.top + 6 : low || 8) + (this.ed && !this.battleShown() && !this.summary && !(small && d) ? this.row.offsetHeight + 6 : 0),
    };
    const c = this.pic.r.camera;
    this.el.style.setProperty('--dockh', `${hh - (d ?? s ?? { top: hh }).top + 20}px`);
    c.padL = this.pads.l; c.padR = this.pads.r; c.padT = small ? (this.flying && this.lesson && hh >= LOW ? 84 : this.mission && this.ed && !this.battleShown() ? (this.mission.brief ? 88 : 72) : 50) : this.pads.t; c.padB = this.pads.b + this.cardPad;
    if ((changed || (!small && !this.ptr.drag && Math.abs(this.pads.b - wasB) + Math.abs(this.pads.l - wasL) > 2)) && this.ed && !this.ed.owned && !this.battleShown()) { if (this.ed.view === 'aim') this.ed.showAim(); else if (this.ed.view === 'rig') this.ed.showRig(); }
  }

  /** What the camera's hole or the rounded corners of a phone take from the left and lower edge. */
  private safeL = 0;
  private safeB = 0;
  /** The timeline has been folded or opened: the rig gets the room, or makes some. */
  private refit = false;
  private dockFolded = false;

  /** A very low screen with the timeline open. */
  private timesOnly(ed: Editor): boolean { return window.innerHeight < LOW && !ed.live && !this.dock.folded; }

  private hud(): void {
    const room = this.room;
    // (A menu over the battle: whoever reads it does not steer.)
    if (this.panel !== 'none' && this.flying) this.letGo();
    const planning = room.phase === 'planning' && !this.summary;
    const ed = planning ? this.ed : null;
    const me = this.ctrl.mySeat === null ? undefined : room.seats[this.ctrl.mySeat];
    const editing = this.mayEdit();
    const aim = (!!ed?.aiming || !!ed?.placing) && this.small();
    this.el.classList.toggle('aiming', aim);
    this.el.classList.toggle('planning', ed !== null);
    this.el.classList.toggle('summing', this.summary !== null);
    this.el.classList.toggle('few', room.seats.length <= 4);
    this.el.classList.toggle('editing', editing);
    this.el.classList.toggle('dragging', this.ptr.drag !== null);
    const def = this.mission;
    this.el.classList.toggle('in-mission', def !== null);
    const put = (el: HTMLElement, ...c: Child[]): void => { const n = el.cloneNode(false) as HTMLElement; append(n, c); morph(el, n); };

    this.renderTop(room, ed, editing, me?.ready === true, put);
    // (A mission without a shop has no empty panels. Beams can be taken off there all the same: tapped, their card has the button.)
    const shop = ed !== null && !(def && noShop(def));
    this.left.hidden = this.right.hidden = !shop;
    if (!shop) this.more.hidden = true;
    if (ed && shop) this.renderShop(ed, editing); else this.fitOpen = null;
    put(this.fitHost, ed && this.fitOpen ? fitPanel(this.fitting(ed, editing)) : null);
    this.el.classList.toggle('live-build', ed?.live === true);
    const wasDock = this.dock.el.hidden, wasStrip = this.strip.hidden;
    // (Live rounds have no orders: the picture has that room.)
    this.dock.el.hidden = !ed || ed.live;
    if (ed && !ed.live) this.dock.render(ed, !editing);
    this.el.classList.toggle('dock-folded', this.dock.folded);
    if (this.dock.folded !== this.dockFolded) { this.dockFolded = this.dock.folded; this.refit = this.sizeDirty = true; }
    if (ed?.live) this.readyPictures(ed);
    this.hints.skip = ed?.live ? ['go', 'aim', 'line'] : [];
    this.hints.live = ed?.live === true;
    this.el.classList.toggle('flying', this.flying);
    // (Once the Core is out, the rest of the rig is scrap and does nothing of what was planned.)
    this.strip.hidden = !(room.phase === 'battle' && this.battle && this.pilot.mode !== 'core' && this.battle.runs.some(r => r.seat === this.ctrl.mySeat && r.orders.length > 0));
    if (!this.strip.hidden) this.renderStrip();
    if (wasDock !== this.dock.el.hidden || wasStrip !== this.strip.hidden) this.sizeDirty = true;
    // (Another weapon is another line: the timeline has grown.)
    else if (ed && Math.abs(this.dock.el.getBoundingClientRect().top - this.dockTop) > 1 && !this.el.classList.contains('aiming') && !this.small()) this.sizeDirty = true;

    this.renderRow(room, ed, editing, put);
    // (Beside the open timeline of a very low screen the bar of a shot would leave no room for the picture it is aimed in: it comes when the timeline is folded.)
    this.renderCard(ed && this.timesOnly(ed) && ed.sel?.t !== 'stop' ? null : ed, editing, put);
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
    this.hints.offer = ed && editing ? this.tipsFor(ed) : [];
    this.hints.mission = def !== null;
    this.hints.render(editing && !this.side.looking && this.toast.hidden && !this.fitOpen && this.panel === 'none' && !this.ptr.drag && !ed?.card && this.ed?.armed === null);
    if (editing) this.teach();
  }

  private button(a: Art | HTMLElement, label: string, run: () => void, o: { cls?: string; text?: string | null; id?: string; off?: boolean; pressed?: boolean } = {}): HTMLElement {
    const text = o.text === undefined ? label : o.text;
    return h('button', { class: `btn ${o.cls ?? 'btn-quiet'}${text === null ? ' only' : ''}`, disabled: !!o.off, attrs: { 'aria-label': label, ...(o.id ? { 'data-do': o.id } : {}), ...(o.pressed !== undefined ? { 'aria-pressed': String(o.pressed) } : {}) }, onclick: run }, typeof a === 'string' ? art(a) : a, text === null ? null : h('span', { text }));
  }

  private menuButton(): HTMLElement { const stops = this.ctrl.canPause; return this.button(stops ? 'pause' : 'menu', stops ? 'Pause, and the menu' : 'Menu', () => { this.panel = this.panel === 'none' ? 'people' : 'none'; this.changed(); }, { text: null, id: 'menu' }); }

  /** The materials that the shop has. */
  private matsOf(ed: Editor): readonly MaterialId[] { return ed.state.mission === undefined ? MATS : MATS.filter(k => forSale(buildRules(ed.state), k) === null); }

  private renderTop(room: Room, ed: Editor | null, editing: boolean, ready: boolean, put: (el: HTMLElement, ...c: Child[]) => void): void {
    const m = room.match!;
    const small = this.small();
    const planning = room.phase === 'planning';
    const wind = h('span', { class: 'pill panel wind', attrs: { 'data-panel': 'wind', 'aria-label': m.wind === 0 ? 'No wind' : `Wind ${Math.abs(m.wind)} to the ${m.wind > 0 ? 'right' : 'left'}` } },
      h('small', { text: 'Wind' }), h('b', null, m.wind === 0 ? '0' : [art(m.wind > 0 ? 'right' : 'left'), String(Math.abs(m.wind))]));
    const g = gravityWords(m);
    const pull = g && h('span', { class: 'pill panel wind pull', attrs: { 'data-panel': 'gravity', 'data-pull': g.pulls, 'aria-label': g.label } },
      h('small', { text: !g.next ? 'Gravity' : this.W < 760 ? `Then ${g.next}` : `Gravity, then ${g.next}` }), h('b', null, art(`pull-${g.pulls}`), g.now));
    const clock = h('span', { class: 'pill panel clock-pill', attrs: { 'data-panel': 'clock', role: 'timer' } },
      h('small', { attrs: { 'data-kind': m.live ? 'live' : 'planned' }, text: planning ? `Round ${m.round}${m.live ? ', live' : small ? '' : ', planned'}` : `Battle ${room.phase === 'finished' ? this.battleBefore?.round ?? m.round : m.round}` }), h('b', { attrs: { 'data-clock': '' }, text: this.clockShown }));
    const chat = this.ctrl.chatAvailable ? chatSlot('game') : null;
    const menu = this.menuButton(), def = this.mission;
    if (def) {
      put(this.top, ...(ed ? this.side.topWhileBuilding(def, ed) : this.battle && room.phase === 'battle' ? this.side.topInBattle(def, this.battle) : [h('span', { class: 'gap' })]),
        ed ? h('button', { class: 'btn btn-warm ready', disabled: !editing, attrs: { 'data-do': 'ready' }, onclick: () => this.ready() }, 'Go') : null, menu);
      return;
    }
    if (ed) {
      const f = incomeForecast(ed.state, ed.seat);
      const over = ed.model.rig.credits > f.carry; // what is above that is lost after the round
      const waits = planningWaitsFor(room).filter(s => s !== ed.seat);
      const extra = m.round === 1 ? m.rigs[ed.seat]!.extra ?? 0 : 0;
      put(this.top,
        h('button', { class: 'pill panel money', attrs: { 'data-panel': 'money', 'data-do': 'money', 'aria-label': `Money: ${ed.model.rig.credits}` }, onclick: () => this.say(extra ? `${extra} of this is extra for a poor start. The players' list shows who else got some. At most ${f.carry} can be saved; whatever is above that is lost after this round.` : `You can save at most two rounds' pay: ${f.carry} now. Money above that is lost after this round, so better spend it.`) }, extra ? h('small', { text: small ? `${extra} extra` : `Money, ${extra} extra for a poor start` }) : over ? h('small', { class: 'over-carry', text: small ? (this.W < 760 ? `Money, keeps ${f.carry}` : `Money: over ${f.carry} is lost`) : `Money. Above ${f.carry} is lost after this round` }) : h('small', { text: small ? 'Money' : `Money, +${f.base + f.balance} after this round` }), h('b', { attrs: { 'data-money': '' }, text: String(ed.model.rig.credits) })),
        clock, wind, pull,
        small ? null : h('span', { class: 'pill panel legend', attrs: { 'data-panel': 'legend' } }, h('small', { text: 'Load on the beams' }), h('i', { class: 'scale' }), h('span', { class: 'ends' }, h('small', { text: 'calm' }), h('small', { text: 'snaps' }))),
        h('span', { class: 'gap' }),
        small ? null : playerStrip(room, this.ctrl.mySeat, m.rigs.map(r => (r.alive ? r.core : -1)), [], [], null, this.W - 1070, s => this.look(s)),
        [
          this.button('undo', 'Undo', () => ed.undo(), { text: null, id: 'undo', off: !editing || !ed.model.canUndo }),
          this.button('redo', 'Redo', () => ed.redo(), { text: null, id: 'redo', off: !editing || !ed.model.canRedo })],
        h('button', { class: `btn ${ready ? 'btn-quiet' : 'btn-warm'} ready`, disabled: !editing && !ready, attrs: { 'data-do': 'ready' }, onclick: () => this.ready() }, ready ? 'Not ready' : this.readyBy > 0 ? 'Working it out' : 'Ready', small ? null : ready && waits.length ? h('small', { text: `waiting for ${waits.length}` }) : ready ? null : h('small', { text: m.live ? 'then you drive' : 'then you watch' })),
        chat, menu);
      return;
    }
    const c = this.battle;
    const fight = room.phase === 'battle' && c;
    const w = fight ? c.world : null;
    const core = m.rigs.map((r, s) => { const i = w ? c!.rigOf[s] ?? -1 : -1; return w ? (i >= 0 && w.rigAlive[i] !== 0 ? w.rigHp[i]! : -1) : r.alive ? r.core : -1; });
    const bare = m.rigs.map((_, s) => { const i = w ? c!.rigOf[s] ?? -1 : -1; return i >= 0 && w!.rigOut[i] !== 0 && w!.rigAlive[i] !== 0; });
    put(this.top, clock, wind, pull, h('span', { class: 'gap' }),
      this.summary ? null : playerStrip(room, this.ctrl.mySeat, core, bare, this.coreHits.map(q => q.flash), typeof this.cam.follow === 'number' ? this.cam.follow : null, small ? 9999 : this.W - 430, s => this.look(s)),
      h('span', { class: 'gap' }),
      this.outTools(room),
      this.idle || this.fast ? this.button('play', this.fast ? 'Back to normal speed' : 'Nothing more is planned and nobody is in sight: watch the rest faster', () => this.faster(), { id: 'faster', text: small ? '4x' : this.fast ? 'Normal speed' : 'Watch faster', pressed: this.fast, cls: this.fast ? 'btn-on' : 'btn-warm' }) : null,
      room.phase === 'battle' && this.runner?.running && !this.rush ? this.button('skip', 'Skip to the end', () => this.skip(), { text: small ? null : 'Skip', id: 'skip' }) : null,
      chat, menu);
  }

  /** A planned battle in which nothing is left to come for the own rig, and whether the player watches the rest of it faster. */
  private idle = false;
  private calmFrom = 0;
  private fast = false;
  private faster(): void {
    this.fast = !this.fast;
    this.runner?.hasten(this.fast ? 4 : 1);
    if (this.fast) this.say('Until somebody comes into sight. (No Eject any more in this battle.)');
    this.changed();
  }
  /** Every frame. Only where nobody else has to be waited for: one's own rig stands or rolls, all orders are done, nobody is seen, no shell is in the air. */
  private nothingToCome(c: Combat): boolean {
    const seat = this.ctrl.mySeat, w = c.world, run = c.runs.find(r => r.seat === seat), r = seat === null ? -1 : c.rigOf[seat] ?? -1;
    if (c.before.live || seat === null || !run || r < 0 || w.rigAlive[r] === 0 || w.rigOut[r] !== 0 || (!this.fast && combatTicks(c.before) - c.tick < 150)) return false;
    if (this.room.seats.some(s => s.index !== seat && s.kind === 'human' && s.connected && stillIn(this.room, s.index))) return false;
    if (run.orders.some(o => o.at + ('len' in o ? o.len : 0) > c.tick)) return false;
    for (let i = 0; i < w.ns; i++) if (w.shLive[i] !== 0 && this.pic.r.eyes.shell(i)) return false;
    return !c.rigOf.some((q, s) => q >= 0 && s !== seat && w.rigAlive[q] !== 0 && !allied(c.before, seat, s) && seesNow(c, seat, s));
  }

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

  /** What the tiles and panels of Drive and Level need, and what they do. */
  private fitting(ed: Editor, editing: boolean): FitHost {
    return {
      model: ed.model, editing, open: this.fitOpen,
      toggle: (id): void => { this.fitOpen = this.fitOpen === id ? null : id; if (this.fitOpen) { this.unsay(); ed.armed = null; ed.clear(); } this.changed(); },
      tune: (what): void => { ed.build({ t: 'tune', what }); this.changed(); },
      gear: (to): void => { ed.build({ t: 'gear', to }); this.changed(); },
      auto: (on): void => { if (this.mayEdit()) this.setAuto(on); },
      sells: (id): boolean => forSale(buildRules(ed.state), id) === null,
    };
  }

  private renderShop(ed: Editor, editing: boolean): void {
    const small = this.small(), tight = small || this.dense;
    const round = ed.state.round;
    const money = ed.model.rig.credits;
    if (this.shopMade.same(ed, ed.model.built, ed.tool, money, round, editing, small, this.dense, this.fitOpen)) { this.moreParts(); return; }
    const tile = (kind: Tool, price: string, dear: boolean, from: number): HTMLElement => {
      const name = kind === 'cut' ? 'Remove' : isMaterial(kind) ? MAT_NAME[kind] : PART_NAME[kind];
      const locked = from > round;
      const w = small ? 42 : this.dense ? 56 : 76, hh = small ? 24 : this.dense ? 20 : isMaterial(kind) ? 20 : 24;
      const b = h('button', {
        class: `tile${ed.tool === kind ? ' on' : ''}${dear ? ' dear' : ''}${locked ? ' locked' : ''}`, disabled: !editing,
        attrs: { 'data-tool': kind, 'aria-label': `${name}, ${locked ? `from round ${from}` : price}`, 'aria-pressed': String(ed.tool === kind) },
        onclick: () => {
          if (locked) { this.say(`${name}: for sale from round ${from}. ${TIP[kind as PartId]}`); return; }
          if (small && kind !== 'cut') this.say(`${name}. ${TIP[kind]}`);
          else if (small) this.say('Tap what should go');
          this.fitOpen = null;
          ed.pickTool(kind);
          if (isMaterial(kind)) this.lastTool = kind;
        },
      }, kind === 'cut' ? art('bin', 'ic binic') : h('i', { class: 'pic', style: `width:${w}px;height:${hh}px;background-image:url(${tilePicture(kind, w, hh)})` }),
      h('span', { class: 'nm', text: tight || kind === 'giantwheel' || kind === 'repair' ? SHORT[kind] ?? name : name }), h('span', { class: 'pr' }, locked ? [art('lock'), `R${from}`] : price));
      if (kind !== 'cut' && !isMaterial(kind) && !locked) on(b, 'pointerdown', e => this.tileDown(e as PointerEvent, kind));
      return b;
    };
    const mats = this.left.cloneNode(false) as HTMLElement;
    const devices = fitTiles(this.fitting(ed, editing)), fits = devices.length ? h('div', { class: 'tiles fits' }, devices) : null, sold = this.matsOf(ed);
    append(mats, [tight || !sold.length ? null : h('h2', null, 'Beams', h('small', { text: 'per metre' })),
      h('div', { class: 'tiles' }, sold.map(k => { const row = MATERIALS[materialIndex(k)]!; return tile(k, String(Math.round(row.price * 100) / 10), false, 1); })),
      small ? null : [this.dense || !fits ? null : h('h2', null, 'Whole rig'), fits, this.dense ? null : h('h2', null, 'Parts'), h('div', { class: 'tiles parts' }, this.partTiles(tile, money, ed)), h('p', { class: 'tip' }, ed.tool === 'cut' ? [h('b', { text: 'Remove' }), this.mission ? 'Tap a beam or a part. What is new gives all its money back. A part that was given can be put on again for free.' : 'Tap a beam or a part. What is new gives all its money back, the rest half.'] : [h('b', { text: isMaterial(ed.tool) ? MAT_NAME[ed.tool] : PART_NAME[ed.tool] }), TIP[ed.tool]])]]);
    morph(this.left, mats);
    const parts = this.right.cloneNode(false) as HTMLElement;
    if (small) append(parts, [fits, h('div', { class: 'tiles parts' }, this.partTiles(tile, money, ed))]);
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

  private partTiles(tile: (kind: Tool, price: string, dear: boolean, from: number) => HTMLElement, money: number, ed: Editor): HTMLElement[] {
    const mission = ed.state.mission !== undefined;
    // (In a match what comes later is shown with its round; a mission has it or not.)
    return [...SHOP.flatMap(k => { const tag = partTag(ed.state, ed.seat, ed.model.rig, k); return tag ? [tile(k, tag.text, tag.cost > money, mission ? 1 : PARTS[partIndex(k)]!.from)] : []; }), tile('cut', '', false, 1)];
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
      const { stops } = ed;
      if (!ed.live && editing) {
        items.push(this.button(flagSign(), 'Move: show where the rig can go, and send it there', () => { ed.toggleMove(); if (ed.view === 'route' && !ed.model.stops.length) this.say(`${this.touch ? 'Tap' : 'Click'} the ground where the rig should go, one place after the other`); this.changed(); }, { id: 'move', text: 'Move', pressed: ed.moving, cls: ed.moving ? 'btn-on' : 'btn-quiet' }));
        if (ed.model.stops.length || ed.model.moves.length) items.push(this.button('cross', 'Clear the route: the rig stays where it is', () => { ed.clear(); stops.clear(); ed.refresh(); this.changed(); }, { id: 'clear-route', text: small ? null : 'Clear route' }));
      }
      // (On a phone nothing of that helps while the picture shows the way.)
      // (Nor is there room for them beside the open timeline of a very low one.)
      if (editing && !(small && ed.view === 'route') && !this.timesOnly(ed)) {
        // On a crane, to build under it: only in this picture. It is set down by itself when it matters.
        if (!ed.highest) items.push(this.button('lift', ed.hangs ? 'Lift the rig higher' : 'Lift the rig off the ground, to build under it', () => { ed.lift(HIGH_STEP); this.changed(); }, { id: 'lift', text: ed.hangs ? (small ? null : 'Higher') : small && !ed.live ? null : 'Lift' }));
        if (ed.hangs) items.push(this.button('lower', 'Set the rig down', () => { ed.lift(-HIGH_MOST); this.changed(); }, { id: 'lower', text: small ? 'Down' : 'Set down', cls: 'btn-on' }));
        items.push(this.button('mirror', 'Build on both sides at once', () => { ed.mirror = this.mirrored = !ed.mirror; this.say(ed.mirror ? 'What you build on one side appears on the other, too' : 'Each side by itself again'); this.changed(); }, { id: 'mirror', text: small ? null : 'Mirror', pressed: ed.mirror, cls: ed.mirror ? 'btn-on' : 'btn-quiet' }));
      }
      if (ed.owned && (ed.item || ed.sel?.t === 'part')) items.push(this.button('fire', 'Bring what is chosen into the picture', () => { ed.showAim(); this.changed(); }, { id: 'aim-view', text: small ? null : 'Aim', cls: 'btn-cool' }));
      if (this.mission) items.push(...this.side.row(this.mission, ed));
      const fix = editing && !this.mission ? ed.repair() : null;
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
    // Whether it flies, from the first thruster or tank on.
    const fly = ed && !this.battleShown() ? flightWords(ed.rig, pullOf(ed.state)) : null;
    if (fly) items.push(h('span', { class: `btn fly-word ${fly.side ? 'warn' : fly.tone}`, attrs: { role: 'status', 'data-fly': fly.tone } }, flightArt(fly.tone === 'info' ? 'fuel' : 'thrust'), h('span', null, h('b', { text: fly.text }), fly.side ? h('small', { text: fly.side }) : null)));
    // What the plan does to the rig, to be read without playing it.
    const words = ed && !this.battleShown() && (ed.model.items.length || ed.model.moves.length) ? filmWords(ed.track.film(0)?.film.marks ?? []) : null;
    if (words && ed) items.push(h('button', { class: `btn plan-word${words.bad ? ' bad' : ''}`, attrs: { 'data-do': 'plan-word' }, onclick: () => { ed.head.put(words.at); this.changed(); } }, h('span', { text: words.text })));
    if (!this.summary) items.unshift(this.button('map', this.mini.open ? 'Hide the overview' : 'Show the overview', () => { this.mini.toggle(); this.changed(); }, { id: 'mini', text: null, pressed: this.mini.open, cls: this.mini.open ? 'btn-on' : 'btn-quiet' }));
    // (On a phone the window with the far end of a shot takes its place while that is being aimed.)
    const gun = small && ed !== null && (ed.item ? ed.item.o.t === 'fire' : ed.sel?.t === 'part' && isWeapon(ed.part(ed.sel.at)?.kind ?? 'wheel'));
    this.mini.el.hidden = !this.mini.open || this.summary !== null || gun;
    this.el.classList.toggle('mapped', !this.mini.el.hidden);
    put(this.row, ...items);
    this.row.style.bottom = `${this.dock.el.hidden ? (this.strip.hidden ? 10 + this.safeB : this.strip.offsetHeight + 12 + this.safeB) : this.dock.el.offsetHeight + (small ? 5 : 20) + this.safeB}px`;
    const rowLeft = this.left.hidden ? 10 + this.safeL : this.left.getBoundingClientRect().right + 8;
    this.row.style.left = `${rowLeft}px`;
    const rowEnd = small && !this.right.hidden ? this.right.getBoundingClientRect().left : this.W;
    // (On a phone with a timeline they stay left of the rig, one line above the other: a wheel under a button cannot be tapped.)
    this.row.style.maxWidth = `${small && ed && !ed.live ? Math.max(100, (rowLeft + rowEnd) / 2 - 84 - rowLeft) : rowEnd - rowLeft - 8}px`;
    void room;
  }

  /** What is being worked on lies outside the picture: a button at that edge brings it in. The picture itself stays. */
  private placeStray(ed: Editor | null): void {
    const a = ed && !this.ptr.drag && !this.summary ? ed.astray() : null, key = a ? a.text : '';
    if (key !== this.strayKey) {
      this.strayKey = key;
      this.stray.replaceChildren(...(a ? [this.button('right', a.text, () => { this.ed?.bringIn(); this.changed(); }, { id: 'show-it', cls: ed!.head.playing ? 'btn-warm calls' : 'btn-cool' })] : []));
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
    // While something is in the hand they make room, too.
    this.row.style.visibility = (card && ed && this.small() && ed.item) || ed?.busyHand ? 'hidden' : '';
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
    const g = this.touch ? 30 : 20, k = ed.handle, dot = (q: { x: number; y: number }, n: number): Box => ({ left: q.x - n, right: q.x + n, top: q.y - n, bottom: q.y + n }), r = ed.sel?.t === 'stop' ? dot(p, 34) : ed.onScreen();
    const c = this.pic.r.camera;
    const taken = [...this.walls(), ...this.found.map(q => dot({ x: c.toScreenX(q.x), y: c.toScreenY(q.y) }, Math.max(24, 45 * c.k))), dot(p, g - 4), ...(ed.sel?.t === 'stop' ? [ed.onScreen()] : []), ...(k ? [dot(k, this.touch ? 30 : 20)] : [])];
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
    const change = (patch: Parameters<Editor['changeOrder']>[0]): void => { ed.changeOrder(patch); };
    const v = ed.verdict();
    return h('div', { class: 'card panel order', attrs: { 'data-panel': 'card', 'data-card': 'order' } },
      h('p', { class: `card-note${v?.bad ? ' warn' : ''}`, attrs: { 'data-verdict': '' }, text: v?.text ?? (ed.thinking ? 'Working it out…' : ' ') }),
      'len' in o ? this.stepper('Length', `${seconds(o.len)} s`, n => change({ len: Math.max(6, o.len + n) }), 'len', 6) : this.stepper('Time', `${seconds(o.at)} s`, n => change({ at: Math.max(0, Math.min(ROUND_TICKS - 6, o.at + n)) }), 'at', 6),
      'angle' in o ? this.stepper('Angle', `${o.angle}°`, n => change({ angle: (o.angle + n + 360) % 360 }), 'angle') : null,
      'power' in o ? this.stepper('Power', `${o.power}%`, n => change({ power: Math.max(1, Math.min(100, o.power + n)) }), 'power') : null,
      o.t === 'fire' && ed.splits(o.part) ? this.stepper('Splits after', o.fuse ? `${seconds(o.fuse)} s` : 'never', n => change({ fuse: Math.max(6, (o.fuse ?? 60) + n) }), 'fuse', 6) : null,
      o.t === 'fire' ? this.shotTools(ed, o.part) : null,
      this.button('bin', 'Remove this order', () => ed.removeOrder(it.id), { text: null, id: 'remove', cls: 'btn-bad' }));
  }

  /** One aim for all guns of a kind, and the same shot again as often as there is time. */
  private shotTools(ed: Editor, gun: number): HTMLElement {
    const all = ed.kin(gun).length, every = ed.rig.parts.filter(p => isWeapon(p.kind)).length, on = ed.aimedTogether() > 1 ? ed.together : false, name = PART_NAME[ed.part(gun)!.kind].toLowerCase();
    // (In the tab of a phone there is no room for both: one button there, and by turns it means all guns, those of the kind, and only this one.)
    const one = every > all && all > 1 && this.W < 800, turn = (): void => { ed.setTogether(on === 'all' ? 'kind' : on === 'kind' ? false : 'all'); this.changed(); };
    return h('span', { class: 'kinds' },
      one ? this.button('salvo', on === 'all' ? `Aim only the ${all} of this kind at once` : on === 'kind' ? 'Aim only this one' : `Fire and aim all ${every} guns at once`, turn, { id: 'together-all', text: on === 'kind' ? `${all}x ${name}` : 'All guns', pressed: on !== false, cls: on ? 'btn-on' : 'btn-quiet' }) : null,
      all > 1 && !one ? this.button('salvo', `Aim all ${all} at once (${name})`, () => { ed.setTogether(on === 'kind' ? false : 'kind'); this.changed(); }, { id: 'together', text: every > all ? `${all}x ${name}` : `All ${all}`, pressed: on === 'kind', cls: on === 'kind' ? 'btn-on' : 'btn-quiet' }) : null,
      every > all && !one ? this.button('salvo', `Fire and aim all ${every} guns at once`, () => { ed.setTogether(on === 'all' ? false : 'all'); this.changed(); }, { id: 'together-all', text: 'All guns', pressed: on === 'all', cls: on === 'all' ? 'btn-on' : 'btn-quiet' }) : null,
      this.button('again', 'Repeat this shot until the battle ends', () => { ed.repeatShot(); this.changed(); }, { id: 'repeat', text: 'Repeat' }));
  }

  private thingCard(ed: Editor): HTMLElement | null {
    const s = ed.sel;
    const m = ed.model;
    /** "12" to pay or "+5" back, and whether it can be done. */
    const price = (...ops: BuildOp[]): { text: string; ok: boolean } => { const q = m.quote(...ops); return q.ok ? { text: q.cost > 0 ? String(q.cost) : `+${-q.cost}`, ok: true } : { text: '', ok: false }; };
    /** The same for what is done on both sides, if Mirror is on. */
    const both = (op: BuildOp): { text: string; ok: boolean; sides: string } => { const q = ed.priceOf(op); return q ? { text: q.cost > 0 ? String(q.cost) : `+${-q.cost}`, ok: true, sides: q.both ? ', both sides' : q.only ? ', this side only' : '' } : { text: '', ok: false, sides: '' }; };
    const title = (name: string, more: string): HTMLElement => h('div', { class: 'card-title' }, h('b', { text: name }), h('small', { text: more }));
    const frame = (...c: Child[]): HTMLElement => h('div', { class: 'card panel tall', attrs: { 'data-panel': 'card', 'data-card': s!.t } }, c);
    if (s?.t === 'beam') {
      const b = ed.beam(s.a, s.b);
      if (!b) return null;
      const load = Math.abs(ed.loads[ed.rig.beams.indexOf(b)] ?? 0);
      const cut = both({ t: 'cut', a: s.a, b: s.b }), mend = price({ t: 'mend', a: s.a, b: s.b });
      return frame(title(MAT_NAME[b.mat], `load ${Math.round(load * 100)}%${strengthOf(b.mat, b.a, b.b).squeeze < 0.995 ? `, ${strengthText(b.mat, b.a, b.b)} at this length` : ''}${b.wear > 0 ? `, ${Math.round(b.wear * 100)}% worn` : ''}${cut.sides}`),
        h('div', { class: 'card-row' },
          h('span', { class: 'swaps' }, MATS.filter(k => k === b.mat || this.matsOf(ed).includes(k)).map((k) => {
            const q = k === b.mat ? null : both({ t: 'beam', a: s.a, b: s.b, mat: k });
            return h('button', { class: `tile${k === b.mat ? ' on' : ''}${q && !q.ok ? ' dear' : ''}`, attrs: { 'data-swap': k, 'aria-label': `${MAT_NAME[k]}${q?.ok ? `, ${q.text}${q.sides}` : ''}`, 'aria-pressed': String(k === b.mat) }, onclick: () => { if (k !== b.mat && ed.alter({ t: 'beam', a: s.a, b: s.b, mat: k })) { ed.sel = { t: 'beam', a: s.a, b: s.b }; ed.card = true; } } },
              h('i', { class: 'pic', style: `width:40px;height:20px;background-image:url(${tilePicture(k, 40, 20)})` }), h('span', { class: 'pr', text: q ? (q.ok ? q.text : 'no') : 'now' }));
          })),
          mend.ok ? this.button('mend', `Mend for ${mend.text}`, () => ed.build({ t: 'mend', a: s.a, b: s.b }), { text: mend.text, id: 'mend' }) : null,
          this.button('bin', `Remove${cut.sides}`, () => ed.removeSelected(), { text: cut.text, id: 'remove', cls: 'btn-bad' })));
    }
    if (s?.t === 'part') {
      const p = ed.part(s.at);
      if (!p) return null;
      const cut = both({ t: 'unpart', at: s.at }), mend = price({ t: 'mend', a: s.at });
      const lane = lanesOf(ed.rig).find(l => l.id === `p${s.at}`);
      return frame(title(lane?.name ?? PART_NAME[p.kind], p.wear > 0 ? `${Math.round(p.wear * 100)}% worn` : TIP[p.kind]),
        isWeapon(p.kind) && !ed.live && !ed.targets().length ? h('p', { class: 'card-note', text: NOBODY }) : null,
        h('div', { class: 'card-row' },
          isWeapon(p.kind) && !ed.live ? this.button('fire', 'Add a shot', () => { const id = ed.addOrder('fire', `p${s.at}`, 60); if (id !== null) { ed.selectOrder(id); ed.refresh(); } this.changed(); }, { id: 'add-shot' }) : null,
          isGuard(p.kind) && !ed.live ? this.button('guard', 'Switch on', () => { const id = ed.addOrder('guard', `p${s.at}`, 60); if (id !== null) { ed.selectOrder(id); ed.changeOrder({ len: 240 }); ed.refresh(); } this.changed(); }, { id: 'add-guard' }) : null,
          mend.ok ? this.button('mend', `Mend for ${mend.text}`, () => ed.build({ t: 'mend', a: s.at }), { text: mend.text, id: 'mend' }) : null,
          this.button('bin', `Remove${cut.sides}`, () => ed.removeSelected(), { text: cut.text, id: 'remove', cls: 'btn-bad' })));
    }
    if (s?.t === 'stop') {
      const i = m.stops.findIndex(q => q.id === s.id), q = m.stops[i];
      if (!q) return null;
      const w = ed.stops.words(s.id), wait = (n: number): void => { ed.stops.setWait(s.id, q.wait + n); ed.refresh(); };
      return frame(h('div', { class: 'card-title' }, h('b', { text: `Stop ${i + 1}` }), h('small', { class: w.bad ? 'warn' : '', attrs: { 'data-verdict': '' }, text: w.text })),
        h('div', { class: 'card-row' }, this.stepper('Wait', `${seconds(q.wait)} s`, wait, 'wait', STEP), this.button('bin', 'Remove this stop', () => ed.removeSelected(), { text: null, id: 'remove', cls: 'btn-bad' })));
    }
    if (s?.t === 'core') {
      const cost = coreMendCost(ed.rig);
      const q = price({ t: 'mendCore' });
      return frame(title(`Core ${corePoints(ed.rig.core)}%`, this.mission ? (ed.rig.ballast ? `Carries ${ed.rig.ballast} of ballast that cannot be taken off` : 'If it is lost, so is this try') : 'If it is lost, you are out'),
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
    // (In a mission nobody is waited for, and what comes in this battle is no surprise of the next round.)
    if (this.mission) line = null;
    // (What is to be done stands there until the player begins. That nothing moves before, everybody sees.)
    const ready = this.ctrl.waits && !this.summary && this.mission?.brief ? h('div', { class: 'note-line panel waits', attrs: { 'data-panel': 'waits', role: 'status' } }, h('b', { text: this.mission.brief })) : null;
    const danger = this.ed && !this.mission && !this.summary && !this.ed.aiming && held !== 'fire' && room.phase === 'planning' ? this.ed.warning() : null;
    put(this.notes,
      connectionBanner(this.ctrl), messageStrip(this.ctrl), ready,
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
    if (this.mission) this.unsay();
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
    // (The settings hold a battle against bots for as long as they are open.)
    if (this.ctrl.paused && this.ctrl.state.settingsOpen) body = null;
    else if (this.ctrl.paused && !this.ctrl.held) {
      body = h('div', { class: 'veil pause-veil' }, h('div', { class: 'panel pause-box', attrs: { role: 'dialog', 'aria-label': this.mission ? 'Paused' : 'Match paused', 'data-panel': 'pause' } },
        h('h2', { text: this.mission ? 'Paused' : 'Match paused' }), h('p', { text: room.phase === 'battle' ? 'The page was hidden, so the battle stands still. Resume goes on from this very moment.' : `The page was hidden while your ${room.match?.live ? 'building' : 'planning'} time was running. Resume starts the time again in full.` }),
        h('div', { class: 'card-row' }, h('button', { class: 'btn btn-warm btn-xl', attrs: { 'data-game': 'resume' }, onclick: () => this.ctrl.resume() }, art('play'), 'Resume'), this.leaveButton())));
    } else if (this.mission && this.panel === 'people') body = this.side.menu(this.mission, room.match!, this.summary ? null : this.ed);
    else if (this.mission && this.summary?.tried && this.panel === 'none') body = this.side.card(this.mission, this.summary.tried, this.battle);
    else if (this.panel === 'people') {
      body = h('div', { class: 'sheet panel', attrs: { role: 'dialog', 'aria-label': 'Menu', 'data-panel': 'sheet', 'data-sheet': 'people' } },
        h('div', { class: 'sheet-head' }, h('h2', { text: this.ctrl.held ? 'Paused' : 'Players' }), this.resumeButton(), this.button('help', 'How to play', () => { this.panel = 'help'; this.changed(); }, { id: 'help' }), this.leaveButton(), x('Close', close)),
        h('div', { class: 'scrolls sheet-body' }, h('div', { class: 'menu-tools' }, soundRow(), settingsButton(this.ctrl), fullScreenButton(this.ctrl), reportButton(this.ctrl)), h('div', { class: 'players' }, room.seats.map(s => playerRow(this.ctrl, room, s))), waitingRows(this.ctrl, room), saveRecord(this.ctrl)));
    } else if (this.panel === 'help') body = this.helpSheet(x('Close', close));
    else if (this.summary) body = this.summarySheet(room, this.summary);
    else if (this.ctrl.mySeat !== null && !stillIn(room, this.ctrl.mySeat)) body = this.betRow(room);
    put(this.sheet, body);
  }

  /** In a menu that holds the match: the way on. (The cross does the same.) */
  private resumeButton(): HTMLElement | null { return this.ctrl.held ? this.button('play', 'Resume', () => { this.panel = 'none'; this.changed(); }, { id: 'resume', cls: 'btn-warm' }) : null; }

  private leaveButton(): HTMLElement {
    const ctrl = this.ctrl;
    const online = ctrl.state.online;
    return h('button', {
      class: 'btn btn-quiet', attrs: { 'data-do': 'leave' }, onclick: () => {
        // (Nothing is lost by leaving a mission: the rig is kept.)
        if (this.mission) { this.send(true); ctrl.leave(); return; }
        if (online?.status === 'closed') { ctrl.leave(); return; }
        askConfirm({
          question: leaveQuestion(ctrl), confirmLabel: 'Leave',
          stillValid: () => online !== null && ctrl.state.online === online, onConfirm: () => { if (ctrl.state.online === online) ctrl.leave(); },
        });
      },
    }, this.mission ? 'Missions' : 'Leave');
  }

  private helpSheet(x: HTMLElement): HTMLElement {
    const parts = helpParts(this.room.match?.live === true, this.mission !== null, this.ctrl.settings.now, padUse.on ? padUse : null);
    return h('div', { class: 'sheet panel', attrs: { role: 'dialog', 'aria-label': 'How to play', 'data-panel': 'sheet', 'data-sheet': 'help' } },
      h('div', { class: 'sheet-head' }, h('h2', { text: 'How to play' }), this.resumeButton(), h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'hints-again' }, onclick: () => { this.hints.again(); this.handHints.again(); this.panel = 'none'; this.changed(); } }, 'Show the first hints again'), x),
      h('div', { class: 'scrolls sheet-body help' }, this.mission ? null : h('p', { class: 'goal' }, h('b', { text: HINTS.goal.text })), parts.map(p => h('div', { class: p.keys ? 'keys' : '' }, h('h3', { text: p.title }), h('dl', { class: 'help-list' }, p.lines.map(([k, v]) => h('div', null, h('dt', { text: k }), h('dd', { text: v }))))))));
  }

  private summarySheet(room: Room, s: Summary): HTMLElement {
    const name = (i: number): string => (i === this.ctrl.mySeat ? 'you' : room.seats[i]?.name ?? '');
    const mine = s.rows.find(r => r.seat === this.ctrl.mySeat), last = room.phase === 'finished'; // (then money is of no more use)
    const sign = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);
    const lost = (r: SeatReport): string => [r.beamsLost ? `${r.beamsLost} ${r.beamsLost === 1 ? 'beam' : 'beams'}` : '', r.partsLost ? `${r.partsLost} ${r.partsLost === 1 ? 'part' : 'parts'}` : ''].filter(Boolean).join(', ') || 'nothing';
    return h('div', { class: 'sheet panel summary', attrs: { role: 'dialog', 'aria-label': `After round ${s.before.round}`, 'data-panel': 'sheet', 'data-sheet': 'summary' } },
      h('div', { class: 'sheet-head' }, h('h2', { text: `After round ${s.before.round}` }),
        room.deadline !== null ? h('span', { class: 'sheet-clock' }, h('small', { text: s.before.live ? 'Building time' : 'Planning time' }), h('b', { attrs: { 'data-clock': '' }, text: this.clockShown })) : null,
        h('button', { class: 'btn btn-warm', attrs: { 'data-do': 'close-summary' }, onclick: () => this.closeSummary() }, room.phase === 'finished' ? 'To the result' : this.ed ? `${s.before.live ? 'Build for' : 'Plan'} round ${s.after.round}` : 'Watch on')),
      h('div', { class: 'scrolls sheet-body' },
        mine?.out ? h('p', { class: 'why fell', attrs: { 'data-fell': mine.out.how } }, h('b', { text: `${outText(mine.out, name)}. ` }), s.losses.join(' ')) : null,
        h('p', { class: 'words', text: s.words }),
        s.saw ? h('p', { class: 'saw', text: s.saw }) : null,
        s.heard ? h('p', { class: 'saw', attrs: { 'data-heard': '' }, text: s.heard }) : null,
        roundStrip(this.ctrl.stats, s.before, this.ctrl.mySeat, mine?.dealt),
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
    const list: { at: number; len: number; name: string; cls: string; sign: HTMLElement }[] = [
      ...barsOf(run.orders).map((b: WayBar) => ({ at: b.from, len: b.to - b.from, name: HOW[b.how].name, cls: `h-${b.how}`, sign: howSign(b) })),
      ...run.orders.filter(o => !isMove(o)).map(o => ({ at: o.at, len: 'len' in o ? o.len : 0, name: o.t === 'fire' ? names.get(laneOf(o)) ?? 'Fire' : o.t === 'guard' ? `${names.get(laneOf(o)) ?? ''} on` : KIND_NAME[kindOf(o)], cls: `k-${kindOf(o)}`, sign: art(kindOf(o)) })),
    ].sort((a, b) => a.at - b.at);
    this.longBars = [];
    const items = list.map((o) => {
      const at = (o.at / 60) * px, w = Math.max((o.len / 60) * px, o.name.length * 7.4 + 34);
      let r = rows.findIndex(end => end <= at);
      if (r < 0) r = rows.length < 2 ? rows.length : 0;
      rows[r] = at + w + 4;
      const el = h('span', { class: 'in' }, o.sign, h('span', { text: o.name }));
      if (w > 170) this.longBars.push({ el, at, most: w - o.name.length * 7.4 - 34 });
      return h('div', { class: `pass ${o.cls}`, style: `left:${at}px;top:${r * 23}px;width:${w}px` }, el);
    });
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
    // The rings of the players: only when a number changed, or one was hit so that it can be seen.
    const w = c.world;
    if (this.hitsOf !== c) { this.hitsOf = c; this.coreHits = c.rigOf.map(() => new CoreHits()); }
    c.rigOf.forEach((i, s) => { if (i >= 0 && this.coreHits[s]!.look(w.rigAlive[i] !== 0 ? w.rigHp[i]! : 0)) this.dirty = true; });
    let key = '';
    for (let s = 0; s < c.rigOf.length; s++) { const i = c.rigOf[s]!; key += i >= 0 && w.rigAlive[i] !== 0 ? corePoints(w.rigHp[i]!) : -100; key += s < c.rigOf.length - 1 ? ',' : ''; }
    if (key !== this.coreKey) { this.coreKey = key; this.dirty = true; }
  }
  private coreKey = '';
  private coreHits: CoreHits[] = [];
  private hitsOf: Combat | null = null;
  private longBars: { el: HTMLElement; at: number; most: number }[] = [];

  // --- hints ---

  private hintAt(id: HintId): { x: number; y: number } | null {
    const ed = this.ed;
    if (!ed) return null;
    const c = this.pic.r.camera;
    const el = (q: string): { x: number; y: number } | null => { const r = this.el.querySelector(q)?.getBoundingClientRect(); return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; };
    const rig = ed.rig;
    if (id === 'part') return el('[data-tool="wheel"]');
    if (id === 'flag') return ed.model.stops.length ? ed.stops.spot(ed.model.stops[ed.model.stops.length - 1]!) : null;
    if (id === 'ready') return el('[data-do="ready"]');
    if (id === 'lift') return el('[data-do="lift"]');
    if (id === 'go') return el('[data-do="move"]');
    if (id === 'join') { const op = [...ed.model.build].reverse().find(b => b.t === 'beam'), b = op?.t === 'beam' ? op : rig.beams[0]; return b ? { x: c.toScreenX((worldX(rig, b.a) + worldX(rig, b.b)) / 2), y: c.toScreenY((worldY(rig, b.a) + worldY(rig, b.b)) / 2) } : null; }
    if (id === 'line') { const r = this.dock.el.getBoundingClientRect(); return { x: r.left + r.width * 0.4, y: r.top + 6 }; }
    if (id === 'aim') { const g = rig.parts.find(p => isWeapon(p.kind)); return g ? { x: c.toScreenX(worldX(rig, g.at)), y: c.toScreenY(worldY(rig, g.at)) } : el('[data-tool="cannon"]'); }
    if (id === 'beam') { const b = rig.beams.reduce((p, q) => (worldX(rig, q.b) > worldX(rig, p) ? q.b : p), rig.beams[0]?.b ?? 0); return b ? { x: c.toScreenX(worldX(rig, b)), y: c.toScreenY(worldY(rig, b)) } : null; }
    return { x: c.toScreenX(rig.x), y: c.toScreenY(rig.y) };
  }

  /** What would be of use to know now: joining once a beam has been built, lifting once something larger is to go under the rig. */
  private tipsFor(ed: Editor): TipId[] {
    const beams = ed.model.build.filter(b => b.t === 'beam').length, big = ed.tool === 'bigwheel' || ed.tool === 'giantwheel' || ed.tool === 'track';
    // (Not at one that is not reached: there is something else to say about that.)
    const last = ed.model.stops[ed.model.stops.length - 1], there = last !== undefined && !ed.finding && ed.stops.way.arrival(last.id) !== null;
    if (ed.state.mission !== undefined) return ed.model.build.length === 0 && ed.model.rig.parts.length === 0 && this.matsOf(ed).length > 0 ? ['part'] : [];
    return [...(there ? ['flag' as const] : []), ...(beams > 0 ? ['join' as const] : []), ...(big || beams > 3 || ed.state.round > 1 ? ['lift' as const] : [])];
  }

  /** Doing what a hint says is as good as reading it. */
  private teach(): void {
    const m = this.ed!.model;
    if (m.build.some(b => b.t === 'part')) this.hints.did('part');
    if (m.build.some(b => b.t === 'beam')) this.hints.did('beam');
    if (m.build.some(b => b.t === 'split')) this.hints.did('join');
    if (this.ed!.hangs) this.hints.did('lift');
    if (m.stops.length) this.hints.did('go');
    if (this.ed!.sel?.t === 'stop' || m.stops.some(s => s.wait > 0)) this.hints.did('flag');
    if (m.items.some(i => i.o.t === 'fire')) this.hints.did('aim');
    if (m.items.length > 1) this.hints.did('line');
  }
}

let current: GameScreen | null = null;
/** The match on the screen, for the controller. */
export const runningGame = (): GameScreen | null => current;
/** The one game screen: a second call gives the first one an end. */
export function openGameScreen(ctrl: AppController): GameScreen {
  current?.dispose();
  current = new GameScreen(ctrl);
  // For scripted checks (tools/controls.mjs), like __app in main.ts.
  if ((window as { __app?: unknown }).__app) (window as { __game?: GameScreen }).__game = current;
  return current;
}
