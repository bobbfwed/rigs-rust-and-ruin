// The timeline at the bottom: lanes with bars and shots, touched directly, and at its head the playhead with its
// buttons: it shows in the picture where the planned battle has come at that second. On a small screen the lanes are
// buttons with a small picture of their orders, and the chosen one is open below them.

import { fuelTank, gearOf, levelCost } from '../../sim/index';
import type { Order } from '../../sim/index';
import { append, h, morph, on } from '../dom';
import type { Child } from '../dom';
import type { Editor, OrderKind } from './editor';
import { kindOf } from './editor';
import type { OrderItem } from './planModel';
import { art } from './pictures';
import type { Art } from './pictures';
import type { Drag, Pointers, Press } from './pointer';
import { tilePicture } from './tileArt';
import type { Mark } from './film';
import type { Playhead } from './playhead';
import { FINE, ROUND_TICKS, STEP, blocksOf, busyOf, dragLength, fitStart, groupOf, heldParts, isGuard, laneOf, lanesOf, leanText, seconds, snap } from './timelineMath';
import type { Lane } from './timelineMath';

/** What an order is called and which sign it has; keeping the balance has more than one. */
export const nameOf = (o: Order): string => (o.t !== 'tilt' ? KIND_NAME[kindOf(o)] : o.to === 0 ? 'Stay upright' : `Lean ${leanText(o.to)}`);
export const artOf = (o: Order): Art => (o.t !== 'tilt' ? kindOf(o) as Art : o.to === 0 ? 'upright' : o.to < 0 ? 'leanl' : 'leanr');

export const KIND_NAME: Record<OrderKind, string> = { level: 'Level', left: 'Drive left', right: 'Drive right', hop: 'Hop', tilt: 'Balance', brace: 'Brace', fire: 'Fire', guard: 'On', overcharge: 'Overcharge' };
/** Empty edge of a lane, so that the first and last second are easy to hit. */
const PAD = 12;
const SECONDS = ROUND_TICKS / 60;
const pct = (t: number): string => `calc(${PAD}px + (100% - ${2 * PAD}px) * ${(t / ROUND_TICKS).toFixed(5)})`;
const wide = (t: number): string => `calc((100% - ${2 * PAD}px) * ${(t / ROUND_TICKS).toFixed(5)})`;

/** What the head of the timeline can do; the screen does it. */
export interface Player { readonly head: Playhead; toggle(): void; toStart(): void; faster(): void; put(tick: number): void }
const MARK: Record<Mark['kind'], string> = { breaks: 'beams break', over: 'falls over', loose: 'Core loose', lost: 'Core lost' };

export class Dock {
  readonly el: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly line = h('div', { class: 'tl-now', hidden: true });
  private readonly guide = h('div', { class: 'tl-guide', hidden: true });
  private readonly bubble = h('div', { class: 'tl-bubble', hidden: true });
  private readonly knob = h('div', { class: 'tl-knob', attrs: { 'data-knob': '', role: 'slider', 'aria-label': 'Playhead' } }, h('b'));
  private readonly come = h('div', { class: 'tl-come' });
  private readonly marks = h('div', { class: 'tl-flags' });
  private readonly play: HTMLButtonElement;
  private readonly start: HTMLButtonElement;
  private readonly speed: HTMLButtonElement;
  private readonly ruler = h('div', { class: 'tl-ruler', attrs: { 'data-ruler': '' } });
  private ed: Editor | null = null;
  private wasSelected: number | null = null;
  private headKey = '';

  constructor(private readonly ptr: Pointers, private readonly changed: () => void, private readonly small: () => boolean, private readonly fine: () => boolean, private readonly player: Player) {
    this.tabs = h('div', { class: 'tl-tabs' });
    this.rows = h('div', { class: 'tl-rows scrolls' });
    for (let s = 0; s <= SECONDS; s++) this.ruler.append(h('i', { class: s % 2 ? 'sm' : '', style: `left:${pct(s * 60)}`, text: s % 2 ? '' : s === SECONDS ? `${s} s` : String(s) }));
    this.ruler.append(this.come, this.marks, this.knob);
    // Anywhere on the seconds: the playhead comes to the finger and goes along with it.
    on(this.ruler, 'pointerdown', (ev) => {
      const e = ev as PointerEvent;
      if (!this.ed || this.ptr.drag || e.button === 2) return;
      e.preventDefault();
      const to = (x: number): void => { const r = this.ruler.getBoundingClientRect(); this.player.put(((x - r.left - PAD) / (r.width - 2 * PAD)) * ROUND_TICKS); };
      // (Taken by its knob, it does not jump to the finger's middle.)
      const k = this.knob.getBoundingClientRect(), off = Math.abs(e.clientX - (k.left + k.width / 2)) < 24 && this.player.head.at > 0 ? e.clientX - (k.left + k.width / 2) : 0;
      this.ptr.begin(e, () => ({ move: (x): void => to(x - off), up: (): undefined => undefined, cancel: (): undefined => undefined }));
      if (!off) to(e.clientX);
    });
    const button = (id: string, label: string, run: () => void): HTMLButtonElement => h('button', { class: 'btn only', attrs: { 'data-do': id, 'aria-label': label }, onclick: () => { run(); this.changed(); } }) as HTMLButtonElement;
    this.start = button('to-start', 'Back to the start, to build', () => this.player.toStart());
    this.start.append(art('first'));
    this.play = button('play', 'Play the plan', () => this.player.toggle());
    this.speed = button('speed', 'Speed', () => this.player.faster());
    this.el = h('div', { class: 'dock panel', attrs: { 'data-panel': 'dock' } }, this.tabs, h('div', { class: 'tl-body' },
      h('div', { class: 'tl-play' }, this.start, this.play, this.speed), this.ruler, h('div', { class: 'tl-marks' }, this.line, this.guide), this.rows), this.bubble);
  }

  /** The head of the timeline, every frame: cheap, only what changed is touched. */
  showHead(ed: Editor): void {
    const { at, playing, speed } = this.player.head, { ticks, done } = ed.track.come, come = done ? ROUND_TICKS : ticks, marks = (ed.film?.film.marks ?? []).filter(m => m.at <= ROUND_TICKS);
    const key = `${at}|${playing}|${speed}|${Math.round(come / 12)}|${marks.map(m => `${m.at}${m.kind}`).join()}|${ed.film?.old}`;
    if (key === this.headKey) return;
    this.headKey = key;
    this.knob.style.left = this.line.style.left = pct(Math.min(at, ROUND_TICKS));
    this.knob.setAttribute('aria-valuetext', `${seconds(at)} s`);
    (this.knob.firstElementChild as HTMLElement).textContent = at > 0 ? seconds(at) : '';
    this.line.hidden = at <= 0;
    this.start.disabled = at <= 0 && !playing;
    if (this.play.dataset.is !== String(playing)) { this.play.dataset.is = String(playing); this.play.replaceChildren(art(playing ? 'pause' : 'play')); this.play.setAttribute('aria-label', playing ? 'Pause' : 'Play the plan'); }
    if (this.speed.textContent !== `${speed}x`) this.speed.textContent = `${speed}x`;
    // How far the outcome has been worked out; all of it: no line.
    this.come.hidden = come >= ROUND_TICKS;
    this.come.style.width = wide(come);
    this.marks.replaceChildren(...marks.map(m => h('i', { class: `mark-at is-${m.kind}`, style: `left:${pct(m.at)}`, attrs: { role: 'img', 'aria-label': `${MARK[m.kind]} at ${seconds(m.at)} s`, 'data-mark': m.kind } })));
  }

  render(ed: Editor, locked: boolean): void {
    this.ed = ed;
    const small = this.small();
    const lanes = lanesOf(ed.rig);
    this.el.classList.toggle('tabs', small);
    this.el.classList.toggle('locked', locked);
    this.el.classList.toggle('many', !small && lanes.length > 6);
    const busy = (o: Order): number => busyOf(o, ed.rig);
    const strip = this.tabs.scrollLeft;
    const tabs = h('div', { class: 'tl-tabs' }, small ? lanes.map(l => this.tab(l, ed, busy)) : null);
    morph(this.tabs, tabs);
    this.tabs.scrollLeft = strip;
    const shown = small ? lanes.filter(l => l.id === ed.lane) : lanes;
    const top = this.rows.scrollTop;
    const rows = h('div', { class: 'tl-rows scrolls' });
    append(rows, shown.map(l => this.row(l, ed, small, busy)));
    morph(this.rows, rows);
    this.rows.scrollTop = top;
    if (this.laneShown !== ed.lane && !this.ptr.drag) { this.laneShown = ed.lane; this.reveal(ed.lane); }
    this.showHead(ed);
  }
  private laneShown = '';

  /** Scrolls just so far that the line of what has been chosen is in view. */
  private reveal(lane: string): void {
    const to = (box: HTMLElement, el: HTMLElement | null): void => {
      if (!el) return;
      const a = box.getBoundingClientRect(), b = el.getBoundingClientRect();
      box.scrollLeft += Math.min(0, b.left - a.left - 8) + Math.max(0, b.right - a.right + 8);
      box.scrollTop += Math.min(0, b.top - a.top) + Math.max(0, b.bottom - a.bottom);
    };
    if (this.small()) to(this.tabs, this.tabs.querySelector(`[data-lane-tab="${lane}"]`)); else to(this.rows, this.trackEl(lane)?.parentElement ?? null);
  }

  private tab(l: Lane, ed: Editor, busy: (o: Order) => number): HTMLElement {
    return h('button', { class: `tl-tab${ed.lane === l.id ? ' cur' : ''}`, attrs: { 'data-lane-tab': l.id, 'aria-label': l.name, 'aria-pressed': String(ed.lane === l.id) }, onclick: () => this.pickLane(l) },
      this.laneArt(l), this.laneName(l, ed),
      h('u', null, ed.model.items.filter(i => laneOf(i.o) === l.id).map(i => h('b', { class: `k-${kindOf(i.o)}`, style: `left:${(i.o.at / ROUND_TICKS) * 100}%;width:${Math.max(3, ('len' in i.o ? busy(i.o) / ROUND_TICKS : 0) * 100)}%` }))));
  }

  private laneArt(l: Lane): HTMLElement {
    return l.part ? h('i', { class: 'pic', style: `background-image:url(${tilePicture(l.part.kind, 30, 20)})` }) : art(l.id === 'core' ? 'core' : l.id === 'lean' ? (this.ed && gearOf(this.ed.rig).id !== 'gyro' ? gearOf(this.ed.rig).id : 'upright') : l.id === 'move' ? 'right' : l.id as 'hop' | 'brace');
  }

  /** Hops and Balance share the jump fuel: their lines say how much of it the plan leaves. */
  private laneName(l: Lane, ed: Editor): HTMLElement {
    if ((l.id !== 'lean' && l.id !== 'hop') || (l.id === 'lean' && gearOf(ed.rig).id === 'legs')) return h('span', { text: l.name });
    const left = ed.fuel(), tank = fuelTank(ed.rig);
    return h('span', { class: 'moves' }, h('b', { text: l.name }), h('small', { class: `fuel${left < ed.liftFuel ? ' low' : ''}`, style: `--left:${Math.max(0, (left / tank) * 100)}%`, text: `${left} of ${tank} left` }));
  }

  private pickLane(l: Lane): void {
    const ed = this.ed;
    if (!ed) return;
    ed.lane = l.id;
    if (l.part) ed.pickPart(l.part.at);
    else { ed.clear(); ed.lane = l.id; }
    this.changed();
  }

  private row(l: Lane, ed: Editor, small: boolean, busy: (o: Order) => number): HTMLElement {
    const items = ed.model.items.filter(i => laneOf(i.o) === l.id);
    const track = h('div', { class: 'tl-track', attrs: { 'data-lane': l.id } },
      items.length ? (l.id === 'hop' && ed.fuel() < ed.liftFuel ? h('p', { class: 'why-not', text: `${ed.fuel()} fuel left: too little for another hop` }) : null) : h('p', { text: l.id === 'move' ? 'Pull here to drive' : l.id === 'hop' ? (ed.fuel() < ed.liftFuel ? `Too little jump fuel for a hop: ${ed.fuel()} left` : 'Tap where it should hop') : l.id === 'brace' ? 'Pull here to dig the feet in' : l.id === 'lean' ? (gearOf(ed.rig).id === 'gyro' ? 'Pull here to stay upright, or to lean' : `Tap where the ${gearOf(ed.rig).id === 'jets' ? 'side jets' : 'legs'} should set it level`) : l.id === 'core' ? 'Tap to overcharge the Core' : isGuard(l.part!.kind) ? 'Pull here to switch it on' : 'Tap where it should fire' }),
      items.flatMap((i): Child[] => this.bar(i, i.id === ed.order, busy(i.o), i.o.t === 'drive' ? heldParts(ed.model.items, i.o) : [])));
    on(track, 'pointerdown', e => this.down(e as PointerEvent, l));
    return h('div', { class: `tl-row${ed.lane === l.id ? ' cur' : ''}` },
      small ? null : h('button', { class: 'tl-lab', attrs: { 'data-lane-label': l.id }, onclick: () => this.pickLane(l) }, this.laneArt(l), this.laneName(l, ed)), track);
  }

  private bar(i: OrderItem, sel: boolean, busy: number, held: readonly { from: number; to: number }[] = []): Child[] {
    const o = i.o, kind = kindOf(o);
    const cls = `k-${kind}${sel ? ' sel' : ''}`;
    if ('len' in o) return [h('div', { class: `bar ${cls}`, style: `left:${pct(o.at)};width:${wide(o.len)}`, attrs: { 'data-order': String(i.id) } }, art(artOf(o)), o.len >= 150 ? h('span', { text: nameOf(o) }) : null, held.map(b => h('i', { class: 'held', style: `left:${((b.from - o.at) / o.len) * 100}%;width:${((b.to - b.from) / o.len) * 100}%`, attrs: { 'aria-label': 'braced: stands still' } })), h('em'))];
    const tail = Math.min(kind === 'overcharge' ? 0 : busy, ROUND_TICKS - o.at);
    const text = o.t === 'fire' ? `${o.angle}° ${o.power}%` : o.t === 'hop' ? `${Math.max(20, o.power)} fuel` : o.t === 'level' && this.ed && levelCost(this.ed.rig) ? `${levelCost(this.ed.rig)} fuel` : '';
    return [
      tail > 0 ? h('div', { class: `tail ${cls}`, style: `left:${pct(o.at)};width:${wide(tail)}` }, tail >= 150 ? h('span', null, h('b', { text }), o.t === 'fire' || o.t === 'level' ? h('small', { text: ' reload' }) : null) : null) : null,
      h('div', { class: `shot ${cls}`, style: `left:${pct(o.at)}`, attrs: { 'data-order': String(i.id) } }, art(artOf(o))),
    ];
  }

  // --- touching it ----------------------------------------------------------------------------------

  private trackEl(lane: string): HTMLElement | null { return this.rows.querySelector(`[data-lane="${lane}"]`); }
  private geo(lane: string): { x: number; w: number; top: number } {
    const r = this.trackEl(lane)?.getBoundingClientRect() ?? this.rows.getBoundingClientRect();
    return { x: r.left + PAD, w: Math.max(1, r.width - 2 * PAD), top: r.top };
  }

  private down(e: PointerEvent, lane: Lane): void {
    const ed = this.ed;
    if (!ed || this.ptr.drag || e.button === 2 || this.el.classList.contains('locked')) return;
    e.preventDefault(); // keeps the old mouse events of a touch from landing on what opens here
    const touch = e.pointerType !== 'mouse';
    const timeAt = (x: number): number => { const g = this.geo(lane.id); return ((x - g.x) / g.w) * ROUND_TICKS; };
    const per = this.geo(lane.id).w / ROUND_TICKS;
    const t = timeAt(e.clientX);
    const step = (): number => (this.fine() ? FINE : STEP);
    ed.armed = null;

    // The nearest order, with room for a finger around narrow ones.
    const need = touch ? 22 : 8;
    let found: OrderItem | null = null;
    let edge = false;
    let best = Infinity;
    for (const i of ed.model.items) {
      if (laneOf(i.o) !== lane.id) continue;
      const long = 'len' in i.o ? i.o.len : 0;
      const a = i.o.at * per, b = (i.o.at + long) * per, x = t * per;
      const lo = Math.min(a, (a + b) / 2 - need), hi = Math.max(b, (a + b) / 2 + need) + (long ? (touch ? 14 : 6) : 0);
      if (x < lo || x > hi) continue;
      const d = x < a ? a - x : x > b ? x - b : 0;
      if (d < best) { best = d; found = i; edge = long > 0 && x > b - Math.min(touch ? 20 : 9, (b - a) * 0.4); }
    }
    this.wasSelected = ed.order;
    if (found) { const f = found; this.ptr.begin(e, p => this.moveDrag(ed, f.id, lane, p, edge, t, timeAt, step)); return; }

    if (lane.id === 'lean' && gearOf(ed.rig).id !== 'gyro') {
      const made = this.addLevel(ed, snap(t, STEP));
      if (made === null) return;
      ed.selectOrder(made, false, false);
      ed.refresh();
      this.ptr.begin(e, p => this.newDrag(ed, made, lane, p, false, timeAt, step));
      return;
    }
    const kind: OrderKind = lane.id === 'move' ? ed.moveKind : lane.id === 'lean' ? 'tilt' : lane.id === 'core' ? 'overcharge' : lane.id === 'hop' || lane.id === 'brace' ? lane.id : isGuard(lane.part!.kind) ? 'guard' : 'fire';
    const long = kind !== 'hop' && kind !== 'fire' && kind !== 'overcharge';
    const start = Math.max(0, long ? Math.floor(t / STEP + 0.25) * STEP : snap(t, STEP));
    const id = ed.addOrder(kind, lane.id, start, 'line');
    if (id === null) return;
    ed.selectOrder(id, false, false);
    ed.refresh();
    this.ptr.begin(e, p => this.newDrag(ed, id, lane, p, long, timeAt, step));
  }

  /** Side jets and legs: one mark, one go. */
  private addLevel(ed: Editor, want: number): number | null {
    const o: Order = { t: 'level', at: 0 }, at = fitStart(blocksOf(ed.model.items, groupOf(o), ed.rig), want, busyOf(o, ed.rig), STEP, false);
    if (at === null) { ed.tell('No room: it is still loading'); return null; }
    if (ed.fuel() < levelCost(ed.rig)) { ed.tell(`The side jets need ${levelCost(ed.rig)} fuel, and ${ed.fuel()} is left`); return null; }
    const r = ed.model.add({ ...o, at }, 'line');
    if (!r.ok) { ed.tell(r.message); return null; }
    return r.value;
  }

  /** A fresh order: a bar is drawn longer, a shot slides to its second, before letting go. */
  private newDrag(ed: Editor, id: number, lane: Lane, p: Press, long: boolean, timeAt: (x: number) => number, step: () => number): Drag {
    let moved = false;
    this.show(ed, id, lane, long, p.touch);
    return {
      move: (x, y): void => {
        if (!moved && Math.hypot(x - p.x0, y - p.y0) < (p.touch ? 7 : 3)) return;
        moved = true;
        if (long) this.stretch(ed, id, timeAt(x), step(), true); else this.slide(ed, id, timeAt(x), step());
        this.show(ed, id, lane, long, p.touch);
      },
      up: (): void => {
        // A tap makes a bar of two seconds, or as long as there is room.
        if (long && !moved) for (const len of [120, 90, 60]) if (this.stretch(ed, id, ed.model.get(id)!.o.at + len, STEP, true)) break;
        this.settle(ed, id);
        if (!moved) ed.frame();
      },
      cancel: (): void => { this.hide(); ed.model.seal(); ed.undo(); },
    };
  }

  private moveDrag(ed: Editor, id: number, lane: Lane, p: Press, edge: boolean, t0: number, timeAt: (x: number) => number, step: () => number): Drag {
    const o0 = ed.model.get(id)!.o;
    const end0 = o0.at + ('len' in o0 ? o0.len : 0);
    let moved = false;
    ed.model.seal();
    const steps = ed.model.steps;
    return {
      move: (x, y): void => {
        if (!moved && Math.hypot(x - p.x0, y - p.y0) < (p.touch ? 7 : 3)) return;
        if (!moved) { moved = true; ed.selectOrder(id, false, false); }
        const d = timeAt(x) - t0;
        if (edge) this.stretch(ed, id, end0 + d, step(), false); else this.slide(ed, id, o0.at + d, step());
        this.show(ed, id, lane, edge, p.touch);
      },
      up: (): void => {
        // A second tap on the same order closes its bar again.
        if (!moved && this.wasSelected === id && ed.card) { ed.clear(); this.hide(); this.changed(); return; }
        this.settle(ed, id);
        // (A tap chooses it, and may bring it into the picture; a drag never moves the picture.)
        if (!moved) ed.frame();
      },
      // (Pulled, but nowhere it could go: there is nothing to take back.)
      cancel: (): void => { this.hide(); ed.model.seal(); if (ed.model.steps !== steps) ed.undo(); },
    };
  }

  private settle(ed: Editor, id: number): void {
    this.hide();
    ed.model.seal();
    ed.selectOrder(id, true, false);
    ed.refresh();
    this.changed();
  }

  private slide(ed: Editor, id: number, want: number, step: number): void {
    const o = ed.model.get(id)?.o;
    if (!o) return;
    const at = fitStart(blocksOf(ed.model.items, groupOf(o), ed.rig, id), snap(want, step), busyOf(o, ed.rig), step, 'len' in o);
    if (at !== null && at !== o.at && ed.model.replace(id, { ...o, at }, 'line').ok) ed.refresh();
  }

  private stretch(ed: Editor, id: number, to: number, step: number, quiet: boolean): boolean {
    const o = ed.model.get(id)?.o;
    if (!o || !('len' in o)) return false;
    const len = dragLength(blocksOf(ed.model.items, groupOf(o), ed.rig, id), o.at, to, step, ROUND_TICKS);
    if (len === o.len) return true;
    const r = ed.model.replace(id, { ...o, len }, 'line');
    if (r.ok) ed.refresh(); else if (!quiet) ed.tell(r.message);
    return r.ok;
  }

  private show(ed: Editor, id: number, lane: Lane, atEnd: boolean, lift: boolean): void {
    const o = ed.model.get(id)?.o;
    if (!o) return;
    const len = 'len' in o ? o.len : 0;
    this.bubble.textContent = len ? `${seconds(o.at)} to ${seconds(o.at + len)} s  (${seconds(len)} s)` : `${nameOf(o)} at ${seconds(o.at)} s`;
    this.bubble.hidden = false;
    const g = this.geo(lane.id), at = atEnd ? o.at + len : o.at;
    const x = g.x + (at / ROUND_TICKS) * g.w, w = this.bubble.offsetWidth;
    this.bubble.style.left = `${Math.max(4, Math.min(window.innerWidth - w - 4, x - w / 2))}px`;
    this.bubble.style.top = `${Math.max(4, g.top - (lift ? 48 : 36))}px`;
    this.guide.hidden = false;
    this.guide.style.left = pct(at);
  }

  private hide(): void { this.bubble.hidden = true; this.guide.hidden = true; }

  /** Place of a second in the page. */
  secondAt(at: number): number { const g = this.geo(this.ed!.lane); return g.x + (at / ROUND_TICKS) * g.w; }

  /** Place of an order in the page, for the bar beside it. */
  placeOf(at: number, lane: string): number { const g = this.geo(lane); return g.x + (at / ROUND_TICKS) * g.w; }
}
