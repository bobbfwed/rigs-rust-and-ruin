// Where a hole shows the ground's back wall and where it shows the sky. Decided by the original ground:
// a place that was solid before anything was cut out of the map (its caves included) shows the wall if
// there is still ground above it, or if it lies very deep. So a cave blown into a cliff looks like a
// cave, and a crater that is open to the sky shows the sky.

import { buildTerrain } from '../sim/terrain';
import type { MapDef, Terrain } from '../sim/terrain';
import { AIR } from '../sim/constants';
import { CELL } from '../sim/types';
import type { Carve } from '../sim/types';

/** Bits of `bits`. */
export const WAS_SOLID = 1;
export const VERY_DEEP = 2;
/** There is ground here, or above here with nothing but dug-out ground between. */
const COVERED = 4;
/** Solid the last time the renderer looked. */
const KNOWN = 8;

/** Further than this from the original surface (in units), a hole shows the wall even if it is open above. */
const DEEP = 64;
const SOFT = 5;

export class Shelter {
  readonly t: Terrain;
  /** Per cell: the bits above. */
  readonly bits: Uint8Array;
  /** Changed cells of the last `update`, wider than the hole if roofs above other places went. */
  x0 = 0;
  y0 = 0;
  x1 = 0;
  y1 = 0;
  /** Per block of 64 x 64 cells: 1 if any back wall shows there. */
  readonly shows: Uint8Array;
  readonly bw: number;

  /** `map` null: a world without a map, whose ground now is taken as the original. */
  constructor(t: Terrain, map: MapDef | null, seed: number, holes: readonly Carve[] = []) {
    this.t = t;
    const { w, h } = t;
    this.bits = new Uint8Array(w * h);
    this.bw = Math.ceil(w / 64);
    this.shows = new Uint8Array(this.bw * Math.ceil(h / 64));
    let first = t.mat;
    if (map) {
      // The map without its caves. A piece is emptied rather than left out: its place in the list
      // decides the roughness of the ones after it.
      const none = [0, 0, 0, 0];
      const pieces = map.pieces.map((p) => (p.mat === AIR ? { ...p, top: none, bottom: none } : p));
      first = buildTerrain({ ...map, pieces }, seed, []).mat;
    }
    const bits = this.bits;
    for (let i = 0; i < bits.length; i++) bits[i] = (first[i] !== 0 ? WAS_SOLID : 0) | (t.mat[i] !== 0 ? KNOWN : 0);
    this.markDeep();
    for (const c of holes) if (c.shape === 'fall') this.fell(c);
    for (let x = 0; x < w; x++) this.cover(x, 0, h);
    this.markShown(0, 0, w, h);
  }

  /** All ground from a side of the map to c.x2 has broken off: no back wall is left there, only sky. */
  fell(c: Carve): void {
    const { w, h, mat } = this.t;
    const from = c.x2 >= c.x ? 0 : Math.max(0, Math.floor(c.x2 / CELL));
    const to = c.x2 >= c.x ? Math.min(w, Math.ceil(c.x2 / CELL)) : w;
    for (let y = 0; y < h; y++) {
      for (let i = y * w + from; i < y * w + to; i++) if (mat[i] === 0) this.bits[i] = this.bits[i]! & ~WAS_SOLID;
    }
  }

  /** Distance from the original surface, on blocks of 4 x 4 cells. */
  private markDeep(): void {
    const { w, h } = this.t;
    const B = 4;
    const bw = Math.ceil(w / B);
    const bh = Math.ceil(h / B);
    const d = new Uint8Array(bw * bh).fill(255);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) if ((this.bits[y * w + x]! & WAS_SOLID) === 0) d[Math.floor(y / B) * bw + Math.floor(x / B)] = 0;
    }
    const near = (i: number, j: number): void => {
      if (d[j]! + 1 < d[i]!) d[i] = d[j]! + 1;
    };
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const i = y * bw + x;
        if (x > 0) near(i, i - 1);
        if (y > 0) near(i, i - bw);
      }
    }
    for (let y = bh - 1; y >= 0; y--) {
      for (let x = bw - 1; x >= 0; x--) {
        const i = y * bw + x;
        if (x < bw - 1) near(i, i + 1);
        if (y < bh - 1) near(i, i + bw);
      }
    }
    const far = DEEP / (B * CELL);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[Math.floor(y / B) * bw + Math.floor(x / B)]! > far) this.bits[y * w + x] = this.bits[y * w + x]! | VERY_DEEP;
      }
    }
  }

  /** Works out COVERED down one column. Returns the first row that did not change after y1. */
  private cover(x: number, y0: number, y1: number): number {
    const { w, h, mat } = this.t;
    const bits = this.bits;
    let on = y0 > 0 && (bits[(y0 - 1) * w + x]! & COVERED) !== 0;
    let y = y0;
    for (; y < h; y++) {
      const i = y * w + x;
      const b = bits[i]!;
      if (mat[i] !== 0) on = true;
      else if ((b & WAS_SOLID) === 0) on = false;
      const v = on ? b | COVERED : b & ~COVERED;
      if (y >= y1 && v === b) break;
      bits[i] = v;
    }
    return y;
  }

  private markShown(x0: number, y0: number, x1: number, y1: number): void {
    const w = this.t.w;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) if (this.wallAt(y * w + x)) this.shows[(y >> 6) * this.bw + (x >> 6)] = 1;
    }
  }

  /** True if the back wall shows in this cell (index y * w + x). */
  wallAt(i: number): boolean {
    const b = this.bits[i]!;
    return this.t.mat[i] === 0 && (b & WAS_SOLID) !== 0 && (b & (COVERED | VERY_DEEP)) !== 0;
  }

  /**
   * After a hole: takes in the changed cells (x1, y1 not included). `gone` is called for each cell that
   * has just turned to air. Afterwards this.x0 ... this.y1 is what has to be drawn again.
   */
  update(x0: number, y0: number, x1: number, y1: number, gone?: (cx: number, cy: number) => void): void {
    const { w, mat } = this.t;
    const bits = this.bits;
    let low = y1;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * w + x;
        const was = (bits[i]! & KNOWN) !== 0;
        if (was === (mat[i] !== 0)) continue;
        if (was && gone) gone(x, y);
        bits[i] = bits[i]! ^ KNOWN;
      }
    }
    for (let x = x0; x < x1; x++) low = Math.max(low, this.cover(x, y0, y1));
    this.x0 = x0;
    this.y0 = y0;
    this.x1 = x1;
    this.y1 = low;
    this.markShown(x0, y0, x1, low);
  }

  /**
   * How strongly the back wall shows, 0 to 255, for a rectangle of cells, into every fourth byte of
   * `out` (the opacity of a picture). Runs on a little way under the ground's edge, so no sky shines
   * through between the two, and fades softly from wall to sky. Returns false if there is none.
   */
  alpha(x0: number, y0: number, w: number, h: number, out: Uint8ClampedArray): boolean {
    const R = SOFT;
    const W = w + 2 * R;
    const H = h + 2 * R;
    if (wall.length < W * H) {
      wall = new Uint16Array(W * H);
      open = new Uint16Array(W * H);
    }
    const t = this.t;
    let any = false;
    // Two running sums, along rows and then down columns: wall cells, and all dug-out cells.
    for (let y = 0; y < H; y++) {
      const cy = y0 + y - R;
      const row = y * W;
      let sw = 0;
      let so = 0;
      if (cy < 0 || cy >= t.h) {
        wall.fill(0, row, row + W);
        open.fill(0, row, row + W);
        continue;
      }
      const at = cy * t.w;
      const lo = x0 - R;
      for (let x = -R; x < W; x++) {
        const add = lo + x + R;
        if (add >= 0 && add < t.w && x + R < W) {
          const i = at + add;
          if (t.mat[i] === 0 && (this.bits[i]! & WAS_SOLID) !== 0) {
            so++;
            if (this.wallAt(i)) sw++;
          }
        }
        const drop = lo + x - R - 1;
        if (drop >= lo && drop >= 0 && drop < t.w) {
          const i = at + drop;
          if (t.mat[i] === 0 && (this.bits[i]! & WAS_SOLID) !== 0) {
            so--;
            if (this.wallAt(i)) sw--;
          }
        }
        if (x < 0) continue;
        wall[row + x] = sw;
        open[row + x] = so;
        if (sw > 0) any = true;
      }
    }
    if (!any) {
      for (let i = 0; i < w * h; i++) out[i * 4 + 3] = 0;
      return false;
    }
    for (let x = 0; x < w; x++) {
      const cx = x0 + x;
      let sw = 0;
      let so = 0;
      for (let y = 0; y < 2 * R; y++) {
        sw += wall[y * W + x + R]!;
        so += open[y * W + x + R]!;
      }
      for (let y = 0; y < h; y++) {
        sw += wall[(y + 2 * R) * W + x + R]!;
        so += open[(y + 2 * R) * W + x + R]!;
        const cy = y0 + y;
        let a = 0;
        if (so > 0 && cx >= 0 && cx < t.w && cy >= 0 && cy < t.h) {
          const i = cy * t.w + cx;
          // Air that was never ground is always sky.
          if (t.mat[i] !== 0 || (this.bits[i]! & WAS_SOLID) !== 0) a = (sw / so) * 255;
        }
        out[(y * w + x) * 4 + 3] = a;
        sw -= wall[y * W + x + R]!;
        so -= open[y * W + x + R]!;
      }
    }
    return true;
  }
}

let wall = new Uint16Array(0);
let open = new Uint16Array(0);
