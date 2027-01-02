// A cliff: with the steel boom and never a stop it takes 16.8 seconds, every time. The two hops are charged on the move.
export const build = (b) => {
  b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(0, -5, -2, -4); m.cut(-2, -4, -4, -1); m.cut(-2, -4, -2, -2); m.cut(-2, -4, 0, -2); });
  b.beam(4, 3, 12, 3, 'steel'); b.beam(4, -1, 12, 3, 'steel');
};
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 1210 - 350, 8);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2200 - 320, 12);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2850, 12);
  me.release();
}
