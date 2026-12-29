// Designs: the rig as it stands kept under a name, and put up again in any mission whose shop and money allow it. In the menu
// of a mission, where nobody meets it who does not look for it.

import { DESIGNS_MAX, DESIGN_NAME_MAX, designOps } from '../../campaign';
import type { Campaign, Design, DesignSteps } from '../../campaign';
import { missionOf } from '../../sim/index';
import type { BuildOp, MatchState, MaterialId, Rig } from '../../sim/index';
import { jointX, jointY } from '../../sim/index';
import { askConfirm } from '../confirmDialog';
import { h } from '../dom';
import { art } from '../game/pictures';

const LINE: Record<MaterialId, string> = { timber: '#c79a62', steel: '#a9c4e2', stone: '#8f98a8', cable: '#6f86a6', plate: '#e0e8f4', reactive: '#e58a5a' };
const NS = 'http://www.w3.org/2000/svg';
const pictures = new WeakMap<Design, string>();

/** The rig in a few strokes, as the inside of an SVG. */
export function sketchOf(d: Design): { box: string; body: string } {
  let x0 = -2, x1 = 2, y0 = -2, y1 = 2;
  const see = (k: number): void => { x0 = Math.min(x0, jointX(k)); x1 = Math.max(x1, jointX(k)); y0 = Math.min(y0, jointY(k)); y1 = Math.max(y1, jointY(k)); };
  for (const b of d.beams) { see(b.a); see(b.b); }
  for (const p of d.parts) see(p.at);
  const beams = d.beams.map(b => `<path d="M${jointX(b.a)} ${jointY(b.a)}L${jointX(b.b)} ${jointY(b.b)}" stroke="${LINE[b.mat]}"/>`).join('');
  const parts = d.parts.map(p => `<circle cx="${jointX(p.at)}" cy="${jointY(p.at)}" r="${p.kind === 'wheel' ? 0.9 : p.kind === 'bigwheel' ? 1.4 : p.kind === 'giantwheel' ? 2 : 0.8}" fill="${/wheel|track/.test(p.kind) ? '#1b2540' : '#ffb45e'}" stroke="#dcebf7" stroke-width=".3"/>`).join('');
  return { box: `${x0 - 2.5} ${y0 - 2.5} ${x1 - x0 + 5} ${y1 - y0 + 5}`, body: `<g fill="none" stroke-width=".6" stroke-linecap="round"><path d="M-1-2h2l1 1v2l-1 1h-2l-1-1v-2z" stroke="#0d77f7" stroke-width=".8"/>${beams}</g><circle r="1.100" fill="#7fb8ff"/>${parts}` };
}
function picture(d: Design): SVGElement {
  const s = sketchOf(d), el = document.createElementNS(NS, 'svg');
  el.setAttribute('viewBox', s.box);
  el.setAttribute('class', 'design-pic');
  el.setAttribute('aria-hidden', 'true');
  // (Numbers and constants only; a name never gets in here.)
  let body = pictures.get(d);
  if (body === undefined) { body = s.body; pictures.set(d, body); }
  el.innerHTML = body;
  return el;
}

export interface DesignHost {
  campaign: Campaign;
  state: MatchState;
  rig: Rig;
  editing: boolean;
  load(ops: BuildOp[], name: string): void;
  say(text: string): void;
  changed(): void;
}

/** What each design would take here, worked out once for a mission. */
export class DesignPanel {
  private name = '';
  private readonly steps = new WeakMap<Design, { mission: string; steps: DesignSteps }>();

  private stepsOf(o: DesignHost, d: Design): DesignSteps {
    const mission = o.state.mission!, had = this.steps.get(d);
    if (had?.mission === mission) return had.steps;
    const steps = designOps(o.state, 0, d, missionOf(o.state));
    this.steps.set(d, { mission, steps });
    return steps;
  }

  private save(o: DesignHost): void {
    const done = o.campaign.saveDesign(o.rig, this.name);
    if (!done.ok) { o.say(done.message); return; }
    o.say(done.replaced ? `"${done.design.name}" is replaced by this rig` : `Saved as "${done.design.name}"`);
    this.name = '';
    const field = document.querySelector<HTMLInputElement>('[data-design-name]');
    if (field) { field.value = ''; field.blur(); }
    o.changed();
  }

  render(o: DesignHost): HTMLElement {
    const list = o.campaign.designs;
    return h('section', { class: 'designs', attrs: { 'data-designs': String(list.length) } },
      h('h3', null, 'Designs', h('small', { text: list.length ? `${list.length} of ${DESIGNS_MAX}` : 'Keep this rig, and use it in other missions' })),
      h('div', { class: 'design-save' },
        h('input', {
          class: 'name-input', type: 'text', placeholder: 'Name for this rig', attrs: { maxlength: String(DESIGN_NAME_MAX), autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': 'Name for this rig', 'data-design-name': '' },
          oninput: (e) => { this.name = (e.currentTarget as HTMLInputElement).value; },
          onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); this.save(o); } },
        }),
        h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'design-save' }, onclick: () => this.save(o) }, art('design'), 'Save this rig')),
      h('ul', { class: 'design-list' }, list.map((d) => {
        const s = this.stepsOf(o, d);
        return h('li', { class: s.ok ? '' : 'no', attrs: { 'data-design': d.name } }, picture(d),
          h('span', { class: 'who' }, h('b', { text: d.name }), h('small', { text: s.ok ? `costs ${s.cost}` : s.message })),
          h('button', { class: `btn ${s.ok ? 'btn-quiet' : 'btn-quiet off'}`, disabled: !o.editing, attrs: { 'data-do': 'design-load', 'aria-label': `Build ${d.name}` }, onclick: () => { if (s.ok) o.load(s.ops, d.name); else o.say(s.message); } }, 'Build it'),
          h('button', { class: 'x', attrs: { 'data-do': 'design-delete', 'aria-label': `Delete ${d.name}` }, onclick: () => askConfirm({ question: `Delete the design "${d.name}"?`, confirmLabel: 'Delete', onConfirm: () => { o.campaign.removeDesign(d.name); o.changed(); } }) }, art('bin')));
      })));
  }
}
