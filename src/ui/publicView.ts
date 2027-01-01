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
import { SIGN_IN_TEXT, listNote, refreshText } from './publicText';
import './public.css';

export function publicView(ctrl: AppController): View { return nameView(ctrl, 'public', () => render(ctrl)); }

function render(ctrl: AppController): Child[] {
  const { invite, busy, relayDown } = ctrl.state;
  // (Two boxes that are always there: what comes and goes in the first must not push the name field out of its place while somebody types in it.)
  return [h('div', { class: 'public-box' },
    h('header', { class: 'topbar' },
      h('button', { class: 'btn btn-quiet', disabled: busy !== null, attrs: { 'data-do': 'to-menu' }, onclick: () => ctrl.closePublic() }, art('left'), 'Back'),
      h('h1', { class: 'topbar-title', text: invite ? 'You are invited' : 'Public rooms' })),
    h('div', { class: 'messages' }, messageStrip(ctrl),
      relayDown ? h('div', { class: 'relay-down' }, h('button', { class: 'btn btn-warm', attrs: { 'data-do': 'code-room' }, onclick: () => { ctrl.closePublic(); void ctrl.host(); } }, icon('host'), 'Open a room with a code')) : null),
    h('div', { class: 'public-top panel' }, nameRow(ctrl, false), invite ? invited(ctrl, invite) : opening(ctrl)),
    invite ? null : list(ctrl),
    h('p', { class: 'foot' }, h('a', { text: 'Privacy', attrs: { href: PRIVACY_PAGE } })))];
}

function invited(ctrl: AppController, code: string): Child {
  const busy = ctrl.state.busy !== null;
  return h('section', { class: 'public-invite' },
    h('p', { text: 'Somebody has sent you a link to a public room.' }),
    h('div', { class: 'public-btns' },
      actionButton([icon('play'), 'Join the room'], 'btn btn-warm btn-xl', () => ctrl.joinPublic(code), { disabled: busy }),
      ctrl.hasPublic ? h('button', { class: 'btn btn-quiet', disabled: busy, attrs: { 'data-do': 'all-rooms' }, onclick: () => ctrl.openPublic() }, 'Show all public rooms') : null));
}

/** Opening a room of one's own: only signed in, because everybody may read the list, but not everybody may write in it. */
function opening(ctrl: AppController): Child {
  const phase = ctrl.accounts?.phase, busy = ctrl.state.busy !== null;
  return h('section', { class: 'public-host' },
    ctrl.signedIn ? h('p', { text: 'Open a room, and it stands in this list until every seat is taken or you start.' })
      : h('p', { text: phase === 'ready' ? SIGN_IN_TEXT : phase === 'failed' ? 'Opening a room needs the account service, which could not be reached.' : 'Looking whether you are signed in…' }),
    ctrl.signedIn ? actionButton([icon('host'), 'Open a public room'], 'btn btn-warm', () => ctrl.hostPublic(), { disabled: busy }) : phase === 'ready' ? accountButton(ctrl) : null);
}

/** The table of rooms. Its heading row is always there; that there is no room, or why, is said in a row of it. */
function list(ctrl: AppController): Child {
  const f = ctrl.found;
  if (!f) return null;
  const note = listNote(f);
  return h('section', { class: 'panel public-list' },
    h('div', { class: 'list-head' },
      h('h2', { text: 'Rooms you can join', id: 'rooms-title' }),
      // (Its place is kept while nothing is asked, so nothing moves.)
      h('span', { class: `spinner${f.asking ? '' : ' still'}`, attrs: { 'aria-hidden': 'true' } }),
      h('span', { class: 'hint', text: refreshText(f) }),
      // Not disabled while the list is asked for, which it is every few seconds: it would flicker, and lose the focus.
      h('button', { class: 'btn btn-quiet', disabled: ctrl.state.busy !== null, attrs: { 'data-do': 'refresh' }, onclick: () => ctrl.refreshPublic() }, 'Refresh')),
    h('table', { class: 'rooms', attrs: { 'aria-labelledby': 'rooms-title' } },
      h('thead', null, h('tr', null,
        ['Host', 'Map', 'Battle', 'Seats'].map((t, i) => h('th', { class: COLUMNS[i]!, text: t, attrs: { scope: 'col' } })),
        h('th', { class: 'go', attrs: { scope: 'col' } }, h('span', { class: 'only-read', text: 'Join' })))),
      h('tbody', null,
        f.rooms.map(r => row(ctrl, r)),
        note ? h('tr', { class: `room-note${f.error ? ' warn' : ''}${f.rooms.length ? ' small' : ''}`, attrs: { 'data-look': f.error ?? '' } },
          h('td', { attrs: { colspan: '5' } }, h('div', { attrs: { role: 'status' } }, h('p', { text: note.text }), note.hint ? h('p', { class: 'hint', text: note.hint }) : null))) : null)));
}
const COLUMNS = ['host', 'map', 'kind', 'taken'] as const;

function row(ctrl: AppController, r: FoundRoom): HTMLElement {
  const kind = BATTLE_LABEL[r.live ? 'live' : 'planned'];
  const extras = [...(r.teams ? [SIDES_LABEL.teams] : []), ...(r.gravity === 'normal' ? [] : [`${gravityRow(r.gravity).name} gravity`]), ...(r.payout === 1 ? [] : [`${payoutLabel(r.payout)} pay`])];
  const join = actionButton('Join', 'btn btn-quiet', () => ctrl.joinPublic(r.code), { disabled: ctrl.state.busy !== null });
  join.setAttribute('aria-label', `Join the room of ${r.host}`);
  return h('tr', { class: 'room-row', attrs: { 'data-room': r.code } },
    h('th', { class: 'host', attrs: { scope: 'row' } }, h('span', { class: 'nm', text: r.host }),
      // On a narrow phone the next two columns are folded into this line.
      h('span', { class: 'meta folded', text: [mapName(r.map), kind, ...extras].join(' · ') })),
    h('td', { class: 'map' }, h('div', { class: 'map-of' }, h('span', { class: 'land', attrs: { 'aria-hidden': 'true' } }, mapSketch(r.map)), h('span', { text: mapName(r.map) }))),
    h('td', { class: 'kind' }, h('span', { text: kind }), extras.length ? h('span', { class: 'meta', text: extras.join(' · ') }) : null),
    h('td', { class: 'taken' }, h('b', { text: `${r.taken} of ${r.seats}` }), h('small', { text: 'taken' })),
    h('td', { class: 'go' }, join));
}
