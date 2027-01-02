// The gun hangs on a rope: it is dragged along the road, goes over the edge first, and there it sees right into the cave. Its own kick swings it out. (Made for the money.)
export const build = (b) => {
  b.part(2, 2, 'wheel'); b.part(-2, 2, 'wheel');
  b.beam(2, 0, 16, 3, 'cable'); b.beam(16, 3, 29, 3, 'cable');
  b.part(29, 3, 'cannon', 210);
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
