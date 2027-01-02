// Who plays: the profiles of this device (src/profiles), to change to another one, to add one and to delete one. Opened by the button with the name in the corner of the start menu.

import type { AppController } from '../app/controller';
import type { Done } from '../account/sync';
import { Campaign } from '../campaign';
import type { Profile } from '../profiles/profiles';
import { PROFILES_MOST } from '../profiles/profiles';
import { NAME_MAX } from '../session/room';
import { errorText } from './accountText';
import { askConfirm, confirmOpen } from './confirmDialog';
import type { Child } from './dom';
import { h, morph } from './dom';
import { art } from './game/pictures';
import { icon } from './icons';
import './profiles.css';

/** What a player is called who has not typed a name. */
export const calledIn = (p: Pick<Profile, 'slot' | 'name'>): string => p.name || (p.slot === '' ? 'Player 1' : `Player ${p.slot}`);
const face = (p: Profile): HTMLElement => h('span', { class: 'face', style: `--face:${[...'abcdef'].map((_, i) => [196, 32, 140, 280, 350, 90][i])[Number(p.slot || '1') - 1]}`, attrs: { 'aria-hidden': 'true' }, text: calledIn(p).slice(0, 1).toUpperCase() });

/** In the corner of the start menu: whose page this is. */
export function whoButton(ctrl: AppController): HTMLButtonElement | null {
  const p = ctrl.profiles?.mine;
  if (!p) return null;
  const name = ctrl.state.name.trim() || calledIn({ ...p, name: '' });
  return h('button', { class: 'btn btn-quiet who-btn', attrs: { 'data-do': 'who', 'aria-haspopup': 'dialog', 'aria-label': `Playing as ${name}. Change the player` }, onclick: () => ctrl.openProfiles() }, face({ ...p, name }), h('span', { class: 'who-name', text: name }), art('down'));
}

export function profilesPanel(ctrl: AppController): { el: HTMLElement; update(): void } {
  const el = h('div', { class: 'account-host' });
  let box: HTMLElement | null = null, back: HTMLElement | null = null, said = '', adding = false, cogs: Map<string, number> | null = null;

  const field = (): HTMLInputElement | null => box?.querySelector<HTMLInputElement>('[data-who="name"]') ?? null;
  const add = (): void => { const wrong = ctrl.addProfile(field()?.value ?? ''); said = wrong ?? ''; update(); if (wrong) field()?.focus(); };
  const drop = (p: Profile): void => askConfirm({
    question: `Delete ${calledIn(p)}? The cogs, rigs, statistics, and settings of this profile are gone for good${ctrl.profiles?.uid ? ', on all your devices' : ''}.`, confirmLabel: 'Delete',
    stillValid: () => ctrl.state.profilesOpen,
    onConfirm: () => { void ctrl.dropProfile(p.slot).then((r: Done) => { said = r.ok ? `${calledIn(p)} is deleted.` : r.code === 'EXPIRED' ? 'This profile is in your account. Sign in first, then it can be deleted.' : errorText(r.code as Parameters<typeof errorText>[0], 'sync') ?? 'That did not work.'; update(); }); },
  });
  /** How far each of them is, to tell them apart. Read once, when the panel opens. */
  const count = (p: Profile): string => {
    if (p.away) return 'In your account, not on this device yet';
    const n = cogs?.get(p.slot) ?? 0;
    return `${n} ${n === 1 ? 'cog' : 'cogs'}`;
  };

  const content = (): Child[] => {
    const shelf = ctrl.profiles!, busy = ctrl.state.busy !== null, { all } = shelf;
    return [
      h('p', { class: 'hint', text: 'Each player has their own name, progress, rigs, statistics, and settings.' }),
      h('ul', { class: 'who-list' }, all.map((p) => {
        const me = p.slot === shelf.slot, name = me ? ctrl.state.name.trim() || calledIn({ ...p, name: '' }) : calledIn(p);
        return h('li', { class: me ? 'me' : '', attrs: { 'data-slot': p.slot || '1' } },
          h('button', { class: 'player', disabled: busy, attrs: { 'data-who': 'play', ...(me ? { 'aria-current': 'true' } : {}) }, onclick: () => { if (me) close(); else void ctrl.switchProfile(p.slot); } },
            face({ ...p, name }), h('span', { class: 'who-words' }, h('b', { text: name }), h('small', { text: count(p) })), h('span', { class: 'who-now', text: me ? 'Playing now' : 'Play' })),
          me || p.slot === '' ? null : h('button', { class: 'x', disabled: busy, attrs: { 'data-who': 'delete', 'aria-label': `Delete ${name}` }, onclick: () => drop(p) }, art('bin')));
      })),
      adding ? h('div', { class: 'who-new' },
        h('input', { class: 'name-input', type: 'text', placeholder: 'Name', attrs: { 'data-who': 'name', maxlength: String(NAME_MAX), autocomplete: 'off', enterkeyhint: 'done', spellcheck: 'false', 'aria-label': 'Name of the new player' }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } } }),
        h('button', { class: 'btn btn-warm', disabled: busy, attrs: { 'data-who': 'create' }, onclick: add }, 'Play'),
        h('button', { class: 'btn btn-quiet', disabled: busy, attrs: { 'data-who': 'cancel' }, onclick: () => { adding = false; said = ''; update(); } }, 'Cancel'))
        : all.length < PROFILES_MOST ? h('button', { class: 'btn btn-quiet who-add', disabled: busy, attrs: { 'data-who': 'add' }, onclick: () => { adding = true; said = ''; update(); field()?.focus(); } }, art('plus'), 'Add a player') : h('p', { class: 'hint', text: `That is as many as there can be: ${PROFILES_MOST}.` }),
      said ? h('p', { class: 'account-said', attrs: { role: 'status', 'data-who-said': '' }, text: said }) : null,
      busy ? h('p', { class: 'hint', attrs: { role: 'status' } }, h('span', { class: 'spinner' }), ctrl.state.busy!) : null,
      ctrl.accounts ? h('p', { class: 'hint', text: ctrl.accounts.state.person ? 'All of them are kept in your account, and are there on your other devices, too. Your name is changed under the account button.' : 'They are on this device. Sign in, and all of them are kept in your account.' }) : null,
    ];
  };

  const close = (): void => ctrl.closeProfiles();
  const onKey = (e: KeyboardEvent): void => {
    if (!box || e.defaultPrevented || confirmOpen()) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); } else if (e.key === 'Tab') {
      const order = [...box.querySelectorAll<HTMLElement>('button:not(:disabled), input')], at = order.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      order[at < 0 ? 0 : (at + (e.shiftKey ? order.length - 1 : 1)) % order.length]?.focus();
    }
    e.stopPropagation();
  };
  const shut = (): void => { document.removeEventListener('keydown', onKey, true); el.replaceChildren(); box = null; said = ''; adding = false; cogs = null; if (back?.isConnected) back.focus({ preventScroll: true }); back = null; };
  const make = (kids: Child[]): HTMLElement => h('section', { class: 'account-box panel who-box', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Who is playing?', tabindex: '-1' } },
    h('div', { class: 'account-head' }, h('b', { text: 'Who is playing?' }), h('button', { class: 'x', attrs: { 'aria-label': 'Close', 'data-who': 'close' }, onclick: close }, icon('cross'))), h('div', { class: 'account-body' }, kids));

  const update = (): void => {
    if (!ctrl.profiles || !ctrl.state.profilesOpen) { if (box) shut(); return; }
    if (!box) {
      back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      cogs = new Map(ctrl.profiles.all.filter(p => !p.away).map(p => [p.slot, p.slot === ctrl.profiles!.slot ? ctrl.campaign.cogs.have : new Campaign(ctrl.profiles!.storeOf(p.slot), ctrl.campaign.ids).cogs.have]));
      box = make(content());
      let down = false;
      const v = h('div', { class: 'veil account-veil', onclick: (e) => { if (e.target === v && down) close(); down = false; } }, box);
      v.addEventListener('pointerdown', (e) => { down = e.target === v; });
      el.replaceChildren(v);
      document.addEventListener('keydown', onKey, true);
      box.focus({ preventScroll: true });
      return;
    }
    morph(box, make(content()));
  };
  return { el, update };
}
