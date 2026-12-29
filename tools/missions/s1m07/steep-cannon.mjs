// The rig as it is: from behind the wall, high over it, one shell after the other.
export function* play(me) {
  yield* me.driveTo(1000);
  yield* me.shootAt('Neighbour', { shots: 30, secs: 85, lob: true });
}
