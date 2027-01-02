// The pictures behind the start menu: some panels, each with a drawn moment of a battle that moves about slowly; every few seconds one of them
// changes. Only `transform` and `opacity` are animated, which costs a phone next to nothing. Pictures are fetched one after the other, once the menu stands there,
// and until then, or without them, there is the sky.

import { h } from './dom';
import type { ArtPicture } from './menuArt/list';
import { SPARE, cut, drift, fit, panelsFor } from './panels';
import type { Panel } from './panels';
import './backdrop.css';

/** One of the panels changes this often. */
const TURN_MS = 4200;
/** A picture takes so long to go from one side to the other. (Longer than it is ever shown.) */
const DRIFT_MS = 34_000;
const FADE_MS = 700;
/** The gap between two panels, and how uneven they are cut. */
const GUTTER = 12, ROUGH = 5;

interface Slot { el: HTMLElement; panel: Panel; box: { w: number; h: number; eyeX: number; eyeY: number }; now: HTMLElement | null; picture: number; since: number }

/** There and ready to be shown. (`decode` alone is not to be trusted: some browsers refuse it when they are short of memory, for a picture that they show without trouble.) */
const loaded = (img: HTMLImageElement): Promise<void> => img.decode().catch(() => new Promise<void>((ok, no) => { if (img.complete) { if (img.naturalWidth > 0) ok(); else no(new Error('no picture')); return; } img.onload = (): void => ok(); img.onerror = (): void => no(new Error('no picture')); }));

export interface Backdrop { el: HTMLElement; /** Whether it is to be seen: the start menu is on the screen. */ show(on: boolean): void }

/** Whether the menu has shown any of them since the page was opened; null: it was not there yet. (For the record of a visit: some phones have shown none.) */
export const artSeen: { now: boolean | null } = { now: null };

export function backdrop(all: readonly ArtPicture[], ratio = 1400 / 900): Backdrop {
  const el = h('div', { class: 'backdrop', attrs: { 'aria-hidden': 'true' }, hidden: true }), calm = matchMedia('(prefers-reduced-motion: reduce)');
  // (A phone that saves data, which many do together with their battery, gets four of them and not all: 400 kB once, which are kept. With none the menu looked broken.)
  const saves = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true, first = Math.floor(Math.random() * all.length);
  const art = saves ? all.map((_, i) => all[(first + i) % all.length]!).slice(0, 4) : all;
  let slots: Slot[] = [], on = false, missed = 0, timer = 0, sized = 0, size = '', deck: number[] = [], run = 0;
  const ready = new Map<number, Promise<HTMLImageElement>>();
  const load = (i: number): Promise<HTMLImageElement> => {
    let p = ready.get(i);
    if (!p) { const img = new Image(); img.decoding = 'async'; img.alt = ''; img.src = art[i]!.src; p = loaded(img).then(() => img); ready.set(i, p); p.catch(() => ready.delete(i)); }
    return p;
  };
  /** The next picture that no panel shows: all of them come before one comes again. */
  const draw = (): number => {
    const shown = new Set(slots.map(s => s.picture));
    for (let round = 0; round < 2; round++) {
      const i = deck.findIndex(q => !shown.has(q));
      if (i >= 0) return deck.splice(i, 1)[0]!;
      const more = art.map((_, k) => k);
      for (let k = more.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [more[k], more[j]] = [more[j]!, more[k]!]; }
      deck = [...deck, ...more];
    }
    return -1;
  };

  const cutPanels = (): void => {
    const W = innerWidth, H = innerHeight, want = panelsFor(W, H).slice(0, art.length);
    size = `${W}x${H}`;
    const old = slots;
    slots = want.map((panel, i): Slot => {
      const line = cut(panel, W, H, want.length > 1 ? GUTTER : 0, ROUGH, i * 977 + 5), xs = line.map(q => q[0]), ys = line.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, hh = Math.max(...ys) - y0;
      const slot = h('div', { class: 'art-panel', style: `left:${x0}px;top:${y0}px;width:${w}px;height:${hh}px;clip-path:polygon(${line.map(([x, y]) => `${(x - x0).toFixed(1)}px ${(y - y0).toFixed(1)}px`).join()})` });
      return { el: slot, panel, box: { w, h: hh, eyeX: panel.eye[0] * W - x0, eyeY: panel.eye[1] * H - y0 }, now: null, picture: old[i]?.picture ?? -1, since: old[i]?.since ?? -1 };
    });
    el.replaceChildren(...slots.map(s => s.el));
    // (What was shown stays, in its new cut.)
    for (const s of slots) if (s.picture >= 0) void put(s, s.picture, true);
  };

  /** Puts a picture into a panel, over the one that is there. */
  const put = async (s: Slot, i: number, atOnce = false): Promise<void> => {
    const mine = run, was = s.picture;
    s.picture = i;
    let img: HTMLImageElement;
    // (No network: the panel stays as it was, and it is tried again less and less often.)
    try { img = await load(i); missed = 0; } catch { if (s.picture === i) s.picture = was; missed++; return; }
    if (mine !== run || !s.el.isConnected || s.picture !== i) return;
    const a = art[i]!, f = fit(ratio, a.x, a.y, s.box.w, s.box.h, s.box.eyeX, s.box.eyeY, SPARE), before = s.now;
    const pic = h('div', { class: 'art', style: `left:${f.left}px;top:${f.top}px;width:${f.width}px;height:${f.height}px;background-image:url("${img.src}")` });
    s.el.append(pic);
    if (el.hidden) { artSeen.now = true; el.hidden = false; document.body.classList.add('with-art'); }
    s.now = pic;
    s.since = performance.now();
    if (!calm.matches) {
      const [from, to] = drift(s.box.w, s.box.h, Math.random(), Math.random(), Math.random());
      pic.style.transformOrigin = `${a.x * 100}% ${a.y * 100}%`;
      pic.animate([{ transform: from }, { transform: to }], { duration: DRIFT_MS, easing: 'linear', fill: 'both', direction: 'alternate', iterations: Infinity });
    }
    if (atOnce && !before) return;
    const done = pic.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-out' });
    done.onfinish = (): void => { for (const e of [...s.el.children]) if (e !== s.now && e !== pic) e.remove(); if (before && before !== s.now) before.remove(); };
  };

  const turn = (): void => {
    timer = 0;
    if (!on || document.hidden) return;
    // First the empty ones, then the one that has been there longest.
    const s = slots.find(q => q.picture < 0) ?? [...slots].sort((a, b) => a.since - b.since)[0], filled = slots.every(q => q.picture >= 0);
    if (s && !(filled && (calm.matches || art.length <= slots.length))) { const i = draw(); if (i >= 0) void put(s, i); }
    plan((filled ? TURN_MS : 260) * 2 ** Math.min(filled ? 8 : 5, missed));
  };
  const plan = (ms: number): void => { clearTimeout(timer); timer = window.setTimeout(turn, ms); };

  addEventListener('resize', () => { if (!on) return; clearTimeout(sized); sized = window.setTimeout(() => { if (on && size !== `${innerWidth}x${innerHeight}`) cutPanels(); }, 150); });
  document.addEventListener('visibilitychange', () => { if (on && !document.hidden && !timer) plan(600); });

  return {
    el,
    show(want: boolean): void {
      want &&= art.length > 0;
      if (want === on) return;
      on = want;
      if (on) artSeen.now ??= false;
      run++;
      // (Until the first picture is there, the sky.)
      el.hidden = true;
      document.body.classList.remove('with-art');
      // (Away from the menu nothing of it is kept but what the browser has in its own store.)
      if (!on) { clearTimeout(timer); timer = 0; el.replaceChildren(); slots = []; return; }
      cutPanels();
      plan(120);
    },
  };
}
