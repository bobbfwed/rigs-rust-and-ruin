// The plates come off, the gun stays: one lamp from the valley, the other from in front of the gap.
export const build = (b) => b.mirror((m) => { m.cut(0, -5, 2, -4); m.cut(2, -4, 4, -1); m.cut(4, -1, 4, 3); });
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
  yield* me.shootAt('lamp1', { shots: 6, secs: 25 });
  yield* me.driveTo(1900, { secs: 30 });
  yield* me.shootAt('lamp2', { shots: 5, secs: 22 });
  yield* over(me);
}
