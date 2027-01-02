// A truss of steel far out over the edge, the gun at its tip looking back, and stone behind. Heavy, dear, and sure.
export const build = (b) => {
  // out
  b.beam(2, 2, 7, 3, 'steel'); b.beam(2, -2, 7, 3, 'steel'); b.beam(2, -2, 9, -4, 'steel'); b.beam(7, 3, 9, -4, 'steel');
  b.beam(7, 3, 15, 2, 'steel'); b.beam(9, -4, 15, 2, 'steel'); b.beam(9, -4, 18, -3, 'steel'); b.beam(15, 2, 18, -3, 'steel');
  b.beam(15, 2, 22, 2, 'steel'); b.beam(18, -3, 22, 2, 'steel'); b.beam(18, -3, 24, -1, 'steel'); b.beam(22, 2, 24, -1, 'steel'); b.beam(22, 2, 29, 2, 'steel'); b.beam(24, -1, 29, 2, 'steel');
  // behind
  b.beam(-2, 2, -9, 1, 'steel'); b.beam(-2, -2, -9, -4, 'steel'); b.beam(-2, -2, -9, 1, 'steel'); b.beam(-9, 1, -9, -4, 'steel');
  b.beam(-9, 1, -16, 3, 'steel'); b.beam(-9, -4, -16, 3, 'steel'); b.beam(-9, -4, -16, -4, 'steel'); b.beam(-16, 3, -16, -4, 'stone'); b.beam(-16, -4, -12, -8, 'stone'); b.beam(-9, -4, -12, -8, 'stone');
  b.part(7, 3, 'wheel'); b.part(-16, 3, 'wheel');
  b.part(29, 2, 'cannon', 140);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1370 || v.me.vx < -5, 20);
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
