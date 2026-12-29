// Two guns more, wide apart and low, feet in the ground: three shells at a time shut an Eye with one or two volleys.
export const build = (b) => { b.part(-2, -4, 'cannon'); b.part(2, -4, 'cannon'); };
export function* play(me) {
  yield* me.shootAt('mine1', { shots: 4, secs: 15 });
  yield* me.driveTo(1130, { secs: 6, near: 40 });
  yield* me.shootAt('mine2', { shots: 4, secs: 15 });
  yield* me.driveTo(1200, { secs: 3, near: 30, hops: false });
  me.hold('brace');
  yield* me.shootAt('Left Eye', { shots: 9, secs: 30, angle: 48 });
  me.release();
  yield* me.driveTo(1560, { secs: 6, near: 40 });
  yield* me.shootAt('mine3', { shots: 4, secs: 15 });
  yield* me.driveTo(2060, { secs: 6, near: 40 });
  yield* me.shootAt('mine4', { shots: 4, secs: 15 });
  yield* me.driveTo(2110, { secs: 6, near: 40, hops: false });
  me.hold('brace');
  yield* me.shootAt('Right Eye', { shots: 9, secs: 30, angle: 48 });
  me.release();
  yield* me.driveTo(3540, { secs: 20 });
}
