// Along the jetty with the rig as it is: a full hop to the piece in the middle, a rest there while the water comes, and another one to the shore.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 3190, 34);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3710, 4);
  me.release('right');
  yield* me.driveTo(3705, { secs: 4, hops: false, near: 25 });
  yield* me.until((v) => v.me.fuel >= 100, 9);
  me.hold('right');
  yield* me.until((v) => v.me.x > 3830, 5);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4550, 20);
  me.release();
}
