// The cart as it is. Each gap with a full needle and a run-up; in between it waits, well before the brink.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 915, 20);
  yield* me.hop();
  yield* me.until((v) => v.me.onGround && v.me.x > 1300, 4);
  me.release("right");
  yield* me.driveTo(1400, { hops: false });
  yield* me.until((v) => v.me.fuel >= 150, 15);
  me.hold('right');
  yield* me.until((v) => v.me.x > 1475, 5);
  yield* me.hop();
  yield* me.until((v) => v.me.onGround && v.me.x > 1890, 4);
  yield* me.driveTo(2450, { secs: 25 });
}
