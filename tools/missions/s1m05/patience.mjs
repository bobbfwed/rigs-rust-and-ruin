// With the rig as it is: drive a little nearer, then one shell after the other, each better than the last.
export function* play(me) {
  yield* me.driveTo(1100);
  yield* me.shootAt('Duck', { shots: 20, secs: 55 });
}
