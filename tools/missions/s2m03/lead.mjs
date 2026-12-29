// Up the ramp to its plateau is not needed: from below, aim ahead of it.
export function* play(me) {
  yield* me.driveTo(1240);
  yield* me.shootAt('Sentry', { shots: 25, secs: 75 });
}
