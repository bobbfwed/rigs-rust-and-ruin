// The statistics on the page: a strip after a round, the table at the end of a match, and everything together.

import type { Room } from '../session/room';
import { wonBy } from '../sim/teams';
import type { MatchCount, SeatCount, StatsDesk } from '../stats/index';
import { awards, get, isEmptyStats } from '../stats/index';
import type { Child } from './dom';
import { h } from './dom';
import { standings } from './gameText';
import { COLORS, emblem } from './icons';
import { teamBadge } from './seatParts';
import { dayText, share, statGroups, withShare } from './statsText';
import './stats.css';

/** What the own rig did in the battle that is over. `dealt`: its damage, as the table of the summary has it. Null: nothing was done, or it is not known. */
export function roundStrip(stats: StatsDesk, before: { seed: number; round: number }, seat: number | null, dealt?: number): HTMLElement | null {
  const { last } = stats, s = seat !== null && last?.seed === before.seed && last.round === before.round ? last.seats[seat] : null;
  // (A quiet round is told by the words of the summary. A row of zeros would only push the rest down.)
  if (!s || !(s.shots || s.hits || s.cores || s.beams || dealt)) return null;
  const cells: [name: string, value: string][] = [['Shots', String(s.shots)], ['Hits', String(s.hits)], ['Hit rate', share(s.hits, s.shots) || '–'], ['Cores destroyed', String(s.cores)], ['Beams broken', String(s.beams)], ...(dealt === undefined ? [] : [['Damage', String(dealt)] as [string, string]])];
  return h('dl', { class: 'round-strip', attrs: { 'aria-label': 'Your round in numbers', 'data-round-strip': '' } }, cells.map(([k, v]) => h('div', null, h('dt', { text: k }), h('dd', { text: v }))));
}

/** Everybody at the end of the match: how it went for them, and what they did. `count`: as far as this page saw the battles. */
export function resultTable(room: Room, count: MatchCount | null, mine: number | null): Child[] {
  const m = room.match;
  if (!m) return [];
  const fought = m.round - 1, all = count !== null && count.rounds.length >= fought, from = count ? Math.min(...count.rounds) : 0;
  const head = ['', 'Player', ...(count ? ['Shots', 'Hits', 'Cores'] : []), 'Rounds'];
  const numbers = (s: SeatCount | null | undefined): string[] => (!count ? [] : s ? [String(s.shots), withShare(s.hits, s.shots), String(s.cores)] : ['–', '–', '–']);
  const won = all ? awards(count.seats) : [];
  return [
    h('table', { class: 'result' },
      h('thead', null, h('tr', null, head.map(t => h('th', { text: t, attrs: { scope: 'col' }, title: t === 'Cores' ? 'Cores of other rigs destroyed' : t === 'Rounds' ? 'Rounds survived' : '' })))),
      h('tbody', null, standings(room).map((s, i) => {
        const rig = m.rigs[s.index], lives = rig?.alive === true;
        return h('tr', { class: s.index === mine ? 'mine' : '', style: `--seat:${COLORS[s.color]}` },
          h('td', { class: 'place', text: String(i + 1) }),
          h('th', { attrs: { scope: 'row' } }, h('span', { class: 'result-who' }, emblem(s.color), m.teams ? teamBadge(m.teams[s.index] === 1 ? 1 : 0) : null, h('b', { class: 'nm', text: s.name }),
            h('span', { class: 'meta', text: wonBy(m, s.index) ? 'Winner' : lives ? 'Still standing' : `Out in round ${rig?.outRound ?? 0}` }))),
          [...numbers(count?.seats[s.index]), String(lives ? fought : Math.max(0, (rig?.outRound ?? 1) - 1))].map(t => h('td', { text: t })));
      }))),
    won.length ? h('ul', { class: 'awards', attrs: { 'data-awards': String(won.length) } }, won.map(a => h('li', null, h('span', { text: `${a.title}: ` }), h('b', { text: room.seats[a.seat]?.name ?? '' }), h('small', { text: a.note })))) : null,
    count && !all ? h('p', { class: 'hint', text: from > 1 ? `Shots, hits, and Cores are counted from round ${from} on: this page did not see the battles before.` : 'This page did not see every battle, so some shots, hits, and Cores are missing.' }) : null,
  ];
}

/** All that was ever counted. The caller gives it a place, and makes it anew when `stats.book` tells of a change. `cogs`: of the campaign. */
export function statsView(stats: StatsDesk, cogs: { have: number; most: number }): HTMLElement {
  const { book } = stats, since = get(book.totals, 'since');
  return h('section', { class: 'stats-view', attrs: { 'aria-label': 'Your statistics', 'data-stats': '' } },
    h('h2', { text: 'Your statistics' }),
    isEmptyStats(book.data) ? h('p', { class: 'hint', text: 'Nothing yet. Play a round, and your shots, hits, and wins are counted here.' }) : [
      h('div', { class: 'stat-groups' }, statGroups(book.totals, cogs).map(g => h('div', { class: 'stat-group' }, h('h3', { text: g.title }), h('dl', null, g.rows.map(([k, v]) => h('div', null, h('dt', { text: k }), h('dd', { text: v }))))))),
      since ? h('p', { class: 'hint', text: `Counted since ${dayText(since)}.` }) : null,
    ]);
}
