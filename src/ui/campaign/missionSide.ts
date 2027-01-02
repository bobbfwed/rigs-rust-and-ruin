// What the game screen (game/screen.ts) shows differently in a mission of the campaign: the top bar with what is asked for,
// the menu with the designs, the card after a try, and the look at the whole map when somebody comes here for the first time.

import type { AppController } from '../../app/controller';
import type { Tried } from '../../app/missionDesk';
import { SECTION_TITLES, sectionIndex } from '../../campaign';
import { PLAYER } from '../../sim/index';
import type { BuildOp, Combat, MatchState, MissionDef, MissionRun } from '../../sim/index';
import type { Camera } from '../../render/index';
import { h } from '../dom';
import type { Child } from '../dom';
import { fullScreenButton } from '../fullScreenButton';
import type { Editor } from '../game/editor';
import type { Mark } from '../game/miniMap';
import { art } from '../game/pictures';
import type { Art } from '../game/pictures';
import { soundRow } from '../soundRow';
import { reportButton } from '../reportButton';
import { settingsButton } from '../settings/settingsButton';
import { DesignPanel } from './designs';
import { metalsOf } from '../../render/metals';
import { BALLAST_SEEN } from '../../render/devices';
import { goalBar } from './goalBar';
import { aimOfMission, building, heightsOf, noShop, pillsOf } from './goals';
import type { Standing } from './goals';
import { Stranded } from './stranded';
import { tryCard } from './tryCard';
import './campaign.css';

/**
 * The first look at a mission, in seconds: how long the whole map stands still, how long at most if the ground for the way to the rig
 * is not drawn by then, and how long the way takes. `step`: the most that one picture may count, so that a late one costs nothing of it.
 */
const LOOK = { map: 2.5, most: 4.2, way: 1.8, step: 0.05 };

export interface SideHost {
  readonly ctrl: AppController;
  readonly touch: boolean;
  small(): boolean;
  camera(): Camera;
  editing(): boolean;
  say(text: string): void;
  changed(): void;
  button(a: Art, label: string, run: () => void, o?: { cls?: string; text?: string | null; id?: string; off?: boolean; pressed?: boolean }): HTMLElement;
  /** The clock of the battle as it stands. */
  clock(): string;
  /** Everything that is not sent yet goes out, before the screen is left. */
  flush(): void;
  closeCard(): void;
  /** The next try begins at once, with the rig as it is: from the card, or in the middle of one. */
  driveAgain(): void;
  closePanel(): void;
  help(): void;
}

/** Where one is and what it is called; under it, only if the mission has one, the brief instruction. `n`: its place in the section, from 0. */
export function missionTitle(def: MissionDef, n: number): HTMLElement {
  return h('span', { class: 'mission-title', attrs: { 'data-title': '' } }, h('small', { text: n < 0 ? 'Mission' : `${SECTION_TITLES[sectionIndex(def.id)]} ${n + 1}` }), h('b', { text: def.title }),
    def.brief ? h('span', { class: 'brief', attrs: { 'data-brief': '' }, text: def.brief }) : null);
}

export class MissionSide {
  private readonly designs = new DesignPanel();
  /** Of the try whose card is open: its number, and whether the hint has been asked for. */
  private hinted = false;
  private looks: { from: number; last: number; stood: number; went: number } | null = null;
  private lookedAt = '';

  constructor(private readonly host: SideHost) {}

  // --- the card ---

  /** The try whose card belongs before this building phase, or null. */
  triedBefore(state: MatchState): Tried | null {
    const t = this.host.ctrl.tried;
    return t && t.id === state.mission && t.round === state.round ? t : null;
  }
  card(def: MissionDef, t: Tried, c: Combat | null): HTMLElement {
    const { ctrl } = this.host, book = ctrl.book, next = t.result.won ? book.next(t.id) : null, m = c?.mission ?? null;
    return tryCard(def, t, book.mission(t.id).tries - 1, {
      stranded: t.result.why === 'core' && c !== null && m !== null && m.outAt >= 0 && c.world.rigAlive[m.me] !== 0,
      again: (): void => this.host.driveAgain(), build: (): void => this.host.closeCard(),
      next: next === null ? null : (): void => this.next(next),
      missions: (): void => this.leave(),
      hint: book.hintDue(t.id) ? { shown: this.hinted, show: (): void => { this.hinted = true; this.host.changed(); } } : null,
    });
  }
  opened(): void { this.hinted = false; }
  /** Enter on the card, as its brightest button: on to the next mission, or once more. */
  goOn(t: Tried): void { const next = t.result.won ? this.host.ctrl.book.next(t.id) : null; if (next !== null) this.next(next); else this.host.driveAgain(); }
  private next(id: string): void { void this.host.ctrl.playMission(id); }
  private leave(): void { this.host.flush(); this.host.ctrl.leave(); }

  // --- along the top ---

  private bar(def: MissionDef, s: Standing): HTMLElement { return goalBar(pillsOf(def, s, this.host.ctrl.book.mission(def.id).cogs), w => this.host.say(w)); }
  private title(def: MissionDef): HTMLElement { return missionTitle(def, this.host.ctrl.campaign.sections()[sectionIndex(def.id)]?.ids.indexOf(def.id) ?? -1); }
  private wind(state: MatchState): HTMLElement | null {
    const w = state.wind;
    return w === 0 ? null : h('span', { class: 'pill panel wind', attrs: { 'data-panel': 'wind', 'aria-label': `Wind ${Math.abs(w)} to the ${w > 0 ? 'right' : 'left'}` } }, h('small', { text: 'Wind' }), h('b', null, art(w > 0 ? 'right' : 'left'), String(Math.abs(w))));
  }

  topWhileBuilding(def: MissionDef, ed: Editor): Child[] {
    const o = this.host, money = ed.model.rig.credits, editing = o.editing();
    return [
      this.title(def),
      noShop(def) ? null : h('span', { class: 'pill panel money', attrs: { 'data-panel': 'money', 'aria-label': `Money: ${money}` } }, h('small', { text: 'Money' }), h('b', { attrs: { 'data-money': '' }, text: String(money) })),
      this.bar(def, building(def.money - money)), this.wind(ed.state),
      h('span', { class: 'gap' }),
      o.button('undo', 'Undo', () => ed.undo(), { text: null, id: 'undo', off: !editing || !ed.model.canUndo }),
      o.button('redo', 'Redo', () => ed.redo(), { text: null, id: 'redo', off: !editing || !ed.model.canRedo }),
    ];
  }

  /** `run`: null for a battle that is only just beginning. */
  topInBattle(def: MissionDef, c: Combat): Child[] {
    const o = this.host, m = c.mission, lost = this.hopeless(def, c) || this.stuck, over = (m?.endAt ?? -1) >= 0;
    return [
      o.button('again', 'Again: from the start with this rig (R)', () => o.driveAgain(), { id: 'again', text: 'Again', cls: lost ? 'btn-warm calls' : 'btn-quiet', off: over && m!.won }),
      o.button('rig', 'Change the rig: back to building (B)', () => o.ctrl.retryMission(), { id: 'build', text: 'Rig', cls: lost ? 'btn-cool' : 'btn-quiet', off: over && m!.won }),
      this.bar(def, this.standing(c)),
      h('span', { class: 'gap' }),
      this.wind(c.before),
      def.goal.t === 'survive' ? null : h('span', { class: 'pill panel clock-pill', attrs: { 'data-panel': 'clock', role: 'timer', 'aria-label': 'Time left' } }, o.small() ? null : h('small', { text: 'Time left' }), h('b', { attrs: { 'data-clock': '' }, text: o.clock() })),
    ];
  }
  private loose(c: Combat): boolean { const r = c.rigOf[PLAYER] ?? -1; return r >= 0 && c.world.rigOut[r] !== 0; }
  private standing(c: Combat): Standing { return { spent: Math.max(0, (c.mission?.def.money ?? 0) - c.rigs[PLAYER]!.credits), tick: c.tick, run: c.mission, loose: this.loose(c) }; }
  /** It cannot be won any more, or is lost already. */
  hopeless(def: MissionDef, c: Combat): boolean {
    const m = c.mission;
    return m !== null && !m.won && (m.endAt >= 0 || (def.goal.t === 'reach' && !def.goal.loose && this.loose(c)));
  }
  private readonly stranded = new Stranded();
  private stuck = false;
  /** Every frame of a battle. `trying`: the player wants the rig to move just now. */
  watch(c: Combat, trying: boolean): void { this.stuck = this.stranded.look(c, trying); }

  /** What the top bar of a battle shows, as numbers. It is asked every frame, so nothing new is made for it. */
  private readonly shown: number[] = [];
  /** Whether any of that has changed since the last time: only then the bar is drawn anew. */
  news(def: MissionDef, c: Combat): boolean {
    const m = c.mission;
    // (What is gone stays gone, so counting is enough.)
    let gone = 0;
    if (m) for (let i = 0; i < m.things.length; i++) if (m.things[i]!.goneAt >= 0) gone++;
    const time = this.see(0, Math.ceil(c.tick / 60)), left = this.see(1, gone), foes = this.see(2, m?.foesLeft ?? 0), lamps = this.see(3, m?.lampsLeft ?? 0);
    const cargo = this.see(4, m?.cargo ?? 0), pieces = this.see(7, m?.lost ?? 0), end = this.see(5, m?.endAt ?? 0), lost = this.see(6, this.hopeless(def, c) || this.stuck ? 1 : 0);
    return time || left || foes || lamps || cargo || pieces || end || lost;
  }
  private see(i: number, v: number): boolean { if (this.shown[i] === v) return false; this.shown[i] = v; return true; }

  // --- beside the picture ---

  /** Buttons over the picture while building. */
  row(def: MissionDef, ed: Editor): Child[] {
    const o = this.host, there = aimOfMission(def), rig = ed.model.rig;
    return [
      there ? o.button(def.goal.t === 'reach' || def.goal.t === 'escort' ? 'flag' : 'target', 'Show the goal', () => this.showGoal(def, ed), { id: 'goal', text: 'Goal', cls: 'btn-cool' }) : null,
      (rig.ballast ?? 0) >= BALLAST_SEEN ? h('span', { class: 'btn fly-word', attrs: { role: 'status', 'data-ballast': String(rig.ballast) } }, art('weight'), h('span', null, h('b', { text: `Ballast ${rig.ballast}` }), o.small() ? null : h('small', { text: 'dead weight, bolted on' }))) : null,
      o.button('first', 'Reset: the rig as the mission gave it', () => { this.replace(ed, []); o.say('The first rig again. Undo brings yours back.'); }, { id: 'start-over', text: o.small() ? 'Reset' : 'Reset rig', off: !o.editing() || ed.model.build.length === 0 }),
      o.ctrl.book.hintDue(def.id) ? o.button('bulb', 'Hint', () => o.say(def.hint), { id: 'hint' }) : null,
    ];
  }

  /** For the overview, every frame: the same list and the same marks again and again. */
  private readonly list: Mark[] = [];
  private readonly spare: Mark[] = [];
  private metals: { def: MissionDef; list: Uint8Array } | null = null;
  marks(def: MissionDef, run: MissionRun | null): readonly Mark[] {
    const g = def.goal, metals = (this.metals?.def === def ? this.metals : this.metals = { def, list: metalsOf(def) }).list;
    let n = 0;
    for (let i = 0; i < def.things.length; i++) {
      const d = def.things[i]!, t = run?.things[i];
      if (!t || t.goneAt < 0) this.mark(n++, metals[i] === 2 ? 'glass' : metals[i] !== 1 ? d.t : d.t === 'cog' ? 'cog2' : 'lamp2', t?.x ?? d.x, t?.y ?? d.y);
    }
    if (g.t === 'reach' || g.t === 'escort') this.mark(n++, 'goal', g.zone.x + g.zone.w / 2, g.zone.y + g.zone.h);
    this.list.length = n;
    return this.list;
  }
  private mark(i: number, kind: Mark['kind'], x: number, y: number): void {
    const m = this.spare[i] ??= { kind, x, y };
    m.kind = kind; m.x = x; m.y = y;
    this.list[i] = m;
  }

  menu(def: MissionDef, state: MatchState, ed: Editor | null): HTMLElement {
    const o = this.host, x = h('button', { class: 'x', attrs: { 'aria-label': 'Close', 'data-do': 'close' }, onclick: () => o.closePanel() }, art('cross'));
    const live = ed !== null && o.editing();
    return h('div', { class: 'sheet panel mission-menu', attrs: { role: 'dialog', 'aria-label': 'Menu', 'data-panel': 'sheet', 'data-sheet': 'mission' } },
      h('div', { class: 'sheet-head' }, h('h2', null, o.ctrl.held ? h('small', { class: 'is-paused', text: 'Paused' }) : null, def.title), o.ctrl.held ? o.button('play', 'Resume', () => o.closePanel(), { id: 'resume', cls: 'btn-warm' }) : null, o.button('help', 'How to play', () => o.help(), { id: 'help', text: o.small() ? 'Help' : 'How to play' }),
        h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'leave' }, onclick: () => this.leave() }, 'Missions'), x),
      h('div', { class: 'scrolls sheet-body' },
        h('div', { class: 'menu-tools' }, soundRow(), settingsButton(o.ctrl), fullScreenButton(o.ctrl), reportButton(o.ctrl)),
        ed ? this.designs.render({
          campaign: o.ctrl.campaign, state, rig: ed.model.rig, editing: live, say: t => o.say(t), changed: () => o.changed(),
          load: (ops, name): void => { this.replace(ed, ops); o.say(`${name} is built. Undo brings back what you had.`); },
        }) : null));
  }
  /** Another whole build in place of this one, in one step for undo. */
  private replace(ed: Editor, ops: BuildOp[]): void {
    const r = ed.model.set(ops, [], null);
    if (!r.ok) { this.host.say(r.message); return; }
    ed.armed = null;
    ed.clear();
    ed.refresh();
    ed.showRig();
    this.host.closePanel();
  }

  // --- the first look at the map ---

  private showGoal(def: MissionDef, ed: Editor): void {
    const b = aimOfMission(def);
    if (!b) return;
    this.looks = null;
    this.host.camera().release();
    ed.clear();
    ed.panned();
    this.aimAt(b);
    this.host.changed();
  }
  private aimAt(b: { x0: number; y0: number; x1: number; y1: number }): void { this.host.camera().fitBox(b.x0, b.y0 - 60, b.x1, b.y1 + 40, 90, this.host.small() ? 1 : 1.5); }

  /** Somebody comes here for the very first time: the picture shows the whole map, and then goes to the rig. Any touch ends it. */
  greet(def: MissionDef, now: number): void {
    const p = this.host.ctrl.book.mission(def.id);
    if (this.lookedAt === def.id || p.tries > 0 || (p.build?.length ?? 0) > 0) return;
    this.lookedAt = def.id;
    // (Somebody who wants little motion, for whom nothing shakes either, has the button for it.)
    if (!aimOfMission(def) || !(this.host.camera().shakeScale > 0)) return;
    const y = heightsOf(def);
    this.host.camera().overview(y.y0, y.y1);
    this.looks = { from: now, last: now, stood: 0, went: 0 };
  }
  get looking(): boolean { return this.looks !== null; }
  /** Every frame while building. */
  look(_def: MissionDef, ed: Editor, now: number): void {
    const l = this.looks;
    if (!l) return;
    const cam = this.host.camera(), dt = Math.min(LOOK.step, (now - l.last) / 1000);
    l.last = now;
    // It only sets off once everything for the way is drawn: made on the way, the ground let the picture stumble.
    if (l.went === 0) { l.stood += dt; if (l.stood < LOOK.map || (!cam.ready && (now - l.from) / 1000 < LOOK.most)) { cam.lead(0); return; } }
    l.went += dt;
    cam.lead(l.went / LOOK.way);
    if (l.went >= LOOK.way) this.endLook(ed);
  }
  endLook(ed: Editor | null): void {
    if (!this.looks) return;
    this.looks = null;
    this.host.camera().release();
    this.host.camera().speed = 7;
    if (ed && !ed.owned) ed.showRig();
    this.host.changed();
  }
}
