// Where the recent chat lines go (chatDock.ts measures, this decides): a column at a side of the
// screen, and the feed slid along it, from where it would like to be, past every piece of
// interface it would cover. Pure, so it is tested in Vitest.

export interface Box { left: number; top: number; right: number; bottom: number }

/**
 * A place to try. `anchor: 'top'`: the feed's top starts at `start` and slides down;
 * `'bottom'`: its bottom starts at `start` and slides up. It must stay within `min`..`max`
 * (screen y). `left` and `width` are the column's left edge and widest line.
 */
export interface FeedColumn {
  left: number;
  width: number;
  anchor: 'top' | 'bottom';
  start: number;
  min: number;
  max: number;
}

/** Space kept between the feed and the interface around it. */
export const FEED_GAP = 8;

const overlaps = (a: Box, b: Box, gap: number): boolean =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

/**
 * The top-left corner for a feed of `w` × `h` in `col`, clear of every obstacle by `gap`; null
 * when it would have to leave the column's range (no room there).
 */
export function fitInColumn(col: FeedColumn, w: number, h: number, obstacles: readonly Box[], gap = FEED_GAP): { left: number; top: number } | null {
  if (w <= 0 || h <= 0) return { left: col.left, top: col.anchor === 'top' ? col.start : col.start - h };
  let top = col.anchor === 'top' ? col.start : col.start - h;
  // Each step moves past at least one obstacle for good, so this ends.
  for (let i = 0; i <= obstacles.length; i++) {
    if (top < col.min || top + h > col.max) return null;
    const box: Box = { left: col.left, top, right: col.left + w, bottom: top + h };
    const hit = obstacles.filter(o => o.right > o.left && o.bottom > o.top && overlaps(box, o, gap));
    if (hit.length === 0) return { left: col.left, top };
    top = col.anchor === 'top'
      ? Math.max(...hit.map(o => o.bottom)) + gap
      : Math.min(...hit.map(o => o.top)) - gap - h;
  }
  return null;
}

/** The first column with room for the feed, and where in it; null when none has room. */
export function placeFeedBox(cols: readonly FeedColumn[], size: (col: FeedColumn) => { w: number; h: number }, obstacles: readonly Box[]): { col: FeedColumn; left: number; top: number } | null {
  for (const col of cols) {
    const { w, h } = size(col);
    const at = fitInColumn(col, w, h, obstacles);
    if (at) return { col, ...at };
  }
  return null;
}
