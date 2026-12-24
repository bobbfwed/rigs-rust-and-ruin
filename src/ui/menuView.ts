// The start menu. Built once; `update` refreshes only the parts that change, so the name field and the
// code boxes keep their focus and text while typing.

import type { AppController } from '../app/controller';
import { h } from './dom';
import { icon, mark } from './icons';
import { soundRow } from './soundRow';
import { messageStrip } from './common';
import { versionTag } from './version';

export interface View {
  el: HTMLElement;
  update(): void;
  /** Called once the element is in the page. */
  mounted?(): void;
}

export function menuView(ctrl: AppController, version: string): View {
  const nameInput = h('input', {
    class: 'name-input', type: 'text', value: ctrl.state.name, placeholder: 'Your name', id: 'name',
    attrs: { maxlength: '20', autocomplete: 'nickname', enterkeyhint: 'done', spellcheck: 'false' },
    oninput: () => { ctrl.setName(nameInput.value); },
    // The keyboard's "done" key closes the keyboard.
    onkeydown: (e) => { if (e.key === 'Enter') nameInput.blur(); },
  });

  const soloBtn = h('button', { class: 'btn btn-warm big', attrs: { 'data-menu': 'solo' }, onclick: () => { void ctrl.solo(); } },
    icon('bot'), 'Play solo', h('span', { class: 'sub', text: 'against bots' }));
  const hostBtn = h('button', { class: 'btn btn-quiet big', attrs: { 'data-menu': 'host' }, onclick: () => { void ctrl.host(); } },
    icon('host'), 'Host a game', h('span', { class: 'sub', text: 'get a room code' }));

  // One real input drawn as five boxes.
  const boxes = [0, 1, 2, 3, 4].map(() => h('span', { class: 'box' }));
  const drawBoxes = (): void => {
    const v = codeInput.value;
    boxes.forEach((b, i) => {
      b.textContent = v[i] ?? '';
      b.classList.toggle('cur', document.activeElement === codeInput && i === Math.min(v.length, 4));
    });
  };
  const codeInput: HTMLInputElement = h('input', {
    class: 'code-input', type: 'text', value: ctrl.state.joinCode,
    attrs: { 'aria-label': 'Room code, 5 letters', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go' },
    oninput: () => {
      const cleaned = ctrl.setJoinCode(codeInput.value);
      if (codeInput.value !== cleaned) codeInput.value = cleaned;
      drawBoxes();
      if (cleaned.length === 5) joinBtn.focus();
    },
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); void ctrl.join(); } },
    onfocus: () => drawBoxes(),
    onblur: () => drawBoxes(),
  });
  const joinBtn = h('button', { class: 'btn btn-quiet', attrs: { 'data-menu': 'join' }, onclick: () => { void ctrl.join(); } }, 'Join');
  drawBoxes();

  const messages = h('div', { class: 'messages' });
  const install = h('div', { class: 'install-slot' });
  const el = h('main', { class: 'screen menu' },
    h('div', { class: 'menu-title' }, mark('mark big-mark'), h('h1', { text: 'Rigs, Rust, and Ruin' }), versionTag(version)),
    h('div', { class: 'menu-box' },
      h('label', { class: 'field', attrs: { for: 'name' } }, h('span', { class: 'label', text: 'Your name' }), nameInput),
      messages,
      h('div', { class: 'menu-buttons' }, soloBtn, hostBtn),
      h('div', { class: 'field' },
        h('span', { class: 'label', text: 'Join with a room code' }),
        h('div', { class: 'join' }, h('label', { class: 'code' }, boxes, codeInput), joinBtn)),
      install,
      soundRow(),
      h('p', { class: 'foot' }, h('a', { text: 'Network check', attrs: { href: './net-check.html' } }))));

  let lastInstall = '';
  const update = (): void => {
    const s = ctrl.state;
    for (const b of [hostBtn, joinBtn, soloBtn]) b.disabled = s.busy !== null;
    const strip = messageStrip(ctrl);
    messages.replaceChildren(...(strip ? [strip] : []));
    if (codeInput.value !== s.joinCode && document.activeElement !== codeInput) { codeInput.value = s.joinCode; drawBoxes(); }
    if (s.error && s.focus === 'name' && nameInput.value.trim() === '') nameInput.focus();
    const key = `${s.installAvailable}|${s.installNote ?? ''}`;
    if (key === lastInstall) return;
    lastInstall = key;
    const hide = h('button', { class: 'x', attrs: { 'aria-label': 'Hide the install hint' }, onclick: () => ctrl.dismissInstall() }, icon('cross'));
    install.replaceChildren(...(s.installAvailable
      ? [h('div', { class: 'install' }, h('button', { class: 'btn btn-quiet', onclick: () => ctrl.install() }, icon('install'), 'Install the app'), hide)]
      // Browsers without an install button (Safari on iPhone, Firefox on Android): say how.
      : s.installNote ? [h('div', { class: 'install' }, icon('install'), h('span', { text: s.installNote }), hide)] : []));
  };

  return {
    el, update,
    mounted(): void {
      if (ctrl.state.focus === 'name') nameInput.focus();
      else if (ctrl.state.focus === 'join') joinBtn.focus();
    },
  };
}
