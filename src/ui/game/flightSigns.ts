// What a player who flies has to see without looking away from the rig: how much fuel is left, small and right beside
// it, and that it comes down too fast. And the two pictures that go with it.

import { FONT } from '../../render/palette';
import { GRAVITY } from '../../sim/index';
import type { Combat } from '../../sim/index';
import { solidAt, surfaceBelow } from '../../sim/terrain';

const SVG = {
  thrust: '<path d="M8 3h8l1.6 6H6.4z" fill="currentColor"/><path d="M7.6 11h8.8c.6 4-1.6 6.200-4.400 10.500C9.200 17.200 7 15 7.600 11z" fill="#ff9d47"/><path d="M10.300 11.500h3.400c.2 2-.6 3.200-1.700 5-1.100-1.800-1.900-3-1.700-5z" fill="#fff0c8"/>',
  fuel: '<path d="M6 6.500h9l3 3V20H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 3.700h5" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/><path d="M12 10.500c2.300 2.700 2.800 3.800 2.800 4.700a2.800 2.800 0 0 1-5.600 0c0-.9.5-2 2.800-4.700z" fill="currentColor"/>',
} as const;
export function flightArt(name: keyof typeof SVG): HTMLElement {
  const el = document.createElement('i');
  el.className = 'ic';
  el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${SVG[name]}</svg>`; // constant markup from this file
  return el;
}

/** Fuel is short: for fewer seconds in the air than this, or for a rig that only hops less than that share. Then it is very short. */
const LOW_S = 5, LOW = 0.3, DRY_S = 2.2, DRY = 0.12;
export type Short = 'no' | 'low' | 'dry';
export function shortOf(seconds: number | null, share: number): Short {
  const under = (s: number, part: number): boolean => (seconds === null ? share < part : seconds < s);
  return under(DRY_S, DRY) ? 'dry' : under(LOW_S, LOW) ? 'low' : 'no';
}

/** Coming down harder than this breaks things (units a second); and it is said this many seconds before. */
export const HARD = 400;
const SOON = 1.5;
/** Slower than this it does not fall, it sinks. */
const SINKS = 150;
/** With what speed something hits the ground `h` units below, if nothing is done, and after how many seconds. `g`: what pulls it (`World.gravity`). */
export function impact(h: number, vy: number, g = GRAVITY): { speed: number; after: number } {
  const speed = Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, h)));
  return { speed, after: (speed - vy) / g };
}
/** How fast a rig comes down, and how far it still is to the ground (infinite: there is none). Null: it does not come down. Only reads the battle. */
export function descent(c: Combat, seat: number): { h: number; vy: number } | null {
  const r = c.rigOf[seat] ?? -1, w = c.world, t = w.terrain;
  if (r < 0 || !t || w.rigAlive[r] === 0) return null;
  const j = w.rigCore[r]!, vy = w.bodyVy[w.jBody[j]!]!;
  if (vy <= 0) return null;
  const x = w.jx[j]!, low = w.rigY1[r]!, g = surfaceBelow(t, x, low);
  if (g < 0) return { h: Infinity, vy };
  // (Also where it will come down, which is not what lies right below it now.)
  const there = surfaceBelow(t, x + w.bodyVx[w.jBody[j]!]! * Math.min(1, impact(g - low, vy, w.gravity).after), low);
  return { h: (there < 0 ? g : Math.min(g, there)) - low, vy };
}
/** Whether a rig will hit the ground too hard in a moment. */
export function fallsHard(c: Combat, seat: number): boolean {
  const d = descent(c, seat);
  if (!d || d.vy < SINKS) return false;
  const hit = impact(d.h, d.vy, c.world.gravity);
  return d.h === Infinity || (hit.speed >= HARD && hit.after < SOON);
}

/**
 * Where a rig comes down if it is let fall now: the middle of the place, and how fast. Null: nowhere in the next seconds.
 * In a simple way, by a few points of its box. Only reads the battle.
 */
export function comesDown(c: Combat, seat: number): { x: number; y: number; speed: number } | null {
  const r = c.rigOf[seat] ?? -1, w = c.world, t = w.terrain;
  if (r < 0 || !t || w.rigAlive[r] === 0) return null;
  const j = w.rigCore[r]!, root = w.jBody[j]!, half = Math.max(12, (w.rigX1[r]! - w.rigX0[r]!) * 0.35), dt = 1 / 30;
  let x = (w.rigX0[r]! + w.rigX1[r]!) / 2, y = w.rigY1[r]!, vy = w.bodyVy[root]!;
  const vx = w.bodyVx[root]!;
  for (let i = 0; i < 150; i++) {
    vy += w.gravity * dt; x += vx * dt; y += vy * dt;
    if (vy > 0 && (solidAt(t, x, y) || solidAt(t, x - half, y) || solidAt(t, x + half, y))) return { x, y, speed: vy };
  }
  return null;
}
/** That place, flat on the ground and as wide as the rig: pale, or in the colour of a warning if it would hit too hard. */
export function drawLanding(g: CanvasRenderingContext2D, x: number, y: number, half: number, hard: boolean): void {
  const ink = hard ? '255,150,110' : '190,235,245', w = Math.max(16, half);
  g.save();
  g.lineCap = 'round';
  for (const [color, wide] of [['rgba(6,10,22,.6)', 5], [`rgba(${ink},.85)`, 2]] as const) {
    g.strokeStyle = color; g.lineWidth = wide;
    g.beginPath(); g.moveTo(x - w, y - 7); g.lineTo(x - w, y); g.lineTo(x + w, y); g.lineTo(x + w, y - 7);
    g.moveTo(x - 6, y - 14); g.lineTo(x, y - 7); g.lineTo(x + 6, y - 14); g.stroke();
  }
  g.restore();
}

export interface FlightSign { /** Middle, right and lower end of the rig on the screen. */ x: number; right: number; low: number; part: number; seconds: number; short: Short; /** Coming down too hard. */ hard: boolean; dry: boolean; small: boolean; now: number; W: number; /** Below this are the buttons. */ floor: number }

/** The fuel under the rig, or beside it where the buttons are in the way: quiet while there is enough of it, larger with the seconds once it is short. Above that, that it falls. */
export function drawFlight(g: CanvasRenderingContext2D, s: FlightSign): void {
  const beat = 0.5 + 0.5 * Math.sin(s.now / 90), warn = s.short !== 'no', w = warn ? 78 : 56, h = warn ? 8 : 5;
  const need = h + (warn ? 28 : 0) + (s.hard ? 52 : 0), below = s.low + 14 + need < s.floor;
  const x = Math.max(w / 2 + 6, Math.min(s.W - w / 2 - 6, below ? s.x : s.right + 12 + w / 2)), y = below ? s.low + 14 : Math.min(s.floor - need, s.low - 30);
  const ink = s.short === 'dry' ? '#ff6f54' : warn ? '#ffc35c' : '#8fdcea';
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = 'rgba(6,10,22,.8)';
  g.beginPath(); g.roundRect(x - w / 2 - 2, y - 2, w + 4, h + 4, 4); g.fill();
  g.globalAlpha = s.short === 'dry' ? 0.55 + 0.45 * beat : warn ? 1 : 0.85;
  g.fillStyle = ink;
  g.fillRect(x - w / 2, y, Math.max(s.part > 0 ? 2 : 0, w * Math.min(1, s.part)), h);
  g.globalAlpha = 1;
  let foot = y + h + 13;
  const plate = (text: string, size: number, color: string, edge: string, glow: number): void => {
    g.font = `800 ${size}px ${FONT}`;
    const tw = g.measureText(text).width + 14, cx = Math.max(tw / 2 + 4, Math.min(s.W - tw / 2 - 4, x));
    g.beginPath(); g.roundRect(cx - tw / 2, foot - size / 2 - 4, tw, size + 8, 5);
    g.fillStyle = 'rgba(9,8,16,.9)'; g.fill();
    g.strokeStyle = edge; g.lineWidth = 1 + glow * 1.5; g.stroke();
    g.fillStyle = color; g.fillText(text, cx, foot + 0.5);
    foot += size + 12;
  };
  const size = s.small ? 14 : 16;
  if (warn) plate(s.dry ? 'No fuel' : `Fuel ${s.seconds.toFixed(1)} s`, size, ink, ink, s.short === 'dry' ? beat : 0);
  if (s.hard) {
    plate('Falling!', size + 1, '#fff', '#ff6f54', beat);
    g.strokeStyle = '#ff6f54'; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const i of [0, 1]) { const q = foot - 13 + i * 8 + beat * 4; g.beginPath(); g.moveTo(x - 9, q); g.lineTo(x, q + 7); g.lineTo(x + 9, q); g.stroke(); }
  }
  g.restore();
}
