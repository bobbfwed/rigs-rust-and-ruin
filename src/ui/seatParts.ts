// Parts of a seat that the lobby and the game screen both show.

import type { AppController } from '../app/controller';
import type { BotLevel } from '../session/botLevels';
import { BOT_LEVELS } from '../session/botLevels';
import type { Seat, Team } from '../session/room';
import { TEAM_NAMES, seatBotLevel } from '../session/room';
import type { Child } from './dom';
import { actionButton, h } from './dom';

/** A row of choices of which one is on. */
export function choices<T extends string | number>(name: string, items: readonly { v: T; label: string; note?: string; picture?: HTMLElement | null }[], cur: T, set: (v: T) => unknown): HTMLElement {
  return h('span', { class: `seg${items.some(it => it.picture) ? ' pictures' : ''}`, attrs: { role: 'group', 'aria-label': name } }, items.map((it): Child => {
    const b = actionButton(it.picture ? [it.picture, h('b', { text: it.label }), it.note ? h('small', { text: it.note }) : null] : it.label, it.v === cur ? 'on' : '', () => (it.v === cur ? undefined : set(it.v)));
    b.setAttribute('aria-pressed', String(it.v === cur));
    return b;
  }));
}

/** A team's letter in its own shape (A round, B square), so that nobody has to go by a colour. */
export function teamBadge(team: Team, cls = ''): HTMLElement {
  return h('span', { class: `team-badge t${team}${cls ? ` ${cls}` : ''}`, attrs: { role: 'img', 'aria-label': TEAM_NAMES[team] }, text: team === 0 ? 'A' : 'B' });
}

/** The badge as a button that moves the seat to the other team. */
export function teamSwitch(ctrl: AppController, s: Seat, who: string): HTMLElement {
  const other: Team = s.team === 0 ? 1 : 0;
  const title = `${who}: ${TEAM_NAMES[s.team]}. Move to ${TEAM_NAMES[other]}`;
  const b = actionButton([teamBadge(s.team), h('span', { class: 'swap', attrs: { 'aria-hidden': 'true' }, text: '⇄' })], 'team-switch', () => ctrl.setTeam(s.index, other), { title });
  b.setAttribute('aria-label', title);
  return b;
}

/** The host's choice of level for the bot that plays, or will play, a seat. */
export function levelPicker(ctrl: AppController, s: Seat): HTMLElement {
  return choices<BotLevel>(`Level of ${s.name}`, BOT_LEVELS.map(b => ({ v: b.id, label: b.label.replace(' Bot', '') })), seatBotLevel(s), v => ctrl.setBotLevel(s.index, v));
}
