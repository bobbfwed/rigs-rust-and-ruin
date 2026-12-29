// Off with the gun and the plates: what is left is light enough.
export const build = (b) => {
  b.unpart(0, -5); b.cut(0, -5, 0, -2);
  b.mirror((m) => { m.cut(2, -4, 2, -2); m.cut(2, -4, 0, -2); m.cut(4, -1, 2, 0); m.cut(4, -1, 2, -2); m.cut(4, -1, 4, 3); });
};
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
  yield* me.driveTo(1900, { secs: 45 });
  yield* over(me);
}
