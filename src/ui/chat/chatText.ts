// Words and small decisions of the chat panel, kept apart from the DOM so they are tested in Vitest.

import type { ChatEntry, Room } from '../../session/room';
import { COLORS } from '../icons';

/** The colour `t` of the way from `a` to `b` (all #rrggbb). */
function mixHex(a: string, b: string, t: number): string {
  const part = (hex: string, i: number): number => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map(i => Math.round(part(a, i) * (1 - t) + part(b, i) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** The unread count as the badge shows it: "9+" above 9, nothing for 0. */
export function badgeText(n: number): string {
  return n <= 0 ? '' : n > 9 ? '9+' : String(n);
}

/** The chat button's label for screen readers, with the unread count. */
export function chatButtonLabel(unread: number, muted: boolean, open: boolean): string {
  if (open) return 'Close the chat';
  if (muted) return 'Chat (muted)';
  return unread > 0 ? `Chat, ${unread} unread ${unread === 1 ? 'message' : 'messages'}` : 'Chat';
}

/** The local time of a message as HH:MM. */
export function chatTime(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** The name screen readers give the feed of recent lines on the main screen. */
export const feedLabel = 'New chat messages';

/**
 * The look of a line of the feed over the game's picture: light text on a soft dark backing that lets
 * the picture show through (chat.css reads these as --feed-ink and --feed-back).
 */
export const FEED_INK = '#eaf4fc';
export const FEED_BACK = { color: '#050a18', alpha: 0.66 } as const;
/**
 * The backing on screens without a picture (such as the lobby): the same colour, nearly
 * opaque, so the seat cards and other text under a line do not show through it.
 */
export const FEED_BACK_SOLID = { color: FEED_BACK.color, alpha: 0.94 } as const;

/** The feed's backing as CSS: see-through over the picture, nearly opaque elsewhere. */
export function feedBack(overPicture: boolean): string {
  const b = overPicture ? FEED_BACK : FEED_BACK_SOLID;
  return hexAlpha(b.color, b.alpha);
}

/** A #rrggbb colour with an opacity, as CSS rgba(). */
export function hexAlpha(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** What the Mute switch in the chat panel does (its tooltip). */
export const MUTE_TITLE = 'No recent messages on the screen and no unread count on this device';

/** Whether `e` shares the name line of the message before it: the same sender, within a minute. */
export function sharesNameLine(prev: ChatEntry | undefined, e: ChatEntry): boolean {
  return !!prev && prev.team === e.team && prev.seat === e.seat && prev.name === e.name && e.at - prev.at >= 0 && e.at - prev.at < 60_000;
}

/**
 * The colour of a sender's name: the seat's player colour (as on the seats), lightened
 * so it stays readable on the dark panel; null for a visitor without a seat (neutral text colour).
 */
export function senderColor(room: Room | null, e: ChatEntry): string | null {
  if (e.seat === null) return null;
  const seat = room?.seats[e.seat];
  return seat ? mixHex(COLORS[seat.color], '#ffffff', 0.3) : null;
}

/** Whom the next message goes to: the button beside the field, its explanation, and the empty field. */
export const CHAT_TO = {
  all: { label: 'All', title: 'Messages go to everyone. Press to write to your team only.', field: 'Message everyone' },
  team: { label: 'Team', title: 'Messages go to your team only. Press to write to everyone.', field: 'Message your team' },
} as const;
/** Beside the sender's name on a message only the team got. */
export const TEAM_ONLY = 'team only';

/** Said in the chat when a message was refused by the local rate limit. */
export const TOO_FAST_TEXT = 'You are sending messages too quickly.';

/** For screen readers, after a message of one's own that the host has not answered yet. */
export const ON_THE_WAY = '(being sent)';

/** Said in the chat when a message was not kept for another reason. */
export const NOT_SENT_TEXT = 'Your message was not sent.';
