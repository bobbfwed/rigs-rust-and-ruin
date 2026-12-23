// Parts of a seat that the lobby and the game screen both show.

import type { AppController } from '../app/controller';
import type { BotLevel } from '../session/botLevels';
import { BOT_LEVELS } from '../session/botLevels';
import type { Seat } from '../session/room';
import { seatBotLevel } from '../session/room';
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

/** The host's choice of level for the bot that plays, or will play, a seat. */
export function levelPicker(ctrl: AppController, s: Seat): HTMLElement {
  return choices<BotLevel>(`Level of ${s.name}`, BOT_LEVELS.map(b => ({ v: b.id, label: b.label.replace(' Bot', '') })), seatBotLevel(s), v => ctrl.setBotLevel(s.index, v));
}
