// The settings: sound, the buttons on the glass, the keys, the controller. A dialog over whatever screen there is, from the start menu and from the menus of
// the game. Everything counts at once and is kept at once (src/settings), so there is no button to save.

import type { AppController } from '../../app/controller';
import { KEYS, KEYS_MOST, KEY_ACTIONS, PAD, PAD_ACTIONS, SOUNDS, SOUND_GROUPS, buttonName, keyName, mayBind } from '../../settings';
import type { KeyAction, PadAction, Part, SoundGroup } from '../../settings';
import { confirmOpen } from '../confirmDialog';
import type { Child } from '../dom';
import { h, morph } from '../dom';
import { fullScreenButton } from '../fullScreenButton';
import { sound } from '../game/sound';
import { icon } from '../icons';
import { padUse } from '../pad/inUse';
import { nextButton, padName } from '../pad/reader';
import { reportButton } from '../reportButton';
import { statsView } from '../statsView';
import type { Arranging } from './arrange';
import { arrange } from './arrange';
import './settings.css';

const TABS = { sound: 'Sound', touch: 'Touch', keys: 'Keyboard', pad: 'Controller', stats: 'Statistics' } as const;
type Tab = keyof typeof TABS;
type Asks = { t: 'keys'; action: KeyAction; slot: number } | { t: 'pad'; action: PadAction; slot: number } | null;
const pct = (v: number): string => `${Math.round(v * 100)}%`;
const names = (list: readonly string[]): string => list.join(' and ');

export function settingsPanel(ctrl: AppController): { el: HTMLElement; update(): void } {
  const el = h('div', { class: 'settings-host' }), book = ctrl.settings, coarse = matchMedia('(pointer: coarse)').matches;
  let tab: Tab = 'sound', box: HTMLElement | null = null, veil: HTMLElement | null = null, returnTo: HTMLElement | null = null, asks: Asks = null, said = '', arranging: Arranging | null = null, drawn = 0;

  // ---------------------------------------------------------------- choosing a key or a button

  const ask = (a: Asks): void => {
    const same = asks && a && asks.t === a.t && asks.action === a.action && asks.slot === a.slot;
    asks = same ? null : a;
    said = '';
    nextButton(asks?.t === 'pad' ? (n): void => { const q = asks as Extract<Asks, { t: 'pad' }>; asks = null; took(book.setButton(q.action, q.slot, n).map(x => PAD[x].name)); } : null);
    update();
  };
  const took = (lost: readonly string[]): void => { said = lost.length ? `Taken from: ${names(lost)}.` : ''; update(); };

  const cell = (t: 'keys' | 'pad', action: KeyAction | PadAction, slot: number, text: string | null, name: string): HTMLElement => {
    const on = asks?.t === t && asks.action === action && asks.slot === slot;
    return h('span', { class: 'bind-cell' },
      h('button', { class: `bind${on ? ' asks' : ''}${text === null ? ' none' : ''}`, attrs: { 'data-bind': `${t}:${action}:${slot}`, 'aria-label': `${name}, ${slot === 0 ? 'first' : 'second'} ${t === 'keys' ? 'key' : 'button'}: ${text ?? 'none'}`, 'aria-pressed': String(on) }, onclick: () => ask({ t, action, slot } as Asks) },
        on ? (t === 'keys' ? 'Press a key' : 'Press a button') : text ?? '+'),
      text !== null && !on ? h('button', { class: 'x bind-off', attrs: { 'aria-label': `Take ${text} away from ${name}`, 'data-unbind': `${t}:${action}:${slot}` }, onclick: () => { asks = null; nextButton(null); said = ''; if (t === 'keys') book.setKey(action as KeyAction, slot, null); else book.setButton(action as PadAction, slot, null); } }, icon('cross')) : null);
  };
  const rows = <A extends string>(t: 'keys' | 'pad', list: readonly A[], name: (a: A) => string, have: (a: A) => readonly string[]): HTMLElement => h('ul', { class: 'binds' }, list.map(a => {
    const now = have(a), most = Math.min(KEYS_MOST, now.length + 1);
    return h('li', { class: now.length ? '' : 'missing' }, h('span', { class: 'bind-name', text: name(a) }), Array.from({ length: KEYS_MOST }, (_, i) => (i < most ? cell(t, a as never, i, now[i] ?? null, name(a)) : h('span', { class: 'bind-cell' }))));
  }));
  const reset = (part: Part, text: string): HTMLElement => h('button', { class: 'btn btn-quiet', disabled: !book.changed(part), attrs: { 'data-settings-do': `reset-${part}` }, onclick: () => { asks = null; nextButton(null); said = ''; book.reset(part); } }, text);
  const note = (): Child => h('p', { class: 'hint settings-said', attrs: { role: 'status' }, text: said });

  // ---------------------------------------------------------------- the pages

  const slider = (g: SoundGroup): HTMLElement => h('label', { class: `level-row${g === 'all' ? ' main' : ''}` }, h('span', { class: 'level-name', text: SOUNDS[g].name }),
    h('input', {
      type: 'range', class: 'level', value: String(Math.round(book.now.sound[g] * 100)), attrs: { min: '0', max: '100', step: '5', 'data-sound': g, 'aria-label': `Volume: ${SOUNDS[g].name}` },
      oninput: (e) => { if (sound.muted) sound.mute(false); book.setSound(g, Number((e.currentTarget as HTMLInputElement).value) / 100); },
      // Let go: what it sounds like now.
      onchange: () => sound.sample(g),
    }), h('output', { class: 'level-pct', text: pct(book.now.sound[g]) }));

  const pages: Record<Tab, () => Child> = {
    sound: () => [
      h('button', { class: `btn ${sound.muted ? 'btn-quiet' : 'btn-cool'} settings-mute`, attrs: { 'data-settings-do': 'mute', 'aria-pressed': String(!sound.muted) }, onclick: () => { sound.mute(!sound.muted); sound.ui('order'); update(); } }, icon(sound.muted ? 'muted' : 'sound'), h('span', { text: sound.muted ? 'Sound is off on this device' : 'Sound is on' })),
      h('div', { class: `levels${sound.muted ? ' muted' : ''}` }, SOUND_GROUPS.map(slider)),
      h('div', { class: 'settings-foot' }, reset('sound', 'Reset the volumes')),
    ],
    touch: () => [
      coarse ? h('p', { text: 'Put the buttons of a battle where your thumbs are, make them as large as you like, and remove those you never use.' }) : h('p', { text: 'On a phone or a tablet you can move the buttons of a battle, change their size, and remove some. Open the settings there.' }),
      coarse ? h('button', { class: 'btn btn-warm', attrs: { 'data-settings-do': 'arrange' }, onclick: () => startArranging() }, 'Arrange the buttons') : null,
      h('button', { class: `switch-row${book.now.touch.rim ? ' on' : ''}`, attrs: { 'data-settings-do': 'rim', 'aria-pressed': String(book.now.touch.rim) }, onclick: () => book.setRim(!book.now.touch.rim) },
        h('span', null, h('b', { text: 'The aiming ring fires at its rim' }), h('small', { text: 'Pull it all the way out to fire with the thumb that aims.' })), h('span', { class: 'onoff', text: book.now.touch.rim ? 'On' : 'Off' })),
      h('div', { class: 'settings-foot' }, reset('touch', 'Put all buttons back'), fullScreenButton(ctrl)),
    ],
    keys: () => [
      h('p', { class: 'hint', text: 'Choose a key and press another one. 1 to 9 choose guns, and materials while building.' }),
      rows('keys', KEY_ACTIONS, a => KEYS[a].name, a => book.now.keys[a].map(keyName)), note(),
      book.surgeHidden ? h('p', { class: 'hint settings-said', text: `In a mission ${keyName(book.now.keys.surge[0]!)} means Try again, so the overcharge needs another key for missions.` }) : null,
      h('div', { class: 'settings-foot' }, reset('keys', 'Reset the keys')),
    ],
    pad: () => {
      const on = padName(), shapes = padUse.shapes;
      return [
        h('p', { attrs: { 'data-pad': on ?? '' } }, h('b', { text: on ? 'A controller is connected.' : 'No controller yet.' }), ` ${on ? 'The left stick drives, the right stick aims. In menus and while building, the left stick is a pointer.' : 'Connect one and press any button on it.'}`),
        rows('pad', PAD_ACTIONS, a => PAD[a].name, a => book.now.pad[a].map(b => buttonName(b, shapes))), note(),
        h('p', { class: 'hint', text: `The ${buttonName(9, shapes)} button opens the menu. Outside of battles ${buttonName(0, shapes)} presses, ${buttonName(1, shapes)} goes back, and the D-pad jumps from button to button.` }),
        h('div', { class: 'settings-foot' }, reset('pad', 'Reset the buttons')),
      ];
    },
    stats: () => {
      const { days } = ctrl, set = (on: boolean): void => { days?.set(on); ctrl.visit?.switched(); update(); };
      return [
        statsView(ctrl.stats, ctrl.campaign.cogs),
        days ? h('button', { class: `switch-row${days.on ? ' on' : ''}`, attrs: { 'data-settings-do': 'days', 'aria-pressed': String(days.on) }, onclick: () => set(!days.on) },
          h('span', null, h('b', { text: 'Count me, without my name' }), h('small', { text: 'Tells the maker of the game how much and how well it is played: sums of the day, and a short note about each visit, such as the kind of device and how long you played. Nothing in it says who you are. For this device.' })), h('span', { class: 'onoff', text: days.on ? 'On' : 'Off' })) : null,
      ];
    },
  };

  const startArranging = (): void => {
    arranging = arrange(book, () => { arranging?.close(); arranging = null; update(); });
    el.append(arranging.el);
    arranging.el.querySelector<HTMLElement>('[data-settings-do="keep"]')?.focus({ preventScroll: true });
  };

  // ---------------------------------------------------------------- the dialog

  const choose = (t: Tab): void => { tab = t; asks = null; said = ''; nextButton(null); update(); box?.querySelector('.settings-page')?.scrollTo(0, 0); };
  const close = (): void => ctrl.closeSettings();
  const onKey = (e: KeyboardEvent): void => {
    if (!box || confirmOpen()) return;
    if (asks?.t === 'keys') {
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      if (e.key === 'Escape') { ask(null); return; }
      if (!mayBind(e.code)) { said = 'This key cannot be used here. Press another one, or Esc.'; update(); return; }
      const q = asks;
      asks = null;
      took(book.setKey(q.action, q.slot, e.code).map(a => KEYS[a].name));
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (asks) ask(null); else if (arranging) { arranging.close(); arranging = null; } else close(); return; }
    const within = arranging?.el ?? box;
    if (e.key === 'Tab') {
      const order = [...within.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input')].filter(b => b.offsetParent !== null), at = order.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      order[at < 0 ? 0 : (at + (e.shiftKey ? order.length - 1 : 1)) % order.length]?.focus();
    }
    arranging?.key(e);
    // (Keys pressed here are never for the game behind it.)
    if (!within.contains(document.activeElement)) within.focus({ preventScroll: true });
    e.stopPropagation();
  };
  const resized = (): void => { arranging?.resize(); };

  const shell = (): HTMLElement => h('section', { class: 'settings-box panel', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'settings-title', tabindex: '-1', 'data-tab': tab } },
    h('div', { class: 'settings-head' }, h('b', { id: 'settings-title', text: 'Settings' }), reportButton(ctrl), h('button', { class: 'x', attrs: { 'aria-label': 'Close', 'data-settings-do': 'close' }, onclick: close }, icon('cross'))),
    h('div', { class: 'settings-tabs', attrs: { role: 'tablist', 'aria-label': 'Settings' } }, (Object.keys(TABS) as Tab[]).map(t => h('button', { class: t === tab ? 'on' : '', attrs: { role: 'tab', 'aria-selected': String(t === tab), 'data-settings-tab': t }, onclick: () => choose(t) }, TABS[t]))),
    h('div', { class: 'settings-page', attrs: { role: 'tabpanel', 'data-keep': `settings-${tab}:${++drawn}` } }, pages[tab]()),
    h('p', { class: 'hint settings-where', hidden: tab === 'stats', text: ctrl.accounts?.uid != null ? 'Kept in your account, for all your devices.' : ctrl.accounts ? 'Kept on this device. Sign in to have them on all your devices.' : 'Kept on this device.' }));

  const open = (): void => {
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    tab = padUse.on ? 'pad' : tab;
    box = shell();
    let downOnVeil = false;
    const v = h('div', { class: 'veil settings-veil', onclick: (e) => { if (e.target === v && downOnVeil) close(); downOnVeil = false; } }, box);
    v.addEventListener('pointerdown', (e) => { downOnVeil = e.target === v; });
    veil = v;
    el.replaceChildren(v);
    document.addEventListener('keydown', onKey, true);
    addEventListener('resize', resized);
    box.focus({ preventScroll: true });
  };
  const shut = (): void => {
    document.removeEventListener('keydown', onKey, true);
    removeEventListener('resize', resized);
    arranging?.close();
    veil?.remove();
    asks = arranging = null;
    nextButton(null);
    const back = returnTo;
    veil = box = returnTo = null;
    said = '';
    if (back?.isConnected) back.focus({ preventScroll: true });
  };

  const update = (): void => {
    if (!ctrl.state.settingsOpen) { if (box) shut(); return; }
    if (!box) { open(); return; }
    morph(box, shell());
    // (A slider keeps its own value: only one that somebody else has moved is set.)
    for (const r of box.querySelectorAll<HTMLInputElement>('[data-sound]')) { const v = String(Math.round(book.now.sound[r.dataset.sound as SoundGroup] * 100)); if (r.value !== v) r.value = v; }
  };
  // (A controller that is connected, or taken up, while its page is open.)
  addEventListener('gamepadconnected', () => setTimeout(update, 50));
  addEventListener('gamepaddisconnected', () => setTimeout(update, 50));
  return { el, update };
}
