// The public rooms: a list of rooms anybody may join, and opening one. Reached from the menu, or by an invite link to one room (?open=CODE);
// then only that room is offered, and nothing is downloaded or asked until the player wants to see the others.

import type { AppController } from '../app/controller';
import { BATTLE_LABEL, SIDES_LABEL, payoutLabel } from '../app/lobby';
import type { FoundRoom } from '../account/types';
import { mapName } from '../session/maps';
import { gravityRow } from '../sim/gravity';
import { PRIVACY_PAGE, accountButton } from './accountPanel';
import { messageStrip } from './common';
import type { Child } from './dom';
import { actionButton, h } from './dom';
import { art } from './game/pictures';
import { icon } from './icons';
import { nameRow, nameView } from './lobbyView';
import { mapSketch } from './mapSketch';
import type { View } from './menuView';
import { ABOUT_TEXT, SIGN_IN_TEXT, lookText } from './publicText';
import './public.css';

export function publicView(ctrl: AppController): View { return nameView(ctrl, 'public', () => render(ctrl)); }

function render(ctrl: AppController): Child[] {
  const { invite, busy, relayDown } = ctrl.state;
  return [
    h('header', { class: 'topbar' },
      h('button', { class: 'btn btn-quiet', disabled: busy !== null, attrs: { 'data-do': 'to-menu' }, onclick: () => ctrl.closePublic() }, art('left'), 'Menu'),
      h('h1', { class: 'topbar-title', text: invite ? 'You are invited' : 'Public rooms' }),
      invite ? null : h('button', { class: 'btn btn-quiet', disabled: busy !== null || ctrl.found?.asking === true, attrs: { 'data-do': 'refresh' }, onclick: () => ctrl.refreshPublic() }, 'Refresh')),
    messageStrip(ctrl),
    relayDown ? h('div', { class: 'relay-down' }, h('button', { class: 'btn btn-warm', attrs: { 'data-do': 'code-room' }, onclick: () => { ctrl.closePublic(); void ctrl.host(); } }, icon('host'), 'Open a room with a code')) : null,
    h('p', { class: 'public-about' }, ABOUT_TEXT, ' ', h('a', { text: 'Privacy', attrs: { href: PRIVACY_PAGE } })),
    nameRow(ctrl, false),
    invite ? invited(ctrl, invite) : [opening(ctrl), list(ctrl)],
  ];
}

function invited(ctrl: AppController, code: string): Child {
  const busy = ctrl.state.busy !== null;
  return h('section', { class: 'panel public-invite' },
    h('p', { text: 'Somebody has sent you a link to a public room.' }),
    h('div', { class: 'public-btns' },
      actionButton([icon('play'), 'Join the room'], 'btn btn-warm btn-xl', () => ctrl.joinPublic(code), { disabled: busy }),
      ctrl.hasPublic ? h('button', { class: 'btn btn-quiet', disabled: busy, attrs: { 'data-do': 'all-rooms' }, onclick: () => ctrl.openPublic() }, 'Show all public rooms') : null));
}

/** Opening a room of one's own: only signed in, because everybody may read the list, but not everybody may write in it. */
function opening(ctrl: AppController): Child {
  const phase = ctrl.accounts?.phase, busy = ctrl.state.busy !== null;
  return h('section', { class: 'panel public-host' },
    ctrl.signedIn ? h('p', { text: 'Open a room, and it stands in this list until every seat is taken or you start.' })
      : h('p', { text: phase === 'ready' ? SIGN_IN_TEXT : phase === 'failed' ? 'Opening a room needs the account service, which could not be reached.' : 'Looking whether you are signed in…' }),
    ctrl.signedIn ? actionButton([icon('host'), 'Open a public room'], 'btn btn-warm', () => ctrl.hostPublic(), { disabled: busy }) : phase === 'ready' ? accountButton(ctrl) : null);
}

function list(ctrl: AppController): Child {
  const f = ctrl.found;
  if (!f) return null;
  const said = lookText(f);
  return h('section', { class: 'panel public-list', attrs: { 'aria-label': 'Rooms you can join' } },
    said ? h('p', { class: `look${f.error ? ' warn' : ''}`, attrs: { role: 'status', 'data-look': f.error ?? '' } }, f.asking && !f.known ? h('span', { class: 'spinner' }) : null, h('span', { text: said })) : null,
    f.rooms.length ? h('ul', { class: 'rooms' }, f.rooms.map(r => row(ctrl, r))) : null);
}

function row(ctrl: AppController, r: FoundRoom): HTMLElement {
  const facts = [mapName(r.map), BATTLE_LABEL[r.live ? 'live' : 'planned'], ...(r.teams ? [SIDES_LABEL.teams] : []),
    ...(r.gravity === 'normal' ? [] : [`${gravityRow(r.gravity).name} gravity`]), ...(r.payout === 1 ? [] : [`${payoutLabel(r.payout)} pay`])];
  const join = actionButton('Join', 'btn btn-quiet', () => ctrl.joinPublic(r.code), { disabled: ctrl.state.busy !== null });
  join.setAttribute('aria-label', `Join the room of ${r.host}`);
  return h('li', { class: 'room-row', attrs: { 'data-room': r.code } },
    h('span', { class: 'land', attrs: { 'aria-hidden': 'true' } }, mapSketch(r.map)),
    h('span', { class: 'who' }, h('b', { class: 'nm', text: r.host }), h('span', { class: 'meta', text: facts.join(' · ') })),
    h('span', { class: 'taken' }, h('b', { text: `${r.taken} of ${r.seats}` }), h('small', { text: 'seats taken' })),
    join);
}
