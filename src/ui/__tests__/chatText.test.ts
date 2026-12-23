// The chat panel's words and small decisions: the badge, the button label, the time, the look of
// the recent lines on the main screen, shared name lines and readable sender colours.

import { describe, it, expect } from 'vitest';
import type { ChatEntry, Room } from '../../session/room';
import { SEAT_COLORS, newLobbyRoom } from '../../session/room';
import { FEED_BACK, FEED_BACK_SOLID, FEED_INK, badgeText, feedBack, chatButtonLabel, chatTime, hexAlpha, senderColor, sharesNameLine } from '../chat/chatText';

/** The colour `hex` at `alpha` over the colour `under` (all #rrggbb), as #rrggbb. */
function over(hex: string, alpha: number, under: string): string {
  const ch = (s: string, i: number): number => parseInt(s.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map(i => Math.round(ch(hex, i) * alpha + ch(under, i) * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`;
}

const e = (id: number, seat: number | null, at: number, name = seat === null ? 'Guest' : `P${seat}`): ChatEntry => ({ id, seat, name, text: 'hi', at });

function luminance(hex: string): number {
  const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
}
const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe('chat words', () => {
  it('the badge shows the count, "9+" above 9, nothing for none', () => {
    expect(badgeText(0)).toBe('');
    expect(badgeText(1)).toBe('1');
    expect(badgeText(9)).toBe('9');
    expect(badgeText(10)).toBe('9+');
  });

  it('the button label carries the unread count', () => {
    expect(chatButtonLabel(0, false, false)).toBe('Chat');
    expect(chatButtonLabel(1, false, false)).toBe('Chat, 1 unread message');
    expect(chatButtonLabel(12, false, false)).toBe('Chat, 12 unread messages');
    expect(chatButtonLabel(3, true, false)).toBe('Chat (muted)');
    expect(chatButtonLabel(3, false, true)).toBe('Close the chat');
  });

  it('the time is HH:MM', () => {
    expect(chatTime(new Date(2026, 10, 29, 9, 5).getTime())).toBe('09:05');
    expect(chatTime(new Date(2026, 10, 29, 23, 59).getTime())).toBe('23:59');
  });

  it('the lines on the main screen read over the picture: light text on a see-through dark backing', () => {
    expect(hexAlpha('#050a18', 0.66)).toBe('rgba(5, 10, 24, 0.66)');
    expect(FEED_BACK.alpha).toBeLessThan(0.8); // the picture shows through
    // Over the brightest piece (white), the backing still keeps the text readable...
    expect(contrast(FEED_INK, over(FEED_BACK.color, FEED_BACK.alpha, '#ffffff'))).toBeGreaterThanOrEqual(4.5);
    // ...and over the night sky, each player's name colour is.
    const room: Room = newLobbyRoom('ROOMA', 'Ann');
    for (const [i, color] of SEAT_COLORS.entries()) {
      const c = senderColor({ ...room, seats: room.seats.map(s => (s.index === 0 ? { ...s, color } : s)) }, e(i, 0, 0))!;
      expect(contrast(c, over(FEED_BACK.color, FEED_BACK.alpha, '#040714')), color).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c, over(FEED_BACK.color, FEED_BACK.alpha, '#808080')), color).toBeGreaterThanOrEqual(3);
    }
    expect(feedBack(true)).toBe(hexAlpha(FEED_BACK.color, FEED_BACK.alpha));
  });

  it('without a picture (such as the lobby) the backing is nearly opaque: what lies under a line does not show through', () => {
    expect(feedBack(false)).toBe(hexAlpha(FEED_BACK_SOLID.color, FEED_BACK_SOLID.alpha));
    expect(FEED_BACK_SOLID.color).toBe(FEED_BACK.color); // the same shape and colour, only less see-through
    expect(FEED_BACK_SOLID.alpha).toBeGreaterThanOrEqual(0.9);
    // White text under the line (a seat name) barely differs from a black background there: it
    // cannot be read through the backing...
    expect(contrast(over(FEED_BACK_SOLID.color, FEED_BACK_SOLID.alpha, '#ffffff'), over(FEED_BACK_SOLID.color, FEED_BACK_SOLID.alpha, '#000000'))).toBeLessThan(1.2);
    // ...while the see-through backing over the picture lets it show (which is why it is not used here).
    expect(contrast(over(FEED_BACK.color, FEED_BACK.alpha, '#ffffff'), over(FEED_BACK.color, FEED_BACK.alpha, '#000000'))).toBeGreaterThan(2);
    // The text and every player's name colour read on it, whatever lies under it.
    const room: Room = newLobbyRoom('ROOMA', 'Ann');
    for (const under of ['#ffffff', '#808080', '#17143c']) {
      const back = over(FEED_BACK_SOLID.color, FEED_BACK_SOLID.alpha, under);
      expect(contrast(FEED_INK, back), under).toBeGreaterThanOrEqual(7);
      for (const [i, color] of SEAT_COLORS.entries()) {
        const c = senderColor({ ...room, seats: room.seats.map(s => (s.index === 0 ? { ...s, color } : s)) }, e(i, 0, 0))!;
        expect(contrast(c, back), `${color} over ${under}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('messages from one sender within a minute share a name line', () => {
    expect(sharesNameLine(undefined, e(1, 0, 0))).toBe(false);
    expect(sharesNameLine(e(1, 0, 0), e(2, 0, 59_000))).toBe(true);
    expect(sharesNameLine(e(1, 0, 0), e(2, 0, 60_000))).toBe(false);
    expect(sharesNameLine(e(1, 0, 0), e(2, 1, 1_000))).toBe(false);
    expect(sharesNameLine(e(1, null, 0, 'Cy'), e(2, null, 1_000, 'Dee'))).toBe(false);
  });

  it('sender names use the seat colour, readable on the panel; visitors the neutral colour', () => {
    const room: Room = newLobbyRoom('ROOMA', 'Ann');
    for (const [i, color] of SEAT_COLORS.entries()) {
      const c = senderColor({ ...room, seats: room.seats.map(s => (s.index === 0 ? { ...s, color } : s)) }, e(i, 0, 0))!;
      expect(contrast(c, '#101b38'), color).toBeGreaterThanOrEqual(4.5);
    }
    expect(senderColor(room, e(1, null, 0))).toBeNull();
  });
});
