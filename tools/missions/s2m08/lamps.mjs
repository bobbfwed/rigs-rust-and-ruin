// As close-up, the swinging lamp from the stop before the second Eye, and the one on the roof at the end.
export const build = (b) => { b.part(-2, -4, 'scatter'); b.part(2, -4, 'scatter'); };
export function* play(me) {
  yield* me.shootAt('mine1', { shots: 4, secs: 15 });
  yield* me.driveTo(1110, { secs: 6, near: 40 });
  yield* me.shootAt('mine2', { shots: 4, secs: 15 });
  yield* me.driveTo(1530, { secs: 5, near: 30, hops: false });
  yield* me.shootAt('Left Eye', { shots: 16, secs: 40, angle: 62 });
  yield* me.driveTo(1760, { secs: 6, near: 40 });
  yield* me.shootAt('mine3', { shots: 5, secs: 15 });
  yield* me.driveTo(1950, { secs: 4, near: 40 });
  yield* me.shootAt('lamp1', { shots: 10, secs: 20 });
  yield* me.driveTo(2430, { secs: 6, near: 30, hops: false });
  yield* me.shootAt('Right Eye', { shots: 16, secs: 40, angle: 62 });
  yield* me.driveTo(3060, { secs: 8 });
  yield* me.shootAt('lamp2', { shots: 8, secs: 20 });
  yield* me.driveTo(3540, { secs: 20 });
}
