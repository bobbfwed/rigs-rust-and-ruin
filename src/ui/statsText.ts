// The words and numbers of the statistics, apart from the page that shows them.

import type { Counters, Field } from '../stats/index';
import { get } from '../stats/index';

/** "9 (45%)"; without a shot there is no rate. */
export const share = (part: number, of: number): string => (of > 0 ? `${Math.round((part / of) * 100)}%` : '');
export const withShare = (part: number, of: number): string => (of > 0 ? `${part} (${share(part, of)})` : String(part));
const num = (n: number): string => n.toLocaleString('en-US');
/** "12 m", "3.4 km". */
export const wayText = (metres: number): string => (metres < 1000 ? `${metres} m` : `${num(Math.round(metres / 100) / 10)} km`);
/** "40 s", "12 min", "3 h 5 min". */
export function timeText(secs: number): string {
  if (secs < 60) return `${secs} s`;
  const min = Math.floor(secs / 60);
  return min < 60 ? `${min} min` : `${num(Math.floor(min / 60))} h${min % 60 ? ` ${min % 60} min` : ''}`;
}
/** From days since 1970. */
export const dayText = (day: number): string => new Date(day * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export interface StatGroup { title: string; rows: [name: string, value: string][] }

/** Everything worth reading, in groups. What never happened is left out, apart from what everybody asks about first. `cogs`: those of the campaign, which
 *  may be older than the counting. */
export function statGroups(c: Counters, cogs: { have: number; most: number } = { have: 0, most: 0 }): StatGroup[] {
  const n = (k: Field): number => get(c, k);
  const kind = (name: string, k: 'solo' | 'code' | 'open' | 'live' | 'team'): [string, string][] => (n(k) ? [[name, `${num(n(k))}, won ${num(n(`${k}Won`))}`]] : []);
  const some = (name: string, k: Field, text: (v: number) => string = num): [string, string][] => (n(k) ? [[name, text(n(k))]] : []);
  const groups: StatGroup[] = [
    { title: 'Matches', rows: [['Played', num(n('played'))], ['Won', n('played') ? `${num(n('won'))} (${share(n('won'), n('played'))})` : '0'],
      ...kind('Against bots only', 'solo'), ...kind('With a room code', 'code'), ...kind('In public rooms', 'open'), ...kind('Live', 'live'), ...kind('In teams', 'team'),
      ...some('Rounds', 'rounds'), ...(n('rounds') ? [['Rounds survived', `${num(n('survived'))} (${share(n('survived'), n('rounds'))})`] as [string, string]] : [])] },
    { title: 'Shooting', rows: [['Shots', num(n('shots'))], ['Hits', n('shots') ? `${num(n('hits'))} (${share(n('hits'), n('shots'))})` : '0'], ['Cores destroyed', num(n('cores'))],
      ...some('Most Cores in one match', 'bestCores'), ...some('Beams broken', 'beams'), ...some('Longest hit', 'bestShot', wayText)] },
    { title: 'Your own rigs', rows: [...some('Cores lost', 'lost'), ...some('Fell off the map or sank', 'out'), ...some('Travelled', 'metres', wayText), ...some('Time in battle', 'secs', timeText), ...some('Off the ground', 'air', timeText)] },
    { title: 'Solo missions', rows: n('tries') || cogs.have ? [['Played', num(n('tries'))], ['Completed', n('tries') ? `${num(n('missionWon'))} (${share(n('missionWon'), n('tries'))})` : '0'], ...(cogs.most ? [['Cogs collected', `${num(cogs.have)} of ${num(cogs.most)}`] as [string, string]] : [])] : [] },
  ];
  return groups.filter(g => g.rows.length > 0);
}

/** One line for the profile. */
export function statLine(c: Counters): string {
  const n = (k: Field): number => get(c, k), parts = [`${num(n('played'))} ${n('played') === 1 ? 'match' : 'matches'} played, ${num(n('won'))} won`];
  if (n('shots')) parts.push(`${share(n('hits'), n('shots'))} of ${num(n('shots'))} ${n('shots') === 1 ? 'shot' : 'shots'} hit`);
  if (n('cores')) parts.push(`${num(n('cores'))} ${n('cores') === 1 ? 'Core' : 'Cores'} destroyed`);
  return `${parts.join('. ')}.`;
}
