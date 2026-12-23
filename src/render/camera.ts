// The camera: where the picture looks and how large. Works in CSS pixels; the renderer multiplies by
// the pixel ratio. All moves are smooth: `x, y, k` glide toward `tx, ty, tk`.

import { clamp } from './util';

export class Camera {
  /** World point in the middle of the picture, and CSS pixels per world unit. */
  x = 0;
  y = 0;
  k = 1;
  tx = 0;
  ty = 0;
  tk = 1;
  /** Size of the picture in CSS pixels. */
  w = 1;
  h = 1;
  /** World coordinates of the picture's top left corner, shake included. Set by `update`. */
  left = 0;
  top = 0;
  /** Space taken by panels at each side (CSS pixels): `fit` keeps the points clear of it. */
  padL = 0;
  padT = 0;
  padR = 0;
  padB = 0;
  /** How quickly the camera glides: the share of the way it covers per second is 1 - e^-speed. */
  speed = 4.5;
  /** 0 switches shaking off (for players who prefer less motion). */
  shakeScale = 1;
  shake = 0;

  private bx0 = -Infinity;
  private by0 = -Infinity;
  private bx1 = Infinity;
  private by1 = Infinity;
  private kMin = 0.02;
  private kMax = 12;
  private clock = 0;

  setView(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.limitTarget();
    this.place();
  }

  /** World area the camera may show, and the largest zoom. The smallest zoom shows the whole width. */
  setBounds(x0: number, y0: number, x1: number, y1: number, kMax = 12): void {
    this.bx0 = x0;
    this.by0 = y0;
    this.bx1 = x1;
    this.by1 = y1;
    this.kMax = kMax;
    this.limitTarget();
  }

  /** The smallest zoom shows the whole width of the map. Above a wide, low map there is just more sky. */
  get wideK(): number {
    if (!(this.bx1 - this.bx0 < Infinity)) return this.kMin;
    return Math.max(this.kMin, Math.min(this.kMax, this.w / (this.bx1 - this.bx0)));
  }

  private limitTarget(): void {
    this.tk = clamp(this.tk, this.wideK, this.kMax);
    const hw = this.w / 2 / this.tk;
    const hh = this.h / 2 / this.tk;
    if (this.bx1 - this.bx0 < Infinity) {
      // What lies under a panel may be past the edge, so that all of the map can be seen between the panels.
      const x0 = this.bx0 - this.padL / this.tk;
      const x1 = this.bx1 + this.padR / this.tk;
      const y0 = this.by0 - this.padT / this.tk;
      const y1 = this.by1 + this.padB / this.tk;
      this.tx = x1 - x0 <= 2 * hw ? (x0 + x1) / 2 : clamp(this.tx, x0 + hw, x1 - hw);
      // If the map is lower than the picture, its bottom edge sits at the bottom of the picture.
      this.ty = y1 - y0 <= 2 * hh ? y1 - hh : clamp(this.ty, y0 + hh, y1 - hh);
    }
  }

  lookAt(x: number, y: number, k = this.tk): void {
    this.tk = k;
    this.tx = x;
    this.ty = y;
    this.limitTarget();
  }

  /** Aims at a box so that it fits inside the picture, clear of the panels. */
  fitBox(x0: number, y0: number, x1: number, y1: number, margin = 60, kMax = this.kMax): void {
    const w = Math.max(20, this.w - this.padL - this.padR);
    const h = Math.max(20, this.h - this.padT - this.padB);
    const k = Math.min(kMax, w / Math.max(1, x1 - x0 + 2 * margin), h / Math.max(1, y1 - y0 + 2 * margin));
    this.tk = clamp(k, this.wideK, this.kMax);
    this.tx = (x0 + x1) / 2 - (this.padL - this.padR) / 2 / this.tk;
    this.ty = (y0 + y1) / 2 - (this.padT - this.padB) / 2 / this.tk;
    this.limitTarget();
  }

  /** The same for the first `n` points of two lists. */
  fit(xs: ArrayLike<number>, ys: ArrayLike<number>, n: number, margin = 60, kMax = this.kMax): void {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = xs[i]!;
      const y = ys[i]!;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x1 >= x0) this.fitBox(x0, y0, x1, y1, margin, kMax);
  }

  /** Dragging: the world follows the finger at once. */
  panBy(dxPx: number, dyPx: number): void {
    this.tx -= dxPx / this.k;
    this.ty -= dyPx / this.k;
    this.limitTarget();
    this.x = this.tx;
    this.y = this.ty;
    this.place();
  }

  /** Zooms by a factor; the world point under (px, py) stays under it. */
  zoomAt(factor: number, px: number, py: number): void {
    const wx = this.tx + (px - this.w / 2) / this.tk;
    const wy = this.ty + (py - this.h / 2) / this.tk;
    this.tk = clamp(this.tk * factor, this.wideK, this.kMax);
    this.tx = wx - (px - this.w / 2) / this.tk;
    this.ty = wy - (py - this.h / 2) / this.tk;
    this.limitTarget();
  }

  /** Jumps to the target without gliding. */
  snap(): void {
    this.x = this.tx;
    this.y = this.ty;
    this.k = this.tk;
    this.place();
  }

  /** A jolt from something at a place: `strength` is in CSS pixels right at it, less from afar. */
  jolt(strength: number, x: number, y: number): void {
    const dx = (x - this.x) * this.k;
    const dy = (y - this.y) * this.k;
    const far = Math.sqrt(dx * dx + dy * dy) / Math.max(this.w, this.h);
    const s = strength * this.shakeScale * Math.max(0.15, 1 - far);
    this.shake = Math.min(16, Math.max(this.shake, s));
  }

  update(dt: number): void {
    this.clock += dt;
    const f = 1 - Math.exp(-this.speed * dt);
    // The zoom glides in proportion, or zooming in would race at the end.
    this.k *= Math.exp(Math.log(this.tk / this.k) * f);
    if (Math.abs(this.k / this.tk - 1) < 1e-4) this.k = this.tk;
    this.x += (this.tx - this.x) * f;
    this.y += (this.ty - this.y) * f;
    this.shake *= Math.exp(-6 * dt);
    if (this.shake < 0.05) this.shake = 0;
    this.place();
  }

  private place(): void {
    const s = this.shake / this.k;
    const t = this.clock;
    this.left = this.x - this.w / 2 / this.k + s * Math.sin(t * 71);
    this.top = this.y - this.h / 2 / this.k + s * Math.sin(t * 83 + 1.3);
  }

  toScreenX(x: number): number {
    return (x - this.left) * this.k;
  }
  toScreenY(y: number): number {
    return (y - this.top) * this.k;
  }
  toWorldX(px: number): number {
    return this.left + px / this.k;
  }
  toWorldY(py: number): number {
    return this.top + py / this.k;
  }
  /** True if a box in world units is at least partly in the picture. */
  sees(x0: number, y0: number, x1: number, y1: number): boolean {
    return x1 > this.left && x0 < this.left + this.w / this.k && y1 > this.top && y0 < this.top + this.h / this.k;
  }
}
