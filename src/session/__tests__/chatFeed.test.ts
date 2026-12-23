// The recent chat lines on the main screen (chatFeed.ts), fed the way the dock feeds them: by
// ChatUnread.observe. Arrival on this device counts (not the host's time), 30 seconds each, at most
// 3 or 5, emptied on opening the chat, nothing while open or muted, the first room is history.

import { describe, it, expect } from 'vitest';
import type { ChatEntry } from '../room';
import { ChatUnread } from '../chatUnread';
import { ChatFeed, FEED_MAX_DESK, FEED_MAX_PHONE, FEED_MS } from '../chatFeed';

const msg = (id: number, seat: number | null = 1): ChatEntry => ({ id, seat, name: seat === null ? 'Guest' : `P${seat}`, text: `m${id}`, at: 1_000 + id });
const mine = (e: ChatEntry): boolean => e.seat === 0;
const ids = (feed: ChatFeed, now: number, max = FEED_MAX_DESK): number[] => feed.at(now, max).map(l => l.entry.id);

/** A device: the unread tracker and the feed together, as chatDock.ts keeps them. */
function device(lifeMs?: number): { feed: ChatFeed; see: (chat: ChatEntry[], now: number, max?: number) => void } {
  const unread = new ChatUnread();
  const feed = new ChatFeed(lifeMs);
  return { feed, see: (chat, now, max = FEED_MAX_DESK) => feed.arrive(unread.observe('ROOMA', chat, mine), now, max) };
}

describe('the chat feed', () => {
  it('lines last 30 seconds', () => {
    expect(FEED_MS).toBe(30_000);
    expect(FEED_MAX_PHONE).toBe(3);
    expect(FEED_MAX_DESK).toBe(5);
  });

  it('the first room this device sees is history: none of it enters the feed', () => {
    const d = device();
    d.see([msg(1), msg(2), msg(3)], 0);
    expect(ids(d.feed, 0)).toEqual([]);
    expect(d.feed.nextChange(0, FEED_MAX_DESK)).toBeNull();
  });

  it('a message from someone else shows from its arrival here for 30 seconds, whatever the host clock said', () => {
    const d = device();
    d.see([], 0);
    // The host's time stamp is an hour behind this device's clock: it does not matter.
    const late = { ...msg(1), at: -3_600_000 };
    d.see([late], 50_000);
    expect(ids(d.feed, 50_000)).toEqual([1]);
    expect(d.feed.nextChange(50_000, FEED_MAX_DESK)).toBe(50_000 + FEED_MS);
    expect(ids(d.feed, 50_000 + FEED_MS - 1)).toEqual([1]);
    expect(ids(d.feed, 50_000 + FEED_MS)).toEqual([]);
    expect(d.feed.nextChange(50_000 + FEED_MS, FEED_MAX_DESK)).toBeNull();
  });

  it('own messages never enter the feed; a visitor\'s do', () => {
    const d = device();
    d.see([], 0);
    d.see([msg(1, 0), msg(2, null), msg(3, 2)], 10);
    expect(ids(d.feed, 10)).toEqual([2, 3]);
  });

  it('lines leave one after another, each 30 seconds after its own arrival', () => {
    const d = device();
    d.see([], 0);
    d.see([msg(1)], 1_000);
    d.see([msg(1), msg(2)], 5_000);
    d.see([msg(1), msg(2), msg(3)], 9_000);
    expect(ids(d.feed, 9_000)).toEqual([1, 2, 3]);
    expect(d.feed.nextChange(9_000, FEED_MAX_DESK)).toBe(31_000);
    expect(ids(d.feed, 31_000)).toEqual([2, 3]);
    expect(d.feed.nextChange(31_000, FEED_MAX_DESK)).toBe(35_000);
    expect(ids(d.feed, 35_000)).toEqual([3]);
    expect(ids(d.feed, 39_000)).toEqual([]);
  });

  it('at most 3 lines on a phone and 5 elsewhere: a new one over the limit sends the oldest away for good', () => {
    const d = device();
    d.see([], 0);
    const chat: ChatEntry[] = [];
    for (let i = 1; i <= 4; i++) {
      chat.push(msg(i));
      d.see([...chat], i * 100, FEED_MAX_PHONE);
    }
    expect(ids(d.feed, 400, FEED_MAX_PHONE)).toEqual([2, 3, 4]);
    // A wider screen later does not bring the one that left back.
    expect(ids(d.feed, 500, FEED_MAX_DESK)).toEqual([2, 3, 4]);
    for (let i = 5; i <= 8; i++) {
      chat.push(msg(i));
      d.see([...chat], i * 100, FEED_MAX_DESK);
    }
    expect(ids(d.feed, 800, FEED_MAX_DESK)).toEqual([4, 5, 6, 7, 8]);
    // A burst of messages at once keeps only the newest that fit.
    const burst = [...chat, msg(9), msg(10), msg(11), msg(12), msg(13), msg(14)];
    d.see(burst, 900, FEED_MAX_DESK);
    expect(ids(d.feed, 900, FEED_MAX_DESK)).toEqual([10, 11, 12, 13, 14]);
    // A narrower screen shows the newest 3 (and the others have left).
    expect(ids(d.feed, 900, FEED_MAX_PHONE)).toEqual([12, 13, 14]);
    expect(ids(d.feed, 900, FEED_MAX_DESK)).toEqual([12, 13, 14]);
  });

  it('opening the chat empties the feed, and nothing enters it while the chat is open', () => {
    const d = device();
    d.see([], 0);
    d.see([msg(1), msg(2)], 100);
    expect(ids(d.feed, 100)).toEqual([1, 2]);
    d.feed.setOpen(true);
    expect(ids(d.feed, 100)).toEqual([]);
    d.see([msg(1), msg(2), msg(3)], 200);
    expect(ids(d.feed, 200)).toEqual([]);
    d.feed.setOpen(false);
    // Closing does not bring anything back; the next message shows.
    expect(ids(d.feed, 300)).toEqual([]);
    d.see([msg(1), msg(2), msg(3), msg(4)], 400);
    expect(ids(d.feed, 400)).toEqual([4]);
  });

  it('muted: no lines; unmuting brings none of the muted ones back', () => {
    const d = device();
    d.see([], 0);
    d.see([msg(1)], 100);
    d.feed.setMuted(true);
    expect(ids(d.feed, 100)).toEqual([]);
    d.see([msg(1), msg(2)], 200);
    expect(ids(d.feed, 200)).toEqual([]);
    d.feed.setMuted(false);
    expect(ids(d.feed, 300)).toEqual([]);
    d.see([msg(1), msg(2), msg(3)], 400);
    expect(ids(d.feed, 400)).toEqual([3]);
  });

  it('a room reloaded behind this device is history again; clear forgets every line', () => {
    const d = device();
    d.see([], 0);
    d.see([msg(1), msg(2), msg(3)], 100);
    expect(ids(d.feed, 100)).toEqual([1, 2, 3]);
    // A new host took over from an older copy: ids 1 and 2 again, no new arrivals.
    d.see([msg(1), msg(2)], 200);
    expect(ids(d.feed, 200)).toEqual([1, 2, 3]);
    d.see([msg(1), msg(2), { ...msg(3), text: 'another 3' }], 300);
    const lines = d.feed.at(300, FEED_MAX_DESK);
    expect(lines.map(l => l.entry.text)).toEqual(['m1', 'm2', 'm3', 'another 3']);
    expect(new Set(lines.map(l => l.key)).size).toBe(4);
    d.feed.clear();
    expect(ids(d.feed, 300)).toEqual([]);
  });

  it('the line life can be shortened (the dev page does, to check the expiry)', () => {
    const d = device(2_000);
    d.see([], 0);
    d.see([msg(1)], 0);
    expect(ids(d.feed, 1_999)).toEqual([1]);
    expect(ids(d.feed, 2_000)).toEqual([]);
  });
});
