// The list of missions: three sections with their missions as tiles, how many cogs each has brought, and which one comes
// next. Below it the file that keeps all of it.

import type { AppController } from '../../app/controller';
import type { MissionView, SectionView } from '../../campaign';
import { missionById } from '../../sim/index';
import { mapIdOf, missionMap } from '../../sim/missions/index';
import { accountButton } from '../accountPanel';
import { fileText, signInNote } from '../accountText';
import { messageStrip } from '../common';
import { h, morph } from '../dom';
import type { Child } from '../dom';
import { art } from '../game/pictures';
import { icon } from '../icons';
import { sketchOfMap } from '../mapSketch';
import type { View } from '../menuView';
import { cogRow } from './goalBar';
import './campaign.css';

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What stands at the head of a section that is still closed, or has nothing in it yet. */
export function gateWords(s: SectionView, before: string): string | null {
  if (!s.open) return s.missing > 0 ? `${plural(s.missing, 'more cog')} from ${before}` : `After ${before}`;
  return s.missions.length ? null : 'Nothing here yet';
}
/** The mission to play next: the first one that is open and was not won yet. */
export const nextOf = (sections: readonly SectionView[]): string | null => sections.flatMap(s => s.missions).find(m => m.open && !m.won)?.id ?? null;

/** What this device does not keep, in words: always with the way out. */
export const UNKEPT = {
  progress: 'This device cannot keep your progress. Save it to a file before you close the page.',
  designs: 'This device has no room for your last design. Save it to a file before you close the page.',
  builds: 'Your cogs are kept, but this device has no room for all your last rigs. Save to a file to keep them, too.',
} as const;

/** The offer to sign in: whether it was put aside, and whether it was in view, since the page was opened. */
let notNow = false, offered = false;

export function campaignView(ctrl: AppController): View {
  const c = ctrl.campaign;
  let said: { ok: boolean; text: string } | null = null;

  const file = h('input', { type: 'file', class: 'file-pick', attrs: { accept: '.json,application/json', 'aria-label': 'Load the campaign from a file', tabindex: '-1' } });
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    f.text().then(text => { said = ctrl.loadCampaign(text); }, () => { said = { ok: false, text: 'That file could not be read.' }; }).finally(update);
  });

  const body = h('div', { class: 'campaign-body' });
  const el = h('main', { class: 'screen campaign' }, body, file);

  // The pictures of the land are made one by one once the list stands there: making one takes a few milliseconds.
  const lands = new Map<string, HTMLElement | null>();
  let making = 0;
  const makeLands = (): void => {
    if (making) return;
    making = window.setTimeout(() => {
      making = 0;
      if (!el.isConnected) return;
      const id = c.ids.find(q => !lands.has(q));
      if (id === undefined) return;
      const map = missionMap(mapIdOf(id));
      lands.set(id, map ? sketchOfMap(map) : null);
      const slot = body.querySelector(`[data-mission="${id}"] .land`), made = lands.get(id);
      if (slot && made) slot.replaceChildren(made.cloneNode(true));
      makeLands();
    }, 12);
  };

  const tile = (m: MissionView, n: number, next: boolean): HTMLElement => {
    const title = missionById(m.id)?.title ?? m.id, land = lands.get(m.id);
    return h('li', null, h('button', {
      class: `mission${m.open ? '' : ' locked'}${m.won ? ' won' : ''}${next ? ' next' : ''}`,
      attrs: { 'data-mission': m.id, 'data-open': String(m.open), 'aria-label': `Mission ${n}, ${title}. ${m.open ? `${m.cogs.filter(Boolean).length} of 4 cogs.${next ? ' Next.' : ''}` : 'Closed.'}`, ...(m.open ? {} : { 'aria-disabled': 'true' }) },
      onclick: () => { if (m.open) void ctrl.playMission(m.id); else ctrl.notify('Win one of the open missions first.'); },
    }, h('span', { class: 'land', attrs: { 'aria-hidden': 'true' } }, land?.cloneNode(true) ?? null), h('span', { class: 'num', text: String(n) }), h('span', { class: 'mission-name', text: title }),
    m.open ? cogRow(m.cogs, false) : art('lock', 'ic lock'), next ? h('span', { class: 'next-tag', text: m.progress.tries > 0 ? 'Go on' : 'Next' }) : null));
  };

  const section = (s: SectionView, before: string, next: string | null): HTMLElement => {
    const gate = gateWords(s, before);
    return h('section', { class: `chapter${s.open ? '' : ' closed'}${s.missions.length ? '' : ' empty'}`, attrs: { 'data-section': String(s.index), 'data-open': String(s.open) } },
      h('div', { class: 'chapter-head' }, h('small', { text: String(s.index + 1) }), h('h2', { text: s.title }),
        gate ? h('span', { class: 'gate', attrs: { 'data-gate': '' } }, s.open ? null : art('lock'), gate) : h('span', { class: 'tally' }, art('cog', 'ic cog on'), h('b', { text: String(s.cogs) }), `/ ${s.most}`)),
      s.missions.length ? h('ol', { class: 'missions' }, s.missions.map((m, i) => tile(m, i + 1, m.id === next))) : null);
  };

  /** Not required, and said so; "Not now" puts it aside until the game is opened again. */
  const signIn = (): HTMLElement | null => {
    const note = notNow ? null : signInNote(ctrl.accounts?.state ?? null);
    return note && h('section', { class: 'sign-in-note', attrs: { 'data-sign-in-note': '', 'aria-label': 'Saving your progress' } },
      h('div', null, h('b', { text: note.title }), h('p', { text: note.text })),
      h('div', { class: 'sign-in-btns' },
        h('button', { class: 'btn btn-warm', attrs: { 'data-do': 'note-sign-in', 'aria-haspopup': 'dialog' }, onclick: () => ctrl.openAccount() }, icon('person'), 'Sign in'),
        h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'note-not-now' }, onclick: () => { notNow = true; update(); } }, 'Not now')));
  };

  const update = (): void => {
    const sections = c.sections(), next = nextOf(sections), { have, most } = c.cogs;
    const strip = messageStrip(ctrl);
    const kids: Child[] = [
      h('header', { class: 'topbar' },
        h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'to-menu' }, onclick: () => ctrl.closeCampaign() }, art('left'), 'Menu'),
        h('h1', { class: 'topbar-title', text: 'Campaign' }),
        h('span', { class: 'tally all', attrs: { 'aria-label': `${have} of ${most} cogs`, role: 'img', 'data-cogs': String(have) } }, art('cog', 'ic cog on'), h('b', { text: String(have) }), `/ ${most}`)),
      strip,
      signIn(),
      h('div', { class: 'chapters' }, sections.map((s, i) => section(s, sections[i - 1]?.title ?? '', next))),
      h('footer', { class: 'keep' },
        c.unkept === null ? null : h('p', { class: 'not-kept', attrs: { 'data-not-kept': c.unkept, role: 'status' }, text: UNKEPT[c.unkept] }),
        h('div', { class: 'keep-row' },
          h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'save-file' }, onclick: () => { ctrl.saveCampaign(); said = { ok: true, text: 'Your progress and designs are in the file.' }; update(); } }, icon('download'), 'Save to file'),
          h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'load-file' }, onclick: () => file.click() }, icon('upload'), 'Load from file'),
          accountButton(ctrl),
          h('p', { class: `said${said?.ok === false ? ' bad' : ''}`, attrs: { 'data-said': '', role: 'status' }, text: said?.text ?? fileText(ctrl.accounts?.state ?? null) }))),
    ];
    const fresh = h('div', { class: 'campaign-body' }, kids);
    morph(body, fresh);
    makeLands();
  };

  return {
    el, update,
    mounted(): void {
      // The first time the list opens the offer to sign in is in view, and not the next mission further down.
      if (!offered && body.querySelector('[data-sign-in-note]')) { offered = true; return; }
      // (Coming back from a mission: that one, or the next, is in view.)
      const at = body.querySelector<HTMLElement>('.mission.next') ?? body.querySelector<HTMLElement>('.mission:not(.locked)');
      if (at && c.cogs.have > 0) at.scrollIntoView({ block: 'center' });
    },
  };
}
