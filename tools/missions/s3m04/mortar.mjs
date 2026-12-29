// One mortar, almost straight up from beside the mouth, shot after shot until the flak has nothing left.
export const build = (b) => { b.part(4, -1, 'mortar', 80); };
export function* play(me) {
  yield* me.driveTo(1430, { hops: false });
  yield* me.shootAt('Mole', { shots: 20, secs: 80, angle: 78 });
}
