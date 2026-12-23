// The ground as bitmap tiles, made from the terrain grid when they come into view and patched only in
// the rectangle of each hole.
//
// Tiles come in four sizes of pixel: 0.5, 1, 2 and 4 pixels per unit. The coarsest set covers the whole
// map and is always there (about 8 to 13 MB); it fills in while finer tiles are made, a few per frame.
// Finer tiles are kept as long as there is room (`keep`), and the ones not looked at longest go first.
// The back wall of holes and caves has its own tiles, at one pixel per unit, only where there is any.

import { ANCHOR, GIRDER, ROCK } from '../sim/constants';
import type { MapDef, Terrain } from '../sim/terrain';
import type { Carve } from '../sim/types';
import { CELL } from '../sim/types';
import { makeContour, traceGround } from './contour';
import type { Contour } from './contour';
import {
  CRUST, CRUST_REACH, FINE, ROCK_SCALE, anchorTexture, coarseTexture, drawGirders, drawGrowth, fineTexture, rockTexture, wallTexture,
} from './groundArt';
import { Shelter } from './shelter';
import { context, makeCanvas } from './util';
import type { Ctx } from './util';

export const SCALES: readonly number[] = [0.5, 1, 2, 4];
export const TILE_PX = 512;
/** In coarse tiles the crust is drawn wider, or it would be lost in the wide view. */
const CRUST_WIDTH: readonly number[] = [2.5, 1.2, 0.85, 0.62];
/** Side of a wall tile in units and in pixels. */
const WALL = 512;

interface Tile {
  level: number;
  tx: number;
  ty: number;
  canvas: HTMLCanvasElement;
  g: Ctx;
  /** False if there is no ground in it at all. */
  any: boolean;
  /** Frame it was last seen in, and the time since it was made (it fades in). */
  used: number;
  shown: number;
  // The part to draw again, in units; empty if dx1 <= dx0.
  dx0: number; dy0: number; dx1: number; dy1: number;
}

/** Smallest level with enough pixels for a picture of `k` device pixels per unit. */
export function levelFor(k: number): number {
  for (let i = 0; i < SCALES.length; i++) if (SCALES[i]! >= k * 0.8) return i;
  return SCALES.length - 1;
}

/** How far the drawing of an edge reaches into the ground beside it, in units, at a level. */
export function edgeReach(level: number): number {
  return CRUST_REACH * CRUST_WIDTH[level]!;
}

/**
 * Pixels of a tile that a changed rectangle touches, its edges widened by `reach` units; false if none.
 * `out` gets x0, y0, x1, y1 in whole pixels of the tile.
 */
export function patchRect(
  level: number, tx: number, ty: number, x0: number, y0: number, x1: number, y1: number, reach: number, out: Int32Array,
): boolean {
  const s = SCALES[level]!;
  const u = TILE_PX / s;
  out[0] = Math.max(0, Math.floor((x0 - reach - tx * u) * s));
  out[1] = Math.max(0, Math.floor((y0 - reach - ty * u) * s));
  out[2] = Math.min(TILE_PX, Math.ceil((x1 + reach - tx * u) * s));
  out[3] = Math.min(TILE_PX, Math.ceil((y1 + reach - ty * u) * s));
  return out[2] > out[0] && out[3] > out[1];
}

const ATOP = 'source-atop';

const sameHole = (a: Carve, b: Carve): boolean => a.x === b.x && a.y === b.y && a.r === b.r && a.x2 === b.x2 && a.y2 === b.y2 && a.shape === b.shape;

export class Ground {
  t: Terrain;
  readonly shelter: Shelter;
  /** Finer tiles kept in memory, about 1 MB each. */
  keep = 40;
  /** Figures for the debug line. */
  made = 0;
  patchMs = 0;
  worstPatchMs = 0;

  private readonly map: MapDef | null;
  private readonly seed: number;
  private readonly tiles = new Map<number, Tile>();
  private readonly walls = new Map<number, HTMLCanvasElement | null>();
  private readonly free: Tile[] = [];
  private readonly holes: Carve[] = [];
  private readonly contour: Contour = makeContour();
  private frame = 0;
  private readonly rect = new Int32Array(4);

  // Work canvases: the ground's mask, one layer of the crust, the map of materials.
  private readonly mask: HTMLCanvasElement;
  private readonly mg: Ctx;
  private readonly layer: HTMLCanvasElement;
  private readonly lg: Ctx;
  private readonly cells: HTMLCanvasElement;
  private readonly cg: Ctx;
  private coarse!: CanvasPattern;
  private fine!: CanvasPattern;
  private rock!: CanvasPattern;
  private anchor!: CanvasPattern;
  private wallFill!: CanvasPattern;
  private readonly matrix: DOMMatrix;

  constructor(t: Terrain, map: MapDef | null, seed: number, holes: readonly Carve[]) {
    this.t = t;
    this.map = map;
    this.seed = seed;
    this.shelter = new Shelter(t, map, seed, holes);
    this.holes.push(...holes);
    let widest = 0;
    for (let l = 0; l < SCALES.length; l++) widest = Math.max(widest, Math.ceil(edgeReach(l) * SCALES[l]!));
    const side = TILE_PX + 2 * widest + 16;
    this.mask = makeCanvas(side, side);
    this.mg = context(this.mask);
    this.layer = makeCanvas(side, side);
    this.lg = context(this.layer);
    this.cells = makeCanvas(TILE_PX / SCALES[0]! / CELL + 8, TILE_PX / SCALES[0]! / CELL + 8);
    this.cg = context(this.cells, { willReadFrequently: true });
    this.matrix = new DOMMatrix();
    const g = this.mg;
    const pattern = (c: HTMLCanvasElement): CanvasPattern => g.createPattern(c, 'repeat')!;
    this.coarse = pattern(coarseTexture());
    this.fine = pattern(fineTexture());
    this.rock = pattern(rockTexture());
    this.anchor = pattern(anchorTexture());
    this.wallFill = pattern(wallTexture());
  }

  get tileCount(): number {
    return this.tiles.size;
  }

  // --- changes -------------------------------------------------------------------------------

  /** Takes in one hole: the changed rectangle in units, and the hole itself. Drawing comes in `prepare`. */
  carved(x0: number, y0: number, x1: number, y1: number, hole: Carve | undefined, gone?: (cx: number, cy: number) => void): void {
    if (hole) this.holes.push(hole);
    const sh = this.shelter;
    if (hole?.shape === 'fall') sh.fell(hole);
    sh.update(x0 / CELL, y0 / CELL, x1 / CELL, y1 / CELL, gone);
    // Scorched earth reaches a little further than the hole.
    const burn = hole ? hole.r * 1.1 : 0;
    for (const t of this.tiles.values()) {
      if (!patchRect(t.level, t.tx, t.ty, x0, y0, x1, y1, Math.max(edgeReach(t.level), burn), this.rect)) continue;
      const s = SCALES[t.level]!;
      const u = TILE_PX / s;
      const ax0 = t.tx * u + this.rect[0]! / s;
      const ay0 = t.ty * u + this.rect[1]! / s;
      const ax1 = t.tx * u + this.rect[2]! / s;
      const ay1 = t.ty * u + this.rect[3]! / s;
      if (t.dx1 <= t.dx0) {
        t.dx0 = ax0; t.dy0 = ay0; t.dx1 = ax1; t.dy1 = ay1;
      } else {
        t.dx0 = Math.min(t.dx0, ax0); t.dy0 = Math.min(t.dy0, ay0);
        t.dx1 = Math.max(t.dx1, ax1); t.dy1 = Math.max(t.dy1, ay1);
      }
    }
    // A change of the wall is soft and cheap: its tiles are simply made again when next seen.
    const wx0 = Math.floor((sh.x0 * CELL - 12) / WALL);
    const wx1 = Math.floor((sh.x1 * CELL + 12) / WALL);
    const wy0 = Math.floor((sh.y0 * CELL - 12) / WALL);
    const wy1 = Math.floor((sh.y1 * CELL + 12) / WALL);
    for (let y = wy0; y <= wy1; y++) for (let x = wx0; x <= wx1; x++) this.staleWalls.add(y * 256 + x);
  }
  private readonly staleWalls = new Set<number>();
  /** One wall tile is mended per frame; the fire hides the wait. */
  private wallsLeft = 1;
  /** For slow devices: holes show up to a few frames late, but cost less. */
  thrift = false;

  /**
   * Takes over another terrain of the same map: the next round's, or the copy a battle or a rehearsal
   * digs in. Only what differs is drawn again. False if that cannot be done and a new Ground is needed.
   */
  renew(t: Terrain, map: MapDef | null, seed: number, holes: readonly Carve[]): boolean {
    const old = this.t;
    if (!map || map !== this.map || seed !== this.seed || t.w !== old.w || t.h !== old.h) return false;
    let same = 0;
    while (same < holes.length && same < this.holes.length && sameHole(holes[same]!, this.holes[same]!)) same++;
    const gone = this.holes.slice(same);
    // Ground that broke off took its back wall along; that is not undone here.
    if (gone.some((c) => c.shape === 'fall')) return false;
    const B = 64;
    const bw = Math.ceil(t.w / B);
    const differs = new Uint8Array(bw * Math.ceil(t.h / B));
    if (t !== old) {
      for (let i = 0; i < t.mat.length; i++) if (t.mat[i] !== old.mat[i] || t.den[i] !== old.den[i]) differs[Math.floor(Math.floor(i / t.w) / B) * bw + Math.floor((i % t.w) / B)] = 1;
    }
    this.t = t;
    this.shelter.t = t;
    this.holes.length = same;
    this.holes.push(...holes.slice(same));
    for (const c of holes.slice(same)) if (c.shape === 'fall') this.shelter.fell(c);
    for (let i = 0; i < differs.length; i++) {
      if (differs[i] === 0) continue;
      const x = (i % bw) * B * CELL;
      const y = Math.floor(i / bw) * B * CELL;
      this.carved(x, y, x + B * CELL, y + B * CELL, undefined);
    }
    // The scorched rims of holes that came or went.
    for (const c of [...gone, ...holes.slice(same)]) {
      if (c.shape === 'fall') continue;
      const r = c.r * 1.2 + 4;
      this.carved(Math.min(c.x, c.x2) - r, Math.min(c.y, c.y2) - r, Math.max(c.x, c.x2) + r, Math.max(c.y, c.y2) + r, undefined);
    }
    return true;
  }

  /** After many holes that nobody watched: takes in the whole grid, and makes everything again. */
  reread(holes: readonly Carve[]): void {
    for (const c of holes) {
      if (this.holes.includes(c)) continue;
      this.holes.push(c);
      if (c.shape === 'fall') this.shelter.fell(c);
    }
    this.shelter.update(0, 0, this.t.w, this.t.h);
    for (const t of [...this.tiles.values()]) this.retire(t);
    this.walls.clear();
    this.staleWalls.clear();
    this.makeCoarse();
  }

  // --- making tiles -----------------------------------------------------------------------------

  private key(level: number, tx: number, ty: number): number {
    return level * 0x1000000 + (ty + 128) * 4096 + tx + 128;
  }

  private newTile(level: number, tx: number, ty: number): Tile {
    let t = this.free.pop();
    if (!t) {
      const canvas = makeCanvas(TILE_PX, TILE_PX);
      t = { level, tx, ty, canvas, g: context(canvas), any: true, used: 0, shown: 0, dx0: 0, dy0: 0, dx1: 0, dy1: 0 };
    }
    t.level = level; t.tx = tx; t.ty = ty; t.shown = 0; t.used = this.frame;
    t.dx0 = t.dx1 = t.dy0 = t.dy1 = 0;
    this.tiles.set(this.key(level, tx, ty), t);
    const u = TILE_PX / SCALES[level]!;
    t.any = this.render(t, tx * u, ty * u, (tx + 1) * u, (ty + 1) * u);
    this.made++;
    return t;
  }

  /** Makes the coarse set for the whole map. Takes some tens of milliseconds: call it before the battle. */
  makeCoarse(): void {
    const u = TILE_PX / SCALES[0]!;
    const w = Math.ceil((this.t.w * CELL) / u);
    const h = Math.ceil((this.t.h * CELL) / u);
    for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) if (!this.tiles.has(this.key(0, tx, ty))) this.newTile(0, tx, ty);
  }

  private pattern(p: CanvasPattern, scale: number): CanvasPattern {
    const m = this.matrix;
    m.a = scale;
    m.d = scale;
    p.setTransform(m);
    return p;
  }

  /** Draws one rectangle (in units, on whole pixels) of a tile from the terrain grid. */
  private render(tile: Tile, x0: number, y0: number, x1: number, y1: number): boolean {
    const s = SCALES[tile.level]!;
    const u = TILE_PX / s;
    const g = tile.g;
    const reach = Math.ceil(edgeReach(tile.level) * s) / s;
    const ox = tile.tx * u;
    const oy = tile.ty * u;
    const pw = Math.round((x1 - x0) * s);
    const ph = Math.round((y1 - y0) * s);
    const px = Math.round((x0 - ox) * s);
    const py = Math.round((y0 - oy) * s);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(px, py, pw, ph);
    const pad = reach + 6;
    const c = traceGround(
      this.t, Math.floor((x0 - pad) / CELL), Math.floor((y0 - pad) / CELL), Math.ceil((x1 + pad) / CELL), Math.ceil((y1 + pad) / CELL), this.contour,
    );
    if (c.loops === 0) return px > 0 || py > 0 || pw < TILE_PX || ph < TILE_PX ? tile.any : false;

    // The mask, with a margin as wide as the crust reaches.
    const m = Math.round(reach * s);
    const mw = pw + 2 * m;
    const mh = ph + 2 * m;
    const mg = this.mg;
    mg.setTransform(1, 0, 0, 1, 0, 0);
    mg.clearRect(0, 0, mw + 2, mh + 2);
    mg.setTransform(s, 0, 0, s, m - x0 * s, m - y0 * s);
    mg.fillStyle = '#fff';
    this.path(mg, c, s >= 2);
    mg.fill();

    g.save();
    g.beginPath();
    g.rect(px, py, pw, ph);
    g.clip();
    g.drawImage(this.mask, m, m, pw, ph, px, py, pw, ph);
    g.globalCompositeOperation = ATOP;
    g.setTransform(s, 0, 0, s, -ox * s, -oy * s);
    const w = x1 - x0;
    const h = y1 - y0;
    const deep = this.t.h * CELL;
    const gr = g.createLinearGradient(0, deep * 0.2, 0, deep);
    gr.addColorStop(0, '#1e2c4d');
    gr.addColorStop(0.4, '#141f3a');
    gr.addColorStop(0.78, '#0c1226');
    gr.addColorStop(1, '#070a15');
    g.fillStyle = gr;
    g.fillRect(x0, y0, w, h);
    g.fillStyle = this.coarse;
    g.fillRect(x0, y0, w, h);
    if (s >= 2) {
      g.fillStyle = this.pattern(this.fine, FINE / 512);
      g.fillRect(x0, y0, w, h);
    }
    this.fillMaterial(g, ROCK, x0, y0, x1, y1, this.pattern(this.rock, ROCK_SCALE), 'rgba(84,104,150,.26)');
    this.fillMaterial(g, ANCHOR, x0, y0, x1, y1, this.pattern(this.anchor, 1 / 3), '');
    if (this.map) drawGirders(g, this.map, x0, y0, x1, y1, s);

    // The crust: "mask minus the mask moved toward the moon", tinted, five times.
    const f = CRUST_WIDTH[tile.level]!;
    const lg = this.lg;
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const b of CRUST) {
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.globalCompositeOperation = 'copy';
      lg.drawImage(this.mask, 0, 0, mw, mh, 0, 0, mw, mh);
      lg.globalCompositeOperation = 'destination-out';
      lg.drawImage(this.mask, 0, 0, mw, mh, b.x * f * s, b.y * f * s, mw, mh);
      lg.globalCompositeOperation = 'source-in';
      lg.fillStyle = b.color;
      lg.fillRect(0, 0, mw, mh);
      g.globalAlpha = b.alpha;
      g.drawImage(this.layer, m, m, pw, ph, px, py, pw, ph);
    }
    g.globalAlpha = 1;
    g.setTransform(s, 0, 0, s, -ox * s, -oy * s);
    this.scorch(g, x0, y0, x1, y1);
    g.globalCompositeOperation = 'destination-over';
    drawGrowth(g, c, s, this.bare, x0, y0, x1, y1);
    g.restore();
    return true;
  }

  private path(g: Ctx, c: Contour, smooth: boolean): void {
    g.beginPath();
    const { xs, ys, start } = c;
    for (let l = 0; l < c.loops; l++) {
      const a = start[l]!;
      const b = start[l + 1]!;
      if (!smooth) {
        g.moveTo(xs[a]!, ys[a]!);
        for (let i = a + 1; i < b; i++) g.lineTo(xs[i]!, ys[i]!);
      } else {
        // Close up, the points become the bends of soft curves from middle to middle.
        const z = b - 1;
        g.moveTo((xs[z]! + xs[a]!) / 2, (ys[z]! + ys[a]!) / 2);
        for (let i = a; i < b; i++) {
          const k = i + 1 < b ? i + 1 : a;
          g.quadraticCurveTo(xs[i]!, ys[i]!, (xs[i]! + xs[k]!) / 2, (ys[i]! + ys[k]!) / 2);
        }
      }
      g.closePath();
    }
  }

  /** Fills the parts of a rectangle that are of one material, with soft borders to the others. */
  private fillMaterial(g: Ctx, mat: number, x0: number, y0: number, x1: number, y1: number, fill: CanvasPattern, tint: string): void {
    const t = this.t;
    const cx0 = Math.floor(x0 / CELL) - 2;
    const cy0 = Math.floor(y0 / CELL) - 2;
    const w = Math.ceil(x1 / CELL) + 2 - cx0;
    const h = Math.ceil(y1 / CELL) + 2 - cy0;
    let any = false;
    for (let y = Math.max(0, cy0); y < Math.min(t.h, cy0 + h) && !any; y++) {
      const row = y * t.w;
      for (let x = Math.max(0, cx0); x < Math.min(t.w, cx0 + w); x++) if (t.mat[row + x] === mat) { any = true; break; }
    }
    if (!any) return;
    const cg = this.cg;
    cg.globalCompositeOperation = 'source-over';
    const img = cg.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cx = Math.max(0, Math.min(t.w - 1, cx0 + x));
        const cy = Math.max(0, Math.min(t.h - 1, cy0 + y));
        const i = cy * t.w + cx;
        let v = t.mat[i]!;
        // The drawn edge runs a little outside the cells: air there takes the material next to it.
        if (v === 0) v = (cy + 1 < t.h && t.mat[i + t.w]) || (cy > 0 && t.mat[i - t.w]) || (cx > 0 && t.mat[i - 1]) || (cx + 1 < t.w && t.mat[i + 1]) || 0;
        if (v === mat) d[(y * w + x) * 4 + 3] = 255;
      }
    }
    cg.setTransform(1, 0, 0, 1, 0, 0);
    cg.clearRect(0, 0, this.cells.width, this.cells.height);
    cg.putImageData(img, 0, 0);
    const lg = this.lg;
    const s = g.getTransform().a;
    const pw = Math.ceil((x1 - x0) * s);
    const ph = Math.ceil((y1 - y0) * s);
    lg.setTransform(s, 0, 0, s, -x0 * s, -y0 * s);
    lg.globalCompositeOperation = 'copy';
    lg.drawImage(this.cells, 0, 0, w, h, cx0 * CELL, cy0 * CELL, w * CELL, h * CELL);
    lg.globalCompositeOperation = 'source-in';
    if (tint) {
      lg.fillStyle = tint;
      lg.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.drawImage(this.layer, 0, 0, pw, ph, x0, y0, pw / s, ph / s);
      lg.globalCompositeOperation = 'copy';
      lg.drawImage(this.cells, 0, 0, w, h, cx0 * CELL, cy0 * CELL, w * CELL, h * CELL);
      lg.globalCompositeOperation = 'source-in';
    }
    lg.fillStyle = fill;
    lg.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.drawImage(this.layer, 0, 0, pw, ph, x0, y0, pw / s, ph / s);
  }

  /** Burnt earth around every hole. Stays for the whole match. */
  private scorch(g: Ctx, x0: number, y0: number, x1: number, y1: number): void {
    for (const c of this.holes) {
      if (c.r <= 0) continue;
      const e = c.r * 2.4 + 6;
      if (Math.max(c.x, c.x2) + e < x0 || Math.min(c.x, c.x2) - e > x1 || Math.max(c.y, c.y2) + e < y0 || Math.min(c.y, c.y2) - e > y1) continue;
      if (c.shape === 'blast' || c.shape === 'scoop') {
        const flat = c.shape === 'scoop' ? 0.62 : 0.95;
        g.save();
        g.translate(c.x, c.y);
        g.scale(c.shape === 'scoop' ? 1.25 : 1.35, flat);
        const r = c.r * 1.6;
        const gr = g.createRadialGradient(0, 0, c.r * 0.5, 0, 0, r);
        gr.addColorStop(0, 'rgba(3,3,8,.85)');
        gr.addColorStop(0.5, 'rgba(3,3,8,.62)');
        gr.addColorStop(1, 'rgba(3,3,8,0)');
        g.fillStyle = gr;
        g.fillRect(-r, -r, 2 * r, 2 * r);
        g.restore();
      } else {
        g.lineCap = 'round';
        g.strokeStyle = 'rgba(3,3,8,.5)';
        g.lineWidth = c.r * 2 + 10;
        g.beginPath();
        g.moveTo(c.x, c.y);
        g.lineTo(c.x2, c.y2);
        g.stroke();
        g.lineWidth = c.r * 2 + 5;
        g.stroke();
      }
    }
  }

  /** Nothing grows on built things, or where something has gone off. */
  private readonly bare = (x: number, y: number): boolean => {
    const t = this.t;
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    if (cx >= 0 && cx < t.w) {
      for (let d = -3; d <= 3; d++) {
        const yy = cy + d;
        if (yy >= 0 && yy < t.h && t.mat[yy * t.w + cx]! >= GIRDER) return true;
      }
    }
    for (const c of this.holes) {
      const e = c.shape === 'blast' ? c.r * 2 + 4 : c.r * 1.2 + 4;
      const nx = x < Math.min(c.x, c.x2) ? Math.min(c.x, c.x2) : x > Math.max(c.x, c.x2) ? Math.max(c.x, c.x2) : x;
      const ny = y < Math.min(c.y, c.y2) ? Math.min(c.y, c.y2) : y > Math.max(c.y, c.y2) ? Math.max(c.y, c.y2) : y;
      const dx = x - nx;
      const dy = y - ny;
      if (dx * dx + dy * dy < e * e) return true;
    }
    return false;
  };

  private wallTile(tx: number, ty: number): HTMLCanvasElement | null {
    const id = ty * 256 + tx;
    const old = this.walls.get(id);
    if (old !== undefined && (!this.staleWalls.has(id) || this.wallsLeft-- <= 0)) return old;
    this.staleWalls.delete(id);
    const n = WALL / CELL;
    const cx = tx * n;
    const cy = ty * n;
    const sh = this.shelter;
    let any = false;
    for (let by = Math.max(0, (cy >> 6) - 1); by <= (cy + n) >> 6 && !any; by++) {
      for (let bx = Math.max(0, (cx >> 6) - 1); bx <= (cx + n) >> 6; bx++) if (bx < sh.bw && sh.shows[by * sh.bw + bx]) any = true;
    }
    let made: HTMLCanvasElement | null = null;
    if (any) {
      // One cell of margin on each side, so neighbouring tiles blend alike at their border.
      const img = this.cg.createImageData(n + 2, n + 2);
      if (sh.alpha(cx - 1, cy - 1, n + 2, n + 2, img.data)) {
        this.cg.setTransform(1, 0, 0, 1, 0, 0);
        this.cg.clearRect(0, 0, this.cells.width, this.cells.height);
        this.cg.putImageData(img, 0, 0);
        made = old ?? makeCanvas(WALL, WALL);
        const g = context(made);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'copy';
        g.drawImage(this.cells, 1, 1, n, n, 0, 0, WALL, WALL);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = this.wallFill;
        g.fillRect(0, 0, WALL, WALL);
        g.globalCompositeOperation = 'source-over';
      }
    }
    this.walls.set(id, made);
    return made;
  }

  /**
   * Before drawing: patches what holes have changed in view, and makes missing tiles, at most `budget`
   * new ones. `k` is device pixels per unit. Returns the level to draw with.
   */
  prepare(x0: number, y0: number, x1: number, y1: number, k: number, budget: number): number {
    const t0 = performance.now();
    this.frame++;
    // Only so many tiles are mended in one frame; the rest a frame later, behind the fire.
    let mends = this.thrift ? 1 : 4;
    this.wallsLeft = !this.thrift || this.frame % 4 === 1 ? 1 : 0;
    const level = levelFor(k);
    const u = TILE_PX / SCALES[level]!;
    let patched = false;
    if (level > 0) {
      const tx1 = Math.floor(x1 / u);
      const ty1 = Math.floor(y1 / u);
      for (let ty = Math.floor(y0 / u); ty <= ty1; ty++) {
        for (let tx = Math.floor(x0 / u); tx <= tx1; tx++) {
          let t = this.tiles.get(this.key(level, tx, ty));
          if (!t) {
            if (budget <= 0) continue;
            budget--;
            t = this.newTile(level, tx, ty);
          }
          t.used = this.frame;
          if (mends > 0 && t.dx1 > t.dx0) {
            mends--;
            this.repair(t);
            patched = true;
          }
        }
      }
    }
    // Coarse tiles stand in for missing ones. In view they are mended soon, others one per frame.
    let spare = 1;
    for (const t of this.tiles.values()) {
      if (t.dx1 <= t.dx0) continue;
      const tu = TILE_PX / SCALES[t.level]!;
      if (t.level === 0) {
        const seen = level === 0 && t.tx * tu < x1 && (t.tx + 1) * tu > x0 && t.ty * tu < y1 && (t.ty + 1) * tu > y0;
        if (mends > 0 && (seen || spare-- > 0)) {
          mends--;
          this.repair(t);
          patched = true;
        }
      } else if (t.used !== this.frame) {
        this.retire(t);
      }
    }
    this.evict();
    if (patched) {
      this.patchMs = performance.now() - t0;
      if (this.patchMs > this.worstPatchMs) this.worstPatchMs = this.patchMs;
    }
    return level;
  }

  private repair(t: Tile): void {
    const s = SCALES[t.level]!;
    const { dx0, dy0, dx1, dy1 } = t;
    t.dx0 = t.dx1 = t.dy0 = t.dy1 = 0;
    // Whole pixels, or the edge of the patch would show as a line.
    if (this.render(t, Math.floor(dx0 * s) / s, Math.floor(dy0 * s) / s, Math.ceil(dx1 * s) / s, Math.ceil(dy1 * s) / s)) t.any = true;
  }

  private retire(t: Tile): void {
    this.tiles.delete(this.key(t.level, t.tx, t.ty));
    if (this.free.length < 8) this.free.push(t);
    else t.canvas.width = t.canvas.height = 0;
  }

  private evict(): void {
    let fine = 0;
    for (const t of this.tiles.values()) if (t.level > 0) fine++;
    while (fine > this.keep) {
      let old: Tile | null = null;
      for (const t of this.tiles.values()) if (t.level > 0 && t.used !== this.frame && (!old || t.used < old.used)) old = t;
      if (!old) return;
      this.retire(old);
      fine--;
    }
  }

  // --- drawing ----------------------------------------------------------------------------------

  /**
   * Draws the ground into any canvas: world point (left, top) goes to its corner (atX, atY), at k pixels
   * per unit, for the given rectangle of the world. `dt` lets fresh tiles fade in (0: draw as they are).
   */
  drawGround(g: Ctx, level: number, x0: number, y0: number, x1: number, y1: number, left: number, top: number, k: number, atX = 0, atY = 0, dt = 0): void {
    const u = TILE_PX / SCALES[level]!;
    const tx1 = Math.floor(x1 / u);
    const ty1 = Math.floor(y1 / u);
    for (let ty = Math.floor(y0 / u); ty <= ty1; ty++) {
      // Whole pixels at the seams, so no hairline shows between tiles.
      const py = Math.round((ty * u - top) * k);
      const ph = Math.round(((ty + 1) * u - top) * k) - py;
      for (let tx = Math.floor(x0 / u); tx <= tx1; tx++) {
        const px = Math.round((tx * u - left) * k);
        const pw = Math.round(((tx + 1) * u - left) * k) - px;
        const t = this.tiles.get(this.key(level, tx, ty));
        if (t && !t.any) continue;
        // A picture that stands still has no time for fading.
        const fade = t ? (dt > 0 ? t.shown : 1) : 0;
        if (level > 0 && fade < 1) {
          // The coarse tile behind it, enlarged.
          const n = SCALES[level]! / SCALES[0]!;
          const bx = Math.floor(tx / n);
          const by = Math.floor(ty / n);
          const b = this.tiles.get(this.key(0, bx, by));
          const side = TILE_PX / n;
          if (b && b.any) g.drawImage(b.canvas, (tx - bx * n) * side, (ty - by * n) * side, side, side, atX + px, atY + py, pw, ph);
        }
        if (!t) continue;
        if (dt > 0) t.shown = Math.min(1, fade + dt * 6);
        if (level > 0 && fade < 1 && dt > 0) {
          const a = g.globalAlpha;
          g.globalAlpha = a * Math.max(0.05, fade);
          g.drawImage(t.canvas, atX + px, atY + py, pw, ph);
          g.globalAlpha = a;
        } else {
          g.drawImage(t.canvas, atX + px, atY + py, pw, ph);
        }
      }
    }
  }

  /** Draws the back wall of holes, the same way. Returns false if there is none in the rectangle. */
  drawWalls(g: Ctx, x0: number, y0: number, x1: number, y1: number, left: number, top: number, k: number, atX = 0, atY = 0): boolean {
    let any = false;
    const tx1 = Math.min(Math.ceil((this.t.w * CELL) / WALL) - 1, Math.floor(x1 / WALL));
    const ty1 = Math.min(Math.ceil((this.t.h * CELL) / WALL) - 1, Math.floor(y1 / WALL));
    for (let ty = Math.max(0, Math.floor(y0 / WALL)); ty <= ty1; ty++) {
      const py = Math.round((ty * WALL - top) * k);
      const ph = Math.round(((ty + 1) * WALL - top) * k) - py;
      for (let tx = Math.max(0, Math.floor(x0 / WALL)); tx <= tx1; tx++) {
        const c = this.wallTile(tx, ty);
        if (!c) continue;
        any = true;
        const px = Math.round((tx * WALL - left) * k);
        g.drawImage(c, atX + px, atY + py, Math.round(((tx + 1) * WALL - left) * k) - px, ph);
      }
    }
    return any;
  }

  /** The outline of the ground in a rectangle, as a path in units. For embers and lights. */
  outline(g: Ctx, x0: number, y0: number, x1: number, y1: number): boolean {
    const c = traceGround(this.t, Math.floor(x0 / CELL), Math.floor(y0 / CELL), Math.ceil(x1 / CELL), Math.ceil(y1 / CELL), this.contour);
    if (c.loops === 0) return false;
    this.path(g, c, false);
    return true;
  }

  /** True inside the ground. Reads the grid only. */
  solid(x: number, y: number): boolean {
    const t = this.t;
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    return cx >= 0 && cy >= 0 && cx < t.w && cy < t.h && t.den[cy * t.w + cx]! > 12;
  }

  destroy(): void {
    for (const t of this.tiles.values()) t.canvas.width = t.canvas.height = 0;
    this.tiles.clear();
    this.walls.clear();
  }
}
