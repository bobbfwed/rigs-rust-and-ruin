// Under the Eyes with scatterguns, which also reach the lamps: each on the way, the moving one between the two.
export const build = (b) => { b.part(-2, -4, 'scatter'); b.part(2, -4, 'scatter'); };
function* eye(me, name, x) {
  yield* me.driveTo(x, { secs: 6, near: 30, hops: false });
  yield* me.shootAt(name, { shots: 9, secs: 25, angle: 62 });
}
export function* play(me) {
  yield* me.shootAt('mine1', { shots: 4, secs: 15 });
  yield* me.driveTo(1180, { secs: 6, near: 40 });
  yield* me.shootAt('mine2', { shots: 4, secs: 15 });
  yield* eye(me, 'Left Eye', 1530);
  yield* me.shootAt('lamp1', { shots: 6, secs: 15 });
  yield* me.shootAt('mine3', { shots: 4, secs: 15 });
  yield* me.driveTo(2100, { secs: 6, near: 40 });
  yield* me.shootAt('mine4', { shots: 4, secs: 15 });
  yield* me.shootAt('lamp3', { shots: 7, secs: 20, angle: 62 });
  yield* eye(me, 'Right Eye', 2430);
  yield* me.shootAt('lamp2', { shots: 6, secs: 15 });
  yield* me.driveTo(3540, { secs: 20 });
}
