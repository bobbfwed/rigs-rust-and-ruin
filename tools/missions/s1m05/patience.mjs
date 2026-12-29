// With the rig as it is: up to the edge of the hollow, then one shell after the other, each better than the last.
export function* play(me) {
  yield* me.driveTo(1560);
  yield* me.shootAt('Duck', { shots: 20, secs: 60 });
}
