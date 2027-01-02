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
  b.part(29, 3, 'cannon', 210);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1380 || v.me.vx < -5, 20);
  me.release();
  yield* me.until((v) => Math.abs(v.me.vx) < 12, 3);
  // By eye, over the barrel at the lamp; after each shot a little up or down.
  const off = [0, 1.5, -1.5, 3, -3, 0, 2, -2];
  for (let i = 0; i < 24; i++) {
    const v = me.see(), a = 180 + (Math.atan2(940 - v.me.bottom + 6, v.me.right - 1220) * 180) / Math.PI + off[i % 8];
    me.aim(a, 100);
    yield* me.wait(0.5);
    yield* me.until((w) => w.me.ready >= 1, 5);
    yield* me.tap('fire', 0.1);
    yield* me.wait(0.4);
  }
}
