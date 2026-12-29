// A short boom of timber takes one mine, the Core and the plates bear two, and over the others one hops.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(0, -5, -2, -4); m.cut(-2, -4, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.beam(4, 3, 9, 3); b.beam(4, -1, 9, 3);
};
export function* play(me) {
  const over = function* (x) {
    yield* me.driveTo(x - 290, { secs: 12, hops: false });
    yield* me.until((v) => v.me.fuel > 105, 10);
    me.hold('right');
    yield* me.hop(100);
    yield* me.until((v) => v.me.onGround && v.me.x > x, 3);
  };
  yield* over(640); me.hold('right'); yield* me.until((v) => v.me.x > 1890, 25); yield* over(2200);
  me.hold('right');
  yield* me.until((v) => v.me.x > 2850, 25);
  me.release();
}
