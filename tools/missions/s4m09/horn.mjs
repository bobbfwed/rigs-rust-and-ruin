// The boom ends in a horn that stands up, and the whole goes as far over the edge as its weight allows: that is where the cog hangs.
export const build = (b) => {
  b.beam(2, 2, 8, 3, 'steel'); b.beam(2, -2, 8, 3); b.beam(8, 3, 15, 3, 'steel'); b.beam(15, 3, 22, 3, 'steel'); b.beam(22, 3, 29, 3, 'steel');
  b.beam(2, -2, 5, -10, 'steel'); b.beam(8, 3, 5, -10, 'steel'); b.beam(-2, -2, 5, -10, 'steel');
  b.beam(5, -10, 15, 3, 'cable'); b.beam(5, -10, 22, 3, 'cable'); b.beam(5, -10, 29, 3, 'cable');
  b.beam(-2, 2, -9, 3, 'steel'); b.beam(-2, -2, -9, 3, 'steel'); b.beam(5, -10, -9, 3, 'cable'); b.beam(-9, 3, -16, 3, 'steel'); b.beam(5, -10, -16, 3, 'cable');
  b.beam(-16, 3, -16, -2, 'stone'); b.beam(-16, -2, -12, -2, 'stone'); b.beam(-12, -2, -16, 3, 'stone'); b.beam(-12, -2, -9, 3, 'stone');
  b.beam(29, 3, 30, -3, 'steel'); b.beam(30, -3, 22, 3); b.beam(5, -10, 30, -3, 'cable');
  b.beam(-16, -2, -14, -7, 'stone'); b.beam(-12, -2, -14, -7, 'stone');
  b.part(8, 3, 'wheel'); b.part(-16, 3, 'wheel');
  b.part(29, 3, 'cannon', 140);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1380 || v.me.vx < -5, 20);
  me.release();
  yield* me.until((v) => Math.abs(v.me.vx) < 12, 3);
  // By eye over the barrel. The deep lamp at full power, the low one with a weak shot that drops on it; after a miss a little more or less.
  for (const [id, x, y, flat] of [['lamp1', 1220, 940, true], ['lamp2', 1400, 1085, false]]) {
    let off = 0;
    for (let i = 0; i < 12 && !me.see().gone(id); i++) {
      const v = me.see(), dx = v.me.right - x, dy = y - v.me.bottom + 6;
      const a = flat ? 180 + (Math.atan2(dy, dx) * 180) / Math.PI + off : 185, t = Math.tan(((a - 180) * Math.PI) / 180);
      const p = flat ? 100 : (Math.sqrt((360 * dx * dx * (1 + t * t)) / (2 * Math.max(20, dy - dx * t))) / 840) * 100 + off;
      me.aim(a, p);
      yield* me.until((w) => w.me.ready >= 1, 5);
      yield* me.wait(0.3);
      yield* me.tap('fire', 0.1);
      yield* me.wait(1.5);
      const s = me.see().shots.slice(-1)[0];
      // (What comes down above the cave has struck the edge: steeper, or further.)
      if (s && s.hit !== id) off += s.y < 830 ? 2 : s.x < x - 30 ? (flat ? 2 : -2) : s.x > x + 30 ? (flat ? -2 : 2) : 0;
    }
  }
}
