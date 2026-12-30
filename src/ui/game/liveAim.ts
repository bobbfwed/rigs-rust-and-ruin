// Aiming by hand in a live battle: a direction and a power, and nothing that says where the shell comes down.
// The arrow at the gun has the same size on the screen at every zoom; its casing keeps it readable over any ground.

import { FONT } from '../../render/palette';
import { TICK_RATE } from '../../sim/index';

/** So much of the flight is shown from the muzzle on, in seconds. It fades out: the rest is up to the player. */
export const AIM_SECONDS = 0.6;
/** Never further than this from the gun, in units: a railgun's would run off the picture. */
const AIM_FAR = 560;

export const LEAST_POWER = 10;
/** Full power is this far from the gun with the mouse, in CSS pixels, or nearer if the window ends before. */
const FULL = 340;
/** Up to here from the gun it is the least. */
const NEAR = 26;
/** With the mouse this close to the edge of the window it is always full. */
const EDGE = 12;

/** What the mouse says: the direction from the gun and, by its distance, the power. Null: it is right on the gun. */
export function mouseAim(gx: number, gy: number, mx: number, my: number, W: number, H: number): { angle: number; power: number } | null {
  const dx = mx - gx, dy = my - gy, d = Math.hypot(dx, dy);
  if (d < 8) return null;
  const angle = ((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360;
  if (mx <= EDGE || my <= EDGE || mx >= W - EDGE || my >= H - EDGE) return { angle, power: 100 };
  // How far it is to the edge of the window that way.
  const way = (at: number, u: number, end: number): number => (u > 1e-6 ? (end - EDGE - at) / u : u < -1e-6 ? (EDGE - at) / u : Infinity);
  const full = Math.max(24, Math.min(FULL, way(gx, dx / d, W), way(gy, dy / d, H))), near = Math.min(NEAR, full * 0.3);
  return { angle, power: Math.max(LEAST_POWER, Math.min(100, ((d - near) / (full - near)) * 100)) };
}

/** How strongly each point of a path (one per tick, x, y, x, y ...) is shown, from 1 at the muzzle down to 0; shorter than the path. */
export function firstStretch(path: readonly number[]): number[] {
  const out: number[] = [], last = AIM_SECONDS * TICK_RATE;
  for (let i = 0; i * 2 < path.length; i++) {
    const far = Math.hypot(path[i * 2]! - path[0]!, path[i * 2 + 1]! - path[1]!), show = 1 - Math.max(i / last, far / AIM_FAR);
    if (show <= 0) break;
    out.push(Math.sqrt(show)); // (clear for most of the way, then gone soon)
  }
  return out;
}

const TAU = Math.PI * 2;

/** The first stretch as dots about the same distance apart on the screen, with a dark rim. */
export function drawStretch(g: CanvasRenderingContext2D, path: readonly number[], sx: (x: number) => number, sy: (y: number) => number, first: boolean): void {
  const show = firstStretch(path), size = first ? 2.6 : 1.8, gap = first ? 13 : 16;
  let px = sx(path[0]!), py = sy(path[1]!), run = 0, next = gap;
  for (let i = 1; i < show.length; i++) {
    const x = sx(path[i * 2]!), y = sy(path[i * 2 + 1]!), l = Math.hypot(x - px, y - py);
    for (; l > 0 && run + l >= next; next += gap) {
      const u = (next - run) / l, a = show[i]! * (first ? 1 : 0.55), qx = px + (x - px) * u, qy = py + (y - py) * u;
      g.fillStyle = `rgba(6,10,22,${(a * 0.7).toFixed(2)})`;
      g.beginPath(); g.arc(qx, qy, size + 1.4, 0, TAU); g.fill();
      g.fillStyle = `rgba(255,232,196,${a.toFixed(2)})`;
      g.beginPath(); g.arc(qx, qy, size, 0, TAU); g.fill();
    }
    run += l; px = x; py = y;
  }
}

export interface LiveAim {
  /** The gun on the screen, and the way it really points. */
  x: number; y: number; angle: number;
  power: number;
  /** The way the player wants, and how far the gun turns: middle and half width, degrees. */
  wanted: number; mid: number; half: number;
  /** Loaded, 0 to 1. */
  ready: number;
  small: boolean;
  /** Say in words that the gun turns no further. */
  words: boolean;
  /** No gun but the Core's beam: it goes any way and always as hard, so this stands where else the power does. */
  beam?: string;
  W: number; H: number;
}

/** Aiming beyond the limit is said in words for this long; the arc says it for as long as it lasts. */
const SAY_MS = 2000;
/** And it is only said again after the aim has been free for this long: a rig that rocks would say it all the time. */
const FREE_MS = 1000;
export class LimitWord {
  private from = -1;
  private free = -1e9;
  /** Every frame: `beyond`, whether the player aims further than the gun turns. True while it is to be said. */
  say(now: number, beyond: boolean): boolean {
    if (!beyond) { if (this.free < 0) this.free = now; if (now - this.free >= FREE_MS) this.from = -1; return false; }
    this.free = -1;
    if (this.from < 0) this.from = now;
    return now - this.from < SAY_MS;
  }
}
/** Whether `wanted` lies beyond what the gun can do (`angle`): the same everywhere it is asked. */
export const beyond = (wanted: number, angle: number): boolean => Math.abs(turn(wanted, angle)) > 1.5;

const turn = (a: number, b: number): number => ((a - b + 540) % 360) - 180;

/** A gun that is loading: a ring around it that fills until it can fire again. The thumb covers the button, but not this. */
export function drawLoading(g: CanvasRenderingContext2D, x: number, y: number, ready: number, small: boolean): void {
  if (ready >= 1) return;
  const r = small ? 7 : 9;
  g.save();
  g.lineCap = 'butt';
  g.strokeStyle = 'rgba(6,10,22,.75)'; g.lineWidth = 4.5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
  g.strokeStyle = 'rgba(255,226,180,.3)'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
  if (ready > 0) { g.strokeStyle = '#ffb45e'; g.beginPath(); g.arc(x, y, r, -TAU / 4, -TAU / 4 + TAU * ready); g.stroke(); }
  g.restore();
}

/** Where the bar at the top ends on a phone, in pixels. */
const BAR = 50;

/** The arrow with its power scale and the number, and how far the gun turns when that is in the way. */
export function drawLiveAim(g: CanvasRenderingContext2D, a: LiveAim): void {
  const r = (-a.angle * Math.PI) / 180, from = a.small ? 20 : 26, long = a.small ? 78 : 118, w0 = a.small ? 3 : 3.5, w1 = a.small ? 7 : 9;
  const stuck = beyond(a.wanted, a.angle);
  g.save();
  g.translate(a.x, a.y);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const near = a.half - Math.abs(turn(a.angle, a.mid));
  if (a.half < 180 && near < 12) {
    // It turns no further than this: the arc it has, with a stop at its end.
    const m = (-a.mid * Math.PI) / 180, w = (a.half * Math.PI) / 180, q = from + long * 0.55;
    for (const [ink, wide] of [['rgba(6,10,22,.6)', 5], [stuck ? 'rgba(255,150,116,.95)' : 'rgba(255,214,160,.7)', 2]] as const) {
      g.strokeStyle = ink; g.lineWidth = wide;
      g.beginPath(); g.arc(0, 0, q, m - w, m + w);
      for (const e of [m - w, m + w]) { g.moveTo(Math.cos(e) * (q - 9), Math.sin(e) * (q - 9)); g.lineTo(Math.cos(e) * (q + 9), Math.sin(e) * (q + 9)); }
      g.stroke();
    }
    if (stuck) {
      const t = (-a.wanted * Math.PI) / 180;
      g.setLineDash([3, 7]); g.strokeStyle = 'rgba(255,150,116,.85)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(Math.cos(t) * from, Math.sin(t) * from); g.lineTo(Math.cos(t) * (from + long), Math.sin(t) * (from + long)); g.stroke();
      g.setLineDash([]);
    }
  }
  g.rotate(r);
  const end = from + long, tip = end + (a.small ? 13 : 16), part = Math.max(0, Math.min(1, a.power / 100)), at = from + long * part, wide = (x: number): number => w0 + ((w1 - w0) * (x - from)) / long;
  const body = (x: number): void => { g.beginPath(); g.moveTo(from, -w0); g.lineTo(x, -wide(x)); g.lineTo(x, wide(x)); g.lineTo(from, w0); g.closePath(); };
  const head = (): void => { g.beginPath(); g.moveTo(end + 2, -w1 - 5); g.lineTo(tip, 0); g.lineTo(end + 2, w1 + 5); g.closePath(); };
  g.strokeStyle = 'rgba(5,8,18,.85)'; g.lineWidth = 6;
  body(end); g.stroke(); head(); g.stroke();
  g.fillStyle = 'rgba(16,26,50,.82)'; body(end); g.fill();
  const heat = g.createLinearGradient(from, 0, end, 0);
  heat.addColorStop(0, '#ffe9c6'); heat.addColorStop(0.55, '#ffb45e'); heat.addColorStop(1, '#ff5f35');
  // (A gun that is still loading: the scale is there, but pale.)
  g.globalAlpha = a.ready >= 1 ? 1 : 0.55;
  g.fillStyle = heat; body(at); g.fill();
  g.globalAlpha = 1;
  g.strokeStyle = '#fff0d6'; g.lineWidth = 1.4; body(end); g.stroke();
  g.strokeStyle = 'rgba(5,8,18,.75)'; g.lineWidth = 1.4;
  g.beginPath(); if (a.beam === undefined) for (const q of [0.25, 0.5, 0.75]) { const x = from + long * q; g.moveTo(x, -wide(x)); g.lineTo(x, wide(x)); } g.stroke();
  g.fillStyle = part >= 0.995 ? '#ff5f35' : '#fff0d6'; head(); g.fill();
  g.restore();

  const size = a.small ? 15 : 17, words = a.beam ?? `${Math.round(a.power)}%`, more = a.words ? 'turns no further' : '';
  g.font = `700 ${size}px ${FONT}`;
  const w = g.measureText(words).width + 12;
  const plate = (cx: number, cy: number, pw: number, ph: number, text: string, ink: string): void => {
    g.beginPath(); g.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, 5); g.fillStyle = 'rgba(7,11,24,.86)'; g.fill();
    g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cx, cy + 0.5);
  };
  const q = tip + 7 + Math.abs(Math.cos(r)) * (w / 2) + Math.abs(Math.sin(r)) * 12;
  // (On a phone the bar at the top would cover the number: then it stands below the bar, beside the tip instead of beyond it.)
  const top = a.small ? BAR + (size + 7) / 2 + 4 : size, high = a.small && a.y + Math.sin(r) * q < top;
  const px = high ? a.x + Math.cos(r) * tip + (Math.cos(r) < 0 ? -1 : 1) * (w / 2 + 16) : a.x + Math.cos(r) * q;
  const cx = Math.max(w / 2 + 4, Math.min(a.W - w / 2 - 4, px)), cy = Math.max(top, Math.min(a.H - size, a.y + Math.sin(r) * q));
  plate(cx, cy, w, size + 7, words, '#fff0d6');
  if (more) {
    g.font = `600 13px ${FONT}`;
    const mw = g.measureText(more).width + 12;
    plate(Math.max(mw / 2 + 4, Math.min(a.W - mw / 2 - 4, cx)), cy + (high || cy > a.y ? 1 : -1) * (size + 9), mw, 20, more, '#ffcdb4');
  }
}
