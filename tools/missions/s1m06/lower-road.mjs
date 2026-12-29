// Down at the foot of the quay for the cog there, then among the mines: a hop over each of the three that lie there, and none where others hang.
function* over(me, x) {
  yield* me.until((v) => v.me.onGround && v.me.x > x - 270, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.onGround && v.me.x > x, 4);
}
export function* play(me) {
  yield* me.driveTo(400);
  me.hold('right'); yield* me.until((v) => v.me.x > 425, 3); me.release();
  yield* me.until((v) => v.me.y > 820 && v.me.onGround, 4);
  if (!me.see().gone('cog1')) yield* me.driveTo(500, { secs: 5 });
  me.hold('right');
  for (const x of [880, 1540, 2440]) yield* over(me, x);
  yield* me.until((v) => v.me.x > 2760, 25);
  me.release();
}
