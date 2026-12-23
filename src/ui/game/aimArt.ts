// The aim: handle, path and readout, drawn over the picture in CSS pixels. The handle keeps its distance
// on the SCREEN however far out the camera is, so a shot across the whole map can still be aimed finely.

import { clamp } from '../../render/util';
import type { Labels } from './labels';

export interface AimShape {
  /** The gun on the rig as it stands now, CSS pixels. */
  x: number; y: number;
  angle: number; power: number;
  /** Without power (a beam from the Core, an ejection): the handle only turns. */
  fixed: boolean;
}

export interface AimSizes { near: number; far: number; grip: number }
export const SIZES = { mouse: { near: 58, far: 158, grip: 13 }, touch: { near: 58, far: 128, grip: 22 }, phone: { near: 48, far: 98, grip: 22 } } as const;

export function handleOf(a: AimShape, s: AimSizes): { x: number; y: number } {
  const d = a.fixed ? s.far * 0.8 : s.near + ((s.far - s.near) * a.power) / 100;
  const r = (-a.angle * Math.PI) / 180;
  return { x: a.x + Math.cos(r) * d, y: a.y + Math.sin(r) * d };
}

/** Angle (whole degrees, 0 to 359, 0 right, 90 up) and power for a handle at this offset from the gun. */
export function aimOf(dx: number, dy: number, s: AimSizes): { angle: number; power: number } {
  const angle = (Math.round((Math.atan2(-dy, dx) * 180) / Math.PI) + 360) % 360;
  return { angle, power: Math.round(clamp(((Math.hypot(dx, dy) - s.near) / (s.far - s.near)) * 100, 1, 100)) };
}

const TAU = Math.PI * 2;

export interface AimDraw extends AimShape {
  sizes: AimSizes;
  /** How far the gun turns: middle and half width in degrees. */
  arc: { mid: number; half: number } | null;
  /** The direction the angle is counted from; without it, the horizontal. */
  zero?: number;
  /** Path in world units, and how to bring it on the screen. */
  path: readonly number[] | null;
  sx(x: number): number; sy(y: number): number;
  /** Where the gun will be when it fires, if that is somewhere else. */
  from: { x: number; y: number; text: string } | null;
  /** 1: as good as certain; towards 0 the path fades. */
  sure?: number;
  label: string;
  /** While the finger holds the handle, the label keeps clear of the hand. */
  held: boolean;
  labels: Labels;
}

export function drawAim(g: CanvasRenderingContext2D, a: AimDraw): void {
  const h = handleOf(a, a.sizes);
  const r = (-a.angle * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  g.lineCap = 'round';
  // How far the gun can turn.
  if (a.arc && a.arc.half < 180) {
    const m = (-a.arc.mid * Math.PI) / 180, w = (a.arc.half * Math.PI) / 180;
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.arc(a.x, a.y, a.sizes.near - 8, m - w, m + w);
    g.closePath();
    g.fillStyle = 'rgba(255,200,130,.07)';
    g.fill();
    g.strokeStyle = 'rgba(255,200,130,.38)';
    g.lineWidth = 1;
    g.stroke();
  }
  const flat = a.zero !== undefined ? (-a.zero * Math.PI) / 180 : c >= 0 ? 0 : Math.PI;
  g.strokeStyle = 'rgba(255,200,130,.75)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(a.x, a.y, a.sizes.near - 16, Math.min(flat, r), Math.max(flat, r), Math.abs(r - flat) > Math.PI);
  g.stroke();

  if (a.from) {
    // From the gun now to where it will stand when it fires.
    const fx = a.from.x, fy = a.from.y;
    g.setLineDash([4, 5]);
    g.strokeStyle = 'rgba(160,228,232,.7)';
    g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(fx, fy); g.stroke();
    g.setLineDash([]);
    g.strokeStyle = 'rgba(200,240,244,.95)';
    g.beginPath(); g.arc(fx, fy, 9, 0, TAU); g.moveTo(fx - 13, fy); g.lineTo(fx - 5, fy); g.moveTo(fx + 5, fy); g.lineTo(fx + 13, fy); g.stroke();
    a.labels.put({ x: fx, y: fy, gap: 12, side: 'below', text: a.from.text });
  }

  const p = a.path;
  if (p && p.length > 3) {
    let run = 0, next = 5, dot = 0;
    let px = a.sx(p[0]!), py = a.sy(p[1]!);
    g.fillStyle = `rgba(255,226,180,${(0.4 + 0.55 * (a.sure ?? 1)).toFixed(2)})`;
    g.beginPath();
    for (let i = 1; i < p.length >> 1; i++) {
      const qx = a.sx(p[i * 2]!), qy = a.sy(p[i * 2 + 1]!);
      const l = Math.hypot(qx - px, qy - py);
      while (l > 0 && run + l >= next) {
        const u = (next - run) / l, x = px + (qx - px) * u, y = py + (qy - py) * u;
        next += 9; dot++;
        if (Math.hypot(x - h.x, y - h.y) < a.sizes.grip + 3) continue;
        const d = Math.max(1.25, 1.9 - dot * 0.006);
        g.moveTo(x + d, y); g.arc(x, y, d, 0, TAU);
      }
      run += l; px = qx; py = qy;
    }
    g.fill();
    const q = 8;
    g.strokeStyle = '#ffd9a0';
    g.lineWidth = 1.8;
    g.beginPath();
    g.arc(px, py, q, 0, TAU);
    for (let i = 0; i < 4; i++) {
      const e = i * (Math.PI / 2) + Math.PI / 4;
      g.moveTo(px + Math.cos(e) * q * 0.6, py + Math.sin(e) * q * 0.6);
      g.lineTo(px + Math.cos(e) * q * 1.6, py + Math.sin(e) * q * 1.6);
    }
    g.stroke();
  }

  g.strokeStyle = 'rgba(255,214,160,.75)';
  g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(a.x + c * 26, a.y + s * 26); g.lineTo(h.x - c * a.sizes.grip, h.y - s * a.sizes.grip); g.stroke();
  const glow = g.createRadialGradient(h.x, h.y, 0, h.x, h.y, a.sizes.grip * 1.8);
  glow.addColorStop(0, 'rgba(255,190,110,.5)');
  glow.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = glow;
  g.beginPath(); g.arc(h.x, h.y, a.sizes.grip * 1.8, 0, TAU); g.fill();
  g.strokeStyle = '#ffd9a0';
  g.lineWidth = 2;
  g.beginPath(); g.arc(h.x, h.y, a.sizes.grip, 0, TAU); g.stroke();
  g.fillStyle = '#fff3dc';
  g.beginPath(); g.arc(h.x, h.y, 3.6, 0, TAU); g.fill();

  a.labels.round(h.x, h.y, a.sizes.grip);
  a.labels.put({ x: h.x, y: h.y, gap: a.sizes.grip + (a.held ? 28 : 6), side: 'above', text: a.label, tone: 'aim', rank: 9 });
}
