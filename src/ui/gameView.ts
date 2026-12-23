// The stand-in game screen until the real one is built: phase, clock, players, a small plan to change,
// Ready, and the state in words. It uses the whole path a real plan takes (draft, ready, reveal, battle).

import type { AppController } from '../app/controller';
import { canRemovePlayer, clockText } from '../app/lobby';
import type { Room, Seat } from '../session/room';
import { botRoleOf, inMatch, stillIn } from '../session/room';
import { TICK_RATE } from '../sim/types';
import type { Order, Plan } from '../sim/types';
import { connectionBanner, messageStrip, topBar } from './common';
import type { Child } from './dom';
import { actionButton, append, h, morph } from './dom';
import { afterMatchLine, phaseLine, phaseTitle, seatLine, standings, stateLines } from './gameText';
import { COLORS, emblem, icon } from './icons';
import type { View } from './menuView';
import { removePlayerButton } from './removePlayer';
import { levelPicker } from './seatParts';

export function gameView(ctrl: AppController): View {
  const el = h('main', { class: 'screen game' });
  return {
    el,
    update(): void {
      const fresh = h('main', { class: 'screen game' });
      if (ctrl.room) append(fresh, render(ctrl, ctrl.room));
      morph(el, fresh);
    },
  };
}

function render(ctrl: AppController, room: Room): Child[] {
  const out = ctrl.state.online?.status === 'closed';
  if (room.phase === 'finished') {
    return [topBar(ctrl, h('b', { class: 'phase', text: phaseTitle(room) })), connectionBanner(ctrl), messageStrip(ctrl), matchOver(ctrl, room, out)];
  }
  return [
    topBar(ctrl, [h('b', { class: 'phase', text: phaseTitle(room) }), clock(ctrl, room)]),
    connectionBanner(ctrl),
    messageStrip(ctrl),
    h('div', { class: `game-grid${out ? ' is-out' : ''}`, attrs: out ? { inert: '' } : {} },
      h('section', { class: 'panel' }, h('h2', { text: 'Players' }),
        h('div', { class: 'players' }, room.seats.map(s => playerRow(ctrl, room, s))),
        waiting(ctrl, room)),
      h('section', { class: 'panel stage' },
        h('p', { class: 'phase-line', attrs: { 'aria-live': 'polite' }, text: phaseLine(room, ctrl.mySeat, !!ctrl.state.online?.runner.running) }),
        h('ul', { class: 'state-lines' }, stateLines(room).map(t => h('li', { text: t }))),
        controls(ctrl, room))),
    ctrl.paused ? pausePanel(ctrl) : null,
  ];
}

/** A paused solo match: Resume over the dimmed screen (the top bar with Leave stays above it). */
function pausePanel(ctrl: AppController): HTMLElement {
  return h('div', { class: 'veil pause-veil' }, h('div', { class: 'panel pause-box', attrs: { role: 'dialog', 'aria-label': 'Match paused' } },
    h('h2', { text: 'Match paused' }),
    h('p', { text: 'The page was hidden while your planning time was running. Resume starts the time again in full.' }),
    h('button', { class: 'btn btn-warm btn-xl', attrs: { 'data-game': 'resume' }, onclick: () => ctrl.resume() }, icon('play'), 'Resume')));
}

/** The end of the match: who won, how everyone finished, and the way to another match. */
function matchOver(ctrl: AppController, room: Room, out: boolean): HTMLElement {
  const m = room.match;
  const winner = m && m.winner >= 0 ? room.seats[m.winner] : undefined;
  return h('div', { class: `over-wrap${out ? ' is-out' : ''}`, attrs: out ? { inert: '' } : {} }, h('section', { class: 'panel over' },
    h('div', { class: 'over-head', style: winner ? `--seat:${COLORS[winner.color]}` : '' },
      winner ? emblem(winner.color, 'emblem over-emblem') : null,
      h('p', { class: 'over-title', attrs: { 'aria-live': 'polite' }, text: phaseLine(room, ctrl.mySeat, false) })),
    h('ol', { class: 'standings' }, standings(room).map((s, i) => {
      const rig = m?.rigs[s.index];
      return h('li', { class: s.index === ctrl.mySeat ? 'mine' : '', style: `--seat:${COLORS[s.color]}` },
        h('span', { class: 'place', text: String(i + 1) }), emblem(s.color), h('b', { class: 'nm', text: s.name }),
        h('span', { class: 'meta', text: s === winner ? 'Winner' : rig?.alive ? 'Still standing' : `Out in round ${rig?.outRound ?? 0}` }));
    })),
    h('div', { class: 'over-foot' },
      h('p', { class: 'hint', text: afterMatchLine(room, ctrl.isHost, ctrl.state.solo) }),
      saveRecord(ctrl),
      ctrl.isHost ? actionButton([icon('play'), 'Play again'], 'btn btn-warm btn-xl', () => ctrl.playAgain()) : null)));
}

/** The host may save what is needed to repeat a battle that ended differently in another browser. */
function saveRecord(ctrl: AppController): HTMLElement | null {
  return ctrl.divergenceCount > 0
    ? h('button', { class: 'btn btn-quiet', onclick: () => ctrl.saveDivergence() }, icon('download'), 'Save the record of a differing battle') : null;
}

function clock(ctrl: AppController, room: Room): HTMLElement {
  if (room.phase === 'battle') {
    const runner = ctrl.state.online?.runner;
    return h('span', { class: 'clock', text: runner?.running ? clockText((runner.ticks * 1000) / TICK_RATE) : '' });
  }
  const left = ctrl.msLeft(room.deadline);
  const low = left !== null && left <= 10_000;
  return h('span', { class: `clock${low ? ' low' : ''}`, attrs: { role: 'timer' }, text: ctrl.paused ? 'Paused' : left === null ? (room.phase === 'planning' ? 'No limit' : '') : clockText(left) });
}

function playerRow(ctrl: AppController, room: Room, s: Seat): HTMLElement {
  const rig = room.match?.rigs[s.index];
  const role = botRoleOf(room, s);
  const tools: Child[] = [];
  if (ctrl.isHost && role && inMatch(room) && stillIn(room, s.index)) tools.push(levelPicker(ctrl, s));
  if (canRemovePlayer(room, ctrl.mySeat, s.index)) tools.push(removePlayerButton(ctrl, s.index, 'btn btn-quiet'));
  return h('div', { class: `seatcard${rig?.alive ? '' : ' out'}${s.index === ctrl.mySeat ? ' mine' : ''}`, style: `--seat:${COLORS[s.color]}`, attrs: { 'data-seat': String(s.index) } },
    emblem(s.color),
    h('div', { class: 'who' }, h('b', { class: 'nm', text: s.name }), h('span', { class: 'meta', text: seatLine(room, s, ctrl.mySeat) })),
    rig ? h('span', { class: 'core' }, h('b', { text: `${Math.round(rig.core * 100)}%` }), h('small', { text: 'Core' })) : null,
    tools.length ? h('div', { class: 'seat-controls' }, tools) : null);
}

/** People without a seat; the host may give them the seat of someone who is away. */
function waiting(ctrl: AppController, room: Room): Child {
  const free = room.seats.filter(s => s.kind === 'human' && !s.connected);
  return room.waiting.map(w => h('div', { class: 'wait-row' },
    h('span', null, h('b', { text: w.name }), ' waits for a seat'),
    ctrl.isHost ? free.map(s => actionButton(`Give ${s.name}'s seat`, 'btn btn-quiet', () => ctrl.assign(w.id, s.index))) : null));
}

/** The plan as this screen can make it: one hop, stronger or weaker. */
const hopOf = (plan: Plan | null): Extract<Order, { t: 'hop' }> | null => {
  const o = plan?.orders[0];
  return o?.t === 'hop' ? o : null;
};

function controls(ctrl: AppController, room: Room): Child {
  const online = ctrl.state.online;
  const me = ctrl.mySeat === null ? undefined : room.seats[ctrl.mySeat];
  if (!online) return null;
  const records = saveRecord(ctrl);
  if (room.phase === 'battle') {
    return h('div', { class: 'plan' }, online.runner.running ? h('button', { class: 'btn btn-quiet btn-xl', attrs: { 'data-game': 'skip' }, onclick: () => ctrl.skipBattle() }, icon('skip'), 'Skip') : null, records);
  }
  if (me?.autopilot) {
    return h('div', { class: 'plan' }, h('p', { text: 'A bot plays your seat for now.' }), actionButton('Take my seat back', 'btn btn-warm btn-xl', () => ctrl.takeSeatBack()), records);
  }
  if (!me || !online.client.mayPlan) return h('div', { class: 'plan' }, records);
  const { draft, draftState, draftError } = online.client;
  const power = hopOf(draft)?.power ?? 50;
  const change = (by: number): void => ctrl.setDraft({ build: [], orders: [{ t: 'hop', at: 0, angle: 45, power: Math.min(100, Math.max(1, power + by)) }] });
  const saved = draftState === 'refused' ? draftError?.message ?? '' : draftState === 'kept' ? 'Plan saved with the host.' : draftState === 'sending' ? 'Saving the plan…' : 'No plan yet: your rig would only stand there.';
  const step = (by: number, label: string): HTMLElement => h('button', { class: 'stepbtn', disabled: me.ready, attrs: { 'aria-label': label }, onclick: () => change(by) }, by > 0 ? '+' : '−');
  return h('div', { class: 'plan' },
    h('div', { class: 'plan-row' }, h('span', { text: 'Hop power' }), h('span', { class: 'stepper' }, step(-5, 'Weaker hop'), h('span', { class: 'val', text: draft ? String(power) : 'None' }), step(5, 'Stronger hop'))),
    h('p', { class: `hint${draftState === 'refused' ? ' bad' : ''}`, text: saved }),
    actionButton(ctrl.sending ? 'Sending…' : me.ready ? 'Not ready' : [icon('check'), 'Ready'], `btn ${me.ready ? 'btn-quiet' : 'btn-warm'} btn-xl`, () => ctrl.setReady(!me.ready)),
    records);
}
