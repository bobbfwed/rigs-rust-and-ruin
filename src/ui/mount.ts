// Mounts the views into the page: picks the view for the controller's screen, redraws on change (at most
// once per frame), keeps the clocks ticking, and shows the notice and the "copy this by hand" box. The
// chat has its own layer, made once (chat/chatDock.ts).

import type { AppController, LinkBox, Screen } from '../app/controller';
import { accountPanel } from './accountPanel';
import { backdrop } from './backdrop';
import { ART } from './menuArt/list';
import { campaignView } from './campaign/campaignView';
import { createChatDock } from './chat/chatDock';
import { closeConfirm, refreshConfirm } from './confirmDialog';
import { h } from './dom';
import { gameView } from './gameView';
import { icon } from './icons';
import { intervalWhile } from './intervalWhile';
import { lobbyView } from './lobbyView';
import type { View } from './menuView';
import { menuView } from './menuView';
import { profilesPanel } from './profilesPanel';
import { publicView } from './publicView';
import { followSettings } from './game/sound';
import { startPads } from './pad/reader';
import { reportPanel } from './reportPanel';
import { settingsPanel } from './settings/settingsPanel';
import { noLongPressMenu } from './touch';
import { turnCover } from './turn';

export function mountApp(root: HTMLElement, ctrl: AppController, version: string): void {
  noLongPressMenu(root.ownerDocument);
  const screenHost = h('div', { class: 'screen-host' });
  const toast = h('div', { class: 'toast', attrs: { role: 'status', 'aria-live': 'polite' }, hidden: true });
  const overlay = h('div', { class: 'overlay-host' });
  // The chat's panel and feed are never rebuilt with the views (a redraw would lose the text being
  // written, the focus and the phone keyboard); the dock updates them in place.
  const chatRoot = h('div', { class: 'chat-root', id: 'chat-root' });
  // The night sky behind every screen: one still picture (sky.svg), drawn once by the browser.
  const sky = h('div', { class: 'sky', attrs: { 'aria-hidden': 'true' } });

  const pictures = backdrop(ART);
  const account = ctrl.accounts ? accountPanel(ctrl) : null;
  const settings = settingsPanel(ctrl), who = ctrl.profiles ? profilesPanel(ctrl) : null;
  const report = ctrl.reports ? reportPanel(ctrl, root) : null;
  root.replaceChildren(sky, pictures.el, screenHost, toast, chatRoot, ...(account ? [account.el] : []), ...(who ? [who.el] : []), settings.el, ...(report ? [report.el] : []), overlay, turnCover(ctrl.fullScreen ?? undefined));
  // (Behind the cover a match against bots stands still.)
  const upright = matchMedia('(orientation: portrait) and (pointer: coarse)'), held = (): void => ctrl.hold('upright', upright.matches);
  upright.addEventListener('change', held);
  ctrl.subscribe(held);
  followSettings(ctrl.settings);
  startPads(ctrl, root);
  const chat = createChatDock(chatRoot, ctrl);

  let screen: Screen | null = null;
  let view: View | null = null;
  let frame = 0;
  let lastBox: LinkBox | null = null;

  const draw = (): void => {
    frame = 0;
    if (ctrl.screen !== screen || !view) {
      // (A field that goes away with its screen takes the phone's keyboard along.)
      if (document.activeElement instanceof HTMLElement && screenHost.contains(document.activeElement)) document.activeElement.blur();
      closeConfirm(); // a question belongs to the screen it was asked on
      view?.unmounted?.();
      screen = ctrl.screen;
      view = screen === 'menu' ? menuView(ctrl, version) : screen === 'campaign' ? campaignView(ctrl) : screen === 'public' ? publicView(ctrl) : screen === 'lobby' ? lobbyView(ctrl) : gameView(ctrl);
      view.update();
      screenHost.replaceChildren(view.el);
      document.body.dataset.screen = screen;
      // (On a small screen the list of rooms covers everything but a few slits: there the quiet sky.)
      pictures.show(screen === 'menu' || (screen === 'public' && innerWidth >= 900 && innerHeight > 500));
      window.scrollTo(0, 0);
      view.mounted?.();
    } else {
      view.update();
    }
    refreshConfirm();
    account?.update();
    who?.update();
    settings.update();
    report?.update();
    chat.update();
    const { notice, linkBox } = ctrl.state;
    // (The end of the match says who won in large letters already.)
    toast.hidden = !notice || (ctrl.room?.phase === 'finished' && notice === ctrl.room.log.at(-1)?.text);
    toast.textContent = notice ?? '';
    if (linkBox !== lastBox) {
      lastBox = linkBox;
      overlay.replaceChildren(...(linkBox ? [linkBoxView(ctrl, linkBox)] : []));
    }
  };

  // A redraw between press and release would swallow the click, so wait for the release. But not when the match
  // goes on: somebody still dragging when the time runs out must see the battle begin.
  let pressed = false;
  let deferred = false;
  let phase = '';
  const schedule = (): void => {
    const room = ctrl.room, now = `${ctrl.screen}:${room?.phase ?? ''}:${room?.match?.round ?? 0}:${ctrl.state.online?.runner.id ?? ''}`;
    if (pressed && now === phase) { deferred = true; return; }
    phase = now;
    if (!frame) frame = requestAnimationFrame(draw);
  };
  document.addEventListener('pointerdown', () => { pressed = true; }, true);
  const release = (): void => {
    pressed = false;
    if (deferred) { deferred = false; setTimeout(schedule, 0); }
  };
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);

  ctrl.subscribe(schedule);
  draw();
  // The clocks (planning time, the running battle) are drawn from the time: only while one runs.
  intervalWhile({
    subscribe: fn => ctrl.subscribe(fn),
    wanted: () => ctrl.screen === 'game' && (ctrl.room?.deadline != null || !!ctrl.state.online?.runner.running),
    tick: schedule,
    ms: 500,
  });
}

function linkBoxView(ctrl: AppController, box: LinkBox): HTMLElement {
  const area = h('textarea', { class: 'linkbox-text', value: box.text, attrs: { readonly: '', rows: '4', spellcheck: 'false', 'aria-label': box.title } });
  const panel = h('div', { class: 'linkbox panel', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': box.title } },
    h('div', { class: 'linkbox-head' }, h('b', { text: box.title }),
      h('button', { class: 'x', attrs: { 'aria-label': 'Close' }, onclick: () => ctrl.dismissLinkBox() }, icon('cross'))),
    h('p', { class: 'hint', text: box.hint }), area,
    h('button', { class: 'btn btn-warm', onclick: () => ctrl.dismissLinkBox() }, 'Done'));
  const veil = h('div', { class: 'veil', onclick: (e) => { if (e.target === veil) ctrl.dismissLinkBox(); } }, panel);
  queueMicrotask(() => { area.focus(); area.select(); });
  return veil;
}
