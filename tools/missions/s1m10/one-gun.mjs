// The rig as it is. The needle has a waist of earth with cracks in it: shot through there, its head comes down. Then to the rim, and down at the other one.
export function* play(me) {
  yield* me.driveTo(900);
  for (let i = 0; i < 12 && !me.see().gone('Rock'); i++) {
    yield* me.shootAt({ x: 462, y: 712 }, { shots: 1, secs: 8 });
    yield* me.until((v) => v.gone('Rock') || (v.me.ready >= 1 && v.clear(462, 712, 700, 712)), 2);
  }
  yield* me.driveTo(2790, { secs: 25 });
  yield* me.shootAt('Hard Place', { shots: 20, secs: 60, angle: -25 });
}
