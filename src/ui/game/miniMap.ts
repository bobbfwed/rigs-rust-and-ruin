// The small overview: the outline of the ground, the player's rig, what is known of the others, crates, the
// safe area now and next, and the frame of the camera. A tap or a drag on it goes there.

import type { Camera } from '../../render/index';
import { drawChevrons, drawEmblem } from '../../render/index';
import type { Combat, Crate, Heard, Ruin } from '../../sim/index';
import { CELL, allied, seesNow } from '../../sim/index';
import type { World } from '../../sim/physics';
import { solidAt } from '../../sim/terrain';
import { h } from '../dom';
import type { Pointers } from './pointer';

export interface Spot { x: number; y: number; color: number; me: boolean; /** False: only a last known place. */ now: boolean; /** Of the own team. */ mate?: boolean }
/** Something of a mission: what is to be picked up, shot or avoided, and the flag. */
export interface Mark { kind: 'cog' | 'lamp' | 'cog2' | 'lamp2' | 'glass' | 'mine' | 'can' | 'goal'; x: number; y: number }
export interface MiniView { /** In a mission. */ marks?: readonly Mark[]; world: World; cam: Camera; ruin: Ruin; spots: readonly Spot[]; crates: readonly Crate[]; /** Nobody is known: the middle (here) is marked as the way to go. */ middle?: number | null; /** Noises from beyond sight, for marks at the sides. */ heard?: readonly Heard[]; pad: { l: number; t: number; r: number; b: number } }

/** The rigs on the overview during a battle: where they are if they can be seen, else where they were last seen. */
export function spotsOf(c: Combat, me: number, color: (seat: number) => number, mate = (seat: number): boolean => seat !== me && allied(c.before, me, seat)): Spot[] {
  const w = c.world, spots: Spot[] = [];
  for (let i = 0; i < w.nr; i++) {
    if (w.rigAlive[i] === 0) continue;
    const seat = w.rigSeat[i]!, core = w.rigCore[i]!;
    if (seesNow(c, me, seat)) { spots.push({ x: w.jx[core]!, y: w.jy[core]!, color: color(seat), me: seat === me, now: true, mate: mate(seat) }); continue; }
    const k = c.known[me]?.[seat];
    if (k) spots.push({ x: k.x, y: k.y, color: color(seat), me: false, now: false });
  }
  return spots;
}

/** Point of the map under a point of the strip, clamped to the map. */
export function toMap(px: number, py: number, w: number, hh: number, W: number, H: number): { x: number; y: number } {
  return { x: Math.max(0, Math.min(1, px / w)) * W, y: Math.max(0, Math.min(1, py / hh)) * H };
}

const MARK: Record<Mark['kind'], string> = { cog: '#ffcf63', lamp: '#ff9a52', cog2: '#ff8f63', lamp2: '#cfe8ff', glass: '#eaf7ff', mine: '#ff5f4c', can: '#58cbe0', goal: '#a6f0a8' };
function drawMark(g: CanvasRenderingContext2D, kind: Mark['kind'], x: number, y: number): void {
  g.fillStyle = MARK[kind];
  g.strokeStyle = 'rgba(6,9,20,.9)';
  g.lineWidth = 2;
  g.beginPath();
  if (kind === 'goal') {
    // A small flag, as in the world.
    g.moveTo(x - 1, y); g.lineTo(x - 1, y - 15); g.lineTo(x + 10, y - 11); g.lineTo(x + 1, y - 7); g.lineTo(x + 1, y); g.closePath();
  } else if (kind === 'mine') { g.moveTo(x, y - 4); g.lineTo(x + 4, y + 3); g.lineTo(x - 4, y + 3); g.closePath(); } else if (kind === 'can') g.rect(x - 2.5, y - 3.5, 5, 7);
  else if (kind === 'cog2' || kind === 'lamp2') g.rect(x - 3.6, y - 3.6, 7.2, 7.2);
  else g.arc(x, y, kind === 'cog' ? 4 : 3.4, 0, Math.PI * 2);
  g.stroke();
  g.fill();
  if (kind !== 'cog' && kind !== 'cog2') return;
  g.fillStyle = 'rgba(6,9,20,.9)';
  g.beginPath(); g.arc(x, y, 1.4, 0, Math.PI * 2); g.fill();
}

export class MiniMap {
  readonly el: HTMLElement;
  open: boolean;
  private readonly canvas = document.createElement('canvas');
  private readonly ground = document.createElement('canvas');
  private world: World | null = null;
  private groundAt = -1;
  private drawn = '';
  private W = 1;
  private H = 1;
  private w = 0;
  private hh = 0;

  constructor(ptr: Pointers, go: (x: number, y: number) => void, small: () => boolean) {
    let kept: string | null = null;
    try { kept = localStorage.getItem('rrr.map'); } catch { /* the default then */ }
    this.open = kept === null ? !small() : kept === '1';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Overview of the map. Tap to go there.');
    this.el = h('div', { class: 'mini panel', attrs: { 'data-panel': 'mini' }, hidden: true }, this.canvas);
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      e.preventDefault();
      const to = (x: number, y: number): void => { const r = this.canvas.getBoundingClientRect(); const p = toMap(x - r.left, y - r.top, r.width, r.height, this.W, this.H); go(p.x, p.y); };
      ptr.begin(e, () => { to(e.clientX, e.clientY); return { move: to, up: (): undefined => undefined, cancel: (): undefined => undefined }; });
    });
  }

  toggle(): void { this.open = !this.open; try { localStorage.setItem('rrr.map', this.open ? '1' : '0'); } catch { /* fine */ } }

  /** `wide`, `high`: the most it may take, in CSS pixels. */
  draw(v: MiniView, wide: number, high: number, tick: number): void {
    const t = v.world.terrain;
    if (!t || !this.open) return;
    const q = Math.min(2, window.devicePixelRatio || 1);
    this.W = t.w * CELL;
    this.H = t.h * CELL;
    const w = Math.round(Math.min(wide, (high * this.W) / this.H)), hh = Math.round((w * this.H) / this.W);
    if (w !== this.w || hh !== this.hh || v.world !== this.world) {
      this.w = w; this.hh = hh;
      this.canvas.width = w * q; this.canvas.height = hh * q;
      this.canvas.style.width = `${w}px`; this.canvas.style.height = `${hh}px`;
      this.groundAt = -1; this.drawn = '';
    }
    // The ground changes as holes are made: read it again twice a second at most.
    if (this.world !== v.world || this.groundAt < 0 || tick - this.groundAt >= 30) { this.world = v.world; this.groundAt = tick; this.readGround(v.world); this.drawn = ''; }
    const c = v.cam;
    const key = `${Math.round(c.x)},${Math.round(c.y)},${c.k.toFixed(3)},${Math.round(v.ruin.left)},${Math.round(v.ruin.floor)},${v.crates.length},${v.middle ?? ''},${(v.heard ?? []).map(k => `${k.dir}${k.up}${k.far}`).join('')},${(v.marks ?? []).map(m => `${m.kind}${Math.round(m.x / 20)}:${Math.round(m.y / 20)}`).join()},${v.spots.map(s => `${Math.round(s.x / 20)}:${Math.round(s.y / 20)}:${s.now ? 1 : 0}`).join()}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.canvas.getContext('2d')!;
    const s = w / this.W;
    g.setTransform(q, 0, 0, q, 0, 0);
    g.clearRect(0, 0, w, hh);
    g.drawImage(this.ground, 0, 0, w, hh);
    const n = v.ruin.next, r = v.ruin;
    g.fillStyle = 'rgba(190,70,40,.42)';
    if (r.left > 0) g.fillRect(0, 0, r.left * s, hh);
    if (r.right < this.W) g.fillRect(r.right * s, 0, w - r.right * s, hh);
    if (r.floor < this.H) { g.fillStyle = 'rgba(50,130,190,.5)'; g.fillRect(0, r.floor * s, w, hh - r.floor * s); }
    g.strokeStyle = 'rgba(255,170,110,.9)';
    g.lineWidth = 1;
    g.setLineDash([3, 3]);
    g.beginPath();
    if (n.left > r.left) { g.moveTo(n.left * s, 0); g.lineTo(n.left * s, hh); }
    if (n.right < r.right) { g.moveTo(n.right * s, 0); g.lineTo(n.right * s, hh); }
    if (n.floor < r.floor) { g.moveTo(0, n.floor * s); g.lineTo(w, n.floor * s); }
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#ffc98a';
    for (const k of v.crates) g.fillRect(k.x * s - 2, k.y * s - 2, 4, 4);
    for (const m of v.marks ?? []) drawMark(g, m.kind, m.x * s, m.y * s);
    for (const p of v.spots) {
      g.globalAlpha = p.now ? 1 : 0.5;
      if (p.me) { g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.beginPath(); g.arc(p.x * s, p.y * s, 7, 0, Math.PI * 2); g.stroke(); }
      drawEmblem(g, p.color, p.x * s, p.y * s, p.me ? 10 : 9);
      if (p.mate) drawChevrons(g, p.x * s, p.y * s - 8, 3.2);
    }
    g.globalAlpha = 1;
    if (v.middle != null) {
      const x = v.middle * s;
      g.strokeStyle = g.fillStyle = '#d6f2f4'; g.lineWidth = 1; g.setLineDash([2, 4]);
      g.beginPath(); g.moveTo(x, 16); g.lineTo(x, hh); g.stroke(); g.setLineDash([]);
      g.font = '600 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'top';
      g.fillText('middle', x, 2);
    }
    // Shots from beyond sight: arrow heads at that side, three for near, one for very far.
    const own = v.spots.find(p => p.me);
    for (const k of v.heard ?? []) {
      const side = k.dir > 0 ? w - 5 : 5;
      const y = Math.max(9, Math.min(hh - 9, (own ? own.y * s : hh / 2) - k.up * hh * 0.3));
      g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
      for (let i = 0; i < 4 - k.far; i++) {
        const x = side - k.dir * i * 5;
        g.beginPath(); g.moveTo(x - k.dir * 4, y - 6); g.lineTo(x, y); g.lineTo(x - k.dir * 4, y + 6); g.stroke();
      }
    }
    // Once on each side a word for them, on a dark edge: the ground is bright in places.
    g.font = '600 12px sans-serif'; g.textBaseline = 'middle';
    for (const dir of [-1, 1] as const) {
      const list = (v.heard ?? []).filter(k => k.dir === dir), k = list[0];
      if (!k) continue;
      const y = Math.max(9, Math.min(hh - 9, (own ? own.y * s : hh / 2) - k.up * hh * 0.3)), x = (dir > 0 ? w - 5 : 5) - dir * ((4 - Math.min(...list.map(q => q.far))) * 5 + 5);
      g.textAlign = dir > 0 ? 'right' : 'left';
      g.strokeStyle = 'rgba(9,12,26,.9)'; g.lineWidth = 3; g.strokeText('shots', x, y);
      g.fillStyle = '#ffd34d'; g.fillText('shots', x, y);
    }
    g.lineCap = 'butt'; g.lineJoin = 'miter';
    // What the camera shows between the panels.
    g.strokeStyle = 'rgba(220,240,250,.9)';
    g.lineWidth = 1.2;
    const x0 = Math.max(0.6, c.toWorldX(v.pad.l) * s), x1 = Math.min(w - 0.6, c.toWorldX(c.w - v.pad.r) * s), y0 = Math.max(0.6, c.toWorldY(v.pad.t) * s), y1 = Math.min(hh - 0.6, c.toWorldY(c.h - v.pad.b) * s);
    if (x1 > x0 && y1 > y0) g.strokeRect(x0, y0, x1 - x0, y1 - y0);
  }

  private readGround(world: World): void {
    const t = world.terrain!;
    const w = this.canvas.width, hh = this.canvas.height;
    this.ground.width = w; this.ground.height = hh;
    const g = this.ground.getContext('2d')!;
    const img = g.createImageData(w, hh);
    const kx = this.W / w, ky = this.H / hh;
    const above = new Uint8Array(w);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const solid = solidAt(t, (x + 0.5) * kx, (y + 0.5) * ky);
      const o = (y * w + x) * 4;
      if (solid) {
        // The lit upper edge of the ground, as in the big picture.
        const edge = above[x] === 0 && y > 0;
        img.data[o] = edge ? 150 : 62; img.data[o + 1] = edge ? 214 : 88; img.data[o + 2] = edge ? 208 : 128; img.data[o + 3] = 255;
      }
      above[x] = solid ? 1 : 0;
    }
    g.putImageData(img, 0, 0);
  }
}
