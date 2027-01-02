// Arranging the buttons on the glass: every one can be pulled to where the thumb wants it, and made larger or smaller. What is shown are the very
// buttons of a battle, with a frame over each that is pulled instead of pressed.

import { TOUCH } from '../../settings';
import type { Settings, SettingsBook, TouchId } from '../../settings';
import { h } from '../dom';
import { Pilot } from '../game/pilot';
import { PilotPanel } from '../game/pilotPanel';
import { boxes, overlaps, placeAt, putPlaces } from '../game/touchPlaces';
import type { Box } from '../game/touchPlaces';
import { demoBattle } from './demoBattle';

type Places = Partial<Record<TouchId, NonNullable<Settings['touch']['places'][TouchId]>>>;
const STEP = 0.1;

export interface Arranging { el: HTMLElement; /** The arrows move the chosen button a little. */ key(e: KeyboardEvent): void; /** The screen has another size now. */ resize(): void; close(): void }

export function arrange(settings: SettingsBook, done: () => void): Arranging {
  let places: Places = { ...settings.now.touch.places }, chosen: TouchId | null = null, gone: readonly TouchId[] = settings.now.touch.gone;
  const battle = demoBattle(), pilot = new Pilot(() => undefined, () => 0);
  pilot.begin(battle, 0);
  pilot.look(battle, 0);
  const panel = new PilotPanel(pilot, {
    eject: () => undefined, surge: () => undefined, auto: () => undefined, rim: () => settings.now.touch.rim, setRim: () => undefined, changed: () => undefined, seat: () => 0, battle: () => battle, touch: true,
    label: () => '', places: () => places, gone: () => [], back: () => undefined, danger: () => null, lesson: () => null,
  });
  const frames = h('div', { class: 'arrange-frames' }), say = h('p', { class: 'arrange-say', attrs: { role: 'status' } });
  const button = (id: string, text: string, label: string, run: () => void, cls = 'btn-quiet'): HTMLButtonElement => h('button', { class: `btn ${cls}`, attrs: { 'data-settings-do': id, 'aria-label': label }, onclick: run }, text);
  const less = button('smaller', '−', 'Smaller', () => size(-STEP)), more = button('larger', '+', 'Larger', () => size(STEP)), one = button('reset-one', 'Reset', 'Reset the place and size of this button', () => { if (chosen) { const next = { ...places }; delete next[chosen]; places = next; draw(); } });
  const off = button('take-off', 'Remove', 'Remove this button', () => { const c = chosen; if (c) { gone = gone.includes(c) ? gone.filter(q => q !== c) : [...gone, c]; draw(); } });
  const all = button('reset-all', 'Reset all', 'Put all buttons back where they were made, also removed ones', () => { places = {}; gone = []; draw(); });
  const bar = h('div', { class: 'arrange-bar panel' }, say, h('div', { class: 'arrange-btns' }, less, more, off, one, all), h('div', { class: 'arrange-btns' }, button('leave-arranging', 'Cancel', 'Cancel', done), button('keep', 'Done', 'Done', () => { settings.setPlaces(places, gone); done(); }, 'btn-warm')));
  const el = h('div', { class: 'arrange', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Arrange the buttons' } },
    h('div', { class: 'game-live flying', attrs: { inert: '' } }, panel.el), frames, bar);

  let now = new Map<TouchId, Box>();
  const draw = (): void => {
    panel.render(innerHeight < 520);
    putPlaces(panel.el, places);
    now = boxes(panel.el);
    // (Removed ones stay here as shadows, so that they can be brought back. In a battle nothing of them is left.)
    panel.el.dataset.ghost = gone.join(' ');
    const over = overlaps(new Map([...now].filter(([id]) => !gone.includes(id)))), list = [...now].sort(([, a], [, b]) => b.w * b.h - a.w * a.h);
    // (The same frames every time: a finger holds on to one. Small ones lie over large ones.)
    for (const [id, b] of list) {
      const f = frames.querySelector<HTMLElement>(`[data-frame="${id}"]`) ?? frames.appendChild(h('button', { class: 'arrange-frame', attrs: { 'data-frame': id, 'aria-label': TOUCH[id].name }, onclick: () => { chosen = id; draw(); } }));
      f.style.cssText = `left:${b.x - b.w / 2}px;top:${b.y - b.h / 2}px;width:${b.w}px;height:${b.h}px;z-index:${list.findIndex(([q]) => q === id) + 1}`;
      f.classList.toggle('on', id === chosen);
      f.classList.toggle('over', over.has(id));
      f.classList.toggle('gone', gone.includes(id));
      f.setAttribute('aria-pressed', String(id === chosen));
    }
    for (const f of frames.querySelectorAll<HTMLElement>('[data-frame]')) f.hidden = !now.has(f.dataset.frame as TouchId);
    const s = chosen ? places[chosen]?.s ?? 1 : 1;
    say.textContent = !chosen ? 'Pull a button to where you want it. Tap one to change its size or remove it.' : gone.includes(chosen) ? `${TOUCH[chosen].name}: removed. It is not there in a battle.` : `${TOUCH[chosen].name}, ${Math.round(s * 100)}%${over.has(chosen) ? '. It lies on another button.' : ''}`;
    say.classList.toggle('warn', chosen !== null && over.has(chosen));
    less.disabled = !chosen || s <= TOUCH[chosen].least + 0.001; more.disabled = !chosen || s >= TOUCH[chosen].most - 0.001;
    const taken = chosen !== null && gone.includes(chosen);
    off.disabled = !chosen; off.textContent = taken ? 'Bring back' : 'Remove'; off.setAttribute('aria-label', taken ? 'Bring this button back' : 'Remove this button');
    one.disabled = !chosen || !places[chosen]; all.disabled = Object.keys(places).length === 0 && gone.length === 0;
  };
  const size = (by: number): void => {
    const b = chosen && now.get(chosen);
    if (!chosen || !b) return;
    const s = Math.round(Math.max(TOUCH[chosen].least, Math.min(TOUCH[chosen].most, (places[chosen]?.s ?? 1) + by)) * 100) / 100;
    places = { ...places, [chosen]: placeAt(b.x, b.y, s, innerWidth, innerHeight) };
    draw();
  };

  let pull: { id: TouchId; finger: number; dx: number; dy: number; x: number; y: number; moved: boolean } | null = null;
  frames.addEventListener('pointerdown', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-frame]')?.dataset.frame as TouchId | undefined, b = id && now.get(id);
    if (!id || !b || pull || e.button > 0) return;
    e.preventDefault();
    pull = { id, finger: e.pointerId, dx: e.clientX - b.x, dy: e.clientY - b.y, x: e.clientX, y: e.clientY, moved: false };
    try { frames.setPointerCapture(e.pointerId); } catch { /* the pointer of a controller */ }
    chosen = id;
    draw();
  });
  const move = (e: PointerEvent): void => {
    if (pull?.finger !== e.pointerId) return;
    // (A tap is no pull: a finger trembles.)
    if (!pull.moved && Math.hypot(e.clientX - pull.x, e.clientY - pull.y) < 6) return;
    pull.moved = true;
    places = { ...places, [pull.id]: placeAt(Math.max(0, Math.min(innerWidth, e.clientX - pull.dx)), Math.max(0, Math.min(innerHeight, e.clientY - pull.dy)), places[pull.id]?.s ?? 1, innerWidth, innerHeight) };
    draw();
  };
  const up = (e: PointerEvent): void => { if (pull?.finger === e.pointerId) pull = null; };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  el.addEventListener('touchmove', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  const key = (e: KeyboardEvent): void => {
    const b = chosen && now.get(chosen), by = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key];
    if (!chosen || !b || !by) return;
    e.preventDefault();
    places = { ...places, [chosen]: placeAt(b.x + by[0]!, b.y + by[1]!, places[chosen]?.s ?? 1, innerWidth, innerHeight) };
    draw();
  };
  requestAnimationFrame(draw);
  return { el, key, resize: draw, close: (): void => { panel.dispose(); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); el.remove(); } };
}
