// What the game screen (game/screen.ts) shows differently in a mission of the campaign: the top bar with what is asked for,
// the menu with the designs, the card after a try, and the look at the goal when somebody comes here for the first time.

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
import { DesignPanel } from './designs';
import { goalBar } from './goalBar';
import { aimOfMission, building, pillsOf } from './goals';
import type { Standing } from './goals';
import { tryCard } from './tryCard';
import './campaign.css';

/** The first look at the goal: how long the rig is shown before it, and then the goal, in seconds. */
const LOOK = { rig: 0.7, goal: 2.1 };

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
  closePanel(): void;
  help(): void;
}

export class MissionSide {
  private readonly designs = new DesignPanel();
  /** Of the try whose card is open: its number, and whether the hint has been asked for. */
  private hinted = false;
  private looks: { from: number; at: 'rig' | 'goal' } | null = null;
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
      again: (): void => this.host.closeCard(),
      next: next === null ? null : (): void => this.next(next),
      missions: (): void => this.leave(),
      hint: book.hintDue(t.id) ? { shown: this.hinted, show: (): void => { this.hinted = true; this.host.changed(); } } : null,
    });
  }
  opened(): void { this.hinted = false; }
  /** Enter on the card: on to the next mission, or once more. */
  goOn(t: Tried): void { const next = t.result.won ? this.host.ctrl.book.next(t.id) : null; if (next !== null) this.next(next); else this.host.closeCard(); }
  private next(id: string): void { void this.host.ctrl.playMission(id); }
  private leave(): void { this.host.flush(); this.host.ctrl.leave(); }

  // --- along the top ---

  private bar(def: MissionDef, s: Standing): HTMLElement { return goalBar(pillsOf(def, s, this.host.ctrl.book.mission(def.id).cogs), w => this.host.say(w)); }
  private title(def: MissionDef): HTMLElement {
    const i = sectionIndex(def.id), n = this.host.ctrl.campaign.sections()[i]?.ids.indexOf(def.id) ?? -1;
    return h('span', { class: 'mission-title', attrs: { 'data-title': '' } }, h('small', { text: i < 0 || n < 0 ? 'Mission' : `${SECTION_TITLES[i]} ${n + 1}` }), h('b', { text: def.title }));
  }
  private wind(state: MatchState): HTMLElement | null {
    const w = state.wind;
    return w === 0 ? null : h('span', { class: 'pill panel wind', attrs: { 'data-panel': 'wind', 'aria-label': `Wind ${Math.abs(w)} to the ${w > 0 ? 'right' : 'left'}` } }, h('small', { text: 'Wind' }), h('b', null, art(w > 0 ? 'right' : 'left'), String(Math.abs(w))));
  }

  topWhileBuilding(def: MissionDef, ed: Editor): Child[] {
    const o = this.host, money = ed.model.rig.credits, editing = o.editing();
    return [
      this.title(def),
      h('span', { class: 'pill panel money', attrs: { 'data-panel': 'money', 'aria-label': `Money: ${money}` } }, h('small', { text: 'Money' }), h('b', { attrs: { 'data-money': '' }, text: String(money) })),
      this.bar(def, building(def.money - money)), this.wind(ed.state),
      h('span', { class: 'gap' }),
      o.button('undo', 'Undo', () => ed.undo(), { text: null, id: 'undo', off: !editing || !ed.model.canUndo }),
      o.button('redo', 'Redo', () => ed.redo(), { text: null, id: 'redo', off: !editing || !ed.model.canRedo }),
    ];
  }

  /** `run`: null for a battle that is only just beginning. */
  topInBattle(def: MissionDef, c: Combat): Child[] {
    const o = this.host, m = c.mission, lost = this.hopeless(def, c), over = (m?.endAt ?? -1) >= 0;
    return [
      o.button('again', 'Again: back to building (R)', () => o.ctrl.retryMission(), { id: 'retry', text: 'Again', cls: lost ? 'btn-warm calls' : 'btn-quiet', off: over && m!.won }),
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
  /** What the top bar of a battle shows, in a few letters: drawn anew only when that changes. */
  keyOf(def: MissionDef, c: Combat): string {
    const m = c.mission;
    return `${Math.ceil(c.tick / 60)}|${m ? `${m.things.map(t => (t.goneAt >= 0 ? 1 : 0)).join('')}|${m.foesLeft}|${m.lampsLeft}|${m.cargo}|${m.endAt}` : ''}|${this.hopeless(def, c)}`;
  }

  // --- beside the picture ---

  /** Buttons over the picture while building. */
  row(def: MissionDef, ed: Editor): Child[] {
    const o = this.host, there = aimOfMission(def), rig = ed.model.rig;
    return [
      there ? o.button(def.goal.t === 'reach' || def.goal.t === 'escort' ? 'flag' : 'target', 'Show the goal', () => this.showGoal(def, ed), { id: 'goal', text: 'Goal', cls: 'btn-cool' }) : null,
      rig.ballast ? h('span', { class: 'btn fly-word', attrs: { role: 'status', 'data-ballast': String(rig.ballast) } }, art('weight'), h('span', null, h('b', { text: `Ballast ${rig.ballast}` }), o.small() ? null : h('small', { text: 'dead weight, bolted on' }))) : null,
      o.ctrl.book.hintDue(def.id) ? o.button('bulb', 'Hint', () => o.say(def.hint), { id: 'hint' }) : null,
    ];
  }

  marks(def: MissionDef, run: MissionRun | null): Mark[] {
    const list: Mark[] = def.things.flatMap((d, i) => { const t = run?.things[i]; return t && t.goneAt >= 0 ? [] : [{ kind: d.t, x: t?.x ?? d.x, y: t?.y ?? d.y }]; });
    const g = def.goal;
    if (g.t === 'reach' || g.t === 'escort') list.push({ kind: 'goal', x: g.zone.x + g.zone.w / 2, y: g.zone.y + g.zone.h });
    return list;
  }

  menu(def: MissionDef, state: MatchState, ed: Editor | null): HTMLElement {
    const o = this.host, x = h('button', { class: 'x', attrs: { 'aria-label': 'Close', 'data-do': 'close' }, onclick: () => o.closePanel() }, art('cross'));
    const live = ed !== null && o.editing();
    return h('div', { class: 'sheet panel mission-menu', attrs: { role: 'dialog', 'aria-label': 'Menu', 'data-panel': 'sheet', 'data-sheet': 'mission' } },
      h('div', { class: 'sheet-head' }, h('h2', { text: def.title }), o.button('help', 'How to play', () => o.help(), { id: 'help', text: o.small() ? 'Help' : 'How to play' }),
        h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'leave' }, onclick: () => this.leave() }, 'Missions'), x),
      h('div', { class: 'scrolls sheet-body' },
        h('div', { class: 'menu-tools' }, soundRow(), fullScreenButton(o.ctrl), ed ? o.button('undo', 'Start over with the first rig', () => { this.replace(ed, []); o.say('The first rig again. Undo brings yours back.'); }, { id: 'start-over', text: 'Start over', off: !live || ed.model.build.length === 0 }) : null),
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

  // --- the first look at the goal ---

  private showGoal(def: MissionDef, ed: Editor): void {
    const b = aimOfMission(def);
    if (!b) return;
    this.looks = null;
    ed.clear();
    ed.panned();
    this.aimAt(b);
    this.host.changed();
  }
  private aimAt(b: { x0: number; y0: number; x1: number; y1: number }): void { this.host.camera().fitBox(b.x0, b.y0 - 60, b.x1, b.y1 + 40, 90, this.host.small() ? 1 : 1.5); }

  /** Somebody comes here for the very first time: the picture goes to the goal and back. Any touch ends it. */
  greet(def: MissionDef, now: number): void {
    const p = this.host.ctrl.book.mission(def.id);
    if (this.lookedAt === def.id || p.tries > 0 || (p.build?.length ?? 0) > 0) return;
    this.lookedAt = def.id;
    // (Somebody who wants little motion, for whom nothing shakes either, has the button for it.)
    if (aimOfMission(def) && this.host.camera().shakeScale > 0) this.looks = { from: now, at: 'rig' };
  }
  get looking(): boolean { return this.looks !== null; }
  /** Every frame while building. */
  look(def: MissionDef, ed: Editor, now: number): void {
    const l = this.looks;
    if (!l) return;
    const t = (now - l.from) / 1000;
    if (l.at === 'rig' && t >= LOOK.rig) { l.at = 'goal'; this.host.camera().speed = 3.4; this.aimAt(aimOfMission(def)!); } else if (t >= LOOK.rig + LOOK.goal) this.endLook(ed);
  }
  endLook(ed: Editor | null): void {
    if (!this.looks) return;
    this.looks = null;
    this.host.camera().speed = 7;
    if (ed && !ed.owned) ed.showRig();
    this.host.changed();
  }
}
