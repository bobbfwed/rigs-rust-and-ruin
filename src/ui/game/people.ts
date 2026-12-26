// The players of the match: the strip along the top, and the list with what the host can do about them.

import type { AppController } from '../../app/controller';
import { canRemovePlayer } from '../../app/lobby';
import { botRoleOf, inMatch, isHumanControlled, planningWaitsFor, stillIn } from '../../session/room';
import type { Room, Seat } from '../../session/room';
import type { Child } from '../dom';
import { actionButton, h } from '../dom';
import { seatLine } from '../gameText';
import { COLORS, emblem, icon } from '../icons';
import { removePlayerButton } from '../removePlayer';
import { levelPicker } from '../seatParts';
import { art } from './pictures';
import { corePoints } from './coreText';
import { allied, teamOf } from '../../sim/index';

const line = (s: Seat): string => `--seat:${COLORS[s.color]}`;

/** `core[seat]`: 0 to 1, or -1 for out; `bare`: the Core is out of its cradle; `flash`: a class for one that has just been hit. */
/** `space` in CSS pixels decides whether there is space for the names, or just for the signs. */
export function playerStrip(room: Room, mySeat: number | null, core: readonly number[], bare: readonly boolean[], flash: readonly string[], followed: number | null, space: number, pick: (seat: number) => void): HTMLElement {
  const waits = planningWaitsFor(room), m = room.match, teams = m?.teams !== undefined, me = mySeat ?? -1;
  // With teams: the own one first, and a gap between the two.
  const order = teams ? [...room.seats].sort((a, b) => Number(allied(m!, me, b.index)) - Number(allied(m!, me, a.index)) || teamOf(m!, a.index) - teamOf(m!, b.index) || a.index - b.index) : room.seats;
  return h('div', { class: `people${space < room.seats.length * 142 ? ' tight' : ''}`, attrs: { 'data-panel': 'people', role: 'group', 'aria-label': 'Players' } }, order.map((s, i) => {
    const c = core[s.index] ?? -1;
    const out = c < 0, mate = teams && s.index !== mySeat && allied(m!, me, s.index), other = teams && i > 0 && teamOf(m!, s.index) !== teamOf(m!, order[i - 1]!.index);
    const planning = room.phase === 'planning' && !out;
    const words = out ? 'Out' : planning ? (waits.includes(s.index) ? (m?.live ? 'Building' : 'Planning') : 'Ready') : bare[s.index] ? 'Bare Core' : `${corePoints(c)}%`;
    return h('button', {
      class: `person${out ? ' out' : flash[s.index] ?? ''}${s.index === mySeat ? ' mine' : ''}${followed === s.index ? ' on' : ''}${bare[s.index] ? ' bare' : ''}${mate ? ' mate' : ''}${other ? ' other-team' : ''}`,
      style: `${line(s)};--core:${Math.max(0, c * 100).toFixed(1)}`, disabled: out,
      attrs: { 'data-person': String(s.index), 'aria-label': `${s.name}${mate ? ', your team' : ''}: ${words}. Show this rig`, title: `${s.name}: ${words}` }, onclick: () => pick(s.index),
    }, mate ? art('mate', 'ic mate-sign') : null, h('span', { class: 'ring' }, emblem(s.color)), h('span', { class: 'pn' }, h('b', { text: s.name }), h('small', { text: words })),
    planning && isHumanControlled(s) && !waits.includes(s.index) ? art('check', 'ic tick') : null);
  }));
}

/** One line per player, with the host's tools (the level of a bot, removing somebody). */
export function playerRow(ctrl: AppController, room: Room, s: Seat): HTMLElement {
  const rig = room.match?.rigs[s.index];
  const tools: Child[] = [];
  if (ctrl.isHost && botRoleOf(room, s) && inMatch(room) && stillIn(room, s.index)) tools.push(levelPicker(ctrl, s));
  if (canRemovePlayer(room, ctrl.mySeat, s.index)) tools.push(removePlayerButton(ctrl, s.index, 'btn btn-quiet'));
  return h('div', { class: `seatcard${rig?.alive ? '' : ' out'}${s.index === ctrl.mySeat ? ' mine' : ''}`, style: line(s), attrs: { 'data-seat': String(s.index) } },
    emblem(s.color),
    h('div', { class: 'who' }, h('b', { class: 'nm', text: s.name }), h('span', { class: 'meta', text: `${seatLine(room, s, ctrl.mySeat)}${rig?.extra ? ` · ${rig.extra} extra for a poor start` : ''}` })),
    rig ? h('span', { class: 'core' }, h('b', { text: `${corePoints(rig.core)}%` }), h('small', { text: 'Core' })) : null,
    tools.length ? h('div', { class: 'seat-controls' }, tools) : null);
}

/** People without a seat; the host may give them the seat of someone who is away. */
export function waitingRows(ctrl: AppController, room: Room): Child {
  const free = room.seats.filter(s => s.kind === 'human' && !s.connected);
  return room.waiting.map(w => h('div', { class: 'wait-row' },
    h('span', null, h('b', { text: w.name }), ' waits for a seat'),
    ctrl.isHost ? free.map(s => actionButton(`Give ${s.name}'s seat`, 'btn btn-quiet', () => ctrl.assign(w.id, s.index))) : null));
}

/** The host may save what is needed to repeat a battle that ended differently in another browser. */
export function saveRecord(ctrl: AppController): HTMLElement | null {
  return ctrl.divergenceCount > 0
    ? h('button', { class: 'btn btn-quiet', onclick: () => ctrl.saveDivergence() }, icon('download'), 'Save the record of a differing battle') : null;
}
