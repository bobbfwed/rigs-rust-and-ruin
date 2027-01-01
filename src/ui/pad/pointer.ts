// The controller as a pointer, for everything that is not a battle: the menus, the lobby, building. The left stick moves it, A presses, the D-pad
// jumps from button to button. It presses by the same events that a mouse gives, so nothing on the page has to know about it.

import { h } from '../dom';
import type { PadState } from './state';
import type { Spot, Way } from './jump';
import { nextSpot } from './jump';

const ID = 9001;
/** Pixels a second at full pull; a small pull is much slower, to hit a joint. */
const FAST = 1150;
const CAN = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [role="button"]';
/** After a first step the D-pad goes on by itself. */
const FIRST_MS = 340, NEXT_MS = 130;
const WAYS: readonly (readonly [number, Way])[] = [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];

/** What else a button does where the page has something for it. */
export interface PointerDesk { back(): void; /** X. */ remove(): void; /** Y. */ go(): void; undo(): void; redo(): void; /** Right stick and triggers over the picture. True if there is one under the pointer. */ view(dx: number, dy: number, zoom: number, target: Element | null): boolean }

export class PadPointer {
  readonly el = h('div', { class: 'pad-pointer', hidden: true, attrs: { 'aria-hidden': 'true' } });
  private x = innerWidth / 2;
  private y = innerHeight / 2;
  private down: { on: Element; range: HTMLInputElement | null } | null = null;
  private over: Element | null = null;
  private way: { way: Way; at: number } | null = null;

  constructor(private readonly desk: PointerDesk) {}

  frame(p: PadState, ms: number, now: number): void {
    this.el.hidden = false;
    const { left, right } = p, pull = Math.hypot(left.x, left.y);
    if (pull > 0) this.to(this.x + left.x * pull * FAST * (ms / 1000), this.y + left.y * pull * FAST * (ms / 1000)); else this.step(p, now);
    // (What is under it may have changed without it: a panel has opened.)
    this.look();
    if (p.pressed(0)) this.press(); else if (this.down && !p.held(0)) this.release();
    const zoom = p.pullR - p.pullL;
    if (right.x !== 0 || right.y !== 0 || Math.abs(zoom) > 0.1) {
      if (!this.desk.view((right.x * FAST * ms) / 1000, (right.y * FAST * ms) / 1000, 1 + (Math.abs(zoom) > 0.1 ? zoom : 0) * (ms / 700), this.at())) this.scroll((right.y * FAST * ms) / 1000, (right.x * FAST * ms) / 1000);
    }
    if (p.pressed(1)) { if (this.down) this.cancel(); else this.desk.back(); }
    if (p.pressed(2)) this.desk.remove();
    if (p.pressed(3)) this.desk.go();
    if (p.pressed(4)) this.desk.undo();
    if (p.pressed(5)) this.desk.redo();
  }

  hide(): void { if (this.down) this.cancel(); this.el.hidden = true; this.over?.classList.remove('pad-over'); this.over = null; }

  private at(): Element | null { return document.elementFromPoint(this.x, this.y); }
  private to(x: number, y: number): void {
    this.x = Math.max(1, Math.min(innerWidth - 2, x)); this.y = Math.max(1, Math.min(innerHeight - 2, y));
    this.el.style.transform = `translate(${this.x.toFixed(1)}px,${this.y.toFixed(1)}px)`;
    // (A drag is followed on the window, wherever it goes.)
    this.send('pointermove', this.down?.on ?? this.at());
    if (this.down?.range) this.slide(this.down.range);
  }
  private look(): void {
    const on = this.at()?.closest(CAN) ?? null;
    if (on === this.over && (!on || on.classList.contains('pad-over'))) return;
    this.over?.classList.remove('pad-over');
    this.over = on;
    on?.classList.add('pad-over');
  }

  private send(type: string, on: Element | null): void {
    const held = this.down !== null && type !== 'pointerup';
    (on ?? document.body).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: ID, pointerType: 'mouse', isPrimary: true, clientX: this.x, clientY: this.y, button: type === 'pointermove' ? -1 : 0, buttons: held ? 1 : 0 }));
  }
  private press(): void {
    const on = this.at();
    if (!on) return;
    const field = on.closest('input, textarea, select');
    this.down = { on, range: field instanceof HTMLInputElement && field.type === 'range' && !field.disabled ? field : null };
    this.send('pointerdown', on);
    if (field instanceof HTMLElement) field.focus(); else if (document.activeElement instanceof HTMLElement && document.activeElement.matches('input, textarea')) document.activeElement.blur();
    if (this.down.range) this.slide(this.down.range);
  }
  private release(): void {
    const from = this.down!, to = this.at();
    this.send('pointerup', to);
    this.down = null;
    if (from.range) { from.range.dispatchEvent(new Event('change', { bubbles: true })); return; }
    // (As with a mouse: a click goes to what holds both ends of the press.)
    const on = !to || !from.on.isConnected ? null : from.on.contains(to) ? from.on : to.contains(from.on) ? to : null;
    on?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, detail: 1, clientX: this.x, clientY: this.y }));
  }
  private cancel(): void { const on = this.down!.on; this.down = null; this.send('pointercancel', on); }
  /** The browser moves a slider only for a real hand. */
  private slide(r: HTMLInputElement): void {
    const b = r.getBoundingClientRect(), least = Number(r.min || 0), most = Number(r.max || 100), step = Number(r.step) || 1, thumb = Math.min(20, b.width / 4);
    const part = Math.max(0, Math.min(1, (this.x - b.left - thumb / 2) / Math.max(1, b.width - thumb))), v = String(least + Math.round((part * (most - least)) / step) * step);
    if (v === r.value) return;
    r.value = v;
    r.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private step(p: PadState, now: number): void {
    const held = WAYS.find(([b]) => p.held(b));
    if (!held) { this.way = null; return; }
    if (this.way?.way === held[1] && now < this.way.at) return;
    this.way = { way: held[1], at: now + (this.way?.way === held[1] ? NEXT_MS : FIRST_MS) };
    const spots: Spot[] = [], els: Element[] = [];
    for (const e of document.querySelectorAll(CAN)) {
      const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
      if (b.width < 4 || b.height < 4 || b.right < 0 || b.left > innerWidth || getComputedStyle(e).visibility === 'hidden') continue;
      // (Further down a list: it is scrolled to. What lies under a dialog cannot be pressed, and does not count.)
      const inside = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight, top = inside ? document.elementFromPoint(x, y) : null;
      if (inside ? !(top && (e.contains(top) || top.contains(e) || top.closest('label')?.contains(e))) : !this.reaches(e)) continue;
      spots.push({ x, y }); els.push(e);
    }
    const i = nextSpot({ x: this.x, y: this.y }, spots, held[1]);
    if (i < 0) { this.scroll(held[1] === 'down' ? 120 : held[1] === 'up' ? -120 : 0, 0); return; }
    els[i]!.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const b = els[i]!.getBoundingClientRect();
    this.to(b.left + b.width / 2, b.top + b.height / 2);
  }
  /** Whether something out of sight is in the same list, or the same page, as what the pointer is over. */
  private reaches(e: Element): boolean { const mine = this.list(this.at()); return mine !== null && mine.contains(e); }
  private list(from: Element | null): Element | null {
    for (let e = from; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
    return from?.closest('.veil') ? null : document.scrollingElement;
  }
  private scroll(dy: number, dx: number): void { this.list(this.at())?.scrollBy(dx, dy); }
}
