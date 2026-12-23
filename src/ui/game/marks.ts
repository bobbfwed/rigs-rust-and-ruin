// Marks drawn over the picture in CSS pixels: crates of salvage, and places where a rig was last seen.

import type { Camera } from '../../render/index';
import { drawEmblem } from '../../render/index';
import type { Crate, Whereabouts } from '../../sim/index';

const TAU = Math.PI * 2;
type Cam = Pick<Camera, 'toScreenX' | 'toScreenY' | 'k' | 'w' | 'h'>;

export function drawCrates(g: CanvasRenderingContext2D, cam: Cam, crates: readonly Crate[], clock: number): void {
  for (const c of crates) {
    const x = cam.toScreenX(c.x), y = cam.toScreenY(c.y);
    if (x < -40 || x > cam.w + 40 || y < -40 || y > cam.h + 40) continue;
    // (Its height above the ground is that of a Core's cradle, so the box is drawn as large as one.)
    const s = Math.max(7, 11 * cam.k);
    // A pale beam above it, so that it is noticed from afar.
    const high = Math.max(46, 95 * cam.k), sway = 0.75 + 0.25 * Math.sin(clock * 1.3 + c.x);
    const beam = g.createLinearGradient(0, y - high, 0, y);
    beam.addColorStop(0, 'rgba(255,200,130,0)');
    beam.addColorStop(1, `rgba(255,200,130,${0.34 * sway})`);
    g.fillStyle = beam;
    g.beginPath(); g.moveTo(x - s * 1.5, y - high); g.lineTo(x + s * 1.5, y - high); g.lineTo(x + s * 0.55, y - s * 0.7); g.lineTo(x - s * 0.55, y - s * 0.7); g.fill();
    const glow = g.createRadialGradient(x, y, 0, x, y, s * 3.4);
    const a = 0.3 + 0.1 * Math.sin(clock * 2 + c.x);
    glow.addColorStop(0, `rgba(255,190,110,${a})`);
    glow.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(x, y, s * 3.4, 0, TAU); g.fill();
    g.fillStyle = '#4b3524';
    g.strokeStyle = '#0a0b14';
    g.lineWidth = Math.max(1, s * 0.14);
    g.beginPath(); g.rect(x - s, y - s * 0.8, s * 2, s * 1.7); g.fill(); g.stroke();
    g.strokeStyle = '#a9774a';
    g.beginPath();
    g.moveTo(x - s * 0.8, y - s * 0.55); g.lineTo(x + s * 0.8, y + s * 0.65); g.moveTo(x + s * 0.8, y - s * 0.55); g.lineTo(x - s * 0.8, y + s * 0.65);
    g.stroke();
    g.strokeStyle = '#ffc98a';
    g.beginPath(); g.moveTo(x - s, y - s * 0.8); g.lineTo(x + s, y - s * 0.8); g.stroke();
  }
}

/** Where rigs were last seen: an emblem in a broken ring. (Its words come with the other labels, see editor.ts.) `color[seat]`: index of its colour. */
export function drawLastSeen(g: CanvasRenderingContext2D, cam: Cam, list: readonly Whereabouts[], color: (seat: number) => number): void {
  for (const k of list) {
    if (k.now) continue;
    const x = cam.toScreenX(k.x), y = cam.toScreenY(k.y);
    if (x < -30 || x > cam.w + 30 || y < -30 || y > cam.h + 60) continue;
    const r = Math.max(15, Math.min(34, 34 * cam.k));
    g.globalAlpha = 0.75;
    g.fillStyle = 'rgba(5,9,24,.55)';
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.setLineDash([5, 6]);
    g.strokeStyle = 'rgba(180,220,235,.8)';
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke();
    g.setLineDash([]);
    drawEmblem(g, color(k.seat), x, y, r * 1.05);
    g.globalAlpha = 1;
  }
}

