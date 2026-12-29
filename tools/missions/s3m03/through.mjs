// The cargo opens the old tunnel: two volleys for each end, and through. Nothing is bought.
export function* play(me) {
  yield* me.driveTo(1220);
  yield* me.shootAt({ x: 1530, y: 800 }, { shots: 1, angle: 24 });
  yield* me.shootAt({ x: 1590, y: 800 }, { shots: 1, angle: 24 });
  yield* me.driveTo(1700);
  yield* me.shootAt({ x: 2010, y: 800 }, { shots: 1, angle: 20 });
  yield* me.shootAt({ x: 2080, y: 800 }, { shots: 1, angle: 20 });
  yield* go(me, 2900);
}
function* go(me, x) {
  me.hold("right");
  for (let i = 0; i < 160 && me.see().me.x < x; i++) { yield* me.wait(0.5); if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(1); } }
  me.release();
}
