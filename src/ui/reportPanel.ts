// The form for reporting a problem, over whatever screen there is. A solo game waits behind it (controller.ts). It is built once when it opens and then only
// changed in places, so that the text, the focus, and a phone's keyboard stay. What was written is kept while the page is open, until it was sent.

import type { AppController } from '../app/controller';
import { sceneOf } from '../app/reportDesk';
import type { Report, ReportKind, Scene } from '../stats/reports';
import { REPORT_KINDS, WORDS_LEAST, WORDS_MOST, facts, wordsOf } from '../stats/reports';
import { confirmOpen } from './confirmDialog';
import { h } from './dom';
import { icon } from './icons';
import type { Snapshot } from './snapshot';
import { snapshot } from './snapshot';
import './report.css';

export function reportPanel(ctrl: AppController, root: HTMLElement): { el: HTMLElement; update(): void } {
  const el = h('div', { class: 'report-host' });
  let box: HTMLElement | null = null, returnTo: HTMLElement | null = null;
  let text = '', kind: ReportKind = 'broken';

  const onKey = (e: KeyboardEvent): void => {
    if (!box || confirmOpen()) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ctrl.closeReport(); return; }
    if (e.key === 'Tab') {
      const order = [...box.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, summary, a[href]')].filter(b => b.offsetParent !== null), at = order.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      order[at < 0 ? 0 : (at + (e.shiftKey ? order.length - 1 : 1)) % order.length]?.focus();
    } else if (!box.contains(document.activeElement)) box.focus({ preventScroll: true });
    // (Keys pressed here are never for the game behind it.)
    e.stopPropagation();
  };

  const open = (): void => {
    const desk = ctrl.reports!;
    returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Both as they are now, before the form lies over them.
    const scene: Scene = sceneOf(ctrl), shot: Snapshot | null = snapshot(ctrl, root), speed = ctrl.visit?.speed ?? null;
    let wanted = false, picture: string | null = null, sending = false;
    const report = (): Report => desk.make(scene, kind, text, speed);

    const area = h('textarea', { class: 'report-text', value: text, attrs: { id: 'report-text', rows: '4', maxlength: String(WORDS_MOST), placeholder: 'What did you do, and what went wrong?' }, oninput: () => { text = area.value; look(); } });
    const count = h('span', { class: 'hint report-count' });
    const kinds = (Object.keys(REPORT_KINDS) as ReportKind[]).map(k => h('button', { attrs: { 'data-kind': k }, onclick: () => { kind = k; look(); } }, REPORT_KINDS[k]));
    const onoff = h('span', { class: 'onoff' }), frame = h('div', { class: 'report-picture', hidden: true });
    const toggle = shot ? h('button', { class: 'switch-row', attrs: { 'data-report': 'picture' }, onclick: () => { void flip(shot); } },
      h('span', null, h('b', { text: 'Send a picture of the game with it' }), h('small', { text: 'You see it here before you send it. Names and the chat are never in it.' })), onoff) : null;
    const flip = async (take: Snapshot): Promise<void> => {
      wanted = !wanted;
      look();
      if (!wanted) { picture = null; return; }
      frame.replaceChildren(h('p', { class: 'hint', text: 'One moment…' }));
      const got = await take();
      if (!wanted) return;
      if (got === null) { wanted = false; frame.replaceChildren(h('p', { class: 'hint', text: 'This browser could not make a picture. Your words are enough.' })); look(); frame.hidden = false; return; }
      picture = got;
      frame.replaceChildren(h('img', { attrs: { src: got, alt: 'The picture that will be sent' } }));
      look();
      frame.scrollIntoView({ block: 'nearest' });
    };
    const more = h('details', { class: 'report-more' }, h('summary', { text: 'What else is sent' }),
      h('p', { class: 'hint', text: 'Only this. No name, no account, no room code, and nothing of the chat.' }),
      h('dl', null, facts(report()).map(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })])));
    const said = h('p', { class: 'report-said', attrs: { role: 'status' } });
    const send = h('button', { class: 'btn btn-warm', attrs: { 'data-report': 'send' }, onclick: () => { void go(); } }, 'Send');
    const cancel = h('button', { class: 'btn btn-quiet', attrs: { 'data-report': 'cancel' }, onclick: () => ctrl.closeReport() }, 'Cancel');
    const body = h('div', { class: 'report-body' },
      h('label', { class: 'label', text: 'What happened?', attrs: { for: 'report-text' } }), area, count,
      h('div', { class: 'seg report-kinds', attrs: { role: 'group', 'aria-label': 'What kind of problem' } }, kinds),
      toggle ?? h('p', { class: 'hint', text: 'No picture from here: this screen shows the names of other players.' }), frame, more);
    const foot = h('div', { class: 'report-foot' }, said, cancel, send);

    const look = (): void => {
      const n = wordsOf(text).length;
      count.textContent = n < WORDS_LEAST ? `At least ${WORDS_LEAST} characters` : n > WORDS_MOST - 200 ? `${WORDS_MOST - n} characters left` : '';
      kinds.forEach(b => { const on = b.dataset.kind === kind; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      toggle?.classList.toggle('on', wanted);
      toggle?.setAttribute('aria-pressed', String(wanted));
      onoff.textContent = wanted ? 'On' : 'Off';
      frame.hidden = !wanted;
      // (While the picture is being made nothing goes out: what is sent is what was seen.)
      send.disabled = sending || n < WORDS_LEAST || (wanted && picture === null);
    };
    const go = async (): Promise<void> => {
      if (send.disabled) return;
      sending = true;
      said.textContent = 'Sending…';
      look();
      const out = await desk.send(report(), wanted ? picture : null), kept = out || desk.waiting > 0;
      sending = false;
      if (kept) { text = ''; kind = 'broken'; }
      if (!box?.contains(foot)) { ctrl.notify(out ? 'Your report was sent. Thank you.' : kept ? 'Your report waits on this device and goes out later.' : 'Your report could not be sent.'); return; }
      if (!kept) { said.textContent = 'It could not be sent, and there is no room to keep it. Please try again later.'; look(); return; }
      const done = h('button', { class: 'btn btn-warm', attrs: { 'data-report': 'done' }, onclick: () => ctrl.closeReport() }, 'Close');
      body.replaceChildren(h('p', { class: 'report-end', attrs: { role: 'status' } }, h('b', { text: out ? 'Thank you. Your report was sent.' : 'Your report could not be sent just now.' }),
        out ? null : ' It is kept on this device and goes out by itself when you play again with a connection.'));
      foot.replaceChildren(done);
      done.focus({ preventScroll: true });
    };

    box = h('section', { class: 'report-box panel', attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'report-title', tabindex: '-1' } },
      h('div', { class: 'settings-head' }, h('b', { id: 'report-title', text: 'Report a problem' }), h('button', { class: 'x', attrs: { 'aria-label': 'Close', 'data-report': 'close' }, onclick: () => ctrl.closeReport() }, icon('cross'))), body, foot);
    look();
    el.replaceChildren(h('div', { class: 'veil report-veil' }, box));
    document.addEventListener('keydown', onKey, true);
    // (On glass the keyboard would cover half of the form before it was read.)
    (matchMedia('(pointer: coarse)').matches ? box : area).focus({ preventScroll: true });
  };
  const shut = (): void => {
    document.removeEventListener('keydown', onKey, true);
    if (document.activeElement instanceof HTMLElement && el.contains(document.activeElement)) document.activeElement.blur();
    el.replaceChildren();
    const back = returnTo;
    box = returnTo = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  return { el, update: (): void => { if (ctrl.state.reportOpen === (box !== null)) return; if (box) shut(); else open(); } };
}
