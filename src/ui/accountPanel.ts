// The panel of the player's account: signing in and out, how things stand, deleting it, and the questions that only the player can answer.
// It opens over the menu and the campaign, by the button there. A layer of its own, never rebuilt with the views below it.
//
// The buttons with a provider's name open that provider's window. A browser allows that only straight from the click, so nothing may
// be awaited on the way there, and they can only be pressed once the service is there.

import type { AppController } from '../app/controller';
import type { AccountStatus, Done } from '../account/sync';
import type { AccountErrorCode, ProviderId } from '../account/types';
import { PROVIDERS } from '../account/types';
import type { Doing } from './accountText';
import { PROVIDER_NAME, accountWord, errorText, hereText, nameOf, otherWay, stateText, unsyncedText, waitingText } from './accountText';
import { confirmOpen } from './confirmDialog';
import type { Child } from './dom';
import { h, morph } from './dom';
import { NAME_MAX } from '../session/room';
import { art } from './game/pictures';
import { icon, providerMark } from './icons';
import { statLine } from './statsText';

export const PRIVACY_PAGE = './privacy.html';

/** "Sign in", or how things stand; null where there are no accounts. */
export function accountButton(ctrl: AppController): HTMLButtonElement | null {
  const a = ctrl.accounts;
  if (!a) return null;
  const word = accountWord(a.state, a.phase);
  return h('button', {
    class: 'btn btn-quiet account-btn', attrs: { 'data-do': 'account', 'data-account': a.state.status, 'aria-haspopup': 'dialog', ...(a.state.status === 'out' ? {} : { 'aria-label': `Your account: ${word}` }) },
    onclick: () => ctrl.openAccount(),
  }, icon('person'), h('span', { text: word }));
}

/** What the light beside the profile says without words: all is well, at work, or something is not in the account. */
const LIGHT: Readonly<Partial<Record<AccountStatus, 'ok' | 'busy' | 'late'>>> = { synced: 'ok', syncing: 'busy', unknown: 'busy', waiting: 'late' };

/**
 * In the corner of the menu: "Sign in", or once that is done the profile, a round picture with a light. Where the player has something to do
 * it says so in words again.
 */
export function profileButton(ctrl: AppController): HTMLButtonElement | null {
  const a = ctrl.accounts;
  if (!a) return null;
  const word = accountWord(a.state, a.phase), light = LIGHT[a.state.status];
  if (!light) return accountButton(ctrl);
  const shown = light === 'ok' && a.state.dirty ? 'busy' : a.phase === 'failed' ? 'late' : light;
  return h('button', {
    class: 'btn btn-quiet profile-btn', title: `Your profile: ${word}`,
    attrs: { 'data-do': 'account', 'data-account': a.state.status, 'aria-haspopup': 'dialog', 'aria-label': `Your profile: ${word}` }, onclick: () => ctrl.openAccount(),
  }, icon('person'), h('span', { class: `light ${shown}`, attrs: { 'aria-hidden': 'true' } }));
}

export interface AccountPanel { el: HTMLElement; update(): void }

/** What the panel shows: how things stand, or a question of its own. */
type Step = 'main' | 'delete' | 'unsynced' | 'unchecked' | 'lose' | 'replace' | 'empty';
/** The copy on this device is the player's own. */
const OWN: readonly AccountStatus[] = ['unknown', 'syncing', 'synced', 'waiting', 'expired'];
/** During which states a question still makes sense. (While it is being carried out the state is 'syncing'.) */
const ASKED_IN: Readonly<Partial<Record<Step, readonly AccountStatus[]>>> = {
  unsynced: OWN, unchecked: OWN, lose: OWN, replace: ['foreign', 'syncing'], empty: ['foreign', 'syncing'],
};

export function accountPanel(ctrl: AppController): AccountPanel {
  const el = h('div', { class: 'account-host' });
  let step: Step = 'main', why: AccountErrorCode | null = null;
  let said: { text: string; bad: boolean } | null = null;
  /** What is being done, and its number: only the answer to the last one counts. */
  let doing: Doing | null = null, turn = 0;
  /** The button that was pressed last, the one that is at work, and the state in which it was pressed: signing out may take 20 seconds, and the panel stays as it is until then. */
  let pressed = '', working: string | null = null, since: AccountStatus | null = null;
  /** Goes up with every drawing: see `data-keep` in dom.ts. A button is only ever kept as the same button, never turned into another one under the finger. */
  let drawn = 0;
  let veil: HTMLElement | null = null, box: HTMLElement | null = null, returnTo: HTMLElement | null = null;

  /** The provider with which the player has to go on, because the address has an account there: a step on the way, not a fault. */
  let through: ProviderId | null = null;

  const say = (text: string | null, bad = true): void => { said = text === null ? null : { text, bad }; through = null; };

  /** `go` is called at once. */
  const act = (what: Doing, go: () => Promise<Done>, good: string | null, provider?: ProviderId): void => {
    const mine = ++turn, before = ctrl.accounts!.state.status, answer = go();
    doing = what;
    working = what === 'signIn' ? null : pressed;
    since = what === 'signIn' || what === 'delete' ? null : before;
    say(null);
    update();
    void answer.then((done) => {
      if (mine !== turn) return;
      doing = working = since = null;
      if (done.ok) {
        step = 'main';
        if (good !== null) { if (ctrl.state.accountOpen) say(good, false); else ctrl.notify(good); }
      } else if (done.code === 'UNSYNCED' || done.code === 'UNCHECKED' || done.code === 'EMPTY') {
        // (Nothing was done yet. It has to be asked, also if the panel was closed meanwhile.)
        if (done.code === 'UNSYNCED') ({ why } = done);
        step = done.code === 'UNSYNCED' ? 'unsynced' : done.code === 'UNCHECKED' ? 'unchecked' : 'empty';
        ctrl.openAccount();
      } else {
        const text = errorText(done.code, what, provider);
        if (ctrl.state.accountOpen) say(text); else if (text !== null) ctrl.notify(text);
        if (done.code === 'OTHER_WAY' && provider && said) { said.bad = false; through = otherWay(provider); }
      }
      update();
    });
  };

  // ---------------------------------------------------------------- pieces

  const button = (name: string, label: Child, run: () => void, cls = 'btn-quiet', disabled = false): HTMLElement =>
    h('button', { class: `btn ${cls}${working === name ? ' working' : ''}`, disabled, attrs: { 'data-account-do': name, 'data-keep': `${name}:${drawn}`, ...(working === name ? { 'aria-busy': 'true' } : {}) }, onclick: () => { pressed = name; run(); } }, working === name ? h('span', { class: 'spinner' }) : null, label);
  const go = (next: Step): void => { step = next; say(null); update(); };
  const ready = (): boolean => ctrl.accounts?.phase === 'ready' && doing !== 'signOut' && doing !== 'replace' && doing !== 'keep';

  const doors = (): Child[] => PROVIDERS.map(p => h('button', {
    class: `btn door${through === p ? ' next' : ''}`, disabled: !ready(), attrs: { 'data-provider': p },
    onclick: () => { const { sync } = ctrl.accounts!; act('signIn', () => sync.signIn(p), null, p); },
  }, providerMark(p), `Continue with ${PROVIDER_NAME[p]}`));

  /** What there is to say about the last thing the player did. */
  const note = (): HTMLElement | null => (said ? h('p', { class: `account-said${said.bad ? ' bad' : ''}`, attrs: { 'data-account-said': '', role: said.bad ? 'alert' : 'status' }, text: said.text }) : null);
  /** The player's name in the game. (A redraw keeps the field and what is being typed; `showName` brings in a name from elsewhere.) */
  const nameField = (): HTMLElement => h('label', { class: 'profile-name' }, h('span', { class: 'label', text: 'Your name in online games' }), h('input', {
    class: 'name-input', type: 'text', value: ctrl.state.name, placeholder: ctrl.spareName,
    attrs: { maxlength: String(NAME_MAX), autocomplete: 'nickname', enterkeyhint: 'done', spellcheck: 'false', 'data-account-do': 'name' },
    oninput: (e) => { ctrl.setName((e.currentTarget as HTMLInputElement).value); },
    onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur(); } },
    onblur: () => { ctrl.sendName(); showName(); },
  }));
  const showName = (): void => {
    const field = box?.querySelector<HTMLInputElement>('.profile-name input');
    if (field && field.value !== ctrl.state.name) field.value = ctrl.state.name;
  };
  /** The cogs of each section of the campaign. */
  const cogs = (): HTMLElement => h('ul', { class: 'profile-cogs', attrs: { 'aria-label': 'Cogs in the campaign' } }, ctrl.campaign.sections().map(s =>
    h('li', { attrs: { 'data-profile-section': String(s.index) } }, h('span', { class: 'label', text: s.title }), h('span', { class: 'tally' }, art('cog', 'ic cog on'), h('b', { text: String(s.cogs) }), `/ ${s.most}`))));
  const privacy = (): HTMLElement => h('a', { class: 'account-link', text: 'What is stored, and where', attrs: { href: PRIVACY_PAGE, target: '_blank', rel: 'noopener' } });
  const saveFile = (): HTMLElement => button('save-file', [icon('download'), 'Save to file'], () => { ctrl.saveCampaign(); say('Your cogs and designs are in the file.', false); update(); });
  const signOut = (label: string, how: 'sign-out' | 'keep-here' | 'lose' = 'sign-out'): HTMLElement =>
    button(how, label, () => { const a = ctrl.accounts!; act('signOut', () => a.signOut({ lose: how === 'lose', keep: how === 'keep-here' }), how === 'keep-here' ? 'You are signed out. Your progress is still here.' : 'You are signed out.'); }, how === 'lose' ? 'btn-danger' : 'btn-quiet', doing !== null);
  const adopt = (): HTMLElement => button('adopt', 'Add what is here to my account', () => { const { sync } = ctrl.accounts!; act('adopt', () => sync.adoptForeign(), null); }, 'btn-quiet', doing !== null);
  /** One for each way this person has into the account; it opens the same window as signing in. */
  const eraseButtons = (): Child[] => {
    const ways = ctrl.accounts!.state.person?.providers ?? [];
    return (ways.length ? ways : PROVIDERS).map(p => button(`erase-${p}`, `Confirm with ${PROVIDER_NAME[p]} and delete`, () => {
      const a = ctrl.accounts!;
      act('delete', () => a.deleteAccount(p), 'Your account is deleted. What is on this device stays.', p);
    }, 'btn-danger', !ready() || ctrl.accounts!.state.status === 'syncing'));
  };
  /** What the service is doing, while nothing can be pressed because of that. */
  const service = (): Child => {
    const a = ctrl.accounts!;
    if (a.phase === 'failed') return h('div', { class: 'account-row' }, h('p', { class: 'account-said bad', attrs: { role: 'alert' }, text: 'The part for signing in could not be loaded. Check your internet connection; if that is fine, refresh the page.' }), button('load', 'Try again', () => a.load()));
    return a.phase === 'ready' ? null : h('p', { class: 'hint', attrs: { role: 'status' } }, h('span', { class: 'spinner' }), ' One moment…');
  };

  // ---------------------------------------------------------------- what there is to say

  const content = (): { title: string; body: Child[] } => {
    const a = ctrl.accounts!, s = since === null ? a.state : { ...a.state, status: since }, who = nameOf(s.person);
    if (step === 'delete' && s.person) {
      return {
        title: 'Delete your account?', body: [
          h('p', { text: `Deleted for good: your account, with the cogs, times, rigs, and player name kept in it${(ctrl.profiles?.all.length ?? 1) > 1 ? ', of all its players' : ''}. Your other devices no longer sync.` }),
          h('p', { text: 'What stays: everything on this device. You go on playing here without an account.' }),
          h('div', { class: 'account-btns' }, eraseButtons(), button('back', 'Cancel', () => go('main'))),
        ],
      };
    }
    if (step === 'unsynced') {
      return {
        title: 'Sign out?', body: [
          h('p', { text: unsyncedText(why) }),
          h('div', { class: 'account-btns' }, saveFile(), button('back', 'Stay signed in', () => go('main')), signOut('Sign out anyway', 'lose')),
        ],
      };
    }
    if (step === 'unchecked') {
      const inside = s.person !== null && s.status !== 'expired';
      return {
        title: 'Sign out?', body: [
          h('p', { text: `${inside ? 'Your account cannot be reached right now' : 'You are not signed in at the moment'}, so the game cannot check whether ${inside ? 'it' : 'your account'} has everything that is on this device.` }),
          h('div', { class: 'account-btns column' }, inside ? signOut('Try again') : button('back', 'Sign in again', () => go('main')), signOut('Sign out and keep my progress on this device', 'keep-here'),
            button('ask-lose', 'Sign out and remove it from this device', () => go('lose'), 'btn-quiet', doing !== null)),
        ],
      };
    }
    if (step === 'lose') {
      return {
        title: 'Remove your progress from this device?', body: [
          h('p', { text: `This takes ${hereText(ctrl.campaign.cogs.have, ctrl.campaign.designs.length)} off this device. Whatever your account does not have is then lost.` }),
          h('div', { class: 'account-btns' }, saveFile(), button('back', 'Cancel', () => go('main')), signOut('Sign out and remove it', 'lose')),
        ],
      };
    }
    if (step === 'replace') {
      return {
        title: 'Replace what is on this device?', body: [
          h('p', { text: `This takes ${hereText(ctrl.campaign.cogs.have, ctrl.campaign.designs.length)} off this device, and brings what the account of ${who} has. This may be the only copy: save it to a file first if you want to keep it.` }),
          h('div', { class: 'account-btns' }, saveFile(), button('back', 'Cancel', () => go('main')),
            button('replace', 'Replace it', () => act('replace', () => a.sync.replaceForeign(), null), 'btn-danger', doing !== null)),
        ],
      };
    }
    if (step === 'empty') {
      return {
        title: 'Your account has no progress yet', body: [
          h('p', { text: `Nothing is saved in the account of ${who}, so nothing here was replaced. You can add what is on this device to it.` }),
          h('div', { class: 'account-btns' }, adopt(), button('back', 'Cancel', () => go('main'))),
        ],
      };
    }
    switch (s.status) {
      case 'out': return {
        title: through ? 'One more step' : 'The same progress on every device', body: [
          through ? note() : h('p', { text: 'Sign in, and your cogs, rigs, and player name are on every device where you do the same. What you have here comes along. You can play everything without it.' }),
          h('div', { class: 'account-btns doors' }, doors()), service(),
          h('div', { class: 'account-row' }, h('p', { class: 'hint', attrs: { 'data-either': '' }, text: through ? '' : 'Either one is enough. Use the same one on your other devices.' }), privacy()),
        ],
      };
      case 'unknown': return {
        title: 'Your account', body: [
          h('p', { text: 'What is on this device belongs to an account. You can go on playing: it is synced as soon as the account answers.' }), service(),
        ],
      };
      case 'expired': return {
        title: 'Please sign in again', body: [
          h('p', { text: `Your sign-in has run out. Everything is still on this device, and goes on syncing once you are signed in${s.person ? ` as ${who}` : ''} again.` }),
          h('div', { class: 'account-btns doors' }, doors()), service(),
          h('div', { class: 'account-row' }, h('p', { class: 'hint', text: 'Or sign out. You are asked what becomes of your progress here.' }), signOut('Sign out')),
        ],
      };
      case 'foreign': return {
        title: 'Whose progress shall be here?', body: [
          h('p', { text: `You are signed in as ${who}, but the cogs and rigs on this device belong to another account, or one that was deleted. What shall become of them?` }),
          h('div', { class: 'account-btns column' }, adopt(), button('ask-replace', "Use my account's progress instead", () => go('replace'), 'btn-quiet', doing !== null),
            button('leave', 'Sign out, and leave everything here as it is', () => act('signOut', () => a.sync.leaveForeign(), 'You are signed out. Everything on this device is as it was.'), 'btn-quiet', doing !== null)),
        ],
      };
      case 'erased': return {
        title: 'The progress in your account is deleted', body: [
          h('p', { text: `It was deleted on this device or on another one. Your cogs and rigs are still here, and are not sent to the account of ${who} until you decide.` }),
          h('div', { class: 'account-btns' },
            button('keep', 'Keep the account, and send them again', () => act('keep', () => a.sync.keepAccount(), null), 'btn-quiet', doing !== null),
            signOut('Sign out, and keep them here'),
            button('delete', 'Delete the account', () => { a.sync.prepareWindow(); go('delete'); }, 'btn-quiet', doing !== null)),
        ],
      };
      default: {
        const several = (ctrl.profiles?.all.length ?? 1) > 1, waits = waitingText(s.waitingRigs), { book } = ctrl.stats, full = s.error?.code === 'FULL', { person } = s;
        return {
          title: 'Your profile', body: [
            h('div', { class: 'profile-top' }, nameField(), cogs()),
            h('p', { class: 'account-who' }, h('b', { text: who }), person?.name && person.email ? h('span', { class: 'hint', text: person.email }) : null),
            h('p', { attrs: { 'data-account-state': s.status, role: 'status' }, text: stateText(s, Date.now()) }),
            !book.empty ? h('p', { attrs: { 'data-stat-line': '' }, text: statLine(book.totals) }) : null,
            waits === null ? null : h('p', { class: 'hint', attrs: { 'data-waiting-rigs': String(s.waitingRigs) }, text: waits }),
            h('div', { class: 'account-btns' },
              button('sync', 'Sync now', () => a.sync.networkBack(), 'btn-quiet', s.status === 'syncing' || full || doing !== null),
              s.status !== 'syncing' && (s.dirty || s.status === 'waiting') ? saveFile() : null,
              signOut('Sign out'), button('delete', 'Delete my account', () => { a.sync.prepareWindow(); go('delete'); }, 'btn-quiet', doing !== null)),
            h('div', { class: 'account-row' }, h('p', { class: 'hint', text: several ? 'Signing out takes the progress of all players of this account off this device. It stays in the account.' : 'Signing out takes your progress off this device. It stays in the account.' }), privacy()),
          ],
        };
      }
    }
  };

  // ---------------------------------------------------------------- the dialog

  const close = (): void => ctrl.closeAccount();
  const onKey = (e: KeyboardEvent): void => {
    if (!box || e.defaultPrevented || confirmOpen() || ctrl.state.linkBox) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    // Focus stays in the panel, and keys pressed there are not shortcuts for the screen behind it.
    if (e.key === 'Tab') {
      const order = [...box.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input')], at = order.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      order[at < 0 ? 0 : (at + (e.shiftKey ? order.length - 1 : 1)) % order.length]?.focus();
    }
    if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });
    e.stopPropagation();
  };

  const open = (): void => {
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = h('section', { class: 'account-box panel', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'account-title', tabindex: '-1' } });
    let downOnVeil = false;
    const v = h('div', { class: 'veil account-veil', onclick: (e) => { if (e.target === v && downOnVeil) close(); downOnVeil = false; } }, panel);
    v.addEventListener('pointerdown', (e) => { downOnVeil = e.target === v; });
    box = panel;
    veil = v;
    el.replaceChildren(v);
    document.addEventListener('keydown', onKey, true);
  };
  const shut = (): void => {
    const back = returnTo;
    document.removeEventListener('keydown', onKey, true);
    veil?.remove();
    veil = box = returnTo = null;
    step = 'main';
    say(null);
    if (back?.isConnected) back.focus({ preventScroll: true });
  };

  const update = (): void => {
    if (!ctrl.accounts || !ctrl.state.accountOpen) { if (box) shut(); return; }
    const fresh = !box;
    if (fresh) open();
    // (The saves of the account were found deleted, or somebody else is signed in now: that comes first.)
    const { status } = ctrl.accounts.state;
    if (ASKED_IN[step]?.includes(status) === false) step = 'main';
    drawn++;
    const { title, body } = content(), s0 = since ?? status;
    const kind = `account-${step}-${status === 'syncing' || status === 'waiting' ? 'synced' : status}`;
    const next = h('section', { class: 'account-box panel', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'account-title', tabindex: '-1' } },
      h('div', { class: 'account-head' }, h('b', { id: 'account-title', text: title }), h('button', { class: 'x', attrs: { 'aria-label': 'Close', 'data-account-do': 'close' }, onclick: close }, icon('cross'))),
      h('div', { class: 'account-body', attrs: { 'data-keep': `${kind}:${drawn}`, 'data-account-step': step } }, body,
        // (With one more step to do it stands above the buttons already.)
        said ? (through && step === 'main' && s0 === 'out' ? null : note())
          : doing === 'signIn' || doing === 'delete' ? h('p', { class: 'hint', attrs: { role: 'status' }, text: 'Go on in the window that has opened.' }) : null));
    morph(box!, next);
    if (document.activeElement?.closest('.profile-name') == null) showName();
    if (fresh || (!box!.contains(document.activeElement) && !confirmOpen() && !ctrl.state.linkBox)) box!.focus({ preventScroll: true });
  };

  return { el, update };
}
