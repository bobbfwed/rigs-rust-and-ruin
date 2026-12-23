// Every label over the picture goes through here: collected while a frame is drawn, then each is put where
// neither a panel nor another label nor a handle lies. A label whose thing is out of view waits at the
// nearest free place toward it, with an arrow. All in CSS pixels.

import { FONT } from '../../render/palette';

export interface Box { left: number; top: number; right: number; bottom: number }
export type Side = 'above' | 'below' | 'left' | 'right';
export type Tone = 'aim' | 'warn' | 'good' | 'info';

export interface Label {
  /** What it belongs to, and how far from there it should start. */
  x: number; y: number; gap?: number;
  text: string;
  side?: Side;
  tone?: Tone;
  /** Higher ones choose their place first. */
  rank?: number;
  /** Points to its thing with an arrow when that is out of view. */
  far?: boolean;
}

const HIGH = 22, EDGE = 5, CLEAR = 3;
const TONES: Record<Tone, readonly [string, string]> = {
  aim: ['#ffe7c4', 'rgba(255,190,110,.6)'], warn: ['#ffcdb4', 'rgba(255,140,100,.85)'], good: ['#dcf7c4', 'rgba(165,217,119,.6)'], info: ['#cfe0ee', 'rgba(140,200,225,.4)'],
};

const hits = (a: Box, b: Box): boolean => a.left < b.right + CLEAR && b.left < a.right + CLEAR && a.top < b.bottom + CLEAR && b.top < a.bottom + CLEAR;
const free = (b: Box, taken: readonly Box[]): boolean => taken.every(t => !hits(b, t));
const box = (cx: number, cy: number, w: number): Box => ({ left: cx - w / 2, right: cx + w / 2, top: cy - HIGH / 2, bottom: cy + HIGH / 2 });

/** The place for a label `w` wide: beside its thing on the wished side, else on another, else as near as it gets. */
export function placeLabel(l: Pick<Label, 'x' | 'y' | 'gap' | 'side'>, w: number, taken: readonly Box[], W: number, H: number): Box | null {
  const inX = (x: number): number => Math.max(w / 2 + EDGE, Math.min(W - w / 2 - EDGE, x));
  const inY = (y: number): number => Math.max(HIGH / 2 + EDGE, Math.min(H - HIGH / 2 - EDGE, y));
  const gap = l.gap ?? 14, side = l.side ?? 'above';
  const at = (s: Side, more: number): Box => (s === 'above' || s === 'below'
    ? box(inX(l.x), inY(l.y + (s === 'above' ? -1 : 1) * (gap + HIGH / 2 + more)), w)
    : box(inX(l.x + (s === 'left' ? -1 : 1) * (gap + w / 2 + more)), inY(l.y), w));
  const other: Record<Side, readonly Side[]> = { above: ['above', 'below', 'right', 'left'], below: ['below', 'above', 'right', 'left'], left: ['left', 'right', 'above', 'below'], right: ['right', 'left', 'above', 'below'] };
  for (const more of [0, 24]) for (const s of other[side]) { const b = at(s, more); if (free(b, taken)) return b; }
  // Anywhere, the nearer the better.
  let best: Box | null = null, d = Infinity;
  for (let y = HIGH / 2 + EDGE; y <= H - HIGH / 2 - EDGE; y += 12) {
    for (let x = w / 2 + EDGE; x <= W - w / 2 - EDGE; x += 16) {
      const q = Math.hypot(x - l.x, (y - l.y) * 1.3);
      if (q >= d) continue;
      const b = box(x, y, w);
      if (free(b, taken)) { best = b; d = q; }
    }
  }
  return best;
}

export class Labels {
  private list: Label[] = [];
  private taken: Box[] = [];
  /** Where the labels of the last picture went, for the checks. */
  placed: { text: string; box: Box }[] = [];

  /** `walls`: the panels, and whatever else no label may cover. */
  begin(walls: readonly Box[]): void { this.list = []; this.taken = [...walls]; }
  wall(b: Box): void { this.taken.push(b); }
  round(x: number, y: number, r: number): void { this.wall({ left: x - r, right: x + r, top: y - r, bottom: y + r }); }
  put(l: Label): void { if (l.text) this.list.push(l); }

  draw(g: CanvasRenderingContext2D, W: number, H: number): void {
    this.placed = [];
    g.font = `600 13px ${FONT}`;
    for (const l of this.list.sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0))) {
      const away = l.x < 0 || l.x > W || l.y < 0 || l.y > H;
      const arrow = away && l.far === true;
      const w = g.measureText(l.text).width + 14 + (arrow ? 18 : 0);
      const b = placeLabel(l, w, this.taken, W, H);
      if (!b) continue;
      this.taken.push(b);
      this.placed.push({ text: l.text, box: b });
      const [ink, edge] = TONES[l.tone ?? 'info'];
      const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
      // Pushed far from its thing: a thin line says where it belongs.
      if (!away && Math.hypot(cx - l.x, cy - l.y) > w / 2 + (l.gap ?? 14) + 34) {
        g.strokeStyle = edge; g.lineWidth = 1; g.setLineDash([3, 4]);
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(l.x, l.y); g.stroke(); g.setLineDash([]);
      }
      g.beginPath(); g.roundRect(b.left, b.top, w, HIGH, 5);
      g.fillStyle = 'rgba(9,12,26,.92)'; g.fill();
      g.strokeStyle = edge; g.lineWidth = l.tone === 'warn' ? 1.6 : 1; g.stroke();
      g.fillStyle = ink; g.textAlign = 'left'; g.textBaseline = 'middle';
      let x = b.left + 7;
      if (arrow) {
        const a = Math.atan2(l.y - cy, l.x - cx);
        g.save(); g.translate(x + 6, cy); g.rotate(a);
        g.beginPath(); g.moveTo(6, 0); g.lineTo(-5, -5); g.lineTo(-2, 0); g.lineTo(-5, 5); g.closePath(); g.fill(); g.restore();
        x += 18;
      }
      g.fillText(l.text, x, cy + 0.5);
    }
  }
}
