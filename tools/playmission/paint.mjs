// A small painter without any library: lines, discs, boxes and letters into a buffer of colours, and that into a PNG.

import { deflateSync } from 'node:zlib';

// Letters of 5 x 7 points, a row after the other, five bits each.
const FONT = {
  A: 'EHHVHHH', B: 'UHHUHHU', C: 'EHGGGHE', D: 'UHHHHHU', E: 'VGGUGGV', F: 'VGGUGGG', G: 'EHGNHHF', H: 'HHHVHHH', I: 'E44444E', J: '71111HE', K: 'HIKOKIH', L: 'GGGGGGV', M: 'HRLLHHH', N: 'HHPLJHH', O: 'EHHHHHE',
  P: 'UHHUGGG', Q: 'EHHHLID', R: 'UHHUKIH', S: 'FGGE11U', T: 'V444444', U: 'HHHHHHE', V: 'HHHHHA4', W: 'HHHLLLA', X: 'HHA4AHH', Y: 'HHHA444', Z: 'V1248GV', 0: 'EHJLPHE', 1: '4C4444E', 2: 'EH1248V', 3: 'V2421HE', 4: '26AIV22',
  5: 'VGU11HE', 6: '68GUHHE', 7: 'V124888', 8: 'EHHEHHE', 9: 'EHHF12C', '.': '00000CC', ',': '0000C48', ':': '0CC0CC0', ';': '0CC0C48', '-': '000V000', '+': '044V440', '/': '01248G0', '(': '2488842', ')': '8422248', '%': 'OP248J3', '=': '00V0V00', '!': '4444404', '?': 'EH12404',
  "'": 'C480000', '<': '248G842', '>': '8421248', '*': '04LELL4', '#': 'AAVAVAA', _: '000000V', a: '00E1FHF', b: 'GGMPHHU', c: '00EGGHE', d: '11DJHHF', e: '00EHVGE', f: '698S888', g: '0FHHF1E', h: 'GGMPHHH', i: '40C444E', j: '20622IC', k: 'GGIKOKI', l: 'C44444E',
  m: '00QLLHH', n: '00MPHHH', o: '00EHHHE', p: '00UHUGG', q: '00DJF11', r: '00MPGGG', s: '00EGE1U', t: '88S8896', u: '00HHHJD', v: '00HHHA4', w: '00HHLLA', x: '00HA4AH', y: '00HHF1E', z: '00V248V', ' ': '0000000',
};
const BITS = '0123456789ABCDEFGHIJKLMNOPQRSTUV';
const GLYPHS = new Map(Object.entries(FONT).map(([k, rows]) => [k, [...rows].map((r) => BITS.indexOf(r))]));

export const rgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

export class Paint {
  constructor(w, h, color = '#ffffff') {
    this.w = Math.round(w); this.h = Math.round(h);
    this.px = new Uint8Array(this.w * this.h * 3);
    /** Nothing is drawn outside this. */
    this.clip = [0, 0, this.w, this.h];
    this.box(0, 0, this.w, this.h, color);
  }
  dot(x, y, c, a) {
    if (a <= 0) return;
    const i = (y * this.w + x) * 3, p = this.px;
    if (a >= 1) { p[i] = c[0]; p[i + 1] = c[1]; p[i + 2] = c[2]; return; }
    p[i] += (c[0] - p[i]) * a; p[i + 1] += (c[1] - p[i + 1]) * a; p[i + 2] += (c[2] - p[i + 2]) * a;
  }
  /** Every point of a rectangle for which `cover` is above 0. */
  each(x0, y0, x1, y1, c, a, cover) {
    const [l, t, r, b] = this.clip, col = typeof c === 'string' ? rgb(c) : c;
    const ex = Math.min(r - 1, Math.ceil(x1)), ey = Math.min(b - 1, Math.ceil(y1));
    for (let y = Math.max(t, Math.floor(y0)); y <= ey; y++) for (let x = Math.max(l, Math.floor(x0)); x <= ex; x++) { const q = cover(x + 0.5, y + 0.5); if (q > 0) this.dot(x, y, col, Math.min(1, q) * a); }
  }
  box(x, y, w, h, c, a = 1) { this.each(x, y, x + w - 1, y + h - 1, c, a, () => 1); }
  frame(x, y, w, h, c, thick = 1, a = 1) { this.box(x, y, w, thick, c, a); this.box(x, y + h - thick, w, thick, c, a); this.box(x, y + thick, thick, h - 2 * thick, c, a); this.box(x + w - thick, y + thick, thick, h - 2 * thick, c, a); }
  line(x0, y0, x1, y1, thick, c, a = 1) {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy, half = Math.max(0.5, thick / 2), m = half + 1;
    // (Long ones in pieces, so that no huge box is looked through.)
    const n = Math.max(1, Math.ceil(Math.min(Math.abs(dx), Math.abs(dy)) / 40)), [l, t, r, b] = this.clip;
    const col = typeof c === 'string' ? rgb(c) : c, seen = n > 1 ? new Set() : null;
    for (let i = 0; i < n; i++) {
      const ax = x0 + (dx * i) / n, ay = y0 + (dy * i) / n, bx = x0 + (dx * (i + 1)) / n, by = y0 + (dy * (i + 1)) / n;
      const ex = Math.min(r - 1, Math.ceil(Math.max(ax, bx) + m)), ey = Math.min(b - 1, Math.ceil(Math.max(ay, by) + m));
      for (let y = Math.max(t, Math.floor(Math.min(ay, by) - m)); y <= ey; y++) for (let x = Math.max(l, Math.floor(Math.min(ax, bx) - m)); x <= ex; x++) {
        const px = x + 0.5 - x0, py = y + 0.5 - y0, u = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0, q = half + 0.5 - Math.hypot(px - u * dx, py - u * dy);
        if (q <= 0) continue;
        if (seen) { const k = y * this.w + x; if (seen.has(k)) continue; seen.add(k); }
        this.dot(x, y, col, Math.min(1, q) * a);
      }
    }
  }
  dashes(x0, y0, x1, y1, thick, c, a = 1, on = 6, off = 5) {
    const l = Math.hypot(x1 - x0, y1 - y0);
    for (let d = 0; d < l; d += on + off) { const e = Math.min(l, d + on); this.line(x0 + ((x1 - x0) * d) / l, y0 + ((y1 - y0) * d) / l, x0 + ((x1 - x0) * e) / l, y0 + ((y1 - y0) * e) / l, thick, c, a); }
  }
  disc(x, y, r, c, a = 1) { this.each(x - r - 1, y - r - 1, x + r + 1, y + r + 1, c, a, (px, py) => r + 0.5 - Math.hypot(px - x, py - y)); }
  ring(x, y, r, thick, c, a = 1) { this.each(x - r - thick, y - r - thick, x + r + thick, y + r + thick, c, a, (px, py) => thick / 2 + 0.5 - Math.abs(Math.hypot(px - x, py - y) - r)); }
  /** A filled shape without dents; its corners in turns, x, y, x, y ... */
  shape(pts, c, a = 1) {
    const n = pts.length / 2, xs = pts.filter((_, i) => i % 2 === 0), ys = pts.filter((_, i) => i % 2 === 1);
    let area = 0;
    for (let i = 0; i < n; i++) area += xs[i] * ys[(i + 1) % n] - xs[(i + 1) % n] * ys[i];
    const s = area < 0 ? -1 : 1;
    this.each(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1, c, a, (px, py) => {
      let least = Infinity;
      for (let i = 0; i < n; i++) { const k = (i + 1) % n, ex = xs[k] - xs[i], ey = ys[k] - ys[i]; least = Math.min(least, (s * (ex * (py - ys[i]) - ey * (px - xs[i]))) / (Math.hypot(ex, ey) || 1)); }
      return least + 0.5;
    });
  }
  static width(text, size = 1) { return Math.max(0, text.length * 6 * size - size); }
  /** Words; x, y is the upper left corner of the first letter. `back`: a plate behind them. */
  text(x, y, text, c = '#111111', size = 1, back = null, a = 0.85) {
    const col = typeof c === 'string' ? rgb(c) : c;
    x = Math.round(x); y = Math.round(y);
    if (back) this.box(x - 2, y - 2, Paint.width(text, size) + 4, 7 * size + 4, back, a);
    for (const ch of text) {
      const g = GLYPHS.get(ch) ?? GLYPHS.get(ch.toUpperCase()) ?? GLYPHS.get('?');
      for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (g[r] & (16 >> q)) this.each(x + q * size, y + r * size, x + q * size + size - 1, y + r * size + size - 1, col, 1, () => 1);
      x += 6 * size;
    }
  }
  /** Words with their middle at x, kept inside the clip. */
  label(x, y, text, c, size, back, a) { const w = Paint.width(text, size), [l, , r] = this.clip; this.text(Math.max(l + 3, Math.min(r - w - 3, x - w / 2)), y, text, c, size, back, a); }

  png() {
    const { w, h, px } = this, raw = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) {
      const at = y * (w * 3 + 1);
      // (Each line as the difference to the one above: much smaller.)
      raw[at] = y > 0 ? 2 : 0;
      for (let i = 0; i < w * 3; i++) raw[at + 1 + i] = y > 0 ? px[y * w * 3 + i] - px[(y - 1) * w * 3 + i] : px[i];
    }
    const chunk = (type, data) => {
      const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), out = Buffer.alloc(body.length + 8);
      out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
      return out;
    };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
  }
}

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc(buf) { let c = 0xffffffff; for (const b of buf) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
