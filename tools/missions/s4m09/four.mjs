// Four guns on two stays of steel that hang on one joint and flop over the edge, and stone behind: one round for each lamp. (Made for the clock. A cliff: one gun is too slow.)
export const build = (b) => {
  const s = (...a) => b.beam(...a, 'stone');
  b.part(2, 2, 'wheel');
  s(-2, 2, -6, 2); s(-2, -2, -6, 2); s(-2, -2, -6, -2); s(-6, 2, -6, -2);
  s(-6, 2, -10, 2); s(-6, -2, -10, 2); s(-6, -2, -10, -2); s(-10, 2, -10, -2);
  b.part(-10, 2, 'wheel');
  b.beam(2, -2, 7, 1, 'steel'); b.beam(2, 2, 7, 1, 'steel');
  b.beam(7, 1, 22, 2, 'steel'); b.beam(7, 1, 22, 0, 'steel');
  b.beam(22, 2, 22, 0); b.beam(22, 2, 24, 2); b.beam(22, 0, 24, 0); b.beam(24, 2, 24, 0); b.beam(22, 0, 24, 2);
  for (const [x, y] of [[22, 2], [22, 0], [24, 2], [24, 0]]) b.part(x, y, 'cannon', 140);
};
export function* play(me) {
  me.aim(191, 90);
  yield* me.driveTo(1400, { hops: false, near: 25, secs: 6 });
  for (let i = 0; i < 12 && me.see().me.x < 1438; i++) { yield* me.tap('right', 0.2); yield* me.wait(0.3); }
  yield* me.until((v) => v.me.bottom > 830, 2);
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
