// The upper road, a rest before its end, and a full hop off it: through the cog high above the flag, and back.
function* over(me, from, to) {
  me.hold('right');
  yield* me.until((v) => v.me.x > from, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.onGround && v.me.x > to, 4);
}
export function* play(me) {
  yield* over(me, 205, 590);
  yield* over(me, 685, 1060);
  yield* over(me, 1485, 1880);
  me.release();
  yield* over(me, 2110, 2440);
  me.release();
  yield* me.driveTo(2520, { secs: 6, near: 25 });
  yield* me.until((v) => v.me.fuel >= 105, 14);
  yield* over(me, 2525, 2800);
  me.release();
  yield* me.driveTo(2930, { secs: 10 });
}
