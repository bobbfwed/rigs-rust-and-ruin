// The camera: where the picture looks and how large. Works in CSS pixels; the renderer multiplies by
// the pixel ratio. All moves are smooth: `x, y, k` glide toward `tx, ty, tk`.

import { clamp } from './util';

/** The largest zoom of the view of a whole map (`overview`): a small map shall not look like a close-up. */
const WHOLE_K = 1.2;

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

  // --- the whole map first, and then slowly to the target ---

  /** The picture shows the whole map and does not glide by itself. Whoever began it moves it with `lead`, or lets it go with `release`. */
  held = false;
  /** How far it has been led: 0 while it still stands. */
  led = 0;
  /** Set by the renderer: the ground for the whole way is drawn, so nothing has to be made while the picture moves. */
  ready = false;
  private overY0 = 0;
  private overY1 = 0;
  private ox = 0;
  private oy = 0;
  private ok = 1;
  /** The next `snap` belongs to the target; and whether somebody still leads. */
  private opening = false;
  private lively = false;

  /** Shows the whole width of the map, and of its height what lies between y0 and y1. The target may be set afterwards. */
  overview(y0: number, y1: number): void {
    if (!(this.bx1 - this.bx0 < Infinity)) return;
    this.overY0 = y0;
    this.overY1 = y1;
    this.held = this.opening = this.lively = true;
    this.led = 0;
    this.ready = false;
    this.stand();
  }

  /** Where the overview is: worked out anew for every picture, for the panels may still change. */
  private stand(): void {
    const wide = Math.max(20, this.w - this.padL - this.padR), high = Math.max(20, this.h - this.padT - this.padB);
    const k = Math.min(WHOLE_K, wide / (this.bx1 - this.bx0), high / Math.max(1, this.overY1 - this.overY0));
    this.ok = k;
    this.ox = (this.bx0 + this.bx1) / 2 - (this.padL - this.padR) / 2 / k;
    // Below the map there is nothing to see: that much at most as a panel covers.
    this.oy = Math.min((this.overY0 + this.overY1) / 2 - (this.padT - this.padB) / 2 / k, this.by1 + this.padB / k - this.h / 2 / k);
    this.x = this.ox;
    this.y = this.oy;
    this.k = k;
    this.place();
  }

  /** Moves a held picture: `u` is the time that has passed, 0 to 1 of all of it. It starts and stops softly. To be called for every picture. */
  lead(u: number): void {
    if (!this.held) return;
    this.lively = true;
    this.led = clamp(u, 0, 1);
    if (this.led === 0) { this.stand(); return; }
    if (this.led === 1) { this.x = this.tx; this.y = this.ty; this.k = this.tk; this.place(); return; }
    const s = this.led * this.led * this.led * (this.led * (this.led * 6 - 15) + 10);
    this.k = this.ok * Math.exp(Math.log(this.tk / this.ok) * s);
    const w = this.wayBack(this.k, 1 - s);
    this.x = this.tx + (this.ox - this.tx) * w;
    this.y = this.ty + (this.oy - this.ty) * w;
    this.place();
  }

  /** How much of the way still lies ahead at zoom k: so that it is a zoom about one point, which the eye follows easily. */
  private wayBack(k: number, else_: number): number {
    const d = 1 / this.ok - 1 / this.tk;
    return Math.abs(d) * this.tk < 0.05 ? else_ : (1 / k - 1 / this.tk) / d;
  }

  /** The part of the world in the picture when a led picture comes past zoom k. */
  passing(k: number, out: { x0: number; y0: number; x1: number; y1: number }): void {
    const w = this.wayBack(k, 0), x = this.tx + (this.ox - this.tx) * w, y = this.ty + (this.oy - this.ty) * w;
    out.x0 = x - this.w / 2 / k; out.x1 = x + this.w / 2 / k;
    out.y0 = y - this.h / 2 / k; out.y1 = y + this.h / 2 / k;
  }

  /** From here on it glides to its target by itself, as always. */
  release(): void {
    this.held = this.opening = false;
    this.led = 0;
  }

  /** Jumps to the target without gliding. (An overview that has just begun stays: the jump is part of setting its target.) */
  snap(): void {
    if (this.held && this.opening) { this.opening = false; this.stand(); return; }
    this.release();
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
    // (Nobody leads it any more: another part of the page has taken over.)
    if (this.held && !this.lively) this.release();
    this.lively = false;
    if (this.held) { this.shake = 0; this.place(); return; }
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
