// The rig as it is: the fence first, at its thin foot, then the one behind it, from as far away as before.
export function* play(me) {
  yield* me.driveTo(1000);
  for (let i = 0; i < 9 && !me.see().clear(1060, 690, 1500, 690); i++) yield* me.shootAt({ x: 1192, y: 735 }, { shots: 1, secs: 6 });
  yield* me.shootAt('Neighbour', { shots: 20, secs: 60, angle: 12 });
}
