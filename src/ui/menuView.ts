// The start menu and its three pages (`ctrl.state.menu`). Built once, all pages of it; `update` refreshes only the parts
// that change, so the code boxes keep their focus and text while typing.

import type { AppController, MenuPage } from '../app/controller';
import { PRIVACY_PAGE, profileButton } from './accountPanel';
import type { Child } from './dom';
import { whoButton } from './profilesPanel';
import { h, morph, on } from './dom';
import { art } from './game/pictures';
import { fullScreenButton } from './fullScreenButton';
import { icon, mark } from './icons';
import { messageStrip } from './common';
import { askConfirm } from './confirmDialog';
import { rating } from './rating';
import { reportLink } from './reportButton';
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
  /** A wide button: a picture, what it is called, and a word about it. */
  const entry = (name: string, picture: HTMLElement, label: string, sub: Child, run: () => void, warm = false): HTMLButtonElement =>
    h('button', { class: `btn ${warm ? 'btn-warm' : 'btn-quiet'} menu-btn`, attrs: { 'data-menu': name }, onclick: run },
      picture, h('span', { class: 'menu-words' }, h('span', { class: 'menu-name', text: label }), typeof sub === 'string' ? h('span', { class: 'sub', text: sub }) : sub));

  const singleSub = h('span', { class: 'sub' });
  const singleBtn = entry('single', icon('person'), 'Single Player', singleSub, () => ctrl.openMenu('single'), true);
  const multiBtn = entry('multi', art('people'), 'Multiplayer', ctrl.hasPublic ? 'Public rooms, or friends with a code' : 'With friends, by a room code', () => ctrl.openMenu('multi'));
  const settingsBtn = entry('settings', art('cog'), 'Settings', 'Sound and controls', () => ctrl.openSettings());

  const campaignSub = h('span', { class: 'sub' });
  const campaignBtn = entry('campaign', art('flag'), 'Campaign', campaignSub, () => ctrl.openCampaign());
  const soloBtn = entry('solo', icon('bot'), 'Play against bots', 'A match of your own, on any map', () => { void ctrl.solo(); });

  // Strangers' rooms; the list is kept with the accounts, so there is none without them.
  const publicBtn = ctrl.hasPublic ? entry('public', art('people'), 'Public rooms', 'Meet other players', () => ctrl.openPublic()) : null;
  const hostBtn = entry('host', icon('host'), 'Host a game', 'Get a code for friends', () => { void ctrl.host(); });

  // A solo match that outlived its page (soloSave.ts).
  const contSub = h('span', { class: 'sub' });
  const contBtn = h('button', { class: 'btn btn-warm menu-btn', attrs: { 'data-menu': 'continue' }, onclick: () => { void ctrl.continueSolo(); } },
    icon('play'), h('span', { class: 'menu-words' }, h('span', { class: 'menu-name', text: 'Continue your match' }), contSub));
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
  const like = rating(ctrl);
  const account = ctrl.accounts || ctrl.profiles ? h('div', { class: 'menu-corner' }) : null;
  // Every page lies in the same place, so the box keeps its size when one goes to another (app.css).
  const backBtns: HTMLButtonElement[] = [];
  const page = (name: MenuPage, title: string, ...content: Child[]): HTMLElement => {
    if (name === 'main') return h('div', { class: 'menu-page', attrs: { 'data-page': name } }, content);
    const back = h('button', { class: 'btn btn-quiet menu-back', attrs: { 'data-menu': 'back', 'aria-label': 'Back to the menu' }, onclick: () => ctrl.openMenu('main') }, art('left'), 'Back');
    backBtns.push(back);
    return h('section', { class: 'menu-page', attrs: { 'data-page': name, 'aria-label': title } }, h('div', { class: 'menu-head' }, back, h('h2', { text: title })), content);
  };
  const pages: Readonly<Record<MenuPage, HTMLElement>> = {
    main: page('main', '', singleBtn, multiBtn, settingsBtn, install, like.el,
      h('div', { class: 'menu-tools' }, fullScreen,
        h('p', { class: 'foot links' }, h('a', { text: 'Network check', attrs: { href: './net-check.html' } }),
          ctrl.accounts ? h('a', { text: 'Privacy', attrs: { href: PRIVACY_PAGE } }) : null, reportLink(ctrl)))),
    single: page('single', 'Single Player', cont, campaignBtn, soloBtn),
    multi: page('multi', 'Multiplayer', h('div', { class: 'menu-pair' }, publicBtn, hostBtn),
      alone('field', enterCode,
        h('span', { class: 'label', text: 'Join with a room code' }),
        h('div', { class: 'join' }, h('label', { class: 'code' }, boxes, codeInput), joinBtn))),
  };
  const el = h('main', { class: 'screen menu' },
    account,
    h('div', { class: 'menu-title' }, mark('mark big-mark'), h('h1', { text: 'Rigs, Rust, and Ruin' }), versionTag(version)),
    h('div', { class: 'menu-box' }, messages, h('div', { class: 'menu-pages' }, pages.main, pages.single, pages.multi)));

  // A tap on a button while the phone's keyboard is open: the field keeps the focus until the click has come.
  // Else the keyboard closes under the finger, the page moves, and the click lands beside the button or nowhere.
  const field = (): HTMLElement | null => (document.activeElement === codeInput ? codeInput : null);
  el.addEventListener('mousedown', (e) => { if (field() && (e.target as Element).closest('button')) e.preventDefault(); });
  el.addEventListener('click', (e) => { if ((e.target as Element).closest('button')) field()?.blur(); }, true);

  let lastInstall = '';
  let shown: MenuPage | null = null;
  /** Shows a page. Who uses the keys goes on with its first button, and on the way back with the one that led there. */
  const turn = (to: MenuPage): void => {
    const from = shown;
    shown = to;
    if (to === 'main') like.look();
    for (const [name, p] of Object.entries(pages)) p.classList.toggle('off', name !== to);
    if (from === null) return;
    const first = to === 'main' ? (from === 'single' ? singleBtn : multiBtn) : pages[to].querySelector<HTMLElement>('.menu-btn:not([hidden] *)');
    first?.focus({ preventScroll: true });
  };
  const update = (): void => {
    const s = ctrl.state, busy = s.busy !== null;
    for (const b of [singleBtn, multiBtn, settingsBtn, campaignBtn, soloBtn, contBtn, dropBtn, publicBtn, hostBtn, joinBtn, ...backBtns]) if (b) b.disabled = busy;
    const saved = ctrl.savedSolo;
    cont.hidden = saved === null;
    if (s.menu !== shown) turn(s.menu);
    // (One warm button at a time: with a match to go on with, that is the one.)
    campaignBtn.classList.toggle('btn-warm', saved === null);
    campaignBtn.classList.toggle('btn-quiet', saved !== null);
    const { have, most } = ctrl.campaign.cogs, cogs = have > 0 ? `${have} of ${most} cogs` : '';
    campaignSub.textContent = cogs || 'Start here';
    singleSub.textContent = saved ? 'Your match is waiting' : cogs || 'Campaign, or a match against bots';
    if (saved) contSub.textContent = `Round ${saved.round}, ${saved.map}, ${saved.bots} ${saved.bots === 1 ? 'bot' : 'bots'}`;
    const strip = messageStrip(ctrl);
    messages.replaceChildren(...(strip ? [strip] : []));
    const fill = fullScreenButton(ctrl), old = fullScreen.firstElementChild;
    if (!fill) fullScreen.replaceChildren(); else if (old) morph(old, fill); else fullScreen.append(fill);
    if (account) morph(account, h('div', { class: 'menu-corner' }, whoButton(ctrl), profileButton(ctrl)));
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
