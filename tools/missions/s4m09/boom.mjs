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
  b.part(29, 2, 'cannon', 210);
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
