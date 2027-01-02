// Asks the browser for the controllers while there is one, and gives what they say to the battle, or to the pointer for everything else.

import type { AppController } from '../../app/controller';
import { confirmOpen } from '../confirmDialog';
import { runningGame } from '../game/screen';
import { padUse } from './inUse';
import { PadPointer } from './pointer';
import type { RawPad } from './state';
import { PadState } from './state';
import './pad.css';
import { PAD_MENU } from '../../settings';

/** Somebody waits for the next button (the settings): it goes there and means nothing else. */
let wanted: ((button: number) => void) | null = null;
export const nextButton = (fn: ((button: number) => void) | null): void => { wanted = fn; };
/** The name of the controller that is connected, or null. */
let name: string | null = null;
export const padName = (): string | null => name;

export function startPads(ctrl: AppController, root: HTMLElement): void {
  if (typeof navigator.getGamepads !== 'function') return;
  const state = new PadState();
  const key = (k: string): void => { const on = document.activeElement ?? document.body; on.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true })); };
  const click = (selector: string): boolean => { const b = document.querySelector<HTMLButtonElement>(selector); if (!b || b.disabled) return false; b.click(); return true; };
  const inDialog = (): boolean => confirmOpen() || ctrl.state.settingsOpen || ctrl.state.reportOpen || ctrl.state.accountOpen || ctrl.state.linkBox !== null;
  const pointer = new PadPointer({
    back: (): void => {
      if (confirmOpen() || ctrl.state.accountOpen) key('Escape'); else if (ctrl.state.linkBox) ctrl.dismissLinkBox(); else if (ctrl.state.reportOpen) ctrl.closeReport(); else if (ctrl.state.settingsOpen) { if (!click('[data-settings-do="leave-arranging"]')) ctrl.closeSettings(); } else if (ctrl.screen === 'game') key('Escape'); else if (ctrl.screen !== 'lobby') ctrl.goBack();
    },
    remove: (): void => { if (ctrl.screen === 'game' && !inDialog()) key('Delete'); },
    go: (): void => { if (!inDialog()) void (click('[data-sheet="try"] .btn-warm') || click('[data-do="ready"]')); },
    undo: (): void => { if (!inDialog()) click('[data-do="undo"]'); },
    redo: (): void => { if (!inDialog()) click('[data-do="redo"]'); },
    view: (dx, dy, zoom, on): boolean => !inDialog() && runningGame()?.padView(dx, dy, zoom, on) === true,
  });
  root.append(pointer.el);

  let running = false, last = 0, mine = -1, fights = false;
  const use = (on: boolean): void => {
    if (padUse.on === on && padUse.shapes === state.shapes) return;
    padUse.on = on; padUse.shapes = state.shapes;
    document.documentElement.classList.toggle('by-pad', on);
    if (!on) { state.settle(); runningGame()?.padFrame(null, 0); pointer.hide(); fights = false; }
    runningGame()?.padChanged();
  };
  // (A real mouse, finger or key: the page belongs to that again. What the pointer sends itself is not trusted.)
  for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) window.addEventListener(type, (e) => { if (e.isTrusted && (type !== 'pointermove' || Math.abs((e as PointerEvent).movementX) + Math.abs((e as PointerEvent).movementY) > 2)) use(false); }, { capture: true, passive: true });

  /** The one that is being used: the last with anything pressed. */
  const pick = (): RawPad | null => {
    const all = [...navigator.getGamepads()].filter((p): p is Gamepad => p !== null && p.connected && p.buttons.length >= 6).sort((a, b) => Number(b.mapping === 'standard') - Number(a.mapping === 'standard'));
    const busy = all.find(p => p.index !== mine && p.buttons.some(b => b.pressed)), now = busy ?? all.find(p => p.index === mine) ?? all[0] ?? null;
    if (now && now.index !== mine) { mine = now.index; state.clear(); state.take(now); state.renew(); state.settle(); }
    return now;
  };
  const frame = (now: number): void => {
    const p = pick(), ms = Math.min(50, now - last);
    last = now;
    name = p?.id ?? null;
    if (!p) { running = false; mine = -1; state.clear(); use(false); return; }
    requestAnimationFrame(frame);
    if (document.hidden || !document.hasFocus()) { if (padUse.on) { state.take(p); state.renew(); runningGame()?.padFrame(null, 0); } return; }
    if (state.take(p)) use(true);
    if (!padUse.on) return;
    if (wanted) { const n = state.news; if (n !== null) { const fn = wanted; wanted = null; state.renew(); fn(n); } return; }
    if (state.pressed(PAD_MENU)) {
      if (ctrl.state.reportOpen) ctrl.closeReport(); else if (ctrl.state.settingsOpen) ctrl.closeSettings(); else if (!inDialog()) { if (ctrl.screen === 'game') runningGame()?.padMenu(); else ctrl.openSettings(); }
      state.renew();
      return;
    }
    const was = fights;
    fights = !inDialog() && runningGame()?.padFrame(state, ms) === true;
    if (inDialog()) runningGame()?.padFrame(null, 0);
    // (The press that began the battle, or closed it, is no shot and no click.)
    if (fights !== was) { state.renew(); if (fights) pointer.hide(); }
    if (!fights) pointer.frame(state, ms, now);
  };
  const begin = (): void => { if (running) return; running = true; last = performance.now(); requestAnimationFrame(frame); };
  window.addEventListener('gamepadconnected', begin);
  // (One that was there before the page is told only once it is used; some browsers give it at once.)
  if ([...navigator.getGamepads()].some(p => p !== null)) begin();
}
