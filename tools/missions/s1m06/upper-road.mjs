// The rig as it is, and the road above: a hop onto it, over its two holes and over its mine. Off its end one comes down at the flag.
function* over(me, from, to) {
  yield* me.until((v) => v.me.x > from, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.onGround && v.me.x > to, 4);
}
export function* play(me) {
  me.hold('right');
  yield* over(me, 205, 590);
  yield* over(me, 685, 1060);
  yield* over(me, 1485, 1880);
  yield* over(me, 2110, 2440);
  yield* me.until((v) => v.me.x > 2790, 25);
  me.release();
  yield* me.until((v) => v.me.y > 820, 4);
  yield* me.driveTo(2930);
}
