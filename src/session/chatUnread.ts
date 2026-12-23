// Which chat messages this device has not read yet, and which ones just arrived (for the toast).
// Per device and in memory only; pure (no DOM, no clock), so the rules are tested in Vitest.
//
// - The first room seen (of a room code) counts as read: a room joined late never shows its
//   old messages as unread or toasts them.
// - After that, a message is unread when its id is above the last id read and it was not sent by
//   this device's own player.
// - Opening the chat, or a message arriving while the chat is open and at its newest message,
//   marks everything read (markRead).
// - A room whose newest id is below the last id read (another or a reloaded room) moves the
//   baseline down to its newest id.

import type { ChatEntry } from './room';

export class ChatUnread {
  private code: string | null = null;
  /** The newest id read; null until a room was seen. */
  private lastRead: number | null = null;
  /** The newest id seen (anything above it is new in the next room). */
  private lastSeen: number | null = null;

  /**
   * Take the room's chat as it arrived. Returns the messages that are new since the last room and
   * were sent by someone else (oldest first): the ones a toast may show.
   */
  observe(code: string, chat: readonly ChatEntry[], isOwn: (e: ChatEntry) => boolean): ChatEntry[] {
    const newest = newestId(chat);
    if (this.code !== code || this.lastRead === null || this.lastSeen === null) {
      this.code = code;
      this.lastRead = newest;
      this.lastSeen = newest;
      return [];
    }
    if (newest < this.lastRead) this.lastRead = newest;
    const since = Math.min(this.lastSeen, newest);
    this.lastSeen = newest;
    return chat.filter(e => e.id > since && !isOwn(e));
  }

  /** How many messages are unread. */
  count(chat: readonly ChatEntry[], isOwn: (e: ChatEntry) => boolean): number {
    const read = this.lastRead;
    if (read === null) return 0;
    return chat.filter(e => e.id > read && !isOwn(e)).length;
  }

  /** Everything in this chat counts as read. */
  markRead(chat: readonly ChatEntry[]): void {
    this.lastRead = newestId(chat);
    this.lastSeen = Math.max(this.lastSeen ?? 0, this.lastRead);
  }

  /** Forget the room (the player left it). */
  reset(): void {
    this.code = null;
    this.lastRead = null;
    this.lastSeen = null;
  }
}

function newestId(chat: readonly ChatEntry[]): number {
  return chat.length > 0 ? chat[chat.length - 1]!.id : 0;
}
