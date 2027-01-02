// The reports of problems on numbers.html: the newest first, with the picture the player sent, to be marked as done or deleted.

import type { FirebaseAccounts } from '../account/firebase';
import { SHELF_PAGE } from '../account/firebase';
import type { ReportKind } from '../stats/reports';
import { REPORT_KINDS, facts, readReport } from '../stats/reports';
import { byVersion } from '../stats/visitSums';
import { h } from '../ui/dom';
import { choice, dayAgo, sureButton } from './numbersParts';

type Read = NonNullable<ReturnType<typeof readReport>> & { id: string };
/** So many days are read at once. */
const STEP = 30;

export function reportsPage(service: FirebaseAccounts): { el: HTMLElement; load(): Promise<void> } {
  let all: Read[] = [], from = 0, version = '', kind = '', open = 'open', broken: string[] = [];
  const head = h('div', { class: 'choices' }), said = h('p', { class: 'note' }), list = h('div'), el = h('div', null, head, said, list);
  const release = (r: Read): string => r.report.app.split('+')[0]!;

  const card = (r: Read): HTMLElement => {
    const { report } = r, place = [report.mission || report.map, report.phase, report.round ? `round ${report.round}` : ''].filter(Boolean).join(', ');
    const mark = h('button', { class: 'plain', text: r.done ? 'Open again' : 'Done', attrs: { 'data-report': 'done' }, onclick: () => {
      mark.disabled = true;
      service.reportDone(r.id, !r.done).then(() => { r.done = !r.done; draw(); }, (e: unknown) => { mark.disabled = false; mark.textContent = `That did not work (${e instanceof Error ? e.message : String(e)})`; });
    } });
    const picture = r.pic ? h('img', { attrs: { src: r.pic, alt: 'The picture sent with it', loading: 'lazy' }, onclick: () => picture!.classList.toggle('large') }) : null;
    return h('article', { class: `card report${r.done ? ' done' : ''}`, attrs: { 'data-id': r.id } },
      h('header', null, h('b', { text: REPORT_KINDS[report.kind] }), h('span', { class: 'note', text: `${report.at.replace('T', ' ').replace('Z', '')} UTC, version ${report.app}${place ? `, ${place}` : ''}, ${report.device.model || report.device.kind}, ${report.device.sys}, ${report.device.web}` })),
      h('p', { class: 'said', text: report.text }), picture,
      h('details', null, h('summary', { text: 'Everything else' }), h('dl', null, facts(report).map(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]))),
      h('div', null, mark, sureButton('Delete', 'Really delete it?', async () => { await service.clear('reports', [r.id]); all = all.filter(q => q !== r); draw(); })));
  };
  const draw = (): void => {
    const versions = [...new Set(all.map(release))].sort(byVersion);
    if (version && !versions.includes(version)) version = '';
    head.replaceChildren(
      choice('State', [['open', 'Not done yet'], ['done', 'Done'], ['', 'All']], open, (x) => { open = x; draw(); }),
      choice('Version', [['', 'All versions'], ...versions.map((x): [string, string] => [x, x])], version, (x) => { version = x; draw(); }),
      choice('Kind', [['', 'Every kind'], ...Object.entries(REPORT_KINDS)], kind, (x) => { kind = x; draw(); }),
      h('button', { class: 'plain', text: `Read ${STEP} days further back`, onclick: () => { void more(); } }),
      broken.length ? sureButton(`Delete ${broken.length} unreadable`, 'Really delete them?', async () => { await service.clear('reports', broken); broken = []; draw(); }) : '');
    const shown = all.filter(r => (open === '' || r.done === (open === 'done')) && (!version || release(r) === version) && (!kind || r.report.kind === (kind as ReportKind)));
    said.textContent = `${all.length} reports of the last ${from} days read; ${shown.length} are shown.`;
    list.replaceChildren(...shown.map(card));
  };
  const more = async (): Promise<void> => {
    said.textContent = 'Reading…';
    const to = from === 0 ? '9999' : dayAgo(from - 1), begin = dayAgo(from + STEP - 1);
    for (let after = '', full = true; full;) {
      const page = await service.shelf('reports', begin, to, after || undefined);
      for (const d of page) { const r = readReport(d.data); if (r) all.push({ ...r, id: d.id }); else broken.push(d.id); }
      after = page.at(-1)?.id ?? after;
      full = page.length === SHELF_PAGE.reports;
    }
    from += STEP;
    // (The place within a day is taken at random: the time says which came first.)
    all.sort((a, b) => (a.report.at < b.report.at ? 1 : a.report.at > b.report.at ? -1 : a.id < b.id ? 1 : -1));
    draw();
  };
  return { el, load: async (): Promise<void> => { all = []; broken = []; from = 0; await more(); } };
}
