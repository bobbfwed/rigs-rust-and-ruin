// Along the jetty with the rig as it is: a full hop to the piece in the middle, a rest there while the water comes, and another one to the shore.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 2890, 30);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 3400, 4);
  me.release('right');
  yield* me.driveTo(3380, { secs: 4, hops: false, near: 20 });
  yield* me.until((v) => v.me.fuel >= 100, 12);
  me.hold('right');
  yield* me.until((v) => v.me.x > 3490, 5);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 4200, 20);
  me.release();
}
