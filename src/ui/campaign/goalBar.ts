// The goal and the challenges as a row of signs with numbers, over the picture and on the list.

import { PARTS } from '../../sim/constants';
import type { PartId } from '../../sim/types';
import { h } from '../dom';
import { art } from '../game/pictures';
import type { Art } from '../game/pictures';
import { tilePicture } from '../game/tileArt';
import type { Item, Pill, Sign } from './goals';

const isPart = (s: Sign): s is PartId => PARTS.some(p => p.id === s);
export function signArt(s: Sign): HTMLElement {
  return isPart(s) ? h('i', { class: 'pic part-sign', style: `background-image:url(${tilePicture(s, 30, 22)})` }) : art(s as Art, `ic sign-${s}`);
}
/** A sign with its number, by itself. */
export const signItem = (i: Item): HTMLElement => h('span', { class: 'sign' }, signArt(i.sign), i.text ? h('b', { text: i.text }) : null);

/** A tap says what a sign means. */
export function goalBar(pills: readonly Pill[], tell: (words: string) => void): HTMLElement {
  return h('div', { class: 'goals', attrs: { role: 'group', 'aria-label': 'What this mission asks for', 'data-panel': 'goals' } }, pills.map((p) => {
    const words = `${p.words}${p.state === 'missed' ? ' Not any more in this try.' : ''}${p.earned ? ' You have this cog.' : ''}`;
    return h('button', {
      class: `pill panel goal is-${p.state}${p.earned ? ' earned' : ''}${p.id === 'goal' ? ' main' : ''}${p.twin ? ' twin' : ''}`, title: words, attrs: { 'data-goal': p.id, 'data-state': p.state, 'aria-label': `${p.words}${p.items.map(i => (i.text ? ` ${i.text}.` : '')).join('')}${p.earned ? ' You have this cog.' : ''}` },
      onclick: () => tell(words),
    }, p.items.map(signItem), p.earned ? art('cog', 'ic has-cog') : null);
  }));
}

/** The four cogs of a mission: bright those the player has. */
export function cogRow(cogs: readonly boolean[], label = true): HTMLElement {
  const n = cogs.filter(Boolean).length;
  return h('span', { class: 'cogs', attrs: label ? { role: 'img', 'aria-label': `${n} of ${cogs.length} cogs` } : { 'aria-hidden': 'true' } }, cogs.map(on => art('cog', `ic cog${on ? ' on' : ''}`)));
}
