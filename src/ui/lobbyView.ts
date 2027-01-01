// The room lobby: the code, the seats and the settings. A solo match has the same screen without the
// code. Rebuilt whole on every change; morph keeps what stays, also the one text field and what is being typed in it.

import type { AppController } from '../app/controller';
import type { LobbyInfo } from '../app/lobby';
import {
  AWAY_POLICY_LABEL, BATTLE_LABEL, BATTLE_NOTE, GRACE_STEPS, SIDES_LABEL, colorChoices, durationWords, graceWords, gravityNote, lobbyInfo, lobbySettingLines, payoutLabel, payoutNote, planTimeWords, stepValue, timeLabel,
} from '../app/lobby';
import { botLabel } from '../session/botLevels';
import { MAPS } from '../session/maps';
import type { Room, Seat } from '../session/room';
import { MAX_PLAYERS, MIN_PLAYERS, NAME_MAX, PLAN_TIMES, TEAM_NAMES, planTimeOf, seatBotLevel } from '../session/room';
import { GRAVITIES, PAYOUTS } from '../sim/constants';
import { accountButton } from './accountPanel';
import { chatMuted } from './chat/mutePref';
import { EmojiPops, POP_MS } from './emojiPops';
import { cleanPublicName, isNiceName } from '../session/publicRoom';
import { publicNoteText } from './publicText';
import './public.css';
import { battleSketch } from './battleSketch';
import { chatHome } from './chat/chatDock';
import { connectionBanner, messageStrip, topBar } from './common';
import { askConfirm } from './confirmDialog';
import type { Child } from './dom';
import { actionButton, append, h, morph } from './dom';
import { COLORS, COLOR_NAME, emblem, icon } from './icons';
import { mapSketch } from './mapSketch';
import type { View } from './menuView';
import { choices, levelPicker, teamBadge, teamGroups, teamSwitch } from './seatParts';

/** The emoji beside the seats of a public room. */
let pops = new EmojiPops();

export function lobbyView(ctrl: AppController): View {
  pops = new EmojiPops();
  const view = nameView(ctrl, 'lobby', () => {
    // (Drawn once more when it is time for one to go.)
    if (pops.look(ctrl.room, chatMuted(), performance.now()) && pops.pops.length) setTimeout(() => { if (view.el.isConnected) view.update(); }, POP_MS + 50);
    return ctrl.room ? render(ctrl, ctrl.room) : [];
  });
  return view;
}

/** A screen with the field for the player's name, drawn whole on every change without disturbing who types in it. */
export function nameView(ctrl: AppController, cls: string, content: () => Child[]): View {
  const el = h('main', { class: `screen ${cls}` });
  const field = (): HTMLInputElement | null => el.querySelector<HTMLInputElement>('#name');
  // As in the menu: a tap on a button while the phone's keyboard is open. The field keeps the focus until the click has come, or the
  // page would move away under the finger.
  const typing = (): boolean => document.activeElement !== null && document.activeElement === field();
  el.addEventListener('mousedown', (e) => { if (typing() && (e.target as Element).closest('button')) e.preventDefault(); });
  el.addEventListener('click', (e) => { if (typing() && (e.target as Element).closest('button')) field()?.blur(); }, true);
  return {
    el,
    update(): void {
      const fresh = h('main', { class: `screen ${cls}` });
      append(fresh, content());
      const held = heldSeat(el);
      morph(el, fresh);
      if (held) holdSeat(el, held);
      const name = field();
      if (name && !typing() && name.value !== ctrl.state.name) name.value = ctrl.state.name;
    },
  };
}

// A redraw matches what is on the page by its place there, and seats change places (to the other team). The focus stays with the seat.
interface Held { seat: string; button: number }
function heldSeat(el: HTMLElement): Held | null {
  const on = document.activeElement, card = on instanceof HTMLButtonElement && el.contains(on) ? on.closest<HTMLElement>('[data-seat]') : null;
  return card ? { seat: card.dataset.seat!, button: [...card.querySelectorAll('button')].indexOf(on as HTMLButtonElement) } : null;
}
function holdSeat(el: HTMLElement, held: Held): void {
  const b = el.querySelector(`[data-seat="${held.seat}"]`)?.querySelectorAll('button')[held.button];
  // (To somebody who uses the keys the page follows; under a finger it stays where it is.)
  if (b && b !== document.activeElement) b.focus({ preventScroll: document.activeElement?.matches(':focus-visible') !== true });
}

function render(ctrl: AppController, room: Room): Child[] {
  const info = lobbyInfo(room, ctrl.mySeat);
  // This page is out of the room (replaced, removed, or the room ended): what is behind the banner is
  // only a picture of the room; nothing in it can be pressed.
  const out = ctrl.state.online?.status === 'closed';
  return [
    topBar(ctrl, ctrl.state.solo ? 'Solo' : codeBlock(ctrl, room)),
    connectionBanner(ctrl),
    messageStrip(ctrl),
    ctrl.isPublic && !out ? publicNote(ctrl, info.isHost) : null,
    ctrl.mySeat !== null && !ctrl.state.solo && !out ? nameRow(ctrl) : null,
    h('div', { class: `lobby-grid${ctrl.chatAvailable ? ' with-chat' : ''}${out ? ' is-out' : ''}`, attrs: out ? { inert: '' } : {} },
      h('section', { class: 'panel seats-panel' },
        h('h2', { text: 'Seats' }),
        ctrl.teams ? teams(ctrl, room, info.isHost) : h('div', { class: 'seats', style: `--seats:${room.seats.length}` }, room.seats.map(s => seatCard(ctrl, room, s, info.isHost))),
        room.waiting.length > 0 ? h('p', { class: 'hint', text: `Waiting for a seat: ${room.waiting.map(w => w.name).join(', ')}` }) : null),
      h('section', { class: 'panel settings-panel' }, h('h2', { text: 'Settings' }), settings(ctrl, room, info.isHost)),
      // On a wide screen the chat stands open here (chat/chatDock.ts moves it in).
      ctrl.chatAvailable ? chatHome() : null),
    footer(ctrl, room, info),
  ];
}

function codeBlock(ctrl: AppController, room: Room): Child {
  const code = ctrl.state.online?.code ?? room.code;
  return [
    ctrl.isPublic ? h('span', { text: 'Public room' }) : h('span', { class: 'codeblock', attrs: { 'aria-label': `Room code ${code.split('').join(' ')}` } }, h('span', { class: 'label', text: 'Room code' }), h('b', { class: 'room-code', text: code })),
    actionButton([icon('link'), 'Copy invite link'], 'btn btn-quiet', () => ctrl.copyInvite()),
  ];
}

/** Where the room stands with the list of public rooms. */
function publicNote(ctrl: AppController, isHost: boolean): HTMLElement {
  const l = isHost ? ctrl.listing : null, state = l?.state ?? null, trouble = isHost && (state === 'signed-out' || state === 'failed' || state === 'idle' || state === null);
  return h('section', { class: `panel public-note${trouble ? ' warn' : ''}`, attrs: { role: 'status', 'data-listing': state ?? '' } },
    h('p', { text: publicNoteText(isHost, state, l?.error ?? null) }), state === 'signed-out' ? accountButton(ctrl)
      : state === 'idle' ? h('button', { class: 'btn btn-quiet', attrs: { 'data-do': 'list-again' }, onclick: () => ctrl.listAgain() }, 'List it again') : null);
}

/** The two teams apart: each in a frame of its own, with its badge, its name and who is in it. */
function teams(ctrl: AppController, room: Room, isHost: boolean): HTMLElement {
  return h('div', { class: 'teams' }, h('div', { class: 'teams-in' }, teamGroups(room).map(g => h('section', { class: `team t${g.team}`, attrs: { 'aria-label': `${TEAM_NAMES[g.team]}: ${g.who}`, 'data-team': String(g.team) } },
    h('header', { class: 'team-head' }, teamBadge(g.team), h('h3', { text: TEAM_NAMES[g.team] }), g.seats.length ? h('span', { class: 'meta', text: g.who }) : null),
    g.seats.map(s => seatCard(ctrl, room, s, isHost)),
    g.seats.length ? null : h('p', { class: 'team-empty', text: 'Nobody yet' })))));
}

function seatCard(ctrl: AppController, room: Room, s: Seat, isHost: boolean): HTMLElement {
  const mine = s.index === ctrl.mySeat;
  const notes: string[] = [];
  const controls: Child[] = [];
  let state: Child = null;
  if (s.kind === 'open') {
    if (isHost) controls.push(actionButton([icon('bot'), 'Add bot'], 'btn btn-quiet', () => ctrl.seatToBot(s.index)));
  } else if (s.kind === 'bot') {
    notes.push(isHost ? 'Bot' : botLabel(seatBotLevel(s))); // (the host sees the level on the buttons)
    if (isHost) controls.push(levelPicker(ctrl, s));
    if (isHost && !ctrl.state.solo) controls.push(h('button', { class: 'x', attrs: { 'aria-label': `Open the seat of ${s.name}` }, onclick: () => { void ctrl.openSeat(s.index); } }, icon('cross')));
  } else {
    if (mine) notes.push('You');
    if (s.index === room.hostSeat) notes.push('Host');
    if (!s.connected) notes.push('Not connected');
    if (!ctrl.state.solo) state = s.ready ? h('span', { class: 'state ready' }, icon('check'), 'Ready') : h('span', { class: 'state', text: 'Not ready' });
    if (isHost && !mine) controls.push(removeButton(ctrl, s));
  }
  const emoji = ctrl.isPublic ? pops.of(s.index) : null;
  return h('div', { class: `seatcard${s.kind === 'open' ? ' open' : ''}${mine ? ' mine' : ''}`, style: `--seat:${COLORS[s.color]}`, attrs: { 'data-seat': String(s.index) } },
    emblem(s.color),
    h('div', { class: 'who' },
      h('b', { class: 'nm', text: s.kind === 'open' ? 'Open seat' : s.name }),
      h('span', { class: 'meta', text: [COLOR_NAME[s.color], ...notes].join(' · ') }),
      // (Beside each other the teams are narrow: there the line under the name is the place for it.)
      ctrl.teams ? state : null),
    emoji ? h('span', { class: 'seat-emoji', attrs: { 'aria-hidden': 'true', 'data-pop': String(s.index) }, text: emoji }) : null,
    ctrl.teams ? null : state,
    ctrl.teams && (isHost || mine) ? teamSwitch(ctrl, s, s.kind === 'open' ? `Seat ${s.index + 1}` : s.name) : null,
    controls.length ? h('div', { class: 'seat-controls' }, controls) : null,
    mine ? h('div', { class: 'swatches', attrs: { role: 'group', 'aria-label': 'Your colour' } }, colorChoices(room, s.index).map(c => h('button', {
      class: `swatch${c.mine ? ' on' : ''}`, disabled: !c.free,
      attrs: { 'aria-label': `${COLOR_NAME[c.color]}${c.free ? '' : ', taken'}`, 'aria-pressed': String(c.mine) },
      onclick: () => { if (!c.mine) void ctrl.setColor(c.color); },
    }, emblem(c.color)))) : null);
}

/** Above everything, since on a phone the seats come after a long list of settings: type a name for the others, or sign in and have it on every device. */
export function nameRow(ctrl: AppController, offer = !(ctrl.isPublic && ctrl.isHost)): HTMLElement {
  const status = ctrl.accounts?.state.status, signIn = !offer ? null : status === 'out' || status === 'expired' ? accountButton(ctrl) : null;
  return h('section', { class: 'name-row panel', attrs: { 'aria-label': 'Your name' } },
    h('label', null, h('span', { text: 'Your name, for the other players' }), h('input', {
      class: 'name-input', type: 'text', value: ctrl.state.name, placeholder: ctrl.spareName, id: 'name',
      attrs: { maxlength: String(NAME_MAX), autocomplete: 'nickname', enterkeyhint: 'done', spellcheck: 'false' },
      oninput: (e) => { const i = e.currentTarget as HTMLInputElement; ctrl.setName(i.value); const note = i.closest('.name-row')?.querySelector<HTMLElement>('.name-note'); if (note) { note.textContent = seenAs(ctrl); note.hidden = !note.textContent; } },
      onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); (e.currentTarget as HTMLInputElement).blur(); } },
      onblur: () => ctrl.sendName(),
    })),
    signIn ? [h('span', { class: 'or', text: 'or' }), signIn] : null,
    (ctrl.isPublic || ctrl.screen === 'public') ? h('p', { class: 'name-note', attrs: { role: 'status' }, hidden: !seenAs(ctrl), text: seenAs(ctrl) }) : null);
}
/** In public rooms some words are swapped for nicer ones (src/session/nameFilter.ts), and whoever typed them is told. */
const seenAs = (ctrl: AppController): string => (isNiceName(ctrl.state.name) ? '' : `Strangers will know you as ${cleanPublicName(ctrl.state.name)}. Much better.`);

function removeButton(ctrl: AppController, s: Seat): HTMLElement {
  return h('button', {
    class: 'btn btn-quiet', attrs: { 'aria-label': `Remove ${s.name}` },
    onclick: () => askConfirm({
      question: `Remove ${s.name} from the room?${ctrl.isPublic ? ' They cannot come back into it.' : ''}`, confirmLabel: 'Remove',
      // Gone already (left, or the seat changed): nothing to ask.
      stillValid: () => {
        const r = ctrl.room;
        const t = r?.seats[s.index];
        return r?.phase === 'lobby' && ctrl.isHost && t?.kind === 'human' && t.name === s.name;
      },
      onConfirm: () => ctrl.kick(s.index),
    }),
  }, 'Remove');
}

function settings(ctrl: AppController, room: Room, isHost: boolean): HTMLElement {
  const st = room.settings;
  if (!isHost) {
    return h('dl', { class: 'settings-summary' }, lobbySettingLines(st).map((l, i) => (i === 0
      ? h('div', { class: 'kv kind', attrs: { 'data-kind': st.live ? 'live' : 'planned' } }, battleSketch(st.live), h('div', null, h('dt', { text: l.name }), h('dd', { text: l.value })))
      : h('div', { class: 'kv' }, h('dt', { text: l.name }), h('dd', { text: l.value })))), mapSketch(st.map),
      h('p', { class: 'hint', text: 'The host chooses the settings.' }));
  }
  const set = (name: string, note: string, ...controls: Child[]): HTMLElement =>
    h('div', { class: 'set' }, h('div', { class: 'k' }, h('b', { text: name }), h('small', { text: note })), h('div', { class: 'v' }, controls));
  const counts = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => ({ v: MIN_PLAYERS + i, label: String(MIN_PLAYERS + i) }));
  const step = (dir: 1 | -1): HTMLElement => {
    const next = stepValue(GRACE_STEPS, st.awayGraceMs, dir);
    const b = actionButton(dir > 0 ? '+' : '−', 'stepbtn', () => ctrl.configure({ awayGraceMs: next }), { disabled: next === st.awayGraceMs });
    b.setAttribute('aria-label', dir > 0 ? 'The bot comes later' : 'The bot comes sooner');
    return b;
  };
  return h('div', { class: 'settings' },
    choices('Kind of battle', (['live', 'planned'] as const).map(v => ({ v, label: BATTLE_LABEL[v], note: BATTLE_NOTE[v], picture: battleSketch(v === 'live') })), st.live ? 'live' : 'planned', v => ctrl.configure({ live: v === 'live' })),
    h('div', { class: 'set-pair' }, set('Players', 'People and bots', choices('Players', counts, st.playerCount, v => ctrl.configure({ playerCount: v }))),
    set('Sides', st.teams ? 'The button at a seat moves it to the other team' : 'The last one standing wins',
      choices('Sides', (['alone', 'teams'] as const).map(v => ({ v, label: SIDES_LABEL[v] })), st.teams ? 'teams' : 'alone', v => ctrl.configure({ teams: v === 'teams' })))),
    set('Map', 'Where it happens, and how the place shrinks', choices('Map', MAPS.map(m => ({ v: m.id, label: m.name, note: m.note, picture: mapSketch(m.id) })), st.map, v => ctrl.configure({ map: v }))),
    set('Gravity', gravityNote(st.gravity), choices('Gravity', GRAVITIES.map(g => ({ v: g.id, label: g.name })), st.gravity, v => ctrl.configure({ gravity: v }))),
    set('Pay per round', payoutNote(st.payout), choices('Pay per round', PAYOUTS.map(v => ({ v, label: payoutLabel(v) })), st.payout, v => ctrl.configure({ payout: v }))),
    set(timeLabel(st), st.planMs > 0 ? `Round 1: ${durationWords(planTimeOf(st, 1))}` : 'Each round waits until everyone is ready',
      choices(timeLabel(st), PLAN_TIMES.map(v => ({ v, label: planTimeWords(v) })), st.planMs, v => ctrl.configure({ planMs: v }))),
    ctrl.state.solo ? null : set('If a player drops', st.awayPolicy === 'bot' ? 'Until they are back' : 'The match stands still until they are back',
      choices('If a player drops', (['bot', 'wait'] as const).map(v => ({ v, label: AWAY_POLICY_LABEL[v] })), st.awayPolicy, v => ctrl.configure({ awayPolicy: v })),
      st.awayPolicy === 'bot' ? h('span', { class: 'stepper' }, step(-1), h('span', { class: 'val', text: graceWords(st.awayGraceMs) }), step(1)) : null));
}

function footer(ctrl: AppController, room: Room, info: LobbyInfo): HTMLElement {
  const me = ctrl.mySeat === null ? undefined : room.seats[ctrl.mySeat];
  const out = ctrl.state.online?.status !== 'online';
  const buttons: Child[] = [];
  if (me?.kind === 'human' && !ctrl.state.solo) {
    // A press whose answer has not come back within a second says so (the page joins again by itself if
    // it never comes, and sends the press again).
    const label: Child = ctrl.sending ? 'Sending…' : me.ready ? 'Not ready' : [icon('check'), 'Ready'];
    buttons.push(actionButton(label, `btn ${me.ready || info.isHost ? 'btn-quiet' : 'btn-warm'} btn-xl`, () => ctrl.setReady(!me.ready), { disabled: out }));
  }
  if (info.isHost) buttons.push(actionButton([icon('play'), 'Start'], 'btn btn-warm btn-xl', () => ctrl.start(), { disabled: out || !info.canStart }));
  return h('div', { class: 'footer' },
    h('div', { class: 'status', attrs: { 'aria-live': 'polite' }, text: me ? info.needs : 'You are waiting for a seat.' }), h('div', { class: 'footer-btns' }, buttons));
}
