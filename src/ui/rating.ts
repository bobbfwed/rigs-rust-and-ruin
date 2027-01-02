// "Do you like the game?": once for each device, on the start menu, after real play (src/stats/visit.ts says when). Never over a game, and nothing waits for it.

import type { AppController } from '../app/controller';
import { h } from './dom';
import './report.css';

const MOUTHS = { 3: 'M7.5 14c1.2 2 2.7 3 4.5 3s3.3-1 4.5-3', 2: 'M8 15.500h8', 1: 'M7.5 17c1.2-2 2.7-3 4.5-3s3.3 1 4.5 3' } as const;
function face(n: 1 | 2 | 3): HTMLElement {
  const el = h('span', { style: 'display:flex' });
  el.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M9 9v1M15 9v1"/><path d="${MOUTHS[n]}"/></svg>`; // constant markup from this file
  return el;
}

/** `look` is asked whenever the start menu comes up: the question never pushes in while somebody is reading there. */
export function rating(ctrl: AppController): { el: HTMLElement; look(): void } {
  const el = h('div', { class: 'rating', hidden: true, attrs: { role: 'group', 'aria-label': 'Do you like the game?' } });
  const say = (n: 0 | 1 | 2 | 3): void => {
    ctrl.visit?.liked(n);
    if (n === 0) { el.hidden = true; return; }
    el.replaceChildren(h('span', { class: 'rating-words', text: 'Thank you.', attrs: { role: 'status' } }));
    setTimeout(() => { el.hidden = true; }, 2500);
  };
  const button = (n: 1 | 2 | 3, words: string): HTMLElement => h('button', { attrs: { 'data-like': String(n) }, onclick: () => say(n) }, face(n), words);
  return {
    el,
    look: (): void => {
      if (!el.hidden || ctrl.visit?.asks !== true) return;
      el.replaceChildren(h('span', { class: 'rating-words', text: 'Do you like the game?' }), button(3, 'Yes'), button(2, 'So-so'), button(1, 'No'), h('button', { class: 'later', attrs: { 'data-like': '0' }, onclick: () => say(0) }, 'Not now'));
      el.hidden = false;
    },
  };
}
