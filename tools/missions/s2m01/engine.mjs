// The same leap with a better engine: faster along the road, and further.
export const build = (b) => b.tune('engine');
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 970, 15);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
