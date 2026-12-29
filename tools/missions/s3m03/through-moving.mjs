// The cargo opens the old tunnel: a volley, a few steps while it loads, because the answer comes down where one stood; a second one, and in.
export function* play(me) {
  yield* me.driveTo(880);
  yield* me.shootAt({ x: 1520, y: 800 }, { shots: 1, angle: 20 });
  yield* me.driveTo(1080, { hops: false });
  yield* me.wait(1.2);
  yield* me.driveTo(900, { hops: false });
  yield* me.wait(0.8);
  yield* me.driveTo(1060, { hops: false });
  yield* me.shootAt({ x: 1550, y: 790 }, { shots: 1, angle: 20 });
  me.hold('right');
  for (let i = 0; i < 100 && me.see().me.x < 2900; i++) { yield* me.wait(0.5); if (me.see().me.stuck) { yield* me.hop(100); yield* me.wait(1); } }
  me.release();
}
