// One drill instead of the cannon, and not for the Warden: for what its deck stands on.
export const build = (b) => { b.unpart(0, -5); b.part(0, -5, 'drill'); };
/** The leap, the gallery and its mines, and the stone in the lake. */
function* journey(me) {
  me.hold('right');
  yield* me.until((v) => v.me.x > 370, 10);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > 1060, 8);
  yield* me.driveTo(1120, { secs: 4 });
  yield* me.shootAt('mine1', { shots: 4, secs: 14, angle: 6 });
  yield* me.driveTo(1430, { secs: 6 });
  yield* me.shootAt('mine2', { shots: 4, secs: 14, angle: 6 });
  yield* me.driveTo(1700, { secs: 6 });
  yield* over(me, 1945);
  yield* over(me, 2450);
}
/** A run and a full hop from the brink at x. */
function* over(me, x) {
  yield* me.driveTo(x - 235, { secs: 5, near: 20 });
  yield* me.until((v) => v.me.fuel >= 105, 9);
  me.hold('right');
  yield* me.until((v) => v.me.x > x - 208, 3);
  yield* me.hop(100);
  yield* me.until((v) => v.me.x > x + 130, 2);
  me.release();
  yield* me.until((v) => v.me.onGround, 2);
}
export function* play(me) {
  yield* journey(me);
  yield* me.shootAt('Porter', { shots: 4, secs: 18 });
  yield* me.driveTo(3000, { secs: 9 });
  // The gap between the brink and the deck: a shell that falls in there finds the first leg, and in the end the second.
  yield* me.shootAt({ x: 4150, y: 940 }, { shots: 12, secs: 75 });
}
