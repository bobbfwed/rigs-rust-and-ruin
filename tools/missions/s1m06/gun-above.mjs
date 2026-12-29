// A gun on the cart and the upper road: both lamps from up there, and the mine as well.
export const build = (b) => { b.beam(2, 0, 5, 0); b.beam(2, -2, 5, 0); b.part(5, 0, 'cannon', 45); };
function* over(me, from, to) {
  me.hold('right');
  yield* me.until((v) => v.me.x > from, 20);
  yield* me.hop(100);
  yield* me.until((v) => v.me.onGround && v.me.x > to, 4);
}
export function* play(me) {
  yield* me.shootAt('lamp1', { shots: 6, secs: 25 });
  yield* over(me, 205, 590);
  yield* over(me, 685, 1060);
  me.release();
  yield* me.driveTo(1350);
  yield* me.shootAt('lamp2', { shots: 6, secs: 25 });
  yield* over(me, 1485, 1880);
  me.release();
  yield* me.driveTo(2060);
  yield* me.shootAt('mine8', { shots: 5, secs: 12 });
  me.hold('right');
  yield* me.until((v) => v.me.x > 3060, 25);
  me.release();
  yield* me.until((v) => v.me.y > 820, 4);
  yield* me.driveTo(2800);
}
