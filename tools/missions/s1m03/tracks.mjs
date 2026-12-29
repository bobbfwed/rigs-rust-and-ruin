// Tracks instead of wheels: slow, but they climb nearly anything. So first the hill on the left, then the ones on the right.
export const build = (b) => b.mirror((m) => { m.unpart(4, 3); m.part(4, 3, 'track'); });
/** Over the gap: with a full needle, and a run-up. */
function* over(me) {
  me.release();
  if (me.see().me.fuel < 105) yield* me.until((v) => v.me.fuel >= 125, 15);
  me.hold('right');
  yield* me.until((v) => v.me.x > 1985, 5);
  yield* me.hop();
  yield* me.until((v) => v.me.onGround && v.me.x > 2330, 4);
  yield* me.driveTo(2630, { secs: 12 });
}
export function* play(me) {
  yield* me.driveTo(215, { secs: 25 });
  yield* me.driveTo(1900, { secs: 45 });
  yield* over(me);
}
