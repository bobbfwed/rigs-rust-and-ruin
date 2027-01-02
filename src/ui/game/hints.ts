// First-time help: a few short hints, each pointing at the thing it speaks of. Shown once per device.

import { ownStorage } from '../../session/store';
import { h } from '../dom';
import { HINTS } from '../lines';

const KEY = 'rrr.hints', TIPS = 'rrr.tips';
export type HintId = 'goal' | 'beam' | 'triangle' | 'go' | 'aim' | 'line' | 'ready' | TipId;
/** Not part of the row: each comes once, at the moment it is of use. */
export type TipId = 'flag' | 'join' | 'lift' | 'part';
const ALL_TIPS: readonly TipId[] = ['flag', 'join', 'lift'];
/** This one does not wait for the end of the row: what it speaks of has just been put there. */
const AT_ONCE: TipId = 'flag';
const TEXT: Record<HintId | 'readyLive', { title: string; text: string }> = HINTS;
/** The one hint of the campaign: how a part gets onto a rig. Kept by itself, so that a first match still has all of its own. */
const PART = 'rrr.hint-part';
const ORDER: readonly HintId[] = ['goal', 'beam', 'triangle', 'go', 'aim', 'line', 'ready'];

export class Hints {
  private at: number;
  readonly el = h('div', { class: 'hint-host' });

  /** What there is nothing of in live rounds. */
  skip: readonly HintId[] = [];
  live = false;
  /** Which tips would be of use right now. One at a time, and only when the row of the first hints is at its last one or over. */
  offer: readonly TipId[] = [];
  private readonly told = new Set<TipId>();
  /** In a mission nothing explains what to do: only the one tip about parts, if anything. */
  mission = false;

  constructor(private readonly target: (id: HintId) => { x: number; y: number } | null) {
    let seen = true;
    try { seen = ownStorage()!.getItem(KEY) !== null; } catch { /* no storage: do not show them every time */ }
    this.at = seen ? ORDER.length : 0;
    let told: string = ALL_TIPS.join();
    try { told = ownStorage()!.getItem(TIPS) ?? ''; } catch { /* as above */ }
    for (const t of ALL_TIPS) if (told.split(',').includes(t)) this.told.add(t);
    try { if (ownStorage()!.getItem(PART) !== null) this.told.add('part'); } catch { this.told.add('part'); }
  }

  private get tip(): TipId | null { return this.offer.find(t => !this.told.has(t) && (t === AT_ONCE || this.at >= ORDER.length - 1)) ?? null; }
  get current(): HintId | null { return this.mission ? this.offer.find(t => t === 'part' && !this.told.has(t)) ?? null : this.tip ?? ORDER[this.at] ?? null; }

  /** The player has just done what a hint speaks of: on to the next one. */
  did(id: HintId): void { if (id === 'part') this.toldPart(); else if (id === 'join' || id === 'lift' || id === 'flag') this.tell(id); else if (ORDER[this.at] === id) this.next(); }

  private toldPart(): void { if (this.told.has('part')) return; this.told.add('part'); try { ownStorage()!.setItem(PART, '1'); } catch { /* fine */ } }

  next(): void { if (this.mission) { this.toldPart(); return; } const t = this.tip; if (t) { this.tell(t); return; } this.at++; if (this.at >= ORDER.length) this.done(); }
  private tell(...ids: TipId[]): void {
    if (ids.every(t => this.told.has(t))) return;
    for (const t of ids) this.told.add(t);
    try { ownStorage()!.setItem(TIPS, ALL_TIPS.filter(t => this.told.has(t)).join()); } catch { /* fine */ }
  }
  private done(): void { this.at = ORDER.length; try { ownStorage()!.setItem(KEY, '1'); } catch { /* fine */ } }
  /** "Skip all": the tips, too. */
  private skipAll(): void { this.done(); this.tell(...ALL_TIPS); }
  /** From the help panel: show them again. */
  again(): void { this.at = 0; this.told.clear(); try { ownStorage()!.removeItem(KEY); ownStorage()!.removeItem(TIPS); ownStorage()!.removeItem(PART); } catch { /* fine */ } }

  render(shown: boolean): void {
    while (ORDER[this.at] && this.skip.includes(ORDER[this.at]!)) this.at++;
    const id = shown ? this.current : null;
    const old = this.el.firstElementChild as HTMLElement | null;
    if (!id) { if (old) this.el.replaceChildren(); return; }
    if (old?.dataset.hint !== id) {
      const tip = this.mission || this.tip !== null, last = tip || this.at === ORDER.length - 1, all = ORDER.filter(o => !this.skip.includes(o)), words = TEXT[id === 'ready' && this.live ? 'readyLive' : id];
      this.el.replaceChildren(h('div', { class: 'hint-box panel', attrs: { 'data-hint': id, 'data-panel': 'hint', role: 'note' } },
        h('b', { text: words.title }), h('p', { text: words.text }),
        h('div', { class: 'hint-foot' }, tip ? h('small') : h('small', { text: `${all.indexOf(id) + 1} of ${all.length}` }),
          last ? null : h('button', { class: 'btn btn-quiet', attrs: { 'data-hint-skip': '' }, onclick: () => { this.skipAll(); this.render(shown); } }, 'Skip all'),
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
    // (Beside the shop, which has to stay in view.)
    if (id === 'part') { if (p.x < W / 2) x = p.x + 170; else { x = W - w - 8; y = p.y + gap + 8; } }
    if (!right && x < 8) { x = Math.max(8, Math.min(W - w - 8, p.x - w / 2)); y = p.y > H / 2 ? p.y - gap - hh : p.y + gap; }
    if (id === 'line' || id === 'ready' || id === 'lift' || id === 'go') { x = Math.max(8, Math.min(W - w - 8, p.x - w / 2)); y = p.y > H / 2 ? p.y - gap - hh : p.y + gap; }
    box.style.left = `${Math.round(x)}px`;
    box.style.top = `${Math.round(Math.max(8, Math.min(H - hh - 8, y)))}px`;
    dot.style.left = `${p.x}px`;
    dot.style.top = `${p.y}px`;
  }
}
