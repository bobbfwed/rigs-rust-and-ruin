// First-time help: a few short hints, each pointing at the thing it speaks of. Shown once per device.

import { h } from '../dom';
import { HINTS } from '../lines';

const KEY = 'rrr.hints';
export type HintId = 'goal' | 'beam' | 'triangle' | 'aim' | 'line' | 'ready';
const TEXT: Record<HintId, { title: string; text: string }> = HINTS;
const ORDER: readonly HintId[] = ['goal', 'beam', 'triangle', 'aim', 'line', 'ready'];

export class Hints {
  private at: number;
  readonly el = h('div', { class: 'hint-host' });

  /** What there is nothing of in live rounds. */
  skip: readonly HintId[] = [];

  constructor(private readonly target: (id: HintId) => { x: number; y: number } | null) {
    let seen = true;
    try { seen = localStorage.getItem(KEY) !== null; } catch { /* no storage: do not show them every time */ }
    this.at = seen ? ORDER.length : 0;
  }

  get current(): HintId | null { return ORDER[this.at] ?? null; }

  /** The player has just done what a hint speaks of: on to the next one. */
  did(id: HintId): void { if (this.current === id) this.next(); }

  next(): void { this.at++; if (this.at >= ORDER.length) this.done(); }
  private done(): void { this.at = ORDER.length; try { localStorage.setItem(KEY, '1'); } catch { /* fine */ } }
  /** From the help panel: show them again. */
  again(): void { this.at = 0; try { localStorage.removeItem(KEY); } catch { /* fine */ } }

  render(shown: boolean): void {
    while (this.current && this.skip.includes(this.current)) this.at++;
    const id = shown ? this.current : null;
    const old = this.el.firstElementChild as HTMLElement | null;
    if (!id) { if (old) this.el.replaceChildren(); return; }
    if (old?.dataset.hint !== id) {
      const last = this.at === ORDER.length - 1;
      this.el.replaceChildren(h('div', { class: 'hint-box panel', attrs: { 'data-hint': id, 'data-panel': 'hint', role: 'note' } },
        h('b', { text: TEXT[id].title }), h('p', { text: TEXT[id].text }),
        h('div', { class: 'hint-foot' }, h('small', { text: `${this.at + 1} of ${ORDER.length}` }),
          last ? null : h('button', { class: 'btn btn-quiet', attrs: { 'data-hint-skip': '' }, onclick: () => { this.done(); this.render(shown); } }, 'Skip all'),
          h('button', { class: 'btn btn-cool', attrs: { 'data-hint-next': '' }, onclick: () => { this.next(); this.render(shown); } }, last ? 'Got it' : 'Next')),
        ), h('div', { class: 'hint-dot' }));
    }
    this.place();
  }

  /** Beside its target, never on it. */
  place(): void {
    const id = this.current;
    const box = this.el.firstElementChild as HTMLElement | null;
    const dot = this.el.lastElementChild as HTMLElement | null;
    const p = id ? this.target(id) : null;
    if (!box || !dot || !p) return;
    const W = window.innerWidth, H = window.innerHeight, w = box.offsetWidth, hh = box.offsetHeight;
    const gap = 34;
    const right = p.x + gap + w < W - 8;
    let x = right ? p.x + gap : p.x - gap - w;
    let y = p.y - hh / 2;
    if (!right && x < 8) { x = Math.max(8, Math.min(W - w - 8, p.x - w / 2)); y = p.y > H / 2 ? p.y - gap - hh : p.y + gap; }
    if (id === 'line' || id === 'ready') { x = Math.max(8, Math.min(W - w - 8, p.x - w / 2)); y = p.y > H / 2 ? p.y - gap - hh : p.y + gap; }
    box.style.left = `${Math.round(x)}px`;
    box.style.top = `${Math.round(Math.max(8, Math.min(H - hh - 8, y)))}px`;
    dot.style.left = `${p.x}px`;
    dot.style.top = `${p.y}px`;
  }
}
