// Two cannons more, and everything from where the friend is safe: slow, and the storm is close behind at the end.
export const build = (b) => { b.part(-2, -4, 'cannon'); b.part(2, -4, 'cannon'); };
export function* play(me) {
  yield* me.shootAt('mine1', { shots: 4, secs: 15 });
  yield* me.driveTo(1110, { secs: 6, near: 40 });
  yield* me.shootAt('mine2', { shots: 4, secs: 15 });
  yield* me.driveTo(1190, { secs: 5, near: 30, hops: false });
  yield* me.shootAt('Left Eye', { shots: 16, secs: 40, angle: 48 });
  yield* me.driveTo(1760, { secs: 6, near: 40 });
  yield* me.shootAt('mine3', { shots: 5, secs: 15 });
  yield* me.driveTo(2110, { secs: 6, near: 30, hops: false });
  yield* me.shootAt('Right Eye', { shots: 16, secs: 40, angle: 48 });
  yield* me.driveTo(3540, { secs: 20 });
}
