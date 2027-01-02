// Three guns at the tip, cables from a tall mast to hold them, and a heap of stone behind: three rounds are enough. (Made for the clock. A cliff: two guns are too slow.)
export const build = (b) => {
  b.beam(2, 2, 8, 3, 'steel'); b.beam(2, -2, 8, 3, 'steel'); b.beam(8, 3, 15, 3, 'steel'); b.beam(15, 3, 21, 3, 'steel'); b.beam(21, 3, 25, 3, 'steel'); b.beam(25, 3, 29, 3, 'steel');
  b.beam(2, -2, 5, -12); b.beam(8, 3, 5, -12, 'steel'); b.beam(-2, -2, 5, -12);
  b.beam(5, -12, 15, 3, 'cable'); b.beam(5, -12, 21, 3, 'cable'); b.beam(5, -12, 25, 3, 'cable'); b.beam(5, -12, 29, 3, 'cable');
  b.beam(-2, 2, -9, 3); b.beam(-2, -2, -9, 3); b.beam(5, -12, -9, 3, 'cable'); b.beam(-9, 3, -16, 3); b.beam(5, -12, -16, 3, 'cable');
  b.beam(-16, 3, -16, -2, 'stone'); b.beam(-16, -2, -12, -2, 'stone'); b.beam(-12, -2, -16, 3, 'stone'); b.beam(-12, -2, -9, 3, 'stone');
  b.beam(-16, -2, -14, -7, 'stone'); b.beam(-12, -2, -14, -7, 'stone');
  b.part(8, 3, 'wheel'); b.part(-16, 3, 'wheel');
  b.part(29, 3, 'cannon', 210); b.part(25, 3, 'cannon', 210); b.part(21, 3, 'cannon', 210);
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1370 || v.me.vx < -5, 20);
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
