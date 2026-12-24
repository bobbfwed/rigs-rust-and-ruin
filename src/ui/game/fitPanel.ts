// What a whole rig is fitted with, beside the shop for its parts: the steps of engine and tread ("Drive"), and the
// device that sets it level ("Level"). Two tiles in the shop open a panel each.

import { GEARS, TUNE_MOST, ENGINE_PULL, ENGINE_SPEED, TREAD_GRIP, isWheel } from '../../sim/constants';
import { GEAR_NAMES, applyBuild, gearOf, tuneCost, tuned } from '../../sim/index';
import type { BuildOp, GearId, Order, TuneId } from '../../sim/index';
import { h } from '../dom';
import type { Child } from '../dom';
import type { PlanModel } from './planModel';
import { art } from './pictures';

export type FitId = 'drive' | 'level';

const share = (n: number): string => `${Math.round(n * 100)}%`;
export const TUNE_TEXT: Record<TuneId, { name: string; text: string }> = {
  engine: { name: 'Engine', text: `Each step: ${share(ENGINE_SPEED)} faster and ${share(ENGINE_PULL)} more pull.` },
  tread: { name: 'Tread', text: `Each step: ${share(TREAD_GRIP)} more grip. Climbs steeper and gets out of holes.` },
};

const row = (id: GearId): (typeof GEARS)[number] => GEARS.find(g => g.id === id)!;
export const GEAR_TITLE: Record<GearId, string> = { gyro: 'Gyro', jets: 'Side jets', legs: 'Push-off legs' };
/** For and against, in the numbers of the rules. */
export const GEAR_TEXT: Record<GearId, { good: string; bad: string }> = {
  gyro: { good: 'Holds the rig level while it drives and flies. Only this one can also lean it.', bad: 'Slow, and burns jump fuel all the while.' },
  jets: { good: 'Snap the rig level in well under a second, also in the air.', bad: `${row('jets').fuel} fuel for each go. They cannot hold it: a tall rig falls again on a slope.` },
  legs: { good: 'No fuel. They push the rig up out of a hole and set it down level.', bad: `Only from the ground, ${row('legs').reload / 60} s until the next go, ${row('legs').mass} heavier.` },
};

/** The orders that another device cannot carry out, if it is fitted now. */
export const lostWith = (to: GearId, orders: readonly Order[]): readonly Order[] => orders.filter(o => (to === 'gyro' ? false : o.t === 'tilt'));

/**
 * Fits another device: the orders that only the old one could do go with it, all in one step for undo. Returns what
 * to say about it: why not, or what went with it; nothing if all is well (the panel marks the new one).
 */
export function fitGear(m: PlanModel, to: GearId): { ok: boolean; text: string } {
  const build: BuildOp[] = [...m.build, { t: 'gear', to }], fits = applyBuild(m.state, m.seat, build);
  if (!fits.ok) return { ok: false, text: fits.message };
  const gone = lostWith(to, m.items.map(i => i.o)), rest = m.items.filter(i => !gone.includes(i.o));
  let r = m.set(build, rest), lost = gone.length;
  if (!r.ok) {
    // The marks for getting level may stand too close for this one, or cost too much.
    const without = rest.filter(i => i.o.t !== 'level');
    lost += rest.length - without.length;
    r = m.set(build, without);
  }
  if (!r.ok) return { ok: false, text: r.message };
  return { ok: true, text: lost ? `${GEAR_TITLE[to]} fitted. ${lost === 1 ? 'An order' : `${lost} orders`} of the old device went with it` : '' };
}

const pips = (n: number): HTMLElement => h('span', { class: 'pips', attrs: { 'aria-label': `${n} of ${TUNE_MOST} steps` } }, Array.from({ length: TUNE_MOST }, (_, i) => h('i', { class: i < n ? 'on' : '' })));

export interface FitHost { model: PlanModel; editing: boolean; open: FitId | null; toggle(id: FitId): void; tune(what: TuneId): void; gear(to: GearId): void }

/** The two tiles of the shop. */
export function fitTiles(o: FitHost): HTMLElement[] {
  const rig = o.model.rig, gear = gearOf(rig).id;
  const tile = (id: FitId, label: string, pic: HTMLElement, foot: Child): HTMLElement => h('button', {
    class: `tile fit-tile${o.open === id ? ' on' : ''}`, attrs: { 'data-fit': id, 'aria-label': label, 'aria-expanded': String(o.open === id) }, onclick: () => o.toggle(id),
  }, pic, h('span', { class: 'nm', text: id === 'drive' ? 'Drive' : 'Level' }), h('span', { class: 'pr' }, foot));
  const steps = tuned(rig, 'engine') + tuned(rig, 'tread');
  return [
    tile('drive', `Drive: engine ${tuned(rig, 'engine')} and tread ${tuned(rig, 'tread')} of ${TUNE_MOST}`, art('engine', 'ic fit-pic'), steps ? `+${steps}` : 'tune'),
    tile('level', `Level: ${GEAR_NAMES[gear]}`, art(gear, 'ic fit-pic'), gear),
  ];
}

export function fitPanel(o: FitHost): HTMLElement {
  const rig = o.model.rig, money = rig.credits;
  const head = (title: string, note: string): HTMLElement => h('div', { class: 'fit-head' }, h('b', { text: title }), h('small', { text: note }), h('button', { class: 'x', attrs: { 'aria-label': 'Close', 'data-do': 'fit-close' }, onclick: () => o.toggle(o.open!) }, art('cross')));
  if (o.open === 'drive') {
    const rolls = rig.parts.some(p => isWheel(p.kind));
    return h('div', { class: 'fit panel', attrs: { 'data-panel': 'fit', 'data-fit-panel': 'drive', role: 'group', 'aria-label': 'Drive' } },
      head('Drive', rolls ? 'For all wheels and tracks. Stays with your Core.' : 'This rig has no wheels: only its weak drive of its own.'),
      (['engine', 'tread'] as const).map((what) => {
        const n = tuned(rig, what), cost = tuneCost(rig, what), t = TUNE_TEXT[what];
        return h('div', { class: 'fit-row' }, art(what, 'ic fit-ic'), h('div', { class: 'fit-say' }, h('b', null, t.name, pips(n)), h('small', { text: t.text })),
          h('button', { class: `btn ${cost ? (cost > money ? 'btn-quiet dear' : 'btn-warm') : 'btn-quiet'}`, disabled: !o.editing || !cost, attrs: { 'data-do': `tune-${what}`, 'aria-label': cost ? `${t.name}, step ${n + 1}, for ${cost}` : `${t.name}: best already` }, onclick: () => o.tune(what) }, cost ? [`Step ${n + 1}`, h('small', { text: String(cost) })] : 'Best'));
      }));
  }
  const has = gearOf(rig).id;
  return h('div', { class: 'fit panel', attrs: { 'data-panel': 'fit', 'data-fit-panel': 'level', role: 'group', 'aria-label': 'Level' } },
    head('Level', 'Gets the rig level with the ground again. One at a time.'),
    h('div', { class: 'fit-cards' }, GEARS.map((g) => {
      const on = g.id === has, t = GEAR_TEXT[g.id];
      return h('button', { class: `fit-card${on ? ' on' : ''}${!on && g.price > money ? ' dear' : ''}`, disabled: !o.editing, attrs: { 'data-gear': g.id, 'aria-pressed': String(on), 'aria-label': `${GEAR_TITLE[g.id]}${on ? ', fitted' : g.price ? `, ${g.price}` : ', free'}` }, onclick: () => { if (!on) o.gear(g.id); } },
        h('span', { class: 'fit-name' }, art(g.id, 'ic fit-ic'), h('b', { text: GEAR_TITLE[g.id] }), h('span', { class: 'pr' }, on ? [art('check'), 'fitted'] : g.price ? String(g.price) : 'free')),
        h('span', { class: 'for' }, art('plus'), h('small', { text: t.good })), h('span', { class: 'against' }, art('minus'), h('small', { text: t.bad })));
    })));
}
