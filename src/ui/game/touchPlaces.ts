// Where the buttons on the glass are, if the player has moved them (src/settings). The page lays everything out as it was made, and then each moved
// button is shifted to its place: so the others stay where they are, and what nobody moved goes on fitting every screen.

import type { Place, Settings, TouchId } from '../../settings';
import { TOUCH_IDS } from '../../settings';

type Places = Settings['touch']['places'];
export interface Box { x: number; y: number; w: number; h: number }
/** No button comes nearer to the edge than this. */
const EDGE = 2;

/** The middle of a button on a screen of this size; never partly outside. `size`: of the button as it was made. */
export function middleOf(p: Place, size: { w: number; h: number }, W: number, H: number): { x: number; y: number } {
  const hw = Math.min(W / 2, (size.w * p.s) / 2 + EDGE), hh = Math.min(H / 2, (size.h * p.s) / 2 + EDGE);
  return { x: Math.max(hw, Math.min(W - hw, p.x >= 0 ? p.x : W + p.x)), y: Math.max(hh, Math.min(H - hh, p.y >= 0 ? p.y : H + p.y)) };
}
/** The place to be kept for a button whose middle is here: measured from the nearest edges, so that on another screen it is still under the same thumb. */
export function placeAt(x: number, y: number, s: number, W: number, H: number): Place {
  // (Never 0 from the right or the bottom: that would be 0 from the left.)
  return { x: x <= W / 2 ? Math.round(x) : Math.min(-1, Math.round(x - W)), y: y <= H / 2 ? Math.round(y) : Math.min(-1, Math.round(y - H)), s };
}

/** What is seen of a button: of the stick not its whole field. */
const faceOf = (root: HTMLElement, id: TouchId): HTMLElement | null => {
  const e = root.querySelector<HTMLElement>(`[data-place="${id}"]`), face = id === 'stick' ? e?.firstElementChild as HTMLElement | null | undefined : e;
  return face && face.getClientRects().length > 0 ? face : null;
};
const boxOf = (e: HTMLElement): Box => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
/** Where each button is now that can be seen. */
export function boxes(root: HTMLElement): Map<TouchId, Box> {
  const out = new Map<TouchId, Box>();
  for (const id of TOUCH_IDS) { const e = faceOf(root, id); if (e) out.set(id, boxOf(e)); }
  return out;
}

/** Shifts the buttons. Measures the page, so only when something about it has changed. */
export function putPlaces(root: HTMLElement, places: Places): void {
  const W = innerWidth, H = innerHeight;
  for (const id of TOUCH_IDS) for (const v of ['x', 'y', 's']) root.style.removeProperty(`--${id}-${v}`);
  const moved = TOUCH_IDS.filter(id => places[id]), made = new Map(moved.map(id => { const e = faceOf(root, id); return [id, e && boxOf(e)] as const; }));
  for (const id of moved) {
    const from = made.get(id), p = places[id]!;
    if (!from) continue;
    const to = middleOf(p, from, W, H);
    root.style.setProperty(`--${id}-x`, `${(to.x - from.x).toFixed(1)}px`);
    root.style.setProperty(`--${id}-y`, `${(to.y - from.y).toFixed(1)}px`);
    root.style.setProperty(`--${id}-s`, String(p.s));
  }
}

/** Which of them lie on each other, by more than a hair. */
export function overlaps(all: ReadonlyMap<TouchId, Box>): Set<TouchId> {
  const out = new Set<TouchId>(), list = [...all];
  for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
    const [a, p] = list[i]!, [b, q] = list[k]!;
    if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 - 4 && Math.abs(p.y - q.y) < (p.h + q.h) / 2 - 4) { out.add(a); out.add(b); }
  }
  return out;
}
