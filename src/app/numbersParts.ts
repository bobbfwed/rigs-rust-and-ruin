// Small things that the parts of numbers.html share.

import { h } from '../ui/dom';

/** The day so long ago, by the clock of UTC, as documents are named. */
export const dayAgo = (days: number): string => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

export function choice(name: string, options: readonly (readonly [string, string])[], now: string, chosen: (value: string) => void): HTMLElement {
  const s = h('select', { attrs: { 'aria-label': name }, onchange: () => chosen(s.value) }, options.map(([value, text]) => h('option', { text, attrs: { value } })));
  s.value = now;
  return s;
}

/** A button for what cannot be undone: it asks once more, in its own words, and says how it went. */
export function sureButton(text: string, question: string, run: (say: (text: string) => void) => Promise<void>): HTMLButtonElement {
  let asked = false;
  const b = h('button', { class: 'plain', text, onclick: () => {
    if (!asked) { asked = true; b.textContent = question; b.classList.add('danger'); setTimeout(() => { if (asked) { asked = false; b.textContent = text; b.classList.remove('danger'); } }, 5000); return; }
    asked = false;
    b.disabled = true;
    b.classList.remove('danger');
    run((t) => { b.textContent = t; }).then(() => { b.disabled = false; }, (e: unknown) => { b.disabled = false; b.textContent = `That did not work (${e instanceof Error ? e.message : String(e)})`; });
  } });
  return b;
}
