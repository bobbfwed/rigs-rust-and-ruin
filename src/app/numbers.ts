// numbers.html: how much the game is played and how well it runs, and the reports of problems, for its maker. Three parts: the sums of days here, the visits in
// numbersVisits.ts, the reports in numbersReports.ts. The sums of each day are made by src/stats/days.ts; who may read them is decided by the
// rules of the database, not here (docs/statistics.md).

import { accountPlace } from '../account/config';
import { createAccounts } from '../account/firebase';
import type { Person, ProviderId } from '../account/types';
import { AccountError } from '../account/types';
import type { DayField } from '../stats/days';
import { h } from '../ui/dom';
import { reportsPage } from './numbersReports';
import { visitsPage } from './numbersVisits';

const DAYS = 60;
const COLUMNS: readonly [DayField, string, string][] = [
  ['players', 'Players', 'Devices on which somebody played that day (one person with two devices counts twice)'],
  ['fresh', 'New', 'Of these, devices that had never played before'],
  ['phones', 'Touch', 'Of these, phones and tablets'],
  ['minutes', 'Minutes', 'Spent in battles, without building and menus'],
  ['tries', 'Missions', 'Solo missions played, every try'], ['missionWon', 'Completed', 'Of these tries, those that completed the mission'], ['cogs', 'Cogs', 'Cogs collected in missions, each only the first time a player gets it'],
  ['solo', 'Solo', 'Matches against bots'], ['code', 'With code', 'Players who began a match in a room with a code'], ['open', 'Public', 'The same in a public room'],
  ['rounds', 'Rounds', 'Rounds of all matches, counted for each player'],
];
const out = document.getElementById('out')!;
const show = (...c: HTMLElement[]): void => out.replaceChildren(...c);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function table(rows: readonly { day: string; sums: Record<string, unknown> }[]): HTMLElement {
  const most = Math.max(1, ...rows.map(r => num(r.sums.players))), sum = (f: DayField): number => rows.reduce((n, r) => n + num(r.sums[f]), 0);
  const cells = (get: (f: DayField) => number): HTMLElement[] => COLUMNS.map(([f]) => h('td', { text: get(f).toLocaleString('en') }));
  return h('div', { class: 'wide' }, h('table', null,
    h('thead', null, h('tr', null, h('th', { text: 'Day' }), h('th', { class: 'bar', text: 'Players' }), COLUMNS.map(([, name, note]) => h('th', { text: name, title: note })))),
    h('tbody', null, rows.map(r => h('tr', null, h('td', { text: r.day }), h('td', { class: 'bar' }, h('i', { style: `width:${(num(r.sums.players) / most) * 100}%` })), cells(f => num(r.sums[f]))))),
    h('tfoot', null, h('tr', null, h('td', { text: 'All' }), h('td', { class: 'bar' }), cells(sum)))));
}

const place = accountPlace();
if (!place) show(h('p', { text: 'There is no database for this copy of the game.' }));
else {
  const service = createAccounts(place.config, { emulators: place.emulators });
  const door = (p: ProviderId, name: string): HTMLElement => h('button', { text: `Sign in with ${name}`, onclick: () => { service.signIn.signIn(p).catch((e: unknown) => show(h('p', { class: 'bad', text: `That did not work (${e instanceof Error ? e.message : String(e)}).` }), ...doors())); } });
  const doors = (): HTMLElement[] => [h('p', { text: 'Only for the maker of the game. Sign in with the account that has been let in.' }), door('google', 'Google'), door('github', 'GitHub')];
  const daysPage = async (): Promise<HTMLElement[]> => {
    const rows = await service.days(DAYS);
    return [...(rows.length ? [h('p', { text: `The last ${rows.length} days on which anybody played, by the clock of UTC. Everybody is counted without a name; whoever has switched it off is missing, and the numbers are as honest as the browsers that send them.` }), table(rows)] : [h('p', { text: 'Nobody has been counted yet.' })]),
      h('dl', null, COLUMNS.flatMap(([, name, note]) => [h('dt', { text: name }), h('dd', { text: note })]))];
  };
  const visits = visitsPage(service), reports = reportsPage(service);
  /** The parts of the page. Each is read when it is opened, so that nothing is read for nothing. */
  const PARTS = {
    days: { name: 'Days', open: async (into: HTMLElement): Promise<void> => into.replaceChildren(...await daysPage()) },
    visits: { name: 'Visits', open: async (into: HTMLElement): Promise<void> => { into.replaceChildren(visits.el); await visits.load(); } },
    reports: { name: 'Reports', open: async (into: HTMLElement): Promise<void> => { into.replaceChildren(reports.el); await reports.load(); } },
  };
  type PartName = keyof typeof PARTS;
  const load = async (person: Person, part: PartName): Promise<void> => {
    window.location.hash = part;
    const into = h('div', { attrs: { 'data-part': part } }, h('p', { text: 'Loading…' }));
    show(h('nav', null, (Object.keys(PARTS) as PartName[]).map(p => h('button', { class: p === part ? '' : 'plain', text: PARTS[p].name, attrs: { 'data-open': p, 'aria-pressed': String(p === part) }, onclick: () => { void load(person, p); } }))), into);
    try { await PARTS[part].open(into); } catch (e) {
      const no = e instanceof AccountError && e.code === 'DENIED';
      into.replaceChildren(h('p', { class: 'bad', text: no ? 'This account may not read the numbers, or the new rules are not in force yet.' : `The numbers could not be read (${e instanceof Error ? e.message : String(e)}).` }),
        ...(no ? [h('p', null, 'To let it in, make a document in the Firebase console: collection ', h('b', { text: 'admins' }), ', document ID ', h('b', { text: person.uid }), ', with any field. How: docs/statistics.md.')] : []),
        h('button', { text: 'Sign out', onclick: () => { void service.signIn.signOut(); } }));
    }
  };
  service.signIn.prepare();
  service.signIn.watch((person) => { if (person) void load(person, (Object.keys(PARTS) as PartName[]).find(p => `#${p}` === window.location.hash) ?? 'days'); else show(...doors()); });
}
