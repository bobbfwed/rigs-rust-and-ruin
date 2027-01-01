// The chat: one button, one panel and one feed of recent lines, made once and kept for the whole
// visit. The views are rebuilt on every change (the lobby whole, the game per frame); a text field
// rebuilt with them would lose its focus, its draft and, on a phone, the on-screen keyboard. So the
// panel and the feed live in their own layer (#chat-root, made once by mount.ts) and are updated in
// place: new messages are appended, the badge changes, and the input is never made again.
//
// The button is the same element on every screen. A view marks where it goes with an empty slot
// (chatSlot(): a <span data-keep> that redraws leave alone); the dock moves the button into the slot
// of the screen on show, and floats it at the top right when a screen has no slot.
//
// The feed: while the panel is closed, each message from someone else that arrives shows as a
// see-through line "Name: text" for 30 seconds (session/chatFeed.ts decides which lines show). It
// never takes a tap (pointer-events: none), and it is placed by measuring what is on screen
// (feedPlace.ts) so it covers no other interface.
//
// Shown on every screen of an online room; hidden in solo matches and on the start menu
// (ChatSource.chatAvailable).
//
// A screen that is a picture with interface laid over it marks the picture with data-picture and each
// piece of interface inside it with data-panel; the feed is then see-through and keeps clear of those.

import './chat.css';
import type { ChatRefusal, ChatSend } from '../../session/clientSession';
import type { ChatEntry, Room } from '../../session/room';
import type { SayId } from '../../session/phrases';
import { EMOJI, PHRASES, isEmoji, sayText } from '../../session/phrases';
import { ChatUnread } from '../../session/chatUnread';
import { ChatFeed, FEED_MAX_DESK, FEED_MAX_PHONE, FEED_MS } from '../../session/chatFeed';
import type { ChatOnTheWay } from '../../session/shownRoom';
import { landed, onTheWay, saidIn } from '../../session/shownRoom';
import { h, morph } from '../dom';
import { icon } from '../icons';
import { chatMuted, onChatMuteChange, setChatMuted } from './mutePref';
import {
  CHAT_TO, FEED_BACK, FEED_INK, MUTE_TITLE, TEAM_ONLY, feedBack, NOT_SENT_TEXT, ON_THE_WAY, TOO_FAST_TEXT, badgeText, chatButtonLabel, chatTime, feedLabel, hexAlpha, senderColor, sharesNameLine,
} from './chatText';
import { placeFeedBox, type Box, type FeedColumn } from './feedPlace';

/** What the chat needs from the app (AppController has all of it). */
export interface ChatSource {
  readonly chatAvailable: boolean;
  readonly chatConnected: boolean;
  readonly room: Room | null;
  readonly banner: { text: string } | null;
  /** There is a team to write to alone. */
  readonly teamChat?: boolean;
  sendChat(text: string, toTeam?: boolean): ChatSend;
  /** In a public room instead of typing: a phrase or an emoji. */
  say?(id: SayId, toTeam?: boolean): ChatSend;
  isOwnChat(e: ChatEntry): boolean;
  subscribe(fn: () => void): () => void;
  /** Messages of ours the host refused (they were not kept). */
  onChatRefused?(fn: (r: ChatRefusal) => void): () => void;
}

export interface ChatDock {
  /** Look at the source again (mount.ts calls it after every redraw; the dock also listens itself). */
  update(): void;
  /** Open or close the panel (for dev pages and checks). */
  setOpen(open: boolean): void;
}

export interface ChatDockOptions {
  /** How long a line of the feed stays (FEED_MS; the dev page shortens it for a check). */
  feedMs?: number;
}

const SLOT_CLASS = 'chat-slot';
const HOME_CLASS = 'chat-home';
const NOTE_MS = 3500;
/** How long a line of the feed takes to fade out (chat.css .chat-feed-line.leaving). */
const FADE_MS = 600;
/** A visible height this low or lower gets the whole height for the phone sheet. */
const SHORT_SCREEN = 450;
/** How close to the end of the list counts as "at the newest message". */
const BOTTOM_SLACK = 24;

/**
 * The place a view keeps for the chat button. `wide`: room for the word "Chat" beside the icon
 * (where the screen is wide enough). Redraws keep it as it is (data-keep), with the button in it.
 */
export function chatSlot(where: string, wide = false): HTMLElement {
  return h('span', { class: `${SLOT_CLASS}${wide ? ' wide' : ''}`, attrs: { 'data-keep': `chat-${where}`, 'data-chat-slot': where } });
}

/**
 * The place a view keeps for the open chat panel on wide screens (app.css shows it only there). While it
 * is shown the panel stands in it, always open, and the chat button is away.
 */
export function chatHome(): HTMLElement {
  return h('div', { class: HOME_CLASS, attrs: { 'data-keep': 'chat-home' } });
}

export function createChatDock(root: HTMLElement, src: ChatSource, opts: ChatDockOptions = {}): ChatDock {
  const unread = new ChatUnread();
  const feed = new ChatFeed(opts.feedMs ?? FEED_MS);
  let open = false;
  /** The panel stands in the screen's own place for it (chatHome). */
  let docked = false;
  /** Whether the panel was open before it was docked. */
  let openBefore = false;
  let muted = chatMuted();
  feed.setMuted(muted);
  let lastCode: string | null = null;
  let shown: ChatEntry[] = [];
  /** This player's own messages on their way to the host: always the last ones in the list. */
  let early: { e: ChatOnTheWay; el: Element }[] = [];
  let noteTimer: ReturnType<typeof setTimeout> | null = null;
  let note = '';
  let frame = 0;

  // ── The button ────────────────────────────────────────────────────────────────────
  const badge = h('span', { class: 'chat-badge', attrs: { 'aria-hidden': 'true' }, hidden: true });
  const mutedMark = h('span', { class: 'chat-muted-mark', attrs: { 'aria-hidden': 'true' }, hidden: true }, icon('chatOff'));
  const button = h('button', {
    class: 'chat-btn', title: 'Chat',
    attrs: { 'aria-expanded': 'false', 'aria-controls': 'chat-panel', 'aria-label': 'Chat' },
    onclick: () => setOpen(!open),
  }, icon('chat'), h('span', { class: 'chat-btn-label', text: 'Chat' }), badge, mutedMark);

  // ── The panel ─────────────────────────────────────────────────────────────────────
  const muteBtn = h('button', {
    class: 'chat-mute', attrs: { 'aria-pressed': String(muted) },
    title: MUTE_TITLE,
    onclick: () => setChatMuted(!muted),
  }, h('span', { class: 'knob', attrs: { 'aria-hidden': 'true' } }), 'Mute');
  const closeBtn = h('button', { class: 'chat-close', title: 'Close', attrs: { 'aria-label': 'Close the chat' }, onclick: () => setOpen(false) }, icon('cross'));
  const empty = h('p', { class: 'chat-empty', text: 'No messages yet.' });
  const list = h('div', { class: 'chat-list', attrs: { role: 'log', 'aria-live': 'polite', 'aria-label': 'Chat messages', tabindex: '0' } });
  const jump = h('button', { class: 'chat-jump', hidden: true, onclick: () => { toBottom(); markRead(); } }, 'New messages');
  const status = h('div', { class: 'chat-status', attrs: { role: 'status' }, hidden: true });
  const input = h('input', {
    class: 'chat-input', type: 'text', placeholder: 'Message everyone',
    attrs: { maxlength: '200', enterkeyhint: 'send', autocomplete: 'off', autocorrect: 'on', spellcheck: 'true', 'aria-label': 'Message everyone' },
  });
  /** The next message goes only to one's own team. */
  let toTeam = false;
  const toBtn = h('button', { class: 'chat-to', hidden: true, onclick: () => { toTeam = !toTeam; refreshTo(); if (!publicRoom) input.focus({ preventScroll: true }); } });
  const sendBtn = h('button', { class: 'chat-send', onclick: () => send() }, 'Send');
  const row = h('div', { class: 'chat-row' }, toBtn, input, sendBtn);
  // A public room: nobody types there, so these stand in the place of the field.
  let publicRoom = false;
  const sayBtn = (id: SayId, cls: string): HTMLButtonElement => h('button', { class: cls, attrs: { 'data-say': id }, onclick: () => sayIt(id) }, sayText(id));
  const sayButtons = [...EMOJI.map(e => sayBtn(e.id, 'phrase')), ...PHRASES.map(p => sayBtn(p.id, 'phrase'))];
  const emojiRow = h('div', { class: 'say-emoji', attrs: { role: 'group', 'aria-label': 'Emoji' } }, sayButtons.slice(0, EMOJI.length));
  const says = h('div', { class: 'chat-says', hidden: true }, emojiRow, h('div', { class: 'say-phrases', attrs: { role: 'group', 'aria-label': 'Phrases' } }, sayButtons.slice(EMOJI.length)));
  const panel = h('section', {
    class: 'chat-panel', id: 'chat-panel', hidden: true,
    attrs: { role: 'region', 'aria-label': 'Chat' },
  },
  h('header', { class: 'chat-head' }, h('b', { class: 'chat-title', text: 'Chat' }), muteBtn, closeBtn),
  h('div', { class: 'chat-body' }, empty, list, jump),
  status,
  row, says);

  // ── The feed of recent lines ──────────────────────────────────────────────────────
  // A polite live region, so each new line is read out once; lines that leave are not announced
  // (aria-relevant: additions). It takes no pointer input at all (chat.css), so a tap on a line
  // reaches the screen underneath, and it has no focus stop.
  const feedEl = h('div', {
    class: 'chat-feed',
    style: `--feed-ink:${FEED_INK};--feed-back:${hexAlpha(FEED_BACK.color, FEED_BACK.alpha)}`,
    attrs: { role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'aria-label': feedLabel },
  });
  /** The line elements on screen, by feed line key. */
  const feedNodes = new Map<number, HTMLElement>();
  /** Lines fading out, with the time each is taken away. */
  const leaving = new Map<HTMLElement, number>();
  let feedTimer: ReturnType<typeof setTimeout> | null = null;
  let placeFrame = 0;

  const floatHome = h('div', { class: 'chat-float' });
  root.replaceChildren(floatHome, feedEl, panel);
  root.hidden = true;

  // ── Events stay in the chat ───────────────────────────────────────────────────────
  // Nothing done in the panel reaches the picture behind (aiming, camera) or the game's keyboard
  // shortcuts; Escape in the chat closes the chat and nothing else.
  for (const type of ['pointerdown', 'pointerup', 'click', 'wheel', 'touchstart', 'touchmove', 'contextmenu']) {
    panel.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  }
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); button.focus({ preventScroll: true }); }
    e.stopPropagation();
  };
  panel.addEventListener('keydown', onKey);
  button.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) { e.preventDefault(); setOpen(false); }
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') e.stopPropagation();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); }
  });
  // Pressing Send must not take the focus (and the phone keyboard) away from the text field.
  for (const b of [sendBtn, toBtn]) b.addEventListener('pointerdown', (e) => { if (document.activeElement === input) e.preventDefault(); });
  list.addEventListener('scroll', () => {
    if (open && atBottom()) { jump.hidden = true; markRead(); }
  }, { passive: true });

  // ── Behaviour ─────────────────────────────────────────────────────────────────────

  function send(): void {
    if (input.disabled) return;
    const res = src.sendChat(input.value, toTeam);
    if (res === 'sent' || res === 'empty') input.value = '';
    if (res === 'too-fast') showNote(TOO_FAST_TEXT);
    input.focus({ preventScroll: true });
  }

  function sayIt(id: SayId): void {
    const res = src.say?.(id, toTeam) ?? 'offline';
    if (res === 'too-fast') showNote(TOO_FAST_TEXT);
    // (On a phone the panel hides the rigs, and the emoji over them with it.)
    else if (res === 'sent' && phoneLayout()) setOpen(false);
  }

  /** The switch between everyone and the team, shown only where there are teams. */
  function refreshTo(): void {
    const teams = src.teamChat === true;
    if (!teams) toTeam = false;
    const to = toTeam ? CHAT_TO.team : CHAT_TO.all;
    toBtn.hidden = !teams;
    if (toBtn.textContent !== to.label) toBtn.textContent = to.label;
    toBtn.title = to.title;
    toBtn.setAttribute('aria-label', to.title);
    toBtn.classList.toggle('on', toTeam);
    if (input.placeholder !== to.field) { input.placeholder = to.field; input.setAttribute('aria-label', to.field); }
  }

  /** The status line, written only when its text changes (it is a live region). */
  function setStatus(text: string, warn: boolean): void {
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
    status.classList.toggle('warn', warn);
  }

  /** A note under the list for a few seconds ("too quickly", "not sent"); the draft stays. */
  function showNote(text: string): void {
    note = text;
    setStatus(text, true);
    if (noteTimer) clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { noteTimer = null; refreshInput(); }, NOTE_MS);
  }

  /** The host refused a message of ours: say so, and give the text back if the field is empty. */
  function refused(r: ChatRefusal): void {
    showNote(r.code === 'CHAT_TOO_FAST' ? TOO_FAST_TEXT : NOT_SENT_TEXT);
    if (input.value === '' && !publicRoom) input.value = r.text;
  }

  function setOpen(next: boolean): void {
    if ((next && !src.chatAvailable) || (!next && docked) || open === next) return;
    open = next;
    panel.hidden = !open;
    button.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    feed.setOpen(open);
    if (open) {
      // The lines in the feed are read now: it empties, and stays empty while the panel is open.
      emptyFeed();
      // Its size first, then the newest message: opening always shows the newest.
      sizePanel();
      toBottom();
      requestAnimationFrame(() => { if (open) toBottom(); });
      markRead();
      // A phone keyboard opens only when the player taps the field; elsewhere it is ready to type in.
      if (!coarsePointer() && !docked && !publicRoom) input.focus({ preventScroll: true });
    } else if (panel.contains(document.activeElement)) {
      button.focus({ preventScroll: true });
    }
    refreshButton();
  }

  function markRead(): void {
    unread.markRead(saidIn(src.room?.chat ?? []));
    jump.hidden = true;
    refreshButton();
  }

  function atBottom(): boolean {
    return list.scrollHeight - list.scrollTop - list.clientHeight <= BOTTOM_SLACK;
  }

  function toBottom(): void {
    list.scrollTop = list.scrollHeight;
    jump.hidden = true;
  }

  // ── The feed ──────────────────────────────────────────────────────────────────────

  /** The clock of the feed: this device's, steady (not the wall clock, which can be set back). */
  const now = (): number => performance.now();

  const feedMax = (): number => (phoneLayout() ? FEED_MAX_PHONE : FEED_MAX_DESK);

  function reducedMotion(): boolean {
    try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  }

  /** One line: the sender's name in their colour (a visitor's as the list shows it), then the text. */
  function feedLineEl(e: ChatEntry): HTMLElement {
    const color = senderColor(src.room, e);
    return h('div', { class: 'chat-feed-line' },
      h('div', { class: 'chat-feed-clamp' },
        h('b', { class: `chat-feed-name${color ? '' : ' visitor'}`, text: e.name, ...(color ? { style: `color:${color}` } : {}) }),
        e.team === undefined ? ': ' : ` (${TEAM_ONLY}): `,
        h('span', { class: 'chat-feed-text', text: e.text })));
  }

  /** Bring the feed's lines in step with the model at this moment, then place it and arm the timer. */
  function syncFeed(): void {
    const t = now();
    const lines = feed.at(t, feedMax());
    const keep = new Set(lines.map(l => l.key));
    const fade = !reducedMotion() && !root.hidden;
    for (const [key, el] of feedNodes) {
      if (keep.has(key)) continue;
      feedNodes.delete(key);
      if (fade) {
        el.classList.add('leaving');
        el.setAttribute('aria-hidden', 'true');
        leaving.set(el, t + FADE_MS);
      } else {
        el.remove();
      }
    }
    for (const [el, gone] of leaving) if (gone <= t) { el.remove(); leaving.delete(el); }
    for (const l of lines) {
      if (feedNodes.has(l.key)) continue;
      const el = feedLineEl(l.entry);
      feedNodes.set(l.key, el);
      feedEl.appendChild(el);
    }
    armFeedTimer(t);
    watchLayout(feedShowing());
    placeFeed();
  }

  const feedShowing = (): boolean => feedNodes.size + leaving.size > 0;

  /** One timer, for the next line due to leave (or to finish fading); none while the feed is empty. */
  function armFeedTimer(t: number): void {
    if (feedTimer) { clearTimeout(feedTimer); feedTimer = null; }
    let next = feed.nextChange(t, feedMax());
    for (const gone of leaving.values()) next = next === null ? gone : Math.min(next, gone);
    if (next === null) return;
    feedTimer = setTimeout(() => { feedTimer = null; syncFeed(); }, Math.max(0, next - t) + 1);
  }

  /** Take every line away at once (the panel opened, muted, another room). */
  function emptyFeed(): void {
    if (feedTimer) { clearTimeout(feedTimer); feedTimer = null; }
    feedNodes.clear();
    leaving.clear();
    feedEl.replaceChildren();
    feedEl.classList.remove('no-room');
    watchLayout(false);
  }

  // While lines show, a change of the page (a panel opening, a notice, a redraw) may put
  // interface where the feed is: look again, once per frame. Changes inside the chat layer (the
  // feed's own position) are not counted. Nothing is watched while the feed is empty.
  const layoutWatch = new MutationObserver((records) => {
    if (records.some(r => !root.contains(r.target))) schedulePlace();
  });
  let watching = false;
  function watchLayout(on: boolean): void {
    if (on === watching) return;
    watching = on;
    if (on) layoutWatch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
    else { layoutWatch.disconnect(); if (placeFrame) { cancelAnimationFrame(placeFrame); placeFrame = 0; } }
  }

  function schedulePlace(): void {
    if (placeFrame || !feedShowing()) return;
    placeFrame = requestAnimationFrame(() => { placeFrame = 0; placeFeed(); });
  }

  function refreshButton(): void {
    const count = muted ? 0 : unread.count(saidIn(src.room?.chat ?? []), (e) => src.isOwnChat(e));
    const label = chatButtonLabel(count, muted, open);
    const text = badgeText(count);
    if (badge.textContent !== text) badge.textContent = text;
    badge.hidden = muted || count === 0;
    mutedMark.hidden = !muted;
    button.classList.toggle('muted', muted);
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
    muteBtn.setAttribute('aria-pressed', String(muted));
    muteBtn.classList.toggle('on', muted);
  }

  function refreshInput(): void {
    const connected = src.chatConnected;
    if ((src.room?.public === true) !== publicRoom) {
      publicRoom = !publicRoom;
      input.value = '';
      row.hidden = publicRoom;
      says.hidden = !publicRoom;
      panel.classList.toggle('says', publicRoom);
      (publicRoom ? emojiRow : row).prepend(toBtn);
    }
    if (publicRoom) for (const b of sayButtons) b.disabled = !connected;
    refreshTo();
    input.disabled = !connected;
    sendBtn.disabled = !connected;
    if (noteTimer && connected) { setStatus(note, true); return; } // a note stays for its few seconds
    setStatus(connected ? '' : src.banner?.text ?? 'Not connected to the host.', false);
  }

  /** One message as a list item: the sender's name in their colour (unless it shares the line above), the text, the time. */
  function messageEl(e: ChatEntry, prev: ChatEntry | undefined, room: Room | null): HTMLElement {
    const own = src.isOwnChat(e);
    const cont = sharesNameLine(prev, e);
    const color = senderColor(room, e);
    const name = cont ? null : h('div', { class: `chat-name${color ? '' : ' visitor'}`, ...(color ? { style: `color:${color}` } : {}) },
      h('span', { class: 'chat-who', text: e.name }), own ? ' (you)' : null, e.team === undefined ? null : h('span', { class: 'chat-tag', text: TEAM_ONLY }));
    const wait = onTheWay(e);
    return h('div', { class: `chat-msg${cont ? ' cont' : ''}${own ? ' own' : ''}${wait ? ' on-the-way' : ''}`, attrs: { 'data-id': String(e.id), ...(wait ? { 'aria-busy': 'true' } : {}) } },
      name,
      h('div', { class: 'chat-line' }, h('span', { class: 'chat-text', text: e.text }), h('time', { class: 'chat-time', text: chatTime(e.at) }), wait ? h('span', { class: 'chat-unseen', text: ON_THE_WAY }) : null));
  }

  /**
   * Bring the list in step with the room, by message id: nodes of messages that left the room (the
   * oldest, past the cap) are removed, new messages appended, and the new first message gets its
   * name line back if it shared one; nothing else is touched (a reader's selection, what a screen
   * reader has read). For a reader scrolled up, the height removed above is taken off the scroll
   * position so the text stays where it is. Rebuilt whole only when the list does not continue
   * (another room, a host behind this device). Own messages on their way stand last; the host's copy of one takes over its node.
   */
  function syncList(room: Room | null, all: readonly ChatEntry[]): { added: ChatEntry[]; wasBottom: boolean } {
    const chat = saidIn(all), ahead = all.filter(onTheWay);
    // Measured only while the panel is shown: a hidden panel has no layout.
    const wasBottom = !open || atBottom();
    const ids = new Set(chat.map(e => e.id));
    const keptFrom = shown.findIndex(e => ids.has(e.id));
    const kept = keptFrom < 0 ? [] : shown.slice(keptFrom);
    const lastShown = shown[shown.length - 1]?.id ?? 0;
    const continues = kept.every((e, i) => chat[i]?.id === e.id)
      && (kept.length > 0 || shown.length === 0 || (chat[0]?.id ?? 0) > lastShown);
    const added: ChatEntry[] = [];
    if (!continues) {
      list.replaceChildren(...chat.map((e, i) => messageEl(e, chat[i - 1], room)));
      early = [];
      added.push(...chat.filter(e => e.id > lastShown));
    } else {
      const before = open && !wasBottom ? list.scrollHeight : 0;
      const gone = shown.length - kept.length;
      for (let i = 0; i < gone; i++) list.firstElementChild?.remove();
      // The new first message may have shared the name line of one that left.
      const first = list.firstElementChild;
      if (gone > 0 && first?.classList.contains('cont') && chat[0]) list.replaceChild(messageEl(chat[0], undefined, room), first);
      if (before > 0) list.scrollTop = Math.max(0, list.scrollTop - (before - list.scrollHeight));
      const done = early.filter(w => !ahead.some(e => e.key === w.e.key));
      const came = landed(done.map(w => w.e), chat.slice(kept.length)), stays = new Set(came.values());
      for (const w of done) if (!stays.has(w.e)) w.el.remove(); // (refused)
      for (let i = kept.length; i < chat.length; i++) {
        const e = chat[i]!, was = came.get(e);
        place(i, messageEl(e, chat[i - 1], room), was && done.find(w => w.e === was)!.el);
        if (!was) added.push(e);
      }
    }
    early = ahead.map((e, k) => {
      const i = chat.length + k, was = early.find(w => w.e.key === e.key)?.el;
      if (!was) added.push(e);
      return { e, el: place(i, messageEl(e, all[i - 1], room), was) };
    });
    shown = chat;
    empty.hidden = all.length > 0;
    return { added, wasBottom };
  }

  /** The message `next` as number `i` of the list. Its node of before, if there is one, is only made to look like it: it is neither drawn nor read out again. */
  function place(i: number, next: Element, was: Element | undefined): Element {
    const el = was ?? next, there = list.children[i] ?? null;
    if (was) morph(was, next);
    if (there !== el) list.insertBefore(el, there);
    return el;
  }

  function update(): void {
    frame = 0;
    const available = src.chatAvailable;
    const room = src.room;
    root.hidden = !available;
    if (!available || !room) {
      placeHome();
      if (open) setOpen(false);
      if (!available) {
        unread.reset(); lastCode = null; shown = []; early = []; list.replaceChildren(); empty.hidden = false;
        feed.clear();
        emptyFeed();
      }
      button.remove();
      return;
    }
    if (room.code !== lastCode) {
      // Another room: start its list afresh (its messages so far count as read).
      lastCode = room.code;
      shown = [];
      early = [];
      list.replaceChildren();
      feed.clear();
      emptyFeed();
    }
    const chat = room.chat ?? [];
    const fresh = unread.observe(room.code, saidIn(chat), (e) => src.isOwnChat(e));
    const { added, wasBottom } = syncList(room, chat);
    if (added.length > 0) {
      // Our own message always brings the list to the newest; others' only when it was there.
      if (wasBottom || added.some(e => src.isOwnChat(e))) {
        toBottom();
        if (open) markRead();
      } else if (open) {
        jump.hidden = false;
      }
    }
    refreshInput();
    refreshButton();
    const moved = placeButton();
    placeHome();
    // Messages from others that just arrived become lines of the feed (none while open or muted).
    if (fresh.length > 0 && !open && !muted) {
      // (An emoji shows at the seat or over the rig already.)
      const lines = fresh.filter(e => !(isEmoji(e.say) && e.seat !== null && (room.phase === 'lobby' || room.match?.rigs[e.seat]?.alive)));
      if (lines.length) { feed.arrive(lines, now(), feedMax()); syncFeed(); }
    } else if (moved) {
      schedulePlace();
    }
    // Layout is read only while something that depends on it is showing, or when the button moved.
    if (open || moved) placePanel();
  }

  // ── Where things go ───────────────────────────────────────────────────────────────

  /**
   * The button into the current screen's slot (or floating at the top right when there is none).
   * True when it moved.
   */
  function placeButton(): boolean {
    const slots = [...document.querySelectorAll<HTMLElement>(`.${SLOT_CLASS}`)].filter(s => !root.contains(s) && s.isConnected);
    // The last slot in the page is the current screen's (a screen being replaced may still hold one).
    const slot = slots[slots.length - 1] ?? null;
    const home = slot ?? floatHome;
    floatHome.hidden = slot !== null;
    if (button.parentElement === home) return false;
    home.appendChild(button);
    return true;
  }

  function coarsePointer(): boolean {
    try { return matchMedia('(pointer: coarse)').matches; } catch { return false; }
  }

  /** The visible part of the page (the part above a phone's on-screen keyboard). */
  function viewport(): { top: number; height: number; width: number } {
    const vv = window.visualViewport;
    return vv ? { top: vv.offsetTop, height: vv.height, width: vv.width } : { top: 0, height: window.innerHeight, width: window.innerWidth };
  }

  function phoneLayout(): boolean {
    return Math.min(window.innerWidth, window.innerHeight) < 500;
  }

  /** Size and place the open panel; a list at its newest message stays there. */
  function placePanel(): void {
    if (!open) return;
    const stay = atBottom();
    sizePanel();
    if (stay) list.scrollTop = list.scrollHeight;
  }

  /** The panel into the screen's own place for it while that is shown, else back to its layer. */
  function placeHome(): void {
    const homes = src.chatAvailable ? [...document.querySelectorAll<HTMLElement>(`.${HOME_CLASS}`)] : [];
    const home = homes.reverse().find(el => el.isConnected && el.offsetWidth > 0) ?? null;
    if (home) {
      if (panel.parentElement === home) return;
      const stay = !open || atBottom();
      if (!docked) openBefore = open;
      docked = true;
      home.appendChild(panel);
      panel.classList.add('docked');
      panel.classList.remove('sheet', 'full');
      panel.removeAttribute('style');
      button.hidden = true;
      setOpen(true);
      if (stay) toBottom();
    } else if (docked) {
      docked = false;
      root.appendChild(panel);
      panel.classList.remove('docked');
      button.hidden = false;
      if (!openBefore) setOpen(false); else placePanel();
    }
  }

  function sizePanel(): void {
    if (docked) return;
    const vp = viewport();
    const s = panel.style;
    if (phoneLayout()) {
      // A sheet across the width, about 60% of the visible height, its input row above the
      // keyboard; on a short screen (a phone held sideways, or with its keyboard up) all of it.
      const short = vp.height <= SHORT_SCREEN;
      const height = short ? vp.height : Math.min(vp.height - 8, Math.max(220, Math.round(vp.height * 0.6)));
      const bottom = Math.max(0, window.innerHeight - (vp.top + vp.height));
      panel.classList.add('sheet');
      panel.classList.toggle('full', short);
      s.left = '0px'; s.right = '0px'; s.width = ''; s.top = ''; s.maxHeight = '';
      s.bottom = `${Math.round(bottom)}px`;
      s.height = `${Math.round(height)}px`;
      return;
    }
    // A floating panel near the button.
    panel.classList.remove('sheet', 'full');
    const b = button.getBoundingClientRect();
    const visible = b.width > 0 && b.bottom > 0 && b.top < vp.height;
    const top = visible ? Math.round(b.bottom + 8) : 16;
    const limit = vp.height - 16;
    const width = Math.min(340, vp.width - 16);
    const right = visible ? Math.max(8, Math.round(window.innerWidth - b.right)) : 16;
    s.left = ''; s.bottom = ''; s.height = '';
    s.right = `${Math.min(right, window.innerWidth - width - 8)}px`;
    s.top = `${top}px`;
    s.width = `${width}px`;
    s.maxHeight = `${Math.max(200, Math.min(Math.round(vp.height * 0.6), limit - top))}px`;
  }

  /** The screen box of an element, or null when it takes no room (hidden, empty). */
  function boxOf(el: Element): Box | null {
    const r = el.getBoundingClientRect();
    return r.width < 1 || r.height < 1 ? null : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }

  /**
   * Everything on screen the feed must not cover: over a picture, the panels laid on it; elsewhere, the
   * bars that stay at the edge of the screen. Everywhere: the notice and the chat button.
   */
  function feedObstacles(picture: Element | null): Box[] {
    const els: Element[] = [];
    if (picture) {
      els.push(...picture.querySelectorAll('[data-panel]'));
    } else {
      for (const el of document.querySelectorAll('.footer, .topbar')) {
        if (getComputedStyle(el).position === 'sticky') els.push(el);
      }
    }
    els.push(...document.querySelectorAll('.toast:not([hidden])'), button);
    const out: Box[] = [];
    for (const el of els) {
      const b = boxOf(el);
      if (b) out.push(b);
    }
    return out;
  }

  /**
   * The places to try, best first. Over a picture on a phone held upright: at the left edge, sliding
   * down from the top (else up from the bottom); over a picture otherwise: at the lower left, sliding up
   * (else down from the top). Screens without a picture: at the bottom left.
   */
  function feedColumns(picture: Element | null): FeedColumn[] {
    const vw = window.innerWidth, vh = window.innerHeight;
    if (picture) {
      const r = picture.getBoundingClientRect();
      const phone = phoneLayout();
      const upright = phone && vw <= vh;
      const pad = phone ? 8 : 16;
      const left = Math.round(r.left + pad);
      // Room for a column of round buttons at the right edge of a phone held upright.
      const width = Math.round(upright ? Math.min(300, r.width - 88) : phone ? Math.min(300, r.width * 0.42) : Math.min(380, r.width * 0.34));
      const top: FeedColumn = { left, width, anchor: 'top', start: r.top + pad, min: r.top, max: r.bottom };
      const bottom: FeedColumn = { left, width, anchor: 'bottom', start: r.bottom - pad, min: r.top, max: r.bottom };
      return upright ? [top, bottom] : [bottom, top];
    }
    const width = Math.round(Math.min(420, vw - 32));
    return [{ left: 16, width, anchor: 'bottom', start: vh - 16, min: 0, max: vh }];
  }

  /**
   * Place the feed where it covers no other interface; when there is no such place, it stays
   * unseen (still read out) until there is. Reads layout, so it runs only when the feed changed or
   * the page did (layoutWatch, resize).
   */
  function placeFeed(): void {
    if (!feedShowing() || root.hidden) return;
    const picture = document.querySelector('[data-picture]');
    const obstacles = feedObstacles(picture);
    const s = feedEl.style;
    // See-through over a picture; nearly opaque over cards and text.
    s.setProperty('--feed-back', feedBack(!!picture));
    const at = placeFeedBox(feedColumns(picture), (col) => {
      s.left = `${col.left}px`;
      s.top = '0px';
      s.maxWidth = `${col.width}px`;
      const r = feedEl.getBoundingClientRect();
      return { w: r.width, h: r.height };
    }, obstacles);
    feedEl.classList.toggle('no-room', !at);
    if (!at) return;
    s.left = `${Math.round(at.left)}px`;
    s.top = `${Math.round(at.top)}px`;
    s.maxWidth = `${at.col.width}px`;
  }

  const schedule = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(update);
  };

  src.subscribe(schedule);
  src.onChatRefused?.(refused);
  onChatMuteChange(() => {
    muted = chatMuted();
    feed.setMuted(muted);
    if (muted) emptyFeed();
    refreshButton();
  });
  window.addEventListener('resize', () => { placeButton(); placeHome(); placePanel(); if (feedShowing()) syncFeed(); });
  window.visualViewport?.addEventListener('resize', () => placePanel());
  window.visualViewport?.addEventListener('scroll', () => placePanel());
  // The game redraws on its own clock; when a redraw took the button's slot away or made a new one,
  // put the button back where it belongs.
  new MutationObserver(() => {
    const inSlot = button.parentElement?.classList.contains(SLOT_CLASS) && button.isConnected;
    const slotCount = document.querySelectorAll(`.${SLOT_CLASS}`).length;
    if (src.chatAvailable && (!button.isConnected || (!inSlot && slotCount > 0))) placeButton();
  }).observe(document.body, { childList: true, subtree: true });

  update();
  return { update: schedule, setOpen };
}
