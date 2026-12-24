// The price of what is being built, at the hand: large, with the length and the strength under it. It keeps clear of
// the beam and, on touch, of the finger, and stays inside the picture. CSS pixels.

import { FONT } from '../../render/palette';
import type { Box } from './labels';

export type TagTone = 'ok' | 'dear' | 'no';
export interface Tag {
  main: string;
  sub: string;
  /** Share of its strength that is left, for the bar; null: none. */
  share: number | null;
  tone: TagTone;
  /** One more line, in amber: something the player should know before letting go. */
  warn?: string;
}

const INK: Record<TagTone, readonly [string, string]> = { ok: ['#eafcff', 'rgba(140,206,214,.65)'], dear: ['#ffce7a', 'rgba(255,190,100,.85)'], no: ['#ff9a88', 'rgba(255,112,96,.9)'] };
const GAP = 20, EDGE = 4;

/**
 * Where it goes. `x, y`: the end of the beam; `dx, dy`: from there to where the beam comes from; `touch`: the finger is
 * below the end. Above, unless the beam or the finger is there; the first side with room, else pushed into the view.
 * `walls`: the panels and buttons, which it never covers.
 */
export function placeTag(x: number, y: number, dx: number, dy: number, w: number, h: number, view: Box, touch: boolean, walls: readonly Box[] = []): Box {
  const clear = (b: Box): boolean => walls.every(q => b.left >= q.right || b.right <= q.left || b.top >= q.bottom || b.bottom <= q.top);
  const offEnd = (b: Box): boolean => x < b.left - 4 || x > b.right + 4 || y < b.top - 4 || y > b.bottom + 4;
  const box = (cx: number, cy: number): Box => ({ left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 });
  const inside = (b: Box): Box => {
    const l = Math.max(view.left + EDGE, Math.min(view.right - EDGE - w, b.left)), t = Math.max(view.top + EDGE, Math.min(view.bottom - EDGE - h, b.top));
    return { left: l, right: l + w, top: t, bottom: t + h };
  };
  const above = box(x, y - GAP - h / 2), below = box(x, y + GAP + h / 2), right = box(x + GAP + w / 2, y), left = box(x - GAP - w / 2, y);
  // The beam comes from above: then the box goes on the side away from it.
  const down = -dy > Math.abs(dx) * 0.5, sides = dx > 0 ? [left, right] : [right, left];
  const list = down ? (touch ? [...sides, above] : [below, ...sides, above]) : [above, ...sides, ...(touch ? [] : [below])];
  const shift = (b: Box): number => { const q = inside(b); return Math.hypot(q.left - b.left, q.top - b.top); };
  let best = list[0]!;
  // A little push sideways is fine, as long as it does not come to lie on the end itself.
  for (const b of list) { if (shift(b) < 1) { best = b; break; } if (shift(b) < shift(best)) best = b; }
  const upright = best === above || best === below, q = inside(best);
  const first = upright && q.top < y && q.bottom > y ? inside(sides.find(b => shift(b) < 1) ?? sides[0]!) : q;
  if (clear(first)) return first;
  // A panel is there: another side, or else the nearest place that is free, not under a finger, and below it only if there is none other.
  for (const b of list) { const c = inside(b); if (clear(c) && offEnd(c)) return c; }
  let near = first, d = Infinity;
  const finger = (b: Box): boolean => touch && b.left < x + 34 && b.right > x - 34 && b.bottom > y;
  for (const under of [false, true]) if (d === Infinity) for (let t = view.top + EDGE; t + h <= view.bottom - EDGE; t += 8) for (let l = view.left + EDGE; l + w <= view.right - EDGE; l += 12) {
    const c: Box = { left: l, right: l + w, top: t, bottom: t + h }, far = Math.hypot(l + w / 2 - x, t + h / 2 - y);
    if (far < d && clear(c) && offEnd(c) && !finger(c) && (under || !touch || t <= y)) { near = c; d = far; }
  }
  return near;
}

export function drawTag(g: CanvasRenderingContext2D, tag: Tag, x: number, y: number, dx: number, dy: number, view: Box, touch: boolean, walls: readonly Box[]): Box {
  const [ink, edge] = INK[tag.tone];
  const big = `800 ${touch ? 22 : 21}px ${FONT}`, little = `600 12.5px ${FONT}`;
  g.font = big;
  const w1 = g.measureText(tag.main).width;
  g.font = little;
  const w2 = tag.sub ? g.measureText(tag.sub).width : 0, w3 = tag.warn ? g.measureText(tag.warn).width : 0;
  const w = Math.ceil(Math.max(w1, w2, w3, 44) + 20), h = (tag.sub ? (tag.share === null ? 48 : 54) : 34) + (tag.warn ? 17 : 0);
  const b = placeTag(x, y, dx, dy, w, h, view, touch, walls), cx = (b.left + b.right) / 2;
  g.setLineDash([]);
  g.beginPath(); g.roundRect(b.left, b.top, w, h, 8);
  g.fillStyle = 'rgba(8,11,25,.94)'; g.fill();
  g.strokeStyle = edge; g.lineWidth = 1.5; g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = big; g.fillStyle = ink; g.fillText(tag.main, cx, b.top + 18);
  if (tag.sub) { g.font = little; g.fillStyle = '#c4d3e6'; g.fillText(tag.sub, cx, b.top + 36.5); }
  if (tag.warn) { g.font = little; g.fillStyle = '#ffce7a'; g.fillText(tag.warn, cx, b.top + (tag.sub ? 53.5 : 36.5)); }
  if (tag.share !== null) {
    const l = b.left + 9, full = w - 18;
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(l, b.bottom - 7.5, full, 3);
    g.fillStyle = tag.share >= 0.75 ? '#8fdc9a' : tag.share >= 0.35 ? '#ffce7a' : '#ff8c6c'; g.fillRect(l, b.bottom - 7.5, Math.max(3, full * tag.share), 3);
  }
  return b;
}
