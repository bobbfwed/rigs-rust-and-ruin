// Chat: short text messages from everyone in a room to everyone in it (lobby, game, game over).
// The pure parts the host and the clients share: cleaning a message, the rate limit, adding a
// message to the room's list, and checking a list that came from outside (another host).
// Chat never touches the match, the plans or the log.

import type { ChatEntry, Room, Team } from './room';
import { CHAT_CAP, CHAT_TEXT_MAX, cleanName } from './room';
import { isSay, sayText } from './phrases';
import { cleanPublicName } from './publicRoom';

/** Longest text a `chat` message may carry before cleaning (UTF-16 units); longer is BAD_MESSAGE. */
export const CHAT_RAW_MAX = 1000;
/** At most this many messages from one connection in any CHAT_RATE_WINDOW_MS. */
export const CHAT_RATE_COUNT = 5;
export const CHAT_RATE_WINDOW_MS = 10_000;
/** The client's window is a little longer than the host's, so the host's refusal stays rare (clocks and delays differ). */
export const CHAT_CLIENT_WINDOW_MS = 10_500;
/** Longest sender name kept in a chat entry from outside (longer than any player name). */
const CHAT_NAME_MAX = 40;

// Control characters (C0, DEL, C1) and the line and paragraph separators become spaces.
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
// Bidirectional embeddings, overrides and isolates go (one could reorder the text around it).
const BIDI_CONTROLS = /[\u202a-\u202e\u2066-\u2069]/g;
// So do the zero-width space, the word joiner and the byte-order mark. The zero-width non-joiner
// and joiner (U+200C, U+200D: needed in Persian and other scripts, and in emoji such as family and
// profession emoji) and the direction marks (U+200E, U+200F, U+061C) stay.
const INVISIBLE = /[\u202a-\u202e\u2066-\u2069\u200b\u2060\ufeff]/g;
// A visible character: anything but white space and invisible format characters.
const VISIBLE = /[^\s\p{Cf}]/u;
// Half of a surrogate pair on its own (not text) becomes the replacement character.
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

/** The number of characters (code points) in a text, as CHAT_TEXT_MAX counts them. */
export function chatLength(text: string): number {
  return Array.from(text).length;
}

/**
 * A chat text as it is shown and stored: control characters and line breaks become spaces;
 * direction embeddings, overrides and isolates, the zero-width space, the word joiner and the
 * byte-order mark are removed; runs of whitespace become one space; trimmed; cut to CHAT_TEXT_MAX
 * characters (by code point, so a character outside the basic plane is never split). A text with
 * no visible character left counts as empty: '' means "nothing to send".
 */
export function cleanChatText(raw: string): string {
  if (typeof raw !== 'string') return '';
  const text = raw
    .replace(LONE_SURROGATE, '\ufffd')
    .replace(CONTROL, ' ')
    .replace(INVISIBLE, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!VISIBLE.test(text)) return '';
  const chars = Array.from(text);
  return chars.length > CHAT_TEXT_MAX ? chars.slice(0, CHAT_TEXT_MAX).join('').trimEnd() : text;
}

/**
 * A sender's name as a chat entry keeps it: cleaned as names are (room.ts cleanName), without
 * direction embeddings, overrides and isolates, and cut to CHAT_NAME_MAX characters by code point.
 */
export function cleanChatName(raw: unknown): string {
  const name = cleanName(raw).replace(BIDI_CONTROLS, '');
  return Array.from(name).slice(0, CHAT_NAME_MAX).join('').trim();
}

/** The id of the next message: the last one's id + 1, or 1 for an empty list. */
export function nextChatId(chat: readonly ChatEntry[]): number {
  const last = chat[chat.length - 1];
  return last ? last.id + 1 : 1;
}

/**
 * Who got each message to a team: the seats that were in it when it was sent. Somebody who changes sides
 * later does not get the older ones, and loses none they had. A seat is forgotten when somebody else may sit there.
 */
export class TeamMail {
  private readonly to = new Map<number, Set<number>>();

  sent(room: Room, e: ChatEntry): void {
    if (e.team === undefined) return;
    this.to.set(e.id, new Set(room.seats.filter(s => s.kind === 'human' && s.team === e.team).map(s => s.index)));
    for (const id of this.to.keys()) if (id < (room.chat[0]?.id ?? 0)) this.to.delete(id); // (gone from the room)
  }

  /**
   * Another host's room, as this page's player at `mine` had it: these messages were theirs to read. During a match
   * nobody changes sides, so the team of now had them too; in the lobby nobody can say.
   */
  taken(room: Room, mine: number): void {
    for (const e of room.chat) {
      if (e.team === undefined) continue;
      if (room.phase === 'lobby') this.to.set(e.id, new Set());
      else this.sent(room, e);
      this.to.get(e.id)!.add(mine);
    }
  }

  forgetSeat(seat: number): void { for (const seats of this.to.values()) seats.delete(seat); }

  /** What the seat may read (null: a visitor). */
  read(chat: readonly ChatEntry[], seat: number | null): ChatEntry[] {
    return chat.filter(e => e.team === undefined || (seat !== null && this.to.get(e.id)?.has(seat) === true));
  }
}

/** The list with `entry` added, keeping only the newest CHAT_CAP messages. */
export function appendChat(chat: readonly ChatEntry[], entry: ChatEntry): ChatEntry[] {
  const next = [...chat, entry];
  return next.length > CHAT_CAP ? next.slice(next.length - CHAT_CAP) : next;
}

/**
 * At most CHAT_RATE_COUNT messages in any CHAT_RATE_WINDOW_MS. The host keeps one per connection
 * (a refused message gets CHAT_TOO_FAST); a client keeps one so that refusal is only a backstop.
 */
export class ChatRateLimit {
  private times: number[] = [];

  constructor(private readonly windowMs: number = CHAT_RATE_WINDOW_MS) {}

  /** Whether a message may go now; when it may, it is counted. */
  take(now: number): boolean {
    this.times = this.times.filter(t => now - t < this.windowMs && t <= now);
    if (this.times.length >= CHAT_RATE_COUNT) return false;
    this.times.push(now);
    return true;
  }
}

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/**
 * A chat list from outside (a room another browser sent), made safe: anything that is not
 * a list is an empty list; malformed entries are dropped, names and texts
 * cleaned, ids kept strictly increasing, and only the newest CHAT_CAP kept. A well-formed list
 * comes back equal to itself. `pub`: of a public room, where only what is in the tables of phrases.ts is taken, with this page's
 * own words for it.
 */
export function normalizeChat(raw: unknown, playerCount: number, pub = false): ChatEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ChatEntry[] = [];
  let lastId = 0;
  for (const e of raw.slice(-4 * CHAT_CAP)) {
    if (!isObj(e)) continue;
    const { id, seat, name, at } = e;
    const say = pub && isSay(e.say) ? e.say : undefined;
    if (pub && say === undefined) continue;
    const text = say === undefined ? e.text : sayText(say);
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= lastId) continue;
    if (seat !== null && !(typeof seat === 'number' && Number.isInteger(seat) && seat >= 0 && seat < playerCount)) continue;
    if (typeof name !== 'string' || typeof text !== 'string' || text.length > CHAT_RAW_MAX) continue;
    if (typeof at !== 'number' || !Number.isSafeInteger(Math.round(at))) continue;
    const clean = cleanChatText(text);
    if (!clean) continue;
    const who = (pub ? cleanPublicName : cleanChatName)(name) || (seat === null ? 'Guest' : `Seat ${seat + 1}`);
    out.push({ id, seat, name: who, text: clean, at: Math.round(at), ...(e.team === 0 || e.team === 1 ? { team: e.team as Team } : {}), ...(say === undefined ? {} : { say }) });
    lastId = id;
  }
  return out.length > CHAT_CAP ? out.slice(out.length - CHAT_CAP) : out;
}
