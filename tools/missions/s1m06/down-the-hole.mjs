// Above as long as that is safe, then down through the second hole, through the ditch, and over the last mine.
function* over(me, from, to) {
  yield* me.until((v) => v.me.x > from, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.onGround && v.me.x > to, 4);
}
export function* play(me) {
  me.hold('right');
  yield* over(me, 205, 590);
  yield* over(me, 685, 1060);
  yield* me.until((v) => v.me.onGround && v.me.x > 2170, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 2760, 25);
  me.release();
}
