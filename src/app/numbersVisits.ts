// The visits on numbers.html: what src/stats/visitSums.ts makes of the records, as plain tables and bars.

import type { FirebaseAccounts } from '../account/firebase';
import { SHELF_PAGE } from '../account/firebase';
import type { Count, VisitRow, VisitSums } from '../stats/visitSums';
import { byVersion, readVisit, sumsOf } from '../stats/visitSums';
import type { Child } from '../ui/dom';
import { h } from '../ui/dom';
import { MISSIONS } from '../sim/missions/index';
import { choice, dayAgo, sureButton } from './numbersParts';

/** Where a mission stands in the campaign (an id says nothing of that), and what it is called. */
const PLACE = new Map(['s1', 's2', 's3', 's4'].flatMap((s, n) => MISSIONS.filter(m => m.id.startsWith(s)).map((m, k) => [m.id, { at: n * 100 + k, name: `${n + 1}.${k + 1} ${m.title}` }] as const)));
const nameOf = (id: string): string => PLACE.get(id)?.name ?? id;
const inOrder = <T extends { id: string }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => (PLACE.get(a.id)?.at ?? 999) - (PLACE.get(b.id)?.at ?? 999));

/** So many records are read at most before the page asks: the free database allows 50,000 reads in a day. */
const READ_MOST = 6000;
/** Older visits are of no use any more (and public/privacy.html says that they are deleted). */
const KEEP_DAYS = 120;

const n = (v: number): string => Math.round(v).toLocaleString('en');
const one = (v: number): string => v.toLocaleString('en', { maximumFractionDigits: 1 });
const share = (v: number, all: number): string => (all ? `${Math.round((v / all) * 100)}%` : '');
const box = (title: string, note: string, ...c: Child[]): HTMLElement => h('section', { class: title.startsWith('Errors') ? 'card errors' : 'card' }, h('h2', { text: title }), note ? h('p', { class: 'note', text: note }) : null, c);
const none = (): HTMLElement => h('p', { class: 'note', text: 'Nothing yet.' });

/** A list with bars. `all`: what the shares are of. */
function bars(list: readonly Count[], all: number, most = 12, names: Readonly<Record<string, string>> = {}): HTMLElement {
  const top = Math.max(1, ...list.map(c => c.n)), shown = list.slice(0, most), rest = list.slice(most);
  if (!list.some(c => c.n)) return none();
  return h('table', { class: 'bars' }, h('tbody', null, shown.map(c => h('tr', null, h('td', { text: names[c.name] ?? c.name }), h('td', { class: 'bar' }, h('i', { style: `width:${(c.n / top) * 100}%` })), h('td', { text: n(c.n) }), h('td', { class: 'dim', text: share(c.n, all) }))),
    rest.length ? h('tr', null, h('td', { class: 'dim', text: `${rest.length} more` }), h('td'), h('td', { class: 'dim', text: n(rest.reduce((s, c) => s + c.n, 0)) }), h('td')) : null));
}
const grid = (head: readonly [string, string][], rows: readonly (readonly Child[])[]): HTMLElement => h('div', { class: 'wide' }, h('table', null, h('thead', null, h('tr', null, head.map(([t, note]) => h('th', { text: t, title: note })))), h('tbody', null, rows.map(r => h('tr', null, r.map(c => (c instanceof HTMLTableCellElement ? c : h('td', null, c))))))));

const AGES = { first: 'First visit', '1d': 'Since a day', '2-6d': '2 to 6 days', '1-4w': '1 to 4 weeks', '4w+': 'Longer' };
const GAPS = { '1d': 'Within a day', '2-6d': 'After 2 to 6 days', '1-4w': 'After 1 to 4 weeks', '4w+': 'After longer' };
const KIND = { phone: 'Phone', tablet: 'Tablet', computer: 'Computer' }, FROM = { direct: 'Directly', invite: 'By an invitation' }, HANDS = { touch: 'Touch', mouse: 'Mouse', keys: 'Keyboard', pad: 'Controller' };
const MATCH = { solo: 'Against bots', code: 'Room with a code', open: 'Public room' };
const SET = { mute: 'Sound off', rim: 'Ring does not fire', sound: 'Volumes', touch: 'Buttons on the glass', keys: 'Keys', pad: 'Controller buttons' };

function view(s: VisitSums): HTMLElement[] {
  const v = s.visits, back = s.visits - (s.ages[0]?.n ?? 0), busiest = Math.max(1, ...s.missions.map(m => m.tried)), rated = s.likes.reduce((a, b) => a + b, 0);
  return [
    h('div', { class: 'tiles' }, ([['Visits', n(v), ''], ['Minutes of a visit', one(s.length.middle), `half of them between ${one(s.length.low)} and ${one(s.length.high)}`], ['Hours in all', one(s.minutes / 60), ''], ['Came back', share(back, v) || '0%', `${n(back)} visits were not the first of their device`],
      ['Like the game', rated ? share(s.likes[0], rated) : 'no answers', rated ? `${s.likes[0]} yes, ${s.likes[1]} so-so, ${s.likes[2]} no` : '']] as const).map(([name, value, note]) => h('div', { class: 'card tile' }, h('span', { class: 'note', text: name }), h('b', { text: value }), h('span', { class: 'note', text: note })))),
    box('Missions', 'Only players who had not won a mission in an earlier visit are counted under Tried and Won. Stopped: it was the last mission of a visit, and not won.', s.missions.length ? grid(
      [['Mission', ''], ['', ''], ['Tried', 'Visits in which it was tried'], ['Won', 'Visits in which it was won'], ['', 'Won, of those who tried'], ['Tries for a win', 'All their tries, for each of them that won'], ['Cogs', 'Cogs collected in it, each the first time a player got it'], ['All tries', 'Also by those who had won it before'], ['Stopped', 'It was the last mission of a visit, and not won'], ['', 'Stopped, of those who tried']],
      inOrder(s.missions).map(m => [nameOf(m.id), h('td', { class: 'bar two' }, h('i', { class: 'pale', style: `width:${(m.tried / busiest) * 100}%` }), h('i', { style: `width:${(m.won / busiest) * 100}%` })), n(m.tried), n(m.won), h('td', { class: 'dim', text: share(m.won, m.tried) }), m.perWin ? one(m.perWin) : '', n(m.cogs), n(m.tries), n(m.stopped), h('td', { class: 'dim', text: share(m.stopped, m.tried) })])) : none()),
    box('How well it runs', 'The time between two pictures in battles, in thousandths of a second: 17 is 60 pictures in a second, 33 is 30. Slow: one picture in twenty took longer than this. Stalls: half a second or more without a picture, for each visit. The slowest first; a device with very few visits says little.', s.speeds.length ? grid(
      [['Device', ''], ['Visits', ''], ['Usual', 'The middle of all visits'], ['Slow', 'The middle of all visits'], ['Pictures per second', ''], ['Stalls', '']], s.speeds.slice(0, 40).map(d => [d.name, n(d.n), `${n(d.ms)} ms`, `${n(d.slow)} ms`, n(1000 / Math.max(1, d.ms)), one(d.stalls)])) : none()),
    h('div', { class: 'cards' },
      box('How long a visit is', '', bars(s.lengths, v)), box('Where the time goes', 'In minutes.', bars(s.where, s.minutes)),
      box('How long they have been playing', 'Since the first visit of the device.', bars(s.ages, v, 9, AGES)), box('How many visits they have made', 'This one included.', bars(s.been, v, 9, { 1: 'The first' })),
      box('How soon they come back', 'After the visit before.', bars(s.gaps, back, 9, GAPS)),
      box('Matches', '', grid([['', ''], ['Begun', ''], ['Finished', ''], ['Left', '']], s.matches.map(m => [MATCH[m.name], n(m.begun), n(m.finished), n(m.left)]))),
      box('Devices', '', bars(s.kinds, v, 9, KIND)), box('Models', 'Only where the browser tells: Chrome and its relatives on Android, iPhone, and iPad.', bars(s.models, v)),
      box('Systems', '', bars(s.systems, v)), box('Browsers', '', bars(s.browsers, v)), box('Installed or not', '', bars(s.installed, v)), box('Controls', 'A visit may have several.', bars(s.hands, v, 9, HANDS)),
      box('What the device asks for', 'To save data, or less movement.', bars(s.asks, v)), box('Pictures behind the menu', 'When the first record of the visit was made.', bars(s.art, v)),
      box('Versions', '', bars(s.versions, v)), box('How they came', '', bars(s.from, v, 12, FROM)), box('Languages', '', bars(s.languages, v)), box('Settings that were changed', '', bars(s.settings, v, 12, SET)),
      box('Hour of the day', 'On the clock of the device.', bars(s.hours, v, 24)), box('Rooms that could not be reached', '', bars(s.fails, v))),
    box('Errors of the program', 'The first one of each record, the newest version first.', s.errors.length ? grid([['Version', ''], ['Records', ''], ['Error', '']], s.errors.slice(0, 60).map(e => [e.version, n(e.n), h('td', { class: 'text', text: e.text })])) : none()),
  ];
}

export function visitsPage(service: FirebaseAccounts): { el: HTMLElement; load(): Promise<void> } {
  let days = 7, rows: VisitRow[] = [], read = 0, broken = 0, more = false, after = '', version = '', kind = '', run = 0;
  const head = h('div', { class: 'choices' }), said = h('p', { class: 'note' }), body = h('div'), el = h('div', null, head, said, body);
  const draw = (): void => {
    const versions = [...new Set(rows.map(r => r.r.app ?? '?'))].sort(byVersion), kinds = [...new Set(rows.map(r => r.r.kind ?? '?'))].sort();
    if (version && !versions.includes(version)) version = '';
    if (kind && !kinds.includes(kind)) kind = '';
    head.replaceChildren(
      choice('Days', [['7', '7 days'], ['30', '30 days'], ['90', '90 days']], String(days), (x) => { days = Number(x); void load(); }),
      choice('Version', [['', 'All versions'], ...versions.map((x): [string, string] => [x, x])], version, (x) => { version = x; draw(); }),
      choice('Device', [['', 'All devices'], ...kinds.map((x): [string, string] => [x, KIND[x as keyof typeof KIND] ?? x])], kind, (x) => { kind = x; draw(); }),
      sureButton(`Delete visits older than ${KEEP_DAYS} days`, 'Really delete them?', clean));
    const mine = rows.filter(r => (!version || r.r.app === version) && (!kind || r.r.kind === kind));
    said.replaceChildren(`${n(read)} records read${broken ? `, ${n(broken)} of them unreadable` : ''}; ${n(mine.length)} are shown. `, more ? h('button', { text: 'Read more', onclick: () => { void go(run); } }) : '');
    body.replaceChildren(...(mine.length ? view(sumsOf(mine)) : [none()]));
  };
  const go = async (mine: number): Promise<void> => {
    const until = read + READ_MOST;
    for (more = true; more && read < until;) {
      said.textContent = `Reading… ${n(read)} records so far.`;
      const page = await service.shelf('visits', dayAgo(days - 1), '9999', after || undefined);
      if (mine !== run) return;
      for (const d of page) { const row = readVisit(d.id, d.data); if (row) rows.push(row); else broken++; }
      read += page.length;
      after = page.at(-1)?.id ?? after;
      more = page.length === SHELF_PAGE.visits;
    }
    draw();
  };
  const load = async (): Promise<void> => { run++; rows = []; read = broken = 0; after = ''; await go(run); };
  const clean = async (say: (text: string) => void): Promise<void> => {
    let gone = 0;
    for (;;) {
      const page = await service.shelf('visits', '2000', dayAgo(KEEP_DAYS));
      if (page.length === 0) break;
      gone += await service.clear('visits', page.map(d => d.id));
      say(`Deleted ${n(gone)}…`);
    }
    say(gone ? `${n(gone)} deleted` : 'There are none that old');
  };
  return { el, load };
}
