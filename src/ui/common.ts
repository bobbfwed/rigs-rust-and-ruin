// Pieces shared by the lobby and game screens: the top bar, the connection banner, and small message
// strips.

import type { AppController } from '../app/controller';
import { inMatch } from '../session/room';
import { chatSlot } from './chat/chatDock';
import { askConfirm } from './confirmDialog';
import type { Child } from './dom';
import { h } from './dom';
import { icon, mark } from './icons';

export function connectionWords(ctrl: AppController): string {
  const { online, solo } = ctrl.state;
  const room = ctrl.room;
  if (!online || !room) return '';
  if (solo) return 'Solo, on this device';
  if (online.status !== 'online') return 'Connection trouble';
  if (online.role === 'host') return 'Connected, you are the host';
  const host = room.seats[room.hostSeat]?.name;
  return host ? `Connected, ${host} is the host` : 'Connected';
}

export function topBar(ctrl: AppController, title: Child, extra: Child = null): HTMLElement {
  const ok = ctrl.state.online?.status === 'online';
  return h('header', { class: 'topbar' },
    mark('mark'),
    h('div', { class: 'topbar-title' }, title),
    h('span', { class: `conn ${ok ? 'ok' : 'warn'}` }, icon('wifi'), h('span', { class: 'conn-text', text: connectionWords(ctrl) })),
    extra,
    // The chat button (chat/chatDock.ts) beside Leave.
    ctrl.chatAvailable ? chatSlot('top', true) : null,
    h('button', {
      class: 'btn btn-quiet leave-btn', attrs: { 'aria-label': 'Leave this room' },
      onclick: () => {
        if (!inMatch(ctrl.room) || ctrl.state.online?.status === 'closed') { ctrl.leave(); return; }
        askLeave(ctrl, leaveQuestion(ctrl));
      },
    }, icon('leave'), 'Leave'));
}

export function leaveQuestion(ctrl: AppController): string {
  return ctrl.state.solo ? 'Leave the match? It ends.'
    : `Leave the match? The others continue, and you can come back ${ctrl.isPublic ? 'only by an invite link: a room that plays is not in the list' : 'with the same room code'}.`;
}

/** Ask before leaving. The question closes by itself if this device is no longer in that room. */
function askLeave(ctrl: AppController, question: string): void {
  const online = ctrl.state.online;
  askConfirm({
    question, confirmLabel: 'Leave',
    stillValid: () => online !== null && ctrl.state.online === online,
    onConfirm: () => { if (ctrl.state.online === online) ctrl.leave(); },
  });
}

/** The connection banner (reconnecting, taking over, lost, closed), or null. */
export function connectionBanner(ctrl: AppController): HTMLElement | null {
  const b = ctrl.banner;
  if (!b) return null;
  const button = (label: string, action: string, run: () => unknown, cls = 'btn btn-warm'): HTMLElement =>
    h('button', { class: cls, attrs: { 'data-banner-action': action }, onclick: () => { void run(); } }, label);
  const buttons: Child[] = b.actions.map(a => {
    switch (a) {
      case 'host-copy': return button('Host it from my copy', a, () => ctrl.hostFromMyCopy());
      case 'reload': return button('Refresh', a, () => window.location.reload());
      case 'menu': return button('Back to menu', a, () => ctrl.leave(), 'btn btn-quiet');
      case 'rejoin': return button('Join again', a, () => ctrl.rejoin());
      case 'play-here': return button('Play here instead', a, () => ctrl.playHere());
    }
  });
  const spinning = b.kind === 'reconnecting' || b.kind === 'taking-over' || b.kind === 'sending';
  return h('div', { class: `banner banner-${b.kind}`, attrs: { role: 'status' } },
    h('div', { class: 'banner-text' }, spinning ? h('span', { class: 'spinner' }) : null, h('span', { text: b.text })),
    buttons.length ? h('div', { class: 'banner-actions' }, buttons) : null);
}

/** The busy line, or the error strip with a dismiss button. */
export function messageStrip(ctrl: AppController): HTMLElement | null {
  const s = ctrl.state;
  if (s.busy) return h('div', { class: 'busy', attrs: { role: 'status' } }, h('span', { class: 'spinner' }), s.busy);
  if (!s.error) return null;
  return h('div', { class: 'error', attrs: { role: 'alert' } },
    h('span', { text: s.error }),
    // The host runs another version: the way out is a fresh copy of the page.
    s.errorReload ? h('button', { class: 'btn btn-quiet', attrs: { 'data-error-action': 'reload' }, onclick: () => window.location.reload() }, 'Refresh') : null,
    h('button', { class: 'x', attrs: { 'aria-label': 'Dismiss' }, onclick: () => ctrl.dismissError() }, icon('cross')));
}
