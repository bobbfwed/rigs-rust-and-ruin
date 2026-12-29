// The small sign above each rig: the player's emblem and name in their colour, always at the same size on
// screen, so every rig can be found and told apart at any zoom. If a rig is outside the picture, its
// emblem waits at the edge.

import { PLAYER_COLORS } from '../session/playerColors';
import type { Emblem } from '../session/playerColors';
import type { World } from '../sim/physics';
import { FONT, SEATS, SEAT_COLOR, TEAM, TEAM_LINE } from './palette';
import type { Frame, Rigs } from './rigs';
import { context, makeCanvas, rgba, roundRect } from './util';
import type { Ctx } from './util';

/** The shapes of src/ui/icons.ts, on a field of 24 x 24. */
const SHAPES: Record<Emblem, string> = {
  square: 'M5 5h14v14H5z',
  triangle: 'M12 3.5 21 19.5H3z',
  circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  diamond: 'M12 2.5 20.5 12 12 21.5 3.5 12z',
  ring: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  cross: 'M9 3.5h6V9h5.5v6H15v5.5H9V15H3.5V9H9z',
  star: 'm12 2.5 2.8 6.4 7 .7-5.3 4.6 1.6 6.8-6.1-3.6L5.9 21l1.6-6.8-5.3-4.6 7-.7z',
  bars: 'M4 4h4v16H4zM10 4h4v16h-4zM16 4h4v16h-4z',
};

/** Draws a seat's emblem around a point; `size` is the side of its field. */
/** `seat`: here the number of a player colour. */
export function drawEmblem(g: Ctx, seat: number, x: number, y: number, size: number): void {
  const s = size / 24;
  g.save();
  g.translate(x - size / 2, y - size / 2);
  g.scale(s, s);
  g.fillStyle = TEAM[seat]!;
  g.fill(new Path2D(SHAPES[PLAYER_COLORS[seat]!.emblem]), 'evenodd');
  g.restore();
}

/** Two chevrons, pointing up: a friend. */
export function drawChevrons(g: Ctx, x: number, y: number, s: number): void {
  g.save();
  g.strokeStyle = '#eaf4f8'; g.lineWidth = Math.max(1.6, s * 0.42); g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  for (const d of [-0.1, 0.95]) { g.moveTo(x - s, y + s * (d + 0.15)); g.lineTo(x, y + s * (d - 0.85)); g.lineTo(x + s, y + s * (d + 0.15)); }
  g.stroke();
  g.restore();
}

/** A shield: a friend that must not be lost. */
function drawShield(g: Ctx, x: number, y: number, s: number): void {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = '#eaf4f8';
  g.fill(new Path2D('M0-1.150 1-.7V.1C1 .7.500 1.050 0 1.300-.5 1.050-1 .7-1 .1V-.7Z'));
  g.restore();
}

const H = 20;

export class Markers {
  private readonly plates: (HTMLCanvasElement | null)[] = new Array<null>(SEATS).fill(null);
  private readonly signs: (HTMLCanvasElement | null)[] = new Array<null>(SEATS).fill(null);
  private names: readonly string[] = [];
  private you = -1;
  private mates: readonly boolean[] = [];
  private wards: readonly boolean[] = [];
  private bystanders: readonly boolean[] = [];
  private ratio = 1;

  /** Names by seat, and the seat of the player at this screen (-1: only watching). */
  setPlayers(names: readonly string[], you: number, mates: readonly boolean[] = [], wards: readonly boolean[] = [], bystanders: readonly boolean[] = []): void {
    this.mates = mates;
    this.wards = wards;
    this.bystanders = bystanders;
    this.names = names;
    this.you = you;
    this.plates.fill(null);
    this.signs.fill(null);
  }

  private plate(seat: number, withName: boolean): HTMLCanvasElement {
    const store = withName ? this.plates : this.signs;
    const old = store[seat];
    if (old) return old;
    const q = this.ratio;
    const name = withName ? (this.names[seat] ?? '') : '';
    const c = makeCanvas(1, 1);
    let g = context(c);
    const font = `600 11.5px ${FONT}`;
    g.font = font;
    const text = name.length > 14 ? `${name.slice(0, 13)}…` : name;
    // A team-mate's sign has two chevrons and a white rim: to be told from the others also without colour.
    const mate = this.mates[seat] === true, lead = mate ? 13 : 0;
    const w = Math.ceil(H + lead + (text ? g.measureText(text).width + 7 : 0));
    c.width = Math.ceil((w + 2) * q);
    c.height = Math.ceil((H + 8) * q);
    g = context(c);
    g.scale(q, q);
    g.translate(1, 1);
    const mine = seat === this.you;
    const color = SEAT_COLOR[seat]!;
    roundRect(g, 0, 0, w, H, 6);
    g.fillStyle = mine ? 'rgba(18,28,54,.94)' : 'rgba(7,11,26,.84)';
    g.fill();
    g.strokeStyle = mate ? '#eaf4f8' : mine ? TEAM_LINE[color]! : rgba(TEAM_LINE[color]!, 0.55);
    g.lineWidth = mine || mate ? 1.8 : 1.1;
    g.stroke();
    if (mate && this.wards[seat]) drawShield(g, 9, H / 2, 5.4); else if (mate) drawChevrons(g, 9, H / 2, 4);
    // The small tip points at the rig.
    g.fillStyle = TEAM_LINE[color]!;
    g.beginPath();
    g.moveTo(w / 2 - 4, H + 0.6);
    g.lineTo(w / 2 + 4, H + 0.6);
    g.lineTo(w / 2, H + 5.6);
    g.fill();
    drawEmblem(g, color, lead + H / 2 + 0.5, H / 2, 14);
    if (text) {
      g.font = font;
      g.textBaseline = 'middle';
      g.fillStyle = '#eaf4f8';
      g.fillText(text, lead + H + 1, H / 2 + 1);
    }
    store[seat] = c;
    return c;
  }

  // Signs already placed in this frame (x, y, w, h), and how far each one is pushed aside.
  private readonly placed = new Float32Array(32 * 4);
  private readonly shift = new Float32Array(32);

  /** `alpha`: strength; names are left out when `names` is false. `pad`: what panels cover at the edges, in CSS pixels. */
  draw(g: Ctx, w: World, rigs: Rigs, f: Frame, alpha: number, names: boolean, pad: { readonly padL: number; readonly padT: number; readonly padR: number; readonly padB: number }): void {
    const padTop = pad.padT;
    if (f.ratio !== this.ratio) {
      this.ratio = f.ratio;
      this.plates.fill(null);
      this.signs.fill(null);
    }
    const q = f.ratio;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const W = (f.right - f.left) * f.K;
    const Hh = (f.bottom - f.top) * f.K;
    let n = 0;
    for (let r = 0; r < w.nr; r++) {
      if (w.rigAlive[r] === 0 || rigs.shown[r]! < 0.05 || !(rigs.boxX1[r]! >= rigs.boxX0[r]!)) continue;
      const seat = w.rigSeat[r]! & 7;
      const x = ((rigs.boxX0[r]! + rigs.boxX1[r]!) / 2 - f.left) * f.K;
      const y = (rigs.boxY0[r]! - 12 - f.top) * f.K - 9 * q;
      const low = (rigs.boxY1[r]! - f.top) * f.K;
      const off = x < -20 * q || x > W + 20 * q || low < -10 * q || y > Hh + 10 * q;
      if (off && this.bystanders[seat]) continue;
      const c = this.plate(seat, names && !off);
      const px = Math.max((pad.padL + 4) * q, Math.min(W - c.width - (pad.padR + 4) * q, x - c.width / 2));
      const py = Math.max((padTop + 4) * q, Math.min(Hh - c.height - (pad.padB + 4) * q, y - c.height));
      // Signs that would cover each other are stacked: upward, or downward at the picture's upper edge.
      const h = c.height;
      const dir = py < (padTop + 4) * q + h ? 1 : -1;
      const to = clearOf(this.placed, n, px, py, c.width, h - 4 * q, dir) - py;
      const now = Math.abs(to - this.shift[r]!) < 0.5 ? to : this.shift[r]! + (to - this.shift[r]!) * 0.22;
      this.shift[r] = now;
      this.placed[n * 4] = px; this.placed[n * 4 + 1] = py + to; this.placed[n * 4 + 2] = c.width; this.placed[n * 4 + 3] = h - 4 * q;
      n++;
      g.globalAlpha = (off ? alpha * 0.8 : alpha) * rigs.shown[r]!;
      g.drawImage(c, Math.round(px), Math.round(py + now));
    }
    g.globalAlpha = 1;
  }
}

/** Height nearest to y, going up (dir -1) or down (1), where a sign of w x h covers none of the `n` in `placed`. */
export function clearOf(placed: ArrayLike<number>, n: number, x: number, y: number, w: number, h: number, dir: number): number {
  let at = y;
  for (let round = 0; round < n; round++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      const pw = placed[o + 2]!;
      const ph = placed[o + 3]!;
      const px = placed[o]!;
      const py = placed[o + 1]!;
      if (x >= px + pw || x + w <= px || at >= py + ph || at + h <= py) continue;
      at = dir < 0 ? py - h : py + ph;
      moved = true;
    }
    if (!moved) break;
  }
  return at;
}
