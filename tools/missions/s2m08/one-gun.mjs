// With the gun it came with, always ahead: a shell for every mine, and each Eye shut from where it cannot reach, before the friend gets there.
export function* play(me) {
  yield* me.shootAt('mine1', { shots: 4, secs: 15 });
  yield* me.driveTo(1110, { secs: 6, near: 40 });
  yield* me.shootAt('mine2', { shots: 4, secs: 15 });
  yield* me.driveTo(1190, { secs: 5, near: 30, hops: false });
  yield* me.shootAt('Left Eye', { shots: 9, secs: 30, angle: 55 });
  yield* me.driveTo(1760, { secs: 6, near: 40 });
  yield* me.shootAt('mine3', { shots: 5, secs: 15 });
  yield* me.driveTo(2110, { secs: 6, near: 30, hops: false });
  yield* me.shootAt('Right Eye', { shots: 9, secs: 30, angle: 55 });
  yield* me.driveTo(3540, { secs: 20 });
}
