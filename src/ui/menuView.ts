// The start menu. Built once; `update` refreshes only the parts that change, so the code boxes keep
// their focus and text while typing.

import type { AppController } from '../app/controller';
import { PRIVACY_PAGE, profileButton } from './accountPanel';
import type { Child } from './dom';
import { h, morph, on } from './dom';
import { art } from './game/pictures';
import { fullScreenButton } from './fullScreenButton';
import { icon, mark } from './icons';
import { soundRow } from './soundRow';
import { messageStrip } from './common';
import { askConfirm } from './confirmDialog';
import { versionTag } from './version';

export interface View {
  el: HTMLElement;
  update(): void;
  /** Called once the element is in the page. */
  mounted?(): void;
  /** Called when another view takes its place. */
  unmounted?(): void;
}

export function menuView(ctrl: AppController, version: string): View {
  const campaignSub = h('span', { class: 'sub' });
  const campaignBtn = h('button', { class: 'btn btn-warm big campaign-btn', attrs: { 'data-menu': 'campaign' }, onclick: () => ctrl.openCampaign() },
    art('cog'), h('span', { text: 'Campaign' }), campaignSub);
  const soloBtn = h('button', { class: 'btn btn-quiet big', attrs: { 'data-menu': 'solo' }, onclick: () => { void ctrl.solo(); } },
    icon('bot'), 'Play solo', h('span', { class: 'sub', text: 'against bots' }));
  const hostBtn = h('button', { class: 'btn btn-quiet big', attrs: { 'data-menu': 'host' }, onclick: () => { void ctrl.host(); } },
    icon('host'), 'Host a game', h('span', { class: 'sub', text: 'get a room code' }));
  // Strangers' rooms; the list is kept with the accounts, so there is none without them.
  const publicBtn = ctrl.hasPublic ? h('button', { class: 'btn btn-quiet big', attrs: { 'data-menu': 'public' }, onclick: () => ctrl.openPublic() },
    icon('person'), 'Public rooms', h('span', { class: 'sub', text: 'meet others' })) : null;

  // A solo match that outlived its page (soloSave.ts).
  const contSub = h('span', { class: 'sub' });
  const contBtn = h('button', { class: 'btn btn-warm big', attrs: { 'data-menu': 'continue' }, onclick: () => { void ctrl.continueSolo(); } },
    h('span', { text: 'Continue your match' }), contSub);
  const dropBtn = h('button', {
    class: 'x', attrs: { 'data-menu': 'drop-solo', 'aria-label': 'Throw this match away' },
    onclick: () => askConfirm({ question: 'Throw this match away?', confirmLabel: 'Throw away', stillValid: () => ctrl.savedSolo !== null, onConfirm: () => ctrl.dropSolo() }),
  }, icon('cross'));
  const cont = h('div', { class: 'menu-continue' }, contBtn, dropBtn);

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
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); enterCode(); } },
    onfocus: () => drawBoxes(),
    onblur: () => drawBoxes(),
  });
  // (Incomplete, the keyboard stays, and the page says what is missing.)
  const enterCode = (): void => { if (codeInput.value.length === 5) codeInput.blur(); void ctrl.join(); };
  const joinBtn = h('button', { class: 'btn btn-quiet', attrs: { 'data-menu': 'join' }, onclick: () => { void ctrl.join(); } }, 'Join');
  drawBoxes();

  const messages = h('div', { class: 'messages' });
  const install = h('div', { class: 'install-slot' });
  // A form of its own for each field: a phone's keyboard offers to go on to the next field of the same form
  // (the whole page, where there is none), whatever its Enter key has been told to be.
  const alone = (cls: string, enter: () => void, ...fields: Child[]): HTMLFormElement => {
    const f = h('form', { class: cls, attrs: { novalidate: '', autocomplete: 'off' } }, fields);
    on(f, 'submit', (e) => { e.preventDefault(); enter(); });
    return f;
  };
  const fullScreen = h('div', { class: 'full-screen-slot' });
  const account = ctrl.accounts ? h('div', { class: 'menu-corner' }) : null;
  const el = h('main', { class: 'screen menu' },
    account,
    h('div', { class: 'menu-title' }, mark('mark big-mark'), h('h1', { text: 'Rigs, Rust, and Ruin' }), versionTag(version)),
    h('div', { class: 'menu-box' },
      messages,
      cont,
      h('div', { class: 'menu-buttons' }, campaignBtn, soloBtn, hostBtn, publicBtn),
      alone('field', enterCode,
        h('span', { class: 'label', text: 'Join with a room code' }),
        h('div', { class: 'join' }, h('label', { class: 'code' }, boxes, codeInput), joinBtn)),
      install,
      h('div', { class: 'menu-tools' }, soundRow(), fullScreen),
      h('p', { class: ctrl.accounts ? 'foot links' : 'foot' }, h('a', { text: 'Network check', attrs: { href: './net-check.html' } }),
        ctrl.accounts ? h('a', { text: 'Privacy', attrs: { href: PRIVACY_PAGE } }) : null)));

  // A tap on a button while the phone's keyboard is open: the field keeps the focus until the click has come.
  // Else the keyboard closes under the finger, the page moves, and the click lands beside the button or nowhere.
  const field = (): HTMLElement | null => (document.activeElement === codeInput ? codeInput : null);
  el.addEventListener('mousedown', (e) => { if (field() && (e.target as Element).closest('button')) e.preventDefault(); });
  el.addEventListener('click', (e) => { if ((e.target as Element).closest('button')) field()?.blur(); }, true);

  let lastInstall = '';
  const update = (): void => {
    const s = ctrl.state;
    for (const b of [campaignBtn, hostBtn, joinBtn, soloBtn, contBtn, dropBtn]) b.disabled = s.busy !== null;
    if (publicBtn) publicBtn.disabled = s.busy !== null;
    const saved = ctrl.savedSolo;
    cont.hidden = saved === null;
    // (One warm button at a time: with a match to go on with, that is the one.)
    campaignBtn.classList.toggle('btn-warm', saved === null);
    campaignBtn.classList.toggle('btn-quiet', saved !== null);
    const { have, most } = ctrl.campaign.cogs;
    campaignSub.textContent = have > 0 ? `${have} of ${most} cogs` : 'start here';
    if (saved) contSub.textContent = `Round ${saved.round}, ${saved.map}, ${saved.bots} ${saved.bots === 1 ? 'bot' : 'bots'}`;
    const strip = messageStrip(ctrl);
    messages.replaceChildren(...(strip ? [strip] : []));
    const fill = fullScreenButton(ctrl), old = fullScreen.firstElementChild;
    if (!fill) fullScreen.replaceChildren(); else if (old) morph(old, fill); else fullScreen.append(fill);
    const mine = profileButton(ctrl), was = account?.firstElementChild;
    if (mine) { if (was) morph(was, mine); else account?.append(mine); }
    if (codeInput.value !== s.joinCode && document.activeElement !== codeInput) { codeInput.value = s.joinCode; drawBoxes(); }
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
      if (ctrl.state.focus === 'join') joinBtn.focus();
    },
  };
}
