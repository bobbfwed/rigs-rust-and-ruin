// A small window with the far end of a shot, drawn over the picture: the ground there, who stands there, the
// last bit of the path and the hole. It lets the main view stay with the player's own rig and its handle.

import { FONT } from '../../render/palette';
import { drawEmblem } from '../../render/index';
import { solidAt } from '../../sim/terrain';
import type { Terrain } from '../../sim/terrain';
import { GRID, jointX, jointY } from '../../sim/types';
import type { Rig } from '../../sim/types';
import type { Box } from './labels';

export interface Far {
  /** End of the path, radius of the hole, and how far off it may be; world units. */
  end: { x: number; y: number }; hole: number; spread: number;
  path: readonly number[];
  target: { x: number; y: number; name: string; color: number; rig: Rig | null } | null;
  title: string; words: string; good: boolean; bad: boolean;
}

const STEP = 2;

export class AimInset {
  private readonly ground = document.createElement('canvas');
  private key = '';

  /** The part of the world that the window shows: both ends of what matters, as large as fits. */
  private static region(f: Far, w: number, h: number): { x: number; y: number; k: number } {
    const t = f.target ?? f.end;
    const x0 = Math.min(f.end.x, t.x), x1 = Math.max(f.end.x, t.x), y0 = Math.min(f.end.y, t.y), y1 = Math.max(f.end.y, t.y);
    const k = Math.max(0.04, Math.min(0.9, (w - 16) / (x1 - x0 + 150), (h - 46) / (y1 - y0 + 120)));
    // (Steps, so that the ground is not drawn anew for every little move of the hand.)
    const q = 24 / k / 4;
    return { x: Math.round((x0 + x1) / 2 / q) * q, y: Math.round((y0 + y1) / 2 / q) * q, k };
  }

  draw(g: CanvasRenderingContext2D, b: Box, f: Far, t: Terrain): void {
    const w = b.right - b.left, h = b.bottom - b.top, r = AimInset.region(f, w, h);
    const mx = b.left + w / 2, my = b.top + h / 2;
    const X = (x: number): number => mx + (x - r.x) * r.k, Y = (y: number): number => my + (y - r.y) * r.k;
    g.save();
    g.beginPath(); g.roundRect(b.left, b.top, w, h, 7);
    g.fillStyle = '#0b1530'; g.fill();
    g.clip();
    this.readGround(t, r, w, h);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.ground, b.left, b.top, w, h);
    g.imageSmoothingEnabled = true;
    if (f.target) {
      const o = f.target;
      if (o.rig) {
        g.strokeStyle = '#dfe8f5'; g.lineWidth = Math.max(1, 1.6 * r.k); g.lineCap = 'round';
        g.beginPath();
        for (const q of o.rig.beams) { g.moveTo(X(o.x + jointX(q.a) * GRID), Y(o.y + jointY(q.a) * GRID)); g.lineTo(X(o.x + jointX(q.b) * GRID), Y(o.y + jointY(q.b) * GRID)); }
        g.stroke();
      }
      drawEmblem(g, o.color, X(o.x), Y(o.y), Math.max(9, 26 * r.k));
    }
    g.fillStyle = 'rgba(255,226,180,.95)';
    g.beginPath();
    let run = 4;
    for (let i = f.path.length - 2; i >= 2; i -= 2) {
      const x = X(f.path[i]!), y = Y(f.path[i + 1]!), px = X(f.path[i - 2]!), py = Y(f.path[i - 1]!), l = Math.hypot(x - px, y - py);
      for (; run < l; run += 7) { const u = run / l, qx = x + (px - x) * u, qy = y + (py - y) * u; g.moveTo(qx + 1.5, qy); g.arc(qx, qy, 1.5, 0, 7); }
      run -= l;
      if (x < b.left - 60 || x > b.right + 60) break;
    }
    g.fill();
    const ex = X(f.end.x), ey = Y(f.end.y);
    g.strokeStyle = '#ffd9a0'; g.lineWidth = 1.6;
    g.beginPath(); g.arc(ex, ey, Math.max(4, f.hole * r.k), 0, Math.PI * 2); g.stroke();
    if (f.spread > 20) { g.strokeStyle = 'rgba(255,190,110,.6)'; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.arc(ex, ey, Math.max(8, f.spread * r.k), 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
    g.beginPath(); g.moveTo(ex - 8, ey); g.lineTo(ex + 8, ey); g.moveTo(ex, ey - 8); g.lineTo(ex, ey + 8); g.strokeStyle = '#ffd9a0'; g.lineWidth = 1.2; g.stroke();
    // The words, above and below, on their own ground.
    g.font = `600 12px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left';
    const line = (text: string, y: number, ink: string): void => {
      g.fillStyle = 'rgba(9,12,26,.86)'; g.fillRect(b.left, y - 9, w, 18);
      let s = text;
      while (s.length > 4 && g.measureText(s).width > w - 12) s = `${s.slice(0, -2).trimEnd()}…`;
      g.fillStyle = ink; g.fillText(s, b.left + 6, y + 0.5);
    };
    line(f.title, b.top + 9, '#cfe0ee');
    line(f.words, b.bottom - 9, f.good ? '#dcf7c4' : f.bad ? '#ffcdb4' : '#ffe7c4');
    g.restore();
    g.beginPath(); g.roundRect(b.left, b.top, w, h, 7);
    g.strokeStyle = f.good ? 'rgba(165,217,119,.8)' : 'rgba(255,190,110,.7)'; g.lineWidth = 1.5; g.stroke();
  }

  private readGround(t: Terrain, r: { x: number; y: number; k: number }, w: number, h: number): void {
    const cw = Math.round(w / STEP), ch = Math.round(h / STEP);
    const key = `${r.x}:${r.y}:${r.k.toFixed(3)}:${cw}:${ch}`;
    if (key === this.key) return;
    this.key = key;
    this.ground.width = cw; this.ground.height = ch;
    const g = this.ground.getContext('2d')!, img = g.createImageData(cw, ch), above = new Uint8Array(cw);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const solid = solidAt(t, r.x + ((x + 0.5) * STEP - w / 2) / r.k, r.y + ((y + 0.5) * STEP - h / 2) / r.k), o = (y * cw + x) * 4;
      if (solid) { const edge = above[x] === 0 && y > 0; img.data[o] = edge ? 150 : 48; img.data[o + 1] = edge ? 214 : 70; img.data[o + 2] = edge ? 208 : 108; img.data[o + 3] = 255; }
      above[x] = solid ? 1 : 0;
    }
    g.putImageData(img, 0, 0);
  }
}
