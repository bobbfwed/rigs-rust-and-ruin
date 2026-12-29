// The lamps before the Duck: once it is gone, there is no time left for them.
export function* play(me) {
  yield* me.driveTo(1050);
  yield* me.shootAt('lamp1', { shots: 5, secs: 25 });
  yield* me.shootAt('lamp2', { shots: 5, secs: 25 });
  yield* me.shootAt('Duck', { shots: 20, secs: 60 });
}
