// The match: the game screen (game/screen.ts) while it runs, and the standings when it is over.

import type { AppController } from '../app/controller';
import { betScores } from '../session/bets';
import { listNames } from '../app/lobby';
import type { Room } from '../session/room';
import { TEAM_NAMES } from '../session/room';
import { wonBy } from '../sim/teams';
import { connectionBanner, messageStrip, topBar } from './common';
import type { Child } from './dom';
import { actionButton, append, h, morph } from './dom';
import { openGameScreen } from './game/screen';
import type { GameScreen } from './game/screen';
import { sound } from './game/sound';
import { saveRecord } from './game/people';
import { afterMatchLine, phaseLine, phaseTitle, standings, winningTeam } from './gameText';
import { COLORS, emblem, icon } from './icons';
import { line } from './lines';
import type { View } from './menuView';
import { teamBadge } from './seatParts';

export function gameView(ctrl: AppController): View {
  // The page's own redraws never touch the live screen: it has a picture, and drags that must not break.
  const over = h('div', { class: 'over-host' });
  const el = h('main', { class: 'game-root' }, over);
  let live: GameScreen | null = null;
  const view: View = {
    el,
    update(): void {
      const room = ctrl.room;
      const running = !!room?.match && room.phase !== 'finished';
      if (running && !live) { live = openGameScreen(ctrl); el.append(live.el); }
      // The last battle is summed up like any other before the standings come.
      if (!running && live && !(room?.match && room.phase === 'finished' && live.finish(() => view.update())) && room) { live.dispose(); live.el.remove(); live = null; if (room.match && ctrl.mySeat !== null && wonBy(room.match, ctrl.mySeat)) sound.ui('win'); }
      live?.update();
      const fresh = h('div', { class: 'over-host' });
      if (room && !running && !live) append(fresh, finished(ctrl, room));
      morph(over, fresh);
    },
    // (At once: it listens to the whole window, and there may be no room any more.)
    unmounted(): void { live?.dispose(); live = null; },
  };
  return view;
}

function finished(ctrl: AppController, room: Room): Child[] {
  const out = ctrl.state.online?.status === 'closed';
  return [h('div', { class: 'screen game' }, topBar(ctrl, h('b', { class: 'phase', text: phaseTitle(room) })), connectionBanner(ctrl), messageStrip(ctrl), matchOver(ctrl, room, out))];
}

/** The end of the match: who won, how everyone finished, and the way to another match. */
function matchOver(ctrl: AppController, room: Room, out: boolean): HTMLElement {
  const m = room.match;
  const bets = betScores(room);
  const team = winningTeam(room);
  const winner = m && !m.teams && m.winner >= 0 ? room.seats[m.winner] : undefined;
  const members = team === null ? [] : room.seats.filter(s => m!.teams![s.index] === team).map(s => s.name);
  return h('div', { class: `over-wrap${out ? ' is-out' : ''}`, attrs: out ? { inert: '' } : {} }, h('section', { class: 'panel over' },
    h('div', { class: 'over-head', style: winner ? `--seat:${COLORS[winner.color]}` : '' },
      winner ? emblem(winner.color, 'emblem over-emblem') : team !== null ? teamBadge(team, 'over-emblem') : null,
      h('p', { class: 'over-title', attrs: { 'aria-live': 'polite' }, text: phaseLine(room, ctrl.mySeat, false) }),
      members.length ? h('p', { class: 'members', text: listNames(members) }) : null,
      m ? h('p', { class: 'words', text: line(winner || team !== null ? 'won' : 'draw', m.seed + m.round, { a: winner?.name ?? (team === null ? '' : TEAM_NAMES[team]) }) }) : null),
    h('ol', { class: 'standings' }, standings(room).map((s, i) => {
      const rig = m?.rigs[s.index];
      return h('li', { class: s.index === ctrl.mySeat ? 'mine' : '', style: `--seat:${COLORS[s.color]}` },
        h('span', { class: 'place', text: String(i + 1) }), emblem(s.color), m?.teams ? teamBadge(m.teams[s.index] === 1 ? 1 : 0) : null, h('b', { class: 'nm', text: s.name }),
        h('span', { class: 'meta', text: m && wonBy(m, s.index) ? 'Winner' : rig?.alive ? 'Still standing' : `Out in round ${rig?.outRound ?? 0}` }));
    })),
    bets.length ? h('p', { class: 'bets' }, h('b', { text: 'Best guesses: ' }), bets.map(b => `${room.seats[b.seat]?.name ?? ''} ${b.right} of ${b.of}`).join(', ')) : null,
    h('div', { class: 'over-foot' },
      h('p', { class: 'hint', text: afterMatchLine(room, ctrl.isHost, ctrl.state.solo) }),
      saveRecord(ctrl),
      ctrl.isHost ? actionButton([icon('play'), 'Play again'], 'btn btn-warm btn-xl', () => ctrl.playAgain()) : null)));
}
