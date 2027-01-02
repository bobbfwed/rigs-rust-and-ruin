// What lies about in a mission of the campaign: cogs, lamps, mines, fuel cans, and the place the Core has to get to.
// Drawn from the running battle, or while building from the mission as it will begin. Reads only. The solid pictures are
// made once, in a size that stays sharp; nothing is created per frame.

import { CAN_R, COG_R, LAMP_R, MINE_R, ZONE_TICKS, lampX, lampY } from '../sim/mission';
import type { MissionRun } from '../sim/mission';
import type { MissionDef, ThingDef, Zone } from '../sim/missions/types';
import type { Ground } from './ground';
import type { Lights } from './lights';
import { metalsOf } from './metals';
import { OUTLINE } from './palette';
import type { Frame } from './rigs';
import { G_COOL, G_EMBER, G_FIRE, G_HOT, G_SEAT, G_WHITE } from './sprites';
import type { Sprites } from './sprites';
import { TAU, clamp, context, makeCanvas, roundRect } from './util';
import type { Ctx } from './util';

/** The green of the player colours: nothing else that shines in the night is green. */
export const G_GOAL = G_SEAT + 3;
const GOAL = '#a6f0a8', GOAL_DIM = '#8b98a8';

/** Pictures of the cog between one tooth and the next, side by side. */
const TURNS = 24, TEETH = 8, CELL = 128, COLS = 8;
/** The middle of a cell to the tips of the teeth, in pixels, and that in units of the world. */
const TIP = 58, COG_SIZE = 17;
/** One turn in so many seconds. */
const TURN_SECS = 9;
/** Ticks that a lamp needs to go dark. */
const FADES = 26;

/** The outline of a gear around the middle: for the picture here and, as text, for the signs of the interface. */
export function gearPoints(teeth: number, tip: number, root: number, turn = 0): number[] {
  const out: number[] = [];
  const step = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * step + turn;
    for (const [at, r] of [[-0.32, root], [-0.2, tip], [0.2, tip], [0.32, root]] as const) out.push(Math.cos(a + at * step) * r, Math.sin(a + at * step) * r);
  }
  return out;
}

function trace(g: Ctx, p: readonly number[]): void {
  g.beginPath();
  for (let i = 0; i < p.length; i += 2) if (i === 0) g.moveTo(p[0]!, p[1]!); else g.lineTo(p[i]!, p[i + 1]!);
  g.closePath();
}

/** What the two sorts of cogs are made of: the face from the lit side to the dark one, its rim, the lit edge of the hole, teeth, and how deep they are cut. */
const METALS = [
  { face: ['#fff3c8', '#ffcf63', '#d98a2b', '#7c3f16'], rim: 'rgba(255,244,206,.75)', hole: '#f7c86a', teeth: TEETH, root: 43 },
  { face: ['#ffd9c4', '#f0835a', '#a8432a', '#571a18'], rim: 'rgba(255,214,190,.8)', hole: '#f39a74', teeth: 6, root: 41 },
] as const;
const cogs: (HTMLCanvasElement | null)[] = [null, null];
/** Brass, lit by the moon from the upper right: the teeth catch the light as they come round. The second sort is copper, with six broad teeth and a square hole. */
function cogSheet(sort: 0 | 1): HTMLCanvasElement {
  const old = cogs[sort], m = METALS[sort];
  if (old) return old;
  const c = makeCanvas(COLS * CELL, Math.ceil(TURNS / COLS) * CELL), g = context(c);
  const face = g.createLinearGradient(30, -52, -34, 50);
  [0, 0.28, 0.62, 1].forEach((at, i) => face.addColorStop(at, m.face[i]!));
  const back = g.createLinearGradient(30, -50, -30, 50);
  back.addColorStop(0, '#8a5520'); back.addColorStop(1, m.hole);
  for (let i = 0; i < TURNS; i++) {
    g.save();
    g.translate((i % COLS) * CELL + CELL / 2, Math.floor(i / COLS) * CELL + CELL / 2);
    const p = gearPoints(m.teeth, TIP, m.root, (i / TURNS) * (TAU / m.teeth));
    g.lineJoin = 'round';
    trace(g, p);
    g.lineWidth = 9; g.strokeStyle = OUTLINE; g.stroke();
    g.fillStyle = face; g.fill();
    g.lineWidth = 2.4; g.strokeStyle = m.rim; g.stroke();
    // A groove, and the hole for the axle with its lit lower edge.
    g.beginPath(); g.arc(0, 0, 31, 0, TAU); g.lineWidth = 4; g.strokeStyle = 'rgba(92,46,14,.55)'; g.stroke();
    const hole = (r: number): void => { g.beginPath(); if (sort === 0) g.arc(0, 0, r, 0, TAU); else { g.save(); g.rotate((i / TURNS) * (TAU / m.teeth)); g.rect(-r, -r, 2 * r, 2 * r); g.restore(); } };
    hole(17); g.fillStyle = OUTLINE; g.fill();
    g.lineWidth = 4; g.strokeStyle = back; g.stroke();
    g.globalCompositeOperation = 'destination-out';
    hole(14.5); g.fill();
    g.restore();
  }
  cogs[sort] = c;
  return c;
}

/** How far the cloth of the flag swings at `u` of its length: at the mast not at all. `hang`: 1 in the wind, less when it hangs. */
const wave = (u: number, t: number, s: number, hang: number): number => Math.sin(t - u * 4.2) * 5.5 * s * u + (1 - hang) * u * u * 30 * s;

/** The place where somebody has to arrive: the player, or whom they look after. */
const zoneOf = (def: MissionDef | null): Zone | null => (def?.goal.t === 'reach' || def?.goal.t === 'escort' ? def.goal.zone : null);

/** Where the ground is under the zone, read once: x, y, x, y ... from its left edge to its right one. */
function groundUnder(z: Zone, ground: Ground | null): Float32Array {
  const n = 25, out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = z.x + (z.w * i) / (n - 1);
    let y = z.y;
    // (The zone may begin inside a roof: first out of that.)
    while (ground && y < z.y + z.h && ground.solid(x, y)) y += 4;
    const end = z.y + z.h + 260;
    while (ground && y < end && !ground.solid(x, y)) y += 4;
    while (ground?.solid(x, y - 1)) y -= 1;
    out[i * 2] = x;
    out[i * 2 + 1] = !ground || y >= end ? z.y + z.h : y;
  }
  return out;
}

export class Things {
  private def: MissionDef | null = null;
  private run: MissionRun | null = null;
  private floor: Float32Array = new Float32Array(0);
  private shine: CanvasGradient | null = null;
  private clock = 0;
  /** By thing: 1 for those of a second challenge of the same kind (metals.ts). */
  private metal: Uint8Array = new Uint8Array(0);
  /** The Core is out of its cradle where it has to be in it: the flag cannot be won any more. */
  dim = false;

  constructor(private readonly sprites: Sprites) {}

  /** `run`: null while building. */
  load(def: MissionDef | null, run: MissionRun | null, ground: Ground | null): void {
    this.def = def;
    this.run = run;
    this.metal = def ? metalsOf(def) : new Uint8Array(0);
    this.dim = false;
    this.shine = null;
    this.floor = zoneOf(def) ? groundUnder(zoneOf(def)!, ground) : new Float32Array(0);
  }

  get any(): boolean { return this.def !== null; }
  advance(dt: number): void { this.clock += dt; }

  /** The place of a thing between two ticks. While building everything is as at the start, but what moves shows how. */
  private x(i: number, d: ThingDef, alpha: number): number { const t = this.run?.things[i]; return t ? t.px + (t.x - t.px) * alpha : lampX(d, this.clock * 60); }
  private y(i: number, d: ThingDef, alpha: number): number { const t = this.run?.things[i]; return t ? t.py + (t.y - t.py) * alpha : lampY(d, this.clock * 60); }
  /** 1 as long as it is there; what went goes at once, a lamp fades. */
  private left(i: number, tick: number): number {
    const at = this.run?.things[i]?.goneAt ?? -1;
    return at < 0 ? 1 : this.def!.things[i]!.t === 'lamp' ? clamp(1 - (tick - at) / FADES, 0, 1) : 0;
  }

  addLights(lights: Lights, tick: number, alpha: number): void {
    const { def } = this;
    if (!def) return;
    for (let i = 0; i < def.things.length; i++) {
      const d = def.things[i]!, on = this.left(i, tick);
      if (on <= 0) continue;
      const x = this.x(i, d, alpha), y = this.y(i, d, alpha);
      if (d.t === 'cog') lights.add(x, y, 105, 0.55, G_HOT);
      else if (d.t === 'lamp') lights.add(x, y, 170, 0.9 * on, G_FIRE);
      else if (d.t === 'can') lights.add(x, y, 80, 0.45, G_COOL);
      else if (this.blink(i)) lights.add(x, y, 60, 0.7, G_EMBER);
    }
    if (zoneOf(def) && !this.dim) lights.add(this.poleX, this.poleY - 60, 220, 0.75, G_GOAL);
  }

  private blink(i: number): boolean { return (this.clock * 0.9 + i * 0.37) % 1 < 0.22; }
  private get poleX(): number { const z = zoneOf(this.def)!; return z.x + z.w / 2; }
  private get poleY(): number { return this.floor[(this.floor.length / 2 - 1) | 1] ?? 0; }

  /** Behind the rigs: the flag with its light, how wide the place is, and the rails of lamps that move. */
  drawBehind(g: Ctx, f: Frame, w: { readonly tick: number }): void {
    const { def, run, sprites } = this;
    if (!def) return;
    const k = f.K / f.ratio;
    g.setTransform(f.K, 0, 0, f.K, -f.left * f.K, -f.top * f.K);
    g.lineCap = 'round';
    for (let i = 0; i < def.things.length; i++) {
      const d = def.things[i]!;
      if (d.t !== 'lamp' || !d.path || this.left(i, w.tick) < 0.5) continue;
      g.strokeStyle = 'rgba(255,190,130,.3)'; g.lineWidth = Math.max(1.2, 1 / k); g.setLineDash(RAIL);
      g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(d.path.x, d.path.y); g.stroke(); g.setLineDash(NONE);
      g.fillStyle = 'rgba(255,190,130,.5)';
      g.beginPath(); g.arc(d.x, d.y, Math.max(2.4, 2 / k), 0, TAU); g.arc(d.path.x, d.path.y, Math.max(2.4, 2 / k), 0, TAU); g.fill();
    }
    const zone = zoneOf(def), { floor } = this, n = floor.length;
    if (!zone) return;
    if (zone.x > f.right + 200 || zone.x + zone.w < f.left - 200) return;
    const near = run && !this.dim ? Math.min(1, run.inZone / ZONE_TICKS) : 0, won = run?.won === true;
    const beat = 0.5 + 0.5 * Math.sin(this.clock * 2.2), lit = this.dim ? 0.25 : won ? 1.6 : 0.8 + 0.25 * beat + 0.6 * near;
    const colour = this.dim ? GOAL_DIM : GOAL, x0 = zone.x, x1 = zone.x + zone.w, px = this.poleX, py = this.poleY;
    // The place itself: a curtain of light that stands on the ground, between two posts.
    if (!this.shine) {
      let low = -Infinity;
      for (let i = 1; i < n; i += 2) low = Math.max(low, floor[i]!);
      this.shine = g.createLinearGradient(0, zone.y, 0, low);
      this.shine.addColorStop(0, 'rgba(150,240,160,0)'); this.shine.addColorStop(1, 'rgba(150,240,160,.36)');
    }
    g.globalAlpha = Math.min(1, 0.7 * lit);
    g.fillStyle = this.dim ? 'rgba(140,152,170,.1)' : this.shine;
    g.beginPath(); g.moveTo(x0, zone.y);
    for (let i = 0; i < n; i += 2) g.lineTo(floor[i]!, floor[i + 1]!);
    g.lineTo(x1, zone.y); g.closePath(); g.fill();
    g.strokeStyle = colour; g.lineWidth = Math.max(2.6, 2 / k); g.lineJoin = 'round';
    g.globalAlpha = Math.min(1, 0.85 * lit);
    g.beginPath();
    for (let i = 0; i < n; i += 2) if (i === 0) g.moveTo(floor[0]!, floor[1]! - 1); else g.lineTo(floor[i]!, floor[i + 1]! - 1);
    g.stroke();
    g.globalAlpha = Math.min(0.8, 0.5 * lit);
    g.lineWidth = Math.max(1.6, 1.3 / k); g.setLineDash(POST);
    g.beginPath(); g.moveTo(x0, floor[1]!); g.lineTo(x0, zone.y); g.moveTo(x1, floor[n - 1]!); g.lineTo(x1, zone.y); g.stroke();
    g.setLineDash(NONE);
    // A light that can be seen from the other end of the map.
    if (!this.dim) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.3 * lit;
      sprites.draw(g, G_GOAL, px, py - 260, Math.max(34, 16 / k), 560);
      g.globalAlpha = 0.5 * lit;
      sprites.draw(g, G_GOAL, px, py - 4, zone.w * 0.7, 46);
      g.globalCompositeOperation = 'source-over';
    }
    g.globalAlpha = 1;
    this.flag(g, px, py, k, colour, near);
  }

  /** On its mast; from far away it grows, so that it never gets lost. */
  private flag(g: Ctx, x: number, y: number, k: number, colour: string, near: number): void {
    const s = Math.max(1, 0.62 / k), high = 118 * s, wide = 54 * s, deep = 34 * s, t = this.clock * (this.dim ? 1.4 : 3.6), hang = this.dim ? 0.55 : 1;
    g.lineCap = 'round';
    g.strokeStyle = OUTLINE; g.lineWidth = 7 * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - high); g.stroke();
    g.strokeStyle = '#c9d6e4'; g.lineWidth = 3 * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - high); g.stroke();
    const top = y - high + 3 * s;
    g.beginPath();
    for (let i = 0; i <= 8; i++) { const u = i / 8; g.lineTo(x + u * wide * hang, top + wave(u, t, s, hang)); }
    for (let i = 8; i >= 0; i--) { const u = i / 8; g.lineTo(x + u * wide * hang, top + deep + wave(u, t, s, hang) - (i === 8 ? 5 * s : 0)); }
    g.closePath();
    g.lineJoin = 'round'; g.lineWidth = 3 * s; g.strokeStyle = OUTLINE; g.stroke();
    g.fillStyle = colour; g.fill();
    // The cog of the winner on it.
    const u = 0.46;
    g.fillStyle = 'rgba(10,30,24,.72)';
    g.save(); g.translate(x + u * wide * hang, top + deep / 2 + wave(u, t, s, hang)); g.scale(s, s); trace(g, FLAG_COG); g.fill(); g.fillStyle = colour; g.beginPath(); g.arc(0, 0, 3.2, 0, TAU); g.fill(); g.restore();
    g.beginPath(); g.arc(x, y - high, 4.4 * s, 0, TAU); g.fillStyle = '#eaf6ff'; g.fill();
    // The Core stands in it: a ring closes until it counts.
    if (near > 0 && near < 1) { g.strokeStyle = '#eafff0'; g.lineWidth = 4 * s; g.beginPath(); g.arc(x, y - high - 18 * s, 10 * s, -TAU / 4, -TAU / 4 + TAU * near); g.stroke(); }
  }

  /** In front of the rigs: what can be picked up, shot or run into. */
  draw(g: Ctx, f: Frame, w: { readonly tick: number }, alpha: number): void {
    const { def, run } = this;
    if (!def) return;
    const k = f.K / f.ratio;
    g.setTransform(f.K, 0, 0, f.K, -f.left * f.K, -f.top * f.K);
    for (let i = 0; i < def.things.length; i++) {
      const d = def.things[i]!, on = this.left(i, w.tick);
      if (on <= 0 && d.t !== 'lamp') continue;
      const x = this.x(i, d, alpha), y = this.y(i, d, alpha);
      if (x < f.left - 90 || x > f.right + 90 || y < f.top - 90 || y > f.bottom + 90) continue;
      if (d.t === 'cog') {
        const s = Math.max(1, 0.55 / k) * ((d.r ?? COG_R) / COG_R), bob = Math.sin(this.clock * 1.7 + i * 2.1) * 3, r = COG_SIZE * s;
        const sort = this.metal[i] === 1 ? 1 : 0, { teeth } = METALS[sort], sheet = cogSheet(sort);
        this.glow(g, sort === 1 ? G_FIRE : G_HOT, x, y + bob, r * 2.9, 0.5 + 0.14 * Math.sin(this.clock * 2.6 + i));
        const turn = (this.clock / TURN_SECS) * teeth + i * 0.4, n = Math.floor((turn - Math.floor(turn)) * TURNS), half = (r * CELL) / 2 / TIP;
        g.drawImage(sheet, (n % COLS) * CELL, Math.floor(n / COLS) * CELL, CELL, CELL, x - half, y + bob - half, half * 2, half * 2);
        // A glint that runs over it now and then.
        const u = (this.clock * 0.35 + i * 0.23) % 1;
        if (u < 0.12) { const b = Math.sin((u / 0.12) * Math.PI); this.glow(g, G_WHITE, x + r * 0.45, y + bob - r * 0.5, r * 0.9 * b, 0.95 * b); }
      } else if (d.t === 'lamp') this.lamp(g, x, y, (d.r ?? LAMP_R) * Math.max(1, 0.5 / k), on, run?.things[i]?.left ?? d.hits ?? 1, i, this.metal[i] === 1, this.metal[i] === 2);
      else if (d.t === 'mine') this.mine(g, x, y, Math.max(1, 0.5 / k), this.blink(i), d.power ?? 1);
      else this.can(g, x, y + Math.sin(this.clock * 1.5 + i) * 2, Math.max(1, 0.5 / k));
    }
  }

  private glow(g: Ctx, c: number, x: number, y: number, r: number, a: number): void {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = clamp(a, 0, 1);
    this.sprites.draw(g, c, x, y, r, r);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** A glass bulb in a cage, with the marks of a target. Dark and broken once it is out. */
  private lamp(g: Ctx, x: number, y: number, r: number, on: number, hits: number, i: number, square: boolean, glass: boolean): void {
    const flick = 0.88 + 0.12 * Math.sin(this.clock * 9 + i * 1.7) * Math.sin(this.clock * 5.3 + i);
    // (The second sort: a square lantern with a white light. Glass that has to stay whole: a clear bulb with a small pale light, and no marks of a target.)
    if (glass) { this.glass(g, x, y, r, on); return; }
    if (on > 0) this.glow(g, square ? G_COOL : G_FIRE, x, y, r * 4.4, 0.72 * on * flick);
    const b = r * 0.74;
    g.beginPath(); if (square) g.rect(x - b, y - b, 2 * b, 2 * b); else g.arc(x, y, b, 0, TAU);
    g.lineWidth = r * 0.34; g.strokeStyle = OUTLINE; g.stroke();
    g.fillStyle = on <= 0 ? 'rgba(30,38,58,.8)' : square ? '#b9dcf2' : '#ffb066'; g.fill();
    if (on > 0) { this.glow(g, square ? G_COOL : G_HOT, x, y, b * 1.5, on * flick); this.glow(g, G_WHITE, x, y, b * 0.9, on); } else {
      g.strokeStyle = 'rgba(170,190,215,.55)'; g.lineWidth = r * 0.08;
      g.beginPath(); g.moveTo(x - b * 0.6, y - b * 0.5); g.lineTo(x - b * 0.05, y - b * 0.05); g.lineTo(x + b * 0.2, y - b * 0.7); g.moveTo(x - b * 0.05, y - b * 0.05); g.lineTo(x + b * 0.1, y + b * 0.75); g.stroke();
    }
    // The cage: a cap, a foot and two bars.
    g.strokeStyle = on > 0 ? '#5d4231' : '#333c50'; g.lineWidth = r * 0.13;
    g.beginPath(); if (square) { g.moveTo(x - b * 0.4, y - b); g.lineTo(x - b * 0.4, y + b); g.moveTo(x + b * 0.4, y - b); g.lineTo(x + b * 0.4, y + b); } else g.ellipse(x, y, b * 0.45, b, 0, 0, TAU); g.moveTo(x - b, y); g.lineTo(x + b, y); g.stroke();
    g.fillStyle = OUTLINE;
    roundRect(g, x - r * 0.42, y - b - r * 0.3, r * 0.84, r * 0.34, r * 0.1); g.fill();
    roundRect(g, x - r * 0.42, y + b - r * 0.04, r * 0.84, r * 0.34, r * 0.1); g.fill();
    if (on <= 0) return;
    g.strokeStyle = square ? '#d9efff' : '#ffd6aa'; g.globalAlpha = 0.85 * on; g.lineWidth = r * 0.12;
    const q = r * 1.42, turn = this.clock * 0.5;
    for (let n = 0; n < 4; n++) { const a = turn + (n * TAU) / 4; g.beginPath(); g.arc(x, y, q, a - 0.38, a + 0.38); g.stroke(); }
    g.globalAlpha = 1;
    // How many hits it still takes, if more than one.
    if (hits > 1) for (let n = 0; n < hits; n++) { g.fillStyle = '#ffe2bd'; g.beginPath(); g.arc(x + (n - (hits - 1) / 2) * r * 0.5, y + r * 1.95, r * 0.17, 0, TAU); g.fill(); }
  }

  private glass(g: Ctx, x: number, y: number, r: number, on: number): void {
    const b = r * 0.86;
    if (on > 0) this.glow(g, G_COOL, x, y, r * 3, 0.5 * on);
    g.beginPath(); g.arc(x, y, b, 0, TAU);
    g.lineWidth = r * 0.3; g.strokeStyle = OUTLINE; g.stroke();
    g.fillStyle = on > 0 ? 'rgba(206,236,255,.34)' : 'rgba(30,38,58,.8)'; g.fill();
    g.lineWidth = r * 0.14; g.strokeStyle = on > 0 ? '#eaf7ff' : 'rgba(170,190,215,.55)'; g.stroke();
    if (on <= 0) { g.beginPath(); g.moveTo(x - b * 0.7, y - b * 0.5); g.lineTo(x, y); g.lineTo(x + b * 0.4, y - b * 0.8); g.moveTo(x, y); g.lineTo(x - b * 0.1, y + b * 0.9); g.stroke(); return; }
    // A heart, as on the sign, and the light on the glass.
    const h = b * 0.5;
    g.beginPath(); g.moveTo(x, y + h); g.bezierCurveTo(x - h * 2, y - h * 0.2, x - h * 0.9, y - h * 1.5, x, y - h * 0.45); g.bezierCurveTo(x + h * 0.9, y - h * 1.5, x + h * 2, y - h * 0.2, x, y + h);
    g.fillStyle = '#ff8fa3'; g.globalAlpha = 0.9 * on; g.fill(); g.globalAlpha = 1;
    g.beginPath(); g.arc(x, y, b * 0.72, -2.7, -1.9); g.lineWidth = r * 0.12; g.strokeStyle = '#ffffff'; g.stroke();
  }

  /** Half in the dirt, with spikes, and a red eye that blinks. */
  private mine(g: Ctx, x: number, y: number, s: number, lit: boolean, power: number): void {
    const r = MINE_R * 0.8 * s * (power > 1 ? 1.2 : 1);
    if (lit) this.glow(g, G_EMBER, x, y, r * 4, 0.9);
    g.strokeStyle = OUTLINE; g.lineWidth = r * 0.5; g.lineCap = 'round';
    g.beginPath(); for (let n = 0; n < 8; n++) { const a = (n * TAU) / 8 + 0.2, c = Math.cos(a), e = Math.sin(a); g.moveTo(x + c * r * 0.7, y + e * r * 0.7); g.lineTo(x + c * r * 1.3, y + e * r * 1.3); } g.stroke();
    g.strokeStyle = '#8793a8'; g.lineWidth = r * 0.2; g.stroke();
    g.fillStyle = '#1c2334'; g.strokeStyle = '#8793a8'; g.lineWidth = r * 0.14; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = '#d9483a'; g.beginPath(); g.arc(x, y, r * 0.52, 0, TAU); g.fill();
    g.fillStyle = lit ? '#ffe9d8' : '#5a1814'; g.beginPath(); g.arc(x, y, r * 0.3, 0, TAU); g.fill();
  }

  /** A canister with a drop on it. */
  private can(g: Ctx, x: number, y: number, s: number): void {
    const w = CAN_R * 0.62 * s, h = CAN_R * 0.8 * s;
    this.glow(g, G_COOL, x, y, h * 3.2, 0.6);
    g.strokeStyle = OUTLINE; g.lineWidth = 4 * s; g.lineJoin = 'round';
    roundRect(g, x - w, y - h * 0.72, w * 2, h * 1.72, 3 * s); g.stroke(); g.fillStyle = '#2d8ea2'; g.fill();
    roundRect(g, x - w, y - h * 0.72, w * 0.7, h * 1.72, 3 * s); g.fillStyle = 'rgba(190,245,255,.35)'; g.fill();
    g.strokeStyle = '#bff1fa'; g.lineWidth = 1.6 * s;
    g.beginPath(); g.moveTo(x - w * 0.55, y - h * 0.75); g.lineTo(x - w * 0.55, y - h * 1.08); g.lineTo(x + w * 0.35, y - h * 1.08); g.lineTo(x + w * 0.35, y - h * 0.75); g.stroke();
    g.fillStyle = '#0c2b36'; g.fillRect(x + w * 0.5, y - h * 1.02, w * 0.42, h * 0.32);
    g.fillStyle = '#e8fcff';
    g.beginPath(); g.moveTo(x, y - h * 0.4); g.quadraticCurveTo(x + w * 0.75, y + h * 0.42, x, y + h * 0.62); g.quadraticCurveTo(x - w * 0.75, y + h * 0.42, x, y - h * 0.4); g.fill();
  }
}

const RAIL = [3, 9], POST = [7, 9], NONE: number[] = [];
const FLAG_COG = gearPoints(8, 11, 8);
