// The campaign: first the three sections, each with its cogs and how many of its missions are completed, and the file that keeps all of it; then the
// missions of the one that was chosen, as tiles.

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
      // (First those that are to be seen; of each section its first one stands on its card.)
      const shown = [...body.querySelectorAll<HTMLElement>('[data-land]')].map(e => e.dataset.land!), id = shown.find(q => !lands.has(q));
      if (id === undefined) return;
      const map = missionMap(mapIdOf(id));
      lands.set(id, map ? sketchOfMap(map) : null);
      const slot = body.querySelector(`[data-land="${id}"]`), made = lands.get(id);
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
    }, h('span', { class: 'land', attrs: { 'aria-hidden': 'true', 'data-land': m.id } }, land?.cloneNode(true) ?? null), h('span', { class: 'num', text: String(n) }), h('span', { class: 'mission-name', text: title }),
    m.open ? cogRow(m.cogs, false) : art('lock', 'ic lock'), next ? h('span', { class: 'next-tag', text: m.progress.tries > 0 ? 'Go on' : 'Next' }) : null));
  };

  const won = (s: SectionView): number => s.missions.filter(m => m.won).length;
  const count = (part: number, all: number, sign: HTMLElement, what: string): HTMLElement => h('span', { class: 'chapter-count' }, sign, h('span', null, h('b', { text: String(part) }), ` / ${all}`), h('small', { text: what }), h('i', { class: 'share', style: `--part:${all > 0 ? (part / all) * 100 : 0}%` }));
  /** One section as a card: the way to its missions. */
  const card = (s: SectionView, before: string, next: string | null): HTMLElement => {
    const gate = gateWords(s, before), there = s.open && s.missions.length > 0, land = s.missions[Math.min(1, s.missions.length - 1)]?.id, goesOn = there && s.missions.some(m => m.id === next);
    return h('li', null, h('button', {
      class: `chapter${there ? '' : ' closed'}${goesOn ? ' next' : ''}`,
      attrs: { 'data-section': String(s.index), 'data-open': String(s.open), 'aria-label': `${s.title}. ${gate ?? ''} ${s.cogs} of ${s.most} cogs, ${won(s)} of ${s.missions.length} missions completed.`, ...(there ? {} : { 'aria-disabled': 'true' }) },
      onclick: () => { if (there) ctrl.openSection(s.index); else ctrl.notify(gate && !s.open ? `${s.title} opens with ${gate}.` : 'Nothing here yet.'); },
    },
    h('span', { class: 'land', attrs: { 'aria-hidden': 'true', ...(land ? { 'data-land': land } : {}) } }, (land && lands.get(land)?.cloneNode(true)) || null),
    h('span', { class: 'num', text: String(s.index + 1) }), goesOn ? h('span', { class: 'next-tag', text: s.cogs > 0 ? 'Go on' : 'Start' }) : null,
    h('span', { class: 'chapter-name', text: s.title }),
    gate ? h('span', { class: 'gate', attrs: { 'data-gate': '' } }, s.open ? null : art('lock'), gate) : null,
    h('span', { class: 'chapter-counts' }, count(s.cogs, s.most, art('cog', 'ic cog on'), 'cogs'), count(won(s), s.missions.length, art('flag'), 'completed'))));
  };
  const missions = (s: SectionView, next: string | null): HTMLElement => h('ol', { class: 'missions', attrs: { 'data-missions': String(s.index) } }, s.missions.map((m, i) => tile(m, i + 1, m.id === next)));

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
    const strip = messageStrip(ctrl), at = ctrl.state.section === null ? undefined : sections[ctrl.state.section], inside = at?.open === true && at.missions.length > 0 ? at : null;
    const tally = (part: number, all: number): HTMLElement => h('span', { class: 'tally all', attrs: { 'aria-label': `${part} of ${all} cogs`, role: 'img', 'data-cogs': String(part) } }, art('cog', 'ic cog on'), h('b', { text: String(part) }), `/ ${all}`);
    const kids: Child[] = inside ? [
      h('header', { class: 'topbar' },
        h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'to-sections' }, onclick: () => ctrl.openSection(null) }, art('left'), 'Campaign'),
        h('h1', { class: 'topbar-title', text: inside.title }),
        h('span', { class: 'tally', attrs: { 'data-completed': String(won(inside)) } }, art('flag'), h('b', { text: String(won(inside)) }), `/ ${inside.missions.length}`, h('span', { class: 'word', text: 'completed' })),
        tally(inside.cogs, inside.most)),
      strip,
      missions(inside, next),
    ] : [
      h('header', { class: 'topbar' },
        h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'to-menu' }, onclick: () => ctrl.closeCampaign() }, art('left'), 'Menu'),
        h('h1', { class: 'topbar-title', text: 'Campaign' }),
        tally(have, most)),
      strip,
      signIn(),
      h('ol', { class: 'chapters' }, sections.map((s, i) => card(s, sections[i - 1]?.title ?? '', next))),
      h('footer', { class: 'keep' },
        c.unkept === null ? null : h('p', { class: 'not-kept', attrs: { 'data-not-kept': c.unkept, role: 'status' }, text: UNKEPT[c.unkept] }),
        h('div', { class: 'keep-row' },
          h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'save-file' }, onclick: () => { ctrl.saveCampaign(); said = { ok: true, text: 'Your progress and designs are in the file.' }; update(); } }, icon('download'), 'Save to file'),
          h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'load-file' }, onclick: () => file.click() }, icon('upload'), 'Load from file'),
          accountButton(ctrl),
          h('p', { class: `said${said?.ok === false ? ' bad' : ''}`, attrs: { 'data-said': '', role: 'status' }, text: said?.text ?? fileText(ctrl.accounts?.state ?? null) }))),
    ];
    const fresh = h('div', { class: 'campaign-body' }, kids);
    // (Another page of it: made anew and seen from its top, not turned into the other one piece by piece.)
    const page = inside ? inside.index : -1;
    if (page !== shownPage) { body.replaceChildren(...fresh.childNodes); shownPage = page; if (el.isConnected) { window.scrollTo(0, 0); toNext(); } } else morph(body, fresh);
    makeLands();
  };
  let shownPage = -2;
  /** The next mission is in view. (Not at once in the first section, where it is anyway.) */
  const toNext = (): void => {
    const at = body.querySelector<HTMLElement>('.mission.next') ?? body.querySelector<HTMLElement>('.mission:not(.locked)');
    if (at && c.cogs.have > 0) at.scrollIntoView({ block: 'center' });
  };

  return {
    el, update,
    mounted(): void {
      // The first time the list opens the offer to sign in is in view, and not what lies further down.
      if (!offered && body.querySelector('[data-sign-in-note]')) { offered = true; return; }
      toNext();
    },
  };
}
