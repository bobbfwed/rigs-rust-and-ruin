// The unread rules of the chat (chatUnread.ts): the first room counts as read, own messages never
// count, opening the chat reads everything, a room behind the last read id moves the baseline.

import { describe, it, expect } from 'vitest';
import { CHAT_CAP, type ChatEntry } from '../room';
import { ChatUnread } from '../chatUnread';

const msg = (id: number, seat: number | null = 1): ChatEntry => ({ id, seat, name: seat === null ? 'Guest' : `P${seat}`, text: `m${id}`, at: id });
const list = (...ids: number[]): ChatEntry[] => ids.map(id => msg(id));
const mine = (e: ChatEntry): boolean => e.seat === 0;

describe('unread chat messages', () => {
  it('everything in the first room counts as read, and nothing is toasted', () => {
    const u = new ChatUnread();
    expect(u.observe('ROOMA', list(1, 2, 3), mine)).toEqual([]);
    expect(u.count(list(1, 2, 3), mine)).toBe(0);
  });

  it('new messages from others are unread and toasted; own messages are neither', () => {
    const u = new ChatUnread();
    u.observe('ROOMA', list(1), mine);
    const chat = [msg(1), msg(2), msg(3, 0), msg(4, null)];
    expect(u.observe('ROOMA', chat, mine).map(e => e.id)).toEqual([2, 4]);
    expect(u.count(chat, mine)).toBe(2);
    // The same room again: nothing new to toast, still unread.
    expect(u.observe('ROOMA', chat, mine)).toEqual([]);
    expect(u.count(chat, mine)).toBe(2);
  });

  it('opening the chat marks everything read', () => {
    const u = new ChatUnread();
    u.observe('ROOMA', [], mine);
    const chat = list(1, 2, 3);
    u.observe('ROOMA', chat, mine);
    expect(u.count(chat, mine)).toBe(3);
    u.markRead(chat);
    expect(u.count(chat, mine)).toBe(0);
    const more = list(1, 2, 3, 4);
    expect(u.observe('ROOMA', more, mine).map(e => e.id)).toEqual([4]);
    expect(u.count(more, mine)).toBe(1);
  });

  it('a room whose newest id is below the last read id resets the baseline to its newest id', () => {
    const u = new ChatUnread();
    u.observe('ROOMA', list(1, 2, 3, 4, 5), mine);
    const reloaded = list(1, 2);
    expect(u.observe('ROOMA', reloaded, mine)).toEqual([]);
    expect(u.count(reloaded, mine)).toBe(0);
    const next = list(1, 2, 3);
    expect(u.observe('ROOMA', next, mine).map(e => e.id)).toEqual([3]);
    expect(u.count(next, mine)).toBe(1);
  });

  it('a different room starts again: its messages count as read', () => {
    const u = new ChatUnread();
    u.observe('ROOMA', list(1), mine);
    expect(u.observe('ROOMB', list(1, 2, 3, 4, 5, 6, 7), mine)).toEqual([]);
    expect(u.count(list(1, 2, 3, 4, 5, 6, 7), mine)).toBe(0);
    u.reset();
    expect(u.count(list(1, 2), mine)).toBe(0);
    expect(u.observe('ROOMB', list(1, 2), mine)).toEqual([]);
  });

  it('only the last CHAT_CAP (100) are in the room: messages pushed out are not counted', () => {
    const u = new ChatUnread();
    u.observe('ROOMA', list(1), mine);
    const chat = Array.from({ length: CHAT_CAP }, (_, i) => msg(i + 11));
    expect(u.count(chat, mine)).toBe(CHAT_CAP);
  });
});
