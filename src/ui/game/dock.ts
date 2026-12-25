// The timeline at the bottom: lanes with bars and shots, touched directly, and at its head the playhead with its
// buttons: it shows in the picture where the planned battle has come at that second. On a small screen the lanes are
// buttons with a small picture of their orders, and the chosen one is open below them.

import type { Order } from '../../sim/index';
import { Sources, append, h, morph, on } from '../dom';
import type { Child } from '../dom';
import type { Editor, OrderKind } from './editor';
import { kindOf } from './editor';
import type { OrderItem } from './planModel';
import { flightArt } from './flightSigns';
import { art } from './pictures';
import type { Art } from './pictures';
import type { Drag, Pointers, Press } from './pointer';
import { tilePicture } from './tileArt';
import type { Mark } from './film';
import type { Playhead } from './playhead';
import { FINE, ROUND_TICKS, STEP, blocksOf, busyOf, dragLength, fitStart, groupOf, isGuard, laneOf, lanesOf, seconds, snap } from './timelineMath';
import type { Lane } from './timelineMath';
import { HOW, flagSign } from './stops';
import type { StopItem } from './planModel';
import { WAIT_MOST } from './way';
import type { BarKind, WayBar } from './way';

export const KIND_NAME: Record<OrderKind, string> = { brace: 'Brace', fire: 'Fire', guard: 'On', overcharge: 'Overcharge' };
/** The sign of a stretch of the way. */
const HOW_ART: Record<Exclude<BarKind, 'fly' | 'drive'>, Art> = { hop: 'hop', fall: 'down', wait: 'pause' };
export const howSign = (b: WayBar): HTMLElement => (b.how === 'fly' ? flightArt('thrust') : art(b.how === 'drive' ? (b.left ? 'left' : 'right') : HOW_ART[b.how]));
/** Below this height of the page the open timeline would leave the rig hardly any room: it is folded away while building. */
export const LOW = 340;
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

  constructor(private readonly ptr: Pointers, private readonly changed: () => void, private readonly small: () => boolean, private readonly low: () => boolean, private readonly fine: () => boolean, private readonly player: Player) {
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

  /** On a very low screen: only the row of lanes is seen, until one of them is tapped. */
  get folded(): boolean { return this.low() && !this.open; }
  private open = false;
  private closes = false;
  /** Something to build with, or on, has been chosen: the picture gets the room back, as soon as no finger is down. */
  fold(): void { this.closes = true; }

  private readonly made = new Sources();

  render(ed: Editor, locked: boolean): void {
    if (this.ed !== ed || (this.closes && !this.ptr.drag)) { this.closes = false; this.open = false; }
    this.ed = ed;
    const { way } = ed.stops, folded = this.folded;
    this.el.classList.toggle('folded', folded);
    if (!this.made.same(ed, ed.model.version, ed.model.built, ed.lane, ed.order, locked, this.small(), folded, way.stale, way.found)) this.draw(ed, locked);
    if (this.laneShown !== ed.lane && !this.ptr.drag) { this.laneShown = ed.lane; this.reveal(ed.lane); }
    this.showHead(ed);
  }

  private draw(ed: Editor, locked: boolean): void {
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
    return h('button', { class: `tl-tab${ed.lane === l.id && !this.folded ? ' cur' : ''}`, attrs: { 'data-lane-tab': l.id, 'aria-label': l.name, 'aria-pressed': String(ed.lane === l.id), ...(this.low() ? { 'aria-expanded': String(this.open && ed.lane === l.id) } : {}) }, onclick: () => this.pickLane(l) },
      this.laneArt(l), h('span', { text: l.name }),
      h('u', null, l.id === 'route' ? ed.stops.way.bars.map(b => h('b', { class: `h-${b.how}`, style: `left:${(b.from / ROUND_TICKS) * 100}%;width:${Math.max(1, ((b.to - b.from) / ROUND_TICKS) * 100)}%` })) : ed.model.items.filter(i => laneOf(i.o) === l.id).map(i => h('b', { class: `k-${kindOf(i.o)}`, style: `left:${(i.o.at / ROUND_TICKS) * 100}%;width:${Math.max(3, ('len' in i.o ? busy(i.o) / ROUND_TICKS : 0) * 100)}%` }))));
  }

  private laneArt(l: Lane): HTMLElement {
    return l.part ? h('i', { class: 'pic', style: `background-image:url(${tilePicture(l.part.kind, 30, 20)})` }) : l.id === 'route' ? flagSign() : art(l.id === 'core' ? 'core' : 'brace');
  }

  private pickLane(l: Lane): void {
    const ed = this.ed;
    if (!ed) return;
    const again = this.low() && this.open && ed.lane === l.id;
    ed.lane = l.id;
    // (A shot or bar that is chosen stays so: now there is room for what can be set about it.)
    if (again) { if (!ed.item) { ed.clear(); ed.lane = l.id; } }
    else if (l.part) ed.pickPart(l.part.at);
    else { ed.clear(); ed.lane = l.id; }
    this.open = !again;
    this.closes = false;
    this.changed();
  }

  private row(l: Lane, ed: Editor, small: boolean, busy: (o: Order) => number): HTMLElement {
    const items = ed.model.items.filter(i => laneOf(i.o) === l.id);
    const track = l.id === 'route' ? this.routeTrack(ed) : h('div', { class: 'tl-track', attrs: { 'data-lane': l.id } },
      items.length ? null : h('p', { text: l.id === 'brace' ? 'Pull here to dig the feet in' : l.id === 'core' ? 'Tap to overcharge the Core' : isGuard(l.part!.kind) ? 'Pull here to switch it on' : 'Tap where it should fire' }),
      items.flatMap((i): Child[] => this.bar(i, i.id === ed.order, busy(i.o))));
    on(track, 'pointerdown', e => (l.id === 'route' ? this.routeDown(e as PointerEvent) : this.down(e as PointerEvent, l)));
    return h('div', { class: `tl-row${ed.lane === l.id ? ' cur' : ''}` },
      small ? null : h('button', { class: 'tl-lab', attrs: { 'data-lane-label': l.id }, onclick: () => this.pickLane(l) }, this.laneArt(l), h('span', { text: l.name })), track);
  }

  /** What the rig does when, only to be read; a wait can be pulled longer. */
  private routeTrack(ed: Editor): HTMLElement {
    const { way } = ed.stops, bars = way.bars, stops = ed.model.stops;
    const text = bars.length || stops.length && !way.stale && way.missed === null ? null : way.stale ? 'Working out the way…' : stops.length ? 'It cannot get there' : `${ed.touch ? 'Tap' : 'Click'} the ground in the picture: the rig goes there`;
    return h('div', { class: `tl-track way${way.stale ? ' old' : ''}`, attrs: { 'data-lane': 'route' } }, text ? h('p', { text }) : null,
      bars.map((b: WayBar) => h('div', { class: `bar h-${b.how}`, style: `left:${pct(b.from)};width:${wide(Math.max(3, b.to - b.from))}`, attrs: { 'data-leg': b.how } }, b.to - b.from >= 45 ? howSign(b) : null, b.to - b.from >= 130 ? h('span', { text: HOW[b.how].name }) : null)),
      this.grips(ed).map(g => h('div', { class: `stop-at${g.wait ? ' waits' : ''}`, style: `left:${pct(g.at + g.wait)}`, attrs: { 'data-stop': String(g.n), 'aria-label': `Stop ${g.n}, there at ${seconds(g.at)} s` } }, h('b', { text: String(g.n) }))));
  }
  /** The stops that are reached, and when. */
  private grips(ed: Editor): { s: StopItem; n: number; at: number; wait: number }[] {
    return ed.model.stops.flatMap((s, i) => { const at = ed.stops.way.arrival(s.id); return at == null ? [] : [{ s, n: i + 1, at, wait: ed.stops.way.waits(s.id) }]; });
  }

  private routeDown(e: PointerEvent): void {
    const ed = this.ed;
    if (!ed || this.ptr.drag || e.button === 2) return;
    e.preventDefault();
    const g = this.geo('route'), per = g.w / ROUND_TICKS, timeAt = (x: number): number => (x - g.x) / per, t = timeAt(e.clientX), locked = this.el.classList.contains('locked');
    const near = locked ? [] : this.grips(ed).map(q => ({ ...q, d: Math.abs(q.at + q.wait - t) * per })).sort((a, b) => a.d - b.d);
    const grip = near[0] && near[0].d < (e.pointerType === 'mouse' ? 10 : 22) ? near[0] : null;
    ed.armed = null;
    this.ptr.begin(e, (p) => {
      let moved = false;
      ed.model.seal();
      const steps = ed.model.steps, end = (): void => { ed.stops.held = null; ed.model.seal(); this.hide(); };
      return {
        move: (x, y): void => {
          if (!moved && Math.hypot(x - p.x0, y - p.y0) < (p.touch ? 7 : 3)) return;
          moved = true;
          if (!grip) { this.player.put(timeAt(x)); return; }
          const step = this.fine() ? FINE : STEP, wait = Math.max(0, Math.min(WAIT_MOST, ROUND_TICKS - grip.at, snap(grip.wait + timeAt(x) - t, step)));
          ed.stops.held = grip.s.id;
          ed.stops.setWait(grip.s.id, wait, 'wait');
          ed.refresh();
          this.tell(`Stop ${grip.n} waits ${seconds(wait)} s`, 'route', grip.at + wait, p.touch);
        },
        up: (): void => { end(); if (!moved) { ed.clear(); ed.lane = 'route'; this.player.put(t); } this.changed(); },
        cancel: (): void => { end(); if (ed.model.steps !== steps) ed.undo(); },
      };
    });
  }

  private bar(i: OrderItem, sel: boolean, busy: number): Child[] {
    const o = i.o, kind = kindOf(o);
    const cls = `k-${kind}${sel ? ' sel' : ''}`;
    if ('len' in o) return [h('div', { class: `bar ${cls}`, style: `left:${pct(o.at)};width:${wide(o.len)}`, attrs: { 'data-order': String(i.id) } }, art(kind), o.len >= 150 ? h('span', { text: KIND_NAME[kind] }) : null, h('em'))];
    const tail = Math.min(kind === 'overcharge' ? 0 : busy, ROUND_TICKS - o.at);
    const text = o.t === 'fire' ? `${o.angle}° ${o.power}%` : '';
    return [
      tail > 0 ? h('div', { class: `tail ${cls}`, style: `left:${pct(o.at)};width:${wide(tail)}` }, tail >= 150 ? h('span', null, h('b', { text }), h('small', { text: ' reload' })) : null) : null,
      h('div', { class: `shot ${cls}`, style: `left:${pct(o.at)}`, attrs: { 'data-order': String(i.id) } }, art(kind)),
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

    const kind: OrderKind = lane.id === 'core' ? 'overcharge' : lane.id === 'brace' ? 'brace' : isGuard(lane.part!.kind) ? 'guard' : 'fire';
    const long = kind === 'brace' || kind === 'guard';
    const start = Math.max(0, long ? Math.floor(t / STEP + 0.25) * STEP : snap(t, STEP));
    const id = ed.addOrder(kind, lane.id, start, 'line');
    if (id === null) return;
    ed.selectOrder(id, false, false);
    ed.refresh();
    this.ptr.begin(e, p => this.newDrag(ed, id, lane, p, long, timeAt, step));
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
    this.tell(len ? `${seconds(o.at)} to ${seconds(o.at + len)} s  (${seconds(len)} s)` : `${KIND_NAME[kindOf(o)]} at ${seconds(o.at)} s`, lane.id, atEnd ? o.at + len : o.at, lift);
  }

  /** A few words over a line, at that second. */
  private tell(text: string, lane: string, at: number, lift: boolean): void {
    this.bubble.textContent = text;
    this.bubble.hidden = false;
    const g = this.geo(lane);
    const x = g.x + (at / ROUND_TICKS) * g.w, w = this.bubble.offsetWidth;
    this.bubble.style.left = `${Math.max(4, Math.min(window.innerWidth - w - 4, x - w / 2))}px`;
    this.bubble.style.top = `${Math.max(4, g.top - (lift ? 48 : 36))}px`;
    this.guide.hidden = false;
    this.guide.style.left = pct(at);
  }

  private hide(): void { this.bubble.hidden = true; this.guide.hidden = true; }

  /** Place of an order in the page, for the bar beside it. */
  placeOf(at: number, lane: string): number { const g = this.geo(lane); return g.x + (at / ROUND_TICKS) * g.w; }
}
