// Where the recent chat lines go (chat/feedPlace.ts): slid along a column past the interface they
// would cover, never over it; no place when the column has no room.

import { describe, it, expect } from 'vitest';
import { FEED_GAP, fitInColumn, placeFeedBox, type Box, type FeedColumn } from '../chat/feedPlace';

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h });
const cover = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// A phone in portrait, 360 × 740: the top row, a small label under it at the left, the camera
// buttons down the right, the bottom sheet.
const topRow = box(8, 8, 344, 48);
const label = box(8, 66, 150, 34);
const cams = box(308, 66, 44, 196);
const sheet = box(0, 600, 360, 140);
const phone: FeedColumn = { left: 8, width: 272, anchor: 'top', start: 8, min: 0, max: 740 };

describe('placing the chat feed', () => {
  it('on a phone: at the left edge under the top row and whatever is stacked under it', () => {
    const at = fitInColumn(phone, 260, 90, [topRow, label, cams, sheet]);
    expect(at).toEqual({ left: 8, top: 100 + FEED_GAP });
    const feed = box(at!.left, at!.top, 260, 90);
    for (const o of [topRow, label, cams, sheet]) expect(cover(feed, o)).toBe(false);
  });

  it('a notice under the label pushes it further down', () => {
    const notice = box(80, 110, 200, 40);
    expect(fitInColumn(phone, 260, 90, [topRow, label, cams, sheet, notice])).toEqual({ left: 8, top: 150 + FEED_GAP });
  });

  it('anchored at the bottom: above the bottom panels, sliding up past what is in the way', () => {
    // A desktop: two bars at the bottom, a panel at the lower left.
    const yours = box(16, 1050 - 198, 1888, 184);
    const bar = box(16, 1050 - 260, 1888, 52);
    const side = box(40, 600, 300, 150);
    const desk: FeedColumn = { left: 16, width: 380, anchor: 'bottom', start: 1050 - 16, min: 0, max: 1050 };
    const at = fitInColumn(desk, 380, 120, [yours, bar, side]);
    expect(at).toEqual({ left: 16, top: 600 - FEED_GAP - 120 });
    const without = fitInColumn(desk, 380, 120, [yours, bar]);
    expect(without).toEqual({ left: 16, top: bar.top - FEED_GAP - 120 });
  });

  it('no room in the column: null, and the next column is tried', () => {
    const full = box(0, 0, 360, 740); // a dialog over everything
    expect(fitInColumn(phone, 260, 90, [full])).toBeNull();
    const tight: FeedColumn = { ...phone, max: 180 };
    expect(fitInColumn(tight, 260, 90, [topRow, label])).toBeNull();
    const up: FeedColumn = { left: 8, width: 272, anchor: 'bottom', start: 732, min: 0, max: 740 };
    const placed = placeFeedBox([tight, up], () => ({ w: 260, h: 90 }), [topRow, label, sheet]);
    expect(placed).toEqual({ col: up, left: 8, top: 600 - FEED_GAP - 90 });
    expect(placeFeedBox([tight], () => ({ w: 260, h: 90 }), [topRow, label])).toBeNull();
  });

  it('empty boxes are not in the way, and an empty feed needs no room', () => {
    expect(fitInColumn(phone, 260, 90, [box(8, 8, 0, 0)])).toEqual({ left: 8, top: 8 });
    expect(fitInColumn(phone, 0, 0, [topRow])).toEqual({ left: 8, top: 8 });
  });
});
