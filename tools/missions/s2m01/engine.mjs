// The same run-up with a better engine: quicker up the hill and along the low road.
export const build = (b) => b.tune('engine');
export function* play(me) {
  me.hold('left');
  yield* me.until((v) => v.me.x < 620, 15);
  me.release();
  yield* me.wait(0.3);
  me.hold('right');
  yield* me.until((v) => v.me.vx > 20, 3);
  me.hold('up');
  yield* me.until((v) => v.me.x > 980, 10);
  me.release('up');
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
