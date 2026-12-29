// The card after a try at a mission: whether it was won, which cogs that brought, or what went wrong, and where to go from here.

import type { Tried } from '../../app/missionDesk';
import type { MissionDef } from '../../sim/missions/types';
import type { Child } from '../dom';
import { h } from '../dom';
import { art } from '../game/pictures';
import { line } from '../lines';
import type { LineKind } from '../lines';
import { hasTwin } from '../../render/metals';
import { signItem } from './goalBar';
import { challengeItem, challengeWords, exact } from './goals';

export interface CardHost {
  /** The same rig once more, at once. */
  again(): void;
  /** Back to building. */
  build(): void;
  /** It was lost because the Core came out of its cradle, where it had to arrive in it. */
  stranded: boolean;
  /** Null: there is no next one now. */
  next: (() => void) | null;
  missions(): void;
  /** The hint of the mission, once it may be had; `shown`: it is on the card. */
  hint: { shown: boolean; show(): void } | null;
}

const WHY: Record<NonNullable<Tried['result']['why']>, { title: string; line: LineKind }> = {
  core: { title: 'The Core is lost', line: 'tryCore' }, time: { title: 'Time is up', line: 'tryTime' }, ward: { title: 'Your friend is lost', line: 'tryWard' }, cargo: { title: 'The cargo is lost', line: 'tryCargo' },
};

/** What the card says: the heading, and a dry line by the number of the try. */
export function cardWords(def: MissionDef, t: Tried, tries: number, stranded = false): { title: string; line: string } {
  if (t.result.won) return { title: 'Mission complete', line: line(t.cogs === 15 ? 'tryFull' : 'tryWon', tries) };
  const wards = def.foes.filter(f => f.ward).map(f => f.name), w = WHY[t.result.why ?? 'time'];
  return { title: stranded ? 'The Core came out of its cradle' : t.result.why === 'ward' && wards.length === 1 ? `${wards[0]} is lost` : w.title, line: line(w.line, tries, { a: wards.length === 1 ? wards[0]! : 'Your friend' }) };
}

export function tryCard(def: MissionDef, t: Tried, tries: number, o: CardHost): HTMLElement {
  const { result: r, recorded: q } = t, words = cardWords(def, t, tries, o.stranded);
  const cog = (n: 0 | 1 | 2 | 3, foot: Child, about: string): HTMLElement => {
    // (With two of a kind each has the metal of what it is for.)
    const twin = n > 0 && hasTwin(def, n - 1), sign = twin ? challengeItem(def, (n - 1) as 0 | 1 | 2).sign : 'cog', second = sign === 'cog2' || sign === 'lamp2';
    const has = (t.cogs & (1 << n)) !== 0, fresh = q.fresh[n] === true;
    return h('li', { class: `won-cog${has ? ' on' : ''}${fresh ? ' fresh' : ''}${twin ? ' twin' : ''}${second ? ' second' : ''}`, style: `--n:${n}`, attrs: { 'data-cog': String(n), 'data-has': String(has), 'data-fresh': String(fresh), 'aria-label': `${about} ${has ? (fresh ? 'New.' : 'Yours.') : 'Not yet.'}`, title: about } }, art(second ? 'cog2' : 'cog', 'ic big-cog'), h('span', { class: 'foot' }, foot));
  };
  const best = q.progress.missions[t.id];
  const button = (id: string, a: HTMLElement | null, text: string, cls: string, run: () => void, key = ''): HTMLElement => h('button', { class: `btn ${cls}`, attrs: { 'data-do': id }, onclick: run }, a, h('span', { text }), key ? h('kbd', { text: key }) : null);
  return h('div', { class: `sheet panel try-card${r.won ? ' won' : ' lost'}`, attrs: { role: 'dialog', 'aria-label': words.title, 'data-panel': 'sheet', 'data-sheet': 'try', 'data-won': String(r.won) } },
    h('div', { class: 'try-head' }, h('small', { text: def.title }), h('h2', { text: words.title })),
    h('div', { class: 'scrolls try-body' },
      h('ol', { class: 'won-cogs' }, cog(0, h('span', { class: 'sign' }, art('flag'), h('b', { text: 'Win' })), 'Win the mission.'), ([0, 1, 2] as const).map(i => cog((i + 1) as 1 | 2 | 3, signItem(challengeItem(def, i)), challengeWords(def, i)))),
      r.won ? h('p', { class: 'numbers' },
        h('span', null, art('clock'), h('b', { attrs: { 'data-time': '' }, text: exact(r.ticks) }), q.faster && !q.first ? h('em', { text: 'new best' }) : best?.best !== undefined && best.best < r.ticks ? h('small', { text: `best ${exact(best.best)}` }) : null),
        h('span', null, art('coin'), h('b', { text: String(r.spent) }), q.cheaper && !q.first ? h('em', { text: 'new best' }) : best?.least !== undefined && best.least < r.spent ? h('small', { text: `best ${best.least}` }) : null)) : null,
      h('p', { class: 'words', text: words.line }),
      t.opened.map(title => h('p', { class: 'gate-open', attrs: { 'data-opened': title } }, art('cog'), h('b', { text: `${title} is open` }))),
      o.hint?.shown ? h('p', { class: 'hint-line', attrs: { 'data-hint-line': '' } }, art('bulb'), h('span', { text: def.hint })) : null),
    h('div', { class: 'try-foot' },
      button('missions', null, 'Missions', 'btn-quiet', () => o.missions()),
      o.hint && !o.hint.shown ? button('hint', art('bulb'), 'Hint', 'btn-quiet', () => o.hint!.show()) : null,
      button('build', art('rig'), 'Change rig', 'btn-cool', () => o.build(), 'B'),
      button('again', art('again'), 'Drive again', o.next ? 'btn-cool' : 'btn-warm', () => o.again(), 'R'),
      o.next ? button('next', art('right'), 'Next mission', 'btn-warm', () => o.next!()) : null));
}
