// A better engine and one tank more: both hops without a stop in between.
export const build = (b) => { b.tune('engine'); b.tune('engine'); b.part(-2, -4, 'tank'); };
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 3150, 34);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3710, 4);
  yield* me.until((v) => v.me.x > 3800, 5);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4550, 20);
  me.release();
}
