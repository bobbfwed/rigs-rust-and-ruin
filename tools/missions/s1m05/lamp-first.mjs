// The lamp first, over the head of the foe, then the foe. Plate already keeps the worst away.
export function* play(me) {
  yield* me.driveTo(1300);
  yield* me.shootAt('lamp1', { shots: 5, secs: 25 });
  yield* me.shootAt('Duck', { shots: 20, secs: 60 });
}
