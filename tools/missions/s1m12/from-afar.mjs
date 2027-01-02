// The cannon that is there, from four places: each shot aimed past the lamp, and the wind brings it back.
export function* play(me) {
  yield* me.shootAt('lamp1', { shots: 6, secs: 20 });
  yield* me.driveTo(1450);
  yield* me.shootAt('lamp2', { shots: 5, secs: 20 });
  yield* me.driveTo(1780);
  yield* me.shootAt('lamp3', { shots: 8, secs: 25 });
  yield* me.driveTo(2450);
  yield* me.shootAt('lamp4', { shots: 8, secs: 30 });
}
