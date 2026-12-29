// Down among the mines: a hop over each of the three that lie there, and none over the ditch, where the fourth hangs.
function* over(me, x) {
  yield* me.until((v) => v.me.onGround && v.me.x > x - 265, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.onGround && v.me.x > x, 4);
}
export function* play(me) {
  me.hold('right');
  yield* me.until((v) => v.me.y > 800, 10);
  for (const x of [880, 1540, 2440]) yield* over(me, x);
  yield* me.until((v) => v.me.x > 2760, 25);
  me.release();
}
