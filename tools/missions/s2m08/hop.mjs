// As with one gun, and a jump on the spot below the cog, once the road there is clear.
export function* play(me) {
  yield* me.shootAt('mine1', { shots: 4, secs: 15 });
  yield* me.driveTo(1130, { secs: 6, near: 40 });
  yield* me.shootAt('mine2', { shots: 4, secs: 15 });
  yield* me.driveTo(1200, { secs: 3, near: 30, hops: false });
  me.hold('brace');
  yield* me.shootAt('Left Eye', { shots: 9, secs: 30, angle: 55 });
  me.release();
  yield* me.driveTo(1560, { secs: 6, near: 40 });
  yield* me.shootAt('mine3', { shots: 4, secs: 15 });
  yield* me.driveTo(2060, { secs: 6, near: 40 });
  yield* me.shootAt('mine4', { shots: 4, secs: 15 });
  yield* me.driveTo(2150, { secs: 6, near: 16, hops: false });
  yield* me.hop(100);
  yield* me.wait(1.2);
  me.hold('brace');
  yield* me.shootAt('Right Eye', { shots: 9, secs: 30, angle: 55 });
  me.release();
  yield* me.driveTo(3540, { secs: 20 });
}
