// The cargo opens the old tunnel from far off, where it takes Customs long to hit; then in without a stop, up the ramp and out.
export function* play(me) {
  yield* me.driveTo(900);
  yield* me.shootAt({ x: 1520, y: 800 }, { shots: 1, angle: 20 });
  yield* me.shootAt({ x: 1550, y: 790 }, { shots: 1, angle: 20 });
  if (!me.see().clear(1440, 800, 1600, 800)) yield* me.shootAt({ x: 1550, y: 800 }, { shots: 1, angle: 20 });
  me.hold('right');
  for (let i = 0; i < 100 && me.see().me.x < 2900; i++) { yield* me.wait(0.5); if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(1); } }
  me.release();
}
