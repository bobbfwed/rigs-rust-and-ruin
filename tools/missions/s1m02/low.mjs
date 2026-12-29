// Not charged all the way, and let go right at the brink: low over the first gap, through the cog in it.
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 975, 20);
  yield* me.hop(80);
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
