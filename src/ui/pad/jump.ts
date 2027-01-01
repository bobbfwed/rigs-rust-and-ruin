// The D-pad moves the pointer from one button to the next. Which one is next that way is worked out here, without the page.

export interface Spot { x: number; y: number }
export type Way = 'up' | 'down' | 'left' | 'right';

/**
 * Of these places the next one in that direction, or -1. What lies straight that way comes before what lies aside: a place counts as further
 * the more one has to turn for it, and not at all beyond about 60 degrees.
 */
export function nextSpot(from: Spot, all: readonly Spot[], way: Way): number {
  let best = -1, least = Infinity;
  for (let i = 0; i < all.length; i++) {
    const dx = all[i]!.x - from.x, dy = all[i]!.y - from.y;
    const on = way === 'left' ? -dx : way === 'right' ? dx : way === 'up' ? -dy : dy, aside = Math.abs(way === 'left' || way === 'right' ? dy : dx);
    if (on < 4 || aside > on * 1.8 + 12) continue;
    const far = on + aside * 2;
    if (far < least) { least = far; best = i; }
  }
  return best;
}
