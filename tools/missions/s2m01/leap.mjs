// The whole road for a run-up, and one full hop from the brink.
export function* play(me) {
  me.hold('right');
  // (Charging takes 130 units of road.)
  yield* me.until((v) => v.me.x > 985, 15);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2540, 20);
  me.release();
}
